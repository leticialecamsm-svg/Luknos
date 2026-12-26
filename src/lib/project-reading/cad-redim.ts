// Redimensionar formas já desenhadas: pelas alças na própria forma ou digitando as medidas.
import type { Shape } from './cad-state'

export type Caixa = [number, number, number, number] // x0, y0, x1, y1
const TIPOS = new Set(['line', 'rect', 'circle', 'area', 'arrow'])

/** As formas escolhidas, mais os preenchimentos feitos só a partir delas. null = tem algo que não redimensiona. */
export function paraRedimensionar(todas: Shape[], ids: number[]): Shape[] | null {
  const alvo = new Set(ids)
  const sel = todas.filter(s => alvo.has(s.id))
  if (!sel.length || sel.length !== ids.length || sel.some(s => !TIPOS.has(s.kind))) return null
  return todas.filter(s => alvo.has(s.id) || (s.kind === 'area' && !!s.fonte?.length && s.fonte.every(i => alvo.has(i))))
}

export function caixaDe(shapes: Shape[]): Caixa {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const por = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  for (const s of shapes) {
    if (s.kind === 'circle') { const [x, y, r] = s.pts; por(x - r, y - r); por(x + r, y + r) }
    else for (let i = 0; i + 1 < s.pts.length; i += 2) por(s.pts[i], s.pts[i + 1])
  }
  return [x0, y0, x1, y1]
}

/** Leva tudo da caixa `de` pra caixa `para`. */
export function esticar(shapes: Shape[], de: Caixa, para: Caixa): Shape[] {
  const w = de[2] - de[0], h = de[3] - de[1]
  const sx = w > 1e-9 ? (para[2] - para[0]) / w : 1, sy = h > 1e-9 ? (para[3] - para[1]) / h : 1
  const X = (x: number) => para[0] + (x - de[0]) * sx, Y = (y: number) => para[1] + (y - de[1]) * sy
  return shapes.map(s => {
    if (s.kind === 'circle') return { ...s, pts: [X(s.pts[0]), Y(s.pts[1]), s.pts[2] * Math.sqrt(Math.abs(sx * sy))] }
    return { ...s, pts: s.pts.map((v, i) => (i % 2 ? Y(v) : X(v))) }
  })
}

export type Alca = { x: number; y: number; ponto?: number; lados?: [-1 | 0 | 1, -1 | 0 | 1] }

/** Onde ficam as alças: nos vértices (linha sozinha), nos quatro quadrantes (círculo) ou na caixa em volta. */
export function alcasDe(shapes: Shape[]): Alca[] {
  const um = shapes.length === 1 ? shapes[0] : null
  if (um && (um.kind === 'line' || um.kind === 'arrow') && um.pts.length <= 24)
    return Array.from({ length: um.pts.length / 2 }, (_, i) => ({ x: um.pts[i * 2], y: um.pts[i * 2 + 1], ponto: i }))
  if (um?.kind === 'circle') { const [x, y, r] = um.pts; return [[r, 0], [0, r], [-r, 0], [0, -r]].map(([dx, dy]) => ({ x: x + dx, y: y + dy })) }
  const [x0, y0, x1, y1] = caixaDe(shapes), out: Alca[] = []
  for (const sx of [-1, 0, 1] as const) for (const sy of [-1, 0, 1] as const) {
    if ((!sx && !sy) || (x1 - x0 < 1e-9 && sx) || (y1 - y0 < 1e-9 && sy)) continue
    out.push({ x: sx < 0 ? x0 : sx > 0 ? x1 : (x0 + x1) / 2, y: sy < 0 ? y0 : sy > 0 ? y1 : (y0 + y1) / 2, lados: [sx, sy] })
  }
  return out
}

/** Arrasta a alça `i` até (x, y). O lado oposto fica parado; `min` evita virar do avesso. */
export function arrastarAlca(shapes: Shape[], i: number, x: number, y: number, min: number): Shape[] {
  const a = alcasDe(shapes)[i]
  if (!a) return shapes
  if (a.ponto !== undefined) { const s = shapes[0], pts = [...s.pts]; pts[a.ponto * 2] = x; pts[a.ponto * 2 + 1] = y; return [{ ...s, pts }] }
  if (!a.lados) { const s = shapes[0]; return [{ ...s, pts: [s.pts[0], s.pts[1], Math.max(min, Math.hypot(x - s.pts[0], y - s.pts[1]))] }] }
  const de = caixaDe(shapes), para: Caixa = [...de]
  const [sx, sy] = a.lados
  if (sx < 0) para[0] = Math.min(x, de[2] - min); if (sx > 0) para[2] = Math.max(x, de[0] + min)
  if (sy < 0) para[1] = Math.min(y, de[3] - min); if (sy > 0) para[3] = Math.max(y, de[1] + min)
  return esticar(shapes, de, para)
}

/** Medidas digitadas, prendendo o canto de cima à esquerda (na vista, o de baixo: o piso). */
export function comTamanho(shapes: Shape[], w: number, h: number): Shape[] {
  const de = caixaDe(shapes)
  const nw = de[2] - de[0] > 1e-9 && w > 0 ? w : de[2] - de[0], nh = de[3] - de[1] > 1e-9 && h > 0 ? h : de[3] - de[1]
  if (shapes.every(s => s.vista)) return esticar(shapes, de, [de[0], de[1], de[0] + nw, de[1] + nh])
  return esticar(shapes, de, [de[0], de[3] - nh, de[0] + nw, de[3]])
}
