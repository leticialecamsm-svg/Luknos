'use client'

// Portas, nichos e luz de uma estante, clicando em cada vão.
import { useState } from 'react'
import { DoorClosed, Lightbulb, Square, CircleDot } from 'lucide-react'
import { resumoLuz, type CfgEstante, type Estante } from '@/lib/project-reading/cad-estante'
import { dimensionarFonte } from '@/lib/project-reading/cad-tape'

const FERRAMENTAS = [['aberto', 'Nicho aberto', Square], ['porta', 'Porta fechada', DoorClosed], ['fita', 'Fita LED', Lightbulb], ['spot', 'Spot', CircleDot]] as const
const campo = 'w-full text-sm border border-gray-200 rounded-lg px-2 py-1.5 text-gray-900'

export function CadEstanteModal({ estante: e, inicial, onOk, onCancel }: { estante: Estante; inicial: CfgEstante; onOk: (c: CfgEstante) => void; onCancel: () => void }) {
  const [cfg, setCfg] = useState(inicial)
  const [ferramenta, setFerramenta] = useState<(typeof FERRAMENTAS)[number][0]>('porta')
  const aplicar = (chaves: string[]) => setCfg(c => {
    const portas = new Set(c.portas), luz = { ...c.luz }
    for (const k of chaves) {
      if (ferramenta === 'porta') { portas.add(k); delete luz[k] }
      else if (ferramenta === 'aberto') { portas.delete(k); delete luz[k] }
      else { portas.delete(k); luz[k] = ferramenta }
    }
    return { ...c, portas: Array.from(portas), luz }
  })
  const linhas = Array.from({ length: e.n + 1 }, (_, i) => e.n - i) // de cima pra baixo
  const colunas = Array.from({ length: e.k }, (_, i) => i)
  const r = resumoLuz(e, cfg)
  const fonte = r.fitas && cfg.wm > 0 && cfg.volt !== 220 ? dimensionarFonte(r.metros, cfg.wm) : null
  return (
    <div data-nozoom className="fixed inset-0 z-[90] bg-black/50 flex items-center justify-center p-3" onMouseDown={ev => ev.stopPropagation()} onClick={onCancel} onKeyDown={ev => ev.stopPropagation()}>
      <form className="w-full max-w-lg max-h-full overflow-y-auto bg-white rounded-2xl shadow-2xl p-5 space-y-4" onClick={ev => ev.stopPropagation()} onSubmit={ev => { ev.preventDefault(); onOk(cfg) }}>
        <div>
          <p className="text-base font-bold text-navy">Estante — portas, nichos e luz</p>
          <p className="text-xs text-gray-500">Escolha abaixo e clique nos vãos (o número da linha e da coluna aplica de uma vez).</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FERRAMENTAS.map(([id, nome, I]) => <button key={id} type="button" onClick={() => setFerramenta(id)} className={`flex items-center gap-1.5 text-xs rounded-lg border px-2.5 py-1.5 ${ferramenta === id ? 'border-brand-600 bg-brand-50 font-semibold text-gray-900' : 'border-gray-200 text-gray-600'}`}><I className="w-3.5 h-3.5" />{nome}</button>)}
        </div>
        <div className="grid gap-1" style={{ gridTemplateColumns: `1.5rem repeat(${e.k}, minmax(0, 1fr))` }}>
          <button type="button" title="Todos" onClick={() => aplicar(linhas.flatMap(l => colunas.map(c => `${l},${c}`)))} className="text-[10px] text-gray-400">todos</button>
          {colunas.map(c => <button key={c} type="button" onClick={() => aplicar(linhas.map(l => `${l},${c}`))} className="text-[10px] text-gray-400 hover:text-brand-600">{c + 1}</button>)}
          {linhas.map(l => [
            <button key={'l' + l} type="button" onClick={() => aplicar(colunas.map(c => `${l},${c}`))} className="text-[10px] text-gray-400 hover:text-brand-600">{l + 1}</button>,
            ...colunas.map(c => {
              const k = `${l},${c}`, porta = cfg.portas.includes(k), luz = cfg.luz[k]
              return (
                <button key={k} type="button" onClick={() => aplicar([k])} className={`h-12 rounded border flex items-center justify-center ${porta ? 'bg-[#e8d9c0] border-[#b59c78] text-[#7a6343]' : 'bg-[#8a7458] border-[#6d5a43] text-white/60'}`}>
                  {porta ? <DoorClosed className="w-4 h-4" /> : luz === 'fita' ? <span className="self-start mt-1 h-1.5 w-4/5 rounded bg-amber-300 shadow-[0_4px_10px_#fbbf24]" /> : luz === 'spot' ? <span className="self-start mt-1 h-2.5 w-2.5 rounded-full bg-amber-300 shadow-[0_4px_10px_#fbbf24]" /> : <span className="text-[10px]">aberto</span>}
                </button>
              )
            }),
          ])}
        </div>
        {r.fitas > 0 && (
          <div className="grid grid-cols-[1fr_5rem_5rem] gap-2 text-[11px] text-gray-500">
            <label>Fita<input value={cfg.fita} onChange={ev => setCfg({ ...cfg, fita: ev.target.value })} className={campo} /></label>
            <label>W/m<input inputMode="decimal" defaultValue={cfg.wm} onChange={ev => setCfg({ ...cfg, wm: Number(ev.target.value.replace(',', '.')) || 0 })} className={campo} /></label>
            <label>Tensão<select value={cfg.volt} onChange={ev => setCfg({ ...cfg, volt: Number(ev.target.value) })} className={campo}>{[12, 24, 220].map(v => <option key={v} value={v}>{v}V</option>)}</select></label>
          </div>
        )}
        {r.spots > 0 && (
          <div className="grid grid-cols-[1fr_5rem] gap-2 text-[11px] text-gray-500">
            <label>Spot<input value={cfg.spot} onChange={ev => setCfg({ ...cfg, spot: ev.target.value })} className={campo} /></label>
            <label>Potência<input value={cfg.spotW} onChange={ev => setCfg({ ...cfg, spotW: ev.target.value })} className={campo} /></label>
          </div>
        )}
        {(r.fitas > 0 || r.spots > 0) && <p className="text-xs text-gray-600 bg-gray-50 rounded-lg p-2">Na legenda: {[r.fitas ? `${r.metros.toFixed(2).replace('.', ',')} m de fita` : '', fonte ? `${fonte.quantidade} fonte(s) de ${fonte.potencia}W` : '', r.spots ? `${r.spots} spot(s)` : ''].filter(Boolean).join(' · ')}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="text-sm text-gray-600 border border-gray-200 rounded-lg px-3 py-1.5">Cancelar</button>
          <button type="submit" className="text-sm font-medium bg-brand-600 text-white rounded-lg px-4 py-1.5">Salvar</button>
        </div>
      </form>
    </div>
  )
}
