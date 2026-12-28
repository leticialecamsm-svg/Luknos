'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Check, FileText, MessageCircle, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { readDraft, writeDraft } from '@/lib/crm/drafts'
import { setAuditResponsible, setAuditStatus, type AuditStatus } from '@/lib/crm-audit-actions'

interface Item {
  id: string
  section: 'problema' | 'responder' | 'quente' | 'promessa' | 'cadastro' | 'orcamento' | 'solicitacao' | 'negociacao'
  client_name: string
  detail: string
  action_label: string
  suggested_message: string | null
  conversation_id: string | null
  solicitation_id: string | null
  responsible_user_id: string | null
  crm_conversations: { crm_instances: { label: string } | null } | null
  solicitations: { number: number } | null
}

const SECTIONS: { key: Item['section']; label: string; tone: string }[] = [
  { key: 'problema', label: 'Problemas e cobranças', tone: 'bg-red-50 text-red-800' },
  { key: 'responder', label: 'Esperando resposta ou ação', tone: 'bg-orange-50 text-orange-800' },
  { key: 'quente', label: 'Oportunidades quentes', tone: 'bg-amber-50 text-amber-800' },
  { key: 'promessa', label: 'Promessas a cumprir', tone: 'bg-orange-50 text-orange-800' },
  { key: 'cadastro', label: 'Pedidos que não estão no sistema', tone: 'bg-blue-50 text-blue-800' },
  { key: 'orcamento', label: 'Orçamentos parados', tone: 'bg-blue-50 text-blue-800' },
  { key: 'solicitacao', label: 'Solicitações sem orçamento', tone: 'bg-blue-50 text-blue-800' },
  { key: 'negociacao', label: 'Negociações para atacar', tone: 'bg-gray-100 text-gray-700' },
]

export function Auditoria({ items, users }: { items: Item[]; users: { id: string; name: string }[] }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [who, setWho] = useState('')
  const shown = items.filter((i) => !who || (who === 'none' ? !i.responsible_user_id : i.responsible_user_id === who))

  async function run(action: Promise<{ error?: string; ok?: boolean }>) {
    setError(null)
    const r = await action
    if (r.error) setError(r.error)
    router.refresh()
  }

  // Deixa a mensagem sugerida na caixa de texto da conversa. Nada é enviado sozinho,
  // e um rascunho que já esteja lá não é trocado.
  function openWithSuggestion(item: Item) {
    if (!item.conversation_id) return
    if (item.suggested_message && !readDraft(item.conversation_id)) writeDraft(item.conversation_id, item.suggested_message)
    router.push(`/crm/conversas?c=${item.conversation_id}`)
  }

  return (
    <div className="max-w-4xl mx-auto pb-10">
      <header className="flex flex-wrap items-end justify-between gap-2 mb-4">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Auditoria</h1>
          <p className="text-sm text-gray-500">
            {shown.length} {shown.length === 1 ? 'pendência aberta' : 'pendências abertas'}. Confira a conversa antes de agir.
          </p>
        </div>
        <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filtrar por responsável" className="text-sm rounded-md border border-gray-200 px-2 py-1">
          <option value="">Todos os responsáveis</option>
          <option value="none">Sem responsável</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </header>

      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
      {!shown.length && <p className="mt-10 text-center text-sm text-gray-500">Nada pendente.</p>}

      <div className="space-y-6">
        {SECTIONS.map((s) => {
          const list = shown.filter((i) => i.section === s.key)
          if (!list.length) return null
          return (
            <section key={s.key}>
              <h2 className={cn('rounded-md px-3 py-1.5 text-sm font-semibold mb-2', s.tone)}>{s.label} · {list.length}</h2>
              <ul className="space-y-2">
                {list.map((item) => (
                  <li key={item.id} className="rounded-lg bg-white ring-1 ring-gray-200 px-3 py-2.5">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      {item.conversation_id ? (
                        <Link href={`/crm/conversas?c=${item.conversation_id}`} className="text-sm font-semibold text-gray-900 hover:underline">{item.client_name}</Link>
                      ) : (
                        <span className="text-sm font-semibold text-gray-900">{item.client_name}</span>
                      )}
                      {item.solicitation_id && (
                        <Link href={`/solicitacoes/${item.solicitation_id}`} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline">
                          <FileText className="w-3.5 h-3.5" /> Solicitação {item.solicitations?.number ? `#${item.solicitations.number}` : ''}
                        </Link>
                      )}
                      <span className="text-xs text-gray-400">{item.crm_conversations?.crm_instances?.label ?? 'sem conversa ligada'}</span>
                    </div>
                    <p className="text-sm text-gray-700 mt-1">{item.detail}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {item.conversation_id ? (
                        <button type="button" onClick={() => openWithSuggestion(item)} title={item.suggested_message ?? undefined} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-gray-900 text-white hover:bg-gray-700">
                          <MessageCircle className="w-3.5 h-3.5" /> {item.action_label}
                        </button>
                      ) : item.solicitation_id ? (
                        <Link href={`/solicitacoes/${item.solicitation_id}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-gray-900 text-white hover:bg-gray-700">
                          <FileText className="w-3.5 h-3.5" /> {item.action_label}
                        </Link>
                      ) : (
                        <span className="text-xs font-semibold text-gray-900">{item.action_label}</span>
                      )}
                      <button type="button" onClick={() => run(setAuditStatus(item.id, 'feito'))} className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium ring-1 ring-gray-200 hover:bg-gray-50">
                        <Check className="w-3.5 h-3.5" /> Feito
                      </button>
                      <button type="button" onClick={() => run(setAuditStatus(item.id, 'descartado'))} className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-gray-500 hover:bg-gray-100">
                        <X className="w-3.5 h-3.5" /> Descartar
                      </button>
                      <select value={item.responsible_user_id ?? ''} onChange={(e) => run(setAuditResponsible(item.id, e.target.value || null))} aria-label="Responsável" className="ml-auto text-xs rounded-md border border-gray-200 px-1.5 py-1">
                        <option value="">Sem responsável</option>
                        {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
