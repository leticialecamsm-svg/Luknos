'use client'

import { Cable, Droplets, Lightbulb, Ruler, Thermometer, Zap, ArrowDownToLine, ArrowUpFromLine, ArrowDown, Palette, Pencil } from 'lucide-react'
import type { Spec } from '@/lib/project-reading/cad-state'
import { TIPOS_FITA, IPS, KELVINS, nomeDoPerfil, nomeDaFita } from '@/lib/project-reading/cad-perfil-nome'

export interface PerfilFita { spec: Spec; wm: string; volt: number }

function Grupo({ icone, titulo, children }: { icone: React.ReactNode; titulo: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-2 text-xs font-medium text-gray-500"><span className="text-brand-600">{icone}</span>{titulo}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  )
}
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={`flex items-center gap-1.5 text-xs rounded-lg border px-2.5 py-1.5 ${on ? 'border-brand-600 bg-brand-50 text-gray-900 font-semibold' : 'border-gray-200 text-gray-600 hover:border-brand-400'}`}>{children}</button>
}

/** Nome escrito pelo usuário + escolhas. Enquanto o nome não for mexido à mão, as escolhas o preenchem. */
export function CadPerfilFitaFields({ perfil, value, onChange, colunas = false, extra }: { perfil: boolean; value: PerfilFita; onChange: (v: PerfilFita) => void; colunas?: boolean; extra?: React.ReactNode /* cores, metragem e foto: ficam embaixo da coluna mais curta */ }) {
  const { spec, wm, volt } = value
  const automatico = (s: Spec, w: string, v: number) => (perfil ? nomeDoPerfil(s) : nomeDaFita(s, w, v))
  const set = (patch: Partial<Spec>, w = wm, v = volt) => {
    const s = { ...spec, ...patch }
    const livre = !spec.name.trim() || spec.name === 'Perfil + Fita' || spec.name === 'Fita LED' || spec.name === automatico(spec, wm, volt)
    const name = livre && (perfil || s.fitaTipo) ? automatico(s, w, v) : s.name
    onChange({ spec: { ...s, name, tapeModel: perfil && s.fitaTipo ? nomeDaFita(s, w, v) : s.tapeModel }, wm: w, volt: v })
  }
  const nome = (
    <label className="block space-y-1.5">
      <span className="flex items-center gap-2 text-xs font-medium text-gray-500"><Pencil className="w-4 h-4 text-brand-600" />{perfil ? 'Nome do perfil' : 'Nome da fita'}</span>
      <input value={spec.name} onChange={e => onChange({ ...value, spec: { ...spec, name: e.target.value } })} onKeyDown={e => { if (e.key !== 'Enter') e.stopPropagation() }} placeholder={perfil ? 'Perfil 25x14 Embutir PT 3m' : 'Fita COB 10W 12V 3.000K'} className="w-full text-sm font-semibold text-navy border border-gray-200 rounded-lg px-3 py-2 focus:border-brand-600 outline-none" />
      {perfil && spec.fitaTipo && <span className="flex items-center gap-1.5 text-xs text-gray-500"><Lightbulb className="w-3.5 h-3.5 text-amber-500" />{spec.tapeModel}</span>}
    </label>
  )
  const doPerfil = perfil && (
    <div className="space-y-3">
      <Grupo icone={<Ruler className="w-4 h-4" />} titulo="Medida do perfil">
        <input value={spec.perfilModelo ?? ''} onChange={e => set({ perfilModelo: e.target.value })} onKeyDown={e => { if (e.key !== 'Enter') e.stopPropagation() }} placeholder="Ex: 25x14, 17x16" className="w-full text-sm text-gray-900 border border-gray-200 rounded-lg px-3 py-1.5 focus:border-brand-600 outline-none" />
      </Grupo>
      <Grupo icone={<ArrowDownToLine className="w-4 h-4" />} titulo="Instalação">
        {([['Embutir', ArrowUpFromLine], ['Sobrepor', ArrowDownToLine], ['Pendente', ArrowDown]] as const).map(([m, I]) => <Chip key={m} on={spec.mounting === m} onClick={() => set({ mounting: m })}><I className="w-3.5 h-3.5" />{m}</Chip>)}
      </Grupo>
      <Grupo icone={<Palette className="w-4 h-4" />} titulo="Acabamento">
        {(['Branco', 'Preto'] as const).map(c => <Chip key={c} on={spec.acabamento === c} onClick={() => set({ acabamento: c })}><span className={`w-3.5 h-3.5 rounded-full border border-gray-400 ${c === 'Preto' ? 'bg-black' : 'bg-white'}`} />{c}</Chip>)}
      </Grupo>
    </div>
  )
  const daFita = (
    <div className="space-y-3">
      <Grupo icone={<Lightbulb className="w-4 h-4" />} titulo="Fita">{TIPOS_FITA.map(t => <Chip key={t} on={spec.fitaTipo === t} onClick={() => set({ fitaTipo: t })}>{t}</Chip>)}</Grupo>
      <Grupo icone={<Zap className="w-4 h-4" />} titulo="Potência">
        <span className="flex items-center gap-2 text-sm text-gray-500"><input inputMode="decimal" value={wm} onChange={e => set({}, e.target.value)} onKeyDown={e => { if (e.key !== 'Enter') e.stopPropagation() }} className="w-20 text-sm text-gray-900 border border-gray-200 rounded-lg px-2 py-1.5 text-center" />W/m</span>
      </Grupo>
      <Grupo icone={<Cable className="w-4 h-4" />} titulo="Tensão">{[12, 24, 220].map(v => <Chip key={v} on={volt === v} onClick={() => set({}, wm, v)}>{v}V</Chip>)}</Grupo>
      <Grupo icone={<Thermometer className="w-4 h-4" />} titulo="Cor da luz">{KELVINS.map(k => <Chip key={k} on={spec.light === k} onClick={() => set({ light: k })}>{k.replace(/(\d)(\d{3})/, '$1.$2')}</Chip>)}</Grupo>
      <Grupo icone={<Droplets className="w-4 h-4" />} titulo="Proteção">{IPS.map(i => <Chip key={i} on={spec.ip === i} onClick={() => set({ ip: i })}>{i}</Chip>)}</Grupo>
    </div>
  )
  return (
    <div className="space-y-4">
      {nome}
      {colunas && perfil
        ? <div className="grid gap-6 md:grid-cols-2 items-start"><div className="space-y-3">{doPerfil}{extra}</div>{daFita}</div>
        : <div className="space-y-3">{doPerfil}{daFita}{extra}</div>}
    </div>
  )
}
