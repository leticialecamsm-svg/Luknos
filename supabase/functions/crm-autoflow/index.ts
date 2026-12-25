import { createServiceClient } from './_shared/supabase.ts'
import { evolutionFetch } from './_shared/evolution.ts'
import { isInternalCall } from './_shared/internal.ts'
import type { SupabaseClient } from '@supabase/supabase-js'

// Atendimento automático de quem chega por anúncio: manda enquetes (região, tipo de obra, arquivos)
// e responde conforme os votos. Quem chama é o whatsapp-webhook (chamada interna):
//   { action: 'start', conversation_id, instance_id }                      -> 1ª mensagem vinda de anúncio
//   { action: 'vote', conversation_id, instance_id, poll_id, selected[] }  -> voto lido numa enquete

// deno-lint-ignore no-explicit-any
type Any = Record<string, any>

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ ok: false, error: 'method_not_allowed' }, 405)
  if (!isInternalCall(req)) return reply({ ok: false, error: 'unauthorized' }, 401)
  const body: Any = await req.json().catch(() => ({}))
  const db = createServiceClient()
  try {
    const result = body.action === 'vote' ? await onVote(db, body) : await onStart(db, body)
    return reply({ ok: true, ...result })
  } catch (e) {
    console.error('crm-autoflow erro', e)
    return reply({ ok: false, error: String((e as Error)?.message ?? e) })
  }
})

async function loadSettings(db: SupabaseClient) {
  const { data } = await db.from('crm_autoflow_settings').select('enabled, instance_id, config').eq('id', 1).maybeSingle()
  return data as { enabled: boolean; instance_id: string | null; config: Any } | null
}

async function onStart(db: SupabaseClient, b: Any) {
  const s = await loadSettings(db)
  if (!s?.enabled || !s.instance_id || s.instance_id !== b.instance_id) return { skipped: 'off_or_other_instance' }
  const ctx = await loadCtx(db, b.conversation_id, b.instance_id)
  if (!ctx) return { skipped: 'no_conversation' }
  // modo de teste: com números listados em config.only_numbers, só eles recebem o atendimento
  const only: string[] = Array.isArray(s.config.only_numbers) ? s.config.only_numbers : []
  const tail = (n: string) => n.replace(/\D/g, '').slice(-8)
  if (only.length && !only.some((n) => tail(n) === tail(ctx.number))) return { skipped: 'test_mode_other_number' }
  if (!b.has_ad && !only.length) return { skipped: 'not_from_ad' }
  const { data: session, error } = await db.from('crm_autoflow_sessions')
    .insert({ conversation_id: b.conversation_id, instance_id: b.instance_id, step: 'region' }).select('id').single()
  if (error) return { skipped: error.code === '23505' ? 'already_started' : error.message }
  const pollId = await sendPoll(db, ctx, s.config.region.question, s.config.region.options, false)
  await savePoll(db, session.id, 'region', pollId)
  return { started: true }
}

async function onVote(db: SupabaseClient, b: Any) {
  const selected: string[] = Array.isArray(b.selected) ? b.selected : []
  if (!selected.length) return { skipped: 'empty_vote' }
  const s = await loadSettings(db)
  if (!s?.enabled) return { skipped: 'off' }
  const { data: sess } = await db.from('crm_autoflow_sessions').select('*').eq('conversation_id', b.conversation_id).maybeSingle()
  if (!sess) return { skipped: 'no_session' }
  const cfg = s.config
  const now = new Date().toISOString()
  const answers: Any = { ...(sess.answers ?? {}) }
  const polls: Record<string, string> = { ...(answers._polls ?? {}) }

  // de qual etapa é a enquete votada (as antigas continuam valendo para atualizar a ficha)
  const pollStep = Object.keys(polls).find((k) => polls[k] === b.poll_id)
    ?? (sess.current_poll_id === b.poll_id ? (sess.step === 'done' ? 'files' : sess.step) : null)
  if (!pollStep) return { skipped: 'unknown_poll' }
  const value = pollStep === 'files' ? selected : selected[0]

  // etapa que já foi respondida (a pessoa mudou o voto): só atualiza a ficha, sem reenviar nada
  if (sess.step === 'done' || pollStep !== sess.step) {
    await db.from('crm_autoflow_sessions').update({ answers: { ...answers, [pollStep]: value }, updated_at: now }).eq('id', sess.id)
    return { updated: pollStep }
  }

  const next: Record<string, string> = { region: 'type', type: 'files', files: 'done' }
  answers[sess.step] = value
  // "reserva" a etapa antes de enviar, para um voto repetido não mandar tudo em dobro
  const { data: claimed } = await db.from('crm_autoflow_sessions')
    .update({ step: next[sess.step], answers, updated_at: now }).eq('id', sess.id).eq('step', sess.step).select('id')
  if (!claimed?.length) {
    // outro voto da mesma etapa chegou junto e já avançou: só guarda a escolha mais recente
    const { data: cur } = await db.from('crm_autoflow_sessions').select('answers').eq('id', sess.id).single()
    await db.from('crm_autoflow_sessions').update({ answers: { ...(cur?.answers ?? {}), [pollStep]: value }, updated_at: now }).eq('id', sess.id)
    return { updated: pollStep }
  }

  const ctx = await loadCtx(db, b.conversation_id, b.instance_id)
  if (!ctx) return { skipped: 'no_conversation' }
  let pollId: string | null = null
  if (sess.step === 'region') {
    const text = cfg.region.replies?.[selected[0]]
    if (text) await sendText(db, ctx, text)
    pollId = await sendPoll(db, ctx, cfg.type.question, cfg.type.options, false)
  } else if (sess.step === 'type') {
    pollId = await sendPoll(db, ctx, cfg.files.question, cfg.files.options, true)
  } else {
    if (cfg.final) await sendText(db, ctx, cfg.final)
    pollId = sess.current_poll_id // segue valendo para atualizar o que a pessoa marcar depois
  }
  await savePoll(db, sess.id, next[sess.step] === 'done' ? null : next[sess.step], pollId)
  return { step: next[sess.step] }
}

