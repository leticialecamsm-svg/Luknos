'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'
import { Check, MessageCircle, RotateCcw, Sparkles, X, RefreshCw } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { cn } from '@/lib/utils'
import { setActionItemStatus, type ActionItemStatus } from '@/lib/crm-assistant-actions'

export interface PautaItem {
  id: string
  conversationId: string
  category: 'responder' | 'providenciar' | 'resolver' | 'acompanhar'
  urgency: 'alta' | 'media' | 'baixa'
  title: string
  detail: string | null
  status: ActionItemStatus
  closedBy: 'usuario' | 'assistente' | null
  closedNote: string | null
  createdAt: string
  updatedAt: string
  closedAt: string | null
  contactName: string
  contactPhoto: string | null
}

const CATEGORIES: { key: PautaItem['category']; label: string; hint: string; tone: string }[] = [
  { key: 'resolver', label: 'Resolver', hint: 'problemas, reclamações, atrasos', tone: 'bg-red-50 text-red-700 ring-red-200' },
  { key: 'responder', label: 'Responder', hint: 'estão esperando sua resposta', tone: 'bg-blue-50 text-blue-700 ring-blue-200' },
  { key: 'providenciar', label: 'Providenciar', hint: 'orçamentos, envios, agendamentos', tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
  { key: 'acompanhar', label: 'Acompanhar', hint: 'retornos prometidos e esperas', tone: 'bg-gray-50 text-gray-700 ring-gray-200' },
]

const URGENCY_ORDER = { alta: 0, media: 1, baixa: 2 } as const

const fmt = (iso: string) => {
  const d = new Date(iso)
  const today = new Date()
  const sameDay = d.toDateString() === today.toDateString()
  return sameDay
    ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export function MinhaPauta({ numbers, open, closed }: { numbers: string[]; open: PautaItem[]; closed: PautaItem[] }) {
  const router = useRouter()
  const [view, setView] = useState<'aberto' | 'fechado'>('aberto')
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [refreshing, startRefresh] = useTransition()

  const openItems = open.filter((i) => !hidden.has(i.id))
  const groups = useMemo(() => CATEGORIES.map((c) => ({
    ...c,
    items: openItems
      .filter((i) => i.category === c.key)
      .sort((a, b) => URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency] || b.updatedAt.localeCompare(a.updatedAt)),
  })), [openItems])
  const urgent = openItems.filter((i) => i.urgency === 'alta').length

  async function change(id: string, status: ActionItemStatus) {
    setError(null)
    setHidden((h) => new Set(h).add(id))
    const r = await setActionItemStatus(id, status)
    if ('error' in r && r.error) {
      setError(r.error)
      setHidden((h) => { const n = new Set(h); n.delete(id); return n })
      return
    }
    router.refresh()
  }

  if (!numbers.length) {
    return (
      <div className="max-w-xl mx-auto mt-10 text-center text-sm text-gray-500">
        <Sparkles className="w-6 h-6 mx-auto mb-2 text-gray-400" />
        O assistente ainda não acompanha nenhum WhatsApp seu. Peça para a administração ligar o seu número.
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto pb-10">
      <header className="flex flex-wrap items-end justify-between gap-2 mb-4">
        <div>
          <h1 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-500" /> Minha pauta
          </h1>
          <p className="text-sm text-gray-500">
            {openItems.length === 0
              ? 'Nada pendente agora.'
              : `${openItems.length} ${openItems.length === 1 ? 'coisa' : 'coisas'} para fazer${urgent ? `, ${urgent} urgente${urgent > 1 ? 's' : ''}` : ''}.`}
            {' '}O assistente lê {numbers.join(', ')} a cada 20 minutos (7h–20h) e transcreve os áudios.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md ring-1 ring-gray-200 overflow-hidden text-sm">
            <button type="button" onClick={() => setView('aberto')} className={cn('px-3 py-1', view === 'aberto' ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 hover:bg-gray-50')}>Pendentes</button>
            <button type="button" onClick={() => setView('fechado')} className={cn('px-3 py-1', view === 'fechado' ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 hover:bg-gray-50')}>Feitos (7 dias)</button>
          </div>
          <button type="button" onClick={() => startRefresh(() => router.refresh())} className="p-1.5 rounded-md text-gray-500 hover:bg-gray-100" aria-label="Atualizar" title="Atualizar">
            <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
          </button>
        </div>
      </header>

      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}

      {view === 'aberto' ? (
        openItems.length === 0 ? (
          <div className="mt-10 text-center text-sm text-gray-500">
            <Check className="w-6 h-6 mx-auto mb-2 text-green-500" />
            Tudo em dia. Quando chegar algo que precise de você, aparece aqui.
          </div>
        ) : (
          <div className="space-y-6">
            {groups.filter((g) => g.items.length).map((g) => (
              <section key={g.key}>
                <h2 className="flex items-baseline gap-2 mb-2">
                  <span className={cn('px-2 py-0.5 rounded-full text-xs font-semibold ring-1', g.tone)}>{g.label} · {g.items.length}</span>
                  <span className="text-xs text-gray-400">{g.hint}</span>
                </h2>
                <ul className="space-y-2">
                  {g.items.map((item) => <ItemRow key={item.id} item={item} onChange={change} />)}
                </ul>
              </section>
            ))}
          </div>
        )
      ) : closed.length === 0 ? (
        <p className="mt-10 text-center text-sm text-gray-500">Nenhum item fechado nos últimos 7 dias.</p>
      ) : (
        <ul className="space-y-2">
          {closed.filter((i) => !hidden.has(i.id)).map((item) => <ItemRow key={item.id} item={item} onChange={change} />)}
        </ul>
      )}
    </div>
  )
}

function ItemRow({ item, onChange }: { item: PautaItem; onChange: (id: string, s: ActionItemStatus) => void }) {
  const isOpen = item.status === 'aberto'
  return (
    <li className={cn('flex gap-3 rounded-lg bg-white ring-1 ring-gray-200 px-3 py-2.5', !isOpen && 'opacity-75')}>
      <Avatar user={{ name: item.contactName, avatar_url: item.contactPhoto }} size={36} className="mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="flex items-start gap-2">
          <p className={cn('text-sm font-medium text-gray-900 flex-1 min-w-0', !isOpen && 'line-through decoration-gray-400')}>
            {item.urgency === 'alta' && isOpen && <span className="mr-1.5 inline-block px-1.5 rounded bg-red-600 text-white text-[10px] font-bold align-middle">URGENTE</span>}
            {item.title}
          </p>
          <span className="text-[11px] text-gray-400 whitespace-nowrap mt-0.5">{fmt(isOpen ? item.updatedAt : item.closedAt ?? item.updatedAt)}</span>
        </div>
        <p className="text-xs text-gray-500 mt-0.5">{item.contactName}</p>
        {item.detail && <p className="text-sm text-gray-700 mt-1 whitespace-pre-wrap break-words">{item.detail}</p>}
        {!isOpen && (
          <p className="text-xs text-gray-500 mt-1">
            {item.status === 'descartado' ? 'Descartado' : item.closedBy === 'assistente' ? 'Resolvido na conversa' : 'Marcado como feito'}
            {item.closedNote ? ` — ${item.closedNote}` : ''}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-1.5 mt-2">
          <Link href={`/crm/conversas?c=${item.conversationId}`} className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-[#D9FDD3] text-[#0b3d1a] hover:brightness-95">
            <MessageCircle className="w-3.5 h-3.5" /> Abrir conversa
          </Link>
          {isOpen ? (
            <>
              <button type="button" onClick={() => onChange(item.id, 'feito')} className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-gray-900 text-white hover:bg-gray-700">
                <Check className="w-3.5 h-3.5" /> Feito
              </button>
              <button type="button" onClick={() => onChange(item.id, 'descartado')} className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-gray-500 hover:bg-gray-100" title="Não precisa fazer nada">
                <X className="w-3.5 h-3.5" /> Descartar
              </button>
            </>
          ) : (
            <button type="button" onClick={() => onChange(item.id, 'aberto')} className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-gray-600 hover:bg-gray-100">
              <RotateCcw className="w-3.5 h-3.5" /> Reabrir
            </button>
          )}
        </div>
      </div>
    </li>
  )
}
