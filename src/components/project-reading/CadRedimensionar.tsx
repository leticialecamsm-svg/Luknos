'use client'

// Botão "Medidas" das formas desenhadas: digita largura e altura (ou diâmetro, ou comprimento).
import { useState } from 'react'
import { Ruler } from 'lucide-react'
import { caixaDe, comTamanho } from '@/lib/project-reading/cad-redim'
import type { Shape } from '@/lib/project-reading/cad-state'

export function CadRedimensionar({ shapes, unitToMeters, onOk }: { shapes: Shape[]; unitToMeters: number; onOk: (s: Shape[]) => void }) {
  const [v, setV] = useState<null | { a: string; b: string }>(null)
  const um = shapes.length === 1 ? shapes[0] : null
  const reta = um && um.kind === 'line' && um.pts.length === 4 ? um : null
  const [x0, y0, x1, y1] = caixaDe(shapes)
  const fmt = (n: number) => (n * unitToMeters).toFixed(2).replace('.', ',')
  const num = (t: string) => (parseFloat(t.replace(',', '.')) || 0) / unitToMeters
  const circulo = um?.kind === 'circle'
  const abrir = () => setV({ a: reta ? fmt(Math.hypot(reta.pts[2] - reta.pts[0], reta.pts[3] - reta.pts[1])) : fmt(x1 - x0), b: fmt(y1 - y0) })
  const aplicar = () => {
    if (!v) return
    const a = num(v.a), b = num(v.b)
    if (reta) {
      const [ax, ay, bx, by] = reta.pts, L = Math.hypot(bx - ax, by - ay)
      if (a > 0 && L) onOk([{ ...reta, pts: [ax, ay, ax + ((bx - ax) / L) * a, ay + ((by - ay) / L) * a] }])
    } else if (circulo) { if (a > 0) onOk([{ ...um!, pts: [um!.pts[0], um!.pts[1], a / 2] }]) }
    else onOk(comTamanho(shapes, a, b))
    setV(null)
  }
  const campo = (k: 'a' | 'b', rotulo: string, foco = false) => (
    <label className="flex items-center gap-1">{rotulo}
      <input autoFocus={foco} inputMode="decimal" value={v![k]} onFocus={e => e.target.select()} onChange={e => setV({ ...v!, [k]: e.target.value })}
        onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') aplicar(); if (e.key === 'Escape') setV(null) }} className="w-14 border border-gray-200 rounded px-1.5 py-1 text-center" />
    </label>
  )
  if (!v) return <button onClick={abrir} title="Mudar o tamanho" className="flex items-center gap-1 text-[11px] ml-1 px-2 py-1 rounded-lg bg-violet-50 text-violet-700 border border-violet-200"><Ruler className="w-3.5 h-3.5" />Medidas</button>
  return (
    <span className="flex items-center gap-1.5 text-[11px] text-navy-muted ml-1">
      {campo('a', reta ? 'Comprimento' : circulo ? 'Diâmetro' : 'Largura', true)}
      {!reta && !circulo && campo('b', 'Altura')}
      m
      <button onClick={aplicar} className="px-2 py-1 rounded-lg bg-brand-600 text-white">OK</button>
    </span>
  )
}
