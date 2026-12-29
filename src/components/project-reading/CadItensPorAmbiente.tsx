'use client'

// A legenda aberta por ambiente: cada linha é um item daquele ambiente, pra achar, editar ou tirar.
import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Pencil, Trash2, Crosshair } from 'lucide-react'
import { describe, type Item } from '@/lib/project-reading/cad-legend'

export function CadItensPorAmbiente({ items, miniatura, onVer, onEditar, onTirar }: {
  items: Item[]
  miniatura: (i: Item) => ReactNode
  onVer: (keys: string[]) => void
  onEditar: (i: Item, keys: string[]) => void
  /** null = este item não se tira daqui (luz de estante) */
  onTirar: (i: Item, ambiente: string, keys: string[]) => (() => void) | null
}) {
  const [fechados, setFechados] = useState<string[]>([])
  const salas = Array.from(new Set(items.flatMap(i => Object.keys(i.porAmbiente))))
    .sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b, 'pt-BR', { numeric: true }))
  return (
    <div className="max-h-[28rem] overflow-y-auto space-y-1.5">
      {salas.map(sala => {
        const linhas = items.filter(i => i.porAmbiente[sala]), aberta = !fechados.includes(sala)
        const todas = Array.from(new Set(linhas.flatMap(i => i.porAmbiente[sala].keys ?? [])))
        return (
          <div key={sala} className="border border-gray-200 rounded-lg">
            <div className="flex items-center gap-1 px-2 py-1.5 bg-gray-50 rounded-t-lg">
              <button type="button" onClick={() => setFechados(f => (aberta ? [...f, sala] : f.filter(x => x !== sala)))} className="flex-1 min-w-0 flex items-center gap-1 text-left">
                {aberta ? <ChevronDown className="w-3.5 h-3.5 text-gray-400" /> : <ChevronRight className="w-3.5 h-3.5 text-gray-400" />}
                <span className="text-xs font-bold text-navy truncate">{sala || 'Sem ambiente'}</span>
              </button>
              <button type="button" onClick={() => onVer(todas)} title="Ver este ambiente na planta" className="text-gray-400 hover:text-brand-600"><Crosshair className="w-3.5 h-3.5" /></button>
            </div>
            {aberta && linhas.map(i => {
              const p = i.porAmbiente[sala], keys = Array.from(new Set(p.keys ?? [])), tirar = onTirar(i, sala, keys)
              const linear = i.kind === 'perfil' || i.kind === 'fita' || i.kind === 'trilho'
              return (
                <div key={i.key} className="flex items-center gap-2 px-2 py-1 border-t border-gray-100">
                  {miniatura(i)}
                  <button type="button" onClick={() => onVer(keys)} title="Mostrar na planta" className="flex-1 min-w-0 text-left text-xs text-gray-800 hover:text-brand-700 leading-tight">{describe(i)}</button>
                  <b className="text-xs text-gray-800 whitespace-nowrap">{linear && !i.semMetros ? `${p.meters.toFixed(2).replace('.', ',')} m` : `${p.qty} un`}</b>
                  <button type="button" onClick={() => onEditar(i, keys)} title="Editar só os deste ambiente" className="text-gray-400 hover:text-brand-600"><Pencil className="w-3.5 h-3.5" /></button>
                  {tirar && <button type="button" onClick={tirar} title="Tirar deste ambiente (dá pra desfazer)" className="text-gray-300 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>}
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
