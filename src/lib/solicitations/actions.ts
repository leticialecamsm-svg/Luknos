'use server'

// Server actions da Solicitação (Lote 1). Mesmo padrão de
// src/lib/policies/actions.ts: sem RLS nas tabelas novas, então toda leitura
// e escrita passa por aqui com o admin client, e cada action confere login
// antes de fazer qualquer coisa.
//
// getSolicitation junta tudo que está linkado por solicitation_id nas
// tabelas de sempre (quotes, negotiations, shipments, visits,
// design_projects) mais as tabelas novas desta Solicitação
// (purchase_checklist_items, installation_trackings, post_sale_followups) —
// registros separados, como documentado em design-projects-actions.ts e na
// migration 20260929_solicitations_core.sql, não um card único.

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { fetchCrmMediaToDrive } from '@/lib/crm-media'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { discardNewSolicitation } from '@/lib/solicitations/discard'
import { updateShipment, updateTemperature } from '@/lib/actions'
import { updateDesignProjectStatus } from '@/lib/design-projects-actions'
import { PROJECT_TITLE, stageOfKind, kindOfStage, type ProjectKind } from '@/lib/solicitations/project-kinds'
import {
  findOrCreateFolder, uploadFile, copyFile, createResumableUploadSession, trashFile,
  isDriveConnected, driveRootFolderId, folderIdFromLink,
  listFolderFiles, type DriveFileItem,
} from '@/lib/google-drive'

type R = { error?: string; ok?: boolean; id?: string }

export type SolicitationEvent = {
  id: string
  stage: string | null
  kind: 'note' | 'system'
  description: string
  created_at: string
  created_by: string | null
  authorName: string | null
  authorAvatarColor: string | null
  authorAvatarUrl: string | null
}

export type CrmConversationOption = {
  contactType?: string | null
  id: string
  instanceId: string
  isGroup: boolean
  instanceLabel: string
  phone: string | null
  contactName: string | null
  assignedName: string | null
  lastAt: string | null
  lastBody: string | null
  lastDirection: 'inbound' | 'outbound' | null
  lastType: string | null
}

export type StageLink = {
  contactType?: string | null
  id: string
  kind: 'contact' | 'conversation'
  refId: string
  label: string
  sublabel: string | null
  phone: string | null
  href: string | null
}

export type StageFileStage = 'visita' | 'projeto' | 'alocacao' | 'orcamento' | 'compra' | 'expedicao' | 'instalacao' | 'posVenda'

async function requireUser() {
  const { data: { user } } = await createClient().auth.getUser()
  return user
}

function refresh(id?: string) {
  revalidatePath('/solicitacoes')
  if (id) revalidatePath(`/solicitacoes/${id}`)
}

// Registro de histórico best-effort: NUNCA derruba nem atrasa a action
// principal. Se a tabela ainda não existir (migration não aplicada) ou o
// insert falhar, só loga no servidor e segue.
async function logSolicitationEvent(
  solicitationId: string,
  stage: string | null,
  description: string,
  userId: string | null,
  kind: 'note' | 'system' = 'system'
): Promise<void> {
  try {
    const { error } = await createAdminClient().from('solicitation_events').insert({
      solicitation_id: solicitationId,
      stage,
      kind,
      description,
      created_by: userId,
    })
    if (error) console.error('[logSolicitationEvent]', error.message)
  } catch (e) {
    console.error('[logSolicitationEvent]', e)
  }
}

// Nota manual de qualquer colaborador no Histórico da Solicitação.
export async function addSolicitationNote(solicitationId: string, text: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const clean = text.trim()
  if (!clean) return { error: 'Escreva a nota' }
  const { error } = await createAdminClient().from('solicitation_events').insert({
    solicitation_id: solicitationId,
    stage: null,
    kind: 'note',
    description: clean.slice(0, 2000),
    created_by: user.id,
  })
  if (error) return { error: error.message }
  refresh(solicitationId)
  return { ok: true }
}

// ── Leitura consolidada ───────────────────────────────────────────────────

export type SolicitationView = {
  id: string
  number: number
  title: string | null
  clientId: string
  clientName: string | null
  clientPhone: string | null
  // conversas do CRM ligadas à solicitação (origem + conversas das mensagens vinculadas)
  crmConversationIds: string[]
  clientEmail: string | null
  architectId: string | null
  architectName: string | null
  // Campos de caracterização (agora na tabela solicitations)
  category: string | null
  size: string | null
  origin: string | null
  workStage: string | null
  priority: string
  createdAt: string
  quotes: any[]
  negotiations: any[]
  shipments: any[]
  visits: any[]
  designProjects: any[]
  purchaseChecklistItems: any[]
  installationTrackings: any[]
  postSaleFollowups: any[]
  suppliers: { id: string; name: string }[]
  // Histórico manual/automático (solicitation_events), mais novo primeiro.
  events: SolicitationEvent[]
  // Usuários distintos que criaram registros desta Solicitação (created_by).
  team: { id: string; name: string; avatar_color: string | null; avatar_url: string | null }[]
  // Contatos e conversas do CRM ligados a cada etapa (chave = stage id).
  stageLinks: Record<string, StageLink[]>
  // Mensagens do WhatsApp vinculadas pelo CRM a cada etapa (chave = stage id).
  crmMessages: Record<string, { id: string; body: string | null; messageType: string; fileName: string | null; createdAt: string; linkedAt: string; field: string; direction: string; storagePath: string | null; mimeType: string | null; conversationId: string | null; mediaUrl: string | null }[]>
  // Responsáveis designados por etapa (chave = stage id).
  stageResponsibles: Record<string, { id: string; name: string; avatar_url: string | null; avatar_color: string | null }[]>
  tabs: {
    visita: boolean
    projeto: boolean
    orcamento: boolean
    negociacao: boolean
    alocacao: boolean
    compra: boolean
    expedicao: boolean
    instalacao: boolean
    posVenda: boolean
  }
}

