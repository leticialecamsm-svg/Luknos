// Desenho em vista/corte: a luz vai só pra um lado da tela e para na primeira
// prateleira (linha) que encontrar no caminho.
import type { Seg4 } from './cad-trim'

export type DirVista = 'baixo' | 'cima' | 'esquerda' | 'direita'
export const DIRECOES: [DirVista, string][] = [['baixo', '↓ Baixo'], ['cima', '↑ Cima'], ['esquerda', '← Esquerda'], ['direita', '→ Direita']]
const VETOR: Record<DirVista, [number, number]> = { baixo: [0, -1], cima: [0, 1], esquerda: [-1, 0], direita: [1, 0] }

/** Perpendicular do trecho que aponta pra direção pedida; null se o trecho está "de ponta" pra ela. */
export function normalPara(ax: number, ay: number, bx: number, by: number, dir: DirVista): [number, number] | null {
  const L = Math.hypot(bx - ax, by - ay)
  if (L < 1e-9) return null
  const nx = -(by - ay) / L, ny = (bx - ax) / L, [vx, vy] = VETOR[dir], p = nx * vx + ny * vy
  if (Math.abs(p) < 0.25) return null
  return p > 0 ? [nx, ny] : [-nx, -ny]
}

/** Distância do ponto até a primeira linha na direção (ux,uy), entre `min` e `max` (senão, `max`). */
export function ateObstaculo(x: number, y: number, ux: number, uy: number, linhas: Seg4[], min: number, max: number): number {
  let melhor = max
  for (const [ax, ay, bx, by] of linhas) {
    const sx = bx - ax, sy = by - ay, den = ux * sy - uy * sx
    if (Math.abs(den) < 1e-9 * (Math.hypot(sx, sy) || 1)) continue
    const t = ((ax - x) * sy - (ay - y) * sx) / den, k = ((ax - x) * uy - (ay - y) * ux) / den
    if (t > min && t < melhor && k >= 0 && k <= 1) melhor = t
  }
  return melhor
}

/**
 * Altura do nicho debaixo (ou do lado) de um trecho: a distância "do meio" entre
 * as amostras, pra uma fresta na ponta da prateleira não contar. As amostras
 * que passam dela são cortadas. `altura` é null quando não há prateleira.
 */
export function medirNicho(distancias: number[], max: number): { altura: number | null; cortadas: number[] } {
  const ordem = [...distancias].sort((a, b) => a - b), meio = ordem[Math.floor(ordem.length / 2)] ?? max
  return { altura: meio < max ? meio : null, cortadas: distancias.map(d => Math.min(d, meio * 1.03)) }
}

/**
 * Área que o perfil 45° (visto em corte) lava: um leque de `abertura` radianos
 * em volta de `eixo`, onde cada raio vai até a primeira linha (parede do nicho,
 * prateleira). Devolve as pontas dos raios e o mais comprido.
 */
export function lequeNoNicho(x: number, y: number, eixo: number, abertura: number, linhas: Seg4[], min: number, max: number, raios = 90) {
  const pontas: [number, number][] = []
  let maior = 0
  // o perfil fica encostado no canto: os raios partem um passo pra dentro, pra
  // os que vão pra fora baterem na parede/prateleira em vez de atravessá-la
  const ox = x + Math.cos(eixo) * min, oy = y + Math.sin(eixo) * min
  for (let k = 0; k <= raios; k++) {
    const a = eixo - abertura / 2 + (abertura * k) / raios, ux = Math.cos(a), uy = Math.sin(a)
    const d = ateObstaculo(ox, oy, ux, uy, linhas, min * 0.05, max)
    maior = Math.max(maior, d); pontas.push([ox + ux * d, oy + uy * d])
  }
  return { pontas, maior }
}
