import type { SupabaseClient } from '@supabase/supabase-js'

// Enquetes do WhatsApp. O voto chega CIFRADO: para ler a opção é preciso a chave da enquete
// (messageSecret, que vem na mensagem que criou a enquete) e os dois JIDs (quem criou e quem votou).
// Esquema do WhatsApp: HMAC-SHA256 em duas etapas -> chave AES-256-GCM; o conteúdo é um protobuf
// com o SHA-256 do nome de cada opção marcada.

// deno-lint-ignore no-explicit-any
type Any = Record<string, any>
const enc = new TextEncoder()

// Bytes vindos em base64, como objeto {"0":..,"1":..} ou como {type:'Buffer',data:[..]}.
export function toBytes(v: unknown): Uint8Array | null {
  if (!v) return null
  if (typeof v === 'string') {
    try { const bin = atob(v); return Uint8Array.from(bin, (c) => c.charCodeAt(0)) } catch { return null }
  }
  if (v instanceof Uint8Array) return v
  const o = v as Any
  if (Array.isArray(o.data)) return Uint8Array.from(o.data)
  if (typeof o === 'object' && '0' in o) return Uint8Array.from(Object.values(o) as number[])
  return null
}

function b64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data))
}

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function cat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

async function tryDecrypt(secret: Uint8Array, pollId: string, creator: string, voter: string, payload: Uint8Array, iv: Uint8Array): Promise<Uint8Array | null> {
  try {
    const sign = cat(enc.encode(pollId), enc.encode(creator), enc.encode(voter), enc.encode('Poll Vote'), new Uint8Array([1]))
    const key0 = await hmac(new Uint8Array(32), secret)
    const decKey = await hmac(key0, sign)
    const k = await crypto.subtle.importKey('raw', decKey, 'AES-GCM', false, ['decrypt'])
    const aad = enc.encode(`${pollId}\u0000${voter}`)
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, k, payload))
  } catch { return null }
}

// PollVoteMessage { repeated bytes selectedOptions = 1 }
function parseSelected(buf: Uint8Array): string[] {
  const out: string[] = []
  let i = 0
  while (i < buf.length) {
    const tag = buf[i++]
    if (tag !== 0x0a) break
    let len = 0, shift = 0
    while (i < buf.length) { const b = buf[i++]; len |= (b & 0x7f) << shift; if (!(b & 0x80)) break; shift += 7 }
    out.push([...buf.slice(i, i + len)].map((b) => b.toString(16).padStart(2, '0')).join(''))
    i += len
  }
  return out
}

const stripDevice = (jid: string) => jid.replace(/:\d+@/, '@')

// O mesmo número com e sem o 9 depois do DDD (o WhatsApp antigo usa o JID sem o 9).
function brVariants(digits: string): string[] {
  const out = new Set([digits])
  if (digits.startsWith('55') && digits.length === 13 && digits[4] === '9') out.add(digits.slice(0, 4) + digits.slice(5))
  if (digits.startsWith('55') && digits.length === 12) out.add(digits.slice(0, 4) + '9' + digits.slice(4))
  return [...out]
}

// Guarda a chave de uma enquete criada (por nós ou recebida), para decifrar os votos depois.
export async function storePoll(db: SupabaseClient, instanceId: string, conversationId: string, key: Any, data: Any) {
  const m: Any = data.message ?? {}
  const poll = m.pollCreationMessage ?? m.pollCreationMessageV2 ?? m.pollCreationMessageV3
  if (!poll || !key.id) return
  const secret = toBytes(m.messageContextInfo?.messageSecret ?? data.messageContextInfo?.messageSecret)
  if (!secret) { console.warn('enquete sem messageSecret', key.id); return }
  const options = (poll.options ?? []).map((o: Any) => String(o.optionName ?? '')).filter(Boolean)
  const { error } = await db.from('crm_polls').upsert(
    { instance_id: instanceId, conversation_id: conversationId, provider_message_id: key.id, from_me: !!key.fromMe, name: poll.name ?? null, options, secret_b64: b64(secret) },
    { onConflict: 'instance_id,provider_message_id', ignoreDuplicates: true },
  )
  if (error) console.error('falha ao guardar enquete', error.message)
}


