'use client'

import { useState } from 'react'
import { ArrowUp, ArrowDown } from 'lucide-react'

export interface EscolhaProjeto { id: string; nome: string; soma: boolean }

// escolhe quais desenhos da pasta entram no PDF ou na apresentação, e em que ordem
export function CadProjetoModal({ tipo, pasta, desenhos, onClose, onGerar }: {
  tipo: 'pdf' | 'apresentacao'; pasta: string; desenhos: { id: string; name: string }[]
  onClose: () => void; onGerar: (lista: EscolhaProjeto[], resumo: boolean) => void
}) {
  const [lista, setLista] = useState(() => [...desenhos].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true })).map(d => ({ id: d.id, nome: d.name, entra: true, soma: true })))
  const [resumo, setResumo] = useState(true)
  const mudar = (i: number, x: Partial<(typeof lista)[number]>) => setLista(l => l.map((d, k) => (k === i ? { ...d, ...x } : d)))
  const mover = (i: number, p: number) => setLista(l => { const n = [...l], j = i + p; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n })
  const escolhidos = lista.filter(d => d.entra)

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl p-5 space-y-3 max-h-[90vh] overflow-auto" onClick={e => e.stopPropagation()}>
        <p className="font-bold text-navy">{tipo === 'pdf' ? 'PDF' : 'Apresentação'} da pasta — {pasta}</p>
        <p className="text-xs text-gray-500">{tipo === 'pdf' ? 'Cada desenho sai com as páginas, o papel e a legenda que você configurou nele.' : 'Uma capa, as páginas de cada desenho e uma página final. Textos e imagens que você salvou em cada desenho entram junto.'}</p>
        <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl">
          {lista.map((d, i) => (
            <div key={d.id} className="flex items-center gap-2 px-3 py-2">
              <label className="flex items-center gap-2 flex-1 min-w-0 text-sm text-navy"><input type="checkbox" checked={d.entra} onChange={e => mudar(i, { entra: e.target.checked })} /><span className="truncate">{d.nome}</span></label>
              {tipo === 'pdf' && resumo && d.entra && <label className="flex items-center gap-1 text-[11px] text-gray-500"><input type="checkbox" checked={d.soma} onChange={e => mudar(i, { soma: e.target.checked })} />soma no resumo</label>}
              <button onClick={() => mover(i, -1)} disabled={i === 0} title="Subir" className="text-gray-400 disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
              <button onClick={() => mover(i, 1)} disabled={i === lista.length - 1} title="Descer" className="text-gray-400 disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
            </div>
          ))}
        </div>
        {tipo === 'pdf' && (<>
          <label className="flex items-center gap-2 text-sm text-navy"><input type="checkbox" checked={resumo} onChange={e => setResumo(e.target.checked)} />Resumo para orçamento somando tudo, no fim</label>
          {resumo && <p className="text-[11px] text-amber-800 bg-amber-50 rounded-lg px-3 py-2">Se uma vista mostra peças que já estão na planta, desmarque “soma no resumo” nela pra não contar duas vezes.</p>}
        </>)}
        <div className="flex gap-2">
          <button disabled={!escolhidos.length} onClick={() => onGerar(escolhidos, resumo)} className="flex-1 bg-brand-600 text-white rounded-lg py-2 text-sm font-medium disabled:opacity-40">Gerar ({escolhidos.length})</button>
          <button onClick={onClose} className="px-4 text-sm text-gray-600">Cancelar</button>
        </div>
      </div>
    </div>
  )
}
