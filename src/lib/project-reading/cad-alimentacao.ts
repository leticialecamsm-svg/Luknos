// Retroalimentação: em que pontos da fita a fonte precisa chegar. A fita de um
// driver pode ser vários trechos unidos; eles são percorridos como uma fita só,
// começando pela ponta mais perto do driver.
import { pontoEm } from './cad-trilho'

/** 12 V: duas pontas a partir de 4 m e um ponto a cada 4,5 m. 24 V: a partir de 10 m, a cada 10 m. */
const REGRA: Record<number, { aPartir: number; cada: number }> = { 12: { aPartir: 4, cada: 4.5 }, 24: { aPartir: 10, cada: 10 } }

/** Sugestão, em frações do comprimento (0 = começo, 1 = fim). */
export function sugerirAlimentacao(metros: number, volt: number): number[] {
  const r = REGRA[volt]
  if (!r || metros < r.aPartir) return [0]
  const partes = Math.max(1, Math.ceil(metros / (r.cada * 1.4)))
  return Array.from({ length: partes + 1 }, (_, i) => i / partes)
}

export interface Trecho { pts: number[]; metros: number }

/** Trechos em sequência, cada um virado no sentido do percurso. */
export function percurso(trechos: Trecho[], perto: [number, number]): Trecho[] {
  const pontas = (t: Trecho) => [[t.pts[0], t.pts[1]], [t.pts[t.pts.length - 2], t.pts[t.pts.length - 1]]]
  const virar = (t: Trecho): Trecho => ({ metros: t.metros, pts: Array.from({ length: t.pts.length / 2 }, (_, i) => t.pts.slice(t.pts.length - 2 * (i + 1), t.pts.length - 2 * i)).flat() })
  const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const todas = trechos.flatMap((t, i) => pontas(t).map((p, fim) => ({ i, fim, p })))
  if (!todas.length) return []
  // ponta solta: a que não tem outra por perto (um quarto do menor trecho)
  const curto = Math.min(...trechos.map(t => dist(pontas(t)[0], pontas(t)[1]) || Infinity)) / 4
  const soltas = todas.filter(a => !todas.some(b => b.i !== a.i && dist(a.p, b.p) <= curto))
  const inicio = (soltas.length ? soltas : todas).reduce((m, a) => (dist(a.p, perto) < dist(m.p, perto) ? a : m))
  const resto = trechos.map((t, i) => ({ t, i })).filter(x => x.i !== inicio.i)
  const out = [inicio.fim ? virar(trechos[inicio.i]) : trechos[inicio.i]]
  while (resto.length) {
    const ate = pontas(out[out.length - 1])[1]
    let k = 0, fim = 0, d = Infinity
    resto.forEach((x, j) => pontas(x.t).forEach((p, f) => { if (dist(ate, p) < d) { d = dist(ate, p); k = j; fim = f } }))
    const [x] = resto.splice(k, 1)
    out.push(fim ? virar(x.t) : x.t)
  }
  return out
}

export const metrosDoPercurso = (p: Trecho[]) => p.reduce((a, t) => a + t.metros, 0)

export function pontoDoPercurso(p: Trecho[], fracao: number): [number, number] {
  let alvo = Math.max(0, Math.min(1, fracao)) * metrosDoPercurso(p)
  for (let i = 0; i < p.length; i++) {
    if (alvo <= p[i].metros + 1e-9 || i === p.length - 1) { const q = pontoEm(p[i].pts, p[i].metros ? alvo / p[i].metros : 0); return [q.x, q.y] }
    alvo -= p[i].metros
  }
  return [0, 0]
}

/** Fração do percurso mais perto de (x, y). */
export function fracaoNoPercurso(p: Trecho[], x: number, y: number): number {
  const total = metrosDoPercurso(p)
  let antes = 0, melhor = 0, d = Infinity
  for (const t of p) {
    for (let k = 0; k <= 200; k++) {
      const q = pontoEm(t.pts, k / 200), dq = Math.hypot(q.x - x, q.y - y)
      if (dq < d) { d = dq; melhor = total ? (antes + (k / 200) * t.metros) / total : 0 }
    }
    antes += t.metros
  }
  return melhor
}
