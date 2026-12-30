'use client'

// Antes de gerar PDF ou apresentação: o que ficou sem ambiente (pode faltar no orçamento do cômodo).
import { AlertTriangle, Crosshair, X } from 'lucide-react'

export interface Orfao { key: string; nome: string; medida: string; podeMover: boolean }

export function CadSemAmbiente({ itens, salas, onVer, onPor, onGerar, onFechar }: {
  itens: Orfao[]; salas: string[]
  onVer: (key: string) => void; onPor: (key: string, sala: string) => void; onGerar: () => void; onFechar: () => void
}) {
  return (
    <div className="fixed left-4 bottom-4 z-[60] w-[24rem] max-w-[calc(100vw-2rem)] bg-white border border-amber-300 rounded-xl shadow-2xl">
      <div className="flex items-start gap-2 p-3 border-b border-amber-100">
        <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
        <div className="flex-1">
          <p className="text-sm font-bold text-navy">{itens.length ? `${itens.length} ${itens.length === 1 ? 'objeto sem ambiente' : 'objetos sem ambiente'}` : 'Tudo com ambiente'}</p>
          {itens.length > 0 && <p className="text-[11px] text-gray-500">Eles não entram na lista de nenhum ambiente. Confira antes de gerar.</p>}
        </div>
        <button onClick={onFechar} title="Fechar" className="text-gray-400 hover:text-gray-700"><X className="w-4 h-4" /></button>
      </div>
      <div className="max-h-64 overflow-y-auto">
        {itens.map(i => (
          <div key={i.key} className="flex items-center gap-2 px-3 py-1.5 border-b border-gray-100 text-xs">
            <button onClick={() => onVer(i.key)} className="flex-1 min-w-0 flex items-center gap-1.5 text-left text-gray-800 hover:text-brand-700" title="Mostrar na planta">
              <Crosshair className="w-3.5 h-3.5 shrink-0 text-gray-400" /><span className="leading-tight">{i.nome} <b>{i.medida}</b></span>
            </button>
            {i.podeMover && (
              <select value="" onChange={e => { if (e.target.value) onPor(i.key, e.target.value) }} className="text-[11px] border border-gray-200 rounded px-1 py-1 bg-white text-gray-600 max-w-[8rem]">
                <option value="">Pôr em…</option>
                {salas.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
          </div>
        ))}
      </div>
      <div className="p-3 flex justify-end">
        <button onClick={onGerar} className={itens.length ? 'text-xs font-medium border border-amber-400 text-amber-700 rounded-lg px-3 py-1.5' : 'text-xs font-semibold bg-brand-600 text-white rounded-lg px-3 py-1.5'}>{itens.length ? 'Gerar mesmo assim' : 'Gerar'}</button>
      </div>
    </div>
  )
}
