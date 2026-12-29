'use client'

import { Cable, Droplets, Lightbulb, Ruler, Thermometer, Zap, ArrowDownToLine, ArrowUpFromLine, ArrowDown } from 'lucide-react'
import type { Spec } from '@/lib/project-reading/cad-state'
import { PERFIS, TIPOS_FITA, IPS, KELVINS, nomeDoPerfil, nomeDaFita } from '@/lib/project-reading/cad-perfil-nome'

export interface PerfilFita { spec: Spec; wm: string; volt: number }

function Grupo({ icone, titulo, children }: { icone: React.ReactNode; titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <span title={titulo} className="w-7 h-7 shrink-0 rounded-lg bg-gray-100 text-gray-500 flex items-center justify-center">{icone}</span>
      <div className="flex-1 min-w-0"><p className="text-[10px] text-gray-400 leading-3 mb-1">{titulo}</p><div className="flex flex-wrap gap-1">{children}</div></div>
    </div>
  )
}
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={`flex items-center gap-1 text-xs rounded-full border px-2.5 py-1 ${on ? 'border-brand-600 bg-brand-600 text-white font-semibold' : 'border-gray-200 text-gray-600 hover:border-brand-400'}`}>{children}</button>
}

/** Escolhas que montam o nome do perfil e da fita. */
export function CadPerfilFitaFields({ perfil, value, onChange }: { perfil: boolean; value: PerfilFita; onChange: (v: PerfilFita) => void }) {
  const { spec, wm, volt } = value
  // cada escolha refaz os nomes: perfil sem modelo (desenho antigo) mantém o nome que tinha
  const set = (patch: Partial<Spec>, w = wm, v = volt) => {
    const s = { ...spec, ...patch }
    const temFita = !!s.fitaTipo
    if (perfil) onChange({ spec: { ...s, name: s.perfilModelo ? nomeDoPerfil(s) : s.name, tapeModel: temFita ? nomeDaFita(s, w, v) : s.tapeModel }, wm: w, volt: v })
    else onChange({ spec: { ...s, name: temFita ? nomeDaFita(s, w, v) : s.name }, wm: w, volt: v })
  }
  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-gray-900 text-white px-3 py-2 space-y-0.5">
        {perfil && <p className="text-sm font-bold">{spec.name}</p>}
        <p className={perfil ? 'text-xs text-amber-300' : 'text-sm font-bold'}>{(perfil ? spec.tapeModel : spec.name) || 'escolha o tipo da fita'}</p>
      </div>
      {perfil && (<>
        <Grupo icone={<Ruler className="w-4 h-4" />} titulo="Perfil">{PERFIS.map(p => <Chip key={p} on={spec.perfilModelo === p} onClick={() => set({ perfilModelo: p })}>{p}</Chip>)}</Grupo>
        <Grupo icone={<ArrowDownToLine className="w-4 h-4" />} titulo="Instalação">
          {([['Embutir', ArrowUpFromLine], ['Sobrepor', ArrowDownToLine], ['Pendente', ArrowDown]] as const).map(([m, I]) => <Chip key={m} on={spec.mounting === m} onClick={() => set({ mounting: m })}><I className="w-3 h-3" />{m}</Chip>)}
        </Grupo>
        <Grupo icone={<span className="w-4 h-4 rounded-full border border-gray-500 bg-gradient-to-r from-white from-50% to-black to-50%" />} titulo="Acabamento">
          {([['Branco', 'BR'], ['Preto', 'PT']] as const).map(([c, s]) => <Chip key={c} on={spec.acabamento === c} onClick={() => set({ acabamento: c })}>{s} · {c}</Chip>)}
        </Grupo>
        <hr className="border-gray-100" />
      </>)}
      <Grupo icone={<Lightbulb className="w-4 h-4" />} titulo="Fita">{TIPOS_FITA.map(t => <Chip key={t} on={spec.fitaTipo === t} onClick={() => set({ fitaTipo: t })}>{t}</Chip>)}</Grupo>
      <div className="grid grid-cols-2 gap-2">
        <Grupo icone={<Zap className="w-4 h-4" />} titulo="Potência">
          <span className="flex items-center gap-1 text-xs text-gray-500"><input autoFocus inputMode="decimal" value={wm} onChange={e => set({}, e.target.value)} onKeyDown={e => { if (e.key !== 'Enter') e.stopPropagation() }} className="w-16 text-sm text-gray-900 border border-gray-200 rounded-lg px-2 py-1 text-center" />W/m</span>
        </Grupo>
        <Grupo icone={<Cable className="w-4 h-4" />} titulo="Tensão">{[12, 24, 220].map(v => <Chip key={v} on={volt === v} onClick={() => set({}, wm, v)}>{v}V</Chip>)}</Grupo>
      </div>
      <Grupo icone={<Thermometer className="w-4 h-4" />} titulo="Cor da luz">{KELVINS.map(k => <Chip key={k} on={spec.light === k} onClick={() => set({ light: k })}>{k.replace(/(\d)(\d{3})/, '$1.$2')}</Chip>)}</Grupo>
      <Grupo icone={<Droplets className="w-4 h-4" />} titulo="Proteção">{IPS.map(i => <Chip key={i} on={spec.ip === i} onClick={() => set({ ip: i })}>{i}</Chip>)}</Grupo>
    </div>
  )
}
