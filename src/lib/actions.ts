'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { QuoteStatus, NegTemperature } from '@/types'
import { DEFAULT_PAYMENT_RATES, round2 } from '@/lib/payment-rates'
import { PAGE_CATALOG } from '@/lib/pages-catalog'
import { findExistingContact } from '@/lib/contact-dedup-server'
import { trashFile, listFolderFiles, folderIdFromLink, syncQuoteFilesToDrive, isDriveConnected } from '@/lib/google-drive'

// Injeta avatar_url nos owners e payment_splits (a view quotes_full não traz esses campos)
async function enrichOwnersAvatars(quotes: any[]) {
  if (!quotes.length) return quotes
  const admin = createAdminClient()
  const ids = Array.from(new Set(
    quotes.flatMap(q => (q.owners ?? []).map((o: any) => o.user_id)).filter(Boolean)
  ))
  const quoteIds = quotes.map(q => q.id).filter(Boolean)

  const architectIds = Array.from(new Set(quotes.map(q => q.architect_id).filter(Boolean)))

  const [usersRes, negRes, proposalsRes, architectsRes] = await Promise.all([
    ids.length ? admin.from('users').select('id, avatar_url').in('id', ids) : Promise.resolve({ data: [] }),
    quoteIds.length ? admin.from('negotiations').select('quote_id, payment_splits, temperature_updated_at, last_auto_demoted_at, last_promoted_at, is_flagged_alert, flagged_alert_at').in('quote_id', quoteIds) : Promise.resolve({ data: [] }),
    quoteIds.length ? admin.from('quote_proposals').select('quote_id').in('quote_id', quoteIds) : Promise.resolve({ data: [] }),
    architectIds.length ? admin.from('contacts').select('id, type, commission_rate').in('id', architectIds) : Promise.resolve({ data: [] }),
  ])
  const avatarMap = new Map((usersRes.data ?? []).map((u: any) => [u.id, u.avatar_url]))
  const splitsMap = new Map((negRes.data ?? []).map((n: any) => [n.quote_id, n.payment_splits ?? []]))
  const tempUpdatedMap = new Map((negRes.data ?? []).map((n: any) => [n.quote_id, n.temperature_updated_at]))
  const lastAutoDemotedMap = new Map((negRes.data ?? []).map((n: any) => [n.quote_id, n.last_auto_demoted_at]))
  const lastPromotedMap = new Map((negRes.data ?? []).map((n: any) => [n.quote_id, n.last_promoted_at]))
  const isFlaggedAlertMap = new Map((negRes.data ?? []).map((n: any) => [n.quote_id, n.is_flagged_alert ?? false]))
  const flaggedAlertAtMap = new Map((negRes.data ?? []).map((n: any) => [n.quote_id, n.flagged_alert_at]))
  const proposalCountMap = new Map<string, number>()
  for (const p of (proposalsRes.data ?? [])) {
    proposalCountMap.set(p.quote_id, (proposalCountMap.get(p.quote_id) ?? 0) + 1)
  }
  const architectTypeMap = new Map((architectsRes.data ?? []).map((a: any) => [a.id, a.type]))
  const architectRateMap = new Map((architectsRes.data ?? []).map((a: any) => [a.id, a.commission_rate]))

  return quotes.map(q => ({
    ...q,
    owners: (q.owners ?? []).map((o: any) => ({ ...o, avatar_url: avatarMap.get(o.user_id) ?? null })),
    payment_splits: splitsMap.get(q.id) ?? [],
    proposal_count: proposalCountMap.get(q.id) ?? 0,
    temperature_updated_at: tempUpdatedMap.get(q.id) ?? null,
    last_auto_demoted_at: lastAutoDemotedMap.get(q.id) ?? null,
    last_promoted_at: lastPromotedMap.get(q.id) ?? null,
    is_flagged_alert: isFlaggedAlertMap.get(q.id) ?? false,
    flagged_alert_at: flaggedAlertAtMap.get(q.id) ?? null,
    architect_type: architectTypeMap.get(q.architect_id) ?? null,
    architect_commission_rate: architectRateMap.get(q.architect_id) ?? 0,
  }))
}

export async function getMyQuotes() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const { data } = await supabase
    .from('quotes_full')
    .select('*')
    .filter('owners', 'cs', JSON.stringify([{ user_id: user.id }]))
    .order('created_at', { ascending: false })
  return enrichOwnersAvatars(data ?? [])
}

// Mesma query de getMyQuotes, mas pra um usuário arbitrário — usado só pelo
// admin no modo "visualizar como colaborador" em /dashboard (nunca chamado
// diretamente pelo usuário-alvo). Usa admin client pra não depender da
// sessão de quem está sendo visualizado.
export async function getQuotesForUser(userId: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('quotes_full')
    .select('*')
    .filter('owners', 'cs', JSON.stringify([{ user_id: userId }]))
    .order('created_at', { ascending: false })
  return enrichOwnersAvatars(data ?? [])
}

// Total vendido por um usuário num intervalo de datas (closed_at), dividindo
// o valor entre os donos do orçamento — mesma regra usada no mês inteiro em
// getDashboardStats. Usado pras metas de dia/semana no dashboard do vendedor.
export async function getSalesForUserInRange(userId: string, startDate: string, endDate: string): Promise<number> {
  const admin = createAdminClient()
  const { data: closedQuotes } = await admin
    .from('quotes_full')
    .select('id, quoted_value, final_value')
    .eq('temperature', 'closed')
    .gte('closed_at', startDate)
    .lte('closed_at', endDate)
  if (!closedQuotes || closedQuotes.length === 0) return 0

  const ids = closedQuotes.map((q: any) => q.id)
  const [{ data: ownerRows }, { data: negs }] = await Promise.all([
    admin.from('quote_owners').select('quote_id, user_id').in('quote_id', ids),
    admin.from('negotiations').select('quote_id, payment_splits').in('quote_id', ids),
  ])

  const ownersByQuote = new Map<string, string[]>()
  for (const o of ownerRows ?? []) {
    const arr = ownersByQuote.get(o.quote_id) ?? []
    arr.push(o.user_id)
    ownersByQuote.set(o.quote_id, arr)
  }
  const splitsByQuote = new Map((negs ?? []).map((n: any) => [n.quote_id, n.payment_splits ?? []]))
  const valueOf = (q: any) => {
    const splits = splitsByQuote.get(q.id) ?? []
    return splits.length === 0
      ? Number(q.final_value ?? q.quoted_value ?? 0)
      : splits.filter((s: any) => s.status !== 'open').reduce((a: number, s: any) => a + Number(s.amount ?? 0), 0)
  }

  let total = 0
  for (const q of closedQuotes) {
    const owners = ownersByQuote.get(q.id) ?? []
    if (!owners.includes(userId)) continue
    total += valueOf(q) / owners.length
  }
  return total
}

// Dias úteis (seg-sáb) de um mês — usado no cálculo de ritmo da meta.
function businessDaysInMonth(year: number, month: number) {
  const lastDay = new Date(year, month, 0).getDate()
  let count = 0
  for (let d = 1; d <= lastDay; d++) {
    if (new Date(year, month - 1, d).getDay() !== 0) count++
  }
  return count
}

// Dados agregados pra tela de teste "meta-preview" — status da meta com ritmo
// necessário/projeção, meta de hoje e pipeline em jogo (quente/morna/fria).
export async function getGoalPreviewData(userId: string, year: number, month: number) {
  const admin = createAdminClient()
  const now = new Date()
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() + 1 === month

  // Meta do mês (com fallback pro mês mais recente cadastrado, igual ao dashboard)
  const { data: exactGoal } = await admin.from('monthly_goals').select('target').eq('user_id', userId).eq('year', year).eq('month', month).maybeSingle()
  let myGoal = Number(exactGoal?.target ?? 0)
  if (!myGoal) {
    const { data: recent } = await admin.from('monthly_goals').select('target, year, month').eq('user_id', userId).order('year', { ascending: false }).order('month', { ascending: false }).limit(1)
    myGoal = Number(recent?.[0]?.target ?? 0)
  }

  const monthStart = `${year}-${String(month).padStart(2, '0')}-01`
  const monthEndDate = new Date(year, month, 0)
  const monthEnd = `${year}-${String(month).padStart(2, '0')}-${String(monthEndDate.getDate()).padStart(2, '0')}`

  // Vendido no mês (mesma regra de owner-splitting usada no dashboard)
  const { data: closedQuotes } = await admin
    .from('quotes_full')
    .select('id, quoted_value, final_value, closed_at')
    .eq('temperature', 'closed')
    .gte('closed_at', monthStart)
    .lte('closed_at', monthEnd)
  const closedIds = (closedQuotes ?? []).map((q: any) => q.id)
  const [{ data: ownerRows }, { data: negs }] = await Promise.all([
    closedIds.length ? admin.from('quote_owners').select('quote_id, user_id').in('quote_id', closedIds) : Promise.resolve({ data: [] as any[] }),
    closedIds.length ? admin.from('negotiations').select('quote_id, payment_splits').in('quote_id', closedIds) : Promise.resolve({ data: [] as any[] }),
  ])
  const ownersByQuote = new Map<string, string[]>()
  for (const o of ownerRows ?? []) {
    const arr = ownersByQuote.get(o.quote_id) ?? []
    arr.push(o.user_id)
    ownersByQuote.set(o.quote_id, arr)
  }
  const splitsByQuote = new Map((negs ?? []).map((n: any) => [n.quote_id, n.payment_splits ?? []]))
  const valueOf = (q: any) => {
    const splits = splitsByQuote.get(q.id) ?? []
    return splits.length === 0
      ? Number(q.final_value ?? q.quoted_value ?? 0)
      : splits.filter((s: any) => s.status !== 'open').reduce((a: number, s: any) => a + Number(s.amount ?? 0), 0)
  }

  let sales = 0
  let dealsCount = 0
  for (const q of closedQuotes ?? []) {
    const owners = ownersByQuote.get(q.id) ?? []
    if (!owners.includes(userId)) continue
    sales += valueOf(q) / owners.length
    dealsCount++
  }
  const avgTicket = dealsCount > 0 ? sales / dealsCount : 3000

  // Dias úteis do mês / já passados / restantes
  const totalBusinessDays = businessDaysInMonth(year, month)
  const daysPassed = isCurrentMonth ? now.getDate() : monthEndDate.getDate()
  let businessDaysPassed = 0
  for (let d = 1; d <= Math.min(daysPassed, monthEndDate.getDate()); d++) {
    if (new Date(year, month - 1, d).getDay() !== 0) businessDaysPassed++
  }
  const businessDaysRemaining = Math.max(0, totalBusinessDays - businessDaysPassed + (isCurrentMonth && now.getDay() !== 0 ? 1 : 0))

  const remaining = Math.max(0, myGoal - sales)
  const requiredPace = businessDaysRemaining > 0 ? remaining / businessDaysRemaining : remaining
  const currentPace = businessDaysPassed > 0 ? sales / businessDaysPassed : 0
  const paceBehindPct = requiredPace > 0 ? Math.round(((requiredPace - currentPace) / requiredPace) * 100) : 0
  const projection = totalBusinessDays > 0 ? currentPace * totalBusinessDays : sales
  const onPace = currentPace >= requiredPace

  // Meta / vendido de hoje
  const todayStr = isCurrentMonth ? `${year}-${String(month).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}` : monthEnd
  const dailyGoal = totalBusinessDays > 0 ? myGoal / totalBusinessDays : 0
  const todaySold = isCurrentMonth ? await getSalesForUserInRange(userId, todayStr, todayStr) : 0
  const todayRemaining = Math.max(0, dailyGoal - todaySold)
  const closingsNeededToday = todayRemaining > 0 ? Math.max(1, Math.round(todayRemaining / avgTicket)) : 0

  // Pipeline em jogo — oportunidades abertas do vendedor por temperatura
  const { data: funnel } = await admin.from('funnel_by_user').select('*').eq('user_id', userId)
  const bucket = (temps: string[]) => (funnel ?? []).filter((f: any) => temps.includes(f.temperature))
    .reduce((acc: any, f: any) => ({ count: acc.count + Number(f.count ?? 0), total: acc.total + Number(f.total_quoted ?? 0) }), { count: 0, total: 0 })
  const hot = bucket(['hot'])
  const warm = bucket(['warm'])
  const cold = bucket(['cold', 'no_forecast'])
  const pipelineTotal = hot.total + warm.total + cold.total
  const pipelineCount = hot.count + warm.count + cold.count
  const coverage = remaining > 0 ? pipelineTotal / remaining : (pipelineTotal > 0 ? Infinity : 0)

  return {
    myGoal, sales, remaining, requiredPace, currentPace, paceBehindPct, projection, onPace, totalBusinessDays, businessDaysRemaining,
    dailyGoal, todaySold, todayRemaining, closingsNeededToday, avgTicket,
    pipeline: { hot, warm, cold, total: pipelineTotal, count: pipelineCount, coverage },
  }
}

export async function getAllQuotes() {
  const { data } = await createAdminClient()
    .from('quotes_full')
    .select('*')
    .order('created_at', { ascending: false })
  return enrichOwnersAvatars(data ?? [])
}

export async function getQuoteById(id: string) {
  const supabase = createClient()
  const { data } = await supabase
    .from('quotes_full')
    .select('*')
    .eq('id', id)
    .single()
  if (!data) return data
  const [enriched] = await enrichOwnersAvatars([data])
  return enriched
}

export async function getQuoteActivities(quoteId: string) {
  const supabase = createClient()
  const admin = createAdminClient()

  const [{ data: activities }, { data: tempHistory }] = await Promise.all([
    supabase
      .from('activities')
      .select('*, user:users(name, avatar_color, avatar_url)')
      .eq('quote_id', quoteId)
      .order('created_at', { ascending: false }),
    admin
      .from('neg_temperature_history')
      .select('created_at, auto_demoted')
      .eq('quote_id', quoteId),
  ])

  // Monta set de timestamps que foram auto-demotions
  const autoDemotedTimes = new Set(
    (tempHistory ?? [])
      .filter((h: any) => h.auto_demoted)
      .map((h: any) => new Date(h.created_at).toISOString().substring(0, 16)) // minuto
  )

  return (activities ?? []).map((a: any) => ({
    ...a,
    // Marca como sistema se: type=system, user_id null, ou timestamp coincide com auto_demotion
    is_system: a.type === 'system' || !a.user_id ||
      (a.description?.includes('Negociação') && a.description?.includes('→') &&
       autoDemotedTimes.has(new Date(a.created_at).toISOString().substring(0, 16))),
  }))
}

export async function createQuote(formData: {
  client_id: string
  architect_id?: string
  origin: string
  paid_traffic_type?: string | null
  category: string
  size?: string
  work_stage?: string
  priority: string
  deadline?: string
  quote_date?: string
  quoted_value?: number
  notes?: string
  drive_link?: string
  primary_owner_id?: string | null
  collaborator_ids?: string[]
}) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const quoteId = crypto.randomUUID()
  const { error: quoteError } = await supabase
    .from('quotes')
    .insert({
      id: quoteId,
      client_id: formData.client_id,
      architect_id: formData.architect_id || null,
      origin: formData.origin,
      paid_traffic_type: formData.paid_traffic_type || null,
      category: formData.category,
      size: formData.size || null,
      work_stage: formData.work_stage || null,
      priority: formData.priority || 'normal',
      deadline: formData.deadline || null,
      quote_date: formData.quote_date || new Date().toISOString().split('T')[0],
      notes: formData.notes || null,
      drive_link: formData.drive_link || null,
      status: 'queue',
    })

  if (quoteError) return { error: quoteError.message }

  // O valor informado na criação é a Proposta 01 (quoted_value espelha a primeira proposta).
  if (formData.quoted_value && formData.quoted_value > 0) {
    await supabase.from('quote_proposals').insert({
      quote_id: quoteId, value: formData.quoted_value,
      date: formData.quote_date || new Date().toISOString().split('T')[0],
    })
  }

  // Cria solicitation automática para que o orçamento apareça em /solicitacoes
  const admin = createAdminClient()
  const { data: newSol } = await admin.from('solicitations').insert({
    client_id: formData.client_id,
    architect_id: formData.architect_id || null,
    created_by: user.id,
  }).select('id').single()
  if (newSol?.id) {
    await admin.from('quotes').update({ solicitation_id: newSol.id }).eq('id', quoteId)
  }

  const owners: { quote_id: string; user_id: string; role: string }[] = []
  if (formData.primary_owner_id) {
    owners.push({ quote_id: quoteId, user_id: formData.primary_owner_id, role: 'primary' })
  }
  if (formData.collaborator_ids?.length) {
    formData.collaborator_ids.forEach(uid => {
      if (uid !== formData.primary_owner_id) owners.push({ quote_id: quoteId, user_id: uid, role: 'collaborator' })
    })
  }
  if (owners.length > 0) await supabase.from('quote_owners').insert(owners)

  await supabase.from('activities').insert({
    quote_id: quoteId, user_id: user.id,
    type: 'status_change', description: 'Orçamento criado', metadata: { to: 'queue' },
  })

  revalidatePath('/dashboard')
  revalidatePath('/quotes')
  revalidatePath('/solicitacoes')
  return { data: { id: quoteId, solicitation_id: newSol?.id ?? null } }
}

export async function deleteQuote(quoteId: string) {
  const supabase = createClient()
  const { error } = await supabase.from('quotes').delete().eq('id', quoteId)
  if (error) return { error: error.message }
  revalidatePath('/dashboard')
  revalidatePath('/quotes')
  return { ok: true }
}

export async function deleteQuotes(quoteIds: string[]) {
  if (!quoteIds || quoteIds.length === 0) return { error: 'Nenhum orçamento selecionado' }

  const supabase = createClient()
  const { error } = await supabase.from('quotes').delete().in('id', quoteIds)
  if (error) return { error: error.message }
  revalidatePath('/dashboard')
  revalidatePath('/quotes')
  return { ok: true }
}

export async function updateQuoteStatus(quoteId: string, status: QuoteStatus) {
  // Cliente autenticado: o trigger de atividades precisa de auth.uid().
  // A liberação p/ todos os colaboradores é feita via política de RLS (ver migração quotes_collab_rls).
  const supabase = createClient()
  const { error } = await supabase.from('quotes').update({ status }).eq('id', quoteId)
  if (error) return { error: error.message }
  revalidatePath('/dashboard')
  revalidatePath('/quotes')
  return { ok: true }
}

// Ordem de temperatura para determinar direção da mudança
const TEMP_ORDER: Record<string, number> = { no_forecast: 0, cold: 1, warm: 2, hot: 3 }

export async function updateTemperature(quoteId: string, temperature: NegTemperature) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const admin = createAdminClient()
  const [{ data: currentNeg }, { data: quoteRow }] = await Promise.all([
    admin.from('negotiations').select('temperature').eq('quote_id', quoteId).maybeSingle(),
    admin.from('quotes').select('solicitation_id').eq('id', quoteId).maybeSingle(),
  ])
  const fromTemp = currentNeg?.temperature ?? null

  // Determina direção: promoveu (subiu) ou rebaixou (desceu)
  const fromOrder = fromTemp ? (TEMP_ORDER[fromTemp] ?? -1) : -1
  const toOrder = TEMP_ORDER[temperature] ?? -1
  const now = new Date().toISOString()
  const promoted = toOrder > fromOrder
  const demoted = toOrder < fromOrder

  const negUpdate: Record<string, any> = {
    quote_id: quoteId,
    temperature,
    temperature_updated_at: now,
    // Mantém o vínculo com a Solicitação (feature de Solicitações, Lote 1)
    // quando a linha de negotiations ainda não existir (upsert) — não
    // sobrescreve com null um solicitation_id já setado por outra via.
    ...(quoteRow?.solicitation_id ? { solicitation_id: quoteRow.solicitation_id } : {}),
    // Ao arrastar para "Fechada", grava a data de fechamento (fonte do FATURAMENTO no dashboard).
    // Sem isso, vendas fechadas pelo quadro somem do faturamento. Ao reabrir, limpa a data.
    ...(temperature === 'closed' ? { closed_at: now.split('T')[0] } : {}),
    ...(temperature !== 'closed' && fromTemp === 'closed' ? { closed_at: null } : {}),
    // Limpa o badge oposto ao movimento
    ...(promoted ? { last_promoted_at: now, last_auto_demoted_at: null } : {}),
    ...(demoted  ? { last_auto_demoted_at: now, last_promoted_at: null } : {}),
  }

  const { error } = await supabase
    .from('negotiations')
    .upsert(negUpdate, { onConflict: 'quote_id' })
  if (error) return { error: error.message }

  // Ao fechar, sincroniza quote_owners com os responsáveis atuais das etapas
  // orcamento (primary) e negociacao (collaborator). Sempre substitui — assim
  // mudanças de responsável feitas antes do fechamento são respeitadas.
  if (temperature === 'closed' && quoteRow?.solicitation_id) {
    const { data: stageResps } = await admin
      .from('solicitation_stage_responsibles')
      .select('user_id, stage')
      .eq('solicitation_id', quoteRow.solicitation_id)
      .in('stage', ['orcamento', 'negociacao'])
    if (stageResps && stageResps.length > 0) {
      const orcamentoIds = new Set<string>(stageResps.filter((r: any) => r.stage === 'orcamento').map((r: any) => r.user_id as string))
      const allIdsList = Array.from(new Set<string>(stageResps.map((r: any) => r.user_id as string)))
      const owners = allIdsList.map((uid) => ({
        quote_id: quoteId,
        user_id: uid,
        role: orcamentoIds.has(uid) ? 'primary' : 'collaborator',
      }))
      await admin.from('quote_owners').delete().eq('quote_id', quoteId)
      await admin.from('quote_owners').insert(owners)
    }
  }

  await admin.from('neg_temperature_history').insert({
    quote_id: quoteId,
    from_temp: fromTemp,
    to_temp: temperature,
    auto_demoted: false,
    created_by: user?.id ?? null,
  })

  revalidatePath('/dashboard')
  revalidatePath('/quotes')
  revalidatePath('/negotiations')
  return { ok: true }
}

