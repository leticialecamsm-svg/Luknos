// crm-audio-export: entrega o arquivo de UM áudio do CRM, somente leitura, para transcrição.
// Autenticação própria: o SHA-256 do cabeçalho x-export-token precisa bater com TOKEN_SHA256.
// Não grava, não envia e não marca nada. Para desligar, apague a função no Supabase.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.43.4'

const TOKEN_SHA256 = '3655d7c355f8e4e8b10eab9ee0b8a4b21dae1915133134eb8dcccc704a954725'
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function authorized(req: Request): Promise<boolean> {
  const given = req.headers.get('x-export-token')
  if (!given) return false
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(given))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('') === TOKEN_SHA256
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (!(await authorized(req))) return json({ error: 'unauthorized' }, 401)
  const { id } = await req.json().catch(() => ({})) as { id?: string }
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'invalid_id' }, 400)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: m } = await db
    .from('crm_messages')
    .select('direction, provider_message_id, participant_jid, mime_type, crm_conversations!inner(remote_jid, crm_instances(instance_name))')
    .eq('id', id).eq('message_type', 'audio').is('deleted_at', null)
    .gte('created_at', new Date(Date.now() - 30 * 86400_000).toISOString())
    .maybeSingle() as { data: any }
  const conv = m?.crm_conversations
  if (!m?.provider_message_id || !conv?.crm_instances?.instance_name || conv.remote_jid.endsWith('@g.us')) {
    return json({ error: 'not_found' }, 404)
  }
  const key: Record<string, unknown> = { id: m.provider_message_id, remoteJid: conv.remote_jid, fromMe: m.direction === 'outbound' }
  if (m.participant_jid) key.participant = m.participant_jid
  const base = Deno.env.get('EVOLUTION_API_URL')!.replace(/\/$/, '')
  const res = await fetch(`${base}/chat/getBase64FromMediaMessage/${conv.crm_instances.instance_name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: Deno.env.get('EVOLUTION_API_KEY')! },
    body: JSON.stringify({ message: { key }, convertToMp4: false }),
  })
  if (!res.ok) return json({ error: `evolution_${res.status}` }, 502)
  const media = await res.json().catch(() => null) as { base64?: string; mimetype?: string } | null
  if (!media?.base64) return json({ error: 'sem_conteudo' }, 502)
  return json({ base64: media.base64, mimetype: media.mimetype ?? m.mime_type })
})
