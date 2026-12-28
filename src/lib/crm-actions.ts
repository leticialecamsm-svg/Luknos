'use server'

import { findExistingContact } from '@/lib/contact-dedup-server'
import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { DEFAULT_COMMISSION_BY_TYPE, isOpenQuote, extractLinks, formatPhoneForContact, isContactType, onlyDigits, phoneVariants, samePhone } from '@/lib/crm-panel'
import { messagePreview, canDeleteForEveryone, canEditMessage, isGroupJid } from '@/lib/crm-preview'
import { fetchCrmMediaToDrive } from '@/lib/crm-media'
import { driveDownload } from '@/lib/google-drive'
import { vapidKeys, sendTestPush, sendMentionPush } from '@/lib/crm-push'
import { sendScheduled } from '@/lib/crm-scheduled'
import { FOLLOWUP_NOTE_MAX } from '@/lib/crm-followup'
import { isUrgentWait } from '@/lib/crm-awaiting'
import { groupReactions, isValidReaction } from '@/lib/crm-reactions'
import { centsToDb, dbValueToCents, MAX_DEAL_CENTS } from '@/lib/crm-money'
import { copyCrmLinksToStageFiles, createStageRecordForSolicitation } from '@/lib/solicitations/actions'
import { discardNewSolicitation } from '@/lib/solicitations/discard'
import { currentStages } from '@/lib/solicitations/current-stage'
import { MAX_STAGES, isValidInstanceName, samePhoneDigits, sameStageName, validateStageInput, type CrmStage } from '@/lib/crm-stages'

// ───────────────────────────────────────────────────────────────────────────
// Server Actions do CRM / Chat multiatendente WhatsApp.
// Separado do Robô de Orçamentos (bot-actions.ts): aqui é chat livre entre
// vendedor e cliente, em cima de várias instâncias Evolution (crm_instances).
// Convite de leitura: qualquer "staff" ativo (ensureStaff). Escrita de
// instâncias (números): só admin. Enviar mensagem / reatribuir / vincular
// contato: qualquer staff (reaproveita RLS wa_is_staff() do banco).
// ───────────────────────────────────────────────────────────────────────────

function hasCrmPage(pages: string[] | null | undefined) {
  return (pages ?? []).some((p) => p === '/crm' || '/crm'.startsWith(p + '/'))
}

const ACT_AS_COOKIE = 'crm_act_as'

// Staff do CRM = usuário ativo que é admin OU tem a página /crm liberada (pelo
// papel ou individualmente em /admin/users).
//
// "Atuar como": um ADMINISTRADOR pode escolher agir em nome de outro atendente
// (cookie crm_act_as, validado a cada chamada). Nesse caso userId/name passam a
// ser os do atendente — as conversas, permissões e a assinatura das mensagens são
// as dele — e actedBy guarda o administrador real, para o registro e o aviso.
// isAdmin continua sendo o do usuário REAL (gerenciar colunas/números segue valendo);
// viewAsAdmin é o papel de quem está sendo representado.
// Cache curto do perfil/papel (30 s): cada chamada de ação passava por 2-3 consultas só para
// descobrir quem é e se tem acesso. A autenticação em si (getUser) continua sendo conferida toda vez.
const STAFF_CACHE_MS = 30_000
const staffCache = new Map<string, { at: number; profile: { role: string; active: boolean | null; name: string }; crmAllowed: boolean }>()

async function ensureStaff() {
  const supabase = createClient()
  // getClaims valida a assinatura do token aqui mesmo (chaves ES256, cache global do JWKS):
  // não vai ao servidor de autenticação a cada chamada, como o getUser() fazia (~100–200 ms).
  const { data: claimsData } = await supabase.auth.getClaims()
  const sub = claimsData?.claims?.sub
  if (!sub) return { error: 'Não autenticado' as const }
  const user = { id: sub as string }
  let cached = staffCache.get(user.id)
  if (!cached || Date.now() - cached.at > STAFF_CACHE_MS) {
    const { data: p } = await supabase.from('users').select('role, active, name, extra_pages').eq('id', user.id).single()
    if (!p) { staffCache.delete(user.id); return { error: 'Sem permissão' as const } }
    let crmAllowed = p.role === 'admin' || hasCrmPage(p.extra_pages as string[] | null)
    if (!crmAllowed && p.active !== false) {
      const { data: role } = await createAdminClient().from('roles').select('allowed_pages').eq('name', p.role).maybeSingle()
      crmAllowed = hasCrmPage(role?.allowed_pages)
    }
    cached = { at: Date.now(), profile: { role: p.role as string, active: p.active as boolean | null, name: p.name as string }, crmAllowed }
    staffCache.set(user.id, cached)
  }
  const profile = cached.profile
  if (profile.active === false) return { error: 'Sem permissão' as const }
  const isAdmin = profile.role === 'admin'
  if (!isAdmin && !cached.crmAllowed) return { error: 'Sem permissão' as const }

  const actAs = isAdmin ? cookies().get(ACT_AS_COOKIE)?.value : undefined
  if (actAs && actAs !== user.id) {
    const { data: t } = await createAdminClient().from('users').select('id, name, role, active').eq('id', actAs).maybeSingle()
    if (t && t.active !== false) {
      return {
        userId: t.id as string,
        name: t.name as string,
        isAdmin,
        viewAsAdmin: t.role === 'admin',
        actedBy: { id: user.id, name: profile.name as string },
      }
    }
  }
  return { userId: user.id, name: profile.name as string, isAdmin, viewAsAdmin: isAdmin, actedBy: null as { id: string; name: string } | null }
}

// "Letícia" ou, quando um admin age em nome de alguém, "Jennifer (por Letícia)".
function whoLabel(auth: { name: string; actedBy: { name: string } | null }) {
  return auth.actedBy ? `${auth.name} (por ${auth.actedBy.name})` : auth.name
}

async function ensureAdmin() {
  const auth = await ensureStaff()
  if ('error' in auth) return auth
  if (!auth.isAdmin) return { error: 'Sem permissão' as const }
  return auth
}

const E164 = /^\+[1-9]\d{6,14}$/

// ─── crm_instances (números) — admin ───────────────────────────────────────

export async function getCrmInstances() {
  const auth = await ensureAdmin()
  if ('error' in auth) return []
  const admin = createAdminClient()
  const [{ data }, { data: members }] = await Promise.all([
    admin
      .from('crm_instances')
      .select('id, instance_name, phone_e164, label, default_user_id, is_active, is_private, groups_private, users:default_user_id(name)')
      .order('label'),
    admin.from('crm_instance_members').select('instance_id, user_id'),
  ])
  return (data ?? []).map((i: any) => ({
    ...i,
    member_ids: (members ?? []).filter((m) => m.instance_id === i.id).map((m) => m.user_id as string),
  }))
}

// Privacidade do número: privado = esconde de quem NÃO é administrador. Veem: administradores,
// o atendente padrão, os membros (memberIds), o atendente de cada conversa e quem recebeu uma
// conversa liberada.
export async function setCrmInstanceAccess(id: string, isPrivate: boolean, memberIds: string[], groupsPrivate = false) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const ids = Array.from(new Set(memberIds))
  if (ids.length) {
    const users = await allActiveUsers()
    const chosen = ids.map((id) => users.find((u) => u.id === id))
    if (chosen.some((u) => !u)) return { error: 'Usuário inválido ou inativo' }
    for (const u of chosen as CrmUser[]) {
      const err = await grantCrmAccessIfNeeded(auth.isAdmin, u)
      if (err) return { error: err }
    }
  }
  const { error } = await admin.from('crm_instances').update({ is_private: isPrivate, groups_private: groupsPrivate }).eq('id', id)
  if (error) return { error: error.message }
  await admin.from('crm_instance_members').delete().eq('instance_id', id)
  if (ids.length) {
    const { error: e2 } = await admin.from('crm_instance_members').insert(ids.map((user_id) => ({ instance_id: id, user_id })))
    if (e2) return { error: e2.message }
  }
  revalidatePath('/crm-instances')
  return { ok: true }
}

export interface CrmInstanceInput {
  instance_name: string
  phone_e164: string
  label: string
  default_user_id: string | null
}

// Devolve o nome de outra instância que já usa esse telefone (ou null).
async function findInstanceWithPhone(phone: string | null | undefined, exceptId: string | null) {
  if (!phone) return null
  const { data } = await createAdminClient().from('crm_instances').select('id, label, phone_e164')
  const hit = (data ?? []).find((r) => r.id !== exceptId && samePhoneDigits(r.phone_e164, phone))
  return hit?.label ?? null
}

export async function createCrmInstance(input: CrmInstanceInput) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  if (!input.instance_name.trim()) return { error: 'Nome da instância é obrigatório' }
  if (!isValidInstanceName(input.instance_name)) return { error: 'Nome da instância: não use / ? # % no nome' }
  if (!input.label.trim()) return { error: 'Nome de exibição é obrigatório' }
  if (input.phone_e164 && !E164.test(input.phone_e164)) return { error: 'Telefone precisa estar em formato +55...' }
  const dup = await findInstanceWithPhone(input.phone_e164, null)
  if (dup) return { error: `Esse telefone já está cadastrado em "${dup}"` }

  if (input.default_user_id) {
    const u = (await allActiveUsers()).find((x) => x.id === input.default_user_id)
    if (!u) return { error: 'Atendente padrão inválido ou inativo' }
    const gErr = await grantCrmAccessIfNeeded(true, u)
    if (gErr) return { error: gErr }
  }
  const { error } = await createAdminClient().from('crm_instances').insert({
    instance_name: input.instance_name.trim(),
    phone_e164: input.phone_e164 || null,
    label: input.label.trim(),
    default_user_id: input.default_user_id || null,
  })
  if (error) return { error: error.message.includes('duplicate') ? 'Já existe uma instância com esse nome' : error.message }
  revalidatePath('/crm-instances')
  return { ok: true }
}

export async function updateCrmInstance(id: string, input: CrmInstanceInput) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  if (!input.label.trim()) return { error: 'Nome de exibição é obrigatório' }
  if (input.phone_e164 && !E164.test(input.phone_e164)) return { error: 'Telefone precisa estar em formato +55...' }
  const dup = await findInstanceWithPhone(input.phone_e164, id)
  if (dup) return { error: `Esse telefone já está cadastrado em "${dup}"` }
  if (input.default_user_id) {
    const u = (await allActiveUsers()).find((x) => x.id === input.default_user_id)
    if (!u) return { error: 'Atendente padrão inválido ou inativo' }
    const gErr = await grantCrmAccessIfNeeded(true, u)
    if (gErr) return { error: gErr }
  }

  const { error } = await createAdminClient()
    .from('crm_instances')
    .update({
      label: input.label.trim(),
      phone_e164: input.phone_e164 || null,
      default_user_id: input.default_user_id || null,
    })
    .eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/crm-instances')
  return { ok: true }
}

export async function setCrmInstanceActive(id: string, is_active: boolean) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient().from('crm_instances').update({ is_active }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/crm-instances')
  return { ok: true }
}

