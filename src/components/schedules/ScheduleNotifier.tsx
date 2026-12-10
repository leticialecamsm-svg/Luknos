'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import Link from 'next/link'
import { getSchedules } from '@/lib/actions'
import { useToast } from '@/components/ui/Toast'
import { Bell, CalendarClock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useCrmAwaiting } from '@/lib/use-crm-awaiting'
import { getBellFollowups, type BellFollowup } from '@/lib/crm-actions'
import { dueState, formatDue } from '@/lib/crm-followup'
import { useCrmDesktopNotify } from '@/lib/use-crm-desktop-notify'
import { CrmNoticeStack } from '@/components/crm/CrmNoticeStack'

const TYPE_LABEL: Record<string, string> = { visita: 'Visita', reuniao: 'Reunião', follow_up: 'Follow-up', lembrete: 'Lembrete' }

const OFFSETS = [
  { min: 60, label: 'em 1 hora' },
  { min: 10, label: 'em 10 minutos' },
  { min: 5,  label: 'em 5 minutos' },
  { min: 0,  label: 'agora' },
]

function fired(key: string) {
  try { return localStorage.getItem('schednotif:' + key) === '1' } catch { return false }
}
function markFired(key: string) {
  try { localStorage.setItem('schednotif:' + key, '1') } catch {}
}