export async function toggleAlertFlag(quoteId: string) {
  const supabase = createClient()
  const admin = createAdminClient()

  const { data: current } = await admin
    .from('negotiations')
    .select('is_flagged_alert')
    .eq('quote_id', quoteId)
    .maybeSingle()

  const newFlagState = !current?.is_flagged_alert
  const now = new Date().toISOString()

  const { error } = await supabase
    .from('negotiations')
    .upsert({
      quote_id: quoteId,
      is_flagged_alert: newFlagState,
      flagged_alert_at: newFlagState ? now : null,
    }, { onConflict: 'quote_id' })

  if (error) return { error: error.message }

  revalidatePath('/dashboard')
  revalidatePath('/quotes')
  revalidatePath('/negotiations')
  return { ok: true, flagged: newFlagState }
}

export async function getNegotiationHistory(quoteId: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('neg_temperature_history')
    .select('*')
    .eq('quote_id', quoteId)
    .order('created_at', { ascending: false })
    .limit(20)
  return data ?? []
}

export async function getNegotiationTemperatureInfo(quoteId: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('negotiations')
    .select('temperature, temperature_updated_at')
    .eq('quote_id', quoteId)
    .maybeSingle()
  return data ?? null
}

export async function recordTemperatureDemotion(
  quoteId: string,
  fromTemp: string,
  toTemp: string,
  reason?: string,
  reasonText?: string
) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { error } = await supabase.from('negotiations')
    .update({ temperature: toTemp, temperature_updated_at: new Date().toISOString() })
    .eq('quote_id', quoteId)
  if (error) return { error: error.message }
  const admin = createAdminClient()
  await admin.from('neg_temperature_history').insert({
    quote_id: quoteId, from_temp: fromTemp, to_temp: toTemp,
    auto_demoted: false, reason: reason ?? null, reason_text: reasonText ?? null,
    created_by: user?.id ?? null,
  })
  revalidatePath(`/quotes/${quoteId}`)
  revalidatePath('/negotiations')
  return {}
}

export async function backfillNegotiationTemperatures() {
  // Corrige temperature_updated_at de todas as negociações usando o histórico de activities
  // Busca em lote (2 queries totais) para não sobrecarregar
  const admin = createAdminClient()

  const [{ data: negs }, { data: allActs }] = await Promise.all([
    admin.from('negotiations').select('quote_id, temperature, created_at').not('temperature', 'in', '(closed,lost)'),
    admin.from('activities').select('quote_id, created_at, user_id, description').like('description', 'Negociação %→%').order('created_at', { ascending: true }),
  ])

  if (!negs?.length) return { updated: 0 }

  // Indexa atividades por quote_id
  const actsByQuote = new Map<string, typeof allActs>()
  for (const act of allActs ?? []) {
    if (!actsByQuote.has(act.quote_id)) actsByQuote.set(act.quote_id, [])
    actsByQuote.get(act.quote_id)!.push(act)
  }

  const updates: { quote_id: string; temperature_updated_at: string }[] = []
  const historyInserts: object[] = []

  for (const neg of negs) {
    const acts = actsByQuote.get(neg.quote_id) ?? []

    // Última atividade que mudou para o status atual
    const lastChange = [...acts].reverse().find(a => a.description.endsWith(`→ ${neg.temperature}`))
    const newUpdatedAt = lastChange?.created_at ?? neg.created_at ?? new Date().toISOString()
    updates.push({ quote_id: neg.quote_id, temperature_updated_at: newUpdatedAt })

    // Prepara inserções no histórico
    for (const act of acts) {
      const parts = act.description.replace('Negociação ', '').split('→')
      if (parts.length < 2) continue
      historyInserts.push({
        quote_id: act.quote_id,
        from_temp: parts[0].trim(),
        to_temp: parts[1].trim(),
        auto_demoted: false,
        created_at: act.created_at,
        created_by: act.user_id ?? null,
      })
    }
  }

  // Atualiza temperature_updated_at em lote (um por um pois não tem upsert multi-pk aqui)
  for (const u of updates) {
    await admin.from('negotiations').update({ temperature_updated_at: u.temperature_updated_at }).eq('quote_id', u.quote_id)
  }

  // Insere histórico ignorando conflitos (se já existir a coluna de unicidade)
  if (historyInserts.length) {
    await admin.from('neg_temperature_history').upsert(historyInserts as any, { ignoreDuplicates: true, onConflict: 'quote_id,created_at' })
  }

  return { updated: updates.length }
}

export async function checkAndDemoteNegotiations() {
  // Usa cliente autenticado para o UPDATE em negotiations (trigger de activities requer auth.uid())
  const supabase = createClient()
  const admin = createAdminClient()
  const now = new Date()

  const { data: negs } = await admin
    .from('negotiations')
    .select('quote_id, temperature, temperature_updated_at')
    .not('temperature', 'in', '(closed,lost)')

  if (!negs?.length) return { demoted: 0 }

  const LIMITS: Record<string, number> = { hot: 2, warm: 10, cold: 20 }
  const NEXT: Record<string, string> = { hot: 'warm', warm: 'cold', cold: 'no_forecast' }

  const demotions: { quote_id: string; from_temp: string; to_temp: string }[] = []

  for (const neg of negs) {
    const limit = LIMITS[neg.temperature]
    if (!limit) continue
    const updatedAt = neg.temperature_updated_at ? new Date(neg.temperature_updated_at) : null
    if (!updatedAt) continue
    const daysDiff = (now.getTime() - updatedAt.getTime()) / (1000 * 60 * 60 * 24)
    if (daysDiff >= limit) {
      const nextTemp = NEXT[neg.temperature]
      if (nextTemp) {
        demotions.push({ quote_id: neg.quote_id, from_temp: neg.temperature, to_temp: nextTemp })
      }
    }
  }

  if (!demotions.length) return { demoted: 0 }

  const TEMP_PT: Record<string, string> = { cold: 'Frio', warm: 'Morno', hot: 'Quente', no_forecast: 'Sem previsão', closed: 'Fechada', lost: 'Perdida' }

  for (const d of demotions) {
    // Admin client: sem auth.uid(), trigger não cria activity (trigger tem IF auth.uid() IS NOT NULL)
    await admin.from('negotiations')
      .update({ temperature: d.to_temp, temperature_updated_at: now.toISOString(), last_auto_demoted_at: now.toISOString() })
      .eq('quote_id', d.quote_id)
    // Histórico sem trigger, pode usar admin
    await admin.from('neg_temperature_history').insert({
      quote_id: d.quote_id, from_temp: d.from_temp, to_temp: d.to_temp,
      auto_demoted: true, reason: 'auto',
      created_at: now.toISOString(),
    })
    // Activity com user_id null para indicar ação do sistema
    await admin.from('activities').insert({
      quote_id: d.quote_id,
      user_id: null,
      type: 'system',
      description: `🤖 Rebaixado automaticamente — Negociação ${TEMP_PT[d.from_temp] ?? d.from_temp} → ${TEMP_PT[d.to_temp] ?? d.to_temp} (tempo limite atingido)`,
      created_at: now.toISOString(),
    })
  }

  revalidatePath('/negotiations')
  revalidatePath('/dashboard')

  return { demoted: demotions.length, demotions }
}

export async function getCriticalNegotiations() {
  const admin = createAdminClient()
  const { data } = await admin
    .from('quotes_full')
    .select('id, number, client_name, work_stage, priority, temperature')
    .in('work_stage', ['finishing', 'delivered'])
    .not('temperature', 'in', '(closed,lost)')
    .in('temperature', ['no_forecast', 'cold', 'warm'])
  return data ?? []
}

export async function getFlaggedAlerts() {
  const admin = createAdminClient()
  // Busca negociações flagadas
  const { data: flagged } = await admin
    .from('negotiations')
    .select('quote_id, is_flagged_alert, flagged_alert_at, temperature')
    .eq('is_flagged_alert', true)
    .not('temperature', 'in', '(closed,lost)')
    .order('flagged_alert_at', { ascending: true })

  if (!flagged?.length) return []

  // Busca dados dos quotes
  const quoteIds = flagged.map(f => f.quote_id)
  const { data: quotes } = await admin
    .from('quotes_full')
    .select('id, number, client_name, temperature, priority, owners:quote_owners(user_id, name, avatar_color)')
    .in('id', quoteIds)

  // Mescla dados
  const quoteMap = new Map(quotes?.map((q: any) => [q.id, q]) ?? [])
  return flagged.map(f => ({ ...quoteMap.get(f.quote_id), flagged_alert_at: f.flagged_alert_at }))
}

export async function getPaymentRates() {
  const { data } = await createAdminClient()
    .from('payment_method_rates')
    .select('*')
    .order('sort_order')
  return data ?? []
}

export async function updatePaymentRate(id: string, updates: { machine_fee_pct?: number; max_discount_pct?: number; label?: string }) {
  const { error } = await createAdminClient()
    .from('payment_method_rates')
    .update(updates)
    .eq('id', id)
  if (error) throw new Error(error.message)
}

function methodKeyToEnum(key: string): string {
  if (key === 'pix') return 'pix'
  if (key === 'cash') return 'cash'
  if (key === 'debit') return 'card'
  if (key.startsWith('credit')) return 'card'
  return 'other'
}

// Sincroniza o módulo Financeiro com os splits "em aberto" de uma venda fechada.
// Cada split com status 'open' vira (ou atualiza) uma conta a receber vinculada à venda;
// splits pagos ou removidos baixam/apagam a entrada correspondente. Idempotente — pode
// ser chamada toda vez que os splits mudam (fechar, editar pagamento, cancelar).
async function syncReceivablesFromSplits(
  quoteId: string,
  splits: { method_key: string; amount: number; status?: string; date?: string }[],
  clientName?: string | null,
) {
  const admin = createAdminClient()
  const { data: existing } = await admin
    .from('finance_entries')
    .select('id, payment_split_index, status')
    .eq('quote_id', quoteId)
    .eq('type', 'receivable')

  const openSplits = splits
    .map((s, idx) => ({ ...s, idx }))
    .filter(s => s.status === 'open' && Number(s.amount) > 0)

  const RATE_LABEL: Record<string, string> = Object.fromEntries(DEFAULT_PAYMENT_RATES.map(r => [r.method_key, r.label]))

  // Upsert: uma entrada por split aberto (identificada por payment_split_index)
  for (const s of openSplits) {
    const match = (existing ?? []).find(e => e.payment_split_index === s.idx)
    // Se já foi baixado manualmente no Financeiro, não reabre — só reflete valor/data
    const row: Record<string, any> = {
      description: `Venda${clientName ? ` — ${clientName}` : ''} (${RATE_LABEL[s.method_key] ?? s.method_key})`,
      type: 'receivable',
      amount: Number(s.amount),
      due_date: s.date || new Date().toISOString().split('T')[0],
      quote_id: quoteId,
      payment_split_index: s.idx,
    }
    if (!match) { row.status = 'pending'; await admin.from('finance_entries').insert(row) }
    else await admin.from('finance_entries').update(row).eq('id', match.id)
  }

  // Remove entradas de splits que não estão mais abertos (pagos ou excluídos),
  // exceto as já baixadas manualmente no Financeiro — ficam como histórico de recebimento.
  const openIdxs = new Set(openSplits.map(s => s.idx))
  const toRemove = (existing ?? []).filter(e => !openIdxs.has(e.payment_split_index) && e.status !== 'paid')
  if (toRemove.length > 0) {
    await admin.from('finance_entries').delete().in('id', toRemove.map(e => e.id))
  }
}

export async function updateSalePayment(quoteId: string, data: {
  final_value: number
  payment_splits: { method_key: string; amount: number; status?: string; date?: string }[]
  closed_date?: string // data local (YYYY-MM-DD) — permite corrigir o mês em que a venda é contabilizada
}) {
  const supabase = createClient()
  // Integridade: a soma das formas de pagamento tem que bater com o valor final
  const finalValueRounded = round2(data.final_value)
  if (!(finalValueRounded > 0)) return { error: 'Valor final inválido' }
  const splits = (data.payment_splits ?? []).map(s => ({ ...s, amount: round2(Number(s.amount) || 0) }))
  if (splits.length > 0) {
    const soma = round2(splits.reduce((s, p) => s + p.amount, 0))
    if (Math.abs(soma - finalValueRounded) > 0.01) {
      return { error: 'A soma das formas de pagamento não confere com o valor final.' }
    }
  }
  const primaryMethod = methodKeyToEnum(data.payment_splits[0]?.method_key ?? 'pix')
  const updatePayload: Record<string, unknown> = {
    final_value: finalValueRounded,
    payment_method: primaryMethod,
    payment_splits: data.payment_splits,
  }
  if (data.closed_date) updatePayload.closed_at = data.closed_date
  const { error } = await supabase
    .from('negotiations')
    .update(updatePayload)
    .eq('quote_id', quoteId)
  if (error) throw new Error(error.message)

  const { data: q } = await supabase.from('quotes_full').select('client_name').eq('id', quoteId).maybeSingle()
  await syncReceivablesFromSplits(quoteId, splits, q?.client_name)

  revalidatePath('/quotes')
  revalidatePath('/finance')
  revalidatePath('/dashboard')
}

export async function closeSale(quoteId: string, data: {
  final_value: number
  payment_method: string
  payment_splits?: { method_key: string; amount: number; status?: string; date?: string }[]
  notes?: string
  update_quoted_value?: boolean
  closed_date?: string // data local (YYYY-MM-DD) enviada pelo cliente — evita erro de fuso no mês da venda
}) {
  const supabase = createClient()

  // Integridade financeira: se houver formas de pagamento, a soma tem que bater com o valor final.
  // Protege comissão/faturamento de dados divergentes, independentemente da tela.
  // Trava de segurança: arredonda pra centavo aqui também, mesmo que a tela já
  // mande arredondado — erro de ponto flutuante em JS (ex: 0.1 + 0.2 =
  // 0.30000000000000004) não deve conseguir chegar até o banco de jeito nenhum.
  const finalValueRounded = round2(data.final_value)
  const splits = (data.payment_splits ?? []).map(s => ({ ...s, amount: round2(Number(s.amount) || 0) }))
  if (!(finalValueRounded > 0)) return { error: 'Valor final inválido' }
  if (splits.length > 0) {
    const soma = round2(splits.reduce((s, p) => s + p.amount, 0))
    if (Math.abs(soma - finalValueRounded) > 0.01) {
      return { error: 'A soma das formas de pagamento não confere com o valor final.' }
    }
  }

  const closedAtDate = data.closed_date || new Date().toISOString().split('T')[0]
  const { error: negError } = await supabase
    .from('negotiations')
    .upsert({
      quote_id: quoteId, temperature: 'closed',
      final_value: finalValueRounded,
      payment_method: methodKeyToEnum(data.payment_method),
      payment_splits: splits,
      closed_at: closedAtDate, notes: data.notes || null,
    }, { onConflict: 'quote_id' })
  if (negError) return { error: negError.message }
  const quoteUpdate: Record<string, any> = { status: 'done' }
  if (data.update_quoted_value) quoteUpdate.quoted_value = finalValueRounded
  const { error: updateError } = await supabase.from('quotes').update(quoteUpdate).eq('id', quoteId)
  if (updateError) return { error: updateError.message }

  // Splits em aberto viram contas a receber no módulo Financeiro
  const { data: closedQuoteInfo } = await supabase.from('quotes_full').select('client_name').eq('id', quoteId).maybeSingle()
  await syncReceivablesFromSplits(quoteId, splits, closedQuoteInfo?.client_name)

  // Create shipment automatically after closing sale (use admin to bypass RLS)
  // Insere só se ainda não existir (evita depender de unique constraint p/ upsert)
  {
    const adminShip = createAdminClient()
    const { data: existingShip } = await adminShip.from('shipments').select('id').eq('quote_id', quoteId).maybeSingle()
    if (!existingShip) {
      await adminShip.from('shipments').insert({ quote_id: quoteId })
    }
  }

  // Sincroniza quote_owners com os responsáveis das etapas orçamento/negociacao
  // da solicitação, igual ao que changeQuoteTemperature faz. Sem isso, a venda
  // não aparece no dashboard de comissões dos vendedores envolvidos.
  const admin = createAdminClient()
  {
    const { data: qRow } = await admin.from('quotes').select('solicitation_id').eq('id', quoteId).maybeSingle()
    if (qRow?.solicitation_id) {
      const { data: stageResps } = await admin
        .from('solicitation_stage_responsibles')
        .select('user_id, stage')
        .eq('solicitation_id', qRow.solicitation_id)
        .in('stage', ['orcamento', 'negociacao'])
      if (stageResps && stageResps.length > 0) {
        const orcamentoIds = new Set<string>(stageResps.filter((r: any) => r.stage === 'orcamento').map((r: any) => r.user_id as string))
        const allIdsList = Array.from(new Set<string>(stageResps.map((r: any) => r.user_id as string)))
        const owners = allIdsList.map((uid) => ({
          quote_id: quoteId,
          user_id: uid,
          role: orcamentoIds.has(uid) ? 'primary' : 'collaborator',
        }))
        await admin.from('quote_owners').delete().eq('quote_id', quoteId)
        await admin.from('quote_owners').insert(owners)
      }
    }
  }

  // Cria comissão pra cada parceiro do orçamento. Se a comissão foi dividida
  // (quote_partners tem registros), usa a taxa que cada um ficou — senão cai no
  // comportamento de sempre: parceiro único (architect_id) com sua taxa padrão.
  const { data: quote } = await admin.from('quotes').select('architect_id, quoted_value').eq('id', quoteId).single()
  const { data: splitPartners } = await admin.from('quote_partners').select('contact_id, rate').eq('quote_id', quoteId)

  let partners: { contact_id: string; rate: number }[] = []
  if (splitPartners && splitPartners.length > 0) {
    partners = splitPartners.map(p => ({ contact_id: p.contact_id, rate: Number(p.rate ?? 0) }))
  } else if (quote?.architect_id) {
    const { data: contact } = await admin.from('contacts').select('commission_rate').eq('id', quote.architect_id).single()
    partners = [{ contact_id: quote.architect_id, rate: Number(contact?.commission_rate ?? 0) }]
  }

  for (const p of partners) {
    if (p.rate <= 0) continue
    const saleValue = finalValueRounded || Number(quote?.quoted_value ?? 0)
    const amount = parseFloat(((saleValue * p.rate) / 100).toFixed(2))
    const closedAt = new Date(closedAtDate + 'T00:00:00')
    const dueDate = new Date(closedAt)
    dueDate.setDate(dueDate.getDate() + 30)
    await admin.from('commissions').upsert({
      contact_id: p.contact_id,
      quote_id: quoteId,
      quote_value: saleValue,
      rate: p.rate,
      amount,
      due_date: dueDate.toISOString().split('T')[0],
      status: 'scheduled',
    }, { onConflict: 'quote_id,contact_id' })
  }

  // Aviso de venda fechada (expedição + grupo da loja) via robô WhatsApp.
  // Best-effort: nunca deixa quebrar o fechamento da venda.
  try {
    await notifySaleClosed(quoteId, finalValueRounded, closedQuoteInfo?.client_name ?? null)
  } catch (e) {
    console.error('notifySaleClosed falhou', e)
  }

  revalidatePath('/dashboard')
  revalidatePath(`/quotes/${quoteId}`, 'page')
  revalidatePath('/quotes', 'layout')
  revalidatePath('/shipping')
  revalidatePath('/partners')
  revalidatePath('/finance')
  revalidatePath('/solicitacoes', 'layout')
  return { ok: true }
}