// Fala com a Evolution (via crm-evolution-setup, service role) pra criar a
// instância, apontar o webhook e devolver o QR Code — a chave da Evolution
// nunca sai do servidor.
async function callEvolutionSetup(body: Record<string, unknown>) {
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-evolution-setup`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'x-internal-call': '1',
    },
    body: JSON.stringify(body),
  })
  return res.json().catch(() => ({}))
}

export async function connectCrmInstance(instanceName: string) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const r = await callEvolutionSetup({ action: 'connect', instance_name: instanceName })
  if (r.error) return { error: r.error }
  if (r.already_connected) return { alreadyConnected: true }
  return { qrcodeBase64: r.qrcode_base64 as string | undefined, pairingCode: r.pairing_code as string | null }
}

// Desconecta a sessão travada de um número e devolve um QR novo para ler no celular.
// Só para o que o reinício não resolve: depois o número volta a receber, mas as mensagens do
// período parado não voltam (ficam só no celular).
export async function relinkCrmInstance(instanceId: string) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const { data: inst } = await admin.from('crm_instances').select('id, label, instance_name').eq('id', instanceId).maybeSingle()
  if (!inst) return { error: 'Número não encontrado' }
  const r = await callEvolutionSetup({ action: 'relink', instance_name: inst.instance_name })
  const who = auth.actedBy?.name ?? auth.name
  await admin.from('crm_health_events').insert({
    component: `instance:${inst.id}`,
    kind: 'relink',
    message: r.error ? `${who} tentou reconectar ${inst.label} com novo QR, mas falhou: ${r.error}` : `${who} desconectou ${inst.label} para ler o QR code de novo.`,
    meta: { by: auth.actedBy?.id ?? auth.userId },
  })
  if (r.error) return { error: r.error as string }
  if (r.already_connected) return { alreadyConnected: true }
  return { qrcodeBase64: r.qrcode_base64 as string | undefined, pairingCode: (r.pairing_code as string | null) ?? null }
}

export async function getCrmInstanceConnectionState(instanceName: string) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { state: 'unknown' }
  const r = await callEvolutionSetup({ action: 'status', instance_name: instanceName })
  return { state: (r.state as string) ?? 'unknown' }
}

export interface CrmUser {
  id: string
  name: string
  avatar_url?: string | null
  avatar_color?: string | null
  role: string
  role_label: string
  has_crm: boolean // já tem a página /crm (admin, papel ou liberação individual)
}

// TODOS os usuários ativos do sistema (vendedores etc.), marcando quem já tem
// acesso ao CRM. Quem for escolhido (atendente padrão, membro, transferência ou
// liberação) e ainda não tiver acesso ganha a página /crm automaticamente — só
// administradores podem disparar isso (ver grantCrmAccessIfNeeded).
async function allActiveUsers(): Promise<CrmUser[]> {
  const admin = createAdminClient()
  const [{ data: users }, { data: roles }] = await Promise.all([
    admin.from('users').select('id, name, role, extra_pages, avatar_url, avatar_color').eq('active', true).order('name'),
    admin.from('roles').select('name, label, allowed_pages'),
  ])
  const roleMap = new Map((roles ?? []).map((r) => [r.name as string, r]))
  return (users ?? []).map((u) => {
    const r = roleMap.get(u.role as string)
    return {
      id: u.id as string,
      name: u.name as string,
      avatar_url: (u.avatar_url as string | null) ?? null,
      avatar_color: (u.avatar_color as string | null) ?? null,
      role: u.role as string,
      role_label: (r?.label as string) ?? (u.role as string),
      has_crm: u.role === 'admin' || hasCrmPage(r?.allowed_pages as string[] | null) || hasCrmPage(u.extra_pages as string[] | null),
    }
  })
}

// Garante que o usuário escolhido consiga abrir o CRM. Não-admin não pode liberar
// a página para terceiros (evitaria ganhar acesso aos números abertos à equipe).
async function grantCrmAccessIfNeeded(actorIsAdmin: boolean, target: CrmUser): Promise<string | null> {
  if (target.has_crm) return null
  if (!actorIsAdmin) return `${target.name} ainda não tem acesso ao CRM. Peça a um administrador para liberar.`
  const admin = createAdminClient()
  const { data } = await admin.from('users').select('extra_pages').eq('id', target.id).single()
  const pages = Array.from(new Set([...((data?.extra_pages as string[] | null) ?? []), '/crm']))
  const { error } = await admin.from('users').update({ extra_pages: pages }).eq('id', target.id)
  return error ? error.message : null
}

export async function getSystemUsersForCrm() {
  const auth = await ensureStaff()
  if ('error' in auth) return [] as CrmUser[]
  return allActiveUsers()
}

// ─── Acesso (número privado / conversa liberada) ────────────────────────────

type Admin = ReturnType<typeof createAdminClient>

interface Scope {
  // instâncias que o usuário enxerga por inteiro (públicas, ou privadas onde é dono/membro)
  instanceIds: string[]
  // conversas avulsas liberadas para ele
  sharedConvIds: string[]
  instances: { id: string; label: string; is_private: boolean; is_active: boolean; default_user_id: string | null; created_at: string; is_main?: boolean; groups_private?: boolean }[]
  memberOf: Set<string>
  // conversas que ele NÃO pode ver mesmo tendo o número: bloqueado nela, fechada para todos
  // (sem ser atendente, liberado ou dono do número) ou grupo de número com "grupos só do dono"
  hiddenConvIds: string[]
}

async function isAdminUser(admin: Admin, userId: string): Promise<boolean> {
  const { data } = await admin.from('users').select('role').eq('id', userId).maybeSingle()
  return data?.role === 'admin'
}

async function loadScope(admin: Admin, userId: string): Promise<Scope> {
  // tudo numa rodada só (antes: papel → números/membros/liberações → conversas restritas, em sequência)
  const [userIsAdmin, { data: instances }, { data: mem }, { data: shared }, { data: restricted }, { data: blocks }] = await Promise.all([
    isAdminUser(admin, userId),
    admin.from('crm_instances').select('id, label, is_private, is_active, default_user_id, created_at, is_main, groups_private'),
    admin.from('crm_instance_members').select('instance_id').eq('user_id', userId),
    admin.from('crm_conversation_access').select('conversation_id').eq('user_id', userId),
    admin.from('crm_conversations').select('id, assigned_user_id, instance_id').eq('is_restricted', true),
    admin.from('crm_conversation_blocks').select('conversation_id').eq('user_id', userId),
  ])
  const memberOf = new Set((mem ?? []).map((m) => m.instance_id as string))
  const list = (instances ?? []) as Scope['instances']
  const sharedIds = (shared ?? []).map((s) => s.conversation_id as string)
  const ownerOf = (instanceId: string) => list.find((i) => i.id === instanceId)?.default_user_id ?? null
  let hiddenConvIds: string[] = []
  if (!userIsAdmin) {
    const hidden = new Set<string>((blocks ?? []).map((b) => b.conversation_id as string))
    for (const r of restricted ?? []) {
      if (r.assigned_user_id !== userId && !sharedIds.includes(r.id as string) && ownerOf(r.instance_id as string) !== userId) hidden.add(r.id as string)
    }
    // grupos dos números com "grupos só do dono" em que ele não é o dono
    const closed = list.filter((i) => i.groups_private && i.default_user_id !== userId).map((i) => i.id)
    if (closed.length) {
      const { data: groups } = await admin
        .from('crm_conversations').select('id, assigned_user_id').in('instance_id', closed).like('remote_jid', '%@g.us')
      for (const g of groups ?? []) {
        if (g.assigned_user_id !== userId && !sharedIds.includes(g.id as string)) hidden.add(g.id as string)
      }
    }
    hiddenConvIds = Array.from(hidden)
  }
  return {
    instances: list,
    memberOf,
    hiddenConvIds,
    sharedConvIds: sharedIds,
    // administrador enxerga todos os números (inclusive privados); os demais, só os abertos ou os seus
    instanceIds: list.filter((i) => userIsAdmin || !i.is_private || i.default_user_id === userId || memberOf.has(i.id)).map((i) => i.id),
  }
}

// "Meu WhatsApp" de cada pessoa, para não repetir os grupos da empresa por vários números: o número
// em que ela é a atendente padrão (o aberto à equipe antes do privado: Jennifer fica com o da Jennifer,
// não com o Setor de Projetos); quem não tem número próprio (ex.: administrador) fica com o principal da loja.
function myInstanceIdsFrom(vis: Scope, userId: string): string[] {
  const visible = vis.instances.filter((i) => i.is_active && vis.instanceIds.includes(i.id))
  const own = visible.filter((i) => i.default_user_id === userId)
  if (own.length) {
    const open = own.filter((i) => !i.is_private)
    return (open.length ? open : own).map((i) => i.id)
  }
  return visible.filter((i) => i.is_main).map((i) => i.id)
}

// Números privados em que o administrador NÃO tem acesso próprio (dono/membro).
// Ao atuar como outra pessoa eles ficam fora: "atuar como" não é uma porta dos fundos.
async function blockedInstanceIds(admin: Admin, adminUserId: string): Promise<string[]> {
  // Administradores veem todos os números por direito próprio, então "atuar como" não bloqueia nenhum.
  if (await isAdminUser(admin, adminUserId)) return []
  const [{ data: priv }, { data: mem }] = await Promise.all([
    admin.from('crm_instances').select('id, default_user_id').eq('is_private', true),
    admin.from('crm_instance_members').select('instance_id').eq('user_id', adminUserId),
  ])
  const member = new Set((mem ?? []).map((m) => m.instance_id as string))
  return (priv ?? []).filter((i) => i.default_user_id !== adminUserId && !member.has(i.id as string)).map((i) => i.id as string)
}

async function convAccess(admin: Admin, auth: { userId: string; actedBy: { id: string } | null }, conversationId: string) {
  const acc = await conversationAccess(admin, auth.userId, conversationId)
  if (!acc.ok || !auth.actedBy || !acc.isPrivate) return acc
  const blocked = await blockedInstanceIds(admin, auth.actedBy.id)
  if (blocked.includes(acc.instanceId)) {
    return { ok: false as const, error: 'Este WhatsApp é privado e você não tem acesso próprio a ele' }
  }
  return acc
}

// Mesma regra do banco (crm_can_see_conversation). canManage = pode transferir,
// liberar e tirar a liberação: dono/membro do número ou atendente atual.
async function conversationAccess(admin: Admin, userId: string, conversationId: string) {
  // Uma ida ao banco para conversa + número, e as três checagens de permissão em paralelo
  // (antes eram até 4 consultas em sequência a cada ação dentro de uma conversa).
  const { data: c } = await admin
    .from('crm_conversations')
    .select('id, instance_id, remote_jid, assigned_user_id, is_restricted, inst:crm_instances(is_private, default_user_id, groups_private)')
    .eq('id', conversationId)
    .maybeSingle()
  if (!c) return { ok: false as const, error: 'Conversa não encontrada' }
  const inst = (Array.isArray((c as any).inst) ? (c as any).inst[0] : (c as any).inst) as { is_private: boolean | null; default_user_id: string | null; groups_private: boolean | null } | null
  const isPrivate = !!inst?.is_private
  const restricted = !!c.is_restricted
  const [userIsAdmin, { data: member }, { data: shared }, { data: blocked }] = await Promise.all([
    isAdminUser(admin, userId),
    admin.from('crm_instance_members').select('user_id').eq('instance_id', c.instance_id).eq('user_id', userId).maybeSingle(),
    admin.from('crm_conversation_access').select('user_id').eq('conversation_id', conversationId).eq('user_id', userId).maybeSingle(),
    admin.from('crm_conversation_blocks').select('user_id').eq('conversation_id', conversationId).eq('user_id', userId).maybeSingle(),
  ])
  if (userIsAdmin) {
    return {
      ok: true as const,
      isPrivate,
      restricted,
      assignedUserId: c.assigned_user_id as string | null,
      instanceId: c.instance_id as string,
      canManage: true,
    }
  }
  const isOwner = inst?.default_user_id === userId
  const isOwnerOrMember = isOwner || !!member
  const isAssigned = c.assigned_user_id === userId
  const closedGroup = !!inst?.groups_private && isGroupJid(c.remote_jid as string) && !isOwner
  const canSee = !blocked && (isAssigned || !!shared || (restricted && isOwner) || (!restricted && !closedGroup && (!isPrivate || isOwnerOrMember)))
  if (!canSee) return { ok: false as const, error: 'Você não tem acesso a esta conversa' }
  return {
    ok: true as const,
    isPrivate,
    restricted,
    assignedUserId: c.assigned_user_id as string | null,
    instanceId: c.instance_id as string,
    // em número aberto qualquer atendente pode transferir; em privado só quem "manda" nele
    canManage: restricted ? isAssigned : !isPrivate || isOwnerOrMember || isAssigned,
  }
}

// WhatsApps que o usuário enxerga (para o seletor do Quadro e das Conversas).
export async function getCrmInstanceOptions() {
  const auth = await ensureStaff()
  if ('error' in auth) return [] as { id: string; label: string; is_private: boolean; color_index: number; can_start: boolean }[]
  const admin = createAdminClient()
  const scope = await loadScope(admin, auth.userId)
  // número privado em que só tem conversas avulsas também aparece
  const extra = new Set<string>()
  if (scope.sharedConvIds.length) {
    const { data } = await admin.from('crm_conversations').select('instance_id').in('id', scope.sharedConvIds)
    for (const r of data ?? []) extra.add(r.instance_id as string)
  }
  const { data: assignedRows } = await admin
    .from('crm_conversations').select('instance_id').eq('assigned_user_id', auth.userId)
  for (const r of assignedRows ?? []) extra.add(r.instance_id as string)
  // cor estável: posição do número na ordem de criação, entre todos (não só os visíveis)
  const colorIndex = new Map(
    [...scope.instances].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((i, n) => [i.id, n]),
  )
  const blockedOpts = auth.actedBy ? await blockedInstanceIds(admin, auth.actedBy.id) : []
  return scope.instances
    .filter((i) => !blockedOpts.includes(i.id))
    .filter((i) => scope.instanceIds.includes(i.id) || extra.has(i.id))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
    // can_start: acesso ao número inteiro (não só a uma conversa liberada) e número ativo
    .map((i) => ({ id: i.id, label: i.label, is_private: i.is_private, color_index: colorIndex.get(i.id) ?? 0, can_start: i.is_active && scope.instanceIds.includes(i.id) }))
}

export type AccessState = 'admin' | 'owner' | 'assigned' | 'shared' | 'number' | 'blocked' | 'none'

export interface ConversationAccessInfo {
  can_manage: boolean
  can_control: boolean // pode fechar para todos e bloquear pessoas (administradores e Jennifer)
  instance_private: boolean
  restricted: boolean
  is_group: boolean
  can_restrict: boolean
  assigned_user_id: string | null
  shared: { user_id: string; name: string }[]
  // quem vê esta conversa e por quê (só para quem pode controlar)
  people: { user_id: string; name: string; role_label: string; avatar_url: string | null; avatar_color: string | null; state: AccessState }[]
}

// Administradores e quem tem users.crm_access_manager (Jennifer) decidem quem vê cada conversa.
async function canControlAccess(admin: Admin, auth: { userId: string; isAdmin: boolean }) {
  if (auth.isAdmin) return true
  const { data } = await admin.from('users').select('crm_access_manager').eq('id', auth.userId).maybeSingle()
  return !!data?.crm_access_manager
}

export async function getConversationAccessInfo(conversationId: string): Promise<ConversationAccessInfo | { error: string }> {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error ?? 'Sem permissão' }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const [{ data }, { data: conv }, control] = await Promise.all([
    admin.from('crm_conversation_access').select('user_id, users:user_id(name)').eq('conversation_id', conversationId),
    admin.from('crm_conversations').select('remote_jid, instance_id, assigned_user_id, is_restricted, inst:crm_instances(is_private, default_user_id, groups_private)').eq('id', conversationId).maybeSingle(),
    canControlAccess(admin, auth),
  ])
  const isGroup = isGroupJid(conv?.remote_jid ?? '')
  let people: ConversationAccessInfo['people'] = []
  if (control && conv) {
    const inst = (Array.isArray((conv as any).inst) ? (conv as any).inst[0] : (conv as any).inst) as { is_private: boolean; default_user_id: string | null; groups_private: boolean } | null
    const [users, { data: members }, { data: blocks }] = await Promise.all([
      allActiveUsers(),
      admin.from('crm_instance_members').select('user_id').eq('instance_id', conv.instance_id),
      admin.from('crm_conversation_blocks').select('user_id').eq('conversation_id', conversationId),
    ])
    const memberIds = new Set((members ?? []).map((m) => m.user_id as string))
    const blockedIds = new Set((blocks ?? []).map((b) => b.user_id as string))
    const sharedIds = new Set((data ?? []).map((r: any) => r.user_id as string))
    // mesma regra de crm_can_see_conversation
    const stateOf = (uid: string, role: string): AccessState => {
      if (role === 'admin') return 'admin'
      if (blockedIds.has(uid)) return 'blocked'
      if (conv.assigned_user_id === uid) return 'assigned'
      if (sharedIds.has(uid)) return 'shared'
      if (inst?.default_user_id === uid) return 'owner'
      if (conv.is_restricted) return 'none'
      if (isGroup && inst?.groups_private) return 'none'
      return !inst?.is_private || memberIds.has(uid) ? 'number' : 'none'
    }
    people = users.filter((u) => u.has_crm).map((u) => ({
      user_id: u.id, name: u.name, role_label: u.role_label ?? u.role, avatar_url: u.avatar_url ?? null, avatar_color: u.avatar_color ?? null,
      state: stateOf(u.id, u.role),
    }))
  }
  return {
    can_manage: acc.canManage,
    can_control: control,
    instance_private: acc.isPrivate,
    restricted: acc.restricted,
    is_group: isGroup,
    can_restrict: control,
    assigned_user_id: acc.assignedUserId,
    shared: (data ?? []).map((r: any) => ({ user_id: r.user_id, name: r.users?.name ?? '—' })),
    people,
  }
}

async function systemNote(admin: Admin, conversationId: string, body: string) {
  await admin.from('crm_messages').insert({
    conversation_id: conversationId, direction: 'outbound', is_system: true, message_type: 'text', body,
  })
}

// Fecha a conversa (grupo ou cliente) para todos: só administradores, o dono do número, o atendente e
// quem for liberado continuam vendo. Só administradores e Jennifer (crm_access_manager).
export async function setConversationRestricted(conversationId: string, restricted: boolean) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  if (!(await canControlAccess(admin, auth))) return { error: 'Só administradores e a Jennifer controlam quem vê as conversas' }
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const { error } = await admin.from('crm_conversations').update({ is_restricted: restricted }).eq('id', conversationId)
  if (error) return { error: error.message }
  await systemNote(admin, conversationId, restricted
    ? `Conversa fechada para todos por ${whoLabel(auth)}: só administradores, o dono do número e pessoas liberadas veem.`
    : `Conversa reaberta por ${whoLabel(auth)}: volta a seguir o acesso do WhatsApp.`)
  return { ok: true }
}

// Bloqueia (ou desbloqueia) uma pessoa nesta conversa: ela deixa de ver mesmo tendo acesso ao número.
export async function setConversationBlocked(conversationId: string, userId: string, blocked: boolean) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  if (!(await canControlAccess(admin, auth))) return { error: 'Só administradores e a Jennifer controlam quem vê as conversas' }
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const target = (await allActiveUsers()).find((u) => u.id === userId)
  if (!target) return { error: 'Usuário inválido ou inativo' }
  if (blocked && target.role === 'admin') return { error: 'Administradores veem todas as conversas' }
  if (blocked) {
    const { error } = await admin.from('crm_conversation_blocks').upsert({ conversation_id: conversationId, user_id: userId, created_by: auth.actedBy?.id ?? auth.userId }, { onConflict: 'conversation_id,user_id' })
    if (error) return { error: error.message }
    // o bloqueio vence a liberação avulsa
    await admin.from('crm_conversation_access').delete().eq('conversation_id', conversationId).eq('user_id', userId)
  } else {
    const { error } = await admin.from('crm_conversation_blocks').delete().eq('conversation_id', conversationId).eq('user_id', userId)
    if (error) return { error: error.message }
  }
  return { ok: true }
}

// Libera UMA conversa para outra pessoa responder, sem transferir nem abrir o número todo.
export async function shareConversation(conversationId: string, userId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  if (!acc.canManage && !(await canControlAccess(admin, auth))) return { error: 'Só quem atende esta conversa pode liberá-la' }
  if (userId === auth.userId) return { error: 'Você já tem acesso a esta conversa' }
  const target = (await allActiveUsers()).find((u) => u.id === userId)
  if (!target) return { error: 'Usuário inválido ou inativo' }
  const grantErr = await grantCrmAccessIfNeeded(auth.isAdmin, target)
  if (grantErr) return { error: grantErr }
  if (acc.assignedUserId === userId) return { error: 'Essa pessoa já atende esta conversa' }
  const { error } = await admin
    .from('crm_conversation_access')
    .upsert({ conversation_id: conversationId, user_id: userId, granted_by: auth.userId }, { onConflict: 'conversation_id,user_id' })
  if (error) return { error: error.message }
  await admin.from('crm_conversation_blocks').delete().eq('conversation_id', conversationId).eq('user_id', userId) // liberar desfaz o bloqueio
  await systemNote(admin, conversationId, `Conversa liberada para ${target.name} por ${whoLabel(auth)}.`)
  return { ok: true }
}

export async function unshareConversation(conversationId: string, userId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  if (!acc.canManage && !(await canControlAccess(admin, auth))) return { error: 'Só quem atende esta conversa pode retirar a liberação' }
  const { data: u } = await admin.from('users').select('name').eq('id', userId).maybeSingle()
  const { error } = await admin.from('crm_conversation_access').delete().eq('conversation_id', conversationId).eq('user_id', userId)
  if (error) return { error: error.message }
  await systemNote(admin, conversationId, `Liberação de ${u?.name ?? 'usuário'} retirada por ${whoLabel(auth)}.`)
  return { ok: true }
}

// Valor em negociação desta conversa (centavos; null = sem valor).
export async function setConversationValue(conversationId: string, cents: number | null) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (cents !== null && (!Number.isInteger(cents) || cents < 0 || cents > MAX_DEAL_CENTS)) return { error: 'Valor inválido' }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const { error } = await admin.from('crm_conversations').update({ deal_value: centsToDb(cents) }).eq('id', conversationId)
  if (error) return { error: error.message }
  return { ok: true }
}

// ─── Inbox ──────────────────────────────────────────────────────────────────

export interface CrmPerson {
  id: string
  name: string
  avatar_url: string | null
  avatar_color: string | null
}

export interface CrmLabel { id: string; name: string; color: string }

export interface ConversationRow {
  id: string
  instance_id: string
  remote_jid: string
  is_group: boolean
  is_restricted: boolean
  hide_signature: boolean // enviar sem a assinatura "*Nome:*" nesta conversa
  pinned: boolean // fixada no topo (por atendente)
  unread_count: number // mensagens do contato ainda não abertas por quem está vendo
  marked_unread: boolean // marcada manualmente como não lida
  stale_count: number // mensagens do contato já abertas e sem resposta há mais de 1 dia
  archived: boolean // arquivada por quem está vendo (volta sozinha quando o contato escreve)
  contact_id: string | null
  contact_type: string | null // categoria do contato vinculado (cliente, arquiteto…)
  contact_name_cache: string | null
  contact_photo_url: string | null
  assigned_user_id: string | null
  assigned_user_name: string | null
  assigned_user_avatar: CrmPerson | null
  // quem respondeu por último (humano, pelo sistema ou pelo celular do número); null se ninguém ainda
  last_reply_user: CrmPerson | null
  labels: CrmLabel[]
  stage_id: string | null
  deal_cents: number | null
  status: string
  last_message_at: string
  instance_label: string
  contact_name: string | null
  last_body: string | null
  last_at: string | null // hora da última mensagem (não conta avisos do sistema)
  last_direction: 'inbound' | 'outbound' | null // de quem foi a última mensagem
  next_followup: { id: string; due_at: string; assignee_id: string; note: string | null } | null
}

type ListScope = 'mine' | 'unassigned' | 'all' | 'groups'
const GROUP_LIKE = '%@g.us'

// scope: 'mine' (atendente logado, inclui as liberadas para ele), 'unassigned', 'all' e
// 'groups' (só grupos do WhatsApp — os outros escopos e o Quadro NUNCA mostram grupos).
// instanceIds: filtra por WhatsApp (vazio/undefined = todos os que ele enxerga)
export async function getCrmConversations(
  scope: ListScope = 'mine',
  limit = 200,
  instanceIds?: string[],
  onlyId?: string, // uma conversa só (link direto), com a mesma regra de quem pode ver
  labelIds?: string[], // só as que têm alguma destas etiquetas
) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error, items: [] as ConversationRow[] }

  const admin = createAdminClient()
  const vis = await loadScope(admin, auth.userId)
  const inList = (xs: string[]) => `(${xs.join(',')})`

  let q = admin
    .from('crm_conversations')
    .select(`
      id, instance_id, remote_jid, is_restricted, hide_signature, contact_id, contact_name_cache, contact_photo_url, assigned_user_id, stage_id, deal_value, status, last_message_at,
      crm_instances(label), contacts(name, type),
      assigned:users!crm_conversations_assigned_user_id_fkey(name, avatar_url, avatar_color)
    `)
    .eq('status', 'open')
    .order('last_message_at', { ascending: false })
    .limit(limit)

  // 1) o que ele pode ver (número aberto/dele, atribuída a ele, ou liberada)
  const visible = [
    ...(vis.instanceIds.length ? [`instance_id.in.${inList(vis.instanceIds)}`] : []),
    `assigned_user_id.eq.${auth.userId}`,
    ...(vis.sharedConvIds.length ? [`id.in.${inList(vis.sharedConvIds)}`] : []),
  ].join(',')

  if (onlyId) {
    q = q.or(visible).eq('id', onlyId)
  } else if (scope === 'groups') {
    q = q.or(visible).like('remote_jid', GROUP_LIKE)
  } else {
    q = q.not('remote_jid', 'like', GROUP_LIKE)
    if (scope === 'mine') {
      const mine = [
        `assigned_user_id.eq.${auth.userId}`,
        ...(vis.sharedConvIds.length ? [`id.in.${inList(vis.sharedConvIds)}`] : []),
      ].join(',')
      q = q.or(mine)
    } else {
      q = q.or(visible)
      if (scope === 'unassigned') q = q.is('assigned_user_id', null)
    }
  }

  if (instanceIds && instanceIds.length) q = q.in('instance_id', instanceIds)
  if (labelIds && labelIds.length) {
    const { data: tagged } = await admin.from('crm_conversation_labels').select('conversation_id').in('label_id', labelIds)
    const tids = Array.from(new Set((tagged ?? []).map((r: { conversation_id: string }) => r.conversation_id)))
    if (!tids.length) return { items: [] as ConversationRow[] }
    q = q.in('id', tids)
  }
  if (vis.hiddenConvIds.length) q = q.not('id', 'in', inList(vis.hiddenConvIds))
  if (auth.actedBy) {
    const blocked = await blockedInstanceIds(admin, auth.actedBy.id)
    if (blocked.length) q = q.not('instance_id', 'in', inList(blocked))
  }

  const { data, error } = await q
  if (error) return { error: error.message, items: [] as ConversationRow[] }

  const ids = (data ?? []).map((c: any) => c.id)
  const lastInfo = new Map<string, { preview: string | null; direction: 'inbound' | 'outbound' | null; replyUser: string | null; at: string | null }>()
  const labelsBy = new Map<string, CrmLabel[]>()
  const followupBy = new Map<string, NonNullable<ConversationRow['next_followup']>>()
  const unreadBy = new Map<string, { unread: number; marked: boolean; stale: number; archived: boolean }>()
  const pinsBy = new Map<string, string>() // conversa -> quando fixou
  const people = new Map<string, CrmPerson>()
  if (ids.length) {
    // a equipe é pequena: os usuários vêm junto, em vez de uma consulta a mais depois
    const [{ data: infos }, { data: ls }, { data: fus }, { data: unr }, { data: pins }, { data: us }] = await Promise.all([
      admin.rpc('crm_last_info', { conv_ids: ids }),
      admin.from('crm_conversation_labels').select('conversation_id, crm_labels(id, name, color)').in('conversation_id', ids),
      admin.from('tasks').select('id, crm_conversation_id, due_date, user_id, description').in('crm_conversation_id', ids).neq('status', 'done').order('due_date', { ascending: true }),
      admin.rpc('crm_unread_counts', { uid: auth.userId, conv_ids: ids }),
      admin.from('crm_conversation_pins').select('conversation_id, pinned_at').eq('user_id', auth.userId).in('conversation_id', ids),
      admin.from('users').select('id, name, avatar_url, avatar_color'),
    ])
    for (const u of us ?? []) people.set(u.id, { id: u.id, name: u.name, avatar_url: u.avatar_url ?? null, avatar_color: u.avatar_color ?? null })
    for (const pn of (pins ?? []) as any[]) pinsBy.set(pn.conversation_id, pn.pinned_at)
    for (const u of (unr ?? []) as any[]) unreadBy.set(u.conversation_id, { unread: u.unread ?? 0, marked: !!u.marked_unread, stale: u.stale ?? 0, archived: !!u.archived })
    for (const f of (fus ?? []) as any[]) {
      if (f.due_date && !followupBy.has(f.crm_conversation_id)) {
        followupBy.set(f.crm_conversation_id, { id: f.id, due_at: f.due_date, assignee_id: f.user_id, note: f.description ?? null })
      }
    }
    for (const r of (infos ?? []) as any[]) {
      lastInfo.set(r.conversation_id, {
        preview: r.created_at ? messagePreview({ message_type: r.message_type, body: r.body, file_name: r.file_name, deleted: r.deleted }) : null,
        direction: r.direction ?? null,
        replyUser: r.last_reply_user ?? null,
        at: r.created_at ?? null,
      })
    }
    for (const r of (ls ?? []) as any[]) {
      if (!r.crm_labels) continue
      const arr = labelsBy.get(r.conversation_id) ?? []
      arr.push(r.crm_labels as CrmLabel)
      labelsBy.set(r.conversation_id, arr)
    }
  }

  const items: ConversationRow[] = (data ?? []).map((c: any) => {
    const li = lastInfo.get(c.id)
    return {
      id: c.id,
      instance_id: c.instance_id,
      remote_jid: c.remote_jid,
      is_group: isGroupJid(c.remote_jid),
      is_restricted: !!c.is_restricted,
      hide_signature: !!c.hide_signature,
      pinned: pinsBy.has(c.id),
      unread_count: unreadBy.get(c.id)?.unread ?? 0,
      marked_unread: unreadBy.get(c.id)?.marked ?? false,
      stale_count: isGroupJid(c.remote_jid) ? 0 : (unreadBy.get(c.id)?.stale ?? 0),
      archived: unreadBy.get(c.id)?.archived ?? false,
      contact_id: c.contact_id,
      contact_type: c.contacts?.type ?? null,
      contact_name_cache: c.contact_name_cache,
      contact_photo_url: c.contact_photo_url ?? null,
      assigned_user_id: c.assigned_user_id,
      assigned_user_name: c.assigned?.name ?? null,
      assigned_user_avatar: c.assigned_user_id && c.assigned
        ? { id: c.assigned_user_id, name: c.assigned.name, avatar_url: c.assigned.avatar_url ?? null, avatar_color: c.assigned.avatar_color ?? null }
        : null,
      last_reply_user: people.get(li?.replyUser ?? '') ?? null,
      labels: (labelsBy.get(c.id) ?? []).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      stage_id: c.stage_id ?? null,
      deal_cents: dbValueToCents(c.deal_value),
      status: c.status,
      last_message_at: c.last_message_at,
      instance_label: c.crm_instances?.label ?? '—',
      contact_name: c.contacts?.name ?? c.contact_name_cache ?? null,
      last_body: li?.preview ?? null,
      last_at: li?.at ?? null,
      last_direction: li?.direction ?? null,
      next_followup: followupBy.get(c.id) ?? null,
    }
  })
  // fixadas primeiro (a que foi fixada por último no topo); o resto segue a ordem normal
  items.sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.pinned && b.pinned ? (pinsBy.get(b.id) ?? '').localeCompare(pinsBy.get(a.id) ?? '') : 0))

  return { items }
}

// Uma conversa avulsa, para abrir por link quando ela não está na lista carregada
// (outro WhatsApp no filtro, ou fora das 200 mais recentes).
export async function getCrmConversationRow(conversationId: string): Promise<ConversationRow | null> {
  const r = await getCrmConversations('all', 1, undefined, conversationId)
  return r.items[0] ?? null
}

// Quantas conversas há em cada aba (Minhas / Pendentes / Todas / Grupos), com a mesma
// regra de visibilidade da lista. Serve para avisar de conversas novas sem responsável.
export async function getCrmScopeCounts(instanceIds?: string[]) {
  const auth = await ensureStaff()
  if ('error' in auth) return { mine: 0, unassigned: 0, all: 0, groups: 0 }
  const admin = createAdminClient()
  const vis = await loadScope(admin, auth.userId)
  const inList = (xs: string[]) => `(${xs.join(',')})`
  const sharedClause = vis.sharedConvIds.length ? [`id.in.${inList(vis.sharedConvIds)}`] : []
  const visible = [
    ...(vis.instanceIds.length ? [`instance_id.in.${inList(vis.instanceIds)}`] : []),
    `assigned_user_id.eq.${auth.userId}`,
    ...sharedClause,
  ].join(',')
  const mine = [`assigned_user_id.eq.${auth.userId}`, ...sharedClause].join(',')

  const blocked = auth.actedBy ? await blockedInstanceIds(admin, auth.actedBy.id) : []
  const base = () => {
    let q = admin.from('crm_conversations').select('id', { count: 'exact', head: true }).eq('status', 'open')
    if (instanceIds && instanceIds.length) q = q.in('instance_id', instanceIds)
    if (blocked.length) q = q.not('instance_id', 'in', inList(blocked))
    if (vis.hiddenConvIds.length) q = q.not('id', 'in', inList(vis.hiddenConvIds))
    return q
  }
  const people = () => base().not('remote_jid', 'like', GROUP_LIKE)
  const [m, u, a, g] = await Promise.all([
    people().or(mine),
    people().or(visible).is('assigned_user_id', null),
    people().or(visible),
    // grupos: o mesmo grupo aparece em vários números; conta cada um uma vez só
    (() => {
      let q = admin.from('crm_conversations').select('remote_jid').eq('status', 'open').or(visible).like('remote_jid', GROUP_LIKE)
      if (instanceIds && instanceIds.length) q = q.in('instance_id', instanceIds)
      if (blocked.length) q = q.not('instance_id', 'in', inList(blocked))
      if (vis.hiddenConvIds.length) q = q.not('id', 'in', inList(vis.hiddenConvIds))
      return q
    })(),
  ])
  const groupJids = new Set(((g as any).data ?? []).map((r: { remote_jid: string }) => r.remote_jid))
  return { mine: m.count ?? 0, unassigned: u.count ?? 0, all: a.count ?? 0, groups: groupJids.size }
}

// Página de mensagens: as `limit` mais recentes (ou as anteriores a `before`), em ordem
// cronológica. Antes vinha o histórico inteiro a cada abertura e a cada mensagem nova.
export async function getCrmMessages(conversationId: string, opts: { before?: string | null; limit?: number } = {}) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error, items: [], hasMore: false }
  const admin = createAdminClient()
  const limit = Math.min(Math.max(opts.limit ?? 60, 1), 200)
  let q = admin
    .from('crm_messages')
    .select('id, direction, sender_user_id, from_phone, message_type, body, storage_path, file_name, mime_type, is_system, created_at, provider_message_id, reply_to_provider_id, reply_to_preview, deleted_at, edited_at, is_forwarded, drive_file_id, media_size, media_seconds, thumb, participant_name, participant_jid, signed, ad_context, team_sender_user_id, team_sender:users!crm_messages_team_sender_user_id_fkey(name, avatar_url, avatar_color), sender:users!crm_messages_sender_user_id_fkey(name, avatar_url, avatar_color), acted:users!crm_messages_acted_by_user_id_fkey(name, avatar_url, avatar_color), deleter:users!crm_messages_deleted_by_user_id_fkey(name)')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(limit + 1)
  // lte (e não lt): mensagens com o mesmo horário da mais antiga na tela não ficam de fora; a tela descarta as repetidas
  if (opts.before) q = q.lte('created_at', opts.before)
  // permissão, mensagens e reações em paralelo; o resultado só é devolvido se a permissão passar
  const [acc, { data: rows, error }, { data: reactRows }] = await Promise.all([
    convAccess(admin, auth, conversationId),
    q,
    admin.from('crm_message_reactions').select('target_provider_id, emoji, from_me, reactor_name').eq('conversation_id', conversationId),
  ])
  if (!acc.ok) return { error: acc.error, items: [], hasMore: false }
  if (error) return { error: error.message, items: [], hasMore: false }
  const hasMore = (rows ?? []).length > limit
  const data = (rows ?? []).slice(0, limit).reverse()
  // transcrição dos áudios (assistente do CRM; só existe nos números acompanhados)
  const audioIds = data.filter((m: any) => m.message_type === 'audio' && !m.deleted_at).map((m: any) => m.id)
  const transcriptBy = new Map<string, string>()
  if (audioIds.length) {
    const { data: trs } = await admin.from('crm_message_transcripts').select('message_id, text').in('message_id', audioIds).eq('status', 'done')
    for (const t of (trs ?? []) as any[]) if (t.text) transcriptBy.set(t.message_id, t.text)
  }
  const reactionsBy = new Map<string, { emoji: string; from_me: boolean; reactor_name: string | null }[]>()
  for (const r of (reactRows ?? []) as any[]) {
    const arr = reactionsBy.get(r.target_provider_id) ?? []
    arr.push({ emoji: r.emoji, from_me: !!r.from_me, reactor_name: r.reactor_name ?? null })
    reactionsBy.set(r.target_provider_id, arr)
  }
  return {
    hasMore,
    items: data.map((m: any) => {
      const deleted = !!m.deleted_at
      return {
        ...m,
        // mensagem apagada: o conteúdo não volta mais para a tela
        body: deleted ? null : m.body,
        storage_path: deleted ? null : m.storage_path,
        file_name: deleted ? null : m.file_name,
        sender_name: m.sender?.name ?? null,
        sender_avatar_url: m.sender?.avatar_url ?? null,
        sender_avatar_color: m.sender?.avatar_color ?? null,
        team_sender_name: m.team_sender?.name ?? null,
        team_sender_avatar_url: m.team_sender?.avatar_url ?? null,
        team_sender_avatar_color: m.team_sender?.avatar_color ?? null,
        acted_by_name: m.acted?.name ?? null,
        acted_by_avatar_url: m.acted?.avatar_url ?? null,
        acted_by_avatar_color: m.acted?.avatar_color ?? null,
        deleted_by_name: m.deleter?.name ?? null,
        transcript: deleted ? null : transcriptBy.get(m.id) ?? null,
        reactions: deleted || !m.provider_message_id ? [] : groupReactions(reactionsBy.get(m.provider_message_id) ?? []),
      }
    }),
  }
}

// Transferir o atendimento. Em número privado só quem atende/administra o número
// pode transferir, e o destino precisa ter acesso ao CRM.
export async function reassignConversation(conversationId: string, newUserId: string | null) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  if (!acc.canManage && !(await canControlAccess(admin, auth))) return { error: 'Só quem atende esta conversa pode transferi-la' }
  if ((acc.assignedUserId ?? null) === newUserId) return { ok: true }

  const everyone = await allActiveUsers()
  const { data: prevUser } = acc.assignedUserId
    ? await admin.from('users').select('name').eq('id', acc.assignedUserId).maybeSingle()
    : { data: null }
  let newName: string | null = null
  if (newUserId) {
    const target = everyone.find((u) => u.id === newUserId)
    if (!target) return { error: 'Usuário inválido ou inativo' }
    const grantErr = await grantCrmAccessIfNeeded(auth.isAdmin, target)
    if (grantErr) return { error: grantErr }
    newName = target.name
  }
  const { error } = await admin.from('crm_conversations').update({ assigned_user_id: newUserId }).eq('id', conversationId)
  if (error) return { error: error.message }
  // quem recebeu o atendimento não precisa mais da liberação avulsa
  if (newUserId) {
    await admin.from('crm_conversation_access').delete().eq('conversation_id', conversationId).eq('user_id', newUserId)
    await admin.from('crm_conversation_blocks').delete().eq('conversation_id', conversationId).eq('user_id', newUserId)
  }

  const from = prevUser?.name ?? 'ninguém'
  await systemNote(admin, conversationId, newUserId
    ? `Consultor alterado de ${from} para ${newName} por ${whoLabel(auth)}.`
    : `Consultor ${from} retirado por ${whoLabel(auth)}: conversa sem responsável.`)

  return { ok: true }
}

export async function linkConversationContact(conversationId: string, contactId: string | null) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const { error } = await admin
    .from('crm_conversations')
    // vincular a um contato de verdade limpa o apelido manual (contact_id
    // manda no nome exibido, via join em getCrmConversations).
    .update({ contact_id: contactId, contact_name_cache: null, contact_link_source: 'manual' })
    .eq('id', conversationId)
  if (error) return { error: error.message }
  return { ok: true }
}

// Trocar (ou desfazer) o contato vinculado — para corrigir um vínculo automático errado.
// Desvincular mantém o nome atual na conversa e impede o sistema de vincular de novo sozinho.
export async function changeConversationContact(conversationId: string, contactId: string | null) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const { data: conv } = await admin
    .from('crm_conversations')
    .select('contact_name_cache, remote_jid, contacts(name)')
    .eq('id', conversationId)
    .single()
  if (!conv) return { error: 'Conversa não encontrada' }
  if (isGroupJid(conv.remote_jid)) return { error: 'Grupos não têm contato vinculado' }

  if (contactId) {
    const { data: k } = await admin.from('contacts').select('id').eq('id', contactId).maybeSingle()
    if (!k) return { error: 'Contato não encontrado' }
  }
  const previousName = (conv as any).contacts?.name ?? conv.contact_name_cache ?? null
  const { error } = await admin
    .from('crm_conversations')
    .update(contactId
      ? { contact_id: contactId, contact_name_cache: null, contact_link_source: 'manual' }
      : { contact_id: null, contact_name_cache: previousName, contact_link_source: 'manual' })
    .eq('id', conversationId)
  if (error) return { error: error.message }
  return { ok: true }
}

// Dar um nome pra conversa sem vincular a um contato formal do sistema —
// pra quando quem manda mensagem não é (e não precisa virar) um cadastro.
export async function setConversationDisplayName(conversationId: string, name: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const trimmed = name.replace(/\s+/g, ' ').trim()
  if (trimmed.length > 80) return { error: 'Nome muito longo (máximo 80 letras)' }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  // Nome dado à mão fica travado: o nome do perfil do WhatsApp não sobrescreve mais.
  // Nome vazio destrava (volta ao nome automático do WhatsApp).
  const update = trimmed
    ? { contact_id: null, contact_name_cache: trimmed, contact_link_source: 'manual', name_locked: true }
    : { name_locked: false }
  const { error } = await admin.from('crm_conversations').update(update).eq('id', conversationId)
  if (error) return { error: error.message }
  return { ok: true }
}

export async function searchContactsForCrm(query: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  if (!query.trim()) return []
  const { data } = await createAdminClient()
    .from('contacts')
    .select('id, name, phone, type, company, email')
    .ilike('name', `%${query.trim()}%`)
    .limit(10)
  // também por telefone (3+ números)
  const digits = query.replace(/\D/g, '')
  if (digits.length >= 3) {
    const { data: byPhone } = await createAdminClient().from('contacts').select('id, name, phone, type, company, email').ilike('phone', `%${digits}%`).limit(10)
    const seen = new Set((data ?? []).map((d) => d.id))
    return [...(data ?? []), ...(byPhone ?? []).filter((d) => !seen.has(d.id))].slice(0, 12)
  }
  return data ?? []
}

// Mesma pessoa? compara telefones tolerando o 9º dígito brasileiro.
function phoneVariantsBr(raw: string): string[] {
  const d = (raw ?? '').replace(/\D/g, ''); const out = new Set<string>(); if (!d) return []
  out.add(d)
  if (d.startsWith('55') && d.length >= 12 && d.length <= 13) {
    const ddd = d.slice(2, 4), num = d.slice(4)
    if (num.length === 9 && num.startsWith('9')) out.add('55' + ddd + num.slice(1))
    if (num.length === 8) out.add('55' + ddd + '9' + num)
  }
  return Array.from(out)
}
function samePhoneBr(a: string, b: string): boolean {
  const av = new Set(phoneVariantsBr(a)); return phoneVariantsBr(b).some((v) => av.has(v))
}

// Telefone brasileiro em dígitos com DDI: garante o 55 quando vier sem.
function normalizeBrDigits(raw: string): string {
  let d = (raw ?? '').replace(/\D/g, '')
  if (!d) return ''
  if (!d.startsWith('55') && (d.length === 10 || d.length === 11)) d = '55' + d // número nacional (DDD+num)
  return d
}

// Abre a conversa com um número (ou cria, se ainda não existir) na instância informada.
// Confere o número no WhatsApp (via Evolution) para usar o JID certo e não duplicar.
export async function startCrmConversation(input: { phone: string; instanceId: string; contactId?: string | null }) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()

  // a instância precisa ser uma que a pessoa pode usar
  const opts = await getCrmInstanceOptions()
  if (!opts.some((o) => o.id === input.instanceId)) return { error: 'Você não tem acesso a este WhatsApp' }

  const digits = normalizeBrDigits(input.phone)
  if (digits.length < 10) return { error: 'Número inválido. Use DDD + número (ex.: 82 99999-9999).' }

  // resolve o JID canônico no WhatsApp
  let jid: string | null = null
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
      body: JSON.stringify({ action: 'resolve_number', instance_id: input.instanceId, phone: digits }),
    })
    const b = await res.json().catch(() => ({}))
    if (res.ok && b?.ok) {
      if (b.exists === false) return { error: 'Este número não tem WhatsApp.' }
      jid = b.jid ?? null
    }
  } catch { /* segue com o palpite abaixo */ }
  if (!jid) jid = `${digits}@s.whatsapp.net`

  // já existe conversa com esse número nessa instância? (pelo JID ou variações do telefone)
  const { data: existing } = await admin
    .from('crm_conversations')
    .select('id, remote_jid')
    .eq('instance_id', input.instanceId)
    .like('remote_jid', '%@s.whatsapp.net')
  const targetDigits = jid.split('@')[0]
  const found = (existing ?? []).find((c) => c.remote_jid === jid || samePhoneBr(c.remote_jid.split('@')[0], targetDigits))
  if (found) return { ok: true, conversationId: found.id, existed: true }

  // contato do sistema (se veio) para já dar nome à conversa
  let contactId: string | null = input.contactId ?? null
  let contactName: string | null = null
  if (!contactId) {
    const { data: byPhone } = await admin.from('contacts').select('id, name, phone')
    const hit = (byPhone ?? []).find((c) => c.phone && samePhoneBr(c.phone.replace(/\D/g, ''), targetDigits))
    if (hit) { contactId = hit.id; contactName = hit.name }
  } else {
    const { data: c } = await admin.from('contacts').select('name').eq('id', contactId).maybeSingle()
    contactName = c?.name ?? null
  }

  const { data: created, error } = await admin
    .from('crm_conversations')
    .insert({
      instance_id: input.instanceId,
      remote_jid: jid,
      contact_id: contactId,
      contact_link_source: contactId ? 'phone' : null,
      contact_name_cache: contactId ? null : contactName,
      assigned_user_id: auth.actedBy?.id ?? auth.userId,
      status: 'open',
    })
    .select('id')
    .single()
  if (error) return { error: error.message }
  return { ok: true, conversationId: created.id, existed: false }
}

// Encaminhar uma mensagem (texto) para outras conversas, com o selo "Encaminhada".
export async function forwardCrmMessage(messageId: string, targetConversationIds: string[]) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const cols = 'id, conversation_id, message_type, body, deleted_at, storage_path, drive_file_id, file_name, mime_type, media_size'
  let { data: m } = await admin.from('crm_messages').select(cols).eq('id', messageId).maybeSingle()
  if (!m || m.deleted_at) return { error: 'Mensagem não encontrada' }
  const srcAcc = await convAccess(admin, auth, m.conversation_id)
  if (!srcAcc.ok) return { error: srcAcc.error }
  const targets = Array.from(new Set((targetConversationIds ?? []).filter(Boolean))).slice(0, 20)
  if (!targets.length) return { error: 'Escolha para quem encaminhar' }

  const isMedia = MEDIA_TYPES.includes(m.message_type)
  const text = (m.body ?? '').trim()
  // Arquivo: precisa estar no sistema (Supabase) para sair pelo WhatsApp. Ainda não baixado do
  // WhatsApp: baixa agora; se está só no Drive: copia uma vez para o Supabase (a rotina de
  // limpeza devolve ao Drive depois) e todas as conversas usam a mesma cópia.
  let storagePath: string | null = null
  if (isMedia) {
    if (!m.storage_path && !m.drive_file_id) {
      const d = await downloadCrmMedia(m.id)
      if ('error' in d && d.error) return { error: d.error }
      m = (await admin.from('crm_messages').select(cols).eq('id', messageId).maybeSingle()).data ?? m
    }
    if (m.media_size && m.media_size > CRM_ATTACH_MAX_BYTES) return { error: 'Arquivo acima de 16 MB: o WhatsApp não aceita encaminhar por aqui' }
    storagePath = m.storage_path ?? null
    if (!storagePath && m.drive_file_id) {
      const res = await driveDownload(m.drive_file_id)
      if (!res.ok) return { error: `Não foi possível ler o arquivo no Drive (${res.status})` }
      const bytes = new Uint8Array(await res.arrayBuffer())
      if (bytes.byteLength > CRM_ATTACH_MAX_BYTES) return { error: 'Arquivo acima de 16 MB: o WhatsApp não aceita encaminhar por aqui' }
      const safe = (m.file_name ?? 'arquivo').replace(/[^\w.\- ]+/g, '_').trim().slice(-120) || 'arquivo'
      storagePath = `forwards/${Date.now()}_${safe}`
      const { error: upErr } = await admin.storage.from('crm-attachments').upload(storagePath, bytes, { contentType: m.mime_type ?? 'application/octet-stream' })
      if (upErr) return { error: upErr.message }
    }
    if (!storagePath) return { error: 'Arquivo indisponível para encaminhar' }
  } else if (!text) {
    return { error: 'Esta mensagem não tem conteúdo para encaminhar' }
  }

  let sent = 0
  const errors: string[] = []
  for (const cid of targets) {
    if (cid === m.conversation_id) continue
    const acc = await convAccess(admin, auth, cid)
    if (!acc.ok) { errors.push(acc.error); continue }
    const r = isMedia
      ? await sendCrmMessage({ conversationId: cid, storagePath: storagePath!, fileName: m.file_name ?? 'arquivo', mimeType: m.mime_type ?? undefined, text: text || undefined, forwarded: true })
      : await sendCrmMessage({ conversationId: cid, text, forwarded: true })
    if ('error' in r && r.error) errors.push(r.error); else sent++
  }
  if (!sent) return { error: errors[0] ?? 'Não foi possível encaminhar' }
  return { ok: true, sent }
}

// ─── Envio de mensagem (upload direto do browser + chamada da Edge Function) ─

const CRM_ATTACH_MAX_BYTES = 16 * 1024 * 1024 // limite da Evolution pra mídia é mais apertado que 25 MB

export async function createCrmAttachmentUpload(input: { conversationId: string; fileName: string; sizeBytes: number }) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (input.sizeBytes > CRM_ATTACH_MAX_BYTES) return { error: 'Arquivo acima de 16 MB' }
  const acc = await convAccess(createAdminClient(), auth, input.conversationId)
  if (!acc.ok) return { error: acc.error }

  const safe = input.fileName.replace(/[^\w.\- ]+/g, '_').trim().slice(-120) || `arquivo-${Date.now()}`
  const storagePath = `${input.conversationId}/${Date.now()}_${safe}`
  const { data, error } = await createAdminClient().storage
    .from('crm-attachments')
    .createSignedUploadUrl(storagePath)
  if (error || !data) return { error: error?.message ?? 'Não foi possível preparar o envio' }
  return { path: data.path, token: data.token }
}

// Quem foi mencionado recebe o aviso (cartão na tela + push) e passa a ter a conversa liberada para
// conseguir abrir o link — exceto quem foi bloqueado nela. Não avisa a própria pessoa.
async function notifyTeamMentions(db: ReturnType<typeof createAdminClient>, a: { conversationId: string; messageId: string | null; byUserId: string; userIds: string[]; text: string }) {
  const ids = Array.from(new Set(a.userIds)).filter((id) => id && id !== a.byUserId).slice(0, 10)
  if (!ids.length) return
  const [{ data: users }, { data: by }, { data: blocks }, { data: conv }] = await Promise.all([
    db.from('users').select('id').in('id', ids),
    db.from('users').select('name, avatar_url').eq('id', a.byUserId).maybeSingle(),
    db.from('crm_conversation_blocks').select('user_id').eq('conversation_id', a.conversationId).in('user_id', ids),
    db.from('crm_conversations').select('remote_jid, contact_name_cache, contacts(name)').eq('id', a.conversationId).maybeSingle(),
  ])
  const blocked = new Set((blocks ?? []).map((b: any) => b.user_id as string))
  const valid = (users ?? []).map((u: any) => u.id as string).filter((id) => !blocked.has(id))
  if (!valid.length) return
  const convName = (conv as any)?.contacts?.name ?? (conv as any)?.contact_name_cache ?? String((conv as any)?.remote_jid ?? '').split('@')[0]
  const preview = a.text.replace(/\s+/g, ' ').trim().slice(0, 160)
  await db.from('crm_conversation_access').upsert(valid.map((user_id) => ({ conversation_id: a.conversationId, user_id, granted_by: a.byUserId })), { onConflict: 'conversation_id,user_id', ignoreDuplicates: true })
  const { data: rows } = await db.from('crm_mentions').insert(valid.map((mentioned_user_id) => ({ conversation_id: a.conversationId, message_id: a.messageId, mentioned_user_id, by_user_id: a.byUserId, preview, by_name: (by as any)?.name ?? null, by_photo: (by as any)?.avatar_url ?? null, conv_name: convName }))).select('id, mentioned_user_id')
  const byName = (by as any)?.name ?? 'Alguém'
  for (const r of rows ?? []) {
    await sendMentionPush([r.mentioned_user_id as string], { title: `${byName} te mencionou`, body: `${convName}: ${preview}`, icon: (by as any)?.avatar_url ?? null, conversationId: a.conversationId, mentionId: r.id as string })
  }
}

export async function sendCrmMessage(input: {
  conversationId: string
  text?: string
  storagePath?: string
  fileName?: string
  mimeType?: string
  isVoiceNote?: boolean
  replyToMessageId?: string // responder (citar) uma mensagem desta conversa
  mentioned?: string[] // grupo: JIDs mencionados (o texto traz "@<número>")
  mentionAll?: boolean
  mentionedUserIds?: string[] // conversa individual: pessoas da equipe mencionadas (@Paulo) — só avisa
  forwarded?: boolean // marca como "Encaminhada"
}) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (!input.text?.trim() && !input.storagePath) return { error: 'Mensagem vazia' }
  const adminDb = createAdminClient()
  const acc = await convAccess(adminDb, auth, input.conversationId)
  if (!acc.ok) return { error: acc.error }

  let quotedProviderId: string | null = null
  let quotedText: string | null = null
  if (input.replyToMessageId) {
    const { data: parent } = await adminDb
      .from('crm_messages')
      .select('provider_message_id, message_type, body, file_name, deleted_at, conversation_id')
      .eq('id', input.replyToMessageId)
      .maybeSingle()
    if (!parent || parent.conversation_id !== input.conversationId) return { error: 'A mensagem a responder não foi encontrada nesta conversa' }
    if (parent.deleted_at) return { error: 'Não dá para responder uma mensagem apagada' }
    if (!parent.provider_message_id) return { error: 'Esta mensagem não pode ser respondida (sem identificador do WhatsApp)' }
    quotedProviderId = parent.provider_message_id
    quotedText = messagePreview({ message_type: parent.message_type, body: parent.body, file_name: parent.file_name })
  }

  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        'x-internal-call': '1',
      },
      body: JSON.stringify({
        conversation_id: input.conversationId,
        sender_user_id: auth.userId,
        acted_by_user_id: auth.actedBy?.id ?? null,
        text: input.text ?? null,
        storage_path: input.storagePath ?? null,
        file_name: input.fileName ?? null,
        mime_type: input.mimeType ?? null,
        is_voice_note: input.isVoiceNote ?? false,
        quoted_provider_id: quotedProviderId,
        quoted_text: quotedText,
        mentioned: input.mentioned ?? [],
        mention_all: !!input.mentionAll,
        forwarded: !!input.forwarded,
        no_signature: !(await signsMessages(auth)),
      }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || !body?.sent) return await sendFailed(adminDb, input.conversationId, auth.userId, body?.error ?? 'Falha ao enviar')
    const messageId = (body.message_id as string | null) ?? null
    if (input.mentionedUserIds?.length) {
      // não segura o envio: se o aviso falhar, a mensagem já foi
      await notifyTeamMentions(adminDb, { conversationId: input.conversationId, messageId, byUserId: auth.actedBy?.id ?? auth.userId, userIds: input.mentionedUserIds, text: input.text ?? '' }).catch((e) => console.warn('menção falhou', e?.message))
    }
    return { ok: true, messageId }
  } catch (e: any) {
    return await sendFailed(adminDb, input.conversationId, auth.userId, e?.message ?? 'Falha ao enviar')
  }
}

// Envio que não saiu: traduz o motivo para a pessoa e deixa registrado no histórico de eventos
// (a tela mostra "não enviada"; aqui fica o porquê, para depois saber o que foi e o que não foi).
async function sendFailed(admin: ReturnType<typeof createAdminClient>, conversationId: string, userId: string, raw: string) {
  const down = /timed out|timeout|ETIMEDOUT|ECONN|EHOSTUNREACH|error sending request|fetch failed|evolution_5\d\d|evolution_(502|503|504)/i.test(raw)
  const friendly = down
    ? 'O servidor do WhatsApp não respondeu: a mensagem NÃO foi enviada. Tente de novo quando a faixa vermelha sumir.'
    : raw
  try {
    const { data: c } = await admin.from('crm_conversations').select('contact_name_cache, remote_jid, contacts(name)').eq('id', conversationId).maybeSingle()
    const who = (c as any)?.contacts?.name ?? c?.contact_name_cache ?? c?.remote_jid?.split('@')[0] ?? 'conversa'
    await admin.from('crm_health_events').insert({
      component: 'envio', kind: 'send_failed',
      message: `Mensagem para ${who} NÃO foi enviada: ${down ? 'servidor do WhatsApp sem resposta' : raw.slice(0, 160)}.`,
      meta: { conversation_id: conversationId, user_id: userId, raw: raw.slice(0, 300) },
    })
  } catch { /* o registro não pode atrapalhar a resposta */ }
  return { error: friendly }
}

// ─── Arquivos no Google Drive (baixados só quando alguém pede) ─────────────

const MEDIA_TYPES = ['image', 'video', 'audio', 'document']

// "Baixar": busca o arquivo no WhatsApp (via Evolution) e guarda no Drive da Luknos.
export async function downloadCrmMedia(messageId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const { data: m } = await admin
    .from('crm_messages')
    .select('id, conversation_id, message_type, storage_path, drive_file_id, file_name, mime_type, created_at, deleted_at')
    .eq('id', messageId)
    .maybeSingle()
  if (!m || m.deleted_at || !MEDIA_TYPES.includes(m.message_type)) return { error: 'Arquivo não encontrado' }
  const acc = await convAccess(admin, auth, m.conversation_id)
  if (!acc.ok) return { error: acc.error }
  if (m.drive_file_id || m.storage_path) return { ok: true }
  try {
    await fetchCrmMediaToDrive(m)
    return { ok: true }
  } catch (e: any) {
    return { error: e?.message ?? 'Não foi possível baixar o arquivo' }
  }
}

// Para a rota que entrega o arquivo do Drive: confere quem pede e devolve o que é preciso.
export async function crmMediaForViewer(messageId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return null
  const admin = createAdminClient()
  const { data: m } = await admin
    .from('crm_messages')
    .select('id, conversation_id, drive_file_id, file_name, mime_type, media_size, deleted_at')
    .eq('id', messageId)
    .maybeSingle()
  if (!m?.drive_file_id || m.deleted_at) return null
  const acc = await convAccess(admin, auth, m.conversation_id)
  if (!acc.ok) return null
  const { data: blob } = await admin.from('crm_media_blobs').select('web_view_link, size').eq('drive_file_id', m.drive_file_id).maybeSingle()
  return {
    driveFileId: m.drive_file_id as string,
    fileName: (m.file_name as string | null) ?? 'arquivo',
    mimeType: (m.mime_type as string | null) ?? 'application/octet-stream',
    size: Number(m.media_size ?? blob?.size ?? 0) || null,
    webViewLink: (blob?.web_view_link as string | null) ?? null,
  }
}

export async function getCrmAttachmentUrl(storagePath: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  // o caminho começa com o id da conversa: confere o acesso a ela
  const convId = storagePath.split('/')[0]
  const acc = await convAccess(createAdminClient(), auth, convId)
  if (!acc.ok) return { error: acc.error }
  const { data, error } = await createAdminClient().storage
    .from('crm-attachments')
    .createSignedUrl(storagePath, 300)
  if (error) return { error: error.message }
  return { url: data.signedUrl }
}

// Sincroniza nome (do contato salvo no celular) e foto de perfil para todas as
// conversas abertas, chamando a Evolution API para cada instância CRM.
export async function syncCrmContactInfo() {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }

  const admin = createAdminClient()

  const { data: convs, error: convErr } = await admin
    .from('crm_conversations')
    .select('id, remote_jid, contact_id, contact_name_cache, name_locked, crm_instances(instance_name, is_active)')
    .eq('status', 'open')
    .limit(300)

  if (convErr) return { error: convErr.message }

  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

  let updated = 0
  const errors: string[] = []

  for (const conv of convs ?? []) {
    const instance = (conv as any).crm_instances
    if (!instance?.is_active || !instance?.instance_name) continue

    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/crm-evolution-setup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${SERVICE_KEY}`,
          'x-internal-call': '1',
        },
        body: JSON.stringify({
          action: 'contact_info',
          instance_name: instance.instance_name,
          remote_jid: conv.remote_jid,
        }),
      })
      const r = await res.json().catch(() => ({}))

      if (r.error) { errors.push(r.error); continue }

      const updates: Record<string, string | null> = {}
      const resolvedName = r.name ?? r.pushName ?? null
      if (resolvedName && resolvedName !== conv.contact_name_cache && !conv.contact_id && !conv.name_locked) {
        updates.contact_name_cache = resolvedName
      }
      if (r.photo_url) updates.contact_photo_url = r.photo_url

      if (Object.keys(updates).length > 0) {
        await admin.from('crm_conversations').update(updates).eq('id', conv.id)
        updated++
      }
    } catch (e: any) {
      errors.push(e?.message ?? 'erro')
    }
  }

  return { ok: true, updated, errors: errors.length ? errors : undefined }
}