// Sino do AppHeader: lista só os follow-ups pendentes (o admin vê os da equipe toda).
// Os lembretes de agenda continuam aparecendo como aviso (toast) na hora marcada.
export function ScheduleNotifier() {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [followups, setFollowups] = useState<{ items: BellFollowup[]; team: boolean } | null>(null)
  const schedulesRef = useRef<any[]>([])
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    async function load() {
      try {
        const data = await getSchedules()
        if (alive) schedulesRef.current = data as any[]
      } catch {}
    }
    load()
    const refetch = setInterval(load, 5 * 60 * 1000)
    return () => { alive = false; clearInterval(refetch) }
  }, [])

  useEffect(() => {
    function check() {
      const now = Date.now()
      for (const s of schedulesRef.current) {
        if (!s.scheduled_time) continue
        const time = String(s.scheduled_time).slice(0, 5)
        const target = new Date(`${s.scheduled_date}T${time}:00`).getTime()
        if (isNaN(target)) continue
        for (const off of OFFSETS) {
          const fireAt = target - off.min * 60 * 1000
          const delta = now - fireAt
          if (delta >= 0 && delta < 90 * 1000) {
            const key = `${s.id}:${off.min}`
            if (fired(key)) continue
            markFired(key)
            const tipo = TYPE_LABEL[s.type] ?? s.type
            const body = `${tipo} · ${time}${s.location ? ' · ' + s.location : ''}`
            toast.info(`${s.title} — ${off.label}`, body)
          }
        }
      }
    }
    check()
    const timer = setInterval(check, 30 * 1000)
    return () => clearInterval(timer)
  }, [toast])

  const loadFollowups = useCallback(async () => {
    try { setFollowups(await getBellFollowups()) } catch { /* rede fora do ar: mantém o último valor */ }
  }, [])

  useEffect(() => {
    loadFollowups()
    const tick = () => { if (document.visibilityState === 'visible') loadFollowups() }
    const timer = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [loadFollowups])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  // avisos de mensagem nova do WhatsApp (canto da tela)
  const crm = useCrmAwaiting()
  const desk = useCrmDesktopNotify(!!crm)

  const items = followups?.items ?? []
  const overdue = items.filter((f) => dueState(f.due_at) === 'overdue').length
  const pressing = overdue + items.filter((f) => dueState(f.due_at) === 'today').length

  return (
    <div ref={ref} className="relative">
      <CrmNoticeStack notices={desk.notices} onOpen={desk.open} onClose={desk.dismiss} onAnswerAsk={desk.answerAsk} />
      <button
        onClick={() => { if (!open) loadFollowups(); setOpen(o => !o) }}
        className="relative w-9 h-9 rounded-full flex items-center justify-center text-navy-muted hover:text-navy hover:bg-[rgba(10,31,59,0.04)] transition-colors"
        title="Notificações"
        aria-label={`Follow-ups para hoje ou atrasados: ${pressing}`}
      >
        <Bell className="w-[18px] h-[18px]" />
        {pressing > 0 && (
          <span className={cn('absolute top-1 right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full text-white text-[9px] font-bold flex items-center justify-center', overdue > 0 ? 'bg-red-500' : 'bg-amber-500')}>
            {pressing > 9 ? '9+' : pressing}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-xl shadow-2xl border border-surface-border overflow-hidden z-50">
          <div className="px-4 py-3 border-b border-surface-border">
            <span className="text-sm font-semibold text-navy">{followups?.team ? 'Follow-ups da equipe' : 'Meus follow-ups'}</span>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-gray-400">
                <CalendarClock className="w-6 h-6 mx-auto mb-2 text-gray-300" />
                Nenhum follow-up pendente
              </div>
            ) : (
              items.map((f) => {
                const st = dueState(f.due_at)
                return (
                  <Link
                    key={f.id}
                    href={`/crm/conversas?c=${f.conversation_id}`}
                    onClick={() => setOpen(false)}
                    className="block px-4 py-2.5 border-b border-surface-border last:border-0 hover:bg-[rgba(10,31,59,0.04)]"
                  >
                    <p className="flex items-center gap-1.5 text-sm font-medium text-navy">
                      <span className={cn('w-2 h-2 rounded-full shrink-0', st === 'overdue' ? 'bg-red-500' : st === 'today' ? 'bg-amber-400' : 'bg-gray-300')} />
                      <span className="truncate">{f.contact_name}</span>
                      <span className={cn('ml-auto shrink-0 text-[11px] font-semibold', st === 'overdue' ? 'text-red-600' : 'text-navy-muted')}>
                        {st === 'overdue' ? 'Atrasado · ' : ''}{formatDue(f.due_at)}
                      </span>
                    </p>
                    {f.note && <p className="text-xs text-navy-muted line-clamp-2 pl-3.5">{f.note}</p>}
                    {followups?.team && (
                      <p className="mt-1 pl-3.5">
                        <span className="inline-block rounded-full bg-[rgba(10,31,59,0.06)] px-2 py-0.5 text-[11px] font-semibold text-navy">
                          Para: {f.mine ? 'você' : f.assignee_name}
                        </span>
                      </p>
                    )}
                  </Link>
                )
              })
            )}
          </div>
            {crm && desk.permission !== 'unsupported' && (
              <div className="border-t border-surface-border px-4 py-3 text-xs text-navy-muted">
                <p className="font-semibold text-navy mb-1">Avisos de novas mensagens</p>
                {desk.permission === 'denied' ? (
                  <p>Bloqueados no navegador. Libere as notificações deste site nas configurações do Chrome para receber o banner no canto da tela.</p>
                ) : (
                  <>
                    <p className="mb-2">Quando chegar mensagem de uma conversa sua, aparece um aviso no canto da tela, em qualquer página do sistema. Com a aba em segundo plano, o banner do sistema avisa (precisa estar ativado).</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {desk.permission === 'default' && (
                        <button onClick={desk.requestPermission} className="px-3 py-1.5 rounded-full bg-navy text-white font-medium hover:opacity-90">Ativar banner do sistema</button>
                      )}
                      <button
                        onClick={() => desk.setEnabled(!desk.enabled)}
                        role="switch"
                        aria-checked={desk.enabled}
                        className={cn('px-3 py-1.5 rounded-full font-medium border', desk.enabled ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200')}
                      >
                        {desk.enabled ? 'Avisos ligados' : 'Avisos desligados'}
                      </button>
                      <button onClick={desk.test} className="px-3 py-1.5 rounded-full border border-surface-border hover:bg-[rgba(10,31,59,0.04)]">Testar</button>
                    </div>
                  </>
                )}
              </div>
            )}
        </div>
      )}
    </div>
  )
}
