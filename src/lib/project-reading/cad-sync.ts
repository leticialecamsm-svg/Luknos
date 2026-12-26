// Alterações ao vivo entre quem está com o mesmo desenho aberto: em vez do
// desenho inteiro, vai só o que mudou (formas, cópias/blocos, cotas, objetos
// do arquivo movidos/apagados). Objetos do arquivo vão pelo "handle" e
// blocos da biblioteca pelo nome, porque a posição na lista muda de uma
// tela pra outra.
import type { CadModel, LibBlock } from './cad'
import { cortesParaSalvar, cortesDeVolta, type Edits, type Shape, type Dim, type Cp, type M6, type Spec, type ItemModelo, type Corte } from './cad-state'

type CpFio = { grupo?: number; id: number; ref: { h: string } | { lib: string }; xf: M6; attrs?: Record<string, string>; spec?: Spec }
export interface Pacote {
  de: string
  shapes?: { up: Shape[]; del: number[] }
  cp?: { up: CpFio[]; del: number[] }
  dims?: { up: Dim[]; del: number[] }
  ov?: [string, M6 | null | 0][] // 0 = voltou ao original
  next: number
  modelos?: ItemModelo[]
  cut?: Corte[] // lista completa dos traços apagados
  libs?: LibBlock[]
  grande?: boolean // mudança grande demais pra mandar: quem recebe recarrega
}

/**
 * Driver dentro de luminária: cada tela calcula sozinha onde fica a etiqueta.
 * Se isso fosse enviado, duas telas com cálculos diferentes (uma aba antiga,
 * por exemplo) ficariam devolvendo a alteração uma pra outra sem parar.
 */
function soAcompanhou(a: Shape | undefined, b: Shape) {
  if (!a || b.kind !== 'fonte' || b.dentro === undefined) return false
  const resto = ({ pts: _p, w: _w, ...r }: Shape) => JSON.stringify(r)
  return resto(a) === resto(b)
}

function porId<T extends { id: number }>(a: T[], b: T[], igual: (antes: T | undefined, depois: T) => boolean = () => false) {
  const antes = new Map(a.map(x => [x.id, x])), depois = new Set(b.map(x => x.id))
  const up = b.filter(x => antes.get(x.id) !== x && !igual(antes.get(x.id), x)), del = a.filter(x => !depois.has(x.id)).map(x => x.id)
  return up.length || del.length ? { up, del } : undefined
}

export function diferenca(model: CadModel, a: Edits, b: Edits, de: string, libDefs: Map<string, LibBlock>): Pacote | null {
  const p: Pacote = { de, next: b.next }
  p.shapes = porId(a.shapes, b.shapes, soAcompanhou)
  p.dims = porId(a.dims, b.dims)
  const c = porId(a.cp, b.cp)
  if (c) {
    const libs = new Map<string, LibBlock>()
    p.cp = { del: c.del, up: c.up.map(x => {
      const o = model.objs[x.src]
      if (o.kind === 'LIB') { const d = libDefs.get(o.name); if (d) libs.set(o.name, d) }
      return { id: x.id, grupo: x.grupo, ref: o.kind === 'LIB' ? { lib: o.name } : { h: o.h }, xf: x.xf, attrs: x.attrs, spec: x.spec }
    }) }
    if (libs.size) p.libs = Array.from(libs.values())
  }
  if (a.ov !== b.ov) {
    const ov: [string, M6 | null | 0][] = []
    for (const k of Object.keys(b.ov)) if (a.ov[Number(k)] !== b.ov[Number(k)] || !(Number(k) in a.ov)) ov.push([model.objs[Number(k)].h, b.ov[Number(k)]])
    for (const k of Object.keys(a.ov)) if (!(Number(k) in b.ov)) ov.push([model.objs[Number(k)].h, 0])
    if (ov.length) p.ov = ov
  }
  if (a.modelos !== b.modelos) p.modelos = b.modelos ?? []
  if (a.cut !== b.cut) p.cut = cortesParaSalvar(model, b.cut)
  if (!p.shapes && !p.dims && !p.cp && !p.ov && !p.modelos && !p.cut && a.next === b.next) return null
  return p
}

/** Aplica o que chegou. `obj` devolve o índice de um bloco da biblioteca (acrescentando se preciso). */
export function aplicar(e: Edits, p: Pacote, porHandle: Map<string, number>, obj: (lib: string) => number | undefined, model?: CadModel): Edits {
  const junta = <T extends { id: number }>(a: T[], d?: { up: T[]; del: number[] }) => {
    if (!d) return a
    const del = new Set(d.del), up = new Map(d.up.map(x => [x.id, x]))
    const out = a.filter(x => !del.has(x.id)).map(x => up.get(x.id) ?? x)
    const tem = new Set(out.map(x => x.id))
    for (const x of d.up) if (!tem.has(x.id)) out.push(x)
    return out
  }
  let cp = e.cp
  if (p.cp) {
    const up: Cp[] = []
    for (const c of p.cp.up) {
      const src = 'lib' in c.ref ? obj(c.ref.lib) : porHandle.get(c.ref.h)
      if (src !== undefined) up.push({ id: c.id, grupo: c.grupo, src, xf: c.xf, attrs: c.attrs, spec: c.spec })
    }
    cp = junta(e.cp, { up, del: p.cp.del })
  }
  let ov = e.ov
  if (p.ov) {
    ov = { ...e.ov }
    for (const [h, xf] of p.ov) { const i = porHandle.get(h); if (i === undefined) continue; if (xf === 0) delete ov[i]; else ov[i] = xf }
  }
  return { ...e, cp, ov, shapes: junta(e.shapes, p.shapes), dims: junta(e.dims, p.dims), next: Math.max(e.next, p.next), modelos: p.modelos ?? e.modelos, cut: p.cut && model ? cortesDeVolta(model, p.cut, porHandle) : e.cut }
}