// ─── Kanban (etapas de venda) ───────────────────────────────────────────────
// Ler/mover cartões: qualquer staff. Criar/editar/excluir/reordenar colunas: admin.

export async function getCrmStages(): Promise<CrmStage[]> {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  const { data } = await createAdminClient()
    .from('crm_stages')
    .select('id, name, color, position, restart_on_inbound')
    .order('position')
    .order('created_at')
  return (data ?? []) as CrmStage[]
}

export async function createCrmStage(input: { name: string; color: string; restart_on_inbound?: boolean }) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const v = validateStageInput(input)
  if ('error' in v) return { error: v.error }

  const admin = createAdminClient()
  const { data: existing } = await admin.from('crm_stages').select('name, position')
  const rows = existing ?? []
  if (rows.length >= MAX_STAGES) return { error: `Limite de ${MAX_STAGES} colunas atingido` }
  if (rows.some((r) => sameStageName(r.name, v.name))) return { error: 'Já existe uma coluna com esse nome' }

  const position = rows.reduce((m, r) => Math.max(m, r.position), -1) + 1
  const { data, error } = await admin
    .from('crm_stages')
    .insert({ name: v.name, color: v.color, position, restart_on_inbound: v.restart_on_inbound })
    .select('id, name, color, position, restart_on_inbound')
    .single()
  if (error) return { error: error.code === '23505' ? 'Já existe uma coluna com esse nome' : error.message }
  return { ok: true, stage: data as CrmStage }
}