export async function getSolicitation(id: string): Promise<SolicitationView | null> {
  const user = await requireUser()
  if (!user) return null
  const db = createAdminClient()

  const { data: solicitation } = await db
    .from('solicitations')
    .select('id, number, title, client_id, architect_id, created_by, created_at, category, size, origin, work_stage, priority, crm_conversation_id, client:client_id(id, name, phone, email), architect:architect_id(id, name)')
    .eq('id', id)
    .maybeSingle()
  if (!solicitation) return null

  const [
    { data: quotes },
    { data: negotiations },
    { data: shipments },
    { data: visits },
    { data: designProjects },
    { data: purchaseChecklistItems },
    { data: installationTrackings },
    { data: postSaleFollowups },
    { data: suppliers },
  ] = await Promise.all([
    db.from('quotes').select('*').eq('solicitation_id', id).order('created_at', { ascending: false }),
    db.from('negotiations').select('*').eq('solicitation_id', id),
    db.from('shipments').select('*').eq('solicitation_id', id).order('created_at', { ascending: false }),
    db.from('visits').select('*').eq('solicitation_id', id).order('created_at', { ascending: false }),
    db.from('design_projects').select('*').eq('solicitation_id', id).order('created_at', { ascending: false }),
    db.from('purchase_checklist_items').select('*').eq('solicitation_id', id).order('created_at', { ascending: true }),
    db.from('installation_trackings').select('*').eq('solicitation_id', id).order('created_at', { ascending: false }),
    db.from('post_sale_followups').select('*').eq('solicitation_id', id).order('created_at', { ascending: false }),
    // Fornecedores (tabela já usada no módulo de precificação/orçamento —
    // src/lib/pricing/actions.ts — reaproveitada aqui pro dropdown de
    // "Compra de material" em vez de texto livre).
    db.from('pricing_suppliers').select('id, name').eq('is_active', true).order('name'),
  ])

  // Responsáveis por etapa (tabela nova 20261012). Best-effort: se a migração
  // ainda não foi aplicada, só devolve mapa vazio.
  let stageRespMap: Record<string, { id: string; name: string; avatar_url: string | null; avatar_color: string | null }[]> = {}
  try {
    const { data } = await db
      .from('solicitation_stage_responsibles')
      .select('stage, user:user_id(id, name, avatar_url, avatar_color)')
      .eq('solicitation_id', id)
    for (const row of (data ?? []) as any[]) {
      const u = row.user
      if (!u) continue
      ;(stageRespMap[row.stage] ??= []).push({
        id: u.id, name: u.name, avatar_url: u.avatar_url ?? null, avatar_color: u.avatar_color ?? null,
      })
    }
  } catch {}

  // Contatos/conversas ligados às etapas. Conversas são lidas com a sessão do
  // próprio usuário: o RLS do CRM esconde as privadas/restritas.
  const stageLinks: Record<string, StageLink[]> = {}
  try {
    const { data: links } = await db
      .from('solicitation_stage_links')
      .select('id, stage, kind, ref_id')
      .eq('solicitation_id', id)
      .order('created_at', { ascending: true })
    const rows = (links ?? []) as any[]
    const contactIds = rows.filter(l => l.kind === 'contact').map(l => l.ref_id)
    const convIds = rows.filter(l => l.kind === 'conversation').map(l => l.ref_id)
    const [{ data: cs }, convInfo] = await Promise.all([
      contactIds.length ? db.from('contacts').select('id, name, phone, type').in('id', contactIds) : Promise.resolve({ data: [] as any[] }),
      convIds.length ? resolveConversationLabels(convIds) : Promise.resolve(new Map<string, { label: string; sublabel: string | null; phone: string | null; contactType: string | null }>()),
    ])
    const contactById = new Map<string, any>((cs ?? []).map((c: any) => [c.id, c]))
    for (const l of rows) {
      let item: StageLink | null = null
      if (l.kind === 'contact') {
        const c = contactById.get(l.ref_id)
        if (c) item = { id: l.id, kind: 'contact', refId: l.ref_id, label: c.name, sublabel: c.phone ?? null, phone: c.phone ?? null, href: null, contactType: c.type ?? null }
      } else {
        const c = convInfo.get(l.ref_id)
        if (c) item = { id: l.id, kind: 'conversation', refId: l.ref_id, label: c.label, sublabel: c.sublabel, phone: c.phone, href: `/crm/conversas?c=${l.ref_id}`, contactType: c.contactType }
      }
      if (item) (stageLinks[l.stage] ??= []).push(item)
    }
  } catch {}

  // Mensagens do CRM vinculadas a cada etapa. Best-effort: se a tabela não existir, vira {}.
  let crmMessages: Record<string, { id: string; body: string | null; messageType: string; fileName: string | null; createdAt: string; linkedAt: string; field: string; direction: string; storagePath: string | null; mimeType: string | null; conversationId: string | null; mediaUrl: string | null }[]> = {}
  try {
    const { data: crmRows } = await db
      .from('crm_solicitation_links')
      .select('stage, crm_message_id, field, note, created_at, crm_messages(id, body, message_type, file_name, created_at, direction, storage_path, drive_file_id, mime_type, conversation_id)')
      .eq('solicitation_id', id)
      .order('created_at', { ascending: true })
    for (const row of (crmRows ?? []) as any[]) {
      const m = row.crm_messages
      if (!m) continue
      ;(crmMessages[row.stage] ??= []).push({
        id: m.id, body: m.body, messageType: m.message_type, fileName: m.file_name,
        createdAt: m.created_at, linkedAt: row.created_at, field: row.field ?? 'observation', direction: m.direction,
        storagePath: m.storage_path ?? null, mimeType: m.mime_type ?? null,
        conversationId: m.conversation_id ?? null, mediaUrl: m.drive_file_id ? `/api/crm/media/${m.id}` : null,
      })
    }
    // Gera URLs assinadas (1h) para mídias ainda no Supabase Storage
    const withPath = Object.values(crmMessages).flat().filter((m) => m.storagePath && !m.mediaUrl)
    if (withPath.length > 0) {
      const { data: signed } = await db.storage.from('crm-attachments').createSignedUrls(
        withPath.map((m) => m.storagePath!), 3600,
      )
      const urlMap: Record<string, string> = {}
      for (const s of signed ?? []) { if (s.path && s.signedUrl) urlMap[s.path] = s.signedUrl }
      for (const msgs of Object.values(crmMessages)) {
        for (const m of msgs) {
          if (m.storagePath && urlMap[m.storagePath]) m.mediaUrl = urlMap[m.storagePath]
        }
      }
    }
  } catch {}

  // Histórico: se a tabela ainda não existe (migration pendente), vira vazio.
  let eventRows: any[] = []
  try {
    const { data, error } = await db
      .from('solicitation_events')
      .select('id, stage, kind, description, created_by, created_at')
      .eq('solicitation_id', id)
      .order('created_at', { ascending: false })
      .limit(100)
    if (!error) eventRows = data ?? []
  } catch {
    eventRows = []
  }

  // Equipe: apenas responsáveis por etapa. Busca todos os autores de eventos
  // para mostrar nomes/avatares no histórico, mas o campo `team` fica restrito
  // aos responsáveis por etapa.
  const stageRespIds = Object.values(stageRespMap).flat().map((u) => u.id)
  const eventAuthorIds = eventRows.map((r: any) => r.created_by).filter(Boolean) as string[]
  const creatorIds = Array.from(new Set([...stageRespIds, ...eventAuthorIds]))
  const { data: teamUsers } = creatorIds.length
    ? await db.from('users').select('id, name, avatar_color, avatar_url').in('id', creatorIds)
    : { data: [] as any[] }

  const userById = new Map<string, any>((teamUsers ?? []).map((u: any) => [u.id, u]))
  const events: SolicitationEvent[] = eventRows.map((e: any) => {
    const u = e.created_by ? userById.get(e.created_by) : null
    return {
      id: e.id,
      stage: e.stage ?? null,
      kind: e.kind === 'note' ? 'note' : 'system',
      description: e.description,
      created_at: e.created_at,
      created_by: e.created_by ?? null,
      authorName: u?.name ?? null,
      authorAvatarColor: u?.avatar_color ?? null,
      authorAvatarUrl: u?.avatar_url ?? null,
    }
  })

  return {
    id: solicitation.id,
    number: solicitation.number,
    title: (solicitation as any).title ?? null,
    clientId: solicitation.client_id,
    clientName: (solicitation as any).client?.name ?? null,
    clientPhone: (solicitation as any).client?.phone ?? null,
    crmConversationIds: Array.from(new Set([
      (solicitation as any).crm_conversation_id,
      ...Object.values(crmMessages).flat().map((m) => m.conversationId),
    ].filter((x): x is string => !!x))),
    clientEmail: (solicitation as any).client?.email ?? null,
    architectId: solicitation.architect_id,
    architectName: (solicitation as any).architect?.name ?? null,
    category: (solicitation as any).category ?? null,
    size: (solicitation as any).size ?? null,
    origin: (solicitation as any).origin ?? null,
    workStage: (solicitation as any).work_stage ?? null,
    priority: (solicitation as any).priority ?? 'normal',
    createdAt: solicitation.created_at,
    quotes: quotes ?? [],
    negotiations: negotiations ?? [],
    shipments: shipments ?? [],
    visits: visits ?? [],
    designProjects: designProjects ?? [],
    purchaseChecklistItems: purchaseChecklistItems ?? [],
    installationTrackings: installationTrackings ?? [],
    postSaleFollowups: postSaleFollowups ?? [],
    suppliers: suppliers ?? [],
    events,
    team: stageRespIds.map(id => userById.get(id)).filter(Boolean).map((u: any) => ({ id: u.id, name: u.name, avatar_color: u.avatar_color ?? null, avatar_url: u.avatar_url ?? null })),
    stageResponsibles: stageRespMap,
    stageLinks,
    crmMessages,
    tabs: {
      visita: (visits ?? []).length > 0,
      projeto: (designProjects ?? []).some((p: any) => stageOfKind(p.kind) === 'projeto'),
      alocacao: (designProjects ?? []).some((p: any) => stageOfKind(p.kind) === 'alocacao'),
      orcamento: (quotes ?? []).length > 0,
      negociacao: (negotiations ?? []).length > 0,
      compra: (purchaseChecklistItems ?? []).length > 0,
      expedicao: (shipments ?? []).length > 0,
      instalacao: (installationTrackings ?? []).length > 0,
      posVenda: (postSaleFollowups ?? []).length > 0,
    },
  }
}

// ── Compra de material (purchase_checklist_items) ────────────────────────

export async function savePurchaseChecklistItem(input: {
  id?: string
  solicitationId: string
  description: string
  supplier?: string | null
  status?: 'a_pedir' | 'pedido' | 'recebido'
  expectedDeliveryDate?: string | null
  quantity?: string | null
}): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  if (!input.description.trim()) return { error: 'Descreva o item' }
  const db = createAdminClient()
  if (input.id) {
    const { error } = await db.from('purchase_checklist_items').update({
      description: input.description.trim(),
      supplier: input.supplier || null,
      status: input.status ?? 'a_pedir',
      expected_delivery_date: input.expectedDeliveryDate || null,
      quantity: input.quantity || null,
    }).eq('id', input.id)
    if (error) return { error: error.message }
    await logSolicitationEvent(input.solicitationId, 'compra', `Compra editada: ${input.description.trim()}`, user.id)
    refresh(input.solicitationId)
    return { ok: true, id: input.id }
  }
  const { data, error } = await db.from('purchase_checklist_items').insert({
    solicitation_id: input.solicitationId,
    description: input.description.trim(),
    supplier: input.supplier || null,
    status: input.status ?? 'a_pedir',
    expected_delivery_date: input.expectedDeliveryDate || null,
    quantity: input.quantity || null,
    created_by: user.id,
  }).select('id').single()
  if (error) return { error: error.message }
  await logSolicitationEvent(input.solicitationId, 'compra', `Item de compra criado: ${input.description.trim()}`, user.id)
  refresh(input.solicitationId)
  return { ok: true, id: data?.id }
}

const PURCHASE_LOG_LABEL: Record<string, string> = { a_pedir: 'A pedir', pedido: 'Pedido', recebido: 'Recebido' }

export async function updatePurchaseChecklistItemStatus(
  id: string,
  solicitationId: string,
  status: 'a_pedir' | 'pedido' | 'recebido',
  label?: string
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('purchase_checklist_items').update({ status }).eq('id', id)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, 'compra', `Compra: ${label || 'item'} → ${PURCHASE_LOG_LABEL[status] ?? status}`, user.id)
  refresh(solicitationId)
  return { ok: true }
}

export async function deletePurchaseChecklistItem(id: string, solicitationId: string, label?: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('purchase_checklist_items').delete().eq('id', id)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, 'compra', 'Item de compra excluído' + (label ? `: ${label}` : ''), user.id)
  refresh(solicitationId)
  return { ok: true }
}

// ── Acompanhamento de instalação (installation_trackings) ────────────────

const INSTALLATION_LOG_LABEL: Record<string, string> = {
  agendada: 'Agendada', em_andamento: 'Em andamento', concluida: 'Concluída', com_pendencia: 'Com pendência',
}

export async function saveInstallationTracking(input: {
  id?: string
  solicitationId: string
  scheduledDate?: string | null
  team?: string | null
  status?: 'agendada' | 'em_andamento' | 'concluida' | 'com_pendencia'
  photos?: string[]
  notes?: string | null
}): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const db = createAdminClient()
  const payload = {
    scheduled_date: input.scheduledDate || null,
    team: input.team || null,
    status: input.status ?? 'agendada',
    photos: input.photos ?? [],
    notes: input.notes || null,
  }
  if (input.id) {
    const { error } = await db.from('installation_trackings').update(payload).eq('id', input.id)
    if (error) return { error: error.message }
    await logSolicitationEvent(input.solicitationId, 'instalacao', `Instalação atualizada (${INSTALLATION_LOG_LABEL[payload.status] ?? payload.status})`, user.id)
    refresh(input.solicitationId)
    return { ok: true, id: input.id }
  }
  const { data, error } = await db.from('installation_trackings').insert({
    solicitation_id: input.solicitationId,
    ...payload,
    created_by: user.id,
  }).select('id').single()
  if (error) return { error: error.message }
  await logSolicitationEvent(input.solicitationId, 'instalacao', `Instalação agendada${payload.team ? `: ${payload.team}` : ''}`, user.id)
  refresh(input.solicitationId)
  return { ok: true, id: data?.id }
}

export async function deleteInstallationTracking(id: string, solicitationId: string, label?: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('installation_trackings').delete().eq('id', id)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, 'instalacao', 'Instalação excluída' + (label ? `: ${label}` : ''), user.id)
  refresh(solicitationId)
  return { ok: true }
}

// ── Pós-venda (post_sale_followups) ───────────────────────────────────────

