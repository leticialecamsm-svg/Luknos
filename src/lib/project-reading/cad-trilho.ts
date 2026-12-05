// Trilho eletrificado: uma polilinha (reta, L, U...) com peças que correm
// por dentro dele. A posição de cada peça é a fração (0..1) do comprimento,
// então ela segue o trilho por todas as curvas e continua no lugar se o
// desenho for movido, girado ou escalado.

export type TrilhoTipo = 'spot' | 'difusa' | 'pontual'
export interface TrilhoItem { t: TrilhoTipo; f: number }

/** Tamanho real de cada peça, em metros (comprimento ao longo do trilho). */
export const TRILHO_TAM: Record<TrilhoTipo, number> = { spot: 0.1, difusa: 0.3, pontual: 0.2 }
export const TRILHO_NOME: Record<TrilhoTipo, string> = { spot: 'Spot', difusa: 'Linear difusa 30 cm', pontual: 'Linear pontual 20 cm' }
export const TRILHO_LARG = 0.035 // largura do trilho, m

export function comprimento(pts: number[]) {
  let l = 0
  for (let i = 2; i < pts.length; i += 2) l += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1])
  return l
}

/** Ponto e direção a uma fração do comprimento. */
export function pontoEm(pts: number[], f: number): { x: number; y: number; ux: number; uy: number } {
  const L = comprimento(pts)
  let alvo = Math.max(0, Math.min(1, f)) * L
  for (let i = 2; i < pts.length; i += 2) {
    const dx = pts[i] - pts[i - 2], dy = pts[i + 1] - pts[i - 1], d = Math.hypot(dx, dy)
    if (d < 1e-12) continue
    if (alvo <= d || i === pts.length - 2) { const t = Math.min(1, alvo / d); return { x: pts[i - 2] + dx * t, y: pts[i - 1] + dy * t, ux: dx / d, uy: dy / d } }
    alvo -= d
  }
  return { x: pts[0], y: pts[1], ux: 1, uy: 0 }
}

/** Fração do ponto do trilho mais perto de (x, y). */
export function projetar(pts: number[], x: number, y: number): number {
  const L = comprimento(pts); if (L < 1e-12) return 0
  let best = Infinity, fb = 0, acc = 0
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2], ay = pts[i - 1], dx = pts[i] - ax, dy = pts[i + 1] - ay, d2 = dx * dx + dy * dy
    const t = d2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / d2)) : 0
    const e = Math.hypot(ax + dx * t - x, ay + dy * t - y)
    if (e < best) { best = e; fb = (acc + t * Math.sqrt(d2)) / L }
    acc += Math.sqrt(d2)
  }
  return fb
}

/** Espalha as peças por igual (mesma folga nas pontas e entre elas). */
export function distribuirIgual(itens: TrilhoItem[]): TrilhoItem[] {
  const n = itens.length
  return itens.map((it, i) => ({ ...it, f: (i + 0.5) / n }))
}

/** Sugestão de barras pra montar o comprimento: 3 m, 2 m, 1 m e um corte. */
export function barras(m: number): { barras: number[]; corte: number | null } {
  const out: number[] = []
  let r = Math.round(m * 1000) / 1000
  for (const b of [3, 2, 1]) while (r >= b - 1e-6) { out.push(b); r = Math.round((r - b) * 1000) / 1000 }
  return { barras: out, corte: r > 0.005 ? r : null }
}

/**
 * Junta várias linhas soltas numa só polilinha, ligando pelas pontas mais
 * próximas (vale pra L, U, ou trechos desenhados separados).
 */
export function juntarLinhas(linhas: number[][], tol: number): number[] | null {
  const rest = linhas.filter(l => l.length >= 4).map(l => [...l])
  if (!rest.length) return null
  let cad = rest.shift()!
  const ini = (l: number[]): [number, number] => [l[0], l[1]], fim = (l: number[]): [number, number] => [l[l.length - 2], l[l.length - 1]]
  const rev = (l: number[]) => { const o: number[] = []; for (let i = l.length - 2; i >= 0; i -= 2) o.push(l[i], l[i + 1]); return o }
  const d = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1])
  while (rest.length) {
    let best = Infinity, bi = -1, modo = 0
    rest.forEach((l, i) => {
      const c = [d(fim(cad), ini(l)), d(fim(cad), fim(l)), d(ini(cad), fim(l)), d(ini(cad), ini(l))]
      c.forEach((v, k) => { if (v < best) { best = v; bi = i; modo = k } })
    })
    let l = rest.splice(bi, 1)[0]
    if (modo === 1 || modo === 3) l = rev(l)
    const cola = best <= tol
    if (modo <= 1) cad = [...cad, ...(cola ? l.slice(2) : l)]
    else cad = [...l, ...(cola ? cad.slice(2) : cad)]
  }
  return cad
}
