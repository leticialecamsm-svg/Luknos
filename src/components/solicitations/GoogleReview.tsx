'use client'

import { useEffect, useState } from 'react'
import { Copy, Send, Star, X, Loader2 } from 'lucide-react'
import { Portal } from '@/components/ui/Portal'
import { useToast } from '@/components/ui/Toast'
import { searchContacts } from '@/lib/actions'
import { getCrmInstanceOptions, startCrmConversation } from '@/lib/crm-actions'
import { readDraft, writeDraft } from '@/lib/crm/drafts'

// Página curta do site que redireciona para a avaliação no Google (com prévia bonita no WhatsApp).
const REVIEW_URL = 'https://luknosiluminacao.com.br/avaliar'

function reviewMessage(name: string) {
  const first = name.trim().split(/\s+/)[0] ?? ''
  return `Olá${first ? `, ${first}` : ''}! Obrigada pela confiança! 💛\n\nSe puder, deixe sua avaliação da Luknos no Google — leva menos de um minuto e ajuda outras pessoas a nos encontrarem. ✨\n\n${REVIEW_URL}`
}

export function GoogleReviewCard({ clientId, clientName, clientPhone }: { clientId: string; clientName: string; clientPhone: string | null }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(REVIEW_URL)
      toast.success('LINK COPIADO', REVIEW_URL)
    } catch {
      toast.error('NÃO FOI POSSÍVEL COPIAR', REVIEW_URL)
    }
  }

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-wrap items-center gap-3">
      <Star className="w-5 h-5 fill-amber-400 text-amber-400 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-gray-900">Avaliação no Google</p>
        <p className="text-xs text-gray-500 break-all">{REVIEW_URL}</p>
      </div>
      <button type="button" onClick={copy} className="btn-secondary px-3 py-1.5 text-sm"><Copy className="w-4 h-4" /> Copiar link</button>
      <button type="button" onClick={() => setOpen(true)} className="btn-primary px-3 py-1.5 text-sm"><Send className="w-4 h-4" /> Enviar pelo WhatsApp</button>
      {open && <SendReviewModal clientId={clientId} clientName={clientName} clientPhone={clientPhone} onClose={() => setOpen(false)} />}
    </div>
  )
}

function SendReviewModal({ clientId, clientName, clientPhone, onClose }: { clientId: string; clientName: string; clientPhone: string | null; onClose: () => void }) {
  const toast = useToast()
  const [name, setName] = useState(clientName)
  const [phone, setPhone] = useState(clientPhone ?? '')
  const [contactId, setContactId] = useState<string | null>(clientId || null)
  const [results, setResults] = useState<any[]>([])
  const [searching, setSearching] = useState(false)
  const [instances, setInstances] = useState<{ id: string; label: string; can_start: boolean }[] | null>(null)
  const [instanceId, setInstanceId] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getCrmInstanceOptions()
      .then(all => {
        const usable = all.filter(i => i.can_start)
        setInstances(usable)
        setInstanceId(usable[0]?.id ?? '')
      })
      .catch(() => setInstances([]))
  }, [])

  useEffect(() => {
    if (!searching || name.trim().length < 2) { setResults([]); return }
    let alive = true
    searchContacts(name.trim()).then(r => { if (alive) setResults(r as any[]) })
    return () => { alive = false }
  }, [name, searching])

  async function send() {
    if (!instanceId || !phone.trim()) return
    setBusy(true)
    const r = await startCrmConversation({ phone, instanceId, contactId }).catch(() => ({ error: 'Falha ao abrir a conversa' }))
    if ('conversationId' in r && r.conversationId) {
      const msg = reviewMessage(name)
      const draft = readDraft(r.conversationId)
      writeDraft(r.conversationId, !draft || draft.includes(REVIEW_URL) ? msg : `${draft}\n\n${msg}`)
      window.location.href = `/crm/conversas?c=${r.conversationId}`
      return
    }
    setBusy(false)
    toast.error('NÃO FOI POSSÍVEL', ('error' in r && r.error) || 'Falha ao abrir a conversa')
  }

  return (
    <Portal>
      <div className="fixed inset-0 modal-backdrop z-[9999] flex items-center justify-center p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
        <div role="dialog" aria-modal="true" aria-label="Enviar pedido de avaliação" className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-5 max-h-[85vh] overflow-y-auto space-y-3">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-bold text-gray-900">Enviar pedido de avaliação</h2>
            <button type="button" onClick={onClose} aria-label="Fechar" className="text-gray-400 hover:text-gray-600"><X className="w-4 h-4" /></button>
          </div>
          <div className="relative">
            <label className="label">Nome do contato</label>
            <input
              value={name} className="input" placeholder="Buscar contato ou digitar o nome"
              onChange={e => { setName(e.target.value); setContactId(null); setSearching(true) }}
              onBlur={() => setTimeout(() => setSearching(false), 150)}
            />
            {searching && results.length > 0 && (
              <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-40 overflow-y-auto">
                {results.map((c: any) => (
                  <button key={c.id} type="button" className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50"
                    onClick={() => { setName(c.name); setPhone(c.phone ?? ''); setContactId(c.id); setSearching(false) }}>
                    {c.name}{c.phone ? <span className="text-gray-400"> · {c.phone}</span> : null}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="label">WhatsApp do contato</label>
            <input value={phone} onChange={e => { setPhone(e.target.value); if (e.target.value !== clientPhone) setContactId(null) }} className="input" placeholder="DDD + número" />
          </div>
          {instances && instances.length > 1 && (
            <div>
              <label className="label">Enviar por qual WhatsApp?</label>
              <select value={instanceId} onChange={e => setInstanceId(e.target.value)} className="input">
                {instances.map(i => <option key={i.id} value={i.id}>{i.label}</option>)}
              </select>
            </div>
          )}
          {instances && instances.length === 0 && <p className="text-xs text-red-600">Você não tem um WhatsApp disponível para iniciar conversa.</p>}
          <p className="text-xs text-gray-500">A conversa abre com a mensagem na caixa de texto. Lá você escolhe enviar ou agendar.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
            <button type="button" onClick={send} disabled={busy || !instanceId || !phone.trim()} className="btn-primary px-4 py-2 text-sm">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Abrir conversa
            </button>
          </div>
        </div>
      </div>
    </Portal>
  )
}
