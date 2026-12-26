// Fillet: leva duas linhas até se encontrarem num canto (estende ou apara),
// como o FILLET do AutoCAD. Com raio, o canto sai arredondado.
import type { Seg4 } from './cad-trim'

export interface Ajuste { seg: Seg4; ponta: 0 | 1 } // segmento novo e qual ponta mudou
export interface Fillet { a: Ajuste; b: Ajuste; arco: number[] | null }

/** `ca`/`cb` são os cliques: dizem o lado de cada linha que fica. */
export function fillet(qa: Seg4, ca: [number, number], qb: Seg4, cb: [number, number], raio = 0): Fillet | null {
  const rx = qa[2] - qa[0], ry = qa[3] - qa[1], sx = qb[2] - qb[0], sy = qb[3] - qb[1]
  const den = rx * sy - ry * sx, escala = Math.hypot(rx, ry) * Math.hypot(sx, sy)
  if (!escala || Math.abs(den) < 1e-6 * escala) return null // paralelas
  const t = ((qb[0] - qa[0]) * sy - (qb[1] - qa[1]) * sx) / den
  const px = qa[0] + rx * t, py = qa[1] + ry * t

  const lado = (q: Seg4, c: [number, number]) => {
    const L = Math.hypot(q[2] - q[0], q[3] - q[1]), dx = (q[2] - q[0]) / L, dy = (q[3] - q[1]) / L
    const s = (c[0] - px) * dx + (c[1] - py) * dy >= 0 ? 1 : -1
    const u: [number, number] = [dx * s, dy * s]
    const d0 = (q[0] - px) * u[0] + (q[1] - py) * u[1], d1 = (q[2] - px) * u[0] + (q[3] - py) * u[1]
    const fica: 0 | 1 = d0 >= d1 ? 0 : 1
    return { u, fica, alcance: Math.max(d0, d1) }
  }
  const A = lado(qa, ca), B = lado(qb, cb)
  let ta = 0
  let arco: number[] | null = null
  if (raio > 0) {
    const ang = Math.acos(Math.max(-1, Math.min(1, A.u[0] * B.u[0] + A.u[1] * B.u[1])))
    ta = raio / Math.tan(ang / 2)
    const bx = A.u[0] + B.u[0], by = A.u[1] + B.u[1], n = Math.hypot(bx, by), dc = raio / Math.sin(ang / 2)
    const ox = px + (bx / n) * dc, oy = py + (by / n) * dc
    const a0 = Math.atan2(py + A.u[1] * ta - oy, px + A.u[0] * ta - ox), a1 = Math.atan2(py + B.u[1] * ta - oy, px + B.u[0] * ta - ox)
    let da = a1 - a0
    while (da > Math.PI) da -= 2 * Math.PI
    while (da < -Math.PI) da += 2 * Math.PI
    arco = []
    for (let i = 0; i <= 16; i++) { const a = a0 + (da * i) / 16; arco.push(ox + raio * Math.cos(a), oy + raio * Math.sin(a)) }
  }
  if (A.alcance <= ta || B.alcance <= ta) return null // o raio não cabe
  const ajustar = (q: Seg4, L: ReturnType<typeof lado>): Ajuste => {
    const x = px + L.u[0] * ta, y = py + L.u[1] * ta, ponta: 0 | 1 = L.fica === 0 ? 1 : 0
    return { seg: ponta === 0 ? [x, y, q[2], q[3]] : [q[0], q[1], x, y], ponta }
  }
  return { a: ajustar(qa, A), b: ajustar(qb, B), arco }
}

/**
 * Aplica o ajuste no segmento k de uma polilinha. Devolve a linha ajustada e,
 * se o segmento era do meio, o restante como outra linha (nada além do pedaço
 * depois do canto se perde).
 */
export function ajustarPolilinha(pts: number[], k: number, aj: Ajuste): number[][] {
  const [x1, y1, x2, y2] = aj.seg
  if (aj.ponta === 1) {
    const antes = [...pts.slice(0, k * 2), x1, y1, x2, y2], depois = pts.slice((k + 1) * 2)
    return depois.length >= 4 ? [antes, depois] : [antes]
  }
  const depois = [x1, y1, x2, y2, ...pts.slice((k + 2) * 2)], antes = pts.slice(0, (k + 1) * 2)
  return antes.length >= 4 ? [depois, antes] : [depois]
}

/**
 * Arredonda só o canto `i` de um contorno (pts = x,y…): o vértice vira um arco
 * de raio `r` tangente aos dois lados. null = não é canto ou o raio não cabe.
 */
export function arredondarCanto(pts: number[], fechado: boolean, i: number, r: number, n = 8): number[] | null {
  const repete = pts.length > 6 && Math.hypot(pts[0] - pts[pts.length - 2], pts[1] - pts[pts.length - 1]) < 1e-9
  const q = repete ? pts.slice(0, -2) : pts, total = q.length / 2, volta = fechado || repete
  const v = repete && i === total ? 0 : i
  if (!(r > 0) || total < 3 || (!volta && (v <= 0 || v >= total - 1))) return null
  const ponto = (k: number) => { const j = ((k % total) + total) % total; return [q[j * 2], q[j * 2 + 1]] }
  const [vx, vy] = ponto(v), [ax, ay] = ponto(v - 1), [bx, by] = ponto(v + 1)
  const la = Math.hypot(ax - vx, ay - vy), lb = Math.hypot(bx - vx, by - vy)
  if (!la || !lb) return null
  const ux = (ax - vx) / la, uy = (ay - vy) / la, wx = (bx - vx) / lb, wy = (by - vy) / lb
  const ang = Math.acos(Math.max(-1, Math.min(1, ux * wx + uy * wy)))
  if (ang < 0.05 || ang > Math.PI - 0.05) return null
  const d = r / Math.tan(ang / 2)
  if (d > la + 1e-9 || d > lb + 1e-9) return null
  const bl = Math.hypot(ux + wx, uy + wy), dc = r / Math.sin(ang / 2), cx = vx + ((ux + wx) / bl) * dc, cy = vy + ((uy + wy) / bl) * dc
  const a0 = Math.atan2(vy + uy * d - cy, vx + ux * d - cx)
  let delta = Math.atan2(vy + wy * d - cy, vx + wx * d - cx) - a0
  if (delta > Math.PI) delta -= 2 * Math.PI
  if (delta < -Math.PI) delta += 2 * Math.PI
  const arco: number[] = []
  for (let k = 0; k <= n; k++) { const a = a0 + (delta * k) / n; arco.push(cx + r * Math.cos(a), cy + r * Math.sin(a)) }
  const out = [...q.slice(0, v * 2), ...arco, ...q.slice(v * 2 + 2)]
  return repete ? [...out, out[0], out[1]] : out
}
