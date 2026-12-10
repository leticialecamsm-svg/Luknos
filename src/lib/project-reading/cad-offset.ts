// Offset (paralela), como no AutoCAD: copia a linha a uma distância, pro lado clicado.

/** +1 se o ponto está à esquerda do trecho mais próximo da polilinha, -1 se à direita. */
export function ladoDoClique(pts: number[], fechada: boolean, x: number, y: number): 1 | -1 {
  const n = pts.length / 2
  let melhor = Infinity, lado: 1 | -1 = 1
  for (let i = 0; i < (fechada ? n : n - 1); i++) {
    const j = (i + 1) % n, ax = pts[i * 2], ay = pts[i * 2 + 1], dx = pts[j * 2] - ax, dy = pts[j * 2 + 1] - ay, d2 = dx * dx + dy * dy
    const t = d2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / d2)) : 0
    const d = Math.hypot(ax + dx * t - x, ay + dy * t - y)
    if (d < melhor) { melhor = d; lado = dx * (y - ay) - dy * (x - ax) >= 0 ? 1 : -1 }
  }
  return lado
}

/** Paralela da polilinha a `dist`, com os cantos emendados. */
export function paralela(pts: number[], fechada: boolean, dist: number, lado: 1 | -1): number[] {
  // tira pontos repetidos (viram trechos sem direção)
  const p: [number, number][] = []
  for (let i = 0; i < pts.length; i += 2) { const u = p[p.length - 1]; if (!u || Math.hypot(u[0] - pts[i], u[1] - pts[i + 1]) > 1e-9) p.push([pts[i], pts[i + 1]]) }
  if (fechada && p.length > 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1e-9) p.pop()
  const n = p.length
  if (n < 2) return []
  const retas = Array.from({ length: fechada ? n : n - 1 }, (_, i) => {
    const a = p[i], b = p[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1])
    const dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L, ox = -dy * lado * dist, oy = dx * lado * dist
    return { ax: a[0] + ox, ay: a[1] + oy, bx: b[0] + ox, by: b[1] + oy, dx, dy }
  })
  const canto = (r: typeof retas[0], s: typeof retas[0]): number[] => {
    const den = r.dx * s.dy - r.dy * s.dx
    if (Math.abs(den) < 1e-9) return [s.ax, s.ay] // mesma direção
    const t = ((s.ax - r.ax) * s.dy - (s.ay - r.ay) * s.dx) / den
    return [r.ax + r.dx * t, r.ay + r.dy * t]
  }
  const out: number[] = []
  if (fechada) for (let i = 0; i < n; i++) out.push(...canto(retas[(i + n - 1) % n], retas[i]))
  else {
    out.push(retas[0].ax, retas[0].ay)
    for (let i = 1; i < retas.length; i++) out.push(...canto(retas[i - 1], retas[i]))
    out.push(retas[retas.length - 1].bx, retas[retas.length - 1].by)
  }
  return out
}