export async function updateCrmStage(id: string, input: { name: string; color: string; restart_on_inbound?: boolean }) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const v = validateStageInput(input)
  if ('error' in v) return { error: v.error }

  const admin = createAdminClient()
  const { data: others } = await admin.from('crm_stages').select('id, name').neq('id', id)
  if ((others ?? []).some((r) => sameStageName(r.name, v.name))) return { error: 'Já existe uma coluna com esse nome' }

  const { data, error } = await admin
    .from('crm_stages')
    .update({ name: v.name, color: v.color, restart_on_inbound: v.restart_on_inbound })
    .eq('id', id)
    .select('id')
  if (error) return { error: error.code === '23505' ? 'Já existe uma coluna com esse nome' : error.message }
  if (!data?.length) return { error: 'Coluna não existe mais (outra pessoa pode ter excluído). Atualize a página.' }
  return { ok: true }
}

// Excluir uma coluna NÃO apaga conversas: elas voltam para a primeira coluna.
// Não deixa excluir a última (o quadro ficaria sem onde mostrar as conversas).
export async function deleteCrmStage(id: string) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const { count } = await admin.from('crm_stages').select('id', { count: 'exact', head: true })
  if ((count ?? 0) <= 1) return { error: 'O quadro precisa ter ao menos uma coluna' }
  const { error } = await admin.from('crm_stages').delete().eq('id', id)
  if (error) return { error: error.message }
  // renumera as restantes (0..n-1) para não ficar buraco na ordem
  const { data: rest } = await admin.from('crm_stages').select('id').order('position').order('created_at')
  for (let i = 0; i < (rest ?? []).length; i++) {
    await admin.from('crm_stages').update({ position: i }).eq('id', rest![i].id)
  }
  return { ok: true }
}

// Recebe a lista COMPLETA de ids na nova ordem.
export async function reorderCrmStages(orderedIds: string[]) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  if (new Set(orderedIds).size !== orderedIds.length) return { error: 'Ordem inválida' }
  const admin = createAdminClient()
  const { data: current } = await admin.from('crm_stages').select('id')
  const known = new Set((current ?? []).map((r) => r.id))
  if (orderedIds.length !== known.size || orderedIds.some((i) => !known.has(i))) {
    return { error: 'As colunas mudaram enquanto você editava. Atualize a página.' }
  }
  for (let i = 0; i < orderedIds.length; i++) {
    const { error } = await admin.from('crm_stages').update({ position: i }).eq('id', orderedIds[i])
    if (error) return { error: error.message }
  }
  return { ok: true }
}

export async function moveConversationToStage(conversationId: string, stageId: string | null) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  if (stageId) {
    const { data: st } = await admin.from('crm_stages').select('id').eq('id', stageId).maybeSingle()
    if (!st) return { error: 'Essa coluna não existe mais. Atualize a página.' }
  }
  const { data, error } = await admin
    .from('crm_conversations')
    .update({ stage_id: stageId })
    .eq('id', conversationId)
    .select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'Conversa não encontrada' }
  return { ok: true }
}


// ─── Painel "Dados do contato" ──────────────────────────────────────────────

export interface PanelMedia {
  id: string
  path: string
  file_name: string | null
  mime_type: string | null
  created_at: string
  direction: 'inbound' | 'outbound'
  url?: string | null // só para imagens (miniatura)
}

export interface ContactPanelData {
  is_group: boolean
  link_source: 'phone' | 'name' | 'manual' | null
  phone_digits: string
  display_name: string
  photo_url: string | null
  instance_label: string
  created_at: string
  stage: { name: string; color: string } | null
  deal_cents: number | null
  assigned: CrmPerson | null
  stats: { inbound: number; outbound: number; last_inbound_at: string | null; last_outbound_at: string | null }
  contact: { id: string; name: string; type: string; company: string | null; email: string | null; phone: string | null; notes: string | null; linked: boolean } | null
  quotes: {
    id: string; number: number | null; date: string | null; category: string | null; status: string; value: number | null
    role: 'cliente' | 'arquiteto'
    is_open: boolean
    party: { name: string; role: 'cliente' | 'especificador' } | null // o outro lado do orçamento
    negotiation: { temperature: string; final_value: number | null; loss_reason: string | null } | null
  }[]
  quotes_restricted: boolean // vendedor só vê os orçamentos em que atua
  solicitations: { id: string; number: number; title: string | null; work_stage: string | null; created_at: string }[]
  other_conversations: { id: string; instance_label: string; created_at: string; last_message_at: string; stage_name: string | null }[]
  media: { images: PanelMedia[]; documents: PanelMedia[]; audios: PanelMedia[]; videos: PanelMedia[]; total: number }
  links: { url: string; at: string }[]
}

const PANEL_LIST_LIMIT = 60

export async function getContactPanel(conversationId: string): Promise<ContactPanelData | { error: string }> {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error ?? 'Sem permissão' }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }

  const { data: c } = await admin
    .from('crm_conversations')
    .select(`id, instance_id, remote_jid, contact_id, contact_name_cache, contact_photo_url, contact_link_source, assigned_user_id, stage_id, deal_value, created_at,
      crm_instances(label), contacts(id, name, type, company, email, phone, notes),
      assigned:users!crm_conversations_assigned_user_id_fkey(name, avatar_url, avatar_color)`)
    .eq('id', conversationId)
    .single()
  if (!c) return { error: 'Conversa não encontrada' }
  const conv: any = c
  const digits = onlyDigits(conv.remote_jid.split('@')[0])

  // contato do sistema: o vinculado, ou — se não houver — um com o mesmo telefone (sugestão)
  const isGroup = isGroupJid(conv.remote_jid)
  let contact: ContactPanelData['contact'] = null
  if (isGroup) {
    contact = null
  } else if (conv.contacts) {
    contact = { ...conv.contacts, linked: true }
  } else {
    const { data: all } = await admin.from('contacts').select('id, name, type, company, email, phone, notes').not('phone', 'is', null)
    const hit = (all ?? []).find((x) => samePhone(x.phone, digits))
    if (hit) contact = { ...(hit as any), linked: false }
  }

  // orçamentos do contato (como cliente ou arquiteto). Vendedor só vê os dele.
  let quotes: ContactPanelData['quotes'] = []
  if (contact) {
    const { data: qs } = await admin
      .from('quotes')
      .select('id, number, client_id, architect_id, category, status, quoted_value, quote_date, created_at')
      .or(`client_id.eq.${contact.id},architect_id.eq.${contact.id}`)
      .order('created_at', { ascending: false })
      .limit(50)
    let rows = qs ?? []
    if (!auth.viewAsAdmin && rows.length) {
      const { data: owners } = await admin.from('quote_owners').select('quote_id').eq('user_id', auth.userId).in('quote_id', rows.map((r) => r.id))
      const mine = new Set((owners ?? []).map((o) => o.quote_id))
      rows = rows.filter((r) => mine.has(r.id))
    }
    const { data: negs } = rows.length
      ? await admin.from('negotiations').select('quote_id, temperature, final_value, loss_reason').in('quote_id', rows.map((r) => r.id))
      : { data: [] as any[] }
    const negBy = new Map((negs ?? []).map((n) => [n.quote_id, n]))
    // nome do outro lado (se ele é o especificador, mostra o cliente; e vice-versa)
    const otherIds = Array.from(new Set(rows.map((r) => (r.client_id === contact!.id ? r.architect_id : r.client_id)).filter(Boolean))) as string[]
    const { data: others } = otherIds.length ? await admin.from('contacts').select('id, name').in('id', otherIds) : { data: [] as any[] }
    const nameBy = new Map((others ?? []).map((o) => [o.id, o.name as string]))
    quotes = rows.map((r) => {
      const n: any = negBy.get(r.id)
      const otherId = r.client_id === contact!.id ? r.architect_id : r.client_id
      return {
        id: r.id,
        number: r.number ?? null,
        date: (r.quote_date as string | null) ?? (r.created_at as string),
        category: (r.category as string | null) ?? null,
        status: String(r.status),
        value: r.quoted_value === null || r.quoted_value === undefined ? null : Number(r.quoted_value),
        role: r.client_id === contact!.id ? 'cliente' : 'arquiteto',
        is_open: isOpenQuote(n ? { temperature: String(n.temperature) } : null),
        party: otherId && nameBy.get(otherId) ? { name: nameBy.get(otherId)!, role: r.client_id === contact!.id ? 'especificador' : 'cliente' } : null,
        negotiation: n ? { temperature: String(n.temperature), final_value: n.final_value === null ? null : Number(n.final_value), loss_reason: n.loss_reason ?? null } : null,
      }
    })
  }

  // mesmo telefone em outros WhatsApps (só os que o usuário pode ver)
  const vis = await loadScope(admin, auth.userId)
  const jids = phoneVariants(digits).map((d) => `${d}@s.whatsapp.net`)
  const { data: others } = await admin
    .from('crm_conversations')
    .select('id, instance_id, assigned_user_id, created_at, last_message_at, stage_id, crm_instances(label)')
    .in('remote_jid', jids)
    .neq('id', conversationId)
  const stageRows = await getCrmStages()
  const stageName = new Map(stageRows.map((st) => [st.id, st.name]))
  const blockedPanel = auth.actedBy ? await blockedInstanceIds(admin, auth.actedBy.id) : []
  const otherConversations = (others ?? [])
    .filter((o: any) => !blockedPanel.includes(o.instance_id) && !vis.hiddenConvIds.includes(o.id))
    .filter((o: any) => vis.instanceIds.includes(o.instance_id) || o.assigned_user_id === auth.userId || vis.sharedConvIds.includes(o.id))
    .map((o: any) => ({ id: o.id, instance_label: o.crm_instances?.label ?? '—', created_at: o.created_at, last_message_at: o.last_message_at, stage_name: o.stage_id ? stageName.get(o.stage_id) ?? null : null }))

  // mensagens: contagem + mídias + links
  const count = (dir: 'inbound' | 'outbound') =>
    admin.from('crm_messages').select('id', { count: 'exact', head: true }).eq('conversation_id', conversationId).eq('direction', dir).eq('is_system', false)
  const [inC, outC, lastIn, lastOut, mediaRows, bodyRows] = await Promise.all([
    count('inbound'),
    count('outbound'),
    admin.from('crm_messages').select('created_at').eq('conversation_id', conversationId).eq('direction', 'inbound').eq('is_system', false).order('created_at', { ascending: false }).limit(1),
    admin.from('crm_messages').select('created_at').eq('conversation_id', conversationId).eq('direction', 'outbound').eq('is_system', false).order('created_at', { ascending: false }).limit(1),
    admin.from('crm_messages').select('id, storage_path, drive_file_id, file_name, mime_type, created_at, direction').eq('conversation_id', conversationId).is('deleted_at', null).or('storage_path.not.is.null,drive_file_id.not.is.null').order('created_at', { ascending: false }).limit(400),
    admin.from('crm_messages').select('body, created_at').eq('conversation_id', conversationId).eq('is_system', false).ilike('body', '%http%').order('created_at', { ascending: false }).limit(200),
  ])

  const media: ContactPanelData['media'] = { images: [], documents: [], audios: [], videos: [], total: 0 }
  for (const m of mediaRows.data ?? []) {
    // arquivo no Drive: "drive:<id da mensagem>" (abre pela rota /api/crm/media)
    const item: PanelMedia = { id: m.id, path: m.storage_path ?? `drive:${m.id}`, file_name: m.file_name, mime_type: m.mime_type, created_at: m.created_at, direction: m.direction as 'inbound' | 'outbound' }
    const mt = (m.mime_type ?? '').toLowerCase()
    const bucket = mt.startsWith('image/') ? media.images : mt.startsWith('audio/') ? media.audios : mt.startsWith('video/') ? media.videos : media.documents
    bucket.push(item)
    media.total++
  }
  // miniaturas das imagens mais recentes
  const thumbs = media.images.slice(0, 24)
  for (const t of thumbs) if (t.path.startsWith('drive:')) t.url = `/api/crm/media/${t.id}`
  const inSupabase = thumbs.filter((t) => !t.path.startsWith('drive:'))
  if (inSupabase.length) {
    const { data: signed } = await admin.storage.from('crm-attachments').createSignedUrls(inSupabase.map((t) => t.path), 600)
    const byPath = new Map((signed ?? []).map((x) => [x.path, x.signedUrl]))
    for (const t of inSupabase) t.url = byPath.get(t.path) ?? null
  }
  media.images = media.images.slice(0, PANEL_LIST_LIMIT)
  media.documents = media.documents.slice(0, PANEL_LIST_LIMIT)
  media.audios = media.audios.slice(0, PANEL_LIST_LIMIT)
  media.videos = media.videos.slice(0, PANEL_LIST_LIMIT)

  const seen = new Set<string>()
  const links: ContactPanelData['links'] = []
  for (const r of bodyRows.data ?? []) {
    for (const url of extractLinks(r.body)) {
      if (seen.has(url)) continue
      seen.add(url)
      links.push({ url, at: r.created_at })
      if (links.length >= PANEL_LIST_LIMIT) break
    }
    if (links.length >= PANEL_LIST_LIMIT) break
  }

  // Solicitações do contato
  // (individual: como cliente ou especificador; grupo: pelo contato do grupo
  // ou pelas conversas do grupo de onde a solicitação foi criada)
  let solicitations: ContactPanelData['solicitations'] = []
  {
    const ors: string[] = []
    if (contact?.id) ors.push(`client_id.eq.${contact.id}`, `architect_id.eq.${contact.id}`)
    if (isGroup) {
      const gc = await groupContactFor(admin, conv.remote_jid, conv.contact_name_cache ?? '')
      if (gc) ors.push(`client_id.eq.${gc.id}`, `architect_id.eq.${gc.id}`)
      const { data: gconvs } = await admin.from('crm_conversations').select('id').eq('remote_jid', conv.remote_jid)
      const ids = (gconvs ?? []).map((g: any) => g.id)
      if (ids.length) ors.push(`crm_conversation_id.in.(${ids.join(',')})`)
    }
    if (ors.length) {
      const { data: sRows } = await admin.from('solicitations').select('id, number, title, work_stage, created_at')
        .is('deleted_at', null).or(ors.join(',')).order('created_at', { ascending: false }).limit(10)
      solicitations = await withCurrentStage(admin, (sRows ?? []) as typeof solicitations)
    }
  }

  const st = conv.stage_id ? stageRows.find((x) => x.id === conv.stage_id) : stageRows[0]
  return {
    is_group: isGroup,
    link_source: (conv.contact_link_source as 'phone' | 'name' | 'manual' | null) ?? null,
    phone_digits: digits,
    display_name: conv.contacts?.name ?? conv.contact_name_cache ?? digits,
    photo_url: conv.contact_photo_url ?? null,
    instance_label: conv.crm_instances?.label ?? '—',
    created_at: conv.created_at,
    stage: st ? { name: st.name, color: st.color } : null,
    deal_cents: dbValueToCents(conv.deal_value),
    assigned: conv.assigned_user_id && conv.assigned ? { id: conv.assigned_user_id, name: conv.assigned.name, avatar_url: conv.assigned.avatar_url ?? null, avatar_color: conv.assigned.avatar_color ?? null } : null,
    stats: { inbound: inC.count ?? 0, outbound: outC.count ?? 0, last_inbound_at: lastIn.data?.[0]?.created_at ?? null, last_outbound_at: lastOut.data?.[0]?.created_at ?? null },
    contact,
    quotes,
    quotes_restricted: !auth.viewAsAdmin,
    solicitations,
    other_conversations: otherConversations,
    media,
    links,
  }
}


