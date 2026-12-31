// Redimensionar um bloco já colocado puxando as alças na planta (respeita giro e espelhamento).
import type { M6 } from './cad-state'

export type BBox = [number, number, number, number]
export type Lados = [-1 | 0 | 1, -1 | 0 | 1]

export const ALCAS_DO_BLOCO: Lados[] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]

export const noMundo = (m: M6, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
export const noBloco = (m: M6, X: number, Y: number): [number, number] => {
  const det = m[0] * m[3] - m[1] * m[2], dx = X - m[4], dy = Y - m[5]
  return [(m[3] * dx - m[2] * dy) / det, (-m[1] * dx + m[0] * dy) / det]
}
export const pontoDaAlca = ([x0, y0, x1, y1]: BBox, [sx, sy]: Lados): [number, number] => [sx < 0 ? x0 : sx > 0 ? x1 : (x0 + x1) / 2, sy < 0 ? y0 : sy > 0 ? y1 : (y0 + y1) / 2]

/** Fator de escala em cada eixo e o ponto do bloco que fica parado (o lado oposto à alça). */
export function escalaDaAlca(bbox: BBox, lados: Lados, local: [number, number], uniforme: boolean, min = 0.1) {
  const [ax, ay] = pontoDaAlca(bbox, [-lados[0] as Lados[0], -lados[1] as Lados[1]])
  const [hx, hy] = pontoDaAlca(bbox, lados)
  let fx = lados[0] && Math.abs(hx - ax) > 1e-9 ? Math.max(min, (local[0] - ax) / (hx - ax)) : 1
  let fy = lados[1] && Math.abs(hy - ay) > 1e-9 ? Math.max(min, (local[1] - ay) / (hy - ay)) : 1
  if (uniforme) fx = fy = !lados[0] ? fy : !lados[1] ? fx : Math.max(fx, fy)
  return { fx, fy, ax, ay }
}

/** Escala o bloco em volta do ponto parado (ax, ay), nos eixos dele. */
export const escalar = (m: M6, fx: number, fy: number, ax: number, ay: number): M6 =>
  [m[0] * fx, m[1] * fx, m[2] * fy, m[3] * fy, m[4] + m[0] * (1 - fx) * ax + m[2] * (1 - fy) * ay, m[5] + m[1] * (1 - fx) * ax + m[3] * (1 - fy) * ay]

/** Troca o desenho do bloco por outro de medidas novas, mantendo parado o mesmo lado. */
export function trocarDesenho(m: M6, velho: BBox, novo: BBox, ax: number, ay: number): M6 {
  const u = (ax - velho[0]) / (velho[2] - velho[0] || 1), v = (ay - velho[1]) / (velho[3] - velho[1] || 1)
  const nx = novo[0] + u * (novo[2] - novo[0]), ny = novo[1] + v * (novo[3] - novo[1])
  const [X, Y] = noMundo(m, ax, ay)
  return [m[0], m[1], m[2], m[3], X - (m[0] * nx + m[2] * ny), Y - (m[1] * nx + m[3] * ny)]
}
