// "Cotar perfis": põe de uma vez a cota de comprimento nos perfis que ainda
// não têm, ou tira todas as cotas de perfil.
import type { Shape, Dim, Edits } from './cad-state'
import { pointInPoly, isRoom } from './cad-rooms'
import { eixoComQuinas, sobraDasQuinas } from './cad-quina'

const AFASTAMENTO = 0.25 // m, além da borda do perfil

/** A cota mede este perfil? (as duas pontas dela caem nas duas pontas do perfil) */
export function cotaDoPerfil(d: Dim, s: Shape, unitToMeters: number): boolean {
  if (s.kind !== 'perfil') return false
  const [x0, y0, x1, y1] = s.pts, tol = (s.w ?? 0) / 2 + 0.08 / unitToMeters
  const perto = (x: number, y: number, px: number, py: number) => Math.hypot(x - px, y - py) <= tol
  return (perto(d.ax, d.ay, x0, y0) && perto(d.bx, d.by, x1, y1)) || (perto(d.ax, d.ay, x1, y1) && perto(d.bx, d.by, x0, y0))
}

const perfis = (e: Edits) => e.shapes.filter(s => s.kind === 'perfil' && s.pts.length === 4 && !s.vertical)
// perfil curvo não leva cota de ponta a ponta: a cota dele corre junto da curva
const curvos = (e: Edits) => e.shapes.filter(s => s.kind === 'perfil' && s.pts.length > 4)

export function todosCotados(e: Edits, unitToMeters: number) {
  const p = perfis(e)
  const c = curvos(e)
  return p.length + c.length > 0 && c.every(s => s.cotaC) && p.every(s => e.dims.some(d => cotaDoPerfil(d, s, unitToMeters)))
}

/** Acrescenta cota só em quem não tem. A cota fica pro lado de dentro do ambiente. */
export function cotarPerfis(e: Edits, unitToMeters: number): { ed: Edits; novas: number } {
  const salas = e.shapes.filter(isRoom)
  let next = e.next
  const novas: Dim[] = []
  for (const s of perfis(e)) {
    if (e.dims.some(d => cotaDoPerfil(d, s, unitToMeters))) continue
    const [ax, ay, bx, by] = eixoComQuinas(s), len = Math.hypot(bx - ax, by - ay)
    if (!(len > 0)) continue
    const nx = -(by - ay) / len, ny = (bx - ax) / len, off = (s.w ?? 0) / 2 + AFASTAMENTO / unitToMeters
    const dentro = (k: number) => salas.some(r => pointInPoly(r.pts, (ax + bx) / 2 + nx * off * k, (ay + by) / 2 + ny * off * k))
    novas.push({ id: next++, ax, ay, bx, by, off: !dentro(1) && dentro(-1) ? -off : off })
  }
  const faltam = new Set(curvos(e).filter(s => !s.cotaC).map(s => s.id))
  const shapes = faltam.size ? e.shapes.map(s => (faltam.has(s.id) ? { ...s, cotaC: true } : s)) : e.shapes
  return { ed: { ...e, shapes, dims: [...e.dims, ...novas], next }, novas: novas.length + faltam.size }
}

export function tirarCotasDosPerfis(e: Edits, unitToMeters: number): Edits {
  const p = perfis(e)
  const ids = new Set(curvos(e).map(s => s.id))
  return { ...e, shapes: e.shapes.map(s => (ids.has(s.id) ? { ...s, cotaC: undefined } : s)), dims: e.dims.filter(d => !p.some(s => cotaDoPerfil(d, s, unitToMeters))) }
}

/**
 * Redimensiona uma cota pelo valor digitado (em metros): a primeira ponta fica e
 * a segunda anda na mesma direção. Se a cota é de um perfil, o perfil muda junto.
 */
export function redimensionarCota(e: Edits, id: number, metros: number, unitToMeters: number): { ed: Edits; perfil: boolean } {
  const d = e.dims.find(x => x.id === id)
  if (!d || !(metros > 0)) return { ed: e, perfil: false }
  const L = Math.hypot(d.bx - d.ax, d.by - d.ay)
  if (!L) return { ed: e, perfil: false }
  const novo = metros / unitToMeters
  const s = e.shapes.find(x => cotaDoPerfil(d, x, unitToMeters))
  if (!s) {
    const dims = e.dims.map(x => (x.id === id ? { ...x, bx: d.ax + ((d.bx - d.ax) / L) * novo, by: d.ay + ((d.by - d.ay) / L) * novo } : x))
    return { ed: { ...e, dims }, perfil: false }
  }
  const [x0, y0, x1, y1] = s.pts
  const fixaInicio = Math.hypot(d.ax - x0, d.ay - y0) <= Math.hypot(d.ax - x1, d.ay - y1)
  const [fx, fy, mx, my] = fixaInicio ? [x0, y0, x1, y1] : [x1, y1, x0, y0]
  const lp = Math.hypot(mx - fx, my - fy) || 1, ux = (mx - fx) / lp, uy = (my - fy) / lp
  // o valor digitado é a barra inteira: o que passa do eixo nas quinas sai do eixo
  const eixo = Math.max(novo * 0.01, novo - sobraDasQuinas(s)), nx = fx + ux * eixo, ny = fy + uy * eixo
  const sobraFixa = s.quina?.[fixaInicio ? 0 : 1] ?? 0, tx = fx - ux * sobraFixa, ty = fy - uy * sobraFixa
  const pts = fixaInicio ? [fx, fy, nx, ny] : [nx, ny, fx, fy]
  return {
    perfil: true,
    ed: {
      ...e,
      shapes: e.shapes.map(x => (x.id === s.id ? { ...x, pts, metros: undefined } : x)),
      dims: e.dims.map(x => (x.id === id ? { ...x, ax: tx, ay: ty, bx: tx + ux * novo, by: ty + uy * novo, off: x.off } : x)),
    },
  }
}

type Trecho = [number, number, number, number]
/**
 * Uma parede costuma vir em vários traços: junta ao traço apontado os que continuam na mesma reta
 * (encostados ou sobrepostos). Vão de porta separa.
 */
export function trechoInteiro(base: Trecho, outros: Trecho[], tol: number): Trecho {
  const [ax, ay, bx, by] = base, L = Math.hypot(bx - ax, by - ay)
  if (!(L > 0)) return base
  const ux = (bx - ax) / L, uy = (by - ay) / L
  const fora = (x: number, y: number) => Math.abs((x - ax) * uy - (y - ay) * ux)
  const t = (x: number, y: number) => (x - ax) * ux + (y - ay) * uy
  let resta = outros.filter(s => fora(s[0], s[1]) <= tol && fora(s[2], s[3]) <= tol)
    .map(s => { const p = t(s[0], s[1]), q = t(s[2], s[3]); return [Math.min(p, q), Math.max(p, q)] as [number, number] })
  let de = 0, ate = L, cresceu = true
  while (cresceu) {
    cresceu = false
    resta = resta.filter(([p, q]) => {
      if (p > ate + tol || q < de - tol) return true
      if (p < de - 1e-9 || q > ate + 1e-9) { de = Math.min(de, p); ate = Math.max(ate, q); cresceu = true }
      return false
    })
  }
  return [ax + ux * de, ay + uy * de, ax + ux * ate, ay + uy * ate]
}
