'use client'
// Painel flutuante sobre a planta: cria as camadas de luz, liga/desliga e escolhe
// em qual entram as próximas luminárias.
import { useState } from 'react'
import { ChevronDown, Eye, EyeOff, Layers, Pencil, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface LinhaCamada { id: number; nome: string; cor: string; off: boolean; qtd: number }

export function CadCamadasLuz({ linhas, ativa, nSelecionadas, onAtivar, onAlternar, onSo, onTodas, onNova, onRenomear, onApagar, onMover }: {
  linhas: LinhaCamada[]; ativa: number; nSelecionadas: number
  onAtivar: (id: number) => void; onAlternar: (id: number) => void; onSo: (id: number) => void; onTodas: () => void
  onNova: () => void; onRenomear: (id: number) => void; onApagar: (id: number) => void; onMover: (id: number) => void
}) {
  const [aberto, setAberto] = useState(false)
  const desligadas = linhas.filter(l => l.off).length
  const para = { onMouseDown: stop, onMouseUp: stop, onClick: stop, onDoubleClick: stop, onContextMenu: stop }
  return (
    <div {...para} className="absolute right-2 bottom-2 z-10 flex flex-col items-end gap-1 cursor-default text-xs">
      {aberto && (
        <div className="w-72 bg-white border border-gray-200 rounded-xl shadow-xl p-2 text-gray-700">
          <div className="flex items-center gap-2 px-1 pb-1">
            <p className="font-bold text-navy flex-1">Camadas de luz</p>
            {desligadas > 0 && <button onClick={onTodas} className="text-[11px] text-brand-600 underline">ligar todas</button>}
          </div>
          <div className="max-h-56 overflow-y-auto">
            {linhas.map(l => (
              <div key={l.id} className={cn('group flex items-center gap-1.5 rounded-lg px-1 py-1', ativa === l.id ? 'bg-brand-50' : 'hover:bg-gray-50')}>
                <button onClick={() => onAlternar(l.id)} title={l.off ? 'Ligar' : 'Desligar'} aria-label={`${l.off ? 'Ligar' : 'Desligar'} ${l.nome}`} className={l.off ? 'text-gray-300' : 'text-brand-600'}>{l.off ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: l.cor }} />
                <button onClick={() => onAtivar(l.id)} title="Colocar as próximas luminárias nesta camada" className={cn('flex-1 min-w-0 truncate text-left', l.off && 'text-gray-400', ativa === l.id && 'font-semibold')}>{l.nome}</button>
                <span className="text-[10px] text-gray-400">{l.qtd}</span>
                {nSelecionadas > 0 && <button onClick={() => onMover(l.id)} title="Mover a seleção pra esta camada" className="text-[10px] text-sky-700 underline">mover</button>}
                <button onClick={() => onSo(l.id)} title="Mostrar só esta camada" className="text-[10px] text-brand-600 underline">só esta</button>
                {l.id !== 0 ? (<>
                  <button onClick={() => onRenomear(l.id)} title="Renomear" className="text-gray-300 hover:text-gray-600"><Pencil className="w-3 h-3" /></button>
                  <button onClick={() => onApagar(l.id)} title="Apagar a camada (as luminárias ficam)" className="text-gray-300 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
                </>) : <span className="w-[30px]" />}
              </div>
            ))}
          </div>
          <button onClick={onNova} className="w-full mt-1 flex items-center justify-center gap-1 border border-dashed border-gray-300 rounded-lg py-1 hover:bg-gray-50"><Plus className="w-3.5 h-3.5" /> Nova camada</button>
          <p className="text-[10px] text-gray-400 px-1 pt-1">As próximas luminárias entram na camada destacada. Pra mudar de camada, selecione na planta e clique em "mover".</p>
        </div>
      )}
      <button onClick={() => setAberto(a => !a)} className={cn('flex items-center gap-1.5 bg-white border rounded-lg shadow px-2.5 py-1.5 font-medium text-gray-700', desligadas ? 'border-amber-400' : 'border-gray-200')}>
        <Layers className="w-3.5 h-3.5" /> Camadas de luz
        {desligadas > 0 && <span className="text-[10px] text-amber-700">{desligadas} desligada(s)</span>}
        <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', !aberto && 'rotate-180')} />
      </button>
    </div>
  )
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation()