// ─── Contato a partir da conversa (painel "Dados do contato") ───────────────

// O contato precisa ser o vinculado à conversa ou o que tem o mesmo telefone.
async function contactBelongsToConversation(admin: Admin, conversationId: string, contactId: string) {
  const { data: c } = await admin.from('crm_conversations').select('contact_id, remote_jid').eq('id', conversationId).single()
  if (!c) return false
  if (c.contact_id === contactId) return true
  const { data: k } = await admin.from('contacts').select('phone').eq('id', contactId).maybeSingle()
  return !!k && samePhone(k.phone, c.remote_jid.split('@')[0])
}

export async function createContactFromConversation(
  conversationId: string,
  input: { name: string; type: string; company?: string; email?: string },
) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }

  const name = input.name.replace(/\s+/g, ' ').trim()
  if (!name) return { error: 'Informe o nome do contato' }
  if (name.length > 120) return { error: 'Nome muito longo (máximo 120 caracteres)' }
  if (!isContactType(input.type)) return { error: 'Escolha a categoria do contato' }
  const email = input.email?.trim() || null
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'E-mail inválido' }

  const { data: conv } = await admin.from('crm_conversations').select('remote_jid').eq('id', conversationId).single()
  const digits = onlyDigits(conv?.remote_jid.split('@')[0])

  // não duplica: mesmo telefone/e-mail, ou mesmo nome ignorando acentos → é para vincular
  const dup = await findExistingContact(admin, { name, phone: digits, email })
  if (dup) return { error: dup.message.replace('Use o cadastro existente em vez de criar outro.', 'Vincule-o em vez de criar outro.') }

  const { data: created, error } = await admin
    .from('contacts')
    .insert({
      name,
      phone: formatPhoneForContact(digits),
      email,
      type: input.type,
      company: input.company?.trim() || null,
      created_by: auth.userId,
      assigned_to: auth.userId,
      commission_rate: input.type === 'client' ? null : DEFAULT_COMMISSION_BY_TYPE[input.type] ?? null,
    })
    .select('id')
    .single()
  if (error || !created) return { error: error?.message ?? 'Não foi possível cadastrar' }

  const { error: linkErr } = await admin.from('crm_conversations').update({ contact_id: created.id, contact_name_cache: null }).eq('id', conversationId)
  if (linkErr) return { error: linkErr.message }
  revalidatePath('/partners')
  return { ok: true, contactId: created.id as string }
}

// Cadastra (ou atualiza) o parceiro a partir da mensagem "CADASTRO DE PARCEIRO" preenchida na conversa.
// Não duplica: se a conversa já tem contato (ou existe um com o mesmo telefone), atualiza esse e vincula.
export async function registerPartnerFromConversation(conversationId: string, input: {
  name: string; type: string; phone?: string; email?: string; company?: string
  assigned_to?: string; new_prospection?: boolean; commission_rate?: number | null; linked_user_id?: string | null
  cpf?: string; pix_key?: string; birth_date?: string; address?: string
}) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }

  const name = (input.name ?? '').replace(/\s+/g, ' ').trim()
  if (!name) return { error: 'Informe o nome do parceiro' }
  if (name.length > 120) return { error: 'Nome muito longo (máximo 120 caracteres)' }
  if (!isContactType(input.type)) return { error: 'Escolha o tipo do parceiro' }
  const email = input.email?.trim() || null
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'E-mail inválido' }
  if (input.birth_date && !/^\d{4}-\d{2}-\d{2}$/.test(input.birth_date)) return { error: 'Data de nascimento inválida' }

  const { data: conv } = await admin.from('crm_conversations').select('remote_jid, contact_id').eq('id', conversationId).single()
  if (!conv || isGroupJid(conv.remote_jid)) return { error: 'O cadastro vale só para conversas individuais' }
  const convDigits = onlyDigits(conv.remote_jid.split('@')[0])
  const phone = formatPhoneForContact(onlyDigits(input.phone) || convDigits)

  // já existe? o contato da conversa, ou outro com o mesmo telefone
  let existingId: string | null = conv.contact_id ?? null
  if (!existingId) {
    // mesmo telefone/e-mail, ou mesmo nome ignorando acentos (sem telefone diferente) → atualiza esse
    existingId = (await findExistingContact(admin, { name, phone: convDigits, email }))?.contact.id ?? null
  }

  let contactId: string
  let existed = false
  let canWriteSensitive = true
  if (existingId) {
    existed = true
    contactId = existingId
    const { data: cur } = await admin.from('contacts').select('assigned_to, created_by, phone').eq('id', existingId).single()
    canWriteSensitive = auth.viewAsAdmin || cur?.assigned_to === auth.userId || cur?.created_by === auth.userId
    const updates: Record<string, unknown> = { name, type: input.type }
    if (email) updates.email = email
    if (input.company?.trim()) updates.company = input.company.trim()
    if (!cur?.phone) updates.phone = phone
    if (auth.viewAsAdmin) {
      if (input.assigned_to) updates.assigned_to = input.assigned_to
      if (input.commission_rate !== undefined) updates.commission_rate = input.commission_rate
      if (input.linked_user_id !== undefined) updates.linked_user_id = input.linked_user_id
    }
    const { error } = await admin.from('contacts').update(updates).eq('id', existingId)
    if (error) return { error: error.message }
  } else {
    const rate = auth.viewAsAdmin && input.commission_rate != null ? input.commission_rate : (input.type === 'client' ? null : DEFAULT_COMMISSION_BY_TYPE[input.type] ?? null)
    const { data: created, error } = await admin.from('contacts').insert({
      name, phone, email, type: input.type, company: input.company?.trim() || null,
      created_by: auth.userId,
      assigned_to: input.assigned_to || auth.userId,
      new_prospection: !!input.new_prospection,
      prospection_date: input.new_prospection ? new Date().toISOString() : null,
      commission_rate: rate,
      linked_user_id: auth.viewAsAdmin ? input.linked_user_id ?? null : null,
    }).select('id').single()
    if (error || !created) return { error: error?.message ?? 'Não foi possível cadastrar' }
    contactId = created.id as string
  }

  const { error: linkErr } = await admin.from('crm_conversations').update({ contact_id: contactId, contact_name_cache: null, contact_link_source: 'manual' }).eq('id', conversationId)
  if (linkErr) return { error: linkErr.message }

  // CPF, PIX, nascimento e endereço (tabela à parte; só grava o que veio preenchido)
  let sensitiveSaved = false
  let sensitiveWarning: string | null = null
  const sens: Record<string, string> = {}
  if (input.cpf?.trim()) sens.cpf = input.cpf.trim()
  if (input.pix_key?.trim()) sens.pix_key = input.pix_key.trim()
  if (input.birth_date) sens.birth_date = input.birth_date
  if (input.address?.trim()) sens.address = input.address.trim()
  if (Object.keys(sens).length) {
    if (!canWriteSensitive) sensitiveWarning = 'O parceiro foi atualizado, mas CPF, PIX e endereço só podem ser alterados pelo responsável ou por um administrador.'
    else {
      const { error: sErr } = await admin.from('contact_sensitive').upsert(
        { contact_id: contactId, ...sens, updated_at: new Date().toISOString(), updated_by: auth.actedBy?.id ?? auth.userId },
        { onConflict: 'contact_id' },
      )
      if (sErr) sensitiveWarning = 'O parceiro foi cadastrado, mas não consegui salvar CPF, PIX e endereço. Tente editar o parceiro em Parceiros.'
      else sensitiveSaved = true
    }
  }

  revalidatePath('/partners')
  return { ok: true as const, contactId, existed, sensitiveSaved, warning: sensitiveWarning }
}

export async function setContactCategory(conversationId: string, contactId: string, type: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (!isContactType(type)) return { error: 'Categoria inválida' }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  if (!(await contactBelongsToConversation(admin, conversationId, contactId))) return { error: 'Este contato não pertence a esta conversa' }

  const { data: cur } = await admin.from('contacts').select('commission_rate').eq('id', contactId).single()
  const updates: Record<string, unknown> = { type }
  // parceiro sem taxa definida ganha a taxa padrão da categoria (igual ao cadastro)
  if (type !== 'client' && (cur?.commission_rate === null || cur?.commission_rate === undefined)) {
    updates.commission_rate = DEFAULT_COMMISSION_BY_TYPE[type] ?? null
  }
  const { error } = await admin.from('contacts').update(updates).eq('id', contactId)
  if (error) return { error: error.message }
  revalidatePath('/partners')
  return { ok: true }
}

export async function setContactNotes(conversationId: string, contactId: string, notes: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (notes.length > 2000) return { error: 'Observações muito longas (máximo 2000 caracteres)' }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  if (!(await contactBelongsToConversation(admin, conversationId, contactId))) return { error: 'Este contato não pertence a esta conversa' }
  const { error } = await admin.from('contacts').update({ notes: notes.trim() || null }).eq('id', contactId)
  if (error) return { error: error.message }
  return { ok: true }
}


// ─── "Atuar como" (só administrador) ────────────────────────────────────────

export interface ActingContext {
  can_act: boolean // quem está logado é admin
  acting: { id: string; name: string; avatar_url: string | null; avatar_color: string | null } | null
  users: { id: string; name: string; role_label: string; avatar_url: string | null; avatar_color: string | null }[]
}

export async function getActingContext(): Promise<ActingContext> {
  const auth = await ensureStaff()
  if ('error' in auth || !auth.isAdmin) return { can_act: false, acting: null, users: [] }
  const admin = createAdminClient()
  const realId = auth.actedBy?.id ?? auth.userId
  const [{ data: users }, { data: roles }] = await Promise.all([
    admin.from('users').select('id, name, role, avatar_url, avatar_color').eq('active', true).order('name'),
    admin.from('roles').select('name, label'),
  ])
  const label = new Map((roles ?? []).map((r) => [r.name as string, r.label as string]))
  const all = (users ?? []).map((u) => ({
    id: u.id as string, name: u.name as string, role_label: label.get(u.role as string) ?? (u.role as string),
    avatar_url: (u.avatar_url as string | null) ?? null, avatar_color: (u.avatar_color as string | null) ?? null,
  }))
  const acting = auth.actedBy ? all.find((u) => u.id === auth.userId) ?? null : null
  return {
    can_act: true,
    acting: acting ? { id: acting.id, name: acting.name, avatar_url: acting.avatar_url, avatar_color: acting.avatar_color } : null,
    users: all.filter((u) => u.id !== realId),
  }
}

// userId = null volta a ser você. Expira sozinho em 8 horas.
export async function setActingAs(userId: string | null) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (!auth.isAdmin) return { error: 'Só administradores podem atuar como outro usuário' }
  const realId = auth.actedBy?.id ?? auth.userId
  const jar = cookies()
  if (!userId || userId === realId) {
    jar.delete(ACT_AS_COOKIE)
    return { ok: true }
  }
  const { data: t } = await createAdminClient().from('users').select('id, active').eq('id', userId).maybeSingle()
  if (!t || t.active === false) return { error: 'Usuário inválido ou inativo' }
  jar.set(ACT_AS_COOKIE, userId, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 8 })
  return { ok: true }
}

// ─── URLs das mídias de uma conversa (miniaturas, vídeos, áudios), em lote ──

export async function getConversationAttachmentUrls(conversationId: string, paths: string[]) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error, urls: {} as Record<string, string> }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error, urls: {} as Record<string, string> }
  // só caminhos que pertencem a esta conversa
  const own = Array.from(new Set(paths)).filter((p) => p.startsWith(conversationId + '/')).slice(0, 200)
  if (!own.length) return { urls: {} as Record<string, string> }
  const { data } = await admin.storage.from('crm-attachments').createSignedUrls(own, 3600)
  const urls: Record<string, string> = {}
  for (const x of data ?? []) if (x.signedUrl && x.path) urls[x.path] = x.signedUrl
  return { urls }
}


// ─── Apagar para todos ──────────────────────────────────────────────────────

// Só mensagens nossas, enviadas há até 2 dias. Quem apaga: quem enviou (ou o admin).
export async function deleteCrmMessage(messageId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const { data: m } = await admin
    .from('crm_messages')
    .select('id, conversation_id, direction, sender_user_id, provider_message_id, deleted_at, created_at, is_system')
    .eq('id', messageId)
    .maybeSingle()
  if (!m || m.is_system) return { error: 'Mensagem não encontrada' }
  const acc = await convAccess(admin, auth, m.conversation_id)
  if (!acc.ok) return { error: acc.error }
  if (m.direction !== 'outbound') return { error: 'Só é possível apagar mensagens que nós enviamos' }
  if (m.deleted_at) return { ok: true }
  if (!canDeleteForEveryone(m as any)) {
    return { error: 'O WhatsApp só permite apagar para todos até 2 dias depois do envio (ou a mensagem não tem identificador).' }
  }
  if (m.sender_user_id && m.sender_user_id !== auth.userId && !auth.isAdmin) {
    return { error: 'Só quem enviou a mensagem (ou um administrador) pode apagá-la' }
  }
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
      body: JSON.stringify({ action: 'delete', message_id: messageId, deleted_by_user_id: auth.actedBy?.id ?? auth.userId }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || !body?.deleted) return { error: body?.error ?? 'Não foi possível apagar a mensagem' }
    return { ok: true }
  } catch (e: any) {
    return { error: e?.message ?? 'Não foi possível apagar a mensagem' }
  }
}

// Editar uma mensagem de texto enviada (o WhatsApp aceita até 15 min depois do envio).
export async function editCrmMessage(messageId: string, text: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const clean = text.trim()
  if (!clean) return { error: 'A mensagem não pode ficar vazia' }
  const admin = createAdminClient()
  const { data: m } = await admin
    .from('crm_messages')
    .select('id, conversation_id, direction, message_type, sender_user_id, provider_message_id, deleted_at, created_at')
    .eq('id', messageId)
    .maybeSingle()
  if (!m) return { error: 'Mensagem não encontrada' }
  const acc = await convAccess(admin, auth, m.conversation_id)
  if (!acc.ok) return { error: acc.error }
  if (!canEditMessage(m as any)) return { error: 'Só dá para editar mensagens de texto enviadas por nós, até 15 minutos depois do envio.' }
  if (m.sender_user_id && m.sender_user_id !== auth.userId && !auth.isAdmin) {
    return { error: 'Só quem enviou a mensagem (ou um administrador) pode editá-la' }
  }
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
      body: JSON.stringify({ action: 'edit', message_id: messageId, text: clean, no_signature: !(await signsMessages(auth)) }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || !body?.edited) return { error: body?.error ?? 'Não foi possível editar a mensagem' }
    return { ok: true }
  } catch (e: any) {
    return { error: e?.message ?? 'Não foi possível editar a mensagem' }
  }
}

// ─── Etiquetas ──────────────────────────────────────────────────────────────

export async function getCrmLabels(): Promise<CrmLabel[]> {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  const { data } = await createAdminClient().from('crm_labels').select('id, name, color').order('name')
  return (data ?? []) as CrmLabel[]
}

function validLabel(input: { name: string; color: string }) {
  const name = input.name.replace(/\s+/g, ' ').trim()
  if (!name) return { error: 'Dê um nome para a etiqueta' as const }
  if (name.length > 30) return { error: 'Nome muito longo (máximo 30 caracteres)' as const }
  if (!/^#[0-9a-fA-F]{6}$/.test(input.color)) return { error: 'Cor inválida' as const }
  return { name, color: input.color.toLowerCase() }
}

export async function createCrmLabel(input: { name: string; color: string }) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const v = validLabel(input)
  if ('error' in v) return { error: v.error }
  const { data, error } = await createAdminClient().from('crm_labels').insert(v).select('id, name, color').single()
  if (error) return { error: error.code === '23505' ? 'Já existe uma etiqueta com esse nome' : error.message }
  return { ok: true, label: data as CrmLabel }
}

export async function updateCrmLabel(id: string, input: { name: string; color: string }) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const v = validLabel(input)
  if ('error' in v) return { error: v.error }
  const { data, error } = await createAdminClient().from('crm_labels').update(v).eq('id', id).select('id')
  if (error) return { error: error.code === '23505' ? 'Já existe uma etiqueta com esse nome' : error.message }
  if (!data?.length) return { error: 'Etiqueta não existe mais. Atualize a página.' }
  return { ok: true }
}

export async function deleteCrmLabel(id: string) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient().from('crm_labels').delete().eq('id', id)
  if (error) return { error: error.message }
  return { ok: true }
}

// Define o conjunto de etiquetas da conversa (substitui o anterior).
export async function setConversationLabels(conversationId: string, labelIds: string[]) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const ids = Array.from(new Set(labelIds))
  if (ids.length > 10) return { error: 'No máximo 10 etiquetas por conversa' }
  if (ids.length) {
    const { data: ok } = await admin.from('crm_labels').select('id').in('id', ids)
    if ((ok ?? []).length !== ids.length) return { error: 'Alguma etiqueta não existe mais. Atualize a página.' }
  }
  const { error: delErr } = await admin.from('crm_conversation_labels').delete().eq('conversation_id', conversationId)
  if (delErr) return { error: delErr.message }
  if (ids.length) {
    const { error } = await admin.from('crm_conversation_labels').insert(ids.map((label_id) => ({ conversation_id: conversationId, label_id })))
    if (error) return { error: error.message }
  }
  return { ok: true }
}

export async function getConversationLabelIds(conversationId: string): Promise<string[]> {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return []
  const { data } = await admin.from('crm_conversation_labels').select('label_id').eq('conversation_id', conversationId)
  return (data ?? []).map((r) => r.label_id as string)
}


// ─── Follow-up (lembrete dentro da conversa) ────────────────────────────────
// Cada follow-up é uma tarefa de "Tarefas e Agenda" ligada à conversa (tasks.crm_conversation_id):
// concluir aqui ou lá é a mesma coisa.

export interface FollowupItem {
  id: string
  conversation_id: string
  due_at: string
  note: string | null
  status: string
  completed_at: string | null
  assignee: CrmPerson | null
  created_by_name: string | null
}

const TZ = 'America/Maceio'
function fmtDueBR(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às')
}

function validateFollowupInput(input: { dueAt?: string; note?: string | null }, requireDue: boolean) {
  let due: Date | null = null
  if (input.dueAt !== undefined) {
    due = new Date(input.dueAt)
    if (Number.isNaN(due.getTime())) return { error: 'Data e hora inválidas' as const }
    if (due.getTime() < Date.now() - 5 * 60 * 1000) return { error: 'Escolha uma data e hora no futuro' as const }
    if (due.getTime() > Date.now() + 2 * 365 * 24 * 3600 * 1000) return { error: 'Data distante demais (máximo 2 anos)' as const }
  } else if (requireDue) return { error: 'Escolha quando fazer o follow-up' as const }
  const note = input.note === undefined ? undefined : (input.note ?? '').trim()
  if (note && note.length > FOLLOWUP_NOTE_MAX) return { error: `A descrição pode ter no máximo ${FOLLOWUP_NOTE_MAX} caracteres` as const }
  return { due, note }
}

export async function getConversationFollowups(conversationId: string): Promise<FollowupItem[]> {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return []
  const { data, error } = await admin
    .from('tasks')
    .select('id, crm_conversation_id, due_date, description, status, completed_at, user_id, created_by')
    .eq('crm_conversation_id', conversationId)
    .order('due_date', { ascending: true })
    .limit(50)
  if (error) { console.error('getConversationFollowups', error.message); return [] }
  const rows = (data ?? []) as any[]
  // tasks.user_id aponta para auth.users (não para public.users): busca os nomes à parte
  const peopleIds = Array.from(new Set(rows.flatMap((r) => [r.user_id, r.created_by]).filter(Boolean)))
  const { data: us } = peopleIds.length ? await admin.from('users').select('id, name, avatar_url, avatar_color').in('id', peopleIds) : { data: [] as any[] }
  const byId = new Map((us ?? []).map((u: any) => [u.id, u]))
  const open = rows.filter((r) => r.status !== 'done')
  const done = rows.filter((r) => r.status === 'done').sort((a, b) => String(b.completed_at ?? '').localeCompare(String(a.completed_at ?? ''))).slice(0, 3)
  return [...open, ...done].map((r) => {
    const a: any = byId.get(r.user_id)
    return {
      id: r.id,
      conversation_id: r.crm_conversation_id,
      due_at: r.due_date,
      note: r.description ?? null,
      status: r.status,
      completed_at: r.completed_at ?? null,
      assignee: a ? { id: a.id, name: a.name, avatar_url: a.avatar_url ?? null, avatar_color: a.avatar_color ?? null } : null,
      created_by_name: (byId.get(r.created_by) as any)?.name ?? null,
    }
  })
}