export async function savePostSaleFollowup(input: {
  id?: string
  solicitationId: string
  contactedAt?: string | null
  satisfaction?: string | null
  issueReported?: string | null
  resolution?: string | null
}): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const db = createAdminClient()
  const payload = {
    contacted_at: input.contactedAt || null,
    satisfaction: input.satisfaction || null,
    issue_reported: input.issueReported || null,
    resolution: input.resolution || null,
  }
  if (input.id) {
    const { error } = await db.from('post_sale_followups').update(payload).eq('id', input.id)
    if (error) return { error: error.message }
    await logSolicitationEvent(input.solicitationId, 'posVenda', 'Contato de pós-venda atualizado', user.id)
    refresh(input.solicitationId)
    return { ok: true, id: input.id }
  }
  const { data, error } = await db.from('post_sale_followups').insert({
    solicitation_id: input.solicitationId,
    ...payload,
    created_by: user.id,
  }).select('id').single()
  if (error) return { error: error.message }
  await logSolicitationEvent(input.solicitationId, 'posVenda', 'Contato de pós-venda registrado', user.id)
  refresh(input.solicitationId)
  return { ok: true, id: data?.id }
}

export async function deletePostSaleFollowup(id: string, solicitationId: string, label?: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('post_sale_followups').delete().eq('id', id)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, 'posVenda', 'Pós-venda excluído' + (label ? `: ${label}` : ''), user.id)
  refresh(solicitationId)
  return { ok: true }
}

// ── Editar expedição a partir da Solicitação (Bug #2) ─────────────────────
// Reaproveita a mesma updateShipment de src/lib/actions.ts (usada por
// /shipping) em vez de inventar uma escrita paralela na tabela shipments —
// só adiciona o revalidatePath da Solicitação, que aquela action não
// conhece, pra tela de detalhe refletir a edição na hora.

const SHIPMENT_LOG_LABEL: Record<string, string> = {
  queued: 'Na fila', in_progress: 'Em separação', completed: 'Separado', awaiting_material: 'Aguardando material', delivered: 'Entregue',
}

export async function updateShipmentForSolicitation(
  id: string,
  solicitationId: string,
  updates: {
    delivery_type?: 'delivery' | 'pickup'
    delivery_date?: string
    separation_status?: 'queued' | 'in_progress' | 'completed' | 'awaiting_material' | 'delivered'
    priority?: 'low' | 'mid' | 'high'
  }
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  try {
    await updateShipment(id, updates)
  } catch (e: any) {
    return { error: e?.message ?? 'Erro ao atualizar expedição' }
  }
  await logSolicitationEvent(solicitationId, 'expedicao', 'Separação e entrega atualizada' + (updates.separation_status ? ` (${SHIPMENT_LOG_LABEL[updates.separation_status] ?? updates.separation_status})` : ''), user.id)
  refresh(solicitationId)
  return { ok: true }
}

// ── Entrar na etapa Visita/Projeto a partir da Solicitação (Bug #8) ──────
// Mesma lógica de createVisit/createDesignProject de
// design-projects-actions.ts, mas já nascendo linkada a esta solicitation
// (e usando o admin client / client_id-architect_id já conhecidos da
// Solicitação, sem duplicar aquele arquivo nem mexer em /design-projects).

export async function createVisitForSolicitation(input: {
  solicitationId: string
  clientId: string
  architectId?: string | null
  title: string
  scheduledAt?: string | null
  address?: string | null
  notes?: string | null
}): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  if (!input.title.trim()) return { error: 'Descreva a visita' }
  const db = createAdminClient()
  const { data, error } = await db.from('visits').insert({
    solicitation_id: input.solicitationId,
    client_id: input.clientId,
    architect_id: input.architectId || null,
    title: input.title.trim(),
    scheduled_at: input.scheduledAt || null,
    address: input.address || null,
    notes: input.notes || null,
    status: input.scheduledAt ? 'scheduled' : 'to_schedule',
    created_by: user.id,
  }).select('id').single()
  if (error) return { error: error.message }
  await logSolicitationEvent(input.solicitationId, 'visita', `Visita criada: ${input.title.trim()}`, user.id)
  refresh(input.solicitationId)
  return { ok: true, id: data?.id }
}

// Título fixo por etapa (não há mais campo de título nem de tipo).
export async function createDesignProjectForSolicitation(input: {
  solicitationId: string
  clientId: string
  architectId?: string | null
  kind?: ProjectKind
  deliveryDate?: string | null
  status?: 'fila' | 'em_andamento' | 'concluido'
}): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const kind: ProjectKind = input.kind ?? 'elaboracao'
  const title = PROJECT_TITLE[kind]
  const { data, error } = await createAdminClient().from('design_projects').insert({
    solicitation_id: input.solicitationId,
    client_id: input.clientId,
    architect_id: input.architectId || null,
    title,
    kind,
    delivery_date: input.deliveryDate || null,
    status: input.status ?? 'fila',
    created_by: user.id,
  }).select('id').single()
  if (error) return { error: error.message }
  await logSolicitationEvent(input.solicitationId, stageOfKind(kind), `${title} criado`, user.id)
  refresh(input.solicitationId)
  return { ok: true, id: data?.id }
}

async function projectStageOf(id: string) {
  const { data } = await createAdminClient().from('design_projects').select('kind').eq('id', id).maybeSingle()
  return stageOfKind(data?.kind)
}

export async function updateDesignProjectDeliveryDateForSolicitation(id: string, solicitationId: string, deliveryDate: string | null): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('design_projects').update({ delivery_date: deliveryDate || null }).eq('id', id)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, await projectStageOf(id), deliveryDate ? `Data de entrega: ${deliveryDate.split('-').reverse().join('/')}` : 'Data de entrega removida', user.id)
  refresh(solicitationId)
  return { ok: true }
}

// ── Pergunta da venda fechada: pedir o Projeto de Alocação de pontos ─────

// Solicitação de um orçamento e se ela já tem projeto de alocação (para não perguntar de novo).
export async function getAllocationAsk(input: { quoteId?: string | null; solicitationId?: string | null }): Promise<{ solicitationId: string; clientId: string; architectId: string | null } | null> {
  const user = await requireUser()
  if (!user) return null
  const db = createAdminClient()
  let sid = input.solicitationId ?? null
  if (!sid && input.quoteId) {
    const { data } = await db.from('quotes').select('solicitation_id').eq('id', input.quoteId).maybeSingle()
    sid = data?.solicitation_id ?? null
  }
  if (!sid) return null
  const [{ data: sol }, { count }] = await Promise.all([
    db.from('solicitations').select('client_id, architect_id').eq('id', sid).is('deleted_at', null).maybeSingle(),
    db.from('design_projects').select('id', { count: 'exact', head: true }).eq('solicitation_id', sid).eq('kind', 'alocacao_pontos'),
  ])
  if (!sol || (count ?? 0) > 0) return null
  return { solicitationId: sid, clientId: sol.client_id, architectId: sol.architect_id ?? null }
}

// ── Editar visita a partir da Solicitação (pedido Letícia, rodada 2) ─────
// Mesmo padrão de updateShipmentForSolicitation: admin client + guard de
// login + revalidatePath, só que escrevendo direto em `visits` (não existe
// uma updateVisit genérica em design-projects-actions.ts pra reaproveitar —
// só updateVisitStatus, que troca status isolado).

const VISIT_LOG_LABEL: Record<string, string> = {
  to_schedule: 'A agendar', scheduled: 'Agendada', done: 'Realizada', not_needed: 'Não necessária',
}

export async function updateVisitForSolicitation(
  id: string,
  solicitationId: string,
  updates: {
    title?: string
    scheduledAt?: string | null
    address?: string | null
    status?: 'to_schedule' | 'scheduled' | 'done' | 'not_needed'
  }
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const db = createAdminClient()
  const payload: Record<string, any> = {}
  if (updates.title !== undefined) payload.title = updates.title.trim() || null
  if (updates.scheduledAt !== undefined) payload.scheduled_at = updates.scheduledAt || null
  if (updates.address !== undefined) payload.address = updates.address || null
  if (updates.status !== undefined) payload.status = updates.status
  const { error } = await db.from('visits').update(payload).eq('id', id)
  if (error) return { error: error.message }
  const vLabel = updates.title?.trim()
  await logSolicitationEvent(
    solicitationId, 'visita',
    updates.status ? `Visita${vLabel ? ` "${vLabel}"` : ''} → ${VISIT_LOG_LABEL[updates.status] ?? updates.status}` : `Visita editada${vLabel ? `: ${vLabel}` : ''}`,
    user.id
  )
  refresh(solicitationId)
  return { ok: true }
}

// ── Editar o conteúdo rico (HTML) do Projeto a partir da Solicitação ─────
// Reaproveita a coluna design_projects.description (já existe desde
// 20260913_design_projects_and_standalone_visits.sql, usada antes como texto
// livre) pra guardar o HTML do editor rico — sem coluna nova.

export async function updateDesignProjectDescriptionForSolicitation(
  id: string,
  solicitationId: string,
  descriptionHtml: string
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('design_projects').update({ description: descriptionHtml }).eq('id', id)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, await projectStageOf(id), 'Notas do projeto atualizadas', user.id)
  refresh(solicitationId)
  return { ok: true }
}

// ── Status (workflow) do Projeto a partir da Solicitação ─────────────────
// Fino wrapper sobre a updateDesignProjectStatus já exportada de
// design-projects-actions.ts (não duplica a escrita) — só adiciona o
// revalidatePath da Solicitação, que aquela action não conhece.

export async function updateDesignProjectStatusForSolicitation(
  id: string,
  solicitationId: string,
  status: 'fila' | 'em_andamento' | 'concluido'
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const res = await updateDesignProjectStatus(id, status)
  if ((res as any)?.error) return { error: (res as any).error }
  await logSolicitationEvent(solicitationId, await projectStageOf(id), `Projeto → ${status === 'fila' ? 'Na fila' : status === 'em_andamento' ? 'Em andamento' : 'Concluído'}`, user.id)
  refresh(solicitationId)
  return { ok: true }
}

// ── Upload de arquivo pro Drive por etapa (Visita/Projeto/Expedição) ─────
// Mesmo padrão de pasta usado por syncQuoteFilesToDrive em google-drive.ts:
// resolve/cria a pasta raiz da Solicitação (reaproveitando o drive_link do
// orçamento vinculado quando existe, pra cair na MESMA pasta que o usuário
// já conhece pela aba Orçamento) e, dentro dela, acha/cria uma subpasta com
// o nome da etapa, aí sobe o arquivo com uploadFile.

