// Ímã do perfil: encosta em outro perfil (ponta com ponta, ou em T) e deita a lateral na parede.
export type Traco = [number, number, number, number]

const projetar = (x: number, y: number, [ax, ay, bx, by]: Traco) => {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0
  return { px: ax + t * dx, py: ay + t * dy, ux: l2 ? dx / Math.sqrt(l2) : 1, uy: l2 ? dy / Math.sqrt(l2) : 0 }
}

/**
 * Ponto do eixo do perfil perto de (x, y). `meia` é a metade da largura: na parede,
 * o eixo fica a essa distância, do lado do cursor; num canto, encosta nas duas.
 */
export function imaDoPerfil(x: number, y: number, perfis: number[][], paredes: Traco[], meia: number, tol: number, lado: [number, number] = [x, y]): [number, number] | null {
  let melhor: [number, number] | null = null, d = tol
  for (const pts of perfis) for (let i = 0; i < pts.length; i += 2) {
    const q = Math.hypot(pts[i] - x, pts[i + 1] - y)
    if (q < d) { d = q; melhor = [pts[i], pts[i + 1]] }
  }
  if (melhor) return melhor
  d = tol
  for (const pts of perfis) for (let i = 0; i + 3 < pts.length; i += 2) {
    const p = projetar(x, y, [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]]), q = Math.hypot(p.px - x, p.py - y)
    if (q < d) { d = q; melhor = [p.px, p.py] }
  }
  if (melhor) return melhor
  const perto = paredes.map(s => {
    const p = projetar(x, y, s)
    let nx = -p.uy, ny = p.ux
    if ((lado[0] - p.px) * nx + (lado[1] - p.py) * ny < 0) { nx = -nx; ny = -ny }
    const afast = (x - p.px) * nx + (y - p.py) * ny
    const naPonta = Math.abs((x - p.px) * p.ux + (y - p.py) * p.uy) > meia + tol
    return { nx, ny, afast, falta: meia - afast, naPonta }
  }).filter(c => !c.naPonta && Math.abs(c.afast) < meia + tol).sort((a, b) => Math.abs(a.afast) - Math.abs(b.afast))
  const a = perto[0]
  if (!a) return null
  let px = x + a.nx * a.falta, py = y + a.ny * a.falta
  const b = perto.find(c => Math.abs(c.nx * a.nx + c.ny * a.ny) < 0.5) // a outra parede do canto
  if (b) { // o deslocamento que acerta as duas distâncias ao mesmo tempo
    const det = a.nx * b.ny - a.ny * b.nx
    px = x + (a.falta * b.ny - b.falta * a.ny) / det
    py = y + (a.nx * b.falta - b.nx * a.falta) / det
  }
  return [px, py]
}
