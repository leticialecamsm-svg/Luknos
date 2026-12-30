// Perfil + Fita, Fita e Fonte do laboratório CAD: geometria e dimensionamento.
import type { Shape } from './cad-state'
import { paralelaPoly } from './cad-seguir'
import { eixoComQuinas, sobraDasQuinas } from './cad-quina'
import { calcularFita, sugerirFonte, CATALOGO_FONTES_12V } from './calculations'

export const isTape = (s: Shape) => s.kind === 'perfil' || s.kind === 'fita'

export function polyLength(pts: number[]) {
  let l = 0
  for (let i = 2; i < pts.length; i += 2) l += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1])
  return l
}

/** Metragem do trecho: a informada à mão, ou a do desenho. */
export const tapeMeters = (s: Shape, unitToMeters: number) => s.metros ?? (polyLength(s.pts) + sobraDasQuinas(s)) * unitToMeters

/** Eixo do perfil: comprimento, direção e normal. */
export function axis(s: Shape) {
  const dx = s.pts[2] - s.pts[0], dy = s.pts[3] - s.pts[1]
  const len = Math.hypot(dx, dy)
  const ux = len ? dx / len : 1, uy = len ? dy / len : 0
  return { len, ux, uy, nx: -uy, ny: ux }
}

/** Retângulo do perfil (4 cantos) em volta do eixo. */
export function perfilPoly(s: Shape): number[] {
  if (s.vertical) { // visto de cima é um quadradinho em volta do ponto
    const h = (s.w ?? 0) / 2, [x, y] = s.pts
    return [x - h, y + h, x + h, y + h, x + h, y - h, x - h, y - h]
  }
  if (s.pts.length > 4) { // perfil curvo: os dois lados acompanham o eixo
    const h = (s.w ?? 0) / 2, eixo = eixoComQuinas(s), a = paralelaPoly(eixo, h), b = paralelaPoly(eixo, -h), volta: number[] = []
    for (let i = b.length - 2; i >= 0; i -= 2) volta.push(b[i], b[i + 1])
    return [...a, ...volta]
  }
  const { nx, ny } = axis(s), h = (s.w ?? 0) / 2
  const [x0, y0, x1, y1] = eixoComQuinas(s)
  return [x0 + nx * h, y0 + ny * h, x1 + nx * h, y1 + ny * h, x1 - nx * h, y1 - ny * h, x0 - nx * h, y0 - ny * h]
}

/** Muda o comprimento mantendo o início e a direção. */
export function setLength(s: Shape, len: number): Shape {
  if (s.vertical) return len > 0 ? { ...s, metros: len } : s // a altura é só informada
  if (s.pts.length !== 4 || !(len > 0)) return s
  const { ux, uy } = axis(s), eixo = Math.max(len * 0.01, len - sobraDasQuinas(s)) // o digitado é a barra, com as quinas
  return { ...s, pts: [s.pts[0], s.pts[1], s.pts[0] + ux * eixo, s.pts[1] + uy * eixo] }
}

const fechado = (p: number[]) => p.length > 6 && Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]) < 1e-9

/** Alças de redimensionar: perfil = início, fim e lateral (espessura); fita = cada vértice. */
export function gripsOf(s: Shape): [number, number][] {
  if (s.vertical) return []
  if (s.kind === 'perfil') {
    if (s.pts.length > 4) { // em L ou retângulo: uma alça por canto (curvas com muitos pontos não têm)
      if (s.pts.length > 24) return []
      const fim = fechado(s.pts) ? s.pts.length - 2 : s.pts.length
      return Array.from({ length: fim / 2 }, (_, i): [number, number] => [s.pts[i * 2], s.pts[i * 2 + 1]])
    }
    const { nx, ny } = axis(s), h = (s.w ?? 0) / 2
    return [[s.pts[0], s.pts[1]], [s.pts[2], s.pts[3]], [(s.pts[0] + s.pts[2]) / 2 + nx * h, (s.pts[1] + s.pts[3]) / 2 + ny * h]]
  }
  if (s.kind !== 'fita' && s.kind !== 'ambiente' && s.kind !== 'trilho') return []
  const out: [number, number][] = []
  for (let i = 0; i < s.pts.length; i += 2) out.push([s.pts[i], s.pts[i + 1]])
  return out
}

/**
 * Arrasta uma alça até (x, y). No perfil, as pontas esticam ao longo do próprio
 * eixo (com `livre`, a ponta vai pra qualquer lugar, girando o perfil).
 */