const STAGE_FOLDER_NAME: Record<string, string> = {
  visita: 'Visita',
  projeto: 'Projeto',
  alocacao: 'Alocação de pontos',
  orcamento: 'Orçamento',
  compra: 'Compra de material',
  expedicao: 'Separação e entrega',
  instalacao: 'Instalação',
  posVenda: 'Pós-venda',
}

const FOLDER_ILLEGAL = /[\\/:*?"<>|]+/g

async function resolveSolicitationDriveFolderId(db: ReturnType<typeof createAdminClient>, solicitationId: string): Promise<string> {
  // 1) Já existe algum orçamento vinculado a esta Solicitação com
  // drive_link preenchido? usa a mesma pasta (nome cliente/orçamento) que o
  // usuário já vê na aba Orçamento.
  const { data: quotes } = await db
    .from('quotes')
    .select('id, drive_link, client_id')
    .eq('solicitation_id', solicitationId)
    .order('created_at', { ascending: false })
  const withLink = (quotes ?? []).find((q: any) => folderIdFromLink(q.drive_link))
  if (withLink) {
    const folderId = folderIdFromLink(withLink.drive_link)
    if (folderId) return folderId
  }

  // 2) Sem orçamento com pasta ainda: cria/acha uma pasta com o nome do
  // cliente da Solicitação, direto na raiz do Drive (mesmo padrão de nome
  // usado por syncQuoteFilesToDrive quando não há cliente linkável).
  const { data: solicitation } = await db
    .from('solicitations')
    .select('id, number, client_id, client:client_id(name)')
    .eq('id', solicitationId)
    .maybeSingle()
  const clientName = String((solicitation as any)?.client?.name ?? '').replace(FOLDER_ILLEGAL, ' ').trim()
  const folder = await findOrCreateFolder(clientName || `Solicitação ${solicitation?.number ?? solicitationId}`, driveRootFolderId())
  return folder.id
}

// Resolução da subpasta de uma etapa (Visita/Projeto/Separação) — fatorada
// aqui pra ser reaproveitada tanto pelo upload quanto pela listagem, em vez
// de duplicar a lógica de "acha a pasta raiz da Solicitação, depois acha/cria
// a subpasta da etapa dentro dela" (pedido explícito: não duplicar).
async function resolveStageFolderId(
  db: ReturnType<typeof createAdminClient>,
  solicitationId: string,
  stage: StageFileStage
): Promise<string> {
  const rootFolderId = await resolveSolicitationDriveFolderId(db, solicitationId)
  const stageFolder = await findOrCreateFolder(STAGE_FOLDER_NAME[stage] ?? stage, rootFolderId)
  return stageFolder.id
}

const STAGE_FILE_STAGES: StageFileStage[] = ['visita', 'projeto', 'alocacao', 'orcamento', 'compra', 'expedicao', 'instalacao', 'posVenda']

// Copia as mídias das mensagens do WhatsApp vinculadas à etapa para a subpasta dela no Drive.
// O id da cópia fica no vínculo; o 'pending' é a reserva atômica que evita copiar duas vezes.
async function copyCrmLinksToStageFolder(
  db: ReturnType<typeof createAdminClient>,
  solicitationId: string,
  stage: StageFileStage,
  folderId: string,
) {
  const { data: links } = await db
    .from('crm_solicitation_links')
    .select('id, crm_messages(id, message_type, file_name, mime_type, storage_path, drive_file_id, created_at, deleted_at)')
    .eq('solicitation_id', solicitationId)
    .eq('stage', stage)
    .is('stage_drive_file_id', null)
  const existingNames = new Map<string, string>()
  try { for (const f of await listFolderFiles(folderId)) if (!existingNames.has(f.name)) existingNames.set(f.name, f.id) } catch { /* segue sem a checagem */ }
  for (const l of (links ?? []) as any[]) {
    const m = l.crm_messages
    if (!m || m.deleted_at || !['image', 'video', 'audio', 'ptt', 'document'].includes(m.message_type)) continue
    const { data: claimed } = await db
      .from('crm_solicitation_links').update({ stage_drive_file_id: 'pending' })
      .eq('id', l.id).is('stage_drive_file_id', null).select('id')
    if (!claimed?.length) continue
    try {
      const when = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
      }).format(new Date(m.created_at)).replace(/\//g, '-').replace(', ', ' ').replace(/:/g, 'h', ).replace(/h(\d{2})$/, 'm$1')
      // inclui os primeiros 6 chars do message id para garantir unicidade mesmo com mesmo nome+segundo
      const msgSuffix = (m.id as string).slice(0, 6)
      // o código vai ANTES da extensão ("audio [a1b2c3].ogg"), para o arquivo continuar abrindo
      const original = String(m.file_name ?? m.message_type)
      const dot = original.lastIndexOf('.')
      const tagged = dot > 0 ? `${original.slice(0, dot)} [${msgSuffix}]${original.slice(dot)}` : `${original} [${msgSuffix}]`
      const name = `WhatsApp ${when} - ${tagged}`
      const oldName = `WhatsApp ${when} - ${original} [${msgSuffix}]` // formato das cópias antigas
      let copied: { id: string }
      // mesma mensagem vinculada de novo: reaproveita pelo id do link (key = message id), não pelo nome
      const alreadyByMsg = existingNames.get(m.id as string)
      const already = alreadyByMsg ?? existingNames.get(name) ?? existingNames.get(oldName)
      // mídia que ninguém baixou ainda na conversa: busca no WhatsApp primeiro
      if (!already && !m.drive_file_id && !m.storage_path) m.drive_file_id = await fetchCrmMediaToDrive(m)
      if (already) {
        copied = { id: already }
      } else if (m.drive_file_id) {
        copied = await copyFile(m.drive_file_id, { folderId, name })
      } else {
        const { data: blob, error } = await db.storage.from('crm-attachments').download(m.storage_path)
        if (error || !blob) throw error ?? new Error('arquivo não encontrado')
        copied = await uploadFile({ folderId, name, mimeType: m.mime_type ?? 'application/octet-stream', data: new Uint8Array(await blob.arrayBuffer()) })
      }
      existingNames.set(m.id as string, copied.id)
      existingNames.set(name, copied.id)
      await db.from('crm_solicitation_links').update({ stage_drive_file_id: copied.id }).eq('id', l.id)
    } catch (e) {
      console.error('[copyCrmLinksToStageFolder] falha ao copiar mídia do WhatsApp:', e)
      await db.from('crm_solicitation_links').update({ stage_drive_file_id: null }).eq('id', l.id)
    }
  }
}

// Chamado logo após vincular mensagens do CRM a uma etapa.
export async function copyCrmLinksToStageFiles(solicitationId: string, stage: string, opts: { revalidate?: boolean } = {}): Promise<void> {
  const user = await requireUser()
  if (!user || !STAGE_FILE_STAGES.includes(stage as StageFileStage)) return
  if (!(await isDriveConnected())) return
  try {
    const db = createAdminClient()
    const folderId = await resolveStageFolderId(db, solicitationId, stage as StageFileStage)
    await copyCrmLinksToStageFolder(db, solicitationId, stage as StageFileStage, folderId)
    if (opts.revalidate !== false) refresh(solicitationId)
  } catch (e) {
    console.error('[copyCrmLinksToStageFiles]', e)
  }
}

// Wrapper client-callable pra isDriveConnected (google-drive.ts é server-only
// e usa o admin client) — mesma checagem que QuoteAttachments faz pra
// esconder/trocar o botão de upload quando o Drive não está conectado.
export async function checkDriveConnected(): Promise<boolean> {
  return isDriveConnected()
}

// Origem (https://site) de quem chamou a action — usada para liberar CORS no upload direto ao Drive.
function requestOrigin(): string | null {
  try {
    const h = headers()
    const o = h.get('origin')
    if (o) return o
    const host = h.get('x-forwarded-host') ?? h.get('host')
    if (!host) return null
    const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https')
    return `${proto}://${host}`
  } catch { return null }
}

// Confere se um arquivo recém-enviado já está na pasta da etapa (o Drive pode ter
// concluído o upload mesmo que o navegador não tenha recebido a resposta final).
export async function stageFileExists(solicitationId: string, stage: StageFileStage, fileName: string): Promise<boolean> {
  const user = await requireUser()
  if (!user) return false
  try {
    const folderId = await resolveStageFolderId(createAdminClient(), solicitationId, stage)
    const files = await listFolderFiles(folderId)
    const since = Date.now() - 20 * 60_000
    return files.some(f => f.name === fileName && new Date(f.createdTime).getTime() >= since)
  } catch { return false }
}

// Nomes (com tamanho) que já estão na pasta da etapa — o navegador usa para avisar
// antes de enviar o mesmo arquivo duas vezes.
export async function findDuplicateStageFiles(solicitationId: string, stage: StageFileStage, files: { name: string; size: number }[]): Promise<string[]> {
  const user = await requireUser()
  if (!user || !files.length) return []
  try {
    const folderId = await resolveStageFolderId(createAdminClient(), solicitationId, stage)
    const existing = await listFolderFiles(folderId)
    return files
      .filter(f => existing.some(e => e.name === f.name && (e.size == null || Number(e.size) === f.size)))
      .map(f => f.name)
  } catch { return [] }
}

// Prepara sessão de upload resumable: cliente faz PUT direto na URL
// retornada, contornando o limite de 4,5 MB das Vercel Functions.
// IMPORTANTE: não loga nem revalida aqui — só prepara a sessão. O arquivo
// ainda nem começou a subir. O log/refresh acontece em
// confirmStageFileUploaded, chamado quando o PUT termina.
export async function createStageFileUploadSession(
  solicitationId: string,
  stage: StageFileStage,
  fileName: string,
  mimeType: string
): Promise<{ uploadUrl?: string; error?: string }> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  if (!(await isDriveConnected())) return { error: 'Google Drive não conectado' }
  try {
    const db = createAdminClient()
    const folderId = await resolveStageFolderId(db, solicitationId, stage)
    const session = await createResumableUploadSession({
      folderId,
      name: fileName,
      mimeType: mimeType || 'application/octet-stream',
      origin: requestOrigin(),
    })
    return { uploadUrl: session.uploadUrl }
  } catch (e: any) {
    console.error('[createStageFileUploadSession]', e)
    return { error: 'Não foi possível iniciar o upload.' }
  }
}

