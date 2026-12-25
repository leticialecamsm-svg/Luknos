// IES padrão por tipo de bloco: o projeto já nasce com a fotometria certa
// sem precisar subir arquivo em cada luminária. Vale quando o item não tem
// IES nem fluxo próprios; o que for digitado/enviado na especificação manda.

import type { Luz } from './cad-luz'
import { IES_VIGO_2W, IES_VIGO_4W, IES_VIGO_6W, IES_VIGO_10W, IES_VIGO_20W, IES_PAINEL_24W, IES_DICROICA, IES_REFLETOR } from './cad-ies-fabricantes'

interface Regra { teste: (nome: string) => boolean; luz: Luz }
const L = (ies: Luz['ies']): Luz => ({ qtd: 1, pd: 2.7, ies })

// A ordem importa: a primeira regra que casar vale.
const REGRAS: Regra[] = [
  { teste: n => /vigo/i.test(n) && /(\b10\s*focos|\b20\s*w)/i.test(n), luz: L(IES_VIGO_20W) },
  { teste: n => /vigo/i.test(n) && /(\b5\s*focos|\b10\s*w)/i.test(n), luz: L(IES_VIGO_10W) },
  { teste: n => /vigo/i.test(n) && /(\b3\s*focos|\b6\s*w)/i.test(n), luz: L(IES_VIGO_6W) },
  { teste: n => /vigo/i.test(n) && /(\b2\s*focos|\b4\s*w)/i.test(n), luz: L(IES_VIGO_4W) },
  { teste: n => /vigo/i.test(n) && /(\b1\s*foco|\b2\s*w)/i.test(n), luz: L(IES_VIGO_2W) },
  { teste: n => /painel/i.test(n) && /24\s*w/i.test(n), luz: L(IES_PAINEL_24W) },
  { teste: n => /dicr[oó]i/i.test(n), luz: L(IES_DICROICA) },
  { teste: n => /refletor/i.test(n), luz: L(IES_REFLETOR) },
]

const qtdDoNome = (n: string) => (/qu[aá]druplo/i.test(n) ? 4 : /triplo/i.test(n) ? 3 : /duplo/i.test(n) ? 2 : 1)

/** Luz padrão pelo nome do bloco (ou da especificação); undefined se não houver. "Duplo/triplo" no nome vira 2/3 lâmpadas (só dicroica). */
export function luzPadrao(...nomes: (string | undefined)[]): Luz | undefined {
  for (const n of nomes) {
    if (!n) continue
    const r = REGRAS.find(x => x.teste(n)); if (!r) continue
    return r.luz.ies === IES_DICROICA ? { ...r.luz, qtd: qtdDoNome(n) } : r.luz
  }
  return undefined
}

/**
 * Luz do item: a da especificação, se tiver IES ou fluxo; senão o IES padrão do bloco,
 * mantendo o que já foi digitado (lâmpadas, pé-direito, plano).
 */
export function luzDoItem(luz: Luz | undefined, ...nomes: (string | undefined)[]): Luz | undefined {
  if (luz && (luz.ies || luz.fluxo)) return luz
  const p = luzPadrao(...nomes)
  if (!p) return luz
  return luz ? { ...p, qtd: luz.qtd > 1 ? luz.qtd : p.qtd, pd: luz.pd || p.pd, plano: luz.plano } : p
}

/** Spot de trilho/perfil sem lâmpada definida entra com a dicroica padrão, pra o facho já aparecer. */
export function luzDoSpot(luz: Luz | undefined, nome?: string): Luz {
  const l = luzDoItem(luz, nome)
  if (l && (l.ies || l.fluxo)) return l
  const p = luzPadrao('dicroica')!
  return { ...p, qtd: 1, pd: luz?.pd || p.pd, plano: luz?.plano }
}
