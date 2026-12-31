// Vistas geradas dentro do desenho: agrupa os traços de cada uma pra virar uma aba.
export type Caixa = [number, number, number, number] // x0, y0, x1, y1

export function caixaDe(s: { kind: string; pts: number[] }): Caixa {
  if (s.kind === 'circle') return [s.pts[0] - s.pts[2], s.pts[1] - s.pts[2], s.pts[0] + s.pts[2], s.pts[1] + s.pts[2]]
  const xs = s.pts.filter((_, i) => i % 2 === 0), ys = s.pts.filter((_, i) => i % 2 === 1)
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

/** Junta as caixas que se encostam (a menos de `folga`) e devolve da esquerda pra direita. */
export function agruparVistas(caixas: Caixa[], folga: number): Caixa[] {
  const out: Caixa[] = []
  for (const c of caixas) {
    let atual: Caixa = [...c]
    for (;;) {
      const i = out.findIndex(o => o[0] - folga <= atual[2] && atual[0] - folga <= o[2] && o[1] - folga <= atual[3] && atual[1] - folga <= o[3])
      if (i < 0) break
      const [o] = out.splice(i, 1)
      atual = [Math.min(o[0], atual[0]), Math.min(o[1], atual[1]), Math.max(o[2], atual[2]), Math.max(o[3], atual[3])]
    }
    out.push(atual)
  }
  return out.sort((a, b) => a[0] - b[0] || b[1] - a[1])
}