// Chamado pelo cliente quando o PUT direto no Drive termina com sucesso —
// registra o evento no histórico e revalida a tela para listar o arquivo.
// Exclui um arquivo do Drive da pasta de uma etapa (lixeira do Drive).
export async function deleteStageFileForSolicitation(
  solicitationId: string,
  stage: StageFileStage,
  fileId: string,
  fileName?: string
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  try {
    await trashFile(fileId)
    // se o arquivo era anexo de orçamento, tira o registro também (senão fica apontando para a lixeira)
    const adm = createAdminClient()
    await adm.from('quote_attachments').delete().eq('drive_file_id', fileId)
    await adm.from('wa_attachments').delete().eq('drive_file_id', fileId)
    await logSolicitationEvent(
      solicitationId, stage,
      `Arquivo removido${fileName ? `: ${fileName}` : ''}`,
      user.id,
    )
    refresh(solicitationId)
    return { ok: true }
  } catch (e: any) {
    console.error('[deleteStageFileForSolicitation]', e)
    return { error: 'Não foi possível remover o arquivo.' }
  }
}

export async function confirmStageFileUploaded(
  solicitationId: string,
  stage: StageFileStage,
  fileName: string
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  await logSolicitationEvent(
    solicitationId, stage,
    `Arquivo ${fileName} enviado (${STAGE_FOLDER_NAME[stage] ?? stage})`,
    user.id,
  )
  refresh(solicitationId)
  return { ok: true }
}

export async function uploadStageFileForSolicitation(
  solicitationId: string,
  stage: StageFileStage,
  formData: FormData
): Promise<R & { webViewLink?: string }> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const file = formData.get('file')
  if (!(file instanceof File)) return { error: 'Nenhum arquivo enviado' }
  if (!(await isDriveConnected())) return { error: 'Google Drive não conectado' }

  try {
    const db = createAdminClient()
    const stageFolderId = await resolveStageFolderId(db, solicitationId, stage)
    const up = await uploadFile({
      folderId: stageFolderId,
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      data: new Uint8Array(await file.arrayBuffer()),
    })
    await logSolicitationEvent(solicitationId, stage, `Arquivo ${file.name} enviado (${STAGE_FOLDER_NAME[stage] ?? stage})`, user.id)
    refresh(solicitationId)
    return { ok: true, id: up.id, webViewLink: up.webViewLink }
  } catch (e: any) {
    // Não vaza detalhe interno (nome de env var, stack, etc.) pro cliente —
    // loga o erro real no servidor e devolve uma mensagem genérica.
    console.error('[uploadStageFileForSolicitation] falha ao enviar pro Drive:', e)
    return { error: 'Não foi possível enviar o arquivo. Tente novamente ou avise o suporte.' }
  }
}

// ── Listagem de arquivos já enviados por etapa (Bug #1) ──────────────────
// Mesma resolução de pasta do upload (resolveStageFolderId, fatorada acima)
// + listFolderFiles (já usado pela aba Anexos do Orçamento) — assim cada
// card de Visita/Projeto/Separação consegue mostrar os arquivos já enviados
// sem reimplementar a chamada à API do Drive.
export async function listStageFilesForSolicitation(
  solicitationId: string,
  stage: StageFileStage
): Promise<{ files: DriveFileItem[]; error?: string }> {
  const user = await requireUser()
  if (!user) return { files: [], error: 'Não autenticado' }
  if (!(await isDriveConnected())) return { files: [] }
  try {
    const db = createAdminClient()
    const stageFolderId = await resolveStageFolderId(db, solicitationId, stage)
    // Verifica se há links pendentes; se sim, copia em background (não bloqueia a listagem)
    const { count: pending } = await db
      .from('crm_solicitation_links')
      .select('id', { count: 'exact', head: true })
      .eq('solicitation_id', solicitationId)
      .eq('stage', stage)
      .is('stage_drive_file_id', null)
    if ((pending ?? 0) > 0) {
      copyCrmLinksToStageFolder(db, solicitationId, stage, stageFolderId).catch(e =>
        console.error('[listStageFilesForSolicitation] background copy failed:', e)
      )
    }
    const files = await listFolderFiles(stageFolderId)
    return { files }
  } catch (e: any) {
    console.error('[listStageFilesForSolicitation] falha ao listar arquivos do Drive:', e)
    return { files: [], error: 'Não foi possível carregar os arquivos.' }
  }
}

// ── Excluir Visita / Projeto a partir da Solicitação ──────────────────────
// Mesmo padrão de deletePurchaseChecklistItem/deleteInstallationTracking/
// deletePostSaleFollowup acima: admin client, guard de login, revalidatePath.
// Nenhuma das duas tinha delete ainda neste arquivo (só update/create).

export async function deleteVisitForSolicitation(id: string, solicitationId: string, label?: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('visits').delete().eq('id', id)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, 'visita', 'Visita excluída' + (label ? `: ${label}` : ''), user.id)
  refresh(solicitationId)
  return { ok: true }
}

export async function deleteDesignProjectForSolicitation(id: string, solicitationId: string, label?: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const stage = await projectStageOf(id)
  const { error } = await createAdminClient().from('design_projects').delete().eq('id', id)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, stage, 'Projeto excluído' + (label ? `: ${label}` : ''), user.id)
  refresh(solicitationId)
  return { ok: true }
}

// Separa expedição da solicitação: exclui o registro de shipments vinculado.
// Atenção: o registro também some de /shipping. Confirmação obrigatória na tela.
export async function deleteShipmentForSolicitation(id: string, solicitationId: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('shipments').delete().eq('id', id)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, 'expedicao', 'Separação/entrega excluída', user.id)
  refresh(solicitationId)
  return { ok: true }
}

// ── Detalhes da Solicitação (categoria, tamanho, origem, etapa, prioridade) ──

export async function updateSolicitationDetails(
  id: string,
  data: {
    title?: string | null
    category?: string | null
    size?: string | null
    origin?: string | null
    workStage?: string | null
    priority?: string
    architectId?: string | null
    clientId?: string | null
  }
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const patch: Record<string, any> = {}
  if ('title' in data)      patch.title        = data.title?.toString().trim() || null
  if ('category' in data)   patch.category     = data.category   ?? null
  if ('size' in data)       patch.size         = data.size       ?? null
  if ('origin' in data)     patch.origin       = data.origin     ?? null
  if ('workStage' in data)  patch.work_stage   = data.workStage  ?? null
  if ('priority' in data)   patch.priority     = data.priority   ?? 'normal'
  if ('architectId' in data) patch.architect_id = data.architectId ?? null
  if ('clientId' in data && data.clientId)  patch.client_id = data.clientId
  const { error } = await createAdminClient().from('solicitations').update(patch).eq('id', id)
  if (error) return { error: error.message }
  await logSolicitationEvent(id, null, 'Detalhes da solicitação atualizados', user.id)
  refresh(id)
  return { ok: true }
}

// ── Criar orçamento dentro da Solicitação ────────────────────────────────────

export async function createQuoteForSolicitation(
  solicitationId: string,
  data: { clientId: string; priority?: string; status?: string }
): Promise<R & { quoteId?: string }> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const db = createAdminClient()
  // Número do orçamento: reutiliza a sequence existente
  let seq: any = null
  try { const r = await db.rpc('next_quote_number').maybeSingle(); seq = r?.data ?? null } catch { seq = null }
  // Herda architect_id da solicitação se existir
  const { data: solic } = await db.from('solicitations').select('architect_id').eq('id', solicitationId).maybeSingle()
  const { data: inserted, error } = await db.from('quotes').insert({
    client_id: data.clientId,
    solicitation_id: solicitationId,
    architect_id: solic?.architect_id ?? null,
    status: data.status ?? 'queue',
    priority: data.priority ?? 'normal',
  }).select('id').maybeSingle()
  if (error) return { error: error.message }

  // Popula quote_owners a partir do responsável da etapa orçamento.
  // Sem responsável definido, quem criou o orçamento vira o dono — antes o
  // orçamento ficava SEM dono e a venda não entrava no dashboard de ninguém.
  if (inserted?.id) {
    const { data: stageResps } = await db
      .from('solicitation_stage_responsibles')
      .select('user_id, stage')
      .eq('solicitation_id', solicitationId)
      .in('stage', ['orcamento', 'negociacao'])
    let owners: { quote_id: string; user_id: string; role: string }[]
    if (stageResps && stageResps.length > 0) {
      const orcamentoIds = new Set<string>(stageResps.filter((r: any) => r.stage === 'orcamento').map((r: any) => r.user_id as string))
      const allIdsList = Array.from(new Set<string>(stageResps.map((r: any) => r.user_id as string)))
      owners = allIdsList.map((uid) => ({
        quote_id: inserted.id,
        user_id: uid,
        role: orcamentoIds.has(uid) ? 'primary' : 'collaborator',
      }))
    } else {
      owners = [{ quote_id: inserted.id, user_id: user.id, role: 'primary' }]
    }
    const { error: ownErr } = await db.from('quote_owners').insert(owners)
    if (ownErr) console.error('[createQuoteForSolicitation] quote_owners:', ownErr.message)
  }

  await logSolicitationEvent(solicitationId, 'orcamento', 'Orçamento criado', user.id)
  refresh(solicitationId)
  return { ok: true, id: inserted?.id, quoteId: inserted?.id }
}

// ── Excluir orçamento da Solicitação ─────────────────────────────────────────

export async function deleteQuoteFromSolicitation(quoteId: string, solicitationId: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('quotes').delete().eq('id', quoteId)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, 'orcamento', 'Orçamento excluído', user.id)
  refresh(solicitationId)
  return { ok: true }
}

// ── Deadline + conclusão do orçamento ────────────────────────────────────────

export async function updateQuoteDeadline(
  quoteId: string,
  solicitationId: string,
  deadline: string | null
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('quotes').update({ deadline: deadline || null }).eq('id', quoteId)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, 'orcamento',
    deadline ? `Prazo do orçamento definido: ${deadline}` : 'Prazo do orçamento removido',
    user.id)
  refresh(solicitationId)
  return { ok: true }
}

