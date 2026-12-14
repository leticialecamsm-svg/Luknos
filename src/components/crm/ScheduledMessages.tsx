'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  scheduleCrmMessage, listScheduledMessages, updateScheduledMessage, cancelScheduledMessage, sendScheduledNow,
  type ScheduledMessage,
} from '@/lib/crm-actions'
import { formatDue, fromLocalInput, toLocalInput } from '@/lib/crm-followup'
import { useToast } from '@/components/ui/Toast'
import { cn } from '@/lib/utils'
import { CalendarClock, ChevronDown, ChevronUp, Loader2, Pencil, Send, Trash2 } from 'lucide-react'

// Aviso entre o botão de agendar e a lista (os dois ficam em pontos diferentes da tela).
const CHANGED = 'crm-scheduled-changed'
const changed = () => window.dispatchEvent(new Event(CHANGED))

// Atalhos de horário, como no WhatsApp.
function presets(now = new Date()) {
  const at = (days: number, hour: number) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d }
  const monday = ((8 - now.getDay()) % 7) || 7
  return [
    { label: 'Hoje 18h', date: at(0, 18) },
    { label: 'Amanhã 8h', date: at(1, 8) },
    { label: 'Amanhã 14h', date: at(1, 14) },
    { label: 'Segunda 8h', date: at(monday, 8) },
  ].filter((p) => p.date.getTime() > now.getTime() + 5 * 60_000)
}

export interface SchedulePayload { text: string; replyToMessageId?: string | null; mentioned?: string[]; mentionAll?: boolean }

// Relógio ao lado do "enviar": escolhe o dia e a hora.
export function ScheduleButton({ conversationId, prepare, onScheduled }: { conversationId: string; prepare: () => SchedulePayload; onScheduled: () => void }) {
  const toast = useToast()
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [when, setWhen] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => { setOpen(false) }, [conversationId])
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false) } }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) }
  }, [open])

  async function schedule(date: Date | null) {
    if (!date) { toast.error('ATENÇÃO', 'Escolha a data e a hora'); return }
    setSaving(true)
    const r = await scheduleCrmMessage({ conversationId, sendAt: date.toISOString(), ...prepare() }).catch(() => ({ error: 'Falha de conexão' }))
    setSaving(false)
    if ('error' in r && r.error) { toast.error('NÃO FOI POSSÍVEL AGENDAR', r.error); return }
    setOpen(false)
    toast.success('MENSAGEM AGENDADA', `Será enviada ${formatDue(date.toISOString())}.`)
    onScheduled()
    changed()
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => { setWhen(toLocalInput(presets()[0]?.date ?? new Date(Date.now() + 3600_000))); setOpen((v) => !v) }}
        className="p-2.5 rounded-full text-gray-600 hover:bg-gray-100"
        title="Agendar mensagem"
        aria-label="Agendar mensagem"
        aria-expanded={open}
      >
        <CalendarClock className="w-5 h-5" />
      </button>
      {open && (
        <div role="dialog" aria-label="Agendar mensagem" className="absolute bottom-full right-0 mb-2 z-50 w-72 max-w-[85vw] bg-white border border-gray-200 rounded-2xl shadow-xl p-3">
          <p className="text-sm font-semibold text-gray-900 mb-2">Enviar quando?</p>
          <div className="grid grid-cols-2 gap-1.5 mb-3">
            {presets().map((p) => (
              <button key={p.label} type="button" disabled={saving} onClick={() => schedule(p.date)} className="px-2 py-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-60">
                {p.label}
              </button>
            ))}
          </div>
          <label className="block text-[11px] text-gray-500 mb-1">Outro dia e horário</label>
          <input type="datetime-local" value={when} min={toLocalInput(new Date())} onChange={(e) => setWhen(e.target.value)} className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm" />
          <button type="button" disabled={saving} onClick={() => schedule(fromLocalInput(when))} className="mt-2 w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-gray-900 hover:bg-gray-800 text-white text-sm font-semibold py-2 disabled:opacity-60">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarClock className="w-4 h-4" />} Agendar
          </button>
        </div>
      )}
    </div>
  )
}

