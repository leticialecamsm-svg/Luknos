// IES padrão por tipo de bloco: o projeto já nasce com a fotometria certa
// sem precisar subir arquivo em cada luminária. Vale quando o item não tem
// IES nem fluxo próprios; o que for digitado/enviado na especificação manda.

import type { Luz } from './cad-luz'
import { IES_VIGO_2W, IES_VIGO_4W, IES_PAINEL_24W, IES_DICROICA } from './cad-ies-fabricantes'

interface Regra { teste: (nome: string) => boolean; luz: Luz }
const L = (ies: Luz['ies']): Luz => ({ qtd: 1, pd: 2.7, ies })

// A ordem importa: a primeira regra que casar vale.
const REGRAS: Regra[] = [
  { teste: n => /vigo/i.test(n) && /(2\s*focos|4\s*w)/i.test(n), luz: L(IES_VIGO_4W) },
  { teste: n => /vigo/i.test(n) && /(1\s*foco|2\s*w)/i.test(n), luz: L(IES_VIGO_2W) },
  { teste: n => /painel/i.test(n) && /24\s*w/i.test(n), luz: L(IES_PAINEL_24W) },
  { teste: n => /dicr[oó]i/i.test(n), luz: L(IES_DICROICA) },
]

/** Luz padrão pelo nome do bloco (ou da especificação); undefined se não houver. */
export function luzPadrao(...nomes: (string | undefined)[]): Luz | undefined {
  for (const n of nomes) { if (!n) continue; const r = REGRAS.find(x => x.teste(n)); if (r) return r.luz }
  return undefined
}

/** Luz do item: a da especificação, se tiver IES ou fluxo; senão a padrão do bloco. */
export function luzDoItem(luz: Luz | undefined, ...nomes: (string | undefined)[]): Luz | undefined {
  if (luz && (luz.ies || luz.fluxo)) return luz
  return luzPadrao(...nomes)
}