// Troca o status E registra/limpa completed_at atomicamente — para o cálculo
// de "vencido" não acusar prazo passado quando o orçamento já foi concluído.
// Usa o cliente AUTENTICADO (como updateQuoteStatus): o gatilho de atividades
// do orçamento precisa de auth.uid() para registrar quem mudou o status.
export async function updateQuoteStatusWithCompletion(
  quoteId: string,
  solicitationId: string,
  status: string
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const patch: Record<string, any> = { status }
  if (status === 'done') patch.completed_at = new Date().toISOString()
  else patch.completed_at = null
  const admin = createAdminClient()
  const { error } = await createClient().from('quotes').update(patch).eq('id', quoteId)
  if (error) return { error: error.message }
  // Ao desmarcar "concluído", remove a linha de negociação auto-criada pelo trigger
  // (temperature=null) que não foi tocada pelo usuário, para que o card de negociação
  // não apareça indevidamente na barra de etapas.
  if (status !== 'done') {
    await admin.from('negotiations')
      .delete()
      .eq('quote_id', quoteId)
      .is('temperature', null)
  }
  await logSolicitationEvent(solicitationId, 'orcamento', `Orçamento → ${status}`, user.id)
  revalidatePath('/quotes')
  revalidatePath('/dashboard')
  refresh(solicitationId)
  return { ok: true }
}

// ── CRM: conversas do cliente e vínculos das etapas ──────────────────────────
// Tudo aqui lê o CRM com a sessão do usuário (createClient): as políticas
// (crm_can_see_conversation) já escondem conversas privadas e restritas.

function jidPhone(jid: string | null): string | null {
  if ((jid ?? '').endsWith('@g.us')) return null // grupo: o "número" é só um id
  const d = (jid ?? '').split('@')[0].replace(/\D/g, '')
  return d ? `+${d}` : null
}

// Categoria (cliente, arquiteto…) dos contatos, por id.
async function contactTypesById(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = Array.from(new Set(ids.filter(Boolean) as string[]))
  if (!unique.length) return new Map()
  const { data } = await createAdminClient().from('contacts').select('id, type').in('id', unique)
  return new Map((data ?? []).map((c: any) => [c.id, c.type]))
}

async function resolveConversationLabels(ids: string[]) {
  const sb = createClient()
  const { data: convs } = await sb
    .from('crm_conversations')
    .select('id, instance_id, remote_jid, contact_name_cache, contact_id')
    .in('id', ids)
  const instIds = Array.from(new Set((convs ?? []).map((c: any) => c.instance_id)))
  const { data: insts } = instIds.length
    ? await sb.from('crm_instances').select('id, label').in('id', instIds)
    : { data: [] as any[] }
  const instLabel = new Map<string, string>((insts ?? []).map((i: any) => [i.id, i.label]))
  const types = await contactTypesById((convs ?? []).map((c: any) => c.contact_id))
  const out = new Map<string, { label: string; sublabel: string | null; phone: string | null; contactType: string | null }>()
  for (const c of (convs ?? []) as any[]) {
    const phone = jidPhone(c.remote_jid)
    out.set(c.id, { label: c.contact_name_cache || phone || 'Conversa', sublabel: instLabel.get(c.instance_id) ?? null, phone, contactType: types.get(c.contact_id) ?? null })
  }
  return out
}

async function conversationOptions(convs: any[]): Promise<CrmConversationOption[]> {
  if (convs.length === 0) return []
  const sb = createClient()
  const instIds = Array.from(new Set(convs.map(c => c.instance_id)))
  const userIds = Array.from(new Set(convs.map(c => c.assigned_user_id).filter(Boolean)))
  const [{ data: insts }, { data: users }, last] = await Promise.all([
    sb.from('crm_instances').select('id, label').in('id', instIds),
    userIds.length ? createAdminClient().from('users').select('id, name').in('id', userIds) : Promise.resolve({ data: [] as any[] }),
    Promise.all(convs.map(c =>
      sb.from('crm_messages')
        .select('body, direction, message_type, created_at')
        .eq('conversation_id', c.id)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
        .then(r => r.data as any),
    )),
  ])
  const instLabel = new Map<string, string>((insts ?? []).map((i: any) => [i.id, i.label]))
  const userName = new Map<string, string>((users ?? []).map((u: any) => [u.id, u.name]))
  const types = await contactTypesById(convs.map(c => c.contact_id))
  return convs.map((c, i) => {
    const m = last[i]
    return {
      id: c.id,
      instanceId: c.instance_id,
      isGroup: String(c.remote_jid ?? '').endsWith('@g.us'),
      instanceLabel: instLabel.get(c.instance_id) ?? 'WhatsApp',
      phone: jidPhone(c.remote_jid),
      contactName: c.contact_name_cache ?? null,
      contactType: types.get(c.contact_id) ?? null,
      assignedName: c.assigned_user_id ? (userName.get(c.assigned_user_id) ?? null) : null,
      lastAt: m?.created_at ?? c.last_message_at ?? null,
      lastBody: m?.body ?? null,
      lastDirection: m?.direction === 'outbound' ? 'outbound' : m?.direction === 'inbound' ? 'inbound' : null,
      lastType: m?.message_type ?? null,
    } satisfies CrmConversationOption
  }).sort((a, b) => String(b.lastAt ?? '').localeCompare(String(a.lastAt ?? '')))
}

// Conversas do cliente em todos os WhatsApps da empresa que o usuário enxerga.
// Casa pelo contato vinculado e, quando não há vínculo, pelo final do telefone.
export async function getCrmConversationsForClient(clientId: string, extraConversationIds: string[] = []): Promise<CrmConversationOption[]> {
  const user = await requireUser()
  if (!user) return []
  try {
    // Conversas de origem (inclui grupos, que não têm contato vinculado).
    // Vão pelo client do usuário, então só aparecem as que ele pode ver.
    const extraIds = extraConversationIds.filter(Boolean).slice(0, 10)
    const extra = extraIds.length
      ? ((await createClient().from('crm_conversations')
          .select('id, instance_id, remote_jid, contact_name_cache, contact_id, assigned_user_id, last_message_at')
          .in('id', extraIds)).data ?? []) as any[]
      : []
    const { data: client } = await createAdminClient().from('contacts').select('phone').eq('id', clientId).maybeSingle()
    const digits = String(client?.phone ?? '').replace(/\D/g, '')
    const tail = digits.length >= 8 ? digits.slice(-8) : null
    let q = createClient()
      .from('crm_conversations')
      .select('id, instance_id, remote_jid, contact_name_cache, contact_id, assigned_user_id, last_message_at')
    q = tail ? q.or(`contact_id.eq.${clientId},remote_jid.ilike.%${tail}@%`) : q.eq('contact_id', clientId)
    const { data } = await q.order('last_message_at', { ascending: false }).limit(10)
    const merged = [...extra, ...((data ?? []) as any[]).filter((r) => !extra.some((x) => x.id === r.id))]
    return await conversationOptions(merged)
  } catch (e) {
    console.error('[getCrmConversationsForClient]', e)
    return []
  }
}

// Busca para o seletor de vínculos: contatos (cadastro) e conversas do CRM.
export async function searchStageLinkTargets(query: string): Promise<{
  contacts: { id: string; name: string; phone: string | null; contactType: string | null }[]
  conversations: { id: string; label: string; sublabel: string | null; phone: string | null; contactType: string | null }[]
}> {
  const user = await requireUser()
  const q = query.trim()
  if (!user || q.length < 2) return { contacts: [], conversations: [] }
  const safe = q.replace(/[%,()]/g, ' ')
  const digits = q.replace(/\D/g, '')
  const [{ data: contacts }, { data: convs }] = await Promise.all([
    createAdminClient().from('contacts').select('id, name, phone, type').ilike('name', `%${safe}%`).order('name').limit(6),
    createClient()
      .from('crm_conversations')
      .select('id')
      .or(digits.length >= 4 ? `contact_name_cache.ilike.%${safe}%,remote_jid.ilike.%${digits}%` : `contact_name_cache.ilike.%${safe}%`)
      .order('last_message_at', { ascending: false })
      .limit(6),
  ])
  const labels = await resolveConversationLabels((convs ?? []).map((c: any) => c.id))
  return {
    contacts: (contacts ?? []).map((c: any) => ({ id: c.id, name: c.name, phone: c.phone ?? null, contactType: c.type ?? null })),
    conversations: Array.from(labels.entries()).map(([id, v]) => ({ id, ...v })),
  }
}

export async function addStageLink(solicitationId: string, stage: string, kind: 'contact' | 'conversation', refId: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  if (!PREF_SCOPES.includes(stage) || stage === 'all') return { error: 'Etapa inválida' }
  const { error } = await createAdminClient().from('solicitation_stage_links').upsert(
    { solicitation_id: solicitationId, stage, kind, ref_id: refId, created_by: user.id },
    { onConflict: 'solicitation_id,stage,kind,ref_id', ignoreDuplicates: true },
  )
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, stage, kind === 'contact' ? 'Contato vinculado à etapa' : 'Conversa do CRM vinculada à etapa', user.id)
  refresh(solicitationId)
  return { ok: true }
}

export async function removeStageLink(linkId: string, solicitationId: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('solicitation_stage_links').delete().eq('id', linkId)
  if (error) return { error: error.message }
  refresh(solicitationId)
  return { ok: true }
}

// ── Excluir a Solicitação ─────────────────────────────────────────────────────
// O banco bloqueia (NO ACTION) excluir solicitação que ainda tem registros, e
// excluir um orçamento cascateia para comissões e lançamentos financeiros. Por
// isso a exclusão é feita aqui, em ordem, e RECUSADA quando há venda fechada,
// comissão, lançamento financeiro, nota fiscal ou lançamento do Metropolitano.

export type SolicitationDeleteImpact = {
  canDelete: boolean
  // por que não pode (venda fechada, financeiro...) ou por que a pessoa não tem permissão
  blockers: string[]
  counts: { orcamentos: number; negociacoes: number; visitas: number; projetos: number; compras: number; expedicoes: number; instalacoes: number; posVenda: number }
}

