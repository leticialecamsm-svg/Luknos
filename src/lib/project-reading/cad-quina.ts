// Quina dos perfis: cada barra vai até a face de fora da outra (corte em esquadria),
// e é essa medida que entra no orçamento. O eixo continua sendo o que se posiciona e cota.
import type { Shape } from './cad-state'

type Pt = [number, number]
const unit = (a: Pt, b: Pt): Pt => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
/** Ângulo (rad) que o caminho vira ao sair na direção `u` e seguir na `v`. */
const virada = (u: Pt, v: Pt) => Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])))
const conta = (a: number) => a > Math.PI / 6 && a < Math.PI * 0.76 // reta, curva suave e volta não são quina

const pontas = (p: number[]) => {
  const n = p.length
  return [
    { p: [p[0], p[1]] as Pt, fora: unit([p[2], p[3]], [p[0], p[1]]) },
    { p: [p[n - 2], p[n - 1]] as Pt, fora: unit([p[n - 4], p[n - 3]], [p[n - 2], p[n - 1]]) },
  ]
}
const fechado = (p: number[]) => p.length > 6 && Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]) < 1e-9

/** Recalcula `quina` (quanto cada ponta passa do eixo) e `cantos` (os de dentro da própria linha). */
export function comQuinas(shapes: Shape[]): Shape[] {
  const perfis = shapes.filter(s => s.kind === 'perfil' && !s.vertical && s.pts.length >= 4)
  let mudou = false
  const out = shapes.map(s => {
    if (!perfis.includes(s)) return s
    const w = s.w ?? 0, p = s.pts
    let cantos = 0
    const n = p.length / 2, pt = (i: number): Pt => [p[i * 2], p[i * 2 + 1]]
    for (let i = fechado(p) ? 0 : 1; i < n - 1; i++) {
      const a = virada(unit(pt(i === 0 ? n - 2 : i - 1), pt(i)), unit(pt(i), pt(i + 1)))
      if (conta(a)) cantos += w * Math.tan(a / 2)
    }
    const quina = (fechado(p) ? [0, 0] : pontas(p).map(e => {
      for (const o of perfis) {
        if (o.id === s.id || fechado(o.pts)) continue
        const ow = o.w ?? 0, perto = Math.max(w, ow) * 0.75
        for (const q of pontas(o.pts)) {
          if (Math.hypot(q.p[0] - e.p[0], q.p[1] - e.p[1]) > perto) continue
          const v: Pt = [-q.fora[0], -q.fora[1]], a = virada(e.fora, v)
          if (!conta(a)) continue
          // até onde os dois eixos se cruzam, mais a meia largura do outro
          const det = e.fora[0] * v[1] - e.fora[1] * v[0]
          const t = ((q.p[0] - e.p[0]) * v[1] - (q.p[1] - e.p[1]) * v[0]) / det
          return t + (ow / 2) * Math.tan(a / 2)
        }
      }
      return 0
    })) as [number, number]
    const igual = Math.abs((s.quina?.[0] ?? 0) - quina[0]) < 1e-9 && Math.abs((s.quina?.[1] ?? 0) - quina[1]) < 1e-9 && Math.abs((s.cantos ?? 0) - cantos) < 1e-9
    if (igual) return s
    mudou = true
    return { ...s, quina: quina[0] || quina[1] ? quina : undefined, cantos: cantos || undefined }
  })
  return mudou ? out : shapes
}

/** Eixo com as pontas esticadas até a quina, pra desenhar o corpo do perfil. */
export function eixoComQuinas(s: Shape): number[] {
  if (!s.quina) return s.pts
  const out = [...s.pts], n = out.length
  pontas(s.pts).forEach((e, i) => { const j = i ? n - 2 : 0; out[j] += e.fora[0] * s.quina![i]; out[j + 1] += e.fora[1] * s.quina![i] })
  return out
}

/** Quanto a barra passa do eixo, somando pontas e cantos (unidades do desenho). */
export const sobraDasQuinas = (s: Shape) => (s.quina?.[0] ?? 0) + (s.quina?.[1] ?? 0) + (s.cantos ?? 0)
