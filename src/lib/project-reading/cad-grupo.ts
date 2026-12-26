// Agrupar: itens desenhados ou colocados passam a andar juntos. Traços do
// arquivo original (chaves 'o') não entram.
import type { Edits } from './cad-state'

type Chave = string
const porTipo = (e: Edits) => ({ s: e.shapes, c: e.cp, d: e.dims })

export function grupoDaChave(e: Edits, k: Chave): number | undefined {
  const lista = porTipo(e)[k[0] as 's'] as { id: number; grupo?: number }[] | undefined
  return lista?.find(x => x.id === Number(k.slice(1)))?.grupo
}

/**
 * Pegar um item do grupo pega o grupo todo. Se a seleção nova tirou um item que
 * estava selecionado (shift + clique), sai o grupo inteiro.
 */
export function comGrupo(e: Edits, keys: Chave[], antes: Chave[] = []): Chave[] {
  const novos = new Set(keys)
  const fora = new Set(antes.filter(k => !novos.has(k)).map(k => grupoDaChave(e, k)).filter((g): g is number => g !== undefined))
  // retirada = o shift + clique: sai exatamente um e o resto continua
  const tirando = antes.length - keys.length === 1 && keys.every(k => antes.includes(k))
  const pegos = new Set(keys.map(k => grupoDaChave(e, k)).filter((g): g is number => g !== undefined))
  const out = keys.filter(k => !(tirando && fora.has(grupoDaChave(e, k)!)))
  const tem = new Set(out)
  for (const [t, lista] of Object.entries(porTipo(e))) for (const x of lista as { id: number; grupo?: number }[]) {
    if (x.grupo !== undefined && pegos.has(x.grupo) && !(tirando && fora.has(x.grupo)) && !tem.has(t + x.id)) { out.push(t + x.id); tem.add(t + x.id) }
  }
  return out
}

/** Agrupa a seleção (junto vai o preenchimento das linhas escolhidas). null = menos de dois itens. */
export function agrupar(e: Edits, keys: Chave[]): { ed: Edits; keys: Chave[] } | null {
  const set = new Set(keys.filter(k => k[0] !== 'o'))
  const linhas = new Set(e.shapes.filter(s => set.has('s' + s.id)).map(s => s.id))
  for (const s of e.shapes) if (s.kind === 'area' && s.fonte?.some(i => linhas.has(i))) set.add('s' + s.id)
  if (set.size < 2) return null
  const g = e.next
  const marca = <T extends { id: number; grupo?: number }>(t: string, l: T[]) => l.map(x => (set.has(t + x.id) ? { ...x, grupo: g } : x))
  return { ed: { ...e, shapes: marca('s', e.shapes), cp: marca('c', e.cp), dims: marca('d', e.dims), next: g + 1 }, keys: Array.from(set) }
}

export function desagrupar(e: Edits, keys: Chave[]): Edits {
  const set = new Set(keys)
  const solta = <T extends { id: number; grupo?: number }>(t: string, l: T[]) => l.map(x => { if (!set.has(t + x.id) || x.grupo === undefined) return x; const { grupo: _, ...resto } = x; return resto as T })
  return { ...e, shapes: solta('s', e.shapes), cp: solta('c', e.cp), dims: solta('d', e.dims) }
}
