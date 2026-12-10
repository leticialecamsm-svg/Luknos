// Pra onde aponta um spot direcionável. Distâncias em metros; azim em graus
// (0 = +x, 90 = +y); incl = ângulo a partir da vertical (0 = reto pra baixo).
import type { Aim } from './cad-calculo'
import type { TrilhoItem } from './cad-trilho'

export const INCL_PADRAO = 30
export const ALTURA_NA_PAREDE = 1.5 // mirando na parede, o centro do facho bate nesta altura

/** Spot sem ajuste aponta pro lado em que foi desenhado, inclinado 30°. Outras peças vão pra baixo. */
export function aimDoItem(it: TrilhoItem, dir: { ux: number; uy: number }): Aim | undefined {
  if (it.t !== 'spot') return it.aim
  if (it.aim) return it.aim
  const ld = it.lado ?? 1
  return { incl: INCL_PADRAO, azim: (Math.atan2(dir.ux * ld, -dir.uy * ld) * 180) / Math.PI }
}

/** Distância de (x,y) até a parede do ambiente seguindo a direção azim (Infinity se não houver). */
export function distParede(poly: number[], x: number, y: number, azim: number, abertas: number[] = []): number {
  const dx = Math.cos((azim * Math.PI) / 180), dy = Math.sin((azim * Math.PI) / 180)
  let m = Infinity
  for (let i = 0; i + 1 < poly.length; i += 2) {
    if (abertas.includes(i / 2)) continue // parede integrada: não existe
    const j = (i + 2) % poly.length, ex = poly[j] - poly[i], ey = poly[j + 1] - poly[i + 1], den = dx * ey - dy * ex
    if (Math.abs(den) < 1e-12) continue
    const qx = poly[i] - x, qy = poly[i + 1] - y, t = (qx * ey - qy * ex) / den, s = (qx * dy - qy * dx) / den
    if (t > 1e-6 && s >= 0 && s <= 1) m = Math.min(m, t)
  }
  return m
}

/** Distância do meio do trecho a→b até a parede, do lado iluminado (`lado`) e do oposto. */
export function paredesDaLinha(poly: number[], a: [number, number], b: [number, number], lado: 1 | -1, abertas: number[] = []) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1
  const nx = (-dy / L) * lado, ny = (dx / L) * lado, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2
  const az = (Math.atan2(ny, nx) * 180) / Math.PI
  // recua um nada pra medir certo também quando a fita está em cima da parede
  const ate = (s: 1 | -1) => distParede(poly, mx - s * nx * 0.01, my - s * ny * 0.01, s > 0 ? az : az + 180, abertas) - 0.01
  return { frente: Math.max(0, ate(1)), tras: Math.max(0, ate(-1)) }
}

/** Onde o centro do facho bate: no plano útil (h abaixo da luminária) ou antes, numa parede a `parede` metros. */
export function alvo(aim: Aim, h: number, parede = Infinity) {
  const t = (aim.incl * Math.PI) / 180, noPlano = h * Math.tan(t)
  const naParede = noPlano > parede + 1e-6
  const dist = naParede ? parede : noPlano
  return { dist, naParede, percurso: naParede ? parede / Math.sin(t) : h / Math.cos(t) }
}

/** A mira foi arrastada pra (dx,dy) em relação ao spot: que inclinação e direção são essas? */
export function mirarEm(dx: number, dy: number, h: number, pd: number, paredeEm: (azim: number) => number): Aim {
  const d = Math.hypot(dx, dy), azim = Math.round((Math.atan2(dy, dx) * 180) / Math.PI)
  if (d < 0.12) return { incl: 0, azim }
  const parede = paredeEm(azim)
  // em cima (ou além) da parede = iluminar a parede
  const incl = d >= parede - 0.15 ? Math.atan(parede / Math.max(0.3, pd - ALTURA_NA_PAREDE)) : Math.atan(d / h)
  return { incl: Math.min(80, Math.round((incl * 180) / Math.PI)), azim }
}
