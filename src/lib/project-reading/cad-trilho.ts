// Trilho eletrificado: uma polilinha (reta, L, U...) com peças que correm
// por dentro dele. A posição de cada peça é a fração (0..1) do comprimento,
// então ela segue o trilho por todas as curvas e continua no lugar se o
// desenho for movido, girado ou escalado.

export type TrilhoTipo = 'spot' | 'difusa' | 'pontual'
export interface TrilhoItem { t: TrilhoTipo; f: number; lado?: 1 | -1 /* spot: pra que lado do trilho ele fica */; aim?: { incl: number; azim: number } /* spot inclinado */ }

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

/**
 * Desenho do spot de trilho visto de cima (adaptador, garfo, corpo e lente),
 * em metros: x ao longo do trilho, y saindo do trilho pro lado do spot.
 * Cada item é uma polilinha (fechada quando o último ponto = primeiro).
 */
export const SPOT_COMP = 0.16 // do eixo do trilho até a ponta do corpo
export function spotDesenho(): number[][] {
  const k = SPOT_COMP / 868 // desenho de referência em px (eixo do trilho em y=0)
  const P = (pts: number[]) => pts.map(v => v * k)
  const elipse = (cy: number, rx: number, ry: number) => { const o: number[] = []; for (let i = 0; i <= 32; i++) { const a = (i / 32) * Math.PI * 2; o.push(Math.cos(a) * rx * k, (cy + Math.sin(a) * ry) * k) } return o }
  const fundo: number[] = [-129, 474, -129, 770]
  for (let i = 1; i <= 12; i++) { const t = i / 12, a = Math.PI - t * Math.PI; fundo.push(Math.cos(a) * 129, 770 + Math.sin(a) * 98) }
  fundo.push(129, 474)
  return [
    P([-30, 52, -30, 101, 31, 101, 31, 52]), // adaptador
    P([-141, 101, 141, 101, 164, 119, 164, 505, 129, 505]), P([-129, 505, -164, 505, -164, 119, -141, 101]), // garfo
    P([-141, 101, -141, 474, -129, 474]), P([141, 101, 141, 474, 129, 474]),
    P([-141, 183, -104, 150, 104, 150, 141, 183]), P([-35, 150, -35, 169, 35, 169, 35, 150]),
    P(fundo), // corpo
    elipse(487, 129, 97), elipse(487, 110, 78), elipse(487, 90, 59), elipse(487, 24, 24), // lente
  ]
}

/**
 * Spot de perfil: base encaixada no perfil, haste e corpo inclinado.
 * Mesmas coordenadas do spot de trilho (x ao longo do perfil, y saindo dele).
 */
export function spotPerfilDesenho(): number[][] {
  const k = SPOT_COMP / 193 // desenho de referência em px, centro da base em (227, 98)
  const P = (pts: number[]) => pts.map((v, i) => (i % 2 ? (v - 98) * k : (v - 227) * k))
  return [
    P([147, 78, 306, 78, 306, 118, 147, 118, 147, 78]), P([147, 98, 306, 98]), // base
    P([214, 118, 214, 156, 240, 156, 240, 118]), P([214, 156, 219, 171]), // haste
    P([272, 132, 343, 228, 258, 291, 187, 195, 272, 132]), // corpo
  ]
}

/** Muda o comprimento do trecho i (do ponto i ao i+1); o resto do trilho anda junto, sem girar. */
export function mudarTrecho(pts: number[], i: number, L: number): number[] {
  const ax = pts[i * 2], ay = pts[i * 2 + 1], bx = pts[i * 2 + 2], by = pts[i * 2 + 3]
  const d = Math.hypot(bx - ax, by - ay); if (d < 1e-12 || !(L > 0)) return pts
  const dx = ((bx - ax) / d) * L - (bx - ax), dy = ((by - ay) / d) * L - (by - ay)
  return pts.map((v, k) => (k >= i * 2 + 2 ? v + (k % 2 === 0 ? dx : dy) : v))
}