export async function createFollowup(conversationId: string, input: { dueAt: string; note?: string; assigneeId?: string | null }) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const v = validateFollowupInput(input, true)
  if ('error' in v) return { error: v.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }

  const { data: conv } = await admin
    .from('crm_conversations')
    .select('contact_name_cache, remote_jid, assigned_user_id, contacts(name)')
    .eq('id', conversationId)
    .single()
  if (!conv) return { error: 'Conversa não encontrada' }
  const name = (conv as any).contacts?.name ?? conv.contact_name_cache ?? conv.remote_jid.split('@')[0]

  const assigneeId = input.assigneeId || conv.assigned_user_id || auth.userId
  const { data: target } = await admin.from('users').select('id, name').eq('id', assigneeId).eq('active', true).maybeSingle()
  if (!target) return { error: 'Essa pessoa não está ativa no sistema' }
  if (target.id !== auth.userId) {
    const access = await conversationAccess(admin, target.id, conversationId)
    if (!access.ok) return { error: `${target.name} não tem acesso a esta conversa. Transfira ou libere a conversa antes.` }
  }

  const { data, error } = await admin.from('tasks').insert({
    user_id: target.id,
    created_by: auth.actedBy?.id ?? auth.userId,
    title: `Follow-up: ${name}`.slice(0, 120),
    description: v.note || null,
    priority: 'mid',
    status: 'todo',
    due_date: v.due!.toISOString(),
    checklist: [],
    crm_conversation_id: conversationId,
  }).select('id').single()
  if (error) return { error: error.message }

  await systemNote(admin, conversationId, `Follow-up agendado para ${fmtDueBR(v.due!.toISOString())} (responsável: ${target.name}) por ${whoLabel(auth)}.`)
  revalidatePath('/dashboard/tasks')
  return { ok: true, id: data.id as string }
}

async function loadFollowupTask(admin: Admin, auth: { userId: string; actedBy: { id: string } | null }, taskId: string) {
  const { data: t } = await admin.from('tasks').select('id, crm_conversation_id, user_id, status').eq('id', taskId).maybeSingle()
  if (!t || !t.crm_conversation_id) return { error: 'Follow-up não encontrado' as const }
  const acc = await convAccess(admin, auth, t.crm_conversation_id)
  if (!acc.ok) return { error: acc.error }
  return { task: t as { id: string; crm_conversation_id: string; user_id: string; status: string } }
}

export async function updateFollowup(taskId: string, input: { dueAt?: string; note?: string | null; assigneeId?: string }) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const v = validateFollowupInput(input, false)
  if ('error' in v) return { error: v.error }
  const admin = createAdminClient()
  const l = await loadFollowupTask(admin, auth, taskId)
  if ('error' in l) return { error: l.error }

  const updates: Record<string, unknown> = {}
  if (v.due) updates.due_date = v.due.toISOString()
  if (v.note !== undefined) updates.description = v.note || null
  if (input.assigneeId && input.assigneeId !== l.task.user_id) {
    const { data: target } = await admin.from('users').select('id, name').eq('id', input.assigneeId).eq('active', true).maybeSingle()
    if (!target) return { error: 'Essa pessoa não está ativa no sistema' }
    const access = await conversationAccess(admin, target.id, l.task.crm_conversation_id)
    if (!access.ok) return { error: `${target.name} não tem acesso a esta conversa. Transfira ou libere a conversa antes.` }
    updates.user_id = target.id
  }
  if (Object.keys(updates).length === 0) return { ok: true }
  const { error } = await admin.from('tasks').update(updates).eq('id', taskId)
  if (error) return { error: error.message }
  revalidatePath('/dashboard/tasks')
  return { ok: true }
}

export async function completeFollowup(taskId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const l = await loadFollowupTask(admin, auth, taskId)
  if ('error' in l) return { error: l.error }
  const { error } = await admin.from('tasks').update({ status: 'done', completed_at: new Date().toISOString() }).eq('id', taskId)
  if (error) return { error: error.message }
  await systemNote(admin, l.task.crm_conversation_id, `Follow-up concluído por ${whoLabel(auth)}.`)
  revalidatePath('/dashboard/tasks')
  return { ok: true }
}

export async function deleteFollowup(taskId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const l = await loadFollowupTask(admin, auth, taskId)
  if ('error' in l) return { error: l.error }
  const { error } = await admin.from('tasks').delete().eq('id', taskId)
  if (error) return { error: error.message }
  revalidatePath('/dashboard/tasks')
  return { ok: true }
}

export interface MyFollowup {
  id: string
  conversation_id: string
  due_at: string
  note: string | null
  contact_name: string
  instance_label: string
}

// Follow-ups abertos do usuário (quem está atuando), do mais antigo ao mais novo.
export async function getMyFollowups(): Promise<MyFollowup[]> {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  const { data } = await createAdminClient()
    .from('tasks')
    .select('id, crm_conversation_id, due_date, description, crm_conversations(contact_name_cache, remote_jid, contacts(name), crm_instances(label))')
    .eq('user_id', auth.userId)
    .not('crm_conversation_id', 'is', null)
    .neq('status', 'done')
    .order('due_date', { ascending: true })
    .limit(100)
  return ((data ?? []) as any[]).filter((r) => r.due_date && r.crm_conversations).map((r) => ({
    id: r.id,
    conversation_id: r.crm_conversation_id,
    due_at: r.due_date,
    note: r.description ?? null,
    contact_name: r.crm_conversations.contacts?.name ?? r.crm_conversations.contact_name_cache ?? r.crm_conversations.remote_jid.split('@')[0],
    instance_label: r.crm_conversations.crm_instances?.label ?? '—',
  }))
}

export interface BellFollowup extends MyFollowup {
  assignee_name: string
  mine: boolean
}

// Follow-ups abertos do sino: o admin vê os de toda a equipe; os demais, só os próprios.
export async function getBellFollowups(): Promise<{ items: BellFollowup[]; team: boolean } | null> {
  const auth = await ensureStaff()
  if ('error' in auth) return null
  const admin = createAdminClient()
  const team = auth.viewAsAdmin
  let q = admin
    .from('tasks')
    .select('id, user_id, crm_conversation_id, due_date, description, crm_conversations(contact_name_cache, remote_jid, contacts(name), crm_instances(label))')
    .not('crm_conversation_id', 'is', null)
    .not('due_date', 'is', null)
    .neq('status', 'done')
    .order('due_date', { ascending: true })
    .limit(200)
  if (!team) q = q.eq('user_id', auth.userId)
  const { data, error } = await q
  if (error) { console.error('getBellFollowups', error.message); return null }
  const rows = ((data ?? []) as any[]).filter((r) => r.crm_conversations)
  // tasks.user_id aponta para auth.users: os nomes vêm à parte
  const ids = Array.from(new Set(rows.map((r) => r.user_id)))
  const { data: us } = ids.length ? await admin.from('users').select('id, name').in('id', ids) : { data: [] as any[] }
  const names = new Map<string, string>((us ?? []).map((u: any) => [u.id, u.name]))
  return {
    team,
    items: rows.map((r) => ({
      id: r.id,
      conversation_id: r.crm_conversation_id,
      due_at: r.due_date,
      note: r.description ?? null,
      contact_name: r.crm_conversations.contacts?.name ?? r.crm_conversations.contact_name_cache ?? r.crm_conversations.remote_jid.split('@')[0],
      instance_label: r.crm_conversations.crm_instances?.label ?? '—',
      assignee_name: names.get(r.user_id) ?? 'Sem responsável',
      mine: r.user_id === auth.userId,
    })),
  }
}

// ─── Aguardando resposta (contador do menu e sino) ──────────────────────────

export interface AwaitingItem {
  id: string
  name: string
  instance_label: string
  waiting_since: string
  unanswered: number
  preview: string
  mine: boolean
  urgent: boolean
}

export interface AwaitingSummary {
  mine: number
  mine_urgent: number
  unassigned: number
  unassigned_urgent: number
  items: AwaitingItem[]
}

// Conversas (não grupos) em que o cliente foi o último a falar. "Minhas" = atribuídas a quem
// está atuando ou liberadas para ele; "pendentes" = sem atendente. Retorna null sem acesso ao CRM.
export async function getCrmAwaiting(): Promise<AwaitingSummary | null> {
  const auth = await ensureStaff()
  if ('error' in auth) return null
  const admin = createAdminClient()
  const vis = await loadScope(admin, auth.userId)
  const inList = (xs: string[]) => `(${xs.join(',')})`
  const visible = [
    ...(vis.instanceIds.length ? [`instance_id.in.${inList(vis.instanceIds)}`] : []),
    `assigned_user_id.eq.${auth.userId}`,
    ...(vis.sharedConvIds.length ? [`id.in.${inList(vis.sharedConvIds)}`] : []),
  ].join(',')

  let q = admin
    .from('crm_conversations')
    .select('id, remote_jid, contact_name_cache, assigned_user_id, contacts(name), crm_instances(label)')
    .eq('status', 'open')
    .not('remote_jid', 'like', GROUP_LIKE)
    .or(visible)
    .order('last_message_at', { ascending: false })
    .limit(500)
  if (vis.hiddenConvIds.length) q = q.not('id', 'in', inList(vis.hiddenConvIds))
  if (auth.actedBy) {
    const blocked = await blockedInstanceIds(admin, auth.actedBy.id)
    if (blocked.length) q = q.not('instance_id', 'in', inList(blocked))
  }
  const { data: convs } = await q
  const rows = (convs ?? []) as any[]
  const empty: AwaitingSummary = { mine: 0, mine_urgent: 0, unassigned: 0, unassigned_urgent: 0, items: [] }
  if (!rows.length) return empty

  const { data: info } = await admin.rpc('crm_awaiting_info', { conv_ids: rows.map((r) => r.id) })
  const byId = new Map<string, any>((info ?? []).map((i: any) => [i.conversation_id, i]))
  const out: AwaitingSummary = { ...empty }
  const items: AwaitingItem[] = []
  for (const r of rows) {
    const w = byId.get(r.id)
    if (!w) continue
    const mine = r.assigned_user_id === auth.userId || vis.sharedConvIds.includes(r.id)
    if (!mine && r.assigned_user_id) continue // é de outra pessoa
    const urgent = isUrgentWait(w.waiting_since)
    if (mine) { out.mine++; if (urgent) out.mine_urgent++ } else { out.unassigned++; if (urgent) out.unassigned_urgent++ }
    items.push({
      id: r.id,
      name: r.contacts?.name ?? r.contact_name_cache ?? r.remote_jid.split('@')[0],
      instance_label: r.crm_instances?.label ?? '—',
      waiting_since: w.waiting_since,
      unanswered: w.unanswered,
      preview: messagePreview({ message_type: w.message_type, body: w.body }),
      mine,
      urgent,
    })
  }
  // as minhas primeiro; dentro de cada grupo, as que esperam há mais tempo
  items.sort((a, b) => Number(b.mine) - Number(a.mine) || a.waiting_since.localeCompare(b.waiting_since))
  out.items = items.slice(0, 30)
  return out
}

// ─── Lida / não lida (por atendente) ────────────────────────────────────────

// Abrir a conversa a marca como lida. Quem está "atuando como" outra pessoa NÃO mexe
// na leitura dela (olhar não pode apagar o aviso do atendente).
export async function markConversationRead(conversationId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (auth.actedBy) return { ok: true, skipped: true }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const { error } = await admin
    .from('crm_conversation_reads')
    .upsert({ conversation_id: conversationId, user_id: auth.userId, last_read_at: new Date().toISOString(), marked_unread: false }, { onConflict: 'conversation_id,user_id' })
  if (error) return { error: error.message }
  // histórico de aberturas para a Atividade da equipe (admin); a mesma conversa conta 1x a cada 5 min
  const since = new Date(Date.now() - 5 * 60_000).toISOString()
  const { data: recent } = await admin.from('crm_conversation_opens').select('id')
    .eq('conversation_id', conversationId).eq('user_id', auth.userId).gte('at', since).limit(1)
  if (!recent?.length) await admin.from('crm_conversation_opens').insert({ conversation_id: conversationId, user_id: auth.userId })
  return { ok: true }
}

// "Marcar como não lida": volta a destacar a conversa (com a bolinha) até ser aberta de novo.
export async function markConversationUnread(conversationId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (auth.actedBy) return { error: 'Ao atuar como outra pessoa, a leitura dela não é alterada' }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const { error } = await admin
    .from('crm_conversation_reads')
    .upsert({ conversation_id: conversationId, user_id: auth.userId, last_read_at: new Date().toISOString(), marked_unread: true }, { onConflict: 'conversation_id,user_id' })
  if (error) return { error: error.message }
  return { ok: true }
}

// Arquivar / desarquivar (por atendente, como no WhatsApp): a conversa sai da lista e volta
// sozinha quando o contato escreve de novo. Não mexe em lida/não lida.
export async function setConversationArchived(conversationId: string, archived: boolean) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (auth.actedBy) return { error: 'Ao atuar como outra pessoa, as conversas arquivadas dela não são alteradas' }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const archived_at = archived ? new Date().toISOString() : null
  const { data: upd, error } = await admin
    .from('crm_conversation_reads')
    .update({ archived_at })
    .eq('conversation_id', conversationId)
    .eq('user_id', auth.userId)
    .select('conversation_id')
  if (error) return { error: error.message }
  if (!upd?.length && archived) {
    // ainda sem registro de leitura: cria mantendo como "nunca aberta" (marco das não lidas)
    const { data: base } = await admin.from('crm_feature_baselines').select('at').eq('name', 'unread').maybeSingle()
    const { error: insErr } = await admin.from('crm_conversation_reads').insert({
      conversation_id: conversationId, user_id: auth.userId, archived_at, last_read_at: base?.at ?? new Date().toISOString(),
    })
    if (insErr) return { error: insErr.message }
  }
  return { ok: true }
}

// ─── Escolha dos grupos que viram conversa ──────────────────────────────────

export interface CrmGroupRow {
  id: string
  name: string
  instance_id: string
  instance_label: string
  enabled: boolean
  last_seen_at: string
}

// Todos os grupos que cada número já "viu". Só administradores escolhem quais entram no CRM.
export async function getCrmGroups(): Promise<{ items: CrmGroupRow[] } | { error: string }> {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error ?? 'Sem permissão' }
  if (!auth.isAdmin) return { error: 'Só administradores escolhem os grupos' }
  const { data, error } = await createAdminClient()
    .from('crm_groups')
    .select('id, name, jid, instance_id, enabled, last_seen_at, crm_instances(label)')
    .order('last_seen_at', { ascending: false })
  if (error) return { error: error.message }
  return {
    items: ((data ?? []) as any[]).map((g) => ({
      id: g.id,
      name: g.name ?? 'Grupo sem nome',
      instance_id: g.instance_id,
      instance_label: g.crm_instances?.label ?? '—',
      enabled: !!g.enabled,
      last_seen_at: g.last_seen_at,
    })),
  }
}

// Ativa/desativa um grupo. Desativado: some do CRM e não recebe mais mensagens (o histórico
// fica guardado); ativado de novo: volta com o histórico.
export async function setCrmGroupEnabled(groupId: string, enabled: boolean) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (!auth.isAdmin) return { error: 'Só administradores escolhem os grupos' }
  const admin = createAdminClient()
  const { data: g } = await admin.from('crm_groups').select('id, instance_id, jid').eq('id', groupId).maybeSingle()
  if (!g) return { error: 'Grupo não encontrado' }
  const { error } = await admin.from('crm_groups').update({ enabled }).eq('id', groupId)
  if (error) return { error: error.message }
  await admin
    .from('crm_conversations')
    .update({ status: enabled ? 'open' : 'closed' })
    .eq('instance_id', g.instance_id)
    .eq('remote_jid', g.jid)
  return { ok: true }
}

// ─── Reações ────────────────────────────────────────────────────────────────

// Reage a uma mensagem (do cliente ou nossa) pelo número da conversa. emoji vazio tira a reação.
export async function reactToMessage(messageId: string, emoji: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (!isValidReaction(emoji)) return { error: 'Reação inválida' }
  const admin = createAdminClient()
  const { data: m } = await admin
    .from('crm_messages')
    .select('id, conversation_id, provider_message_id, deleted_at, is_system')
    .eq('id', messageId)
    .maybeSingle()
  if (!m || m.is_system) return { error: 'Mensagem não encontrada' }
  const acc = await convAccess(admin, auth, m.conversation_id)
  if (!acc.ok) return { error: acc.error }
  if (m.deleted_at) return { error: 'Não é possível reagir a uma mensagem apagada' }
  if (!m.provider_message_id) return { error: 'Esta mensagem não tem identificador do WhatsApp para receber reação' }
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
      body: JSON.stringify({ action: 'react', message_id: messageId, emoji, reacted_by_user_id: auth.actedBy?.id ?? auth.userId }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || !body?.reacted) return { error: body?.error ?? 'Não foi possível reagir' }
    return { ok: true }
  } catch (e: any) {
    return { error: e?.message ?? 'Não foi possível reagir' }
  }
}

// ─── Enviar contato (cartão) ────────────────────────────────────────────────

// Envia um ou mais contatos cadastrados no sistema como cartão de contato do WhatsApp.
export async function sendContactCards(conversationId: string, contactIds: string[]) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const ids = Array.from(new Set(contactIds)).slice(0, 5)
  if (!ids.length) return { error: 'Escolha ao menos um contato' }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const { data: rows } = await admin.from('contacts').select('id, name, phone, company, email').in('id', ids)
  const contacts = (rows ?? []).filter((c: any) => c.name?.trim() && onlyDigits(c.phone ?? '').length >= 8)
  if (!contacts.length) return { error: 'Esse contato não tem telefone cadastrado para enviar' }
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
      body: JSON.stringify({
        action: 'send_contact',
        conversation_id: conversationId,
        sender_user_id: auth.userId,
        acted_by_user_id: auth.actedBy?.id ?? null,
        contacts: contacts.map((c: any) => ({ name: c.name, phone: c.phone, company: c.company ?? null, email: c.email ?? null })),
      }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || !body?.sent) return { error: body?.error ?? 'Não foi possível enviar o contato' }
    return { ok: true }
  } catch (e: any) {
    return { error: e?.message ?? 'Não foi possível enviar o contato' }
  }
}

// ─── Atualização da tela em uma só chamada ──────────────────────────────────

// Lista + contadores (+ colunas do Quadro) numa única ação. As ações do servidor entram numa
// fila por usuário; fazer 3 chamadas separadas a cada atualização engarrafava os cliques.
export async function getCrmSnapshot(scope: ListScope = 'mine', limit = 200, instanceIds?: string[], withStages = false, labelIds?: string[]) {
  const [conv, counts, stages] = await Promise.all([
    getCrmConversations(scope, limit, instanceIds, undefined, labelIds),
    getCrmScopeCounts(instanceIds),
    withStages ? getCrmStages() : Promise.resolve(null),
  ])
  // só a aba de canais precisa saber qual é o "meu WhatsApp" (para não repetir grupos)
  let myInstanceIds: string[] | undefined
  if (scope === 'groups') {
    const auth = await ensureStaff()
    if (!('error' in auth)) myInstanceIds = myInstanceIdsFrom(await loadScope(createAdminClient(), auth.userId), auth.userId)
  }
  return { items: conv.items, error: 'error' in conv ? conv.error : undefined, counts, stages, myInstanceIds }
}

// ─── Aviso de mensagem nova (canto da tela) ─────────────────────────────────

export interface IncomingNotice {
  conversation_id: string
  title: string
  body: string
  photo: string | null
  instance_label: string
  color_index: number // cor do WhatsApp de origem (a mesma do Quadro e das Conversas)
  at: string // hora da mensagem
}

// Decide se uma mensagem recém-chegada deve gerar aviso para quem está logado: só mensagens do
// cliente, em conversa individual aberta, atribuída a ele (ou liberada para ele). Quem está
// "atuando como" outra pessoa não recebe os avisos dela.
export async function getIncomingNotification(messageId: string): Promise<IncomingNotice | null> {
  const auth = await ensureStaff()
  if ('error' in auth || auth.actedBy) return null
  const admin = createAdminClient()
  const { data: m } = await admin
    .from('crm_messages')
    .select('id, conversation_id, direction, is_system, deleted_at, message_type, body, file_name, created_at')
    .eq('id', messageId)
    .maybeSingle()
  if (!m || m.direction !== 'inbound' || m.is_system || m.deleted_at) return null
  // mensagem antiga recuperada depois de uma queda: entra na conversa sem aviso na tela
  if (Date.now() - new Date(m.created_at).getTime() > 6 * 3600_000) return null
  const [{ data: c }, { data: shared }, { data: insts }] = await Promise.all([
    admin
      .from('crm_conversations')
      .select('id, remote_jid, status, instance_id, assigned_user_id, contact_name_cache, contact_photo_url, contacts(name), crm_instances(label)')
      .eq('id', m.conversation_id)
      .maybeSingle(),
    admin.from('crm_conversation_access').select('user_id').eq('conversation_id', m.conversation_id).eq('user_id', auth.userId).maybeSingle(),
    admin.from('crm_instances').select('id, created_at').order('created_at', { ascending: true }),
  ])
  if (!c || c.status !== 'open' || isGroupJid(c.remote_jid)) return null
  if (c.assigned_user_id !== auth.userId && !shared) return null
  const { data: blocked } = await admin.from('crm_conversation_blocks').select('user_id').eq('conversation_id', c.id).eq('user_id', auth.userId).maybeSingle()
  if (blocked) return null
  const name = (c as any).contacts?.name ?? c.contact_name_cache ?? c.remote_jid.split('@')[0]
  const preview = messagePreview({ message_type: m.message_type, body: m.body, file_name: m.file_name })
  const colorIndex = Math.max(0, (insts ?? []).findIndex((i) => i.id === c.instance_id))
  return {
    conversation_id: c.id,
    title: name,
    body: preview.length > 160 ? preview.slice(0, 157) + '…' : preview,
    photo: c.contact_photo_url ?? null,
    instance_label: (c as any).crm_instances?.label ?? '—',
    color_index: colorIndex,
    at: m.created_at as string,
  }
}

// ─── Avisos por push (banner do sistema mesmo com o Luknos em segundo plano) ─

export async function getPushPublicKey(): Promise<string | null> {
  const auth = await ensureStaff()
  if ('error' in auth) return null
  return (await vapidKeys()).publicKey
}