// Lê o voto que a Evolution já decifrou (data.pollUpdates). O formato varia: lista de opções marcadas
// (selectedOptions: nomes ou hashes) ou o resumo do Baileys [{ name, voters }].
async function readEvolutionVotes(pollUpdates: unknown, options: string[], voterJids: unknown[]): Promise<string[] | null> {
  if (!pollUpdates) return null
  const hashToName = new Map<string, string>()
  for (const o of options) hashToName.set(await sha256Hex(o), o)
  const tail = (j: unknown) => (typeof j === 'string' ? j.replace(/\D/g, '').slice(-8) : '')
  const voters = new Set(voterJids.map(tail).filter(Boolean))
  const selected = new Set<string>()
  let found = false
  const add = (v: unknown) => {
    if (typeof v === 'string') {
      if (options.includes(v)) { selected.add(v); return }
      const h = hashToName.get(v.toLowerCase())
      if (h) { selected.add(h); return }
      const b = toBytes(v)
      if (b) { const n = hashToName.get([...b].map((x) => x.toString(16).padStart(2, '0')).join('')); if (n) selected.add(n) }
      return
    }
    if (v && typeof v === 'object') {
      const o = v as Any
      if (typeof o.optionName === 'string' && options.includes(o.optionName)) { selected.add(o.optionName); return }
      const b = toBytes(v)
      if (b) { const n = hashToName.get([...b].map((x) => x.toString(16).padStart(2, '0')).join('')); if (n) selected.add(n) }
    }
  }
  const walk = (n: unknown, depth = 0) => {
    if (!n || typeof n !== 'object' || depth > 6) return
    const o = n as Any
    if (Array.isArray(o.selectedOptions)) { found = true; for (const v of o.selectedOptions) add(v) }
    if (typeof o.name === 'string' && options.includes(o.name) && Array.isArray(o.voters)) {
      found = true
      // a Evolution identifica quem votou por um id anônimo (@lid), que não dá para casar com o telefone;
      // em conversa individual qualquer voto ali é do contato (nós não votamos nas nossas enquetes)
      if (o.voters.length) selected.add(o.name)
    }
    for (const v of Array.isArray(n) ? n : Object.values(o)) walk(v, depth + 1)
  }
  walk(pollUpdates)
  return found ? [...selected] : null
}

export interface PollVote { pollId: string; poll: { id: string; name: string | null; options: string[]; from_me: boolean; conversation_id: string | null }; selected: string[] }

// Lê o voto de uma mensagem pollUpdateMessage. Devolve null se não for voto ou não conseguir decifrar.
export async function readVote(db: SupabaseClient, crmInstance: { id: string }, ownerPhone: string | null, key: Any, data: Any): Promise<PollVote | null> {
  const pu: Any | undefined = (data.message ?? {}).pollUpdateMessage
  if (!pu) return null
  const cKey: Any = pu.pollCreationMessageKey ?? {}
  if (!cKey.id) return null
  const { data: poll } = await db.from('crm_polls').select('id, name, options, from_me, conversation_id, secret_b64')
    .eq('instance_id', crmInstance.id).eq('provider_message_id', cKey.id).maybeSingle()
  if (!poll) { console.warn('voto de enquete desconhecida', cKey.id); return null }

  // A própria Evolution costuma mandar o voto já decifrado em data.pollUpdates. Tenta ler dali primeiro.
  try {
    const fromEvo = await readEvolutionVotes(data.pollUpdates, poll.options as string[], [key.remoteJid, key.remoteJidAlt, key.participant])
    if (fromEvo) {
      console.log('voto lido do pollUpdates', cKey.id, fromEvo)
      return { pollId: cKey.id, poll: { id: poll.id, name: poll.name, options: poll.options, from_me: poll.from_me, conversation_id: poll.conversation_id }, selected: fromEvo }
    }
  } catch (e) { console.warn('pollUpdates ilegível', e) }
  console.log('pollUpdates formato', JSON.stringify(data.pollUpdates ?? null).slice(0, 1500), JSON.stringify(pu.vote ?? null).slice(0, 300))
  const payload = toBytes(pu.vote?.encPayload), iv = toBytes(pu.vote?.encIv), secret = toBytes(poll.secret_b64)
  if (!payload || !iv || !secret) { console.warn('voto sem payload/iv', Object.keys(pu.vote ?? {})); return null }

  const jids = (...vals: unknown[]) => vals.filter((v): v is string => typeof v === 'string' && /@/.test(v)).flatMap((j) => [j, stripDevice(j)])
  const voters = new Set(jids(key.remoteJid, key.remoteJidAlt, key.participant, key.participantAlt, data.sender, data.senderPn))
  const owner = ownerPhone ? brVariants(ownerPhone.replace(/\D/g, '')).map((d) => `${d}@s.whatsapp.net`) : []
  // criador: se a enquete é nossa, é o número da instância; senão, quem mandou
  const creators = new Set(poll.from_me
    ? [...owner, ...jids(data.owner, cKey.participant)]
    : jids(cKey.participant, cKey.remoteJid, cKey.remoteJidAlt))
  for (const c of [...voters]) if (poll.from_me === false) creators.add(c)
  for (const creator of creators) {
    for (const voter of voters) {
      const plain = await tryDecrypt(secret, cKey.id, creator, voter, payload, iv)
      if (!plain) continue
      const hashes = parseSelected(plain)
      const selected: string[] = []
      for (const o of poll.options as string[]) if (hashes.includes(await sha256Hex(o))) selected.push(o)
      console.log('voto decifrado', cKey.id, selected)
      return { pollId: cKey.id, poll: { id: poll.id, name: poll.name, options: poll.options, from_me: poll.from_me, conversation_id: poll.conversation_id }, selected }
    }
  }
  console.error('voto não decifrou', cKey.id, { voters: [...voters], creators: [...creators], keys: Object.keys(key), dataKeys: Object.keys(data) })
  return null
}
