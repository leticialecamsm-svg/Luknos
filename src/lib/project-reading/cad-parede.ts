// Fase 3: parede e facho.
//  - elevação: iluminância vertical numa parede, E_v = I·cosθ/d² (+ luz refletida);
//  - área alvo: retângulo na parede com meta em lux, veredito e causa;
//  - corte do facho: ângulos de 50% (beam) e 10% (field) lidos do IES e onde
//    o facho encosta na parede:  Δz = x / tan(τ + α)  (abaixo da luminária).

import { curvaDe, PASSO, type Luz } from './cad-luz'
import type { Radiosidade } from './cad-radiosidade'

export interface GradeParede { u: number[]; v: number[]; e: number[][] /* [iv][iu] lux */; L: number; pd: number; passo: number }

/** Mede a parede i (do ponto i ao i+1 do contorno anti-horário). */
export function medidasParede(poly: number[], i: number) {
  const n = poly.length / 2, j = (i + 1) % n
  const ax = poly[i * 2], ay = poly[i * 2 + 1], bx = poly[j * 2], by = poly[j * 2 + 1], L = Math.hypot(bx - ax, by - ay)
  return { ax, ay, bx, by, L, ex: (bx - ax) / L, ey: (by - ay) / L, nx: -(by - ay) / L, ny: (bx - ax) / L }
}

/** Grade de iluminância vertical na parede (u ao longo dela, v na altura). */
export function elevacao(rad: Radiosidade, i: number, pd: number, passo = 0.1): GradeParede {
  const w = medidasParede(rad.poly, i)
  const nu = Math.max(2, Math.min(150, Math.round(w.L / passo))), nv = Math.max(2, Math.min(60, Math.round(pd / passo)))
  const u: number[] = [], v: number[] = [], e: number[][] = []
  for (let a = 0; a < nu; a++) u.push(((a + 0.5) / nu) * w.L)
  for (let b = 0; b < nv; b++) v.push(((b + 0.5) / nv) * pd)
  for (let b = 0; b < nv; b++) {
    const row: number[] = []
    for (let a = 0; a < nu; a++) row.push(rad.ponto(w.ax + w.ex * u[a] + w.nx * 0.003, w.ay + w.ey * u[a] + w.ny * 0.003, v[b], w.nx, w.ny, 0, i))
    e.push(row)
  }
  return { u, v, e, L: w.L, pd, passo: w.L / nu }
}

export interface Alvo { u0: number; u1: number; v0: number; v1: number; meta: number }
export interface RelatorioAlvo {
  pct: number; min: number; med: number; max: number; razao: number
  veredito: 'coberta' | 'falhas' | 'nao'
  motivos: string[]
  vaziosU: number[] // posições (u) entre luminárias com lux abaixo da meta
}

export function analisarAlvo(g: GradeParede, a: Alvo): RelatorioAlvo {
  const vals: number[] = []
  const iu = g.u.map((x, k) => ({ x, k })).filter(({ x }) => x >= a.u0 && x <= a.u1).map(o => o.k)
  const iv = g.v.map((y, k) => ({ y, k })).filter(({ y }) => y >= a.v0 && y <= a.v1).map(o => o.k)
  for (const b of iv) for (const k of iu) vals.push(g.e[b][k])
  if (!vals.length) return { pct: 0, min: 0, med: 0, max: 0, razao: 0, veredito: 'nao', motivos: ['A área alvo está fora da parede.'], vaziosU: [] }
  const min = Math.min(...vals), max = Math.max(...vals), med = vals.reduce((s, x) => s + x, 0) / vals.length
  const pct = (vals.filter(x => x >= a.meta).length / vals.length) * 100
  const veredito = pct >= 95 ? 'coberta' : pct >= 60 ? 'falhas' : 'nao'
  const motivos: string[] = []
  // média por coluna: acha laterais descobertas e vazios entre luminárias
  const col = iu.map(k => iv.reduce((s, b) => s + g.e[b][k], 0) / iv.length)
  const vaziosU: number[] = []
  col.forEach((c, n) => { if (c < a.meta) vaziosU.push(g.u[iu[n]]) })
  const terco = Math.max(1, Math.floor(col.length / 5))
  const ladoE = col.slice(0, terco).reduce((s, x) => s + x, 0) / terco, ladoD = col.slice(-terco).reduce((s, x) => s + x, 0) / terco
  if (med < a.meta * 0.9) motivos.push(`Lux baixo demais: média de ${Math.round(med)} lx para meta de ${Math.round(a.meta)} lx.`)
  if (max > a.meta * 3) motivos.push(`Lux alto demais em pontos da área (${Math.round(max)} lx, mais de 3× a meta): facho estreito ou luminária muito perto da parede.`)
  if (ladoE < a.meta * 0.6) motivos.push('Lateral esquerda descoberta (a luz acaba antes do canto da área).')
  if (ladoD < a.meta * 0.6) motivos.push('Lateral direita descoberta (a luz acaba antes do canto da área).')
  const meio = col.slice(terco, col.length - terco)
  if (meio.length && Math.min(...meio) < a.meta * 0.75 && med >= a.meta * 0.9) motivos.push('Vazio entre luminárias: a luz cai abaixo da meta no meio do vão.')
  if (!motivos.length && veredito !== 'coberta') motivos.push('A luz chega, mas não cobre toda a área na meta: veja o mapa para achar onde falha.')
  return { pct, min, med, max, razao: min ? max / min : Infinity, veredito, motivos, vaziosU }
}

/** Semiângulos (graus) onde a intensidade cai a 50% (beam) e 10% (field) do máximo. */
export function angulosFacho(l: Luz): { beam: number; field: number; imax: number } {
  const c = curvaDe(l), imax = Math.max(...c, 1e-9)
  let beam = 0, field = 0
  for (let j = 0; j < c.length; j++) { const g = j * PASSO; if (!beam && c[j] < imax * 0.5) beam = g; if (!field && c[j] < imax * 0.1) field = g }
  return { beam: beam || 90, field: field || 90, imax }
}

/** Δz: quanto abaixo da luminária o raio com semiângulo α toca a parede, a x metros, inclinada τ pra ela. */
export const deltaZ = (x: number, tauDeg: number, alfaDeg: number) => {
  const a = ((tauDeg + alfaDeg) * Math.PI) / 180
  return a >= Math.PI / 2 - 1e-6 ? 0 : a <= 0 ? Infinity : x / Math.tan(a)
}

/** Espaçamento entre luminárias vizinhas ao longo da parede e o pior lux entre elas, na altura do alvo. */
export function espacamento(g: GradeParede, us: number[], vAlvo: number) {
  const iv = g.v.reduce((best, y, k) => (Math.abs(y - vAlvo) < Math.abs(g.v[best] - vAlvo) ? k : best), 0)
  const ord = [...us].sort((a, b) => a - b)
  const pares: { a: number; b: number; dist: number; min: number }[] = []
  for (let k = 0; k + 1 < ord.length; k++) {
    let mn = Infinity
    g.u.forEach((x, n) => { if (x >= ord[k] && x <= ord[k + 1]) mn = Math.min(mn, g.e[iv][n]) })
    if (mn < Infinity) pares.push({ a: ord[k], b: ord[k + 1], dist: ord[k + 1] - ord[k], min: mn })
  }
  return pares
}
