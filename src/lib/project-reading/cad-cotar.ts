// "Cotar perfis": põe de uma vez a cota de comprimento nos perfis que ainda
// não têm, ou tira todas as cotas de perfil.
import type { Shape, Dim, Edits } from './cad-state'
import { pointInPoly, isRoom } from './cad-rooms'

const AFASTAMENTO = 0.25 // m, além da borda do perfil

/** A cota mede este perfil? (as duas pontas dela caem nas duas pontas do perfil) */
export function cotaDoPerfil(d: Dim, s: Shape, unitToMeters: number): boolean {
  if (s.kind !== 'perfil') return false
  const [x0, y0, x1, y1] = s.pts, tol = (s.w ?? 0) / 2 + 0.08 / unitToMeters
  const perto = (x: number, y: number, px: number, py: number) => Math.hypot(x - px, y - py) <= tol
  return (perto(d.ax, d.ay, x0, y0) && perto(d.bx, d.by, x1, y1)) || (perto(d.ax, d.ay, x1, y1) && perto(d.bx, d.by, x0, y0))
}

const perfis = (e: Edits) => e.shapes.filter(s => s.kind === 'perfil')

export function todosCotados(e: Edits, unitToMeters: number) {
  const p = perfis(e)
  return p.length > 0 && p.every(s => e.dims.some(d => cotaDoPerfil(d, s, unitToMeters)))
}

/** Acrescenta cota só em quem não tem. A cota fica pro lado de dentro do ambiente. */
export function cotarPerfis(e: Edits, unitToMeters: number): { ed: Edits; novas: number } {
  const salas = e.shapes.filter(isRoom)
  let next = e.next
  const novas: Dim[] = []
  for (const s of perfis(e)) {
    if (e.dims.some(d => cotaDoPerfil(d, s, unitToMeters))) continue
    const [ax, ay, bx, by] = s.pts, len = Math.hypot(bx - ax, by - ay)
    if (!(len > 0)) continue
    const nx = -(by - ay) / len, ny = (bx - ax) / len, off = (s.w ?? 0) / 2 + AFASTAMENTO / unitToMeters
    const dentro = (k: number) => salas.some(r => pointInPoly(r.pts, (ax + bx) / 2 + nx * off * k, (ay + by) / 2 + ny * off * k))
    novas.push({ id: next++, ax, ay, bx, by, off: !dentro(1) && dentro(-1) ? -off : off })
  }
  return { ed: { ...e, dims: [...e.dims, ...novas], next }, novas: novas.length }
}

export function tirarCotasDosPerfis(e: Edits, unitToMeters: number): Edits {
  const p = perfis(e)
  return { ...e, dims: e.dims.filter(d => !p.some(s => cotaDoPerfil(d, s, unitToMeters))) }
}