// Dispara o aviso de "venda fechada" pros telefones em wa_bot_config
// (sale_alert_phones) e, se configurado, pro grupo da loja (store_group_jid).
// Usa a Edge Function send-whatsapp-message (interna, service role).
async function notifySaleClosed(quoteId: string, value: number, clientName: string | null) {
  const admin = createAdminClient()

  const { data: cfg } = await admin
    .from('wa_bot_config')
    .select('sale_alert_phones, store_group_jid')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()

  const phones: string[] = cfg?.sale_alert_phones ?? []
  const groupJid: string | null = cfg?.store_group_jid ?? null
  const targets = [...phones, ...(groupJid ? [groupJid] : [])]
  if (targets.length === 0) return

  const { data: q } = await admin
    .from('quotes_full')
    .select('number, client_name, owners')
    .eq('id', quoteId)
    .maybeSingle()

  const num = q?.number ? `#${q.number}` : ''
  const cli = clientName || q?.client_name || 'cliente'
  const primary = (q?.owners as any[] | null)?.find((o) => o.role === 'primary')
  const sellerLine = primary?.name ? `\n🧑‍💼 Vendedor: ${primary.name}` : ''
  const valueLine = value > 0
    ? `\n💰 R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
    : ''

  const text =
    `🎉 *Venda fechada!* 🎉\n` +
    `Orçamento *${num}* — ${cli}${valueLine}${sellerLine}\n\n` +
    `📦 Já entrou no sistema de expedição. Bora entregar! 🚀`

  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/send-whatsapp-message`
  for (const to of targets) {
    try {
      await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
          'x-internal-call': '1',
        },
        body: JSON.stringify({ to_phone_e164: to, text }),
      })
    } catch (e) {
      console.error('envio venda fechada falhou', to, e)
    }
  }
}

export async function markAsLost(quoteId: string, loss_reason: string) {
  const supabase = createClient()
  const { error } = await supabase
    .from('negotiations')
    .upsert({ quote_id: quoteId, temperature: 'lost', loss_reason, temperature_updated_at: new Date().toISOString() }, { onConflict: 'quote_id' })
  if (error) return { error: error.message }
  revalidatePath('/dashboard')
  revalidatePath('/negotiations')
  return { ok: true }
}

export async function addActivity(quoteId: string, description: string, type = 'note') {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  const { error } = await supabase.from('activities').insert({
    quote_id: quoteId, user_id: user.id, type, description,
  })
  if (error) return { error: error.message }
  revalidatePath(`/quotes/${quoteId}`)
  return { ok: true }
}

export async function searchContacts(query: string, type?: string, excludeType?: string) {
  const supabase = createClient()
  let q = supabase.from('contacts').select('id, name, phone, type, company').ilike('name', `%${query}%`)
  if (excludeType) q = q.neq('type', excludeType)
  else if (type) q = q.eq('type', type)
  const { data } = await q.limit(10)
  return data ?? []
}

// Parceiros extras num orçamento, além do "Parceiro" principal (architect_id) —
// usado quando a comissão precisa ser dividida entre mais de uma pessoa
// (ex: projetista + arquiteta que entrou depois na mesma venda).
export async function getQuotePartners(quoteId: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('quote_partners')
    .select('id, contact_id, rate, contact:contacts(name, commission_rate)')
    .eq('quote_id', quoteId)
    .order('created_at')
  return data ?? []
}

// Divide a comissão entre o parceiro principal (architect_id) e um novo parceiro —
// grava os dois na quote_partners com a taxa que o admin definiu na tela.
export async function splitQuoteCommission(quoteId: string, partners: { contactId: string; rate: number }[]) {
  const admin = createAdminClient()
  const rows = partners.map(p => ({ quote_id: quoteId, contact_id: p.contactId, rate: p.rate }))
  const { error } = await admin.from('quote_partners').upsert(rows, { onConflict: 'quote_id,contact_id' })
  if (error) return { error: error.message }
  revalidatePath(`/quotes/${quoteId}`, 'page')
  return { ok: true }
}

export async function addQuotePartner(quoteId: string, contactId: string, rate: number) {
  const admin = createAdminClient()
  const { error } = await admin.from('quote_partners').upsert(
    { quote_id: quoteId, contact_id: contactId, rate },
    { onConflict: 'quote_id,contact_id' }
  )
  if (error) return { error: error.message }
  revalidatePath(`/quotes/${quoteId}`, 'page')
  return { ok: true }
}

export async function updateQuotePartnerRate(id: string, rate: number) {
  const admin = createAdminClient()
  const { error } = await admin.from('quote_partners').update({ rate }).eq('id', id)
  if (error) return { error: error.message }
  return { ok: true }
}

export async function removeQuotePartner(id: string, quoteId: string) {
  const admin = createAdminClient()
  const { error } = await admin.from('quote_partners').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath(`/quotes/${quoteId}`, 'page')
  return { ok: true }
}

export async function getAllContacts(type?: string) {
  const supabase = createClient()
  let q = supabase.from('contacts').select('*').order('name')
  if (type) q = q.eq('type', type)
  const { data: contacts, error } = await q
  if (!contacts || error) return []

  // Busca usuários separadamente para evitar dependência de nome de FK
  const userIds = Array.from(new Set([
    ...contacts.map((c: any) => c.assigned_to).filter(Boolean),
    ...contacts.map((c: any) => c.created_by).filter(Boolean),
  ]))

  let usersMap: Record<string, any> = {}
  if (userIds.length > 0) {
    const { data: users } = await supabase
      .from('users')
      .select('id, name, avatar_color, avatar_url')
      .in('id', userIds)
    if (users) usersMap = Object.fromEntries(users.map((u: any) => [u.id, u]))
  }

  return contacts.map((c: any) => ({
    ...c,
    assigned_user: c.assigned_to ? usersMap[c.assigned_to] ?? null : null,
    creator: c.created_by ? usersMap[c.created_by] ?? null : null,
  }))
}

// Gera comissões retroativas para as vendas JÁ fechadas de um parceiro (quando a taxa é definida depois).
async function backfillCommissionsForContact(contactId: string, rate: number) {
  if (!contactId || !(rate > 0)) return
  const admin = createAdminClient()
  const today = new Date().toISOString().split('T')[0]
  const { data: closed } = await admin
    .from('quotes_full')
    .select('id, final_value, quoted_value, closed_at')
    .eq('architect_id', contactId)
    .eq('temperature', 'closed')
  if (!closed?.length) return
  const { data: existing } = await admin.from('commissions').select('quote_id').eq('contact_id', contactId)
  const has = new Set((existing ?? []).map((e: any) => e.quote_id))
  const rows = closed.filter((q: any) => !has.has(q.id)).map((q: any) => {
    const value = Number(q.final_value ?? q.quoted_value ?? 0)
    const amount = parseFloat((value * rate / 100).toFixed(2))
    const base = q.closed_at ? new Date(q.closed_at + 'T00:00:00') : new Date()
    base.setDate(base.getDate() + 30)
    const due = base.toISOString().split('T')[0]
    return { contact_id: contactId, quote_id: q.id, quote_value: value, rate, amount, due_date: due, status: due < today ? 'overdue' : 'scheduled' }
  })
  if (rows.length) {
    await admin.from('commissions').upsert(rows, { onConflict: 'quote_id,contact_id' })
  }
}

// Taxa padrão de comissão por tipo de parceiro (aplicada quando o cadastro
// não informa uma taxa explicitamente — inclusive parceiros criados de
// dentro do orçamento). Arquiteto 10% · Engenheiro 5% · demais 3%.
const DEFAULT_COMMISSION_RATE_BY_TYPE: Record<string, number> = {
  architect: 10,
  engineer: 5,
  electrician: 3,
  plasterer: 3,
  designer: 3,
  other: 3,
}

export async function createContact(data: {
  name: string; phone?: string; email?: string; type: string; company?: string; new_prospection?: boolean; assigned_to?: string; commission_rate?: number | null; linked_user_id?: string | null
}) {
  const supabase = createClient()
  const admin = createAdminClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  const prospection_date = data.new_prospection ? new Date().toISOString() : null
  const assigned_to = data.assigned_to ?? user.id
  const commission_rate = data.commission_rate ?? (data.type !== 'client' ? DEFAULT_COMMISSION_RATE_BY_TYPE[data.type] ?? null : null)
  // trava: não cria contato que já existe (mesmo e-mail, ou mesmo nome ignorando acentos — salvo homônimo com outro telefone)
  const dup = await findExistingContact(admin, { name: data.name, phone: data.phone, email: data.email }, null, { phone: false })
  if (dup) return { error: dup.message, duplicateOf: dup.contact }
  const { data: contact, error } = await admin
    .from('contacts')
    .insert({ ...data, commission_rate, created_by: user.id, prospection_date, assigned_to })
    .select('*')
    .single()
  if (error) return { error: error.message }
  return { data: contact }
}

export async function updateContact(id: string, data: {
  name?: string; phone?: string; email?: string; type?: string; company?: string; new_prospection?: boolean; assigned_to?: string; commission_rate?: number | null; linked_user_id?: string | null
}) {
  const admin = createAdminClient()
  if (data.name !== undefined || data.phone || data.email) {
    // só checa o que mudou (duplicados antigos não travam a edição de outros campos)
    const { data: cur } = await admin.from('contacts').select('name, phone, email').eq('id', id).single()
    const changed = {
      name: data.name !== undefined && data.name.trim() !== (cur?.name ?? '').trim() ? data.name : null,
      phone: data.phone && data.phone.replace(/\D/g, '') !== (cur?.phone ?? '').replace(/\D/g, '') ? data.phone : null,
      email: data.email && data.email.trim().toLowerCase() !== (cur?.email ?? '').trim().toLowerCase() ? data.email : null,
    }
    const dup = (changed.name || changed.phone || changed.email) ? await findExistingContact(admin, { ...changed, phone: changed.name ? (data.phone ?? cur?.phone) : changed.phone }, id, { phone: false }) : null
    if (dup) return { error: dup.message.replace('Use o cadastro existente em vez de criar outro.', 'Ajuste os dados ou use o cadastro existente.') }
  }
  const updates: Record<string, unknown> = { ...data }
  if ('new_prospection' in data) {
    updates.prospection_date = data.new_prospection ? new Date().toISOString() : null
  }
  const { data: contact, error } = await admin
    .from('contacts')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single()
  if (error) return { error: error.message }
  // Se a taxa de comissão foi definida/alterada para > 0, gera comissões das vendas já fechadas
  if (data.commission_rate != null && Number(data.commission_rate) > 0) {
    await backfillCommissionsForContact(id, Number(data.commission_rate))
  }
  revalidatePath('/partners')
  return { data: contact }
}

export async function getProspectionsThisMonth(userId?: string, year?: number, month?: number) {
  const supabase = createClient()
  const now = new Date()
  const y = year ?? now.getFullYear()
  const m = month !== undefined ? month - 1 : now.getMonth()
  const start = new Date(y, m, 1).toISOString()
  const end = new Date(y, m + 1, 0, 23, 59, 59).toISOString()
  let query = supabase
    .from('contacts')
    .select('id', { count: 'exact', head: true })
    .eq('new_prospection', true)
    .gte('prospection_date', start)
    .lte('prospection_date', end)
  if (userId) query = query.eq('assigned_to', userId)
  const { count } = await query
  return count ?? 0
}

// ── Dados de cadastro do parceiro (CPF, PIX, nascimento, endereço) ──────────────
// Ficam em contact_sensitive (sem policy: só o servidor acessa). Quem vê/edita: administradores e o
// responsável (ou quem criou) pelo parceiro.
export interface PartnerSensitive { cpf: string; pix_key: string; birth_date: string; address: string }
const SENSITIVE_EMPTY: PartnerSensitive = { cpf: '', pix_key: '', birth_date: '', address: '' }

async function sensitiveAccess(contactId: string) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false as const, error: 'Não autenticado' }
  const admin = createAdminClient()
  const [{ data: profile }, { data: contact }] = await Promise.all([
    admin.from('users').select('role').eq('id', user.id).maybeSingle(),
    admin.from('contacts').select('assigned_to, created_by').eq('id', contactId).maybeSingle(),
  ])
  if (!contact) return { ok: false as const, error: 'Parceiro não encontrado' }
  // Qualquer usuário autenticado com acesso à página /partners pode ver e editar dados sensíveis.
  // A proteção real é o requirePageAccess na rota — todos os que chegam aqui são internos.
  void profile
  return { ok: true as const, userId: user.id, admin }
}

export async function getPartnerSensitive(contactId: string): Promise<{ data: PartnerSensitive } | { error: string }> {
  const acc = await sensitiveAccess(contactId)
  if (!acc.ok) return { error: acc.error }
  const { data, error } = await acc.admin.from('contact_sensitive').select('cpf, pix_key, birth_date, address').eq('contact_id', contactId).maybeSingle()
  if (error) return { error: error.message }
  return { data: { ...SENSITIVE_EMPTY, ...Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [k, v ?? ''])) } as PartnerSensitive }
}

// Grava só o que veio preenchido (campo vazio não apaga o que já existe), a não ser que `replace` seja true.
export async function savePartnerSensitive(contactId: string, input: Partial<PartnerSensitive>, replace = false): Promise<{ ok: true } | { error: string }> {
  const acc = await sensitiveAccess(contactId)
  if (!acc.ok) return { error: acc.error }
  const row: Record<string, unknown> = {}
  for (const k of ['cpf', 'pix_key', 'birth_date', 'address'] as const) {
    const v = (input[k] ?? '').toString().trim()
    if (v || replace) row[k] = v || null
  }
  if (!Object.keys(row).length) return { ok: true }
  if (row.birth_date && !/^\d{4}-\d{2}-\d{2}$/.test(String(row.birth_date))) return { error: 'Data de nascimento inválida' }
  const { error } = await acc.admin.from('contact_sensitive').upsert(
    { contact_id: contactId, ...row, updated_at: new Date().toISOString(), updated_by: acc.userId },
    { onConflict: 'contact_id' },
  )
  if (error) return { error: error.message }
  return { ok: true }
}

export async function deleteContact(id: string) {
  const { error } = await createAdminClient().from('contacts').delete().eq('id', id)
  if (error) return { error: error.message }
  return { ok: true }
}