// guarda o id da enquete da etapa (para reconhecer votos de enquetes antigas) e a enquete atual
async function savePoll(db: SupabaseClient, sessionId: string, step: string | null, pollId: string | null) {
  const { data: cur } = await db.from('crm_autoflow_sessions').select('answers').eq('id', sessionId).single()
  const answers: Any = { ...(cur?.answers ?? {}) }
  if (step && pollId) answers._polls = { ...(answers._polls ?? {}), [step]: pollId }
  await db.from('crm_autoflow_sessions').update({ answers, current_poll_id: pollId }).eq('id', sessionId)
}

interface Ctx { instanceId: string; instanceName: string; conversationId: string; number: string }

async function loadCtx(db: SupabaseClient, conversationId: string, instanceId: string): Promise<Ctx | null> {
  const [{ data: conv }, { data: inst }] = await Promise.all([
    db.from('crm_conversations').select('remote_jid').eq('id', conversationId).maybeSingle(),
    db.from('crm_instances').select('instance_name').eq('id', instanceId).maybeSingle(),
  ])
  if (!conv?.remote_jid?.endsWith('@s.whatsapp.net') || !inst) return null
  return { instanceId, instanceName: inst.instance_name, conversationId, number: conv.remote_jid.split('@')[0] }
}

function b64(v: unknown): string | null {
  const o = v as Any
  const arr: number[] | null = Array.isArray(o?.data) ? o.data : (o && typeof o === 'object' ? Object.values(o) as number[] : null)
  if (!arr?.length) return null
  let s = ''
  for (const n of arr) s += String.fromCharCode(n)
  return btoa(s)
}

async function sendText(db: SupabaseClient, c: Ctx, text: string) {
  const r = await evolutionFetch(`/message/sendText/${encodeURIComponent(c.instanceName)}`, { method: 'POST', body: JSON.stringify({ number: c.number, text, delay: 1500 }) })
  const d: Any = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`sendText ${r.status}: ${JSON.stringify(d).slice(0, 200)}`)
  await recordOutbound(db, c, d?.key?.id ?? null, 'text', text)
}

async function sendPoll(db: SupabaseClient, c: Ctx, name: string, options: string[], multiple: boolean): Promise<string | null> {
  const r = await evolutionFetch(`/message/sendPoll/${encodeURIComponent(c.instanceName)}`, {
    method: 'POST',
    body: JSON.stringify({ number: c.number, name, selectableCount: multiple ? options.length : 1, values: options, delay: 1500 }),
  })
  const d: Any = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`sendPoll ${r.status}: ${JSON.stringify(d).slice(0, 200)}`)
  const id: string | null = d?.key?.id ?? null
  const secret = b64(d?.message?.messageContextInfo?.messageSecret)
  if (id && secret) {
    await db.from('crm_polls').upsert(
      { instance_id: c.instanceId, conversation_id: c.conversationId, provider_message_id: id, from_me: true, name, options, secret_b64: secret },
      { onConflict: 'instance_id,provider_message_id' },
    )
  } else console.warn('enquete enviada sem chave para decifrar votos', id)
  await recordOutbound(db, c, id, 'other', `📊 Enquete: ${name}`)
  return id
}

async function recordOutbound(db: SupabaseClient, c: Ctx, providerId: string | null, type: string, body: string) {
  const { error } = await db.from('crm_messages').insert({
    conversation_id: c.conversationId, direction: 'outbound', message_type: type, body, provider_message_id: providerId,
  })
  if (error && error.code !== '23505') console.warn('não gravou a mensagem enviada', error.message)
  await db.from('crm_conversations').update({ last_message_at: new Date().toISOString() }).eq('id', c.conversationId)
}