// Guarda a inscrição deste navegador para a pessoa logada (a de verdade, mesmo atuando como outra).
export async function savePushSubscription(sub: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent?: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (!sub?.endpoint?.startsWith('https://') || !sub.keys?.p256dh || !sub.keys?.auth) return { error: 'Inscrição inválida' }
  const { error } = await createAdminClient().from('crm_push_subscriptions').upsert({
    endpoint: sub.endpoint, user_id: auth.actedBy?.id ?? auth.userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, user_agent: (userAgent ?? '').slice(0, 300),
  }, { onConflict: 'endpoint' })
  if (error) return { error: error.message }
  return { ok: true }
}

export async function sendMyTestPush() {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  return sendTestPush(auth.actedBy?.id ?? auth.userId)
}

export async function removePushSubscription(endpoint: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  await createAdminClient().from('crm_push_subscriptions').delete().eq('endpoint', endpoint).eq('user_id', auth.actedBy?.id ?? auth.userId)
  return { ok: true }
}

// ─── Figurinhas ─────────────────────────────────────────────────────────────

export interface CrmSticker { id: string; name: string | null; url: string }

const STICKER_MAX_BYTES = 800 * 1024 // figurinha do WhatsApp é pequena (512×512 .webp)

// Biblioteca da equipe: as mais recentes primeiro, com link temporário para exibir.
export async function getCrmStickers(): Promise<CrmSticker[]> {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  const admin = createAdminClient()
  const { data } = await admin.from('crm_stickers').select('id, name, storage_path').order('created_at', { ascending: false }).limit(120)
  const rows = data ?? []
  if (!rows.length) return []
  const { data: signed } = await admin.storage.from('crm-attachments').createSignedUrls(rows.map((r) => r.storage_path as string), 3600)
  const byPath = new Map((signed ?? []).map((x) => [x.path as string, x.signedUrl as string]))
  return rows.filter((r) => byPath.get(r.storage_path as string)).map((r) => ({ id: r.id as string, name: (r.name as string | null) ?? null, url: byPath.get(r.storage_path as string)! }))
}

// Prepara o envio direto do navegador para o armazenamento (a imagem já vem convertida em .webp).
export async function createStickerUpload(sizeBytes: number) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (sizeBytes > STICKER_MAX_BYTES) return { error: 'Figurinha acima de 800 KB' }
  const path = `stickers/${crypto.randomUUID()}.webp`
  const { data, error } = await createAdminClient().storage.from('crm-attachments').createSignedUploadUrl(path)
  if (error || !data) return { error: error?.message ?? 'Não foi possível preparar o envio' }
  return { path: data.path, token: data.token }
}

export async function addCrmSticker(storagePath: string, name?: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (!/^stickers\/[0-9a-f-]{36}\.webp$/.test(storagePath)) return { error: 'Arquivo inválido' }
  const { error } = await createAdminClient().from('crm_stickers').insert({
    name: name?.trim().slice(0, 60) || null,
    storage_path: storagePath,
    created_by: auth.actedBy?.id ?? auth.userId,
  })
  if (error) return { error: error.message }
  return { ok: true }
}

// Guarda na biblioteca uma figurinha que veio numa conversa (recebida ou enviada).
export async function saveMessageAsSticker(messageId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const { data: m } = await admin.from('crm_messages').select('id, conversation_id, storage_path, mime_type, deleted_at').eq('id', messageId).maybeSingle()
  if (!m || m.deleted_at || !m.storage_path) return { error: 'Mensagem não encontrada' }
  const acc = await convAccess(admin, auth, m.conversation_id)
  if (!acc.ok) return { error: acc.error }
  if (!(m.mime_type ?? '').includes('webp')) return { error: 'Só figurinhas (.webp) podem ser guardadas' }
  const { data: dup } = await admin.from('crm_stickers').select('id').eq('storage_path', m.storage_path).maybeSingle()
  if (dup) return { ok: true, already: true }
  const { error } = await admin.from('crm_stickers').insert({ storage_path: m.storage_path, created_by: auth.actedBy?.id ?? auth.userId })
  if (error) return { error: error.message }
  return { ok: true }
}

export async function deleteCrmSticker(id: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const { data: st } = await admin.from('crm_stickers').select('id, created_by, storage_path').eq('id', id).maybeSingle()
  if (!st) return { ok: true }
  if (!auth.isAdmin && st.created_by !== auth.userId) return { error: 'Só quem adicionou (ou um administrador) remove a figurinha' }
  await admin.from('crm_stickers').delete().eq('id', id)
  // o arquivo só some se foi enviado direto para a biblioteca (os de conversa continuam na conversa)
  if ((st.storage_path as string).startsWith('stickers/')) await admin.storage.from('crm-attachments').remove([st.storage_path as string])
  return { ok: true }
}

export async function sendCrmSticker(conversationId: string, stickerId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const { data: st } = await admin.from('crm_stickers').select('storage_path').eq('id', stickerId).maybeSingle()
  if (!st) return { error: 'Figurinha não encontrada' }
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
      body: JSON.stringify({
        action: 'send_sticker',
        conversation_id: conversationId,
        sender_user_id: auth.userId,
        acted_by_user_id: auth.actedBy?.id ?? null,
        storage_path: st.storage_path,
      }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || !body?.sent) return { error: body?.error ?? 'Não foi possível enviar a figurinha' }
    return { ok: true }
  } catch (e: any) {
    return { error: e?.message ?? 'Não foi possível enviar a figurinha' }
  }
}

// ─── Membros do grupo (para mencionar) ──────────────────────────────────────

export interface GroupMemberInfo { jid: string; phone: string | null; name: string | null; admin: boolean }

export async function getGroupParticipants(conversationId: string): Promise<{ members: GroupMemberInfo[] } | { error: string }> {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error ?? 'Sem permissão' }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
      body: JSON.stringify({ action: 'group_participants', conversation_id: conversationId }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || !body?.ok) return { error: body?.error ?? 'Não foi possível listar os membros do grupo' }
    return { members: body.participants as GroupMemberInfo[] }
  } catch (e: any) {
    return { error: e?.message ?? 'Não foi possível listar os membros do grupo' }
  }
}

// ─── Figurinhas recebidas (para reaproveitar) ───────────────────────────────

export interface ReceivedSticker { message_id: string; url: string }

// Figurinhas que clientes e grupos já mandaram nas conversas que a pessoa enxerga (as mais
// novas primeiro, sem repetir e sem as que já estão na biblioteca). Respeita o acesso às conversas.
export async function getReceivedStickers(): Promise<ReceivedSticker[]> {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  const supabase = createClient() // com o login do usuário: o banco só devolve o que ele pode ver
  const { data } = await supabase
    .from('crm_messages')
    .select('id, storage_path, created_at')
    .eq('message_type', 'image')
    .eq('direction', 'inbound')
    .like('mime_type', '%webp%')
    .not('storage_path', 'is', null)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(150)
  const admin = createAdminClient()
  const { data: lib } = await admin.from('crm_stickers').select('storage_path')
  const inLib = new Set((lib ?? []).map((l) => l.storage_path as string))
  const seen = new Set<string>()
  const picked: { id: string; path: string }[] = []
  for (const r of (data ?? []) as { id: string; storage_path: string }[]) {
    if (inLib.has(r.storage_path) || seen.has(r.storage_path)) continue
    seen.add(r.storage_path)
    picked.push({ id: r.id, path: r.storage_path })
    if (picked.length >= 40) break
  }
  if (!picked.length) return []
  const { data: signed } = await admin.storage.from('crm-attachments').createSignedUrls(picked.map((p) => p.path), 3600)
  const byPath = new Map((signed ?? []).map((x) => [x.path as string, x.signedUrl as string]))
  return picked.filter((p) => byPath.get(p.path)).map((p) => ({ message_id: p.id, url: byPath.get(p.path)! }))
}

// Guarda a figurinha recebida na biblioteca e já a envia nesta conversa.
export async function sendReceivedSticker(conversationId: string, messageId: string) {
  const saved = await saveMessageAsSticker(messageId)
  if ('error' in saved && saved.error) return { error: saved.error }
  const admin = createAdminClient()
  const { data: m } = await admin.from('crm_messages').select('storage_path').eq('id', messageId).maybeSingle()
  if (!m?.storage_path) return { error: 'Figurinha não encontrada' }
  const { data: st } = await admin.from('crm_stickers').select('id').eq('storage_path', m.storage_path).maybeSingle()
  if (!st) return { error: 'Figurinha não encontrada' }
  return sendCrmSticker(conversationId, st.id as string)
}

// ─── Fixar conversa e assinatura ────────────────────────────────────────────

const MAX_PINS = 10

// Fixa/desafixa no topo da lista de quem está logado (não muda nada para os outros atendentes).
export async function setConversationPinned(conversationId: string, pinned: boolean) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  if (pinned) {
    const { count } = await admin.from('crm_conversation_pins').select('conversation_id', { count: 'exact', head: true }).eq('user_id', auth.userId)
    if ((count ?? 0) >= MAX_PINS) return { error: `Você já tem ${MAX_PINS} conversas fixadas. Desafixe uma para fixar outra.` }
    const { error } = await admin.from('crm_conversation_pins').upsert({ conversation_id: conversationId, user_id: auth.userId, pinned_at: new Date().toISOString() }, { onConflict: 'conversation_id,user_id' })
    if (error) return { error: error.message }
  } else {
    await admin.from('crm_conversation_pins').delete().eq('conversation_id', conversationId).eq('user_id', auth.userId)
  }
  return { ok: true }
}

// Assinatura "*Nome:*": vale a preferência de quem está digitando (o admin, mesmo atuando como outro).
async function signsMessages(auth: { userId: string; actedBy: { id: string } | null }) {
  const { data } = await createAdminClient().from('users').select('crm_signature').eq('id', auth.actedBy?.id ?? auth.userId).maybeSingle()
  return data?.crm_signature !== false
}

export async function getMySignaturePref(): Promise<boolean> {
  const auth = await ensureStaff()
  if ('error' in auth) return true
  return signsMessages(auth)
}

export async function setMySignaturePref(sign: boolean): Promise<{ ok: true } | { error: string }> {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error ?? 'Sem permissão' }
  const { error } = await createAdminClient().from('users').update({ crm_signature: sign }).eq('id', auth.actedBy?.id ?? auth.userId)
  if (error) return { error: error.message }
  return { ok: true }
}

// Enviar (ou não) a assinatura "*Nome:*" no começo das mensagens desta conversa.
export async function setConversationSignature(conversationId: string, hide: boolean) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const { error } = await admin.from('crm_conversations').update({ hide_signature: hide }).eq('id', conversationId)
  if (error) return { error: error.message }
  return { ok: true }
}

// ─── "Digitando…" ────────────────────────────────────────────────────────────

// O atendente está digitando (ou parou): avisa o contato no WhatsApp e os outros atendentes
// que estão com a conversa aberta (tabela crm_presence, em tempo real).
export async function setCrmTyping(conversationId: string, state: 'composing' | 'paused') {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const [{ error }] = await Promise.all([
    admin.from('crm_presence').upsert(
      { conversation_id: conversationId, actor: auth.userId, actor_name: auth.name, state, updated_at: new Date().toISOString() },
      { onConflict: 'conversation_id,actor' },
    ),
    fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
      body: JSON.stringify({ action: 'presence', conversation_id: conversationId, presence: state }),
    }).catch(() => null),
  ])
  if (error) return { error: error.message }
  return { ok: true }
}

// Administrador: mostra (apply=false) ou liga (apply=true) o aviso de "digitando" do contato
// no webhook da Evolution de cada número do CRM.
export async function setupCrmPresenceWebhook(apply: boolean, events?: string[]) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  if (!auth.isAdmin) return { error: 'Só administradores' }
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
    body: JSON.stringify({ action: 'webhook_presence', apply, events }),
  })
  return (await res.json().catch(() => ({ error: `Falha (${res.status})` }))) as Record<string, unknown>
}

// Conversa aberta e à vista no CRM: o número fica online e acompanha o contato, para receber o
// "digitando…" dele (o WhatsApp só manda esse aviso a quem está online). online=false ao sair.
export async function setCrmWatch(conversationId: string, online: boolean, viewer?: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
    body: JSON.stringify({ action: 'watch', conversation_id: conversationId, online, viewer: viewer?.slice(0, 64) }),
  }).catch(() => null)
  return res?.ok ? { ok: true } : { error: 'Falha ao avisar o WhatsApp' }
}

// Edições/apagamentos feitos no WhatsApp antes de o webhook tratar esse aviso: busca no
// histórico da Evolution desta conversa e aplica no CRM.
export async function syncCrmEdits(conversationId: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
    body: JSON.stringify({ action: 'sync_edits', conversation_id: conversationId }),
  })
  return (await res.json().catch(() => ({ error: `Falha (${res.status})` }))) as Record<string, unknown>
}


// ─── Fotos dos participantes de um grupo ────────────────────────────────────

const PARTICIPANT_PHOTO_STALE_MS = 7 * 24 * 60 * 60 * 1000

// Foto de perfil de quem fala no grupo (jid -> link). Quem ainda não tem foto guardada é buscado
// agora na Evolution (até 12 por vez) e fica no cache (tabela crm_participant_photos + bucket
// crm-avatars, porque o link do WhatsApp expira). Quem não tem foto visível fica sem, e só é
// conferido de novo depois de 7 dias.
export async function getParticipantPhotos(conversationId: string): Promise<{ photos: Record<string, string>; error?: string }> {
  const auth = await ensureStaff()
  if ('error' in auth) return { photos: {}, error: auth.error }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { photos: {}, error: acc.error }
  const { data: conv } = await admin.from('crm_conversations').select('instance_id, remote_jid').eq('id', conversationId).maybeSingle()
  if (!conv || !conv.remote_jid.endsWith('@g.us')) return { photos: {} }

  const { data: recent } = await admin.from('crm_messages').select('participant_jid').eq('conversation_id', conversationId).not('participant_jid', 'is', null).order('created_at', { ascending: false }).limit(400)
  const jids = Array.from(new Set((recent ?? []).map((r) => r.participant_jid as string))).slice(0, 80)
  if (!jids.length) return { photos: {} }

  const read = async () => (await admin.from('crm_participant_photos').select('participant_jid, photo_url, checked_at').eq('instance_id', conv.instance_id).in('participant_jid', jids)).data ?? []
  let rows = await read()
  const known = new Map(rows.map((r) => [r.participant_jid as string, r]))
  const todo = jids.filter((j) => {
    const r = known.get(j)
    return !r || Date.now() - new Date(r.checked_at as string).getTime() > PARTICIPANT_PHOTO_STALE_MS
  }).slice(0, 12)
  if (todo.length) {
    await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-sync-photos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
      body: JSON.stringify({ participants: { conversation_id: conversationId, jids: todo } }),
      signal: AbortSignal.timeout(20000),
    }).catch(() => null)
    rows = await read()
  }
  const photos: Record<string, string> = {}
  for (const r of rows) if (r.photo_url) photos[r.participant_jid as string] = r.photo_url as string
  return { photos }
}

// ── Solicitações integradas ao CRM ───────────────────────────────────────

export type CrmSolicitation = {
  id: string
  number: number
  title: string | null
  work_stage: string | null
  created_at: string
  client_id: string | null
  architect_id: string | null
  client_name: string | null
  architect_name: string | null
}

const CRM_SOLIC_COLS = 'id, number, title, work_stage, created_at, client_id, architect_id, client:client_id(name), architect:architect_id(name)'

function toCrmSolicitation(r: any): CrmSolicitation {
  return {
    id: r.id, number: r.number, title: r.title, work_stage: r.work_stage, created_at: r.created_at,
    client_id: r.client_id, architect_id: r.architect_id,
    client_name: r.client?.name ?? null, architect_name: r.architect?.name ?? null,
  }
}

async function withCurrentStage<T extends { id: string; work_stage: string | null }>(admin: ReturnType<typeof createAdminClient>, rows: T[]): Promise<T[]> {
  const m = await currentStages(admin, rows.map((r) => r.id))
  return rows.map((r) => ({ ...r, work_stage: m.get(r.id) ?? null }))
}

// Solicitações em que o contato da conversa é o cliente ou o arquiteto.
export async function listSolicitationsForCrmContact(contactId: string): Promise<CrmSolicitation[]> {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  const { data } = await createAdminClient()
    .from('solicitations')
    .select(CRM_SOLIC_COLS)
    .is('deleted_at', null)
    .or(`client_id.eq.${contactId},architect_id.eq.${contactId}`)
    .order('created_at', { ascending: false })
    .limit(20)
  return withCurrentStage(createAdminClient(), (data ?? []).map(toCrmSolicitation))
}

// Busca em todas as solicitações: número (#12), título, nome do cliente ou do arquiteto.
export async function searchSolicitationsForCrm(query: string): Promise<CrmSolicitation[]> {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  const admin = createAdminClient()
  const raw = query.trim()
  if (!raw) return []
  const num = /^#?\s*(\d+)$/.exec(raw)
  if (num) {
    const { data } = await admin.from('solicitations').select(CRM_SOLIC_COLS).is('deleted_at', null).eq('number', Number(num[1])).limit(5)
    return withCurrentStage(admin, (data ?? []).map(toCrmSolicitation))
  }
  // vírgula, parênteses e curingas quebram o filtro .or() do PostgREST
  const q = raw.replace(/[,()%*\\]/g, ' ').trim()
  if (q.length < 2) return []
  const { data: people } = await admin.from('contacts').select('id').ilike('name', `%${q}%`).limit(50)
  const ids = (people ?? []).map((p) => p.id)
  const ors = [`title.ilike.%${q}%`]
  if (ids.length) ors.push(`client_id.in.(${ids.join(',')})`, `architect_id.in.(${ids.join(',')})`)
  const { data } = await admin
    .from('solicitations')
    .select(CRM_SOLIC_COLS)
    .is('deleted_at', null)
    .or(ors.join(','))
    .order('created_at', { ascending: false })
    .limit(20)
  return withCurrentStage(admin, (data ?? []).map(toCrmSolicitation))
}

// Contato que representa um grupo do WhatsApp (ex.: "Expresso Decora"): o grupo
// não tem telefone, então o contato é identificado pelo nome do grupo.
async function findContactByExactName(admin: ReturnType<typeof createAdminClient>, name: string) {
  const clean = name.replace(/[%_\\]/g, ' ').trim()
  if (!clean) return null
  const { data } = await admin.from('contacts').select('id, name, type').ilike('name', clean).limit(1).maybeSingle()
  return data as { id: string; name: string; type: string } | null
}

async function groupContactFor(admin: ReturnType<typeof createAdminClient>, groupJid: string | null | undefined, groupName: string) {
  if (groupJid) {
    const { data: link } = await admin.from('crm_group_contacts').select('contact_id').eq('remote_jid', groupJid).maybeSingle()
    if (link?.contact_id) {
      const { data: c } = await admin.from('contacts').select('id, name, type').eq('id', link.contact_id).maybeSingle()
      if (c) return c as { id: string; name: string; type: string }
    }
  }
  return findContactByExactName(admin, groupName)
}

export async function findGroupContact(groupJid: string, groupName: string): Promise<{ id: string; name: string; type: string } | null> {
  const auth = await ensureStaff()
  if ('error' in auth) return null
  return groupContactFor(createAdminClient(), groupJid, groupName)
}

// Renomeia o contato que representa o grupo (é o nome que aparece nas solicitações).
export async function renameGroupContact(groupJid: string, groupName: string, newName: string): Promise<{ ok: true; id: string | null } | { error: string }> {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: 'Não autorizado' }
  const name = newName.trim()
  if (!name) return { error: 'Informe um nome' }
  const admin = createAdminClient()
  const c = await groupContactFor(admin, groupJid, groupName)
  if (!c) return { ok: true, id: null } // ainda não existe: o nome vale na criação
  if (c.name !== name) {
    const { error } = await admin.from('contacts').update({ name }).eq('id', c.id)
    if (error) return { error: error.message }
  }
  await admin.from('crm_group_contacts').upsert({ remote_jid: groupJid, contact_id: c.id, updated_at: new Date().toISOString() })
  return { ok: true, id: c.id }
}

const PLACEHOLDER_CLIENT = 'Cliente a definir'

// Cria a solicitação a partir de uma conversa. `role` diz quem é o contato da
// conversa (ou do grupo): 'client' vira o cliente; 'specifier' vira o
// especificador (architect_id) e o cliente é o informado (clientId/clientName)
// ou, se ainda não se sabe, o contato genérico "Cliente a definir".
export async function createSolicitationFromCrm(input: {
  contactId: string | null
  groupName?: string
  groupJid?: string | null
  conversationId?: string | null
  role: 'client' | 'specifier'
  clientId?: string | null
  clientName?: string
  title: string
  stage: string
}): Promise<{ id: string; number: number } | { error: string }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  if (!input.stage) return { error: 'Escolha a etapa da solicitação' }
  const admin = createAdminClient()

  async function ensureContact(name: string, type: string): Promise<string | { error: string }> {
    const found = await findContactByExactName(admin, name)
    if (found) return found.id
    const { data, error } = await admin.from('contacts').insert({
      name: name.trim(), type, created_by: user!.id, assigned_to: user!.id,
      commission_rate: type === 'client' ? null : DEFAULT_COMMISSION_BY_TYPE[type] ?? null,
    }).select('id').single()
    if (error || !data) return { error: error?.message ?? 'Falha ao criar contato' }
    return data.id as string
  }

  // 1) contato da conversa (ou do grupo)
  let personId = input.contactId
  if (!personId) {
    if (!input.groupName?.trim()) return { error: 'Conversa sem contato' }
    const existing = await groupContactFor(admin, input.groupJid, input.groupName)
    if (existing) {
      personId = existing.id
      if (existing.name !== input.groupName.trim()) await admin.from('contacts').update({ name: input.groupName.trim() }).eq('id', existing.id)
    } else {
      const r = await ensureContact(input.groupName, input.role === 'client' ? 'client' : 'architect')
      if (typeof r !== 'string') return r
      personId = r
    }
    if (input.groupJid) await admin.from('crm_group_contacts').upsert({ remote_jid: input.groupJid, contact_id: personId, updated_at: new Date().toISOString() })
  }

  // 2) cliente e especificador
  let clientId: string
  let architectId: string | null = null
  if (input.role === 'client') {
    clientId = personId
  } else {
    architectId = personId
    if (input.clientId) clientId = input.clientId
    else {
      const r = await ensureContact(input.clientName?.trim() || PLACEHOLDER_CLIENT, 'client')
      if (typeof r !== 'string') return r
      clientId = r
    }
  }

  // Se o contato veio de tráfego pago, preenche a origem automaticamente.
  const { data: contact } = await admin.from('contacts').select('paid_traffic_type').eq('id', clientId).maybeSingle()
  const origin = contact?.paid_traffic_type ? 'paid_traffic' : 'whatsapp'

  const { data, error } = await admin.from('solicitations').insert({
    client_id: clientId,
    architect_id: architectId,
    crm_conversation_id: input.conversationId ?? null,
    title: input.title,
    origin,
    created_by: user.id,
  }).select('id, number').single()
  if (error) return { error: error.message }
  const stageRes = await createStageRecordForSolicitation({
    solicitationId: data.id, clientId, stage: input.stage, openNegotiation: true,
  })
  if (stageRes.error) {
    await discardNewSolicitation(data.id)
    return { error: stageRes.error }
  }
  return data as { id: string; number: number }
}