// Faixa acima do campo de mensagem com o que está agendado na conversa.
export function ScheduledBar({ conversationId }: { conversationId: string }) {
  const toast = useToast()
  const [items, setItems] = useState<ScheduledMessage[]>([])
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<{ id: string; text: string; when: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const current = useRef(conversationId)
  current.current = conversationId

  const load = useCallback(() => {
    listScheduledMessages(conversationId).then((r) => { if (current.current === conversationId) setItems(r) }).catch(() => {})
  }, [conversationId])

  useEffect(() => { setItems([]); setOpen(false); setForm(null); load() }, [load])
  useEffect(() => {
    window.addEventListener(CHANGED, load)
    return () => window.removeEventListener(CHANGED, load)
  }, [load])
  // enquanto houver algo agendado, confere de vez em quando se já saiu
  useEffect(() => {
    if (!items.length) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') load() }, 30_000)
    return () => clearInterval(t)
  }, [items.length, load])

  if (!items.length) return null
  const failed = items.filter((i) => i.status === 'failed').length
  const next = items.find((i) => i.status !== 'failed')

  async function act(id: string, fn: () => Promise<{ error?: string } | { ok?: true }>) {
    setBusy(id)
    const r = await fn().catch(() => ({ error: 'Falha de conexão' }))
    setBusy(null)
    if ('error' in r && r.error) toast.error('NÃO FOI POSSÍVEL', r.error)
    load()
  }

  return (
    <div className={cn('mb-2 rounded-xl border text-sm', failed ? 'border-red-200 bg-red-50' : 'border-sky-200 bg-sky-50')}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center gap-2 px-3 py-1.5 text-left">
        <CalendarClock className={cn('w-4 h-4 shrink-0', failed ? 'text-red-700' : 'text-sky-700')} />
        <span className={cn('flex-1 min-w-0 truncate', failed ? 'text-red-800' : 'text-sky-900')}>
          {failed
            ? `${failed} mensagem(ns) agendada(s) NÃO enviada(s)`
            : `${items.length} mensagem(ns) agendada(s)${next ? ` · próxima ${formatDue(next.send_at)}` : ''}`}
        </span>
        {open ? <ChevronDown className="w-4 h-4 text-gray-500" /> : <ChevronUp className="w-4 h-4 text-gray-500" />}
      </button>
      {open && (
        <ul className="max-h-60 overflow-y-auto px-2 pb-2 space-y-1.5">
          {items.map((i) => (
            <li key={i.id} className="rounded-lg bg-white border border-gray-200 px-2.5 py-2">
              {form?.id === i.id ? (
                <div className="space-y-1.5">
                  <textarea value={form.text} rows={3} onChange={(e) => setForm({ ...form, text: e.target.value })} className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm" />
                  <input type="datetime-local" value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm" />
                  <div className="flex gap-2 justify-end">
                    <button type="button" onClick={() => setForm(null)} className="px-3 py-1 text-xs text-gray-600">Voltar</button>
                    <button
                      type="button"
                      disabled={busy === i.id}
                      onClick={() => {
                        const d = fromLocalInput(form.when)
                        if (!d) { toast.error('ATENÇÃO', 'Escolha a data e a hora'); return }
                        void act(i.id, async () => {
                          const r = await updateScheduledMessage(i.id, { text: form.text, sendAt: d.toISOString() })
                          if (!('error' in r && r.error)) setForm(null)
                          return r
                        })
                      }}
                      className="px-3 py-1 rounded-full bg-gray-900 text-white text-xs font-semibold disabled:opacity-60"
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="text-gray-900 whitespace-pre-line break-words line-clamp-3">{i.body}</p>
                  <div className="flex items-center gap-1 mt-1">
                    <span className={cn('text-[11px] flex-1 min-w-0', i.status === 'failed' ? 'text-red-700' : 'text-gray-500')}>
                      {i.status === 'failed' ? `Não enviada: ${i.error ?? 'erro'}` : i.status === 'sending' ? 'Enviando…' : `Envia ${formatDue(i.send_at)}`}
                      {i.by_name ? ` · ${i.by_name}` : ''}
                    </span>
                    {busy === i.id ? <Loader2 className="w-4 h-4 animate-spin text-gray-400" /> : i.status !== 'sending' && (
                      <>
                        <button type="button" title="Enviar agora" aria-label="Enviar agora" onClick={() => { if (window.confirm('Enviar esta mensagem agora?')) void act(i.id, () => sendScheduledNow(i.id)) }} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"><Send className="w-3.5 h-3.5" /></button>
                        <button type="button" title="Editar" aria-label="Editar" onClick={() => setForm({ id: i.id, text: i.body, when: toLocalInput(new Date(i.send_at)) })} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"><Pencil className="w-3.5 h-3.5" /></button>
                        <button type="button" title="Cancelar envio" aria-label="Cancelar envio" onClick={() => { if (window.confirm('Cancelar esta mensagem agendada?')) void act(i.id, () => cancelScheduledMessage(i.id)) }} className="p-1.5 rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
                      </>
                    )}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
