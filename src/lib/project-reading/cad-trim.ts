// Aparar (trim): apaga só o pedaço do traço clicado entre os cruzamentos
// mais próximos com outras linhas — como o TRIM do AutoCAD.

export type Seg4 = [number, number, number, number]

/** Parâmetro t (0..1) em `a` onde `b` cruza, ou null. */
export function cruzamento(a: Seg4, b: Seg4): number | null {
  const rx = a[2] - a[0], ry = a[3] - a[1], sx = b[2] - b[0], sy = b[3] - b[1]
  const den = rx * sy - ry * sx
  if (Math.abs(den) < 1e-12 * (Math.hypot(rx, ry) * Math.hypot(sx, sy) || 1)) return null
  const qx = b[0] - a[0], qy = b[1] - a[1]
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den
  const e = 1e-9
  return t > e && t < 1 - e && u >= -e && u <= 1 + e ? t : null
}

/** Intervalo [lo, hi] a apagar em volta do clique `tc`, dados os cruzamentos. */
export function trechoAparar(ts: number[], tc: number): [number, number] {
  let lo = 0, hi = 1
  for (const t of ts) { if (t < tc && t > lo) lo = t; if (t > tc && t < hi) hi = t }
  return [lo, hi]
}

/**
 * Corta a polilinha `pts` (x,y,…) tirando o trecho [lo,hi] do segmento k.
 * Devolve as partes que sobram (cada uma com 2+ pontos).
 */
export function cortarPolilinha(pts: number[], k: number, lo: number, hi: number): number[][] {
  const P = (i: number) => [pts[i * 2], pts[i * 2 + 1]]
  const [x1, y1] = P(k), [x2, y2] = P(k + 1)
  const em = (t: number) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]
  const antes = pts.slice(0, (k + 1) * 2), depois = pts.slice((k + 1) * 2)
  const a = lo > 1e-9 ? [...antes, ...em(lo)] : antes
  const b = hi < 1 - 1e-9 ? [...em(hi), ...depois] : depois
  return [a, b].filter(p => p.length >= 4)
}