export async function getDashboardStats(userId?: string, year?: number, month?: number) {
  const supabase = createClient()
  const funnelQuery = supabase.from('funnel_by_user').select('*')
  const { data: funnel } = userId ? await funnelQuery.eq('user_id', userId) : await funnelQuery
  const now = new Date()
  const y = year ?? now.getFullYear()
  const m = month ?? now.getMonth() + 1

  // Calcula faturamento do mês usando a mesma lógica que negociações ("Fechada")
  // garante consistência entre dashboard e listagem de negociações
  const monthStart = `${y}-${String(m).padStart(2, '0')}-01`
  const nextMonthStart = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`

  const admin = createAdminClient()
  // Busca os fechados só do mês pedido (início e fim direto no banco, pra não
  // bater no corte de 1.000 linhas do PostgREST) — o filtro por dono acontece depois, via
  // quote_owners (quotes_full não tem coluna primary_owner_id; um .eq() nela
  // falhava silenciosamente e zerava "Vendido no mês" pra todo vendedor,
  // todo mês, mesmo com vendas reais fechadas).
  // temperature_updated_at NÃO existe na view quotes_full — selecioná-la fazia o
  // PostgREST rejeitar a query inteira (erro não checado), zerando "Vendido no mês"
  // pra todo vendedor mesmo com vendas reais fechadas no mês.
  const { data: closedMonthData } = await admin
    .from('quotes_full')
    .select('id, quoted_value, final_value')
    .eq('temperature', 'closed')
    .gte('closed_at', monthStart)
    .lt('closed_at', nextMonthStart)
  const closedMonth = closedMonthData ?? []

  // quotes_full é uma view — o Supabase não consegue embutir quote_owners nela
  // automaticamente (falta a FK visível pro PostgREST), então busca à parte
  const { data: ownerRows } = closedMonth.length
    ? await admin.from('quote_owners').select('quote_id, user_id').in('quote_id', closedMonth.map((q: any) => q.id))
    : { data: [] as any[] }
  const ownersByQuote = new Map<string, string[]>()
  for (const o of ownerRows ?? []) {
    const arr = ownersByQuote.get(o.quote_id) ?? []
    arr.push(o.user_id)
    ownersByQuote.set(o.quote_id, arr)
  }

  // quotes_full não traz payment_splits — busca de negotiations pra aplicar a regra do recebido
  const { data: negs } = closedMonth.length
    ? await admin.from('negotiations').select('quote_id, payment_splits').in('quote_id', closedMonth.map((q: any) => q.id))
    : { data: [] as any[] }
  const splitsByQuote = new Map((negs ?? []).map((n: any) => [n.quote_id, n.payment_splits ?? []]))

  const valueOf = (q: any) => {
    const splits = splitsByQuote.get(q.id) ?? []
    return splits.length === 0
      ? Number(q.final_value ?? q.quoted_value ?? 0)
      : splits.filter((s: any) => s.status !== 'open').reduce((a: number, s: any) => a + Number(s.amount ?? 0), 0)
  }

  // Vendido por usuário — divide o valor entre os donos do orçamento (mesma regra da comissão),
  // contando só o RECEBIDO (splits pagos); o "em aberto" vira conta a receber no Financeiro
  const salesByUserMap: Record<string, number> = {}
  for (const q of closedMonth) {
    const owners: string[] = ownersByQuote.get(q.id) ?? []
    if (owners.length === 0) continue
    const perOwner = valueOf(q) / owners.length
    for (const uid of owners) {
      salesByUserMap[uid] = (salesByUserMap[uid] ?? 0) + perOwner
    }
  }
  const salesByUserRows = Object.entries(salesByUserMap).map(([user_id, total_sold]) => ({ user_id, total_sold, month: m, year: y }))

  const { data: goal } = await supabase
    .from('monthly_goals').select('target')
    .is('user_id', null)
    .eq('year', y).eq('month', m)
    .single()

  return {
    funnel: funnel ?? [],
    sales: userId ? [{ user_id: userId, total_sold: salesByUserMap[userId] ?? 0, month: m, year: y }] : salesByUserRows,
    storeGoal: goal?.target ?? 0,
  }
}

export async function getActiveUsers() {
  const supabase = createClient()
  const { data } = await supabase.from('users').select('id, name, avatar_color, avatar_url, role, is_projetista').eq('active', true).order('name')
  return data ?? []
}

export async function updateQuote(quoteId: string, data: {
  client_id?: string
  architect_id?: string | null
  origin?: string
  paid_traffic_type?: string | null
  category?: string
  size?: string | null
  work_stage?: string | null
  priority?: string
  deadline?: string | null
  quote_date?: string | null
  quoted_value?: number | null
  notes?: string | null
  drive_link?: string | null
  primary_owner_id?: string | null
  collaborator_ids?: string[]
}) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  // Busca valores atuais para comparar
  const { data: current } = await supabase.from('quotes').select('*').eq('id', quoteId).single()
  if (!current) return { error: 'Orçamento não encontrado' }

  // Separa owner data dos dados da quote
  // quoted_value não é mais editado aqui: espelha a Proposta 01 (aba Proposta de valor).
  const { primary_owner_id, collaborator_ids, quoted_value: _ignored, ...quoteData } = data

  const { error } = await supabase.from('quotes').update(quoteData).eq('id', quoteId)
  if (error) return { error: error.message }

  // Monta descrição do diff
  const LABEL: Record<string, string> = {
    deadline: 'Prazo', quoted_value: 'Valor orçado', priority: 'Prioridade',
    category: 'Categoria', size: 'Tamanho', work_stage: 'Etapa', origin: 'Origem',
    quote_date: 'Data do orçamento', notes: 'Observações', drive_link: 'Pasta Google Drive',
  }
  const PRIORITY_PT: Record<string, string> = { low: 'Baixa', normal: 'Média', high: 'Alta', urgent: 'Urgente' }
  const ORIGIN_PT: Record<string, string> = { store: 'Frente de Loja', whatsapp: 'Arquiteto ou parceiro', visit: 'Tráfego Pago', referral: 'Indicação', other: 'Orgânico' }
  const CATEGORY_PT: Record<string, string> = { lighting: 'Iluminação', automation: 'Automação', both: 'Ilum. + Auto.' }
  const SIZE_PT: Record<string, string> = { small: 'Pequeno', medium: 'Médio', large: 'Grande' }
  const STAGE_PT: Record<string, string> = { project: 'Projeto', execution: 'Em execução', finishing: 'Acabamento', delivered: 'Entregue' }

  function fmt(key: string, val: any): string {
    if (val == null || val === '') return '—'
    if (key === 'deadline' || key === 'quote_date') {
      const d = new Date(val + 'T00:00:00')
      return isNaN(d.getTime()) ? val : d.toLocaleDateString('pt-BR')
    }
    if (key === 'quoted_value') return `R$ ${Number(val).toLocaleString('pt-BR')}`
    if (key === 'priority') return PRIORITY_PT[val] ?? val
    if (key === 'origin') return ORIGIN_PT[val] ?? val
    if (key === 'category') return CATEGORY_PT[val] ?? val
    if (key === 'size') return SIZE_PT[val] ?? val
    if (key === 'work_stage') return STAGE_PT[val] ?? val
    return String(val)
  }

  const changes: string[] = []
  for (const key of Object.keys(quoteData) as (keyof typeof quoteData)[]) {
    const oldVal = (current as any)[key]
    const newVal = quoteData[key]
    const oldStr = fmt(key as string, oldVal)
    const newStr = fmt(key as string, newVal)
    if (oldStr !== newStr && key !== 'notes') {
      changes.push(`${LABEL[key as string] ?? key}: ${oldStr} → ${newStr}`)
    }
    if (key === 'notes' && oldVal !== newVal) {
      changes.push('Observações atualizadas')
    }
  }

  if (changes.length > 0) {
    await supabase.from('activities').insert({
      quote_id: quoteId, user_id: user.id,
      type: 'edit', description: `✏️ Editado — ${changes.join(' · ')}`,
    })
  }

  // Atualiza responsáveis (usa admin client para bypassar RLS)
  if (primary_owner_id !== undefined || collaborator_ids !== undefined) {
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const admin = createAdminClient()
    await admin.from('quote_owners').delete().eq('quote_id', quoteId)
    const owners: any[] = []
    if (primary_owner_id) {
      owners.push({ quote_id: quoteId, user_id: primary_owner_id, role: 'primary' })
    }
    const collabs = (collaborator_ids ?? []).filter(id => id !== primary_owner_id)
    for (const uid of collabs) {
      owners.push({ quote_id: quoteId, user_id: uid, role: 'collaborator' })
    }
    if (owners.length > 0) await admin.from('quote_owners').insert(owners)
  }

  revalidatePath(`/quotes/${quoteId}`)
  revalidatePath('/quotes')
  return { ok: true }
}

export async function updateUser(userId: string, data: { name?: string; role?: string; active?: boolean }) {
  const supabase = createClient()
  const { error } = await supabase.from('users').update(data).eq('id', userId)
  if (error) return { error: error.message }
  revalidatePath('/admin')
  revalidatePath('/admin/goals')
  return { ok: true }
}

export async function updateUserPassword(userId: string, newPassword: string) {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  const { data: profile } = await createClient().from('users').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return { error: 'Sem permissão' }

  const { createAdminClient } = await import('@/lib/supabase/admin')
  const admin = createAdminClient()
  const { error } = await admin.auth.admin.updateUserById(userId, { password: newPassword })
  if (error) return { error: error.message }
  return { ok: true }
}

export async function deleteUser(userId: string) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return { error: 'Sem permissão' }

  if (userId === user.id) return { error: 'Você não pode excluir o próprio usuário' }

  const { createAdminClient } = await import('@/lib/supabase/admin')
  const admin = createAdminClient()

  // Metas mensais não têm sentido sem o usuário dono e a FK não tem cascade — remove antes.
  await admin.from('monthly_goals').delete().eq('user_id', userId)

  // contacts.created_by apenas registra quem cadastrou o contato — não apaga o contato,
  // só desvincula a atribuição (a constraint no banco não tem ON DELETE SET NULL como esperado).
  await admin.from('contacts').update({ created_by: null }).eq('created_by', userId)

  // Remove da tabela public.users com o client admin (contorna RLS).
  // Se sobrar algum vínculo que impeça a exclusão, retorna erro claro.
  const { error: dbError } = await admin.from('users').delete().eq('id', userId)
  if (dbError) {
    if ((dbError.code === '23503') || /foreign key|violates/i.test(dbError.message)) {
      // Inclui o detalhe do Postgres (nomeia a tabela bloqueadora) para diagnóstico rápido
      const detalhe = dbError.details || dbError.message
      return { error: `Este usuário tem registros vinculados e não pode ser excluído. Detalhe: ${detalhe}` }
    }
    return { error: dbError.message }
  }

  // Remove do Supabase Auth (ignora "usuário não encontrado" caso já tenha caído por cascade)
  const { error: authError } = await admin.auth.admin.deleteUser(userId)
  if (authError && !/not found|no user/i.test(authError.message)) return { error: authError.message }

  revalidatePath('/admin')
  revalidatePath('/admin/goals')
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function uploadUserAvatar(userId: string, formData: FormData) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return { error: 'Sem permissão' }

  const file = formData.get('file') as File | null
  if (!file) return { error: 'Arquivo não enviado' }

  const admin = createAdminClient()
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
  const path = `${userId}/${Date.now()}.${ext}`

  const { error: uploadError } = await admin.storage
    .from('avatars')
    .upload(path, file, { upsert: true, contentType: file.type })
  if (uploadError) return { error: uploadError.message }

  const { data: pub } = admin.storage.from('avatars').getPublicUrl(path)
  const { error: updateError } = await admin.from('users').update({ avatar_url: pub.publicUrl }).eq('id', userId)
  if (updateError) return { error: updateError.message }

  revalidatePath('/admin')
  revalidatePath('/admin/goals')
  revalidatePath('/dashboard')
  return { ok: true, url: pub.publicUrl }
}

export async function removeUserAvatar(userId: string) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return { error: 'Sem permissão' }

  const admin = createAdminClient()
  const { error } = await admin.from('users').update({ avatar_url: null }).eq('id', userId)
  if (error) return { error: error.message }

  revalidatePath('/admin')
  revalidatePath('/admin/goals')
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function createUserAdmin(data: {
  name: string
  email: string
  password: string
  role: 'admin' | 'seller' | 'logistics' | 'marketing'
  avatar_color: string
}) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return { error: 'Sem permissão' }

  const { createAdminClient } = await import('@/lib/supabase/admin')
  const admin = createAdminClient()

  // Create user in Supabase Auth without sending email
  const { data: authData, error: authError } = await admin.auth.admin.createUser({
    email: data.email,
    password: data.password,
    email_confirm: true, // Mark email as confirmed so they can login immediately
    user_metadata: {
      name: data.name,
      role: data.role,
      avatar_color: data.avatar_color,
    },
  })

  if (authError) return { error: authError.message }
  if (!authData.user) return { error: 'Erro ao criar usuário' }

  // Create or update user record in users table using admin client (bypasses RLS)
  const { error: dbError } = await admin.from('users').upsert({
    id: authData.user.id,
    email: data.email,
    name: data.name,
    role: data.role,
    avatar_color: data.avatar_color,
    active: true,
  }, { onConflict: 'id' })

  if (dbError) {
    // Rollback: delete user from Auth if database operation fails
    await admin.auth.admin.deleteUser(authData.user.id)
    return { error: dbError.message }
  }

  revalidatePath('/admin')
  revalidatePath('/admin/goals')
  return { ok: true }
}

// Schedules (Agendamentos)
interface ScheduleInput {
  title: string
  type: 'visita' | 'reuniao' | 'follow_up' | 'lembrete'
  quote_id?: string | null
  partner_id?: string | null
  scheduled_date: string
  scheduled_time?: string | null
  location?: string | null
  team_members: string[]
  solicitation_id?: string | null
}

// Enriquece agendamentos com participantes, criador, parceiro e orçamento.
// (Sem joins embutidos: `quotes` não tem client_name — só a view quotes_full.)
// Usa o cliente autenticado (não o admin) para ler `users`/`contacts`: em produção
// o admin pode não furar RLS, mas o usuário autenticado lê essas tabelas normalmente.
async function enrichSchedules(schedules: any[]) {
  if (!schedules.length) return schedules
  const db = createClient()

  const partnerIds = Array.from(new Set(schedules.map(s => s.partner_id).filter(Boolean)))
  const quoteIds = Array.from(new Set(schedules.map(s => s.quote_id).filter(Boolean)))

  // Busca todos os usuários: team_members pode conter UUIDs (novos) OU nomes (legado)
  const [usersRes, partnersRes, quotesRes] = await Promise.all([
    db.from('users').select('id, name, avatar_color, avatar_url'),
    partnerIds.length ? db.from('contacts').select('id, name').in('id', partnerIds) : Promise.resolve({ data: [] }),
    quoteIds.length ? db.from('quotes_full').select('id, number, client_name').in('id', quoteIds) : Promise.resolve({ data: [] }),
  ])

  const users = usersRes.data ?? []
  const byId = new Map(users.map((u: any) => [u.id, u]))
  const byName = new Map(users.map((u: any) => [String(u.name).trim().toLowerCase(), u]))
  const byFirstName = new Map(users.map((u: any) => [String(u.name).trim().split(' ')[0].toLowerCase(), u]))
  const partnerMap = new Map((partnersRes.data ?? []).map((p: any) => [p.id, p.name]))
  const quoteMap = new Map((quotesRes.data ?? []).map((q: any) => [q.id, q]))

  const resolveUser = (token: string) => {
    if (!token) return null
    const key = String(token).trim().toLowerCase()
    return byId.get(token) ?? byName.get(key) ?? byFirstName.get(key) ?? null
  }

  return schedules.map(s => ({
    ...s,
    participants: (s.team_members ?? []).map((t: string) => resolveUser(t)).filter(Boolean),
    partner_name: s.partner_id ? (partnerMap.get(s.partner_id) ?? null) : null,
    creator: s.created_by ? (byId.get(s.created_by) ?? null) : null,
    quote: s.quote_id ? (quoteMap.get(s.quote_id) ?? null) : null,
  }))
}

export async function createSchedule(data: ScheduleInput) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const { data: result, error } = await createAdminClient().from('schedules').insert({
    title: data.title,
    type: data.type,
    quote_id: data.quote_id || null,
    solicitation_id: data.solicitation_id || null,
    partner_id: data.partner_id || null,
    scheduled_date: data.scheduled_date,
    scheduled_time: data.scheduled_time || null,
    location: data.location || null,
    created_by: user.id,
    team_members: data.team_members,
  }).select()

  if (error) return { error: error.message }
  revalidatePath('/schedules')
  revalidatePath('/dashboard')
  return { ok: true, id: result?.[0]?.id }
}

export async function updateSchedule(id: string, data: Partial<ScheduleInput>) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const updates: Record<string, any> = {}
  if (data.title !== undefined) updates.title = data.title
  if (data.type !== undefined) updates.type = data.type
  if (data.quote_id !== undefined) updates.quote_id = data.quote_id || null
  if (data.solicitation_id !== undefined) updates.solicitation_id = data.solicitation_id || null
  if (data.partner_id !== undefined) updates.partner_id = data.partner_id || null
  if (data.scheduled_date !== undefined) updates.scheduled_date = data.scheduled_date
  if (data.scheduled_time !== undefined) updates.scheduled_time = data.scheduled_time || null
  if (data.location !== undefined) updates.location = data.location || null
  if (data.team_members !== undefined) updates.team_members = data.team_members

  const { error } = await createAdminClient().from('schedules').update(updates).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/schedules')
  revalidatePath('/dashboard')
  return { ok: true }
}

// Reuniões e visitas são visíveis a todos; follow-ups e lembretes (mais
// pessoais por natureza) só para quem criou ou participa.
const PRIVATE_TYPES = ['follow_up', 'lembrete']
function filterFollowups(schedules: any[], userId?: string) {
  if (!userId) return schedules
  return schedules.filter((s: any) =>
    !PRIVATE_TYPES.includes(s.type) ||
    s.created_by === userId ||
    (s.team_members ?? []).includes(userId)
  )
}

export async function getSchedules(startDate?: string, endDate?: string) {
  const { data: { user } } = await createClient().auth.getUser()
  let query = createAdminClient().from('schedules').select('*').order('scheduled_date', { ascending: true }).order('scheduled_time', { ascending: true })

  if (startDate && endDate) {
    query = query.gte('scheduled_date', startDate).lte('scheduled_date', endDate)
  }

  const { data } = await query
  return enrichSchedules(filterFollowups(data ?? [], user?.id))
}

export async function getSchedulesByDate(date: string) {
  const { data: { user } } = await createClient().auth.getUser()
  const { data } = await createAdminClient()
    .from('schedules')
    .select('*')
    .eq('scheduled_date', date)
    .order('scheduled_time', { ascending: true })
  return enrichSchedules(filterFollowups(data ?? [], user?.id))
}

export async function getSchedulesByQuote(quoteId: string) {
  const { data: { user } } = await createClient().auth.getUser()
  const { data } = await createAdminClient()
    .from('schedules')
    .select('*')
    .eq('quote_id', quoteId)
    .order('scheduled_date', { ascending: true })
    .order('scheduled_time', { ascending: true })
  return enrichSchedules(filterFollowups(data ?? [], user?.id))
}

export async function getSchedulesBySolicitation(solicitationId: string) {
  const { data: { user } } = await createClient().auth.getUser()
  const { data } = await createAdminClient()
    .from('schedules')
    .select('*')
    .eq('solicitation_id', solicitationId)
    .order('scheduled_date', { ascending: true })
    .order('scheduled_time', { ascending: true })
  return enrichSchedules(filterFollowups(data ?? [], user?.id))
}

export async function deleteSchedule(id: string) {
  const { error } = await createAdminClient().from('schedules').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/schedules')
  revalidatePath('/dashboard')
  return { ok: true }
}

// ═══════════════════════════════════════════════════════════════════════════
// TASKS
// ═══════════════════════════════════════════════════════════════════════════

// Segunda 00:00 → próxima segunda 00:00 (exclusivo), no fuso de Brasília.
// Brasil não tem mais horário de verão desde 2019, então o offset -03:00 é
// fixo e seguro de usar aqui.
function weekBoundsBR(weekOffset: number) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  }).formatToParts(new Date())
  const y = Number(parts.find(p => p.type === 'year')!.value)
  const m = Number(parts.find(p => p.type === 'month')!.value)
  const d = Number(parts.find(p => p.type === 'day')!.value)
  const wd = parts.find(p => p.type === 'weekday')!.value
  const dowMap: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }
  const todayMidnightUTC = new Date(Date.UTC(y, m - 1, d, 3, 0, 0)) // 00:00 em SP == 03:00 UTC
  const monday = new Date(todayMidnightUTC)
  monday.setUTCDate(monday.getUTCDate() - ((dowMap[wd] ?? 1) - 1) + weekOffset * 7)
  const nextMonday = new Date(monday)
  nextMonday.setUTCDate(monday.getUTCDate() + 7)
  return { startISO: monday.toISOString(), endISO: nextMonday.toISOString() }
}

// Junta tarefas com dados de orçamento (number/client_name), usado por várias
// das funções de listagem de tarefas abaixo.
async function attachQuoteInfo(tasks: any[], client: ReturnType<typeof createAdminClient>) {
  if (tasks.length === 0) return []
  const quoteIds = Array.from(new Set(tasks.map((t: any) => t.quote_id).filter(Boolean)))
  let quotesMap: Record<string, any> = {}
  if (quoteIds.length > 0) {
    const { data: quotes } = await client.from('quotes_full').select('id, number, client_name').in('id', quoteIds)
    if (quotes) quotesMap = Object.fromEntries(quotes.map((q: any) => [q.id, q]))
  }
  // Quem atribuiu a tarefa, quando não foi a própria pessoa
  const creatorIds = Array.from(new Set(tasks.filter((t: any) => t.created_by && t.created_by !== t.user_id).map((t: any) => t.created_by)))
  let creators: Record<string, any> = {}
  if (creatorIds.length > 0) {
    const { data: us } = await client.from('users').select('id, name, avatar_color, avatar_url').in('id', creatorIds)
    if (us) creators = Object.fromEntries(us.map((u: any) => [u.id, u]))
  }
  return tasks.map((t: any) => ({
    ...t,
    quote: t.quote_id ? (quotesMap[t.quote_id] ?? null) : null,
    assigned_by: t.created_by && t.created_by !== t.user_id ? (creators[t.created_by] ?? null) : null,
  }))
}

// Tarefas de um usuário pra exibição em "semana": ativas (todo/doing/paused)
// sempre inteiras — poucas o suficiente pra nunca chegar perto do limite de
// 1000 linhas do Supabase — mais concluídas só da semana pedida (weekOffset
// 0 = semana atual, -1 = semana passada, etc). Ver getMyDoneTasksWeek pra
// buscar só as concluídas de uma semana específica, sem recarregar as ativas.
export async function getMyTasksWeek(weekOffset: number = 0) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const { startISO, endISO } = weekBoundsBR(weekOffset)

  const [{ data: active }, { data: doneWeek }] = await Promise.all([
    supabase.from('tasks').select('*, subtasks(id, title, done)')
      .eq('user_id', user.id).neq('status', 'done')
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false }),
    supabase.from('tasks').select('*, subtasks(id, title, done)')
      .eq('user_id', user.id).eq('status', 'done')
      .gte('completed_at', startISO).lt('completed_at', endISO)
      .order('completed_at', { ascending: false }),
  ])

  return attachQuoteInfo([...(active ?? []), ...(doneWeek ?? [])], createAdminClient())
}

export async function getMyDoneTasksWeek(weekOffset: number = 0) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const { startISO, endISO } = weekBoundsBR(weekOffset)

  const { data } = await supabase.from('tasks').select('*, subtasks(id, title, done)')
    .eq('user_id', user.id).eq('status', 'done')
    .gte('completed_at', startISO).lt('completed_at', endISO)
    .order('completed_at', { ascending: false })

  return attachQuoteInfo(data ?? [], createAdminClient())
}

// Mesma ideia, mas pra todo mundo (aba Equipe, só admin).
export async function getAllTasksWeek(weekOffset: number = 0) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const { data: me } = await supabase.from('users').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin') return []

  const admin = createAdminClient()
  const { startISO, endISO } = weekBoundsBR(weekOffset)

  const [{ data: active }, { data: doneWeek }] = await Promise.all([
    admin.from('tasks').select('*, subtasks(id, title, done)')
      .neq('status', 'done')
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false }),
    admin.from('tasks').select('*, subtasks(id, title, done)')
      .eq('status', 'done')
      .gte('completed_at', startISO).lt('completed_at', endISO)
      .order('completed_at', { ascending: false }),
  ])

  const tasks = [...(active ?? []), ...(doneWeek ?? [])]
  if (tasks.length === 0) return []

  const userIds = Array.from(new Set(tasks.map((t: any) => t.user_id).filter(Boolean)))
  const { data: usersData } = await admin.from('users').select('id, name, avatar_color, avatar_url').in('id', userIds)
  const usersMap = Object.fromEntries((usersData ?? []).map((u: any) => [u.id, u]))

  const withQuotes = await attachQuoteInfo(tasks, admin)
  return withQuotes.map((t: any) => ({ ...t, users: usersMap[t.user_id] ?? null }))
}

export async function getTeamDoneTasksWeek(weekOffset: number = 0) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const { data: me } = await supabase.from('users').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin') return []

  const admin = createAdminClient()
  const { startISO, endISO } = weekBoundsBR(weekOffset)

  const { data: doneWeek } = await admin.from('tasks').select('*, subtasks(id, title, done)')
    .eq('status', 'done')
    .gte('completed_at', startISO).lt('completed_at', endISO)
    .order('completed_at', { ascending: false })

  const tasks = doneWeek ?? []
  if (tasks.length === 0) return []

  const userIds = Array.from(new Set(tasks.map((t: any) => t.user_id).filter(Boolean)))
  const { data: usersData } = await admin.from('users').select('id, name, avatar_color, avatar_url').in('id', userIds)
  const usersMap = Object.fromEntries((usersData ?? []).map((u: any) => [u.id, u]))

  const withQuotes = await attachQuoteInfo(tasks, admin)
  return withQuotes.map((t: any) => ({ ...t, users: usersMap[t.user_id] ?? null }))
}

export async function getTasks(filter?: { status?: string; priority?: string }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []

  let query = supabase
    .from('tasks')
    .select('*, subtasks(id, title, done)')
    .eq('user_id', user.id)
    .order('due_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(3000) // rede de segurança contra o corte de 1000 linhas do PostgREST

  if (filter?.status) query = query.eq('status', filter.status)
  if (filter?.priority) query = query.eq('priority', filter.priority)

  const { data: tasks } = await query
  if (!tasks) return []

  // Enriquecer com info do orçamento
  const quoteIds = Array.from(new Set(tasks.map((t: any) => t.quote_id).filter(Boolean)))
  let quotesMap: Record<string, any> = {}
  if (quoteIds.length > 0) {
    const { data: quotes } = await createAdminClient()
      .from('quotes_full')
      .select('id, number, client_name')
      .in('id', quoteIds)
    if (quotes) quotesMap = Object.fromEntries(quotes.map((q: any) => [q.id, q]))
  }
  return tasks.map((t: any) => ({ ...t, quote: t.quote_id ? (quotesMap[t.quote_id] ?? null) : null }))
}

// Mesma query de getTasks, mas pra um usuário arbitrário — usado só pelo
// admin no modo "visualizar como colaborador".
export async function getTasksForUser(userId: string) {
  const admin = createAdminClient()
  const { data: tasks } = await admin
    .from('tasks')
    .select('*, subtasks(id, title, done)')
    .eq('user_id', userId)
    .order('due_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(3000)
  if (!tasks) return []

  const quoteIds = Array.from(new Set(tasks.map((t: any) => t.quote_id).filter(Boolean)))
  let quotesMap: Record<string, any> = {}
  if (quoteIds.length > 0) {
    const { data: quotes } = await admin.from('quotes_full').select('id, number, client_name').in('id', quoteIds)
    if (quotes) quotesMap = Object.fromEntries(quotes.map((q: any) => [q.id, q]))
  }
  return tasks.map((t: any) => ({ ...t, quote: t.quote_id ? (quotesMap[t.quote_id] ?? null) : null }))
}

export async function getQuotesList() {
  const { data } = await createAdminClient()
    .from('quotes_full')
    .select('id, number, client_name')
    .order('number', { ascending: false })
  return data ?? []
}

export async function getTasksBySolicitation(solicitationId: string) {
  const supabase = createClient()
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('tasks')
    .select('*, subtasks(id, title, done)')
    .eq('solicitation_id', solicitationId)
    .order('created_at', { ascending: false })
  if (error || !data || data.length === 0) return []
  const userIds = Array.from(new Set(data.map((t: any) => t.user_id).filter(Boolean)))
  let usersMap: Record<string, any> = {}
  if (userIds.length > 0) {
    const { data: users } = await supabase.from('users').select('id, name, avatar_color, avatar_url').in('id', userIds)
    if (users) usersMap = Object.fromEntries(users.map((u: any) => [u.id, u]))
  }
  return data.map((t: any) => ({ ...t, users: t.user_id ? (usersMap[t.user_id] ?? null) : null }))
}

export async function getTasksByQuote(quoteId: string) {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('tasks')
    .select('*, subtasks(id, title, done)')
    .eq('quote_id', quoteId)
    .order('created_at', { ascending: false })
  if (error) return []
  if (!data || data.length === 0) return []
  // Enriquecer com info do usuário
  const userIds = Array.from(new Set(data.map((t: any) => t.user_id).filter(Boolean)))
  let usersMap: Record<string, any> = {}
  if (userIds.length > 0) {
    const { data: users } = await supabase.from('users').select('id, name, avatar_color, avatar_url').in('id', userIds)
    if (users) usersMap = Object.fromEntries(users.map((u: any) => [u.id, u]))
  }
  return data.map((t: any) => ({ ...t, users: t.user_id ? (usersMap[t.user_id] ?? null) : null }))
}

export async function createTask(formData: {
  title: string
  description?: string
  priority: string
  status: string
  due_date?: string
  checklist?: { text: string; done: boolean }[]
  quote_id?: string | null
  solicitation_id?: string | null
  assignee_id?: string | null
}) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  // Qualquer usuário pode criar tarefa pra outra pessoa. A tarefa vai pra
  // lista de quem recebe (user_id) e guarda quem criou (created_by).
  const assignee = formData.assignee_id && formData.assignee_id !== user.id ? formData.assignee_id : user.id
  const forOther = assignee !== user.id
  const admin = createAdminClient()
  if (forOther) {
    const { data: target } = await admin.from('users').select('id').eq('id', assignee).eq('active', true).maybeSingle()
    if (!target) return { error: 'Essa pessoa não está ativa no sistema.' }
  }

  // Inserir na lista de outra pessoa passa pela RLS (auth.uid() = user_id), por isso vai pelo admin
  const db = forOther ? admin : supabase
  const { data, error } = await db.from('tasks').insert({
    user_id: assignee,
    created_by: user.id,
    title: formData.title,
    description: formData.description || null,
    priority: formData.priority,
    status: formData.status,
    due_date: formData.due_date,
    checklist: formData.checklist || [],
    quote_id: formData.quote_id || null,
    solicitation_id: formData.solicitation_id || null,
  }).select().single()

  if (error) return { error: error.message }
  revalidatePath('/dashboard/tasks')
  revalidatePath('/dashboard')
  return { ok: true, data }
}

/** Tarefas que o usuário criou para outras pessoas (abertas + concluídas nos últimos 30 dias). */
export async function getTasksAssignedByMe() {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return []
  const admin = createAdminClient()
  const since = new Date(Date.now() - 30 * 86400000).toISOString()
  const { data } = await admin.from('tasks')
    .select('*, subtasks(id, title, done)')
    .eq('created_by', user.id)
    .neq('user_id', user.id)
    .or(`status.neq.done,completed_at.gte.${since}`)
    .order('created_at', { ascending: false })
    .limit(500)
  const tasks = data ?? []
  const ids = Array.from(new Set(tasks.map((t: any) => t.user_id)))
  const { data: us } = ids.length
    ? await admin.from('users').select('id, name, avatar_color, avatar_url').in('id', ids)
    : { data: [] as any[] }
  const map = Object.fromEntries((us ?? []).map((u: any) => [u.id, u]))
  const withQuotes = await attachQuoteInfo(tasks, admin)
  return withQuotes.map((t: any) => ({ ...t, users: map[t.user_id] ?? null, assigned_by: null }))
}

async function getDbClient(taskId?: string) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return supabase
  const admin = createAdminClient()
  const { data: profile } = await admin.from('users').select('role').eq('id', user.id).single()
  if (profile?.role === 'admin') return admin
  // Quem criou a tarefa pra outra pessoa continua podendo mexer nela
  // (a RLS só libera o dono, user_id).
  if (taskId) {
    const { data: t } = await admin.from('tasks').select('created_by').eq('id', taskId).maybeSingle()
    if (t?.created_by === user.id) return admin
  }
  return supabase
}

/**
 * Troca quem vai fazer a tarefa. Pode: admin, o dono atual ou quem criou.
 * Quando alguém passa a tarefa pra outra pessoa, quem passou vira o
 * "atribuído por" (created_by) — assim ela aparece em "Atribuídas por mim".
 */
export async function reassignTask(taskId: string, newUserId: string) {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  const admin = createAdminClient()

  const [{ data: task }, { data: me }, { data: target }] = await Promise.all([
    admin.from('tasks').select('user_id, created_by').eq('id', taskId).maybeSingle(),
    admin.from('users').select('role').eq('id', user.id).maybeSingle(),
    admin.from('users').select('id, name, avatar_color, avatar_url').eq('id', newUserId).eq('active', true).maybeSingle(),
  ])
  if (!task) return { error: 'Tarefa não encontrada' }
  if (!target) return { error: 'Essa pessoa não está ativa no sistema.' }
  const allowed = me?.role === 'admin' || task.user_id === user.id || task.created_by === user.id
  if (!allowed) return { error: 'Sem permissão pra reatribuir essa tarefa.' }
  if (task.user_id === newUserId) return { ok: true, user: target }

  const created_by = newUserId === user.id ? (task.created_by ?? user.id) : user.id
  const { error } = await admin.from('tasks')
    .update({ user_id: newUserId, created_by, sort_order: 0, updated_at: new Date().toISOString() })
    .eq('id', taskId)
  if (error) return { error: error.message }

  revalidatePath('/dashboard/tasks')
  revalidatePath('/dashboard')
  return { ok: true, user: target, created_by }
}

async function taskIdOfSubtask(subtaskId: string) {
  const { data } = await createAdminClient().from('subtasks').select('task_id').eq('id', subtaskId).maybeSingle()
  return data?.task_id as string | undefined
}

export async function updateTask(id: string, formData: {
  title?: string
  description?: string
  priority?: string
  status?: string
  due_date?: string | null
  checklist?: { text: string; done: boolean }[]
  quote_id?: string | null
  solicitation_id?: string | null
  pinned_to_today?: boolean
}) {
  const db = await getDbClient(id)
  const extra: Record<string, unknown> = {}
  if (formData.status === 'done') extra.completed_at = new Date().toISOString()
  else if (formData.status) extra.completed_at = null
  const { error } = await db
    .from('tasks')
    .update({ ...formData, ...extra, updated_at: new Date().toISOString() })
    .eq('id', id)

  if (error) return { error: error.message }
  revalidatePath('/dashboard/tasks')
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function updateTaskStatus(id: string, status: string) {
  const db = await getDbClient(id)
  const completed_at = status === 'done' ? new Date().toISOString() : null

  const { error } = await db
    .from('tasks')
    .update({ status, completed_at, updated_at: new Date().toISOString() })
    .eq('id', id)

  if (error) {
    // Fallback: se a coluna completed_at ainda não existe no banco (migration não aplicada),
    // atualiza apenas o status para o checkbox continuar funcionando.
    if (error.code === '42703' || /completed_at/.test(error.message)) {
      const { error: fallbackError } = await db
        .from('tasks')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id)
      if (fallbackError) return { error: fallbackError.message }
      revalidatePath('/dashboard/tasks')
      revalidatePath('/dashboard')
      return { ok: true }
    }
    return { error: error.message }
  }

  if (status === 'done') {
    await db
      .from('subtasks')
      .update({ done: true, updated_at: new Date().toISOString() })
      .eq('task_id', id)
  }

  revalidatePath('/dashboard/tasks')
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function deleteTask(id: string) {
  const db = await getDbClient(id)
  const { error } = await db.from('tasks').delete().eq('id', id)

  if (error) return { error: error.message }
  revalidatePath('/dashboard/tasks')
  revalidatePath('/dashboard')
  return { ok: true }
}

// ── Subtarefas ─────────────────────────────────────────────────────────────

export async function getSubtasks(taskId: string) {
  const db = await getDbClient(taskId)
  const { data, error } = await db
    .from('subtasks')
    .select('*')
    .eq('task_id', taskId)
    .order('position', { ascending: true })
  if (error) return { error: error.message, data: [] }
  return { data: data || [] }
}

export async function createSubtask(taskId: string, title: string) {
  const db = await getDbClient(taskId)
  const { data: existing } = await db
    .from('subtasks')
    .select('position')
    .eq('task_id', taskId)
    .order('position', { ascending: false })
    .limit(1)
  const nextPosition = existing && existing.length > 0 ? existing[0].position + 1 : 0

  const { data, error } = await db
    .from('subtasks')
    .insert({ task_id: taskId, title: title.trim(), position: nextPosition })
    .select()
    .single()
  if (error) return { error: error.message }
  revalidatePath('/dashboard/tasks')
  return { data }
}

export async function updateSubtask(id: string, updates: { title?: string; done?: boolean }) {
  const db = await getDbClient(await taskIdOfSubtask(id))
  const { data, error } = await db
    .from('subtasks')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single()
  if (error) return { error: error.message }
  revalidatePath('/dashboard/tasks')
  return { data }
}

export async function reorderSubtasks(items: { id: string; position: number }[]) {
  const db = await getDbClient()
  await Promise.all(items.map(({ id, position }) =>
    db.from('subtasks').update({ position }).eq('id', id)
  ))
  return { ok: true }
}

export async function deleteSubtask(id: string) {
  const db = await getDbClient(await taskIdOfSubtask(id))
  const { error } = await db.from('subtasks').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/dashboard/tasks')
  return { ok: true }
}

export async function completeAllSubtasks(taskId: string) {
  const db = await getDbClient(taskId)
  const { error } = await db
    .from('subtasks')
    .update({ done: true, updated_at: new Date().toISOString() })
    .eq('task_id', taskId)
  if (error) return { error: error.message }
  return { ok: true }
}

export async function getCurrentUser() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const adminSupabase = createAdminClient()
  const { data: userData } = await adminSupabase
    .from('users')
    .select('id, email, name, role')
    .eq('id', user.id)
    .single()

  return userData
}

export async function createTaskForUser(userId: string, formData: {
  title: string
  description?: string
  priority: string
  status: string
  due_date?: string
}) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const { data: me } = await supabase.from('users').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin') return { error: 'Sem permissão' }

  const adminSupabase = createAdminClient()
  const { error } = await adminSupabase.from('tasks').insert({
    user_id: userId,
    title: formData.title,
    description: formData.description || null,
    priority: formData.priority,
    status: formData.status,
    due_date: formData.due_date || null,
    checklist: [],
  })

  if (error) return { error: error.message }
  return { ok: true }
}

export async function getAllTasks() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []

  // Verificar se é admin (usando cliente normal com RLS)
  const { data: me } = await supabase.from('users').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin') return []

  // Usar admin client para bypassar RLS e buscar tarefas de todos os usuários
  const adminSupabase = createAdminClient()

  // Sem .limit(), o PostgREST corta em 1000 linhas por padrão — com a tabela
  // já passando de ~2000 registros, e ordenando por due_date ascendente, esse
  // corte descartava justo as tarefas mais recentes (as de due_date mais
  // distante no futuro/hoje), fazendo tarefas novas "sumirem" da aba Equipe.
  const { data: tasks } = await adminSupabase
    .from('tasks')
    .select('*, subtasks(id, title, done)')
    .order('due_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(5000)

  if (!tasks || tasks.length === 0) return []

  // Buscar dados dos usuários (public.users tem name e avatar_color)
  const userIds = Array.from(new Set(tasks.map((t: any) => t.user_id).filter(Boolean)))
  const { data: usersData } = await adminSupabase
    .from('users')
    .select('id, name, avatar_color, avatar_url')
    .in('id', userIds)

  const usersMap = Object.fromEntries((usersData ?? []).map((u: any) => [u.id, u]))

  // Enriquecer com info do orçamento
  const quoteIds = Array.from(new Set(tasks.map((t: any) => t.quote_id).filter(Boolean)))
  let quotesMap: Record<string, any> = {}
  if (quoteIds.length > 0) {
    const { data: quotes } = await adminSupabase.from('quotes_full').select('id, number, client_name').in('id', quoteIds)
    if (quotes) quotesMap = Object.fromEntries(quotes.map((q: any) => [q.id, q]))
  }

  return tasks.map((t: any) => ({
    ...t,
    users: usersMap[t.user_id] ?? null,
    quote: t.quote_id ? (quotesMap[t.quote_id] ?? null) : null,
  }))
}

// ── Shipments (Expedição) ────────────────────────────────────

export async function createShipment(quoteId: string) {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('shipments')
    .insert({ quote_id: quoteId })
    .select()
    .single()
  if (error) throw new Error(error.message)
  return data
}

export async function getShipments() {
  const admin = createAdminClient()
  const { data: shipments, error } = await admin
    .from('shipments')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  if (!shipments || shipments.length === 0) return []

  // Enriquecer com dados do orçamento (quotes_full tem client_name e owners)
  const quoteIds = shipments.map((s: any) => s.quote_id).filter(Boolean)
  const { data: quotes } = await admin
    .from('quotes_full')
    .select('id, number, quoted_value, final_value, client_name, architect_name, owners')
    .in('id', quoteIds)
  const quotesMap = Object.fromEntries((quotes ?? []).map((q: any) => [q.id, q]))

  // avatar_url dos responsáveis
  const ownerIds = Array.from(new Set(
    (quotes ?? []).flatMap((q: any) => (q.owners ?? []).map((o: any) => o.user_id)).filter(Boolean)
  ))
  const { data: ownerUsers } = ownerIds.length
    ? await admin.from('users').select('id, avatar_url').in('id', ownerIds)
    : { data: [] }
  const avatarMap = new Map((ownerUsers ?? []).map((u: any) => [u.id, u.avatar_url]))

  return shipments.map((s: any) => {
    const q = quotesMap[s.quote_id] ?? {}
    const owners = (q.owners ?? []).map((o: any) => ({ ...o, avatar_url: avatarMap.get(o.user_id) ?? null }))
    const primary = owners.find((o: any) => o.role === 'primary') ?? owners[0] ?? null
    return {
      ...s,
      quote_number: q.number,
      quoted_value: q.final_value ?? q.quoted_value,
      client_name: q.client_name ?? '—',
      architect_name: q.architect_name ?? null,
      owners,
      owner: primary,
    }
  })
}

export async function getShipmentQuoteData(quoteId: string) {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('quotes_full')
    .select('id, number, quoted_value, final_value, client_name')
    .eq('id', quoteId)
    .single()
  if (error) return null
  return data
}

export async function getShipmentById(id: string) {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('shipments')
    .select('*')
    .eq('id', id)
    .single()
  if (error) throw new Error(error.message)
  return data
}

export async function updateShipment(
  id: string,
  updates: {
    delivery_type?: 'delivery' | 'pickup'
    delivery_date?: string
    separation_status?: 'queued' | 'in_progress' | 'completed' | 'awaiting_material' | 'delivered'
    priority?: 'low' | 'mid' | 'high'
    drive_link?: string | null
  }
) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Não autenticado')

  const { data, error } = await createAdminClient()
    .from('shipments')
    .update({ ...updates, updated_by: user.id, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single()
  if (error) throw new Error(error.message)
  revalidatePath('/shipping')
  return data
}

export async function completeShipment(id: string) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Não autenticado')

  const { data, error } = await createAdminClient()
    .from('shipments')
    .update({
      is_completed: true,
      completed_at: new Date().toISOString(),
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single()
  if (error) throw new Error(error.message)
  revalidatePath('/shipping')
  return data
}

export async function uploadMaterialFile(shipmentId: string, file: File) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Não autenticado')

  const fileName = `${shipmentId}/${Date.now()}_${file.name}`
  const { data: uploadData, error: uploadError } = await supabase.storage
    .from('shipments')
    .upload(fileName, file)
  if (uploadError) throw new Error(uploadError.message)

  const { data: publicUrl } = supabase.storage.from('shipments').getPublicUrl(fileName)

  // Atualizar array de arquivos no shipment
  const { data: shipment, error: fetchError } = await supabase
    .from('shipments')
    .select('material_files')
    .eq('id', shipmentId)
    .single()
  if (fetchError) throw new Error(fetchError.message)

  const newFiles = [
    ...(shipment?.material_files || []),
    { name: file.name, url: publicUrl.publicUrl }
  ]
  const { error: updateError } = await supabase
    .from('shipments')
    .update({ material_files: newFiles })
    .eq('id', shipmentId)
  if (updateError) throw new Error(updateError.message)

  revalidatePath('/shipping')
  return publicUrl.publicUrl
}

export async function deleteMaterialFile(shipmentId: string, fileUrl: string) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Não autenticado')

  // Extract file path from URL
  const fileName = fileUrl.split('/').slice(-2).join('/')

  // Delete from storage
  const { error: deleteError } = await supabase.storage
    .from('shipments')
    .remove([fileName])
  if (deleteError) throw new Error(deleteError.message)

  // Update shipment
  const { data: shipment, error: fetchError } = await supabase
    .from('shipments')
    .select('material_files')
    .eq('id', shipmentId)
    .single()
  if (fetchError) throw new Error(fetchError.message)

  const newFiles = (shipment?.material_files || []).filter(
    (f: any) => f.url !== fileUrl
  )
  const { error: updateError } = await supabase
    .from('shipments')
    .update({ material_files: newFiles })
    .eq('id', shipmentId)
  if (updateError) throw new Error(updateError.message)

  revalidatePath('/shipping')
  return { ok: true }
}
// ── Commissions ───────────────────────────────────────────────────────────────

export async function getCommissions(year: number, month: number) {
  const admin = createAdminClient()
  const start = `${year}-${String(month).padStart(2,'0')}-01`
  const end = new Date(year, month, 0).toISOString().split('T')[0]

  // Auto-mark overdue
  const today = new Date().toISOString().split('T')[0]
  await admin.from('commissions').update({ status: 'overdue' })
    .eq('status', 'scheduled').lt('due_date', today)

  const { data, error } = await admin
    .from('commissions')
    .select('*, contact:contacts(*), quote:quotes(number, quoted_value, client:contacts!quotes_client_id_fkey(name))')
    .gte('due_date', start)
    .lte('due_date', end)
    .order('due_date')
  if (error) return []
  // Exclui comissões de parceiros que são colaboradores vinculados (projetistas) —
  // essas aparecem no painel de comissões do colaborador, evitando duplicidade.
  return (data ?? []).filter((c: any) => !c.contact?.linked_user_id)
}

export async function updateCommissionStatus(id: string, status: 'scheduled' | 'paid' | 'overdue') {
  const admin = createAdminClient()
  const updates: Record<string, unknown> = { status }
  if (status === 'paid') updates.paid_at = new Date().toISOString()
  const { error } = await admin.from('commissions').update(updates).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/partners/commissions')
  return { ok: true }
}

export async function getContactSalesTotal(contactId: string, year?: number, month?: number) {
  const admin = createAdminClient()
  let q = admin
    .from('commissions')
    .select('quote_value, amount, due_date, status, quote:quotes(number)')
    .eq('contact_id', contactId)
  if (year && month) {
    const start = `${year}-${String(month).padStart(2,'0')}-01`
    const end = new Date(year, month, 0).toISOString().split('T')[0]
    q = q.gte('due_date', start).lte('due_date', end)
  }
  const { data } = await q.order('due_date', { ascending: false })
  return data ?? []
}

export async function getContactOpenQuotes(contactId: string, contactName?: string) {
  const admin = createAdminClient()
  // Busca pelo FK architect_id OU pelo nome (para orçamentos com nome textual)
  const filter = contactName
    ? `architect_id.eq.${contactId},architect_name.ilike.%${contactName}%`
    : `architect_id.eq.${contactId}`
  const { data } = await admin
    .from('quotes_full')
    .select('id, number, client_name, quoted_value, status, temperature, created_at, architect_id, architect_name')
    .or(filter)
    .neq('status', 'done')
    .order('created_at', { ascending: false })
  // Em aberto = ainda não concluído (status != done) e negociação não fechada/perdida
  const open = (data ?? []).filter(q => !['closed', 'lost'].includes(q.temperature ?? ''))
  return open.map(({ architect_id: _a, architect_name: _b, temperature: _t, ...rest }) => rest)
}

// Todos os orçamentos de um parceiro (para o modal de visualização)
export async function getContactAllQuotes(contactId: string, contactName?: string) {
  const admin = createAdminClient()
  const filter = contactName
    ? `architect_id.eq.${contactId},architect_name.ilike.%${contactName}%`
    : `architect_id.eq.${contactId}`
  const { data } = await admin
    .from('quotes_full')
    .select('id, number, client_name, quoted_value, final_value, status, temperature, created_at')
    .or(filter)
    .order('created_at', { ascending: false })
  return data ?? []
}

// Estatísticas agregadas por parceiro (valor em negociação e total)
export async function getPartnerQuoteStats() {
  const admin = createAdminClient()
  const { data } = await admin
    .from('quotes_full')
    .select('architect_id, architect_name, quoted_value, final_value, status, temperature')
  const byId: Record<string, any> = {}
  const byName: Record<string, any> = {}

  for (const q of data ?? []) {
    const isOpen = q.status !== 'done' && !['closed', 'lost'].includes(q.temperature ?? '')
    const isClosed = q.temperature === 'closed'
    const openVal = Number(q.quoted_value ?? 0)
    const closedVal = Number(q.final_value ?? q.quoted_value ?? 0)

    const bump = (bucket: Record<string, any>, key: string) => {
      if (!key) return
      const e = bucket[key] ?? (bucket[key] = { openValue: 0, openCount: 0, closedValue: 0, closedCount: 0, totalCount: 0 })
      e.totalCount += 1
      if (isOpen) { e.openValue += openVal; e.openCount += 1 }
      if (isClosed) { e.closedValue += closedVal; e.closedCount += 1 }
    }
    if (q.architect_id) bump(byId, q.architect_id)
    if (q.architect_name) bump(byName, String(q.architect_name).trim().toLowerCase())
  }
  return { byId, byName }
}

export async function debugContactQuotes(contactId: string) {
  const admin = createAdminClient()
  // Busca todos os orçamentos desse contato sem filtros, para diagnóstico
  const { data: byId } = await admin.from('quotes_full')
    .select('id, number, status, architect_id, architect_name').eq('architect_id', contactId).limit(5)
  const { data: contact } = await admin.from('contacts').select('id, name').eq('id', contactId).single()
  const { data: byName } = contact ? await admin.from('quotes_full')
    .select('id, number, status, architect_id, architect_name')
    .ilike('architect_name', `%${contact.name}%`).limit(5) : { data: [] }
  return { contact, byId, byName }
}

export async function getContactTotalSales(contactId: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('commissions')
    .select('quote_value, amount')
    .eq('contact_id', contactId)
  const totalSales = (data ?? []).reduce((s, r) => s + Number(r.quote_value ?? 0), 0)
  const totalCommissions = (data ?? []).reduce((s, r) => s + Number(r.amount ?? 0), 0)
  return { totalSales, totalCommissions, count: (data ?? []).length }
}

// ═══════════════════════════════════════════════════════════════════════════
// FINANCEIRO (admin)
// ═══════════════════════════════════════════════════════════════════════════

async function ensureAdmin() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' as const }
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return { error: 'Sem permissão' as const }
  return { userId: user.id }
}

export async function getFinanceEntries() {
  const auth = await ensureAdmin()
  if ('error' in auth) return []
  try {
    const { data } = await createAdminClient()
      .from('finance_entries')
      .select('*, purchase_invoice:purchase_invoice_id(id, numero_nota, fornecedor_nome)')
      .order('due_date', { ascending: true })
    return data ?? []
  } catch {
    return []
  }
}

export async function createFinanceEntry(data: {
  description: string
  type: 'payable' | 'receivable'
  category?: string | null
  counterparty?: string | null
  amount: number
  due_date: string
  notes?: string | null
  // parcelamento
  installments?: number       // qtd de parcelas (>=1)
  interval_days?: number      // intervalo entre parcelas (ex: 30)
  split_amount?: boolean      // true = divide o valor entre as parcelas; false = valor por parcela
}) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()

  const n = Math.max(1, Math.floor(data.installments ?? 1))
  const interval = Math.max(1, Math.floor(data.interval_days ?? 30))
  const groupId = n > 1 ? crypto.randomUUID() : null
  const perAmount = data.split_amount ? parseFloat((data.amount / n).toFixed(2)) : data.amount

  const base = new Date(data.due_date + 'T00:00:00')
  const rows = Array.from({ length: n }).map((_, i) => {
    const d = new Date(base)
    d.setDate(base.getDate() + i * interval)
    return {
      description: data.description,
      type: data.type,
      category: data.category || null,
      counterparty: data.counterparty || null,
      amount: perAmount,
      due_date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      status: 'pending',
      group_id: groupId,
      installment_number: n > 1 ? i + 1 : null,
      installments_total: n > 1 ? n : null,
      notes: data.notes || null,
      created_by: auth.userId,
    }
  })

  const { error } = await admin.from('finance_entries').insert(rows)
  if (error) return { error: error.message }
  revalidatePath('/finance')
  return { ok: true, count: rows.length }
}

export async function updateFinanceEntry(id: string, data: {
  description?: string
  type?: 'payable' | 'receivable'
  category?: string | null
  counterparty?: string | null
  amount?: number
  due_date?: string
  notes?: string | null
}) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient().from('finance_entries').update(data).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/finance')
  return { ok: true }
}

export async function setFinancePaid(id: string, paid: boolean, details?: {
  paidAt?: string
  paidAmount?: number
  interestAmount?: number
  fineAmount?: number
  discountAmount?: number
  accountId?: string | null
}) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const updates = paid
    ? {
        status: 'paid',
        paid_at: details?.paidAt || new Date().toISOString().split('T')[0],
        paid_amount: details?.paidAmount ?? null,
        interest_amount: details?.interestAmount ?? 0,
        fine_amount: details?.fineAmount ?? 0,
        discount_amount: details?.discountAmount ?? 0,
        account_id: details?.accountId ?? null,
      }
    : { status: 'pending', paid_at: null, paid_amount: null, interest_amount: 0, fine_amount: 0, discount_amount: 0, account_id: null }
  const { error } = await createAdminClient().from('finance_entries').update(updates).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/finance')
  return { ok: true }
}

export async function deleteFinanceEntry(id: string, group?: string | null) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const { error } = group
    ? await admin.from('finance_entries').delete().eq('group_id', group)
    : await admin.from('finance_entries').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/finance')
  return { ok: true }
}

export async function createFinanceEntriesFromInvoice(data: {
  invoiceId: string
  fornecedorNome: string
  descriptionPrefix: string
  duplicatas: { nDup: string; dVenc: string; vDup: number }[]
}) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()

  // não repete parcela que já virou conta (evita duplicar se o modal for aberto duas vezes)
  const { data: existing } = await admin.from('finance_entries').select('numero_duplicata').eq('purchase_invoice_id', data.invoiceId)
  const done = new Set((existing ?? []).map((e: any) => String(e.numero_duplicata ?? '')))
  const pendentes = data.duplicatas.filter(d => !done.has(String(d.nDup ?? '')) || !d.nDup)
  if (!pendentes.length) return { ok: true, count: 0 }

  const rows = pendentes.map(dup => ({
    description: data.descriptionPrefix,
    type: 'payable',
    counterparty: data.fornecedorNome,
    amount: dup.vDup,
    due_date: dup.dVenc,
    status: 'pending',
    purchase_invoice_id: data.invoiceId,
    numero_duplicata: dup.nDup,
    group_id: data.duplicatas.length > 1 ? data.invoiceId : null,
    installment_number: data.duplicatas.length > 1 ? data.duplicatas.indexOf(dup) + 1 : null,
    installments_total: data.duplicatas.length > 1 ? data.duplicatas.length : null,
    created_by: auth.userId,
  }))

  const { error } = await admin.from('finance_entries').insert(rows)
  if (error) return { error: error.message }
  revalidatePath('/finance')
  return { ok: true, count: rows.length }
}

// Boletos (duplicatas) de uma nota de entrada já salva, lidos do XML guardado no radar de NFs recebidas.
// Serve para gerar as contas a pagar de uma nota cujo modal de boletos não chegou a ser concluído.
export async function getInvoiceBoletos(invoiceId: string) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const { data: inv } = await admin.from('purchase_invoices').select('chave_nfe, numero_nota, fornecedor_nome').eq('id', invoiceId).maybeSingle()
  if (!inv) return { error: 'Nota não encontrada' }
  const [{ data: nfe }, { data: entries }] = await Promise.all([
    admin.from('nfe_received').select('xml_nfe').eq('chave_nfe', inv.chave_nfe).maybeSingle(),
    admin.from('finance_entries').select('numero_duplicata').eq('purchase_invoice_id', invoiceId),
  ])
  if (!nfe?.xml_nfe) return { error: 'O XML desta nota não está guardado. Abra-a em "NFs Recebidas" e busque o XML antes.' }
  const tag = (b: string, t: string) => b.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1] ?? ''
  const duplicatas = (String(nfe.xml_nfe).match(/<dup>[\s\S]*?<\/dup>/g) ?? [])
    .map(d => ({ nDup: tag(d, 'nDup'), dVenc: tag(d, 'dVenc').slice(0, 10), vDup: parseFloat(tag(d, 'vDup')) || 0 }))
    .filter(d => d.dVenc && d.vDup > 0)
  const done = new Set((entries ?? []).map((e: any) => String(e.numero_duplicata ?? '')))
  return {
    numeroNota: inv.numero_nota ?? '', fornecedorNome: inv.fornecedor_nome ?? '',
    duplicatas: duplicatas.filter(d => !done.has(d.nDup)), total: duplicatas.length, geradas: duplicatas.length - duplicatas.filter(d => !done.has(d.nDup)).length,
  }
}

// ── Saldos de contas ──
export async function getFinanceAccounts() {
  const { data } = await createAdminClient().from('finance_accounts').select('*').order('name')
  return data ?? []
}
export async function createFinanceAccount(name: string, balance: number = 0) {
  const trimmed = name.trim()
  if (!trimmed) return { error: 'Informe o nome da conta' }
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data, error } = await createAdminClient()
    .from('finance_accounts')
    .insert({ name: trimmed, balance, updated_by: user?.id ?? null })
    .select()
    .single()
  if (error) return { error: error.message }
  revalidatePath('/finance')
  return { ok: true, data }
}
export async function updateFinanceAccount(id: string, balance: number) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { error } = await createAdminClient()
    .from('finance_accounts')
    .update({ balance, updated_at: new Date().toISOString(), updated_by: user?.id ?? null })
    .eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/finance')
  return { ok: true }
}

// ── Fornecedores financeiros ──
export async function getFinanceSuppliers() {
  const { data } = await createAdminClient().from('finance_suppliers').select('*').order('name')
  return data ?? []
}
export async function createFinanceSupplier(name: string, supply_area?: string) {
  const { data, error } = await createAdminClient().from('finance_suppliers').insert({ name, supply_area: supply_area || null }).select().single()
  if (error) return { error: error.message }
  revalidatePath('/finance/suppliers')
  return { ok: true, data }
}
export async function updateFinanceSupplier(id: string, name: string, supply_area?: string) {
  const { error } = await createAdminClient().from('finance_suppliers').update({ name, supply_area: supply_area || null }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/finance/suppliers')
  return { ok: true }
}
export async function deleteFinanceSupplier(id: string) {
  const { error } = await createAdminClient().from('finance_suppliers').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/finance/suppliers')
  return { ok: true }
}

// ── Categorias financeiras ──
export async function getFinanceCategories() {
  const { data } = await createAdminClient().from('finance_categories').select('*').order('name')
  return data ?? []
}
export async function createFinanceCategory(name: string) {
  const { data, error } = await createAdminClient().from('finance_categories').insert({ name }).select().single()
  if (error) return { error: error.message }
  revalidatePath('/finance/categories')
  return { ok: true, data }
}
export async function updateFinanceCategory(id: string, name: string) {
  const { error } = await createAdminClient().from('finance_categories').update({ name }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/finance/categories')
  return { ok: true }
}
export async function deleteFinanceCategory(id: string) {
  const { error } = await createAdminClient().from('finance_categories').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/finance/categories')
  return { ok: true }
}

// ── Comissões dos colaboradores (1% das próprias vendas + 5% como projetista) ──
const SELLER_COMMISSION_PCT = 1 // % sobre as vendas que o próprio colaborador fechou

export async function getCommissionEarnings(year?: number, month?: number) {
  const admin = createAdminClient()
  const now = new Date()
  const y = year ?? now.getFullYear()
  const m = month ?? now.getMonth() + 1
  const mStart = `${y}-${String(m).padStart(2, '0')}-01`
  const mEnd = new Date(y, m, 0).toISOString().split('T')[0]

  const [contactsRes, quotesRes, usersRes, closedQuotesRes] = await Promise.all([
    admin.from('contacts').select('*').gt('commission_rate', 0),
    admin.from('quotes_full').select('id, number, architect_id, final_value, quoted_value, closed_at, temperature, client_name')
      .eq('temperature', 'closed').gte('closed_at', mStart).lte('closed_at', mEnd),
    admin.from('users').select('id, name, avatar_color, avatar_url, role').eq('active', true),
    admin.from('quotes_full')
      .select('id, number, client_name, final_value, quoted_value, closed_at, solicitation_id, owners:quote_owners(user_id)')
      .eq('temperature', 'closed').gte('closed_at', mStart).lte('closed_at', mEnd),
  ])

  const linkedContacts = (contactsRes.data ?? []).filter((c: any) => c.linked_user_id)
  const contactToUser = new Map(linkedContacts.map((c: any) => [c.id, c.linked_user_id]))
  const contactRate = new Map(linkedContacts.map((c: any) => [c.id, Number(c.commission_rate)]))

  // Se a comissão do orçamento foi dividida entre parceiros (quote_partners),
  // essa tabela tem uma linha por parceiro (incluindo o principal) com a taxa
  // que cada um ficou — precisa somar a comissão de TODOS eles, não só do
  // architect_id, senão o segundo parceiro (ex: quando a arquiteta entra
  // depois do projetista original) nunca aparece no total de ninguém.
  const closedQuoteIds = (quotesRes.data ?? []).map((q: any) => q.id).filter(Boolean)
  const { data: splitRows } = closedQuoteIds.length
    ? await admin.from('quote_partners').select('quote_id, contact_id, rate').in('quote_id', closedQuoteIds)
    : { data: [] as any[] }
  const splitsByQuote = new Map<string, { contact_id: string; rate: number }[]>()
  for (const s of splitRows ?? []) {
    const arr = splitsByQuote.get(s.quote_id) ?? []
    arr.push({ contact_id: s.contact_id, rate: Number(s.rate) })
    splitsByQuote.set(s.quote_id, arr)
  }

  // Build seller details per user from closed quotes
  const sellerDetailsMap: Record<string, any[]> = {}
  for (const q of closedQuotesRes.data ?? []) {
    const owners: string[] = (q.owners ?? []).map((o: any) => o.user_id).filter(Boolean)
    const numOwners = owners.length || 1
    const totalValue = Number(q.final_value ?? q.quoted_value ?? 0)
    const valuePerOwner = totalValue / numOwners
    for (const uid of owners) {
      if (!sellerDetailsMap[uid]) sellerDetailsMap[uid] = []
      sellerDetailsMap[uid].push({
        number: q.number,
        client_name: q.client_name,
        value: valuePerOwner,
        num_owners: numOwners,
        comm: parseFloat((valuePerOwner * SELLER_COMMISSION_PCT / 100).toFixed(2)),
        closed_at: q.closed_at,
        solicitation_id: (q as any).solicitation_id ?? null,
      })
    }
  }

  const result: Record<string, any> = {}
  for (const u of usersRes.data ?? []) {
    result[u.id] = { user: u, sellerSales: 0, sellerComm: 0, projetistaComm: 0, projetistaSales: [], sellerDetails: [], total: 0 }
  }

  // 1% das vendas próprias — usa sellerDetailsMap como fonte de verdade para
  // detalhes e totais, garantindo que todos os owners apareçam mesmo que a view
  // sales_by_month tenha inconsistências (ex: final_value null no momento do fetch).
  for (const [uid, details] of Object.entries(sellerDetailsMap)) {
    if (!result[uid]) continue
    const sales = details.reduce((s: number, d: any) => s + d.value, 0)
    result[uid].sellerSales = sales
    result[uid].sellerComm = parseFloat((sales * SELLER_COMMISSION_PCT / 100).toFixed(2))
    result[uid].sellerDetails = details
  }

  // 5% (taxa do parceiro) das vendas em que o colaborador foi o projetista — mês do fechamento
  for (const q of quotesRes.data ?? []) {
    const value = Number(q.final_value ?? q.quoted_value ?? 0)
    const splits = splitsByQuote.get(q.id)

    if (splits && splits.length > 0) {
      // Comissão dividida — soma a parte de cada parceiro com sua própria taxa
      for (const sp of splits) {
        const uid = contactToUser.get(sp.contact_id)
        if (!uid || !result[uid]) continue
        const comm = parseFloat((value * sp.rate / 100).toFixed(2))
        result[uid].projetistaComm += comm
        result[uid].projetistaSales.push({ number: q.number, client_name: q.client_name, value, rate: sp.rate, comm })
      }
    } else {
      // Parceiro único de sempre
      const uid = q.architect_id ? contactToUser.get(q.architect_id) : null
      if (!uid || !result[uid]) continue
      const rate = contactRate.get(q.architect_id) ?? 0
      const comm = parseFloat((value * rate / 100).toFixed(2))
      result[uid].projetistaComm += comm
      result[uid].projetistaSales.push({ number: q.number, client_name: q.client_name, value, rate, comm })
    }
  }

  for (const uid of Object.keys(result)) {
    const r = result[uid]
    r.projetistaComm = parseFloat(r.projetistaComm.toFixed(2))
    r.total = parseFloat((r.sellerComm + r.projetistaComm).toFixed(2))
  }

  // ids de usuários que são projetistas vinculados (p/ excluir da página de parceiros e evitar duplicidade)
  const projetistaUserIds = Array.from(new Set(linkedContacts.map((c: any) => c.linked_user_id)))
  const linkedContactIds = linkedContacts.map((c: any) => c.id)

  return { byUser: result, projetistaUserIds, linkedContactIds }
}

export async function setMonthlyGoal(userId: string | null, target: number, year?: number, month?: number) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const now = new Date()
  const { error } = await createAdminClient().from('monthly_goals').upsert({
    user_id: userId,
    year: year ?? now.getFullYear(),
    month: month ?? now.getMonth() + 1,
    target,
  }, { onConflict: 'user_id,year,month' })
  if (error) return { error: error.message }
  revalidatePath('/dashboard')
  revalidatePath('/admin')
  revalidatePath('/admin/goals')
  return { ok: true }
}

// ── Payroll (folha de pagamento) ─────────────────────────────────────────────

export async function getPayrollData(year: number, month: number) {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('payroll_data')
    .select('*')
    .eq('year', year)
    .eq('month', month)
  if (error) return []
  return data ?? []
}

export async function upsertPayrollEntry(entry: {
  user_id: string | null
  employee_name: string
  year: number
  month: number
  salary_base?: number
  total_proventos?: number
  total_descontos?: number
  liquido?: number
  fgts?: number
  vt_next_month?: number
  receipt_url?: string
  line_items?: { type: string; description: string; value: number }[]
}) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient()
    .from('payroll_data')
    .upsert(entry, { onConflict: 'user_id,year,month' })
  if (error) return { error: error.message }
  revalidatePath('/hr')
  return { ok: true }
}

export async function getPayrollMonthUpload(year: number, month: number) {
  const { data } = await createAdminClient()
    .from('payroll_month_uploads')
    .select('*')
    .eq('year', year)
    .eq('month', month)
    .single()
  return data ?? null
}

export async function savePayrollMonthUpload(year: number, month: number, fileUrl: string, fileName: string) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient()
    .from('payroll_month_uploads')
    .upsert({ year, month, file_url: fileUrl, file_name: fileName }, { onConflict: 'year,month' })
  if (error) return { error: error.message }
  revalidatePath('/hr')
  return { ok: true }
}

export async function deletePayrollMonthUpload(year: number, month: number) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient()
    .from('payroll_month_uploads')
    .delete()
    .eq('year', year)
    .eq('month', month)
  if (error) return { error: error.message }
  revalidatePath('/hr')
  return { ok: true }
}

export async function deletePayrollEntry(year: number, month: number, userId: string) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient()
    .from('payroll_data')
    .delete()
    .eq('year', year)
    .eq('month', month)
    .eq('user_id', userId)
  if (error) return { error: error.message }
  revalidatePath('/hr')
  return { ok: true }
}

export type ProposalFile = { id: string; proposal_id: string; attachment_id: string | null; file_name: string; value: number }

// Propostas do orçamento em ordem de cadastro (Proposta 01 = a primeira), cada uma com seus arquivos.
export async function getQuoteProposals(quoteId: string) {
  const supabase = createAdminClient()
  const { data } = await supabase
    .from('quote_proposals')
    .select('*, files:quote_proposal_files(id, proposal_id, attachment_id, file_name, value, created_at)')
    .eq('quote_id', quoteId)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
  return (data ?? []).map((p: any) => ({
    ...p,
    files: [...(p.files ?? [])].sort((x: any, y: any) => String(x.created_at).localeCompare(String(y.created_at))),
  }))
}

type ProposalFileInput = { attachmentId?: string | null; fileName: string; value: number }

// Com arquivos, o valor da proposta é a soma deles (o banco recalcula também).
export async function createQuoteProposal(quoteId: string, proposal: { value?: number; date?: string; info?: string; files?: ProposalFileInput[] }) {
  const supabase = createClient()
  const files = proposal.files ?? []
  const value = files.length ? files.reduce((s, f) => s + (Number(f.value) || 0), 0) : proposal.value
  if (!value || value <= 0) return { error: 'Informe o valor da proposta' }
  const { data, error } = await supabase
    .from('quote_proposals')
    .insert({ quote_id: quoteId, value, date: proposal.date || null, info: proposal.info || null })
    .select()
    .single()
  if (error) return { error: error.message }
  if (files.length) {
    const { error: fErr } = await supabase.from('quote_proposal_files').insert(
      files.map(f => ({ proposal_id: data.id, attachment_id: f.attachmentId ?? null, file_name: f.fileName, value: f.value || 0 })),
    )
    if (fErr) return { error: fErr.message }
  }
  revalidatePath(`/quotes/${quoteId}`)
  return { data }
}

export async function updateQuoteProposal(id: string, quoteId: string, proposal: { value?: number; date?: string; info?: string }) {
  const supabase = createClient()
  const patch: Record<string, unknown> = { date: proposal.date || null, info: proposal.info || null }
  // proposta com arquivos: o valor é a soma deles e não é editado direto
  const { count } = await supabase.from('quote_proposal_files').select('id', { count: 'exact', head: true }).eq('proposal_id', id)
  if (!count && proposal.value != null) patch.value = proposal.value
  const { error } = await supabase.from('quote_proposals').update(patch).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath(`/quotes/${quoteId}`)
  return {}
}

export async function deleteQuoteProposal(id: string, quoteId: string) {
  const supabase = createClient()
  const { error } = await supabase.from('quote_proposals').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath(`/quotes/${quoteId}`)
  return {}
}

// Adiciona um PDF (com o valor dele) a uma proposta existente; o total vira a soma.
export async function addProposalFile(proposalId: string, quoteId: string, file: ProposalFileInput) {
  const supabase = createClient()
  const { error } = await supabase.from('quote_proposal_files').insert({
    proposal_id: proposalId, attachment_id: file.attachmentId ?? null, file_name: file.fileName, value: file.value || 0,
  })
  if (error) return { error: error.message }
  revalidatePath(`/quotes/${quoteId}`)
  return {}
}

export async function updateProposalFileValue(fileId: string, quoteId: string, value: number) {
  const supabase = createClient()
  const { error } = await supabase.from('quote_proposal_files').update({ value }).eq('id', fileId)
  if (error) return { error: error.message }
  revalidatePath(`/quotes/${quoteId}`)
  return {}
}

// Tira o arquivo da proposta (o valor dele sai da soma). Não apaga o PDF em si.
export async function removeProposalFile(fileId: string, quoteId: string) {
  const supabase = createClient()
  const { error } = await supabase.from('quote_proposal_files').delete().eq('id', fileId)
  if (error) return { error: error.message }
  revalidatePath(`/quotes/${quoteId}`)
  return {}
}

export async function cancelSale(quoteId: string) {
  const supabase = createClient()
  // Reverte temperature para 'hot' (estava em negociação quente antes de fechar)
  // Nota: NÃO altera o status da quote — deixa como 'done', só reabre a negociação
  const { error: negErr } = await supabase
    .from('negotiations')
    .update({ temperature: 'hot', final_value: null, closed_at: null, payment_splits: [], payment_method: null })
    .eq('quote_id', quoteId)
  if (negErr) return { error: negErr.message }

  // Venda cancelada: remove as contas a receber ainda pendentes geradas pelos splits em aberto
  // (as já baixadas ficam como histórico de recebimento)
  const admin = createAdminClient()
  await admin.from('finance_entries').delete().eq('quote_id', quoteId).eq('type', 'receivable').eq('status', 'pending')

  revalidatePath(`/quotes/${quoteId}`)
  revalidatePath('/finance')
  revalidatePath('/dashboard')
  revalidatePath('/solicitacoes', 'layout')
  return {}
}

// ── Tasks: persistência de ordem e seção ────────────────────────────────────

export async function updateTasksOrder(updates: { id: string; sort_order: number }[]) {
  const admin = createAdminClient()
  await Promise.all(updates.map(u =>
    admin.from('tasks').update({ sort_order: u.sort_order }).eq('id', u.id)
  ))
  revalidatePath('/dashboard/tasks-v5')
}

export async function pinTaskToToday(id: string, pinned: boolean) {
  const admin = createAdminClient()
  await admin.from('tasks').update({ pinned_to_today: pinned }).eq('id', id)
  revalidatePath('/dashboard/tasks-v5')
}

// ── Notas de Entrada ───────────────────────────────────────────────────────────

export async function getPurchaseInvoices() {
  const { data } = await createAdminClient()
    .from('purchase_invoices')
    .select('*, purchase_invoice_items(count)')
    .order('created_at', { ascending: false })
  return data ?? []
}

export async function getPurchaseInvoice(id: string) {
  const { data } = await createAdminClient()
    .from('purchase_invoices')
    .select('*, purchase_invoice_items(*)')
    .eq('id', id)
    .single()
  return data ?? null
}

export async function upsertPurchaseInvoice(invoice: {
  chave_nfe: string
  numero_nota?: string
  fornecedor_nome?: string
  fornecedor_cnpj?: string
  data_emissao?: string
  comissao?: number
  lucro?: number
  maquininha?: number
}) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const { data, error } = await createAdminClient()
    .from('purchase_invoices')
    .upsert(invoice, { onConflict: 'chave_nfe' })
    .select()
    .single()
  if (error) return { error: error.message }
  revalidatePath('/purchases')
  return { data }
}

export async function savePurchaseInvoiceItems(invoiceId: string, items: {
  numero_item: number
  descricao: string
  ncm?: string
  codigo_produto?: string
  quantidade: number
  valor_total: number
  ipi_percent: number
  tipo_icms?: string
  valor_icms: number
  valor_fecoep: number
  aliquota_icms?: number
  aliquota_fecoep?: number
  mva_valor?: number
  custo_unitario?: number
  preco_credito?: number
  imposto_ant_percent?: number
}[]) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  await admin.from('purchase_invoice_items').delete().eq('invoice_id', invoiceId)
  const { error } = await admin.from('purchase_invoice_items').insert(
    items.map(i => ({ ...i, invoice_id: invoiceId }))
  )
  if (error) return { error: error.message }
  revalidatePath('/purchases')
  return { ok: true }
}

export async function deletePurchaseInvoice(id: string) {
  const auth = await ensureAdmin()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient()
    .from('purchase_invoices')
    .delete()
    .eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/purchases')
  return { ok: true }
}

// ── Marketing ───────────────────────────────────────────────────────────────

export async function getEditorialLines() {
  const { data } = await createAdminClient()
    .from('marketing_editorial_lines')
    .select('*')
    .order('name')
  return data ?? []
}

const EDITORIAL_PALETTE = ['#6366F1','#EC4899','#F59E0B','#10B981','#3B82F6','#8B5CF6','#EF4444','#14B8A6','#F97316','#A855F7','#0EA5E9','#84CC16']

export async function createEditorialLine(name: string, description?: string) {
  const trimmed = name.trim()
  if (!trimmed) return { error: 'Informe o nome da linha editorial' }
  const admin = createAdminClient()
  // Evita duplicar (case-insensitive)
  const { data: existing } = await admin
    .from('marketing_editorial_lines')
    .select('*')
    .ilike('name', trimmed)
    .maybeSingle()
  if (existing) return { ok: true, data: existing }
  // Cor automática rotativa pela quantidade já cadastrada
  const { count } = await admin.from('marketing_editorial_lines').select('*', { count: 'exact', head: true })
  const color = EDITORIAL_PALETTE[(count ?? 0) % EDITORIAL_PALETTE.length]
  const { data, error } = await admin
    .from('marketing_editorial_lines')
    .insert({ name: trimmed, description: description?.trim() || null, color })
    .select()
    .single()
  if (error) return { error: error.message }
  revalidatePath('/marketing')
  revalidatePath('/marketing/editorial')
  return { ok: true, data }
}

export async function updateEditorialLine(id: string, name: string, description?: string) {
  const trimmed = name.trim()
  if (!trimmed) return { error: 'Informe o nome da linha editorial' }
  const { error } = await createAdminClient()
    .from('marketing_editorial_lines')
    .update({ name: trimmed, description: description?.trim() || null })
    .eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/marketing')
  revalidatePath('/marketing/editorial')
  return { ok: true }
}

export async function deleteEditorialLine(id: string) {
  // posts com essa linha ficam com editorial_line_id = NULL (ON DELETE SET NULL)
  const { error } = await createAdminClient()
    .from('marketing_editorial_lines')
    .delete()
    .eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/marketing')
  revalidatePath('/marketing/editorial')
  return { ok: true }
}

export async function getMarketingPosts() {
  const { data } = await createAdminClient()
    .from('marketing_posts')
    .select('*, editorial_line:marketing_editorial_lines(id, name, color), participants:marketing_post_participants(user:users(id, name, avatar_color, avatar_url))')
    .order('post_date', { ascending: true })
  return (data ?? []).map((p: any) => ({
    ...p,
    editorial_line_name: p.editorial_line?.name ?? null,
    editorial_line_color: p.editorial_line?.color ?? null,
    participants: (p.participants ?? []).map((pp: any) => pp.user).filter(Boolean),
  }))
}

export async function getMarketingPostActivities(postId: string) {
  const { data } = await createAdminClient()
    .from('marketing_post_activities')
    .select('*, user:users(id, name, avatar_color, avatar_url)')
    .eq('post_id', postId)
    .order('created_at', { ascending: false })
  return data ?? []
}

async function logMarketingActivity(postId: string, description: string) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  await createAdminClient()
    .from('marketing_post_activities')
    .insert({ post_id: postId, user_id: user?.id ?? null, description })
}

type MarketingPostInput = {
  name: string
  type: string
  post_date?: string | null
  editorial_line_id?: string | null
  roteiro_url?: string | null
  creative_url?: string | null
  status?: string
  capture_date?: string | null
  participant_ids?: string[]
}

export async function createMarketingPost(input: MarketingPostInput) {
  if (!input.name?.trim()) return { error: 'Informe o nome da postagem' }
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('marketing_posts')
    .insert({
      name: input.name.trim(),
      type: input.type,
      post_date: input.post_date || null,
      editorial_line_id: input.editorial_line_id || null,
      roteiro_url: input.roteiro_url || null,
      creative_url: input.creative_url || null,
      status: input.status || 'scheduled',
      capture_date: input.capture_date || null,
      created_by: user?.id ?? null,
    })
    .select()
    .single()
  if (error) return { error: error.message }

  const ids = input.participant_ids ?? []
  if (ids.length > 0) {
    await admin.from('marketing_post_participants').insert(ids.map(uid => ({ post_id: data.id, user_id: uid })))
  }
  await logMarketingActivity(data.id, 'Postagem criada')
  revalidatePath('/marketing')
  return { ok: true, data }
}

export async function updateMarketingPost(id: string, input: MarketingPostInput) {
  if (!input.name?.trim()) return { error: 'Informe o nome da postagem' }
  const admin = createAdminClient()
  const { error } = await admin
    .from('marketing_posts')
    .update({
      name: input.name.trim(),
      type: input.type,
      post_date: input.post_date || null,
      editorial_line_id: input.editorial_line_id || null,
      roteiro_url: input.roteiro_url || null,
      creative_url: input.creative_url || null,
      status: input.status || 'scheduled',
      capture_date: input.capture_date || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) return { error: error.message }

  // Regrava participantes
  await admin.from('marketing_post_participants').delete().eq('post_id', id)
  const ids = input.participant_ids ?? []
  if (ids.length > 0) {
    await admin.from('marketing_post_participants').insert(ids.map(uid => ({ post_id: id, user_id: uid })))
  }
  await logMarketingActivity(id, '✏️ Postagem editada')
  revalidatePath('/marketing')
  return { ok: true }
}

export async function updateMarketingPostDate(id: string, postDate: string) {
  const admin = createAdminClient()
  const { error } = await admin
    .from('marketing_posts')
    .update({ post_date: postDate, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) return { error: error.message }
  await logMarketingActivity(id, `Data de postagem alterada para ${postDate.split('-').reverse().join('/')}`)
  revalidatePath('/marketing')
  return { ok: true }
}

export async function updateMarketingPostStatus(id: string, status: string) {
  const admin = createAdminClient()
  const { error } = await admin
    .from('marketing_posts')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) return { error: error.message }
  const label = status === 'posted' ? 'Postado' : 'Agendado'
  await logMarketingActivity(id, `Status alterado para ${label}`)
  revalidatePath('/marketing')
  return { ok: true }
}

export async function deleteMarketingPost(id: string) {
  const { error } = await createAdminClient().from('marketing_posts').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/marketing')
  return { ok: true }
}

// ── Usuários e papéis (controle de acesso por página) ──────────────────────
// Todas as mutations aqui checam admin explicitamente — a Sidebar só esconde
// links, quem realmente barra é isto + a policy "Only admins can manage roles".

async function requireAdmin() {
  const me = await getCurrentUser()
  if (!me || me.role !== 'admin') return null
  return me
}

export async function getRoles() {
  const admin = createAdminClient()
  const { data, error } = await admin.from('roles').select('*').order('name')
  if (error) return []
  return data
}

// Nomes de papéis que contam como "colaborador de verdade" (aparecem em
// rankings, metas etc.) — admin sempre conta, os demais dependem de
// roles.is_collaborator, configurável em /admin/users.
export async function getCollaboratorRoleNames(): Promise<string[]> {
  const admin = createAdminClient()
  const { data } = await admin.from('roles').select('name').or('is_admin.eq.true,is_collaborator.eq.true')
  return (data ?? []).map((r: any) => r.name)
}

export async function createRole(name: string, label: string, allowedPages: string[], isCollaborator: boolean) {
  if (!(await requireAdmin())) return { error: 'Sem permissão' }
  const key = name.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_')
  if (!key) return { error: 'Nome inválido' }
  const { error } = await createAdminClient().from('roles').insert({
    name: key, label: label.trim() || key, allowed_pages: allowedPages, is_collaborator: isCollaborator,
  })
  if (error) return { error: error.code === '23505' ? 'Já existe um papel com esse nome.' : error.message }
  revalidatePath('/admin/users')
  return { ok: true }
}

export async function updateRolePages(name: string, allowedPages: string[]) {
  if (!(await requireAdmin())) return { error: 'Sem permissão' }
  if (name === 'admin') return { error: 'O papel admin sempre tem acesso total.' }
  const { error } = await createAdminClient().from('roles').update({ allowed_pages: allowedPages }).eq('name', name)
  if (error) return { error: error.message }
  revalidatePath('/admin/users')
  return { ok: true }
}

export async function updateRoleCollaborator(name: string, isCollaborator: boolean) {
  if (!(await requireAdmin())) return { error: 'Sem permissão' }
  const { error } = await createAdminClient().from('roles').update({ is_collaborator: isCollaborator }).eq('name', name)
  if (error) return { error: error.message }
  revalidatePath('/admin/users')
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function deleteRole(name: string) {
  if (!(await requireAdmin())) return { error: 'Sem permissão' }
  if (['admin', 'seller', 'marketing', 'logistics'].includes(name)) {
    return { error: 'Papéis padrão do sistema não podem ser excluídos.' }
  }
  const admin = createAdminClient()
  const { count } = await admin.from('users').select('id', { count: 'exact', head: true }).eq('role', name)
  if ((count ?? 0) > 0) return { error: 'Existem usuários com esse papel. Mude o papel deles antes de excluir.' }
  const { error } = await admin.from('roles').delete().eq('name', name)
  if (error) return { error: error.message }
  revalidatePath('/admin/users')
  return { ok: true }
}

export async function getAllUsersForAdmin() {
  if (!(await requireAdmin())) return []
  const admin = createAdminClient()
  const { data } = await admin.from('users').select('*').order('name')
  return data ?? []
}

export async function createUserAccount(data: {
  name: string
  email: string
  password: string
  role: string
  is_projetista: boolean
}) {
  if (!(await requireAdmin())) return { error: 'Sem permissão' }
  if (!data.name.trim() || !data.email.trim() || data.password.length < 6) {
    return { error: 'Preencha nome, email e uma senha com pelo menos 6 caracteres.' }
  }
  const admin = createAdminClient()
  const email = data.email.trim()

  // Checa duplicidade antes de criar — evita duplo-clique/duplo-submit gerando
  // duas contas quase simultâneas pro mesmo email
  const { data: existing } = await admin.from('users').select('id').eq('email', email).maybeSingle()
  if (existing) return { error: 'Já existe um usuário com esse email.' }

  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email,
    password: data.password,
    email_confirm: true,
  })
  if (authError || !created.user) {
    return { error: /already.*register/i.test(authError?.message ?? '') ? 'Já existe um usuário com esse email.' : (authError?.message ?? 'Erro ao criar usuário') }
  }

  // O trigger on_auth_user_created (handle_new_user) já insere a linha em
  // public.users assim que o login é criado — com papel "seller" e nome
  // genérico por padrão. Por isso aqui é UPDATE, não INSERT (evita duplicate
  // key: a linha com esse id já existe nesse ponto).
  const colors = ['#185FA5', '#0F6E56', '#993C1D', '#993556', '#5F5E5A', '#854F0B']
  const { error: profileError } = await admin.from('users').update({
    name: data.name.trim(),
    role: data.role,
    is_projetista: data.is_projetista,
    avatar_color: colors[Math.floor(Math.random() * colors.length)],
    active: true,
  }).eq('id', created.user.id)
  if (profileError) {
    // Reverte a criação no Auth se o perfil falhar, pra não deixar login órfão sem registro
    await admin.auth.admin.deleteUser(created.user.id)
    return { error: profileError.message }
  }
  revalidatePath('/admin/users')
  return { ok: true }
}

export async function updateUserRole(userId: string, role: string) {
  if (!(await requireAdmin())) return { error: 'Sem permissão' }
  const { error } = await createAdminClient().from('users').update({ role }).eq('id', userId)
  if (error) return { error: error.message }
  revalidatePath('/admin/users')
  return { ok: true }
}

// Libera páginas para um usuário específico, além do que o papel dele já dá.
// Serve pra casos como "só a Jennifer vê o Metropolitano" sem abrir a página
// para todos os vendedores.
export async function updateUserExtraPages(userId: string, extraPages: string[]) {
  if (!(await requireAdmin())) return { error: 'Sem permissão' }
  const validas = PAGE_CATALOG.map(p => p.href)
  const limpo = Array.from(new Set(extraPages.filter(p => validas.includes(p))))
  const { error } = await createAdminClient().from('users').update({ extra_pages: limpo }).eq('id', userId)
  if (error) return { error: error.message }
  revalidatePath('/admin/users')
  return { ok: true }
}

export async function updateUserProjetista(userId: string, isProjetista: boolean) {
  if (!(await requireAdmin())) return { error: 'Sem permissão' }
  const { error } = await createAdminClient().from('users').update({ is_projetista: isProjetista }).eq('id', userId)
  if (error) return { error: error.message }
  revalidatePath('/admin/users')
  return { ok: true }
}

export async function updateUserActive(userId: string, active: boolean) {
  if (!(await requireAdmin())) return { error: 'Sem permissão' }
  const { error } = await createAdminClient().from('users').update({ active }).eq('id', userId)
  if (error) return { error: error.message }
  revalidatePath('/admin/users')
  return { ok: true }
}

export async function updateUserPixKey(userId: string, pixKey: string) {
  if (!(await requireAdmin())) return { error: 'Sem permissão' }
  const { error } = await createAdminClient().from('users').update({ pix_key: pixKey.trim() || null }).eq('id', userId)
  if (error) return { error: error.message }
  revalidatePath('/hr')
  revalidatePath('/admin/users')
  return { ok: true }
}

// ── Metropolitano: lançamento de pontuação dos especificadores ────────────────
// Uma venda pode ter mais de um especificador: o parceiro principal do orçamento
// (architect_id) e/ou os parceiros da divisão de comissão (quote_partners). Cada
// especificador recebe pontos próprios no Metropolitano, então a unidade de
// controle é o par (venda, especificador) — não a venda sozinha.
const METROPOLITANO_TYPES = ['architect', 'engineer', 'designer']

// Deixa o telefone no formato que o link do WhatsApp espera (só dígitos, com DDI).
// Os cadastros têm as duas formas: "82 99999-9999" e "+55 82 99999-9999".
// Devolve null quando não dá pra montar um número confiável, pra tela não
// oferecer um botão que abriria uma conversa errada.
function normalizarWhatsapp(telefone: string | null | undefined): string | null {
  if (!telefone) return null
  const d = telefone.replace(/\D/g, '')
  if (d.length === 12 || d.length === 13) return d.startsWith('55') ? d : null
  if (d.length === 10 || d.length === 11) return '55' + d
  return null
}


export interface MetropolitanoRow {
  quote_id: string
  contact_id: string
  numero: number
  cliente: string
  especificador: string
  especificador_tipo: string
  especificador_telefone: string | null
  valor: number
  data_venda: string | null
  lancado: boolean
  lancado_em: string | null
  lancado_por: string | null
  venda_cancelada: boolean
}

export async function getMetropolitanoLancamentos(): Promise<MetropolitanoRow[]> {
  const admin = createAdminClient()

  // Busca as vendas fechadas e também as já lançadas que possam ter saído de
  // "fechada" depois (venda cancelada/revertida) — essas não podem sumir sem aviso.
  const COLS = 'id, number, client_name, architect_id, temperature, closed_at, final_value, quoted_value'
  const [{ data: closedQuotes }, { data: partners }, { data: launches }] = await Promise.all([
    // Filtra no banco: buscar a tabela inteira sem filtro seria cortado em 1000
    // linhas pelo PostgREST sem avisar, escondendo vendas conforme a base cresce.
    admin.from('quotes_full').select(COLS).eq('temperature', 'closed'),
    admin.from('quote_partners').select('quote_id, contact_id'),
    admin.from('metropolitano_launches').select('quote_id, contact_id, launched_at, launched_by'),
  ])

  // Traz também os orçamentos já lançados que possam ter saído de "fechada"
  // (não vieram na busca acima, mas não podem sumir da tela).
  const idsLancados = Array.from(new Set((launches ?? []).map((l: any) => l.quote_id)))
  const idsFechados = new Set((closedQuotes ?? []).map((q: any) => q.id))
  const idsFaltando = idsLancados.filter(id => !idsFechados.has(id))
  const { data: extras } = idsFaltando.length
    ? await admin.from('quotes_full').select(COLS).in('id', idsFaltando)
    : { data: [] as any[] }
  const quotes = [...(closedQuotes ?? []), ...(extras ?? [])]

  const launchMap = new Map(
    (launches ?? []).map((l: any) => [`${l.quote_id}:${l.contact_id}`, l])
  )

  // Monta os pares (venda, especificador) sem duplicar quando o parceiro principal
  // também aparece na divisão de comissão.
  const pares = new Set<string>()
  const quoteById = new Map((quotes ?? []).map((q: any) => [q.id, q]))
  for (const q of quotes ?? []) {
    if (q.temperature === 'closed' && q.architect_id) pares.add(`${q.id}:${q.architect_id}`)
  }
  for (const p of partners ?? []) {
    const q = quoteById.get(p.quote_id)
    if (q?.temperature === 'closed') pares.add(`${p.quote_id}:${p.contact_id}`)
  }
  // Já lançados continuam na lista mesmo se a venda deixou de ser "fechada",
  // pra ninguém perder de vista uma pontuação lançada de venda que caiu.
  for (const key of Array.from(launchMap.keys())) pares.add(key)

  const contactIds = Array.from(new Set(Array.from(pares).map(k => k.split(':')[1])))
  const userIds = Array.from(new Set((launches ?? []).map((l: any) => l.launched_by).filter(Boolean)))
  const [{ data: contacts }, { data: users }] = await Promise.all([
    contactIds.length ? admin.from('contacts').select('id, name, type, phone').in('id', contactIds) : Promise.resolve({ data: [] as any[] }),
    userIds.length ? admin.from('users').select('id, name').in('id', userIds) : Promise.resolve({ data: [] as any[] }),
  ])
  const contactById = new Map((contacts ?? []).map((c: any) => [c.id, c]))
  const userById = new Map((users ?? []).map((u: any) => [u.id, u.name]))

  const rows: MetropolitanoRow[] = []
  for (const key of Array.from(pares)) {
    const [quoteId, contactId] = key.split(':')
    const q = quoteById.get(quoteId)
    const c = contactById.get(contactId)
    if (!q || !c) continue
    if (!METROPOLITANO_TYPES.includes(c.type)) continue // arquitetos, engenheiros e designers

    const l = launchMap.get(key)
    rows.push({
      quote_id: quoteId,
      contact_id: contactId,
      numero: q.number,
      cliente: q.client_name ?? '—',
      especificador: c.name,
      especificador_tipo: c.type,
      especificador_telefone: normalizarWhatsapp(c.phone),
      valor: Number(q.final_value ?? q.quoted_value ?? 0),
      data_venda: q.closed_at ?? null,
      lancado: !!l,
      lancado_em: l?.launched_at ?? null,
      lancado_por: l?.launched_by ? (userById.get(l.launched_by) ?? null) : null,
      venda_cancelada: q.temperature !== 'closed',
    })
  }

  // Mais recentes primeiro; vendas sem data de fechamento vão para o fim.
  rows.sort((a, b) => (b.data_venda ?? '').localeCompare(a.data_venda ?? ''))
  return rows
}

async function requireMetropolitanoAccess() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' as const }
  const admin = createAdminClient()
  const { data: profile } = await admin
    .from('users').select('id, role, extra_pages').eq('id', user.id).maybeSingle()
  if (!profile) return { error: 'Usuário não encontrado' as const }

  let liberado = profile.role === 'admin'
  if (!liberado) {
    // Mesma regra do requirePageAccess: papel OU liberação individual.
    const { data: role } = await admin.from('roles').select('allowed_pages').eq('name', profile.role).maybeSingle()
    const paginas = [...(role?.allowed_pages ?? []), ...(profile.extra_pages ?? [])]
    liberado = paginas.some((p: string) => p === '/metropolitano' || '/metropolitano'.startsWith(p + '/'))
  }
  if (!liberado) return { error: 'Sem permissão para lançar pontuação' as const }
  return { userId: profile.id }
}

export async function setMetropolitanoLancado(quoteId: string, contactId: string, lancado: boolean) {
  const auth = await requireMetropolitanoAccess()
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()

  if (lancado) {
    // onConflict evita erro se dois usuários marcarem a mesma linha ao mesmo tempo.
    const { error } = await admin.from('metropolitano_launches').upsert(
      { quote_id: quoteId, contact_id: contactId, launched_by: auth.userId, launched_at: new Date().toISOString() },
      { onConflict: 'quote_id,contact_id' }
    )
    if (error) return { error: error.message }
  } else {
    const { error } = await admin.from('metropolitano_launches')
      .delete().eq('quote_id', quoteId).eq('contact_id', contactId)
    if (error) return { error: error.message }
  }

  revalidatePath('/metropolitano')
  return { ok: true }
}

// ── Anexos de orçamento ───────────────────────────────────────────────────
// Arquivos anexados manualmente ficam no bucket privado `quote-attachments` +
// tabela `quote_attachments`. Os arquivos que chegaram pelo Robô WhatsApp
// continuam em `wa_attachments` (bucket `wa-attachments`) e são só listados
// aqui como leitura, vinculados por system_quote_id = número do orçamento.

const QUOTE_ATTACH_MAX_BYTES = 25 * 1024 * 1024 // 25 MB

export async function getQuoteAttachments(quoteId: string) {
  const admin = createAdminClient()

  const { data: quote } = await admin
    .from('quotes')
    .select('number, drive_link')
    .eq('id', quoteId)
    .maybeSingle()

  // Arquivos que ainda estão só no Supabase (Drive não conectado, upload que falhou…)
  const [{ data: manual }, { data: robotRows }] = await Promise.all([
    admin
      .from('quote_attachments')
      .select('id, file_name, mime_type, size_bytes, created_at, uploaded_by, users:uploaded_by(name)')
      .eq('quote_id', quoteId)
      .is('drive_file_id', null)
      .order('created_at', { ascending: true }),
    quote?.number != null
      ? admin
          .from('wa_attachments')
          .select('id, file_name, mime_type, size_bytes, detected_kind, created_at')
          .eq('system_quote_id', String(quote.number))
          .is('drive_file_id', null)
          .order('created_at', { ascending: true })
      : Promise.resolve({ data: [] as any[] }),
  ])

  // Espelho da pasta do Drive do orçamento
  let drive: any[] = []
  let driveError: string | null = null
  const folderId = folderIdFromLink(quote?.drive_link)
  if (folderId) {
    try {
      const files = await listFolderFiles(folderId)
      const ids = files.map((f) => f.id)
      const { data: fromBot } = ids.length
        ? await admin.from('wa_attachments').select('drive_file_id').in('drive_file_id', ids)
        : { data: [] as any[] }
      const botIds = new Set((fromBot ?? []).map((r: any) => r.drive_file_id))
      drive = files.map((f) => ({
        id: f.id,
        source: 'drive' as const,
        file_name: f.name,
        mime_type: f.isFolder ? 'folder' : f.mimeType,
        size_bytes: f.size,
        created_at: f.createdTime,
        in_drive: true,
        from_robot: botIds.has(f.id),
        is_folder: f.isFolder,
      }))
    } catch (e: any) {
      driveError = String(e?.message ?? e)
    }
  }

  return {
    drive,
    driveError,
    manual: (manual ?? []).map((a: any) => ({
      id: a.id,
      source: 'manual' as const,
      file_name: a.file_name,
      mime_type: a.mime_type,
      size_bytes: a.size_bytes,
      created_at: a.created_at,
      uploaded_by_name: a.users?.name ?? null,
    })),
    robot: (robotRows ?? []).map((a: any) => ({
      id: a.id,
      source: 'robot' as const,
      file_name: a.file_name,
      mime_type: a.mime_type,
      size_bytes: a.size_bytes,
      detected_kind: a.detected_kind,
      created_at: a.created_at,
    })),
  }
}

// O arquivo NÃO passa mais pelo servidor. Mandar o PDF dentro de uma server
// action esbarrava no limite de 1 MB do Next (e no teto de 4,5 MB de corpo de
// request da Vercel) — o envio simplesmente estourava antes de chegar no nosso
// código, derrubando a página. Agora o servidor só assina a URL de upload e o
// navegador manda o arquivo direto pro Storage, então os 25 MB da tela valem
// de verdade.
export async function createQuoteAttachmentUpload(input: {
  quoteId: string
  fileName: string
  sizeBytes: number
}): Promise<{ error?: string; path?: string; token?: string }> {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  if (!input.quoteId) return { error: 'Orçamento inválido' }
  if (!input.sizeBytes) return { error: 'Arquivo vazio' }
  if (input.sizeBytes > QUOTE_ATTACH_MAX_BYTES) return { error: 'Arquivo acima de 25 MB' }

  const safe = input.fileName.replace(/[^\w.\- ]+/g, '_').trim().slice(-120) || `arquivo-${Date.now()}`
  const storagePath = `${input.quoteId}/${Date.now()}_${safe}`

  const { data, error } = await createAdminClient().storage
    .from('quote-attachments')
    .createSignedUploadUrl(storagePath)
  if (error || !data) return { error: error?.message ?? 'Não foi possível preparar o envio' }

  return { path: data.path, token: data.token }
}

// Chamado depois que o navegador terminou de subir o arquivo — só grava a linha.
export async function confirmQuoteAttachment(input: {
  quoteId: string
  storagePath: string
  fileName: string
  mimeType?: string | null
  sizeBytes: number
}): Promise<{ error?: string; ok?: boolean; id?: string }> {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const admin = createAdminClient()
  const { data: inserted, error } = await admin.from('quote_attachments').insert({
    quote_id: input.quoteId,
    file_name: input.fileName,
    storage_path: input.storagePath,
    mime_type: input.mimeType || null,
    size_bytes: input.sizeBytes,
    uploaded_by: user.id,
  }).select('id').single()
  if (error) {
    // não deixa arquivo órfão no bucket se a linha não entrou
    await admin.storage.from('quote-attachments').remove([input.storagePath])
    return { error: error.message }
  }

  // Manda pro Drive (pasta do orçamento). Se falhar, o arquivo segue local e
  // aparece na lista; dá pra re-tentar em /bot-config.
  if (await isDriveConnected().catch(() => false)) {
    await syncQuoteFilesToDrive(input.quoteId).catch((e) => console.error('drive sync falhou', e))
  }

  revalidatePath(`/quotes/${input.quoteId}`)
  return { ok: true, id: inserted?.id as string | undefined }
}

export async function deleteQuoteAttachment(
  id: string,
  quoteId: string,
  source: 'manual' | 'robot' | 'drive' = 'manual',
) {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const admin = createAdminClient()

  if (source === 'drive') {
    // `id` pode ser o id do registro (lista da proposta) ou o id do arquivo no Drive.
    const [{ data: qa }, { data: wa }] = await Promise.all([
      admin.from('quote_attachments').select('drive_file_id').eq('id', id).maybeSingle(),
      admin.from('wa_attachments').select('drive_file_id').eq('id', id).maybeSingle(),
    ])
    const driveId = qa?.drive_file_id ?? wa?.drive_file_id ?? id
    try {
      await trashFile(driveId)
    } catch (e: any) {
      // arquivo que já não existe no Drive não deve impedir a remoção do registro
      if (!/\b404\b|not found|notFound/i.test(String(e?.message ?? e))) return { error: 'Não foi possível remover o arquivo do Drive. Tente de novo.' }
    }
    await admin.from('wa_attachments').delete().eq('drive_file_id', driveId)
    await admin.from('quote_attachments').delete().eq('drive_file_id', driveId)
    revalidatePath(`/quotes/${quoteId}`)
    return { ok: true }
  }

  if (source === 'robot') {
    const { data: row } = await admin
      .from('wa_attachments')
      .select('storage_path, drive_file_id, storage_deleted_at')
      .eq('id', id)
      .maybeSingle()
    if (row?.storage_path && !row.storage_deleted_at) {
      await admin.storage.from('wa-attachments').remove([row.storage_path])
    }
    if (row?.drive_file_id) {
      await trashFile(row.drive_file_id).catch((e) => console.error('drive trash falhou', e))
    }
    const { error } = await admin.from('wa_attachments').delete().eq('id', id)
    if (error) return { error: error.message }
    revalidatePath(`/quotes/${quoteId}`)
    return { ok: true }
  }

  const { data: row } = await admin
    .from('quote_attachments')
    .select('storage_path, drive_file_id')
    .eq('id', id)
    .maybeSingle()
  if (row?.storage_path) {
    await admin.storage.from('quote-attachments').remove([row.storage_path])
  }
  // Já sincronizado: a cópia do Drive também sai (senão fica órfã e duplica ao reenviar).
  if (row?.drive_file_id) {
    await trashFile(row.drive_file_id).catch((e) => console.error('drive trash falhou', e))
  }
  const { error } = await admin.from('quote_attachments').delete().eq('id', id)
  if (error) return { error: error.message }

  revalidatePath(`/quotes/${quoteId}`)
  return { ok: true }
}

// Todos os anexos manuais de um orçamento (incluindo os já sincronizados pro Drive).
// Usado na aba de proposta de valor para exibir, visualizar e excluir PDFs enviados.
export async function getAllQuoteAttachments(quoteId: string) {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return []
  const admin = createAdminClient()
  const { data } = await admin
    .from('quote_attachments')
    .select('id, file_name, mime_type, size_bytes, drive_file_id, storage_path, created_at')
    .eq('quote_id', quoteId)
    .order('created_at', { ascending: false })
  return (data ?? []).map((f: any) => ({
    id: f.id,
    file_name: f.file_name,
    mime_type: f.mime_type,
    size_bytes: f.size_bytes,
    drive_file_id: f.drive_file_id,
    storage_path: f.storage_path,
    source: f.drive_file_id ? 'drive' as const : 'manual' as const,
  }))
}

// URL assinada (5 min) pra um anexo — manual (quote-attachments) ou do robô
// (wa-attachments). mode 'view' abre no navegador (PDF/imagem renderizam);
// mode 'download' força baixar.
export async function getQuoteAttachmentUrl(
  id: string,
  source: 'manual' | 'robot' | 'drive',
  mode: 'view' | 'download' = 'view',
) {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  if (source === 'drive') {
    return {
      url: mode === 'download'
        ? `https://drive.google.com/uc?export=download&id=${id}`
        : `https://drive.google.com/file/d/${id}/view`,
    }
  }

  const admin = createAdminClient()
  const bucket = source === 'robot' ? 'wa-attachments' : 'quote-attachments'
  const table = source === 'robot' ? 'wa_attachments' : 'quote_attachments'

  const { data: att } = await admin
    .from(table)
    .select(source === 'robot' ? 'storage_path, file_name, drive_web_link, drive_file_id' : 'storage_path, file_name')
    .eq('id', id)
    .maybeSingle() as { data: any }
  if (source === 'robot' && att?.drive_file_id) {
    return {
      url: mode === 'download'
        ? `https://drive.google.com/uc?export=download&id=${att.drive_file_id}`
        : att.drive_web_link,
    }
  }
  if (!att?.storage_path) return { error: 'Anexo não encontrado' }

  const opts = mode === 'download' ? { download: att.file_name } : undefined
  const { data, error } = await admin.storage
    .from(bucket)
    .createSignedUrl(att.storage_path, 300, opts)
  if (error) return { error: error.message }
  return { url: data.signedUrl }
}
