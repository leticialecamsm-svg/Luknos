// "Cotar luminárias": põe duas cotas em cada luminária (uma na horizontal e outra na vertical),
// do centro dela até a parede ou traço mais próximo em cada direção.
import type { Dim } from './cad-state'

export type Seg4 = [number, number, number, number]

/** Ponto mais próximo onde a reta horizontal (ou vertical) que passa por c encontra um dos traços. */
export function alvosDaLuminaria(c: [number, number], segs: Seg4[], minDist: number): { x: [number, number] | null; y: [number, number] | null } {
  let bx = Infinity, by = Infinity
  let px: [number, number] | null = null, py: [number, number] | null = null
  for (const [x1, y1, x2, y2] of segs) {
    if (Math.abs(y2 - y1) > 1e-9) { // cruza a reta horizontal y = c[1]
      const t = (c[1] - y1) / (y2 - y1)
      if (t >= 0 && t <= 1) { const x = x1 + t * (x2 - x1), d = Math.abs(x - c[0]); if (d > minDist && d < bx) { bx = d; px = [x, c[1]] } }
    }
    if (Math.abs(x2 - x1) > 1e-9) { // cruza a reta vertical x = c[0]
      const t = (c[0] - x1) / (x2 - x1)
      if (t >= 0 && t <= 1) { const y = y1 + t * (y2 - y1), d = Math.abs(y - c[1]); if (d > minDist && d < by) { by = d; py = [c[0], y] } }
    }
  }
  return { x: px, y: py }
}

/** A luminária já tem cota? (alguma cota sai do centro dela) */
export const temCota = (c: [number, number], dims: Dim[], tol: number) =>
  dims.some(d => Math.hypot(d.ax - c[0], d.ay - c[1]) <= tol || Math.hypot(d.bx - c[0], d.by - c[1]) <= tol)

export function cotasDaLuminaria(c: [number, number], segs: Seg4[], minDist: number): Omit<Dim, 'id'>[] {
  const a = alvosDaLuminaria(c, segs, minDist)
  return [a.x, a.y].filter((p): p is [number, number] => !!p).map(p => ({ ax: c[0], ay: c[1], bx: p[0], by: p[1], off: 0 }))
}
