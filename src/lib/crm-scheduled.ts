// Envio das mensagens agendadas (chamado pelo cron e pelo botão "Enviar agora").
import { createAdminClient } from '@/lib/supabase/admin'
import { sendMentionPush } from '@/lib/crm-push'

type Admin = ReturnType<typeof createAdminClient>

// Atrasou mais que isto (sistema fora do ar, por exemplo): não envia sozinho, para o cliente não
// receber fora de hora. A pessoa é avisada e decide.
const MAX_LATE_MS = 2 * 3600_000
const STUCK_MS = 5 * 60_000

async function fail(admin: Admin, row: any, error: string, notify = true) {
  await admin.from('crm_scheduled_messages').update({ status: 'failed', error: error.slice(0, 300) }).eq('id', row.id)
  if (!notify) return
  const { data: c } = await admin.from('crm_conversations').select('contact_name_cache, remote_jid, contacts(name)').eq('id', row.conversation_id).maybeSingle()
  const name = (c as any)?.contacts?.name ?? (c as any)?.contact_name_cache ?? String((c as any)?.remote_jid ?? '').split('@')[0]
  await sendMentionPush([row.acted_by_user_id ?? row.sender_user_id], {
    title: 'Mensagem agendada NÃO foi enviada', body: `${name}: ${error}`.slice(0, 180), icon: null,
    conversationId: row.conversation_id, mentionId: `agendada-${row.id}`,
  }).catch(() => {})
}

// Envia UMA mensagem. A troca pending/failed → sending garante que só um processo envia.
export async function sendScheduled(id: string, opts: { manual?: boolean } = {}): Promise<{ ok?: true; error?: string }> {
  const admin = createAdminClient()
  const { data: claimed } = await admin
    .from('crm_scheduled_messages')
    .update({ status: 'sending', claimed_at: new Date().toISOString(), error: null })
    .eq('id', id)
    .in('status', opts.manual ? ['pending', 'failed'] : ['pending'])
    .select('*')
  const row = claimed?.[0] as any
  if (!row) return { error: 'Esta mensagem já foi enviada ou cancelada' }

  if (!opts.manual && Date.now() - new Date(row.send_at).getTime() > MAX_LATE_MS) {
    const error = 'passou mais de 2 horas do horário marcado'
    await fail(admin, row, error)
    return { error }
  }
  const who = row.acted_by_user_id ?? row.sender_user_id
  const [{ data: user }, { data: blocked }] = await Promise.all([
    admin.from('users').select('active, crm_signature').eq('id', who).maybeSingle(),
    admin.from('crm_conversation_blocks').select('user_id').eq('conversation_id', row.conversation_id).eq('user_id', who).maybeSingle(),
  ])
  if (!user?.active || blocked) {
    const error = 'quem agendou não tem mais acesso a esta conversa'
    await fail(admin, row, error)
    return { error }
  }

  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-send-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-internal-call': '1' },
      signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({
        conversation_id: row.conversation_id,
        sender_user_id: row.sender_user_id,
        acted_by_user_id: row.acted_by_user_id,
        text: row.body,
        quoted_provider_id: row.quoted_provider_id,
        quoted_text: row.quoted_text,
        mentioned: row.mentioned ?? [],
        mention_all: !!row.mention_all,
        no_signature: user.crm_signature === false,
      }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || !body?.sent) {
      const error = String(body?.error ?? 'o WhatsApp não aceitou o envio')
      await fail(admin, row, error, !opts.manual)
      return { error }
    }
    await admin.from('crm_scheduled_messages')
      .update({ status: 'sent', sent_at: new Date().toISOString(), sent_message_id: body.message_id ?? null })
      .eq('id', row.id)
    return { ok: true }
  } catch {
    // sem resposta não dá para saber se saiu: não reenvia sozinho (evita mensagem em dobro)
    const error = 'sem resposta do envio; confira na conversa se a mensagem saiu'
    await fail(admin, row, error, !opts.manual)
    return { error }
  }
}

export async function dispatchDueScheduled(budgetMs = 45_000) {
  const admin = createAdminClient()
  const started = Date.now()
  const { data: stuck } = await admin
    .from('crm_scheduled_messages').select('*')
    .eq('status', 'sending').lt('claimed_at', new Date(Date.now() - STUCK_MS).toISOString())
  for (const row of stuck ?? []) await fail(admin, row, 'o envio foi interrompido; confira na conversa se a mensagem saiu')

  const { data: due, error } = await admin
    .from('crm_scheduled_messages').select('id')
    .eq('status', 'pending').lte('send_at', new Date().toISOString())
    .order('send_at', { ascending: true }).limit(30)
  if (error) return { error: error.message }
  let sent = 0
  let failed = 0
  for (const r of due ?? []) {
    if (Date.now() - started > budgetMs) break // o resto vai no minuto seguinte
    const res = await sendScheduled(r.id as string)
    if (res.ok) sent++; else failed++
  }
  return { sent, failed }
}