export function dragGrip(s: Shape, grip: number, x: number, y: number, min: number, livre = false): Shape {
  if (s.kind === 'fita' || s.kind === 'ambiente' || s.kind === 'trilho' || s.pts.length > 4) {
    const pts = [...s.pts]; pts[grip * 2] = x; pts[grip * 2 + 1] = y
    if (s.kind === 'perfil' && grip === 0 && fechado(s.pts)) { pts[pts.length - 2] = x; pts[pts.length - 1] = y }
    return { ...s, pts }
  }
  const { ux, uy, nx, ny, len } = axis(s)
  if (grip === 2) {
    const d = Math.abs((x - s.pts[0]) * nx + (y - s.pts[1]) * ny)
    return { ...s, w: Math.max(min, d * 2) }
  }
  const fixed = grip === 0 ? 2 : 0
  const fx = s.pts[fixed], fy = s.pts[fixed + 1]
  let nxp = x, nyp = y
  if (!livre) {
    const sign = grip === 0 ? -1 : 1
    const t = Math.max(min, ((x - fx) * ux + (y - fy) * uy) * sign)
    nxp = fx + ux * t * sign; nyp = fy + uy * t * sign
  } else if (Math.hypot(x - fx, y - fy) < min) return { ...s, pts: [...s.pts], w: s.w }
  const pts = [...s.pts]; pts[grip * 2] = nxp; pts[grip * 2 + 1] = nyp
  return len ? { ...s, pts } : s
}

/** Ponto da fita mais próximo de (x, y) — onde a linha da fonte se conecta. */
export function nearestOnTape(s: Shape, x: number, y: number): [number, number] {
  let best: [number, number] = [s.pts[0], s.pts[1]], bd = Infinity
  for (let i = 0; i + 3 < s.pts.length; i += 2) {
    const ax = s.pts[i], ay = s.pts[i + 1], dx = s.pts[i + 2] - ax, dy = s.pts[i + 3] - ay
    const l2 = dx * dx + dy * dy
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0
    const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(x - px, y - py)
    if (d < bd) { bd = d; best = [px, py] }
  }
  return best
}

/** Fonte(s) pra um trecho de fita; passando do maior modelo, divide em várias iguais. */
export function dimensionarFonte(comprimentoM: number, wPorM: number, escolhida?: number) {
  const { consumoW, fonteMinimaW } = calcularFita(comprimentoM, wPorM)
  const maior = CATALOGO_FONTES_12V[CATALOGO_FONTES_12V.length - 1]
  const n = Math.max(1, Math.ceil(fonteMinimaW / maior))
  const sugerida = sugerirFonte(fonteMinimaW / n) ?? maior
  // modelo escolhido à mão: vão quantas forem precisas pra cobrir o mínimo
  const potencia = escolhida || sugerida
  const quantidade = Math.max(1, Math.ceil(fonteMinimaW / potencia - 1e-9))
  return { consumoW, minimaW: fonteMinimaW, quantidade, potencia, sugerida, quantidadeSugerida: n }
}

/** Trechos unidos a este (ele incluso), em ordem de criação. */
export function grupoDe(shapes: Shape[], s: Shape): Shape[] {
  if (s.uniao === undefined) return [s]
  const g = shapes.filter(x => isTape(x) && x.uniao === s.uniao).sort((a, b) => a.id - b.id)
  return g.length ? g : [s]
}
/** Id onde a fonte do grupo fica ligada. */
export const cabecaDe = (s: Shape) => s.uniao ?? s.id
/** Metragem somada do grupo (a fita é uma só). */
export const metrosDoGrupo = (shapes: Shape[], s: Shape, unitToMeters: number) =>
  grupoDe(shapes, s).reduce((a, x) => a + tapeMeters(x, unitToMeters), 0)

/** Ponta de `a` mais próxima de alguma ponta de `b`: onde a fita passa de um perfil pro outro. */
export function emenda(a: Shape, b: Shape): [number, number, number, number] {
  const pa = [[a.pts[0], a.pts[1]], [a.pts[a.pts.length - 2], a.pts[a.pts.length - 1]]]
  const pb = [[b.pts[0], b.pts[1]], [b.pts[b.pts.length - 2], b.pts[b.pts.length - 1]]]
  let best: [number, number, number, number] = [pa[0][0], pa[0][1], pb[0][0], pb[0][1]], bd = Infinity
  for (const p of pa) for (const q of pb) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < bd) { bd = d; best = [p[0], p[1], q[0], q[1]] } }
  return best
}

/** Ponto de ligação da fonte: o mais próximo entre todos os trechos unidos. */
export function nearestNoGrupo(shapes: Shape[], s: Shape, x: number, y: number): [number, number] {
  let best = nearestOnTape(s, x, y)
  for (const t of grupoDe(shapes, s)) {
    const p = nearestOnTape(t, x, y)
    if (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(best[0] - x, best[1] - y)) best = p
  }
  return best
}
