// Legenda de um recorte da planta: só o que está dentro da área marcada.
import type { CadModel } from './cad'
import type { Edits } from './cad-state'
import { coresDasFontes } from './cad-fontes'
import { midOfPath } from './cad-rooms'

type Area = [number, number, number, number]

/**
 * Devolve o desenho só com as luminárias, perfis, fitas, trilhos e fontes que
 * ficam dentro da área (o meio da peça decide). Ambientes e o resto ficam,
 * pra legenda ainda saber em que ambiente cada peça está.
 */
export function recortarEdits(e: Edits, model: CadModel, area: Area): Edits {
  const dentro = (x: number, y: number) => x >= area[0] && x <= area[2] && y >= area[1] && y <= area[3]
  const cp = e.cp.filter(c => {
    const o = model.objs[c.src]; if (!o) return false
    const [x0, y0, x1, y1] = o.bbox, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, m = c.xf
    return dentro(m[0] * mx + m[2] * my + m[4], m[1] * mx + m[3] * my + m[5])
  })
  const linear = new Set(['perfil', 'fita', 'trilho'])
  const mantidos = new Set(e.shapes.filter(s => linear.has(s.kind) && dentro(...midOfPath(s.pts))).map(s => s.id))
  const shapes = e.shapes.filter(s => {
    if (linear.has(s.kind)) return mantidos.has(s.id)
    // a fonte acompanha a fita que alimenta, mesmo guardada fora do recorte
    if (s.kind === 'fonte') return dentro(s.pts[0], s.pts[1]) || (s.link !== undefined && mantidos.has(s.link))
    return true
  })
  // a cor do driver depende de todos os modelos do desenho: grava antes de recortar
  const cores = coresDasFontes(e.shapes)
  return { ...e, cp, shapes: shapes.map(s => (s.kind === 'fonte' ? { ...s, cor: cores.get(s.id) } : s)) }
}
