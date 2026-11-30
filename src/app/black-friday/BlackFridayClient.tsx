'use client'

import { useState, useMemo, useTransition } from 'react'
import { Search, Tag, X, ChevronDown, ChevronRight, Compass } from 'lucide-react'
import { cn, formatCurrency } from '@/lib/utils'
import { toggleBlackFriday, type BlackFridayRow } from './actions'

const TEMP_LABEL: Record<string, string> = {
  hot: 'Quente', warm: 'Morno', cold: 'Frio', no_forecast: 'Sem previsão', closed: 'Fechado',
}
const TEMP_COLOR: Record<string, string> = {
  hot: 'text-red-600 bg-red-50 border-red-200',
  warm: 'text-amber-600 bg-amber-50 border-amber-200',
  cold: 'text-sky-600 bg-sky-50 border-sky-200',
  no_forecast: 'text-gray-500 bg-gray-50 border-gray-200',
  closed: 'text-emerald-700 bg-emerald-50 border-emerald-200',
}

function QuoteRow({
  row,
  checked,
  onToggle,
}: {
  row: BlackFridayRow
  checked: boolean
  onToggle: (id: string, next: boolean) => void
}) {
  const [pending, startTransition] = useTransition()
  const value = row.final_value ?? row.quoted_value

  function toggle() {
    const next = !checked
    onToggle(row.id, next)
    startTransition(async () => {
      const res = await toggleBlackFriday(row.id, next)
      if (res.error) onToggle(row.id, !next) // reverte
    })
  }

  return (
    <div
      className={cn(
        'flex items-center gap-3 px-4 py-2.5 border-b border-surface-border last:border-0 transition-colors',
        checked ? 'bg-yellow-50' : 'hover:bg-surface-secondary',
      )}
    >
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        title={checked ? 'Remover da Black' : 'Adicionar à Black'}
        className={cn(
          'shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center transition-colors',
          checked ? 'bg-yellow-500 border-yellow-500 text-white' : 'border-gray-300 hover:border-yellow-400',
          pending && 'opacity-50',
        )}
      >
        {checked && <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none"><path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {row.sol_number && (
            <a
              href={row.solicitation_id ? `/solicitacoes/${row.solicitation_id}` : '#'}
              className="text-xs font-bold text-brand-600 hover:underline shrink-0"
            >
              #{row.sol_number}
            </a>
          )}
          <span className="text-sm text-gray-800 truncate">{row.client_name ?? '—'}</span>
        </div>
      </div>

      {row.temperature && (
        <span className={cn('text-[11px] font-semibold px-1.5 py-0.5 rounded border shrink-0', TEMP_COLOR[row.temperature] ?? TEMP_COLOR.no_forecast)}>
          {TEMP_LABEL[row.temperature] ?? row.temperature}
        </span>
      )}

      <span className={cn('text-sm font-semibold shrink-0 w-28 text-right', checked ? 'text-yellow-700' : 'text-gray-900')}>
        {value != null ? formatCurrency(value) : '—'}
      </span>
    </div>
  )
}

