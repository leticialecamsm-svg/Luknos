// Spots encaixados no perfil. Cada spot fica guardado no perfil onde está
// (fração 0..1 do comprimento dele); quando os perfis estão unidos numa fonte
// só, arrastar leva o spot pra qualquer perfil do conjunto.

import type { Shape, Spec } from './cad-state'
import { comprimento, projetar, pontoEm, type TrilhoItem } from './cad-trilho'
import { grupoDe } from './cad-tape'

/** Perfis do conjunto (o próprio, se não estiver unido). */
export const perfisDoGrupo = (shapes: Shape[], s: Shape) => grupoDe(shapes, s).filter(x => x.kind === 'perfil')

/** Todos os spots do conjunto. */
export const spotsDoGrupo = (shapes: Shape[], s: Shape): TrilhoItem[] => perfisDoGrupo(shapes, s).flatMap(x => x.itens ?? [])

/** Reparte os spots por igual ao longo da soma dos perfis do conjunto. */
export function distribuirNoGrupo(shapes: Shape[], s: Shape, itens: TrilhoItem[]): Shape[] {
  const g = perfisDoGrupo(shapes, s), comps = g.map(x => comprimento(x.pts)), total = comps.reduce((a, b) => a + b, 0)
  if (!g.length || !(total > 0)) return shapes
  const por = new Map<number, TrilhoItem[]>(g.map(x => [x.id, []]))
  itens.forEach((it, i) => {
    let d = ((i + 0.5) / itens.length) * total, m = 0
    while (m < g.length - 1 && d > comps[m]) d -= comps[m++]
    por.get(g[m].id)!.push({ ...it, f: comps[m] ? Math.min(1, d / comps[m]) : 0 })
  })
  const spec = g.map(x => x.specs?.spot).find(Boolean)
  return shapes.map(x => (por.has(x.id) ? { ...x, itens: por.get(x.id), specs: spec ? { ...x.specs, spot: spec } : x.specs } : x))
}

/** Arrasta o spot k do perfil `id` até (x, y): vai pro ponto mais perto entre os perfis do conjunto. */
export function moverSpot(shapes: Shape[], id: number, k: number, x: number, y: number): Shape[] {
  const origem = shapes.find(s => s.id === id), it = origem?.itens?.[k]
  if (!origem || !it) return shapes
  let alvo = origem, f = 0, lado: 1 | -1 = 1, menor = Infinity
  for (const s of perfisDoGrupo(shapes, origem)) {
    const fs = projetar(s.pts, x, y), q = pontoEm(s.pts, fs), d = Math.hypot(q.x - x, q.y - y)
    if (d < menor) { menor = d; alvo = s; f = fs; lado = q.ux * (y - q.y) - q.uy * (x - q.x) >= 0 ? 1 : -1 }
  }
  const novo = { ...it, f, lado }
  if (alvo.id === id) return shapes.map(s => (s.id === id ? { ...s, itens: s.itens!.map((v, i) => (i === k ? novo : v)) } : s))
  const spec: Spec | undefined = origem.specs?.spot
  return shapes.map(s => {
    if (s.id === id) return { ...s, itens: s.itens!.filter((_, i) => i !== k) }
    if (s.id === alvo.id) return { ...s, itens: [...(s.itens ?? []), novo], specs: spec && !s.specs?.spot ? { ...s.specs, spot: spec } : s.specs }
    return s
  })
}
