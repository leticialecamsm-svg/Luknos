// "Seguir curva": a partir do traço clicado, emenda os traços vizinhos do desenho
// numa linha só, pra fita ou perfil acompanharem um detalhe ondulado.

export type Traco = [number, number, number, number]

/**
 * Caminho contínuo que passa pelo traço `inicio`. Onde há um só vizinho, segue
 * (mesmo em bico, como num contorno de nuvem); numa bifurcação, só continua pelo
 * que sai quase reto. `eps` é a folga pra considerar duas pontas emendadas.
 */
export function seguirCurva(tracos: Traco[], inicio: number, eps: number): number[] {
  const chave = (x: number, y: number) => `${Math.round(x / eps)},${Math.round(y / eps)}`
  const pontas = new Map<string, { i: number; x: number; y: number; ox: number; oy: number }[]>()
  const vistos = new Set<string>(), usado = new Set<number>()
  tracos.forEach(([ax, ay, bx, by], i) => {
    const a = chave(ax, ay), b = chave(bx, by), id = a < b ? `${a}|${b}` : `${b}|${a}`
    // traço menor que a folga, ou desenhado duas vezes no mesmo lugar
    if (i !== inicio && (a === b || vistos.has(id) || id === idDe(tracos[inicio]))) return
    vistos.add(id)
    for (const p of [{ i, x: ax, y: ay, ox: bx, oy: by }, { i, x: bx, y: by, ox: ax, oy: ay }]) {
      const k = chave(p.x, p.y), l = pontas.get(k)
      if (l) l.push(p); else pontas.set(k, [p])
    }
  })
  function idDe([ax, ay, bx, by]: Traco) { const a = chave(ax, ay), b = chave(bx, by); return a < b ? `${a}|${b}` : `${b}|${a}` }

  /** Vizinhos que encostam na ponta, olhando também as casas do lado. */
  const junto = (x: number, y: number) => {
    const cx = Math.round(x / eps), cy = Math.round(y / eps), out: NonNullable<ReturnType<typeof pontas.get>> = []
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const p of pontas.get(`${cx + dx},${cy + dy}`) ?? []) if (!usado.has(p.i) && Math.hypot(p.x - x, p.y - y) <= eps * 1.5) out.push(p)
    }
    return out
  }
  const andar = (de: [number, number], ate: [number, number]) => {
    const out: [number, number][] = []
    for (let n = 0; n < 5000; n++) {
      const viz = junto(ate[0], ate[1])
      if (!viz.length) break
      const dir = Math.atan2(ate[1] - de[1], ate[0] - de[0])
      let melhor = viz[0], giro = Infinity
      for (const p of viz) {
        const d = Math.abs(Math.atan2(Math.sin(Math.atan2(p.oy - p.y, p.ox - p.x) - dir), Math.cos(Math.atan2(p.oy - p.y, p.ox - p.x) - dir)))
        if (d < giro) { giro = d; melhor = p }
      }
      if (viz.length > 1 && giro > (50 * Math.PI) / 180) break
      usado.add(melhor.i)
      out.push([melhor.ox, melhor.oy])
      de = ate; ate = [melhor.ox, melhor.oy]
    }
    return out
  }
  const [ax, ay, bx, by] = tracos[inicio]
  usado.add(inicio)
  const frente = andar([ax, ay], [bx, by])
  const tras = andar([bx, by], [ax, ay])
  return [...tras.reverse(), [ax, ay], [bx, by], ...frente].flat()
}

/** Linha paralela a uma linha quebrada, a `d` de distância (d < 0 vai pro outro lado). */
export function paralelaPoly(pts: number[], d: number): number[] {
  const n = pts.length / 2, out: number[] = []
  const normal = (i: number): [number, number] => {
    const dx = pts[i * 2 + 2] - pts[i * 2], dy = pts[i * 2 + 3] - pts[i * 2 + 1], l = Math.hypot(dx, dy) || 1
    return [-dy / l, dx / l]
  }
  // contorno fechado (retângulo): a primeira e a última ponta também são um canto
  const fechado = n > 3 && Math.hypot(pts[0] - pts[n * 2 - 2], pts[1] - pts[n * 2 - 1]) < 1e-9
  for (let i = 0; i < n; i++) {
    const a = normal(i === 0 && fechado ? n - 2 : Math.max(0, i - 1)), b = normal(i === n - 1 && fechado ? 0 : Math.min(n - 2, i))
    let x = a[0] + b[0], y = a[1] + b[1]
    const l = Math.hypot(x, y)
    if (l < 1e-9) { x = b[0]; y = b[1] } else { x /= l; y /= l }
    const k = d / Math.max(0.5, x * b[0] + y * b[1]) // no canto, afasta um pouco mais (com limite)
    out.push(pts[i * 2] + x * k, pts[i * 2 + 1] + y * k)
  }
  return out
}
