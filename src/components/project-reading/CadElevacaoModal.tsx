'use client'

// Antes de gerar a vista: pra que parede está olhando, o pé-direito e a altura de cada objeto.
import { useState } from 'react'
import { alturaPadrao, montarVista, type ItemPlanta, type Medida, type Olhando } from '@/lib/project-reading/cad-elevacao'

export function CadElevacaoModal({ itens, unitToMeters, onVer, onOk, onCancel }: { itens: ItemPlanta[]; unitToMeters: number; onVer: (chaves: string[]) => void; onOk: (olhando: Olhando, peDireito: number, medidas: Medida[]) => void; onCancel: () => void }) {
  const [olhando, setOlhando] = useState<Olhando>('cima')
  const [pe, setPe] = useState('260')
  const [vendo, setVendo] = useState<number | null>(null)
  const ver = (i: number) => { setVendo(i); onVer(itens[i].chaves ?? []) }
  const [linhas, setLinhas] = useState(() => itens.map(i => {
    if (i.tipo !== 'movel') return { altura: '', piso: '0' }
    const [x0, y0, x1, y1] = i.caixa, m = alturaPadrao(i.nome, Math.max(x1 - x0, y1 - y0) * unitToMeters)
    return { altura: String(Math.round(m.altura * 100)), piso: String(Math.round(m.piso * 100)) }
  }))
  const cm = (t: string) => (parseFloat(t.replace(',', '.')) || 0) / 100
  const campo = 'w-16 text-xs border border-gray-300 rounded px-1.5 py-1 text-center text-gray-800'
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-end p-4">
      <form className="w-full max-w-sm max-h-[85vh] overflow-auto bg-white rounded-xl p-4 space-y-3 shadow-2xl border border-gray-200" onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') onCancel() }}
        onSubmit={e => { e.preventDefault(); onOk(olhando, cm(pe) || 2.6, linhas.map(l => ({ altura: cm(l.altura), piso: cm(l.piso) }))) }}>
        <p className="text-sm font-bold text-navy">Gerar vista</p>
        <label className="block text-[11px] text-gray-500">Olhando para a parede
          <select value={olhando} onChange={e => setOlhando(e.target.value as Olhando)} className="w-full text-sm border border-gray-300 rounded-lg px-2 py-1.5 text-gray-800 bg-white">
            <option value="cima">de cima (na planta)</option><option value="direita">da direita</option><option value="baixo">de baixo</option><option value="esquerda">da esquerda</option>
          </select></label>
        <label className="block text-[11px] text-gray-500">Pé-direito (cm)
          <input autoFocus inputMode="numeric" value={pe} onChange={e => setPe(e.target.value)} className="w-full text-sm border border-gray-300 rounded-lg px-2 py-1.5 text-gray-800" /></label>
        {(() => {
          const parede = montarVista(itens, itens.map(() => ({ altura: 0, piso: 0 })), olhando, 1, '#000')[0].pts
          return <p className="text-[11px] text-gray-600">Largura da parede na vista: <b>{((parede[2] - parede[0]) * unitToMeters).toFixed(2).replace('.', ',')} m</b></p>
        })()}
        <table className="w-full text-[11px] text-gray-600">
          <thead><tr className="text-gray-400"><th className="text-left font-normal">Objeto</th><th className="font-normal">Altura</th><th className="font-normal">Do piso</th></tr></thead>
          <tbody>
            {itens.map((it, i) => it.tipo === 'luminaria' || it.tipo === 'parede' ? null : (
              <tr key={i}><td className="py-0.5 pr-1"><button type="button" onClick={() => ver(i)} title="Mostrar na planta" className={`text-left rounded px-1 py-0.5 underline decoration-dotted ${vendo === i ? 'bg-blue-100 text-blue-800 font-medium' : 'hover:bg-gray-100'}`}>{it.nome}</button></td>
                {(['altura', 'piso'] as const).map(k => <td key={k} className="text-center"><input inputMode="numeric" value={linhas[i][k]} placeholder="—" onFocus={() => ver(i)} onChange={e => setLinhas(l => l.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} className={campo} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11px] text-gray-400">Medidas em cm. Clique no nome pra ver qual é na planta. Sem altura, o item não entra. Luminárias vão no teto.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="text-sm text-gray-600 border border-gray-200 rounded-lg px-3 py-1.5">Cancelar</button>
          <button type="submit" className="text-sm font-medium bg-brand-600 text-white rounded-lg px-4 py-1.5">Criar vista</button>
        </div>
      </form>
    </div>
  )
}