async function computeDeleteImpact(solicitationId: string, userId: string): Promise<SolicitationDeleteImpact & { number?: number }> {
  const db = createAdminClient()
  const [sol, quotes, negs, visits, projects, purchases, ships, installs, posts] = await Promise.all([
    db.from('solicitations').select('id, number').eq('id', solicitationId).maybeSingle(),
    db.from('quotes').select('id').eq('solicitation_id', solicitationId),
    db.from('negotiations').select('quote_id, temperature').eq('solicitation_id', solicitationId),
    db.from('visits').select('id').eq('solicitation_id', solicitationId),
    db.from('design_projects').select('id').eq('solicitation_id', solicitationId),
    db.from('purchase_checklist_items').select('id').eq('solicitation_id', solicitationId),
    db.from('shipments').select('id').eq('solicitation_id', solicitationId),
    db.from('installation_trackings').select('id').eq('solicitation_id', solicitationId),
    db.from('post_sale_followups').select('id').eq('solicitation_id', solicitationId),
  ])
  const counts = {
    orcamentos: (quotes.data ?? []).length,
    negociacoes: (negs.data ?? []).length,
    visitas: (visits.data ?? []).length,
    projetos: (projects.data ?? []).length,
    compras: (purchases.data ?? []).length,
    expedicoes: (ships.data ?? []).length,
    instalacoes: (installs.data ?? []).length,
    posVenda: (posts.data ?? []).length,
  }
  const blockers: string[] = []
  if (!sol.data) return { canDelete: false, blockers: ['Solicitação não encontrada.'], counts }

  if ((negs.data ?? []).some((n: any) => n.temperature === 'closed')) {
    blockers.push('Há uma venda fechada. Cancele a venda na aba Negociação antes de excluir.')
  }
  const quoteIds = (quotes.data ?? []).map((q: any) => q.id)
  if (quoteIds.length) {
    const head = (table: string) => db.from(table).select('id', { count: 'exact', head: true }).in('quote_id', quoteIds)
    const [fin, com, fis, met] = await Promise.all([head('finance_entries'), head('commissions'), head('fiscal_documents'), head('metropolitano_launches')])
    if ((fin.count ?? 0) > 0) blockers.push('Há lançamentos financeiros ligados ao orçamento.')
    if ((com.count ?? 0) > 0) blockers.push('Há comissões geradas para o orçamento.')
    if ((fis.count ?? 0) > 0) blockers.push('Há nota fiscal emitida para o orçamento.')
    if ((met.count ?? 0) > 0) blockers.push('Há lançamento do Metropolitano ligado ao orçamento.')
  }
  return { canDelete: blockers.length === 0, blockers, counts, number: sol.data.number }
}

export async function getSolicitationDeleteImpact(solicitationId: string): Promise<SolicitationDeleteImpact> {
  const user = await requireUser()
  if (!user) return { canDelete: false, blockers: ['Não autenticado'], counts: { orcamentos: 0, negociacoes: 0, visitas: 0, projetos: 0, compras: 0, expedicoes: 0, instalacoes: 0, posVenda: 0 } }
  const { number: _n, ...impact } = await computeDeleteImpact(solicitationId, user.id)
  return impact
}

export async function deleteSolicitation(solicitationId: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const impact = await computeDeleteImpact(solicitationId, user.id)
  if (!impact.canDelete) return { error: impact.blockers[0] ?? 'Não é possível excluir esta solicitação.' }

  const db = createAdminClient()
  const { error } = await db.from('solicitations').update({ deleted_at: new Date().toISOString() }).eq('id', solicitationId)
  if (error) return { error: error.message }

  revalidatePath('/solicitacoes')
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function recoverSolicitation(solicitationId: string): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }

  const db = createAdminClient()
  const { error } = await db.from('solicitations').update({ deleted_at: null }).eq('id', solicitationId)
  if (error) return { error: error.message }

  revalidatePath('/solicitacoes')
  return { ok: true }
}

export async function getDeletedSolicitations(): Promise<{ id: string; number: number; title: string | null; clientName: string | null; deleted_at: string }[]> {
  const user = await requireUser()
  if (!user) return []

  const db = createAdminClient()
  const cutoff = new Date(Date.now() - 2 * 86_400_000).toISOString()
  const { data } = await db.from('solicitations')
    .select('id, number, title, deleted_at, client:client_id(name)')
    .not('deleted_at', 'is', null)
    .gte('deleted_at', cutoff)
    .order('deleted_at', { ascending: false })
  return (data ?? []).map((r: any) => ({
    id: r.id,
    number: r.number,
    title: r.title ?? null,
    clientName: r.client?.name ?? null,
    deleted_at: r.deleted_at,
  }))
}

// ── Preferências de propriedades do quadro (por usuário e escopo) ───────────

const PREF_SCOPES = ['all', 'visita', 'projeto', 'alocacao', 'orcamento', 'negociacao', 'compra', 'expedicao', 'instalacao', 'posVenda']

export async function saveCardProps(scope: string, config: { order: string[]; hidden: string[] }): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  if (!PREF_SCOPES.includes(scope)) return { error: 'Escopo inválido' }
  const clean = (a: unknown) =>
    Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string').slice(0, 20) : []
  const { error } = await createAdminClient().from('solicitation_view_prefs').upsert(
    { user_id: user.id, scope, config: { order: clean(config.order), hidden: clean(config.hidden) }, updated_at: new Date().toISOString() },
    { onConflict: 'user_id,scope' },
  )
  if (error) return { error: error.message }
  return { ok: true }
}

// ── Mover o cartão de uma etapa para outro status (arrastar no kanban) ───────
// Despacha para a mesma ação que a tela de cada etapa já usa, para manter
// os efeitos colaterais (atividades, datas, histórico) idênticos.
export async function moveStageCardStatus(input: {
  solicitationId: string
  stage: string
  recordId: string
  status: string
}): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { solicitationId: sid, stage, recordId: id, status } = input
  switch (stage) {
    case 'visita':
      return updateVisitForSolicitation(id, sid, { status: status as any })
    case 'projeto':
    case 'alocacao':
      return updateDesignProjectStatusForSolicitation(id, sid, status as any)
    case 'orcamento':
      return updateQuoteStatusWithCompletion(id, sid, status)
    case 'negociacao': {
      // id = quote_id da negociação (mesma regra do quadro de Negociações)
      const res: any = await updateTemperature(id, status as any)
      if (res?.error) return { error: res.error }
      await logSolicitationEvent(sid, 'negociacao', `Negociação → ${status}`, user.id)
      refresh(sid)
      return { ok: true }
    }
    case 'compra':
      return updatePurchaseChecklistItemStatus(id, sid, status as any)
    case 'expedicao':
      return updateShipmentForSolicitation(id, sid, { separation_status: status as any })
    case 'instalacao': {
      const { error } = await createAdminClient().from('installation_trackings').update({ status }).eq('id', id)
      if (error) return { error: error.message }
      await logSolicitationEvent(sid, 'instalacao', `Instalação → ${INSTALLATION_LOG_LABEL[status] ?? status}`, user.id)
      refresh(sid)
      return { ok: true }
    }
    default:
      return { error: 'Esta etapa não muda de status pelo quadro.' }
  }
}

// ── Criar Separação e entrega a partir da Solicitação ────────────────────────

export async function createShipmentForSolicitation(input: {
  solicitationId: string
  deliveryType: 'delivery' | 'pickup'
  deliveryDate?: string | null
  address?: string | null
  priority?: 'low' | 'mid' | 'high'
  status?: 'queued' | 'in_progress' | 'completed' | 'awaiting_material' | 'delivered'
}): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const db = createAdminClient()
  // Shipment hoje exige quote_id — pega o orçamento mais recente da solicitação.
  const { data: quote } = await db.from('quotes')
    .select('id').eq('solicitation_id', input.solicitationId)
    .order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (!quote?.id) return { error: 'Crie um orçamento antes de abrir a separação.' }
  const { error } = await db.from('shipments').insert({
    solicitation_id: input.solicitationId,
    quote_id: quote.id,
    delivery_type: input.deliveryType,
    delivery_date: input.deliveryDate || null,
    address: input.address || null,
    priority: input.priority ?? 'mid',
    separation_status: input.status ?? 'queued',
  })
  if (error) return { error: error.message }
  await logSolicitationEvent(input.solicitationId, 'expedicao', 'Separação/entrega criada', user.id)
  refresh(input.solicitationId)
  return { ok: true }
}

// ── Endereço + delivery_date em shipments existentes ─────────────────────────

export async function updateShipmentAddressDate(
  id: string,
  solicitationId: string,
  patch: { address?: string | null; deliveryDate?: string | null }
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const upd: Record<string, any> = {}
  if ('address' in patch) upd.address = patch.address || null
  if ('deliveryDate' in patch) upd.delivery_date = patch.deliveryDate || null
  const { error } = await createAdminClient().from('shipments').update(upd).eq('id', id)
  if (error) return { error: error.message }
  await logSolicitationEvent(solicitationId, 'expedicao', 'Entrega atualizada', user.id)
  refresh(solicitationId)
  return { ok: true }
}

// ── Link para a conversa do CRM (via contact_id do cliente da solicitação) ───

export async function getCrmConversationIdForClient(clientId: string): Promise<{ conversationId: string | null }> {
  const user = await requireUser()
  if (!user) return { conversationId: null }
  try {
    const { data } = await createAdminClient()
      .from('crm_conversations')
      .select('id, last_message_at')
      .eq('contact_id', clientId)
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle()
    return { conversationId: data?.id ?? null }
  } catch {
    return { conversationId: null }
  }
}

// ── Pasta da Solicitação no Drive ────────────────────────────────────────────

export async function getSolicitationDriveFolderUrl(solicitationId: string): Promise<{ url: string | null; error?: string }> {
  const user = await requireUser()
  if (!user) return { url: null, error: 'Não autenticado' }
  if (!(await isDriveConnected())) return { url: null, error: 'Google Drive não conectado' }
  try {
    const folderId = await resolveSolicitationDriveFolderId(createAdminClient(), solicitationId)
    return { url: `https://drive.google.com/drive/folders/${folderId}` }
  } catch (e: any) {
    console.error('[getSolicitationDriveFolderUrl]', e)
    return { url: null, error: 'Não foi possível abrir a pasta.' }
  }
}

// ── Responsáveis por etapa ───────────────────────────────────────────────────

export type StageResponsible = {
  stage: string
  userId: string
  name: string
  avatarUrl: string | null
  avatarColor: string | null
}

