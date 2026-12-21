'use client'
// Lista de ambientes: busca, um cartão por ambiente (abre e fecha) e as camadas
// de luz de cada um. Ocupa a altura que sobra na coluna.
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Search, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface LinhaAmbiente {
  id: number; nome: string; cor: string; m2: number
  itens: string[]
  camadas: { id: number; nome: string; cor: string; qtd: number; off: boolean; offGeral: boolean }[]
}

const limpo = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function CadAmbientesLista({ salas, selecionado, calculando, integrando, onSelecionar, onCalcular, onEditar, onIntegrar, onApagar, onCamada }: {
  salas: LinhaAmbiente[]; selecionado: number | null; calculando: number | null; integrando: number | null
  onSelecionar: (id: number) => void; onCalcular: (id: number) => void; onEditar: (id: number) => void
  onIntegrar: (id: number) => void; onApagar: (id: number) => void; onCamada: (sala: number, camada: number) => void
}) {
  const [busca, setBusca] = useState('')
  const [abertos, setAbertos] = useState<Set<number>>(new Set())
  const cartoes = useRef(new Map<number, HTMLDivElement>())
  const lista = useRef<HTMLDivElement>(null)
  // ambiente escolhido na planta: abre o cartão e rola até ele
  useEffect(() => {
    if (selecionado === null) return
    setAbertos(a => new Set(a).add(selecionado))
    const el = cartoes.current.get(selecionado), box = lista.current
    if (el && box) {
      const d = el.getBoundingClientRect().top - box.getBoundingClientRect().top
      if (d < 0 || d > box.clientHeight - 40) box.scrollTop += d
    }
  }, [selecionado])

  const q = limpo(busca.trim())
  const vistas = q ? salas.filter(s => limpo(`${s.nome} ${s.itens.join(' ')}`).includes(q)) : salas
  const todosAbertos = vistas.length > 0 && vistas.every(s => abertos.has(s.id))
  const virar = (id: number) => setAbertos(a => { const n = new Set(a); if (!n.delete(id)) n.add(id); return n })

  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
        <input value={busca} onChange={e => setBusca(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setBusca('') }}
          placeholder="Buscar ambiente ou luminária..." aria-label="Buscar ambiente" className="w-full text-xs border border-gray-200 rounded-lg pl-7 pr-7 py-1.5" />
        {busca && <button onClick={() => setBusca('')} title="Limpar busca" className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400"><X className="w-3.5 h-3.5" /></button>}
      </div>
      <div className="flex items-center text-[10px] text-gray-400 py-1">
        <span className="flex-1">{q ? `${vistas.length} de ${salas.length}` : `${salas.length} ambiente(s)`}</span>
        <button onClick={() => setAbertos(todosAbertos ? new Set() : new Set(vistas.map(s => s.id)))} className="text-brand-600 underline">{todosAbertos ? 'recolher todos' : 'expandir todos'}</button>
      </div>
      <div ref={lista} className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5">
        {vistas.map(s => {
          const aberto = abertos.has(s.id), pecas = s.camadas.length, apagadas = s.camadas.filter(c => c.off || c.offGeral).length
          return (
            <div key={s.id} ref={el => { if (el) cartoes.current.set(s.id, el); else cartoes.current.delete(s.id) }}
              className={cn('border rounded-lg', selecionado === s.id ? 'border-sky-400 bg-sky-50' : calculando === s.id ? 'border-amber-400 bg-amber-50/40' : 'border-gray-200')} style={{ borderLeft: `4px solid ${s.cor}` }}>
              <button onClick={() => { if (!aberto) onSelecionar(s.id); virar(s.id) }} aria-expanded={aberto} className="w-full flex items-center gap-1.5 px-2 py-1.5 text-left">
                <span className="flex-1 min-w-0 text-xs font-semibold text-gray-800 break-words">{s.nome}</span>
                {apagadas > 0 && apagadas <= pecas && <span className="text-[10px] text-amber-700 whitespace-nowrap">{apagadas} off</span>}
                <span className="text-[10px] text-gray-400 whitespace-nowrap">{s.m2.toFixed(2).replace('.', ',')} m²</span>
                <ChevronDown className={cn('w-3.5 h-3.5 text-gray-400 shrink-0 transition-transform', aberto && 'rotate-180')} />
              </button>
              {aberto && (
                <div className="px-2 pb-2 space-y-1.5">
                  {s.itens.length ? <div>{s.itens.map(t => <p key={t} className="text-[11px] text-gray-600">{t}</p>)}</div> : <p className="text-[11px] text-gray-400">Sem itens neste ambiente.</p>}
                  {s.camadas.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {s.camadas.map(c => (
                        <button key={c.id} onClick={() => onCamada(s.id, c.id)} disabled={c.offGeral} aria-pressed={!c.off && !c.offGeral}
                          title={c.offGeral ? 'Camada desligada no desenho todo' : c.off ? 'Ligar neste ambiente' : 'Desligar neste ambiente'}
                          className={cn('flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] disabled:opacity-50', c.off || c.offGeral ? 'border-gray-200 text-gray-400 line-through bg-white' : 'border-gray-300 text-gray-700 bg-white')}>
                          <span className="w-2 h-2 rounded-full" style={{ background: c.off || c.offGeral ? '#d1d5db' : c.cor }} /> {c.nome} · {c.qtd}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-3 text-[11px] border-t border-gray-100 pt-1.5">
                    <button onClick={() => onCalcular(s.id)} className={cn('underline', calculando === s.id ? 'text-amber-700 font-semibold' : 'text-brand-600')}>calcular luz</button>
                    <button onClick={() => onEditar(s.id)} className="text-brand-600 underline">editar</button>
                    <button onClick={() => onIntegrar(s.id)} title="Marcar paredes integradas com outro ambiente" className={cn('underline', integrando === s.id ? 'text-sky-700 font-semibold' : 'text-brand-600')}>integrar</button>
                    <button onClick={() => onApagar(s.id)} title="Apagar ambiente" className="ml-auto text-gray-300 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
        {!vistas.length && salas.length > 0 && <p className="text-[11px] text-gray-400 text-center py-4">Nenhum ambiente com "{busca}".</p>}
      </div>
    </div>
  )
}
