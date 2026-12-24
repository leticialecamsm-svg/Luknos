// Junta o trabalho de duas telas no mesmo desenho e resume o que mudou entre
// duas versões. Tudo em cima do estado salvo (SavedState).
import type { SavedState } from './cad-state'
import type { Pacote } from './cad-sync'

/** Compara ignorando a ordem das chaves (o banco devolve o JSON reordenado). */
const fixo = (v: unknown): string => {
  if (v === undefined) return ''
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return `[${v.map(fixo).join(',')}]`
  const o = v as Record<string, unknown>
  return `{${Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => `${k}:${fixo(o[k])}`).join(',')}}`
}
export const igual = (a: unknown, b: unknown) => fixo(a) === fixo(b)

const movidos = (s: SavedState) => {
  const m = new Map<string, unknown>(s.ov ?? [])
  for (const [xf, hs] of s.ovg ?? []) for (const h of hs) m.set(h, xf)
  return m
}

/** Três vias, item a item: o que EU mudei desde `base` fica; o resto vem de `deles`. */
function junta<T>(base: Map<unknown, T>, meu: Map<unknown, T>, deles: Map<unknown, T>): Map<unknown, T> {
  const out = new Map<unknown, T>()
  for (const k of Array.from(new Set([...Array.from(deles.keys()), ...Array.from(meu.keys())]))) {
    const mudei = base.has(k) !== meu.has(k) || !igual(base.get(k), meu.get(k))
    const de = mudei ? meu : deles
    if (de.has(k)) out.set(k, de.get(k)!)
  }
  return out
}

export function mesclar(base: SavedState, meu: SavedState, deles: SavedState): SavedState {
  const lista = <T extends { id: number }>(a: T[] = [], b: T[] = [], c: T[] = []) => {
    const m = (l: T[]) => new Map<unknown, T>(l.map(x => [x.id, x]))
    return Array.from(junta(m(a), m(b), m(c)).values())
  }
  const um = <T,>(a: T, b: T, c: T) => (igual(a, b) ? c : b)
  const cortes = (s: SavedState) => new Map((s.cut ?? []).map(c => [JSON.stringify(c), c]))
  const libs = new Map([...(deles.libs ?? []), ...(meu.libs ?? [])].map(b => [b.name, b]))
  const cut = Array.from(junta(cortes(base), cortes(meu), cortes(deles)).values())
  return {
    ...meu,
    ov: Array.from(junta(movidos(base), movidos(meu), movidos(deles)).entries()) as SavedState['ov'],
    ovg: [],
    cp: lista(base.cp, meu.cp, deles.cp), shapes: lista(base.shapes, meu.shapes, deles.shapes), dims: lista(base.dims, meu.dims, deles.dims),
    next: Math.max(meu.next, deles.next),
    modelos: um(base.modelos, meu.modelos, deles.modelos),
    cut: cut.length ? cut : undefined,
    libs: Array.from(libs.values()),
    hidden: um(base.hidden, meu.hidden, deles.hidden),
    plot: um(base.plot, meu.plot, deles.plot),
    unit: um(base.unit, meu.unit, deles.unit),
  }
}

/** O que aplicar numa tela que está em `de` pra ela ficar como `para`. null = nada muda no desenho. */
export function pacoteEntre(de: SavedState, para: SavedState): Pacote | null {
  const lista = <T extends { id: number }>(a: T[] = [], b: T[] = []) => {
    const antes = new Map(a.map(x => [x.id, x])), depois = new Set(b.map(x => x.id))
    const up = b.filter(x => !igual(antes.get(x.id), x)), del = a.filter(x => !depois.has(x.id)).map(x => x.id)
    return up.length || del.length ? { up, del } : undefined
  }
  const p: Pacote = { de: 'servidor', next: para.next, shapes: lista(de.shapes, para.shapes), dims: lista(de.dims, para.dims), cp: lista(de.cp, para.cp) }
  const a = movidos(de), b = movidos(para), ov: NonNullable<Pacote['ov']> = []
  b.forEach((xf, h) => { if (!a.has(h) || !igual(a.get(h), xf)) ov.push([h, xf as any]) })
  a.forEach((_, h) => { if (!b.has(h)) ov.push([h, 0]) })
  if (ov.length) p.ov = ov
  if (!igual(de.modelos ?? [], para.modelos ?? [])) p.modelos = para.modelos ?? []
  if (!igual(de.cut ?? [], para.cut ?? [])) p.cut = para.cut ?? []
  if (p.cp) p.libs = para.libs
  return p.shapes || p.dims || p.cp || p.ov || p.modelos || p.cut ? p : null
}

const NOMES: Record<string, [string, string]> = {
  perfil: ['perfil', 'perfis'], fita: ['fita', 'fitas'], fonte: ['driver', 'drivers'], trilho: ['trilho', 'trilhos'], text: ['texto', 'textos'], arrow: ['seta', 'setas'],
  porta: ['porta', 'portas'], janela: ['janela', 'janelas'], ambiente: ['ambiente', 'ambientes'], bloco: ['bloco', 'blocos'], cota: ['cota', 'cotas'], traço: ['traço', 'traços'],
}

/** "+3 blocos · −1 perfil · 2 cotas alteradas" */
export function resumoMudancas(antes: SavedState | null | undefined, depois: SavedState): string {
  const vazio = { v: 1, ov: [], cp: [], shapes: [], dims: [], next: 1, libs: [], hidden: [] } as SavedState
  const p = pacoteEntre(antes ?? vazio, depois)
  const cont = new Map<string, number>()
  const soma = (sinal: '+' | '−' | '~', tipo: string, n = 1) => cont.set(`${sinal}${tipo}`, (cont.get(`${sinal}${tipo}`) ?? 0) + n)
  const conta = <T extends { id: number }>(ids: { up: T[]; del: number[] } | undefined, velhos: T[], tipo: (x: T) => string) => {
    const m = new Map(velhos.map(x => [x.id, x]))
    ids?.up.forEach(x => soma(m.has(x.id) ? '~' : '+', tipo(x)))
    ids?.del.forEach(id => soma('−', tipo(m.get(id)!)))
  }
  const forma = (s: { kind: string }) => (NOMES[s.kind] ? s.kind : 'traço')
  conta(p?.shapes, antes?.shapes ?? [], forma)
  conta(p?.cp, antes?.cp ?? [], () => 'bloco')
  conta(p?.dims, antes?.dims ?? [], () => 'cota')
  if (p?.ov) soma('~', 'traço', p.ov.length)
  if (p?.cut) soma('~', 'traço')
  const verbo = { '+': '+', '−': '−', '~': '✎ ' }
  const partes = Array.from(cont.entries()).map(([k, n]) => `${verbo[k[0] as '+']}${n} ${NOMES[k.slice(1)][n > 1 ? 1 : 0]}`)
  return partes.join(' · ') || 'Ajustes de configuração'
}