export async function setStageResponsibles(
  solicitationId: string,
  stage: string,
  userIds: string[]
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const db = createAdminClient()
  // Troca atômica: apaga os atuais da etapa e insere os novos.
  const { error: delErr } = await db.from('solicitation_stage_responsibles')
    .delete()
    .eq('solicitation_id', solicitationId)
    .eq('stage', stage)
  if (delErr) return { error: delErr.message }
  if (userIds.length) {
    const rows = userIds.map(uid => ({
      solicitation_id: solicitationId,
      stage,
      user_id: uid,
      created_by: user.id,
    }))
    const { error: insErr } = await db.from('solicitation_stage_responsibles').insert(rows)
    if (insErr) return { error: insErr.message }

    // Sincroniza quote_owners quando o responsável de orçamento/negociação muda.
    // Para orçamentos FECHADOS (closed_at preenchido): substitui sempre — o dono
    // deve refletir quem era responsável no momento do fechamento.
    // Para orçamentos abertos sem dono: apenas adiciona.
    if (stage === 'orcamento' || stage === 'negociacao') {
      const { data: sq } = await db.from('quotes').select('id, closed_at').eq('solicitation_id', solicitationId)
      const allQuotes = (sq ?? []) as { id: string; closed_at: string | null }[]
      const closedIds = allQuotes.filter(q => q.closed_at).map(q => q.id)
      const openIds   = allQuotes.filter(q => !q.closed_at).map(q => q.id)

      // Orçamentos fechados: reconstrói quote_owners a partir dos responsáveis atuais de AMBAS as etapas
      if (closedIds.length) {
        const { data: allStageResps } = await db
          .from('solicitation_stage_responsibles')
          .select('user_id, stage')
          .eq('solicitation_id', solicitationId)
          .in('stage', ['orcamento', 'negociacao'])
        const orcIds = new Set((allStageResps ?? []).filter((r: any) => r.stage === 'orcamento').map((r: any) => r.user_id as string))
        const allIds = Array.from(new Set((allStageResps ?? []).map((r: any) => r.user_id as string)))
        if (allIds.length) {
          await db.from('quote_owners').delete().in('quote_id', closedIds)
          const closedOwnerRows = closedIds.flatMap(qid =>
            allIds.map(uid => ({ quote_id: qid, user_id: uid, role: orcIds.has(uid) ? 'primary' : 'collaborator' }))
          )
          const { error: ownErr } = await db.from('quote_owners').insert(closedOwnerRows)
          if (ownErr) console.error('[setStageResponsibles] quote_owners closed:', ownErr.message)
        }
      }

      // Orçamentos abertos sem dono: apenas preenche
      if (openIds.length) {
        const { data: existing } = await db.from('quote_owners').select('quote_id').in('quote_id', openIds)
        const owned = new Set((existing ?? []).map((o: any) => o.quote_id as string))
        const openOwnerRows = openIds.filter(id => !owned.has(id)).flatMap(qid =>
          userIds.map((uid, i) => ({ quote_id: qid, user_id: uid, role: i === 0 && stage === 'orcamento' ? 'primary' : 'collaborator' }))
        )
        if (openOwnerRows.length) {
          const { error: ownErr } = await db.from('quote_owners').insert(openOwnerRows)
          if (ownErr) console.error('[setStageResponsibles] quote_owners open:', ownErr.message)
        }
      }
    }
  }
  await logSolicitationEvent(solicitationId, stage, `Responsáveis da etapa atualizados`, user.id)
  refresh(solicitationId)
  return { ok: true }
}

export async function listActiveUsers(): Promise<{ id: string; name: string; avatar_url: string | null; avatar_color: string | null }[]> {
  const user = await requireUser()
  if (!user) return []
  const { data } = await createAdminClient()
    .from('users')
    .select('id, name, avatar_url, avatar_color')
    .order('name')
  return data ?? []
}

// ── Criar nova solicitação ───────────────────────────────────────────────────

export async function createSolicitation(data: {
  clientId: string
  architectId?: string | null
  title?: string | null
  // Obrigatória: não existe solicitação sem etapa.
  initialStage: Omit<Parameters<typeof createStageRecordForSolicitation>[0], 'solicitationId' | 'clientId'>
}): Promise<R & { solicitationId?: string }> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  if (!data.clientId) return { error: 'Selecione um cliente' }
  if (!data.initialStage?.stage) return { error: 'Escolha a etapa da solicitação' }
  const db = createAdminClient()
  const { data: inserted, error } = await db.from('solicitations').insert({
    client_id: data.clientId,
    architect_id: data.architectId || null,
    title: data.title?.trim() || null,
    created_by: user.id,
  }).select('id').maybeSingle()
  if (error) return { error: error.message }
  if (!inserted?.id) return { error: 'Erro ao criar solicitação' }
  await logSolicitationEvent(inserted.id, null, 'Solicitação criada', user.id)
  const stageRes = await createStageRecordForSolicitation({
    ...data.initialStage, solicitationId: inserted.id, clientId: data.clientId,
  })
  if (stageRes.error) {
    await discardNewSolicitation(inserted.id)
    return { error: stageRes.error }
  }
  revalidatePath('/solicitacoes')
  return { ok: true, solicitationId: inserted.id, id: inserted.id }
}

// ── Busca rápida de solicitações (modal de criação por etapa) ────────────────

export async function searchSolicitationsForStage(query: string): Promise<{ id: string; label: string; clientName: string | null; clientId: string | null }[]> {
  const user = await requireUser()
  if (!user) return []
  const db = createAdminClient()
  const q = db.from('solicitations')
    .select('id, number, title, client_id, client:client_id(name)')
    .order('created_at', { ascending: false })
    .limit(20)
  const num = query ? Number(query.replace(/^#/, '')) : NaN
  const filter = query
    ? `title.ilike.%${query}%${!Number.isNaN(num) ? `,number.eq.${num}` : ''}`
    : ''
  const { data } = filter ? await (q.or(filter) as any) : await q
  return ((data ?? []) as any[]).map((s: any) => ({
    id: s.id,
    label: s.title ? `#${s.number} — ${s.title}` : `#${s.number}`,
    clientName: s.client?.name ?? null,
    clientId: s.client_id ?? null,
  }))
}

// ── Criar registro de etapa direto (modal rápido do kanban) ──────────────────

export async function createStageRecordForSolicitation(input: {
  solicitationId: string
  clientId: string
  stage: string
  title?: string | null
  scheduledAt?: string | null
  deliveryType?: 'delivery' | 'pickup' | null
  deliveryDate?: string | null
  projectStatus?: 'fila' | 'em_andamento' | 'concluido' | null
  finalValue?: number | null
  // Negociação em aberto, sem registrar venda fechada.
  openNegotiation?: boolean
}): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { solicitationId, clientId, stage } = input
  switch (stage) {
    case 'visita':
      return createVisitForSolicitation({
        solicitationId, clientId,
        title: input.title?.trim() || 'Visita',
        scheduledAt: input.scheduledAt || null,
      })
    case 'projeto':
    case 'alocacao':
      return createDesignProjectForSolicitation({
        solicitationId, clientId,
        kind: kindOfStage(stage),
        deliveryDate: input.deliveryDate || null,
        status: input.projectStatus ?? 'fila',
      })
    case 'orcamento':
      return createQuoteForSolicitation(solicitationId, { clientId })
    case 'negociacao': {
      const db = createAdminClient()
      // Garante que existe um orçamento; cria um se ainda não houver.
      let { data: existingQuote } = await db
        .from('quotes')
        .select('id')
        .eq('solicitation_id', solicitationId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (!existingQuote) {
        const res = await createQuoteForSolicitation(solicitationId, { clientId, status: 'done' })
        if (res.error) return { error: res.error }
        existingQuote = { id: res.quoteId! }
      }
      if (input.openNegotiation) {
        const { error: openErr } = await db.from('negotiations').upsert(
          { quote_id: existingQuote.id, solicitation_id: solicitationId },
          { onConflict: 'quote_id', ignoreDuplicates: true },
        )
        if (openErr) return { error: openErr.message }
        await logSolicitationEvent(solicitationId, 'negociacao', 'Negociação iniciada', user.id)
        refresh(solicitationId)
        return { ok: true }
      }
      const finalValue = input.finalValue != null && input.finalValue > 0 ? input.finalValue : null
      const { error } = await db.from('negotiations').upsert({
        quote_id: existingQuote.id,
        solicitation_id: solicitationId,
        temperature: 'closed',
        ...(finalValue != null ? { final_value: finalValue } : {}),
        closed_at: new Date().toISOString(),
      }, { onConflict: 'quote_id' })
      if (error) return { error: error.message }
      if (finalValue != null) {
        await db.from('quotes').update({ status: 'done', final_value: finalValue }).eq('id', existingQuote.id)
      }
      await logSolicitationEvent(solicitationId, 'negociacao', 'Venda fechada' + (finalValue != null ? ` — R$ ${finalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : ''), user.id)
      refresh(solicitationId)
      return { ok: true }
    }
    case 'compra': {
      // checklist item placeholder — o usuário adiciona itens depois
      const db = createAdminClient()
      const { error } = await db.from('purchase_checklist_items').insert({
        solicitation_id: solicitationId,
        description: input.title?.trim() || 'Item a pedir',
        status: 'a_pedir',
        created_by: user.id,
      })
      if (error) return { error: error.message }
      await logSolicitationEvent(solicitationId, 'compra', 'Etapa de Compra iniciada', user.id)
      refresh(solicitationId)
      return { ok: true }
    }
    case 'expedicao':
      return createShipmentForSolicitation({
        solicitationId,
        deliveryType: input.deliveryType ?? 'delivery',
        deliveryDate: input.deliveryDate || null,
      })
    case 'instalacao':
      return saveInstallationTracking({
        solicitationId,
        scheduledDate: input.scheduledAt || null,
        team: null, status: 'agendada', notes: null,
      })
    case 'posVenda': {
      const db = createAdminClient()
      const { error } = await db.from('post_sale_followups').insert({
        solicitation_id: solicitationId,
        contacted_at: new Date().toISOString(),
        created_by: user.id,
      })
      if (error) return { error: error.message }
      await logSolicitationEvent(solicitationId, 'posVenda', 'Pós-venda iniciado', user.id)
      refresh(solicitationId)
      return { ok: true }
    }
    default:
      return { error: `Etapa '${stage}' não suportada` }
  }
}

// ── Atualizar visita com responsável ─────────────────────────────────────────

export async function updateVisitResponsible(
  visitId: string,
  solicitationId: string,
  responsibleId: string | null
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('visits').update({ responsible_id: responsibleId }).eq('id', visitId)
  if (error) return { error: error.message }
  refresh(solicitationId)
  return { ok: true }
}

// ── Atualizar projeto com responsável ────────────────────────────────────────

export async function updateProjectResponsible(
  projectId: string,
  solicitationId: string,
  responsibleId: string | null
): Promise<R> {
  const user = await requireUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await createAdminClient().from('design_projects').update({ responsible_id: responsibleId }).eq('id', projectId)
  if (error) return { error: error.message }
  refresh(solicitationId)
  return { ok: true }
}