export function BlackFridayClient({ rows }: { rows: BlackFridayRow[] }) {
  const [search, setSearch] = useState('')
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set(['__sem__']))
  const [onlyBlack, setOnlyBlack] = useState(false)

  // estado central de todos os flags — fonte da verdade para totais e visual
  const [flags, setFlags] = useState<Record<string, boolean>>(() => {
    const m: Record<string, boolean> = {}
    for (const r of rows) m[r.id] = r.is_black_friday
    return m
  })

  function handleToggle(id: string, next: boolean) {
    setFlags(prev => ({ ...prev, [id]: next }))
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter(r => {
      if (onlyBlack && !flags[r.id]) return false
      if (!q) return true
      return (
        (r.client_name ?? '').toLowerCase().includes(q) ||
        String(r.sol_number ?? '').includes(q) ||
        (r.architect_name ?? '').toLowerCase().includes(q)
      )
    })
  }, [rows, search, onlyBlack, flags])

  const totalBlack = useMemo(
    () => rows.filter(r => flags[r.id]).reduce((s, r) => s + (r.final_value ?? r.quoted_value ?? 0), 0),
    [rows, flags],
  )
  const countBlack = useMemo(() => rows.filter(r => flags[r.id]).length, [rows, flags])

  const groups = useMemo(() => {
    const map = new Map<string, BlackFridayRow[]>()
    for (const r of filtered) {
      const key = r.architect_name ?? '__sem__'
      const list = map.get(key) ?? []
      list.push(r)
      map.set(key, list)
    }
    const entries = Array.from(map.entries()).sort(([a], [b]) => {
      if (a === '__sem__') return 1
      if (b === '__sem__') return -1
      return a.localeCompare(b, 'pt-BR')
    })
    return entries.map(([key, items]) => ({
      key,
      label: key === '__sem__' ? 'Sem especificador' : key,
      items,
      total: items.filter(r => flags[r.id]).reduce((s, r) => s + (r.final_value ?? r.quoted_value ?? 0), 0),
      countBlack: items.filter(r => flags[r.id]).length,
    }))
  }, [filtered, flags])

  function toggleGroup(key: string) {
    setOpenGroups(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key); else next.add(key)
      return next
    })
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-16">
      <div
        className="rounded-2xl px-7 py-6 text-white"
        style={{ background: 'linear-gradient(135deg,#1a0533 0%,#3b0764 60%,#1a0533 100%)' }}
      >
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[22px] font-bold">🖤 Black Oferta</h1>
            <p className="text-white/60 text-sm mt-1">Sinalize os orçamentos que entram na campanha e acompanhe o total por especificador.</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-white/50 uppercase font-semibold tracking-wide">Total na oferta</p>
            <p className="text-[32px] font-bold text-yellow-400 leading-tight">{formatCurrency(totalBlack)}</p>
            <p className="text-white/50 text-xs mt-0.5">{countBlack} orçamento{countBlack !== 1 ? 's' : ''} sinalizado{countBlack !== 1 ? 's' : ''}</p>
          </div>
        </div>
      </div>

      {countBlack > 0 && (
        <div className="bg-white rounded-2xl border border-surface-border overflow-hidden">
          <div className="px-5 py-3 border-b border-surface-border flex items-center gap-2">
            <Compass className="w-4 h-4 text-violet-600" />
            <h2 className="text-sm font-bold text-gray-700">Resumo por especificador</h2>
          </div>
          <div className="divide-y divide-surface-border">
            {Array.from(
              rows.reduce((m, r) => {
                if (!flags[r.id]) return m
                const k = r.architect_name ?? '__sem__'
                const prev = m.get(k) ?? { label: k === '__sem__' ? 'Sem especificador' : k, count: 0, total: 0 }
                m.set(k, { ...prev, count: prev.count + 1, total: prev.total + (r.final_value ?? r.quoted_value ?? 0) })
                return m
              }, new Map<string, { label: string; count: number; total: number }>()),
            )
              .sort(([a], [b]) => a === '__sem__' ? 1 : b === '__sem__' ? -1 : a.localeCompare(b, 'pt-BR'))
              .map(([k, g]) => (
                <div key={k} className="flex items-center justify-between px-5 py-2.5 text-sm">
                  <div>
                    <span className="font-medium text-gray-900">{g.label}</span>
                    <span className="ml-2 text-gray-400 text-xs">{g.count} orç.</span>
                  </div>
                  <span className="font-bold text-yellow-700">{formatCurrency(g.total)}</span>
                </div>
              ))}
          </div>
        </div>
      )}

      <div className="flex gap-2 items-center flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar cliente, nº ou especificador…"
            className="input pl-9 pr-8"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-2.5 text-gray-400">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setOnlyBlack(v => !v)}
          className={cn(
            'inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-sm font-medium transition-colors',
            onlyBlack ? 'bg-yellow-500 border-yellow-500 text-white' : 'border-surface-border bg-white text-gray-700 hover:border-gray-300',
          )}
        >
          <Tag className="w-3.5 h-3.5" />
          Só Black
        </button>
      </div>

      <div className="space-y-3">
        {groups.map(g => {
          const open = openGroups.has(g.key)
          return (
            <div key={g.key} className="bg-white rounded-2xl border border-surface-border overflow-hidden">
              <button
                type="button"
                onClick={() => toggleGroup(g.key)}
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-surface-secondary transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {open ? <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />}
                  <Compass className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                  <span className="font-semibold text-gray-900 text-sm truncate">{g.label}</span>
                  <span className="text-xs text-gray-400 shrink-0">{g.items.length} orç.</span>
                  {g.countBlack > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-yellow-100 text-yellow-700 border border-yellow-200 rounded px-1.5 py-0.5 shrink-0">
                      🖤 {g.countBlack}
                    </span>
                  )}
                </div>
                {g.total > 0 && (
                  <span className="text-sm font-bold text-yellow-700 shrink-0 ml-2">{formatCurrency(g.total)}</span>
                )}
              </button>

              {open && (
                <div className="border-t border-surface-border">
                  {g.items.map(r => (
                    <QuoteRow
                      key={r.id}
                      row={r}
                      checked={flags[r.id] ?? false}
                      onToggle={handleToggle}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })}
        {groups.length === 0 && (
          <div className="text-center py-16 text-gray-400 text-sm">Nenhum orçamento encontrado.</div>
        )}
      </div>
    </div>
  )
}