export type SolicMessageLink = {
  messageId: string
  field: 'file' | 'observation' | 'location' | 'contact'
  note?: string
}

export async function linkCrmMessagesToSolicitationStage(input: {
  solicitationId: string
  stage: string
  links: SolicMessageLink[]
}): Promise<{ ok: true } | { error: string }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const admin = createAdminClient()

  // Se estiver registrando na etapa "orcamento" e ainda não existe quote, cria um em "Na fila".
  if (input.stage === 'orcamento') {
    const { data: existingQuote } = await admin
      .from('quotes')
      .select('id')
      .eq('solicitation_id', input.solicitationId)
      .limit(1)
      .maybeSingle()
    if (!existingQuote) {
      const { data: sol } = await admin
        .from('solicitations')
        .select('client_id, architect_id')
        .eq('id', input.solicitationId)
        .maybeSingle()
      if (sol) {
        const { data: newQuote, error: quoteErr } = await admin.from('quotes').insert({
          client_id: sol.client_id,
          architect_id: sol.architect_id ?? null,
          solicitation_id: input.solicitationId,
          status: 'queue',
        }).select('id').single()
        if (!newQuote) return { error: `Erro ao criar orçamento para a etapa: ${quoteErr?.message ?? 'desconhecido'}` }
      }
    }
  }

  const rows = input.links.map((l) => ({
    solicitation_id: input.solicitationId,
    stage: input.stage,
    crm_message_id: l.messageId,
    field: l.field,
    note: l.note ?? null,
    created_by: user.id,
  }))
  if (rows.length > 0) {
    const { error: linkErr } = await admin.from('crm_solicitation_links').insert(rows)
    if (linkErr) return { error: linkErr.message }
  }

  const STAGE_LABELS: Record<string, string> = {
    visita: 'Visita', projeto: 'Projeto para orçamento', alocacao: 'Alocação de pontos', orcamento: 'Orçamento',
    negociacao: 'Negociação', compra: 'Compra', expedicao: 'Separação e entrega',
    instalacao: 'Instalação', posVenda: 'Pós-venda',
  }
  const stageLabel = STAGE_LABELS[input.stage] ?? input.stage
  const n = rows.length
  const desc = n === 0
    ? `Etapa ${stageLabel} registrada via WhatsApp`
    : `${n} ${n === 1 ? 'mensagem vinculada' : 'mensagens vinculadas'} do WhatsApp (${stageLabel})`

  try {
    await admin.from('solicitation_events').insert({
      solicitation_id: input.solicitationId,
      stage: input.stage,
      kind: 'note',
      description: desc,
      created_by: user.id,
    })
  } catch { /* best-effort */ }

  // sem revalidatePath: vem do CRM e não pode recarregar a conversa aberta
  await copyCrmLinksToStageFiles(input.solicitationId, input.stage, { revalidate: false })

  return { ok: true }
}

// ── Respostas rápidas (mensagens salvas da equipe) ──────────────────────────

export type CrmQuickReply = { id: string; title: string; body: string; sort: number }

export async function listCrmQuickReplies(): Promise<CrmQuickReply[]> {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  const { data } = await createAdminClient()
    .from('crm_quick_replies').select('id, title, body, sort')
    .order('sort', { ascending: true }).order('created_at', { ascending: true })
  return (data ?? []) as CrmQuickReply[]
}

export async function saveCrmQuickReply(input: { id?: string; title: string; body: string }): Promise<{ ok: true; reply: CrmQuickReply } | { error: string }> {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error ?? 'Sem permissão' }
  const title = input.title.trim().slice(0, 80)
  const body = input.body.trim()
  if (!title || !body) return { error: 'Preencha o título e a mensagem.' }
  if (body.length > 4000) return { error: 'Mensagem muito longa.' }
  const admin = createAdminClient()
  if (input.id) {
    const { data, error } = await admin.from('crm_quick_replies')
      .update({ title, body, updated_at: new Date().toISOString() }).eq('id', input.id)
      .select('id, title, body, sort').single()
    if (error) return { error: error.message }
    return { ok: true, reply: data as CrmQuickReply }
  }
  const { data: last } = await admin.from('crm_quick_replies').select('sort').order('sort', { ascending: false }).limit(1).maybeSingle()
  const { data, error } = await admin.from('crm_quick_replies')
    .insert({ title, body, sort: (last?.sort ?? 0) + 10, created_by: auth.actedBy?.id ?? auth.userId })
    .select('id, title, body, sort').single()
  if (error) return { error: error.message }
  return { ok: true, reply: data as CrmQuickReply }
}

export async function deleteCrmQuickReply(id: string): Promise<{ ok: true } | { error: string }> {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error ?? 'Sem permissão' }
  const { error } = await createAdminClient().from('crm_quick_replies').delete().eq('id', id)
  if (error) return { error: error.message }
  return { ok: true }
}

// ── Reações favoritas (os 6 emojis da fileira de reação, por atendente) ─────

export async function getMyReactionEmojis(): Promise<string[] | null> {
  const auth = await ensureStaff()
  if ('error' in auth) return null
  const uid = auth.actedBy?.id ?? auth.userId
  const { data } = await createAdminClient().from('users').select('crm_reaction_emojis').eq('id', uid).maybeSingle()
  const list = (data?.crm_reaction_emojis as string[] | null) ?? null
  return list && list.length ? list.filter(isValidReaction).slice(0, 6) : null
}

export async function saveMyReactionEmojis(emojis: string[]): Promise<{ ok: true } | { error: string }> {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error ?? 'Sem permissão' }
  const list = Array.from(new Set(emojis)).filter((e) => e && isValidReaction(e)).slice(0, 6)
  if (list.length !== 6) return { error: 'Escolha 6 emojis diferentes.' }
  const uid = auth.actedBy?.id ?? auth.userId
  const { error } = await createAdminClient().from('users').update({ crm_reaction_emojis: list }).eq('id', uid)
  if (error) return { error: error.message }
  return { ok: true }
}

// ─── Histórico de ocorrências da conversa ───────────────────────────────────
// crm_conversation_events (gatilho no banco, desde 01/11/2026) + as notas do sistema anteriores a ele
// (transferências e liberações que já ficavam escritas na conversa).
const HISTORY_EVENTS_SINCE = '2026-11-01T01:00:00Z'

export interface ConversationHistoryItem {
  id: string
  at: string
  actor: { id: string; name: string; avatar_url: string | null; avatar_color: string | null } | null // null = automático
  kind: string
  text: string
}

export async function getConversationHistory(conversationId: string): Promise<{ items: ConversationHistoryItem[] } | { error: string }> {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error ?? 'Sem permissão' }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return { error: acc.error }

  const [{ data: evs }, { data: notes }, { data: users }, { data: stages }, { data: labels }, { data: instances }] = await Promise.all([
    admin.from('crm_conversation_events').select('id, at, actor_id, kind, data').eq('conversation_id', conversationId).order('at', { ascending: false }).limit(300),
    admin.from('crm_messages').select('id, created_at, body').eq('conversation_id', conversationId).eq('is_system', true).lt('created_at', HISTORY_EVENTS_SINCE).order('created_at', { ascending: false }).limit(100),
    admin.from('users').select('id, name, avatar_url, avatar_color'),
    admin.from('crm_stages').select('id, name'),
    admin.from('crm_labels').select('id, name'),
    admin.from('crm_instances').select('id, label'),
  ])
  const userBy = new Map((users ?? []).map((u) => [u.id as string, u]))
  const name = (id: unknown) => (typeof id === 'string' && userBy.get(id)?.name) || null
  const stage = (id: unknown) => (typeof id === 'string' && (stages ?? []).find((x) => x.id === id)?.name) || null
  const label = (id: unknown) => (typeof id === 'string' && (labels ?? []).find((x) => x.id === id)?.name) || 'etiqueta apagada'
  const brl = (v: unknown) => (v == null || v === '' ? null : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }))

  const contactIds = (evs ?? []).flatMap((e: any) => e.kind === 'contact' ? [e.data?.from, e.data?.to] : []).filter((x): x is string => typeof x === 'string')
  const solIds = (evs ?? []).filter((e: any) => e.kind === 'solicitation').map((e: any) => e.data?.solicitation_id).filter(Boolean)
  const [{ data: contacts }, { data: sols }] = await Promise.all([
    contactIds.length ? admin.from('contacts').select('id, name').in('id', contactIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    solIds.length ? admin.from('solicitations').select('id, number, title').in('id', solIds) : Promise.resolve({ data: [] as { id: string; number: number; title: string | null }[] }),
  ])
  const contact = (id: unknown) => (typeof id === 'string' && (contacts ?? []).find((x) => x.id === id)?.name) || null
  const fmtDue = (d: unknown) => (typeof d === 'string' ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(d)) : '')

  const describe = (e: { kind: string; data: any }): string => {
    const d = e.data ?? {}
    switch (e.kind) {
      case 'created': {
        const inst = (instances ?? []).find((i) => i.id === d.instance_id)?.label
        return `Conversa começou${inst ? ` no WhatsApp ${inst}` : ''}${name(d.assigned_user_id) ? `, com ${name(d.assigned_user_id)} como consultor` : ''}`
      }
      case 'assigned':
        if (!d.to) return `Consultor ${name(d.from) ?? ''} retirado (sem responsável)`.replace('  ', ' ')
        return d.from ? `Consultor alterado de ${name(d.from) ?? 'usuário removido'} para ${name(d.to) ?? 'usuário removido'}` : `${name(d.to) ?? 'Alguém'} virou o consultor`
      case 'stage': return d.from ? `Etapa: ${stage(d.from) ?? 'coluna apagada'} → ${stage(d.to) ?? 'coluna apagada'}` : `Entrou na etapa ${stage(d.to) ?? 'coluna apagada'}`
      case 'value': return d.to == null ? `Valor removido (era ${brl(d.from)})` : d.from == null ? `Valor definido: ${brl(d.to)}` : `Valor: ${brl(d.from)} → ${brl(d.to)}`
      case 'restricted': return d.to === true || d.to === 'true' ? 'Conversa fechada para todos' : 'Conversa reaberta (segue o acesso do WhatsApp)'
      case 'contact': return d.to ? `Vinculada ao contato ${contact(d.to) ?? '(apagado)'}` : 'Contato desvinculado'
      case 'status': return d.to === 'open' ? 'Conversa reaberta' : `Status: ${d.to}`
      case 'label_add': return `Etiqueta "${label(d.label_id)}" adicionada`
      case 'label_remove': return `Etiqueta "${label(d.label_id)}" removida`
      case 'share': return `Liberada para ${name(d.user_id) ?? 'usuário'}`
      case 'unshare': return `Liberação de ${name(d.user_id) ?? 'usuário'} retirada`
      case 'block': return `${name(d.user_id) ?? 'Usuário'} bloqueado(a) nesta conversa`
      case 'unblock': return `${name(d.user_id) ?? 'Usuário'} desbloqueado(a)`
      case 'followup': return `Follow-up para ${fmtDue(d.due)}${name(d.user_id) ? ` (${name(d.user_id)})` : ''}${d.note ? `: ${d.note}` : ''}`
      case 'followup_done': return `Follow-up concluído${d.note ? `: ${d.note}` : ''}`
      case 'solicitation': {
        const sol = (sols ?? []).find((x) => x.id === d.solicitation_id)
        return `Registrada na solicitação${sol ? ` #${sol.number}${sol.title ? ` (${sol.title})` : ''}` : ''}`
      }
      default: return e.kind
    }
  }
  const actorOf = (id: string | null) => {
    const u = id ? userBy.get(id) : null
    return u ? { id: u.id as string, name: u.name as string, avatar_url: (u.avatar_url as string | null) ?? null, avatar_color: (u.avatar_color as string | null) ?? null } : null
  }

  const items: ConversationHistoryItem[] = [
    ...(evs ?? []).map((e: any) => ({ id: `e${e.id}`, at: e.at as string, actor: actorOf(e.actor_id), kind: e.kind as string, text: describe(e) })),
    ...(notes ?? []).map((n) => ({ id: `n${n.id}`, at: n.created_at as string, actor: null, kind: 'note', text: String(n.body ?? '') })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  return { items }
}

// ─── Conexões dos números (tela Conexões, só administradores) ───────────────
// Estado de cada WhatsApp (escrito pelo monitor crm-health-check) + últimas mensagens + log de acontecimentos.

export interface ConnectionRow {
  id: string
  label: string
  phone: string | null
  instance_name: string
  is_active: boolean
  status: 'ok' | 'warn' | 'down' | 'unknown'
  detail: string | null
  reason: string | null
  since: string | null
  checked_at: string | null
  state: string | null // open / close / connecting
  silent: boolean // conectado, mas sem receber mensagens (sessão travada)
  last_inbound_at: string | null
  last_outbound_at: string | null
  webhook: { enabled: boolean | null; events: string[] | null } | null
}

export interface ConnectionEvent {
  id: number
  at: string
  kind: string
  component: string
  who: string // nome do número/servidor
  instance_id: string | null
  message: string
}

export async function getCrmConnections(): Promise<{ rows: ConnectionRow[]; events: ConnectionEvent[]; server: { status: string; detail: string | null; since: string | null } | null } | { error: string }> {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error ?? 'Sem permissão' }
  const admin = createAdminClient()
  const [{ data: insts }, { data: health }, { data: evs }, { data: act }] = await Promise.all([
    admin.from('crm_instances').select('id, label, phone_e164, instance_name, is_active').order('label'),
    admin.from('crm_health').select('component, status, detail, reason, since, checked_at, meta'),
    admin.from('crm_health_events').select('id, component, kind, message, at').order('at', { ascending: false }).limit(300),
    admin.rpc('crm_instance_activity'),
  ])
  const healthBy = new Map((health ?? []).map((h: any) => [h.component as string, h]))
  const actBy = new Map(((act ?? []) as any[]).map((a) => [a.instance_id as string, a]))
  const rows: ConnectionRow[] = (insts ?? []).map((i: any) => {
    const h: any = healthBy.get(`instance:${i.id}`)
    const a: any = actBy.get(i.id)
    return {
      id: i.id, label: i.label, phone: i.phone_e164 ?? null, instance_name: i.instance_name, is_active: !!i.is_active,
      status: (h?.status ?? 'unknown') as ConnectionRow['status'],
      detail: h?.detail ?? null, reason: h?.reason ?? null, since: h?.since ?? null, checked_at: h?.checked_at ?? null,
      state: h?.meta?.state ?? null, silent: h?.meta?.silent === true,
      last_inbound_at: a?.last_inbound_at ?? null, last_outbound_at: a?.last_outbound_at ?? null,
      webhook: h?.meta?.webhook ? { enabled: h.meta.webhook.enabled ?? null, events: h.meta.webhook.events ?? null } : null,
    }
  })
  const labelOf = new Map((insts ?? []).map((i: any) => [i.id as string, i.label as string]))
  const whoOf = (component: string): { who: string; instance_id: string | null } => {
    if (component.startsWith('instance:')) { const id = component.slice(9); return { who: labelOf.get(id) ?? 'Número removido', instance_id: id } }
    if (component === 'evolution') return { who: 'Servidor do WhatsApp', instance_id: null }
    if (component === 'vps') return { who: 'Máquina na Hostinger', instance_id: null }
    if (component === 'envio') return { who: 'Envio de mensagem', instance_id: null }
    return { who: component, instance_id: null }
  }
  const events: ConnectionEvent[] = (evs ?? []).map((e: any) => ({
    id: e.id, at: e.at, kind: e.kind, component: e.component, message: e.message, ...whoOf(e.component),
  }))
  const evo: any = healthBy.get('evolution')
  return { rows, events, server: evo ? { status: evo.status, detail: evo.detail ?? null, since: evo.since ?? null } : null }
}

// Reinicia a conexão de um número na Evolution (para o "conectado mas mudo") e deixa no log quem pediu.
export async function restartCrmInstance(instanceId: string) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const { data: inst } = await admin.from('crm_instances').select('id, label, instance_name').eq('id', instanceId).maybeSingle()
  if (!inst) return { error: 'Número não encontrado' }
  const r = await callEvolutionSetup({ action: 'restart', instance_name: inst.instance_name })
  const who = auth.actedBy?.name ?? auth.name
  await admin.from('crm_health_events').insert({
    component: `instance:${inst.id}`,
    kind: r.error ? 'restart_failed' : 'restart_manual',
    message: r.error ? `${who} pediu para reiniciar a conexão de ${inst.label}, mas falhou: ${r.error}` : `${who} reiniciou a conexão de ${inst.label}.`,
    meta: { by: auth.actedBy?.id ?? auth.userId },
  })
  if (r.error) return { error: r.error as string }
  return { ok: true }
}

// ─── Mensagens agendadas ────────────────────────────────────────────────────

export interface ScheduledMessage {
  id: string
  body: string
  send_at: string
  status: 'pending' | 'sending' | 'failed'
  error: string | null
  by_name: string | null
}

function checkScheduleInput(text: string, sendAt: string): string | null {
  if (!text.trim()) return 'Mensagem vazia'
  if (text.length > 4000) return 'Mensagem muito longa'
  const at = new Date(sendAt).getTime()
  if (Number.isNaN(at)) return 'Escolha a data e a hora'
  if (at < Date.now() + 60_000) return 'Escolha um horário pelo menos 1 minuto à frente'
  if (at > Date.now() + 366 * 86_400_000) return 'Escolha uma data dentro de um ano'
  return null
}

export async function scheduleCrmMessage(input: {
  conversationId: string
  text: string
  sendAt: string
  replyToMessageId?: string | null
  mentioned?: string[]
  mentionAll?: boolean
}) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error }
  const invalid = checkScheduleInput(input.text, input.sendAt)
  if (invalid) return { error: invalid }
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, input.conversationId)
  if (!acc.ok) return { error: acc.error }
  let quotedProviderId: string | null = null
  let quotedText: string | null = null
  if (input.replyToMessageId) {
    const { data: parent } = await admin
      .from('crm_messages').select('provider_message_id, message_type, body, file_name, conversation_id')
      .eq('id', input.replyToMessageId).maybeSingle()
    if (parent && parent.conversation_id === input.conversationId && parent.provider_message_id) {
      quotedProviderId = parent.provider_message_id
      quotedText = messagePreview({ message_type: parent.message_type, body: parent.body, file_name: parent.file_name })
    }
  }
  const { error } = await admin.from('crm_scheduled_messages').insert({
    conversation_id: input.conversationId,
    sender_user_id: auth.userId,
    acted_by_user_id: auth.actedBy?.id ?? null,
    body: input.text,
    send_at: new Date(input.sendAt).toISOString(),
    mentioned: input.mentioned ?? [],
    mention_all: !!input.mentionAll,
    quoted_provider_id: quotedProviderId,
    quoted_text: quotedText,
  })
  if (error) return { error: error.message }
  return { ok: true }
}

export async function listScheduledMessages(conversationId: string): Promise<ScheduledMessage[]> {
  const auth = await ensureStaff()
  if ('error' in auth) return []
  const admin = createAdminClient()
  const acc = await convAccess(admin, auth, conversationId)
  if (!acc.ok) return []
  const { data } = await admin
    .from('crm_scheduled_messages')
    .select('id, body, send_at, status, error, sender:users!crm_scheduled_messages_sender_user_id_fkey(name), actor:users!crm_scheduled_messages_acted_by_user_id_fkey(name)')
    .eq('conversation_id', conversationId)
    .in('status', ['pending', 'sending', 'failed'])
    .order('send_at', { ascending: true })
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, body: r.body, send_at: r.send_at, status: r.status, error: r.error,
    by_name: r.actor?.name ?? r.sender?.name ?? null,
  }))
}

// Acesso à conversa da mensagem agendada (quem atende a conversa pode editar ou cancelar).
async function scheduledAccess(id: string) {
  const auth = await ensureStaff()
  if ('error' in auth) return { error: auth.error as string }
  const admin = createAdminClient()
  const { data: row } = await admin.from('crm_scheduled_messages').select('conversation_id').eq('id', id).maybeSingle()
  if (!row) return { error: 'Mensagem agendada não encontrada' }
  const acc = await convAccess(admin, auth, row.conversation_id)
  if (!acc.ok) return { error: acc.error as string }
  return { admin }
}

export async function updateScheduledMessage(id: string, input: { text: string; sendAt: string }) {
  const invalid = checkScheduleInput(input.text, input.sendAt)
  if (invalid) return { error: invalid }
  const a = await scheduledAccess(id)
  if ('error' in a) return { error: a.error }
  const { data } = await a.admin.from('crm_scheduled_messages')
    .update({ body: input.text, send_at: new Date(input.sendAt).toISOString(), status: 'pending', error: null })
    .eq('id', id).in('status', ['pending', 'failed']).select('id')
  return data?.length ? { ok: true } : { error: 'Esta mensagem já foi enviada ou cancelada' }
}

export async function cancelScheduledMessage(id: string) {
  const a = await scheduledAccess(id)
  if ('error' in a) return { error: a.error }
  const { data } = await a.admin.from('crm_scheduled_messages')
    .update({ status: 'canceled' }).eq('id', id).in('status', ['pending', 'failed']).select('id')
  return data?.length ? { ok: true } : { error: 'Esta mensagem já foi enviada ou cancelada' }
}

export async function sendScheduledNow(id: string) {
  const a = await scheduledAccess(id)
  if ('error' in a) return { error: a.error }
  return sendScheduled(id, { manual: true })
}
