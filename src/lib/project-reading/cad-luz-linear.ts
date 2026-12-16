// Efeito de luz de fita/perfil (fonte linear). Conta a luz no plano de
// trabalho em função da distância até a linha, tratando o trecho como uma
// linha comprida (o comum em sanca, marcenaria e perfil).
//
// Direta (teto, marcenaria pra baixo): linha lambertiana a uma altura h:
//   E(x) = Φ'·h² / (2·(h² + x²)^1.5)            [Φ' em lm/m]
// Indireta (sanca, marcenaria pra cima, dilatação): a luz bate numa faixa
// do teto/parede, que reflete (≈70%) e vira uma faixa difusa de largura W:
//   E(x) = η·Φ'/(2W) · [ s/√(H²+s²) ] de s=x−W..x
// Não entra a luz que vem das outras paredes (o real fica um pouco mais claro).

import { intensidadeEm, PASSO, type IesResumo } from './cad-luz'

export type Aplicacao = 'teto' | 'marc-baixo' | 'marc-cima' | 'sanca' | 'dilatacao'
export interface LuzLinear {
  aplic: Aplicacao
  lmm: number // fluxo, lm por metro
  pd: number // pé-direito, m
  alt?: number // marcenaria: altura da fita, m
  plano?: number // plano de trabalho, m (0 = piso)
  lado?: 1 | -1 // pra que lado do traço fica o ambiente
  folga?: number // sanca: da fita ao teto, m (0,25)
  aba?: number // sanca: altura da aba acima da fita, m (0,12)
  recuo?: number // sanca: da fita até a aba, m (0,08)
  ies?: IesResumo // IES da fita/perfil: dá o fluxo por metro e o formato da luz direta
  iesCompr?: number // comprimento do modelo medido no IES, m (1 por padrão)
  difusor?: number // perfil com difusor: fração do fluxo da fita que sai (0–1; padrão 0,8)
  inclinado?: number // perfil 45°: graus que o facho tomba pro lado `lado`
  nicho?: number // altura do nicho/prateleira: da fita até a superfície iluminada, m
  vista?: 'baixo' | 'cima' | 'esquerda' | 'direita' // o desenho é uma vista/corte: a luz só vai pra esse lado
  umLado?: boolean // encostada na parede: a luz só vai pro lado do ambiente (a parede rebate a outra metade)
}

export const APLICACOES: [Aplicacao, string][] = [
  ['teto', 'Teto — luz direta pra baixo'],
  ['marc-baixo', 'Marcenaria — pra baixo'],
  ['marc-cima', 'Marcenaria — pra cima (rebate no teto)'],
  ['sanca', 'Sanca — rebate no teto'],
  ['dilatacao', 'Sanca de dilatação — rebate na parede'],
]

/** Corte do IES (cd/m numa linha infinita): J(γ) = lmm·s(γ) / (2·∫s dγ), pra E = J(γ)·cos²γ/h. */
export function cortePorMetro(l: LuzLinear): ((gDeg: number) => number) | null {
  if (!l.ies) return null
  const c = l.ies.curva
  let area = 0
  for (let j = 0; j < c.length - 1; j++) area += ((c[j] + c[j + 1]) / 2) * ((PASSO * Math.PI) / 180)
  if (!(area > 0)) return null
  return g => (l.lmm * intensidadeEm(c, g)) / (2 * area)
}
/** Fluxo por metro que o IES indica (lm do arquivo ÷ comprimento do modelo). */
export const lmmDoIes = (ies: IesResumo, compr = 1) => Math.round(ies.lm / Math.max(0.05, compr))

const diretaIes = (J: (g: number) => number, h: number, x: number) => {
  if (h <= 0.05) return 0
  const g = Math.atan2(Math.abs(x), h), co = Math.cos(g)
  return (J((g * 180) / Math.PI) * co * co) / h
}
const direta = (lmm: number, h: number, x: number) => (h > 0.05 ? (lmm * h * h) / (2 * Math.pow(h * h + x * x, 1.5)) : 0)
const faixa = (eta: number, lmm: number, H: number, W: number, a: number, x: number) => {
  // faixa difusa de a até a+W (posições em relação à linha), a H do plano
  const F = (s: number) => s / Math.sqrt(H * H + s * s)
  return H > 0.05 && W > 0 ? ((eta * lmm) / (2 * W)) * (F(x - a) - F(x - a - W)) : 0
}

/** Linha lambertiana tombada θ graus pro lado x > 0. */
const tombada = (lmm: number, h: number, x: number, graus: number) => {
  if (h <= 0.05) return 0
  const g = Math.atan2(x, h), co = Math.cos(g)
  return ((lmm / (2 * h)) * Math.max(0, Math.cos(g - (graus * Math.PI) / 180))) * co * co
}

/** Lux no plano a x metros da linha (x > 0 = lado do ambiente). */
export const soUmLado = (l: LuzLinear) => l.aplic === 'sanca' || l.aplic === 'dilatacao' || !!l.umLado
const REFLEXO_PAREDE = 0.5
export function luxLinear(l: LuzLinear, x: number): number {
  const p = l.plano ?? 0, pd = l.pd, alt = l.alt ?? 2.1
  if (l.umLado && x < 0 && l.aplic !== 'sanca' && l.aplic !== 'dilatacao') return 0 // atrás da parede
  const noNicho = !!l.nicho && (l.aplic === 'teto' || l.aplic === 'marc-baixo') // lux na superfície do nicho, não no piso
  if (l.inclinado && (l.aplic === 'teto' || l.aplic === 'marc-baixo')) return tombada(l.lmm, noNicho ? l.nicho! : (l.aplic === 'teto' ? pd : alt) - p, x, l.inclinado)
  if (noNicho) return (l.ies ? diretaIes(cortePorMetro(l)!, l.nicho!, x) : direta(l.lmm, l.nicho!, x)) * (l.umLado ? 1 + REFLEXO_PAREDE : 1)
  switch (l.aplic) {
    // encostada na parede: a parede devolve parte da luz que iria pro outro lado
    case 'teto': return (l.ies ? diretaIes(cortePorMetro(l)!, pd - p, x) : direta(l.lmm, pd - p, x)) * (l.umLado ? 1 + REFLEXO_PAREDE : 1)
    case 'marc-baixo': return (l.ies ? diretaIes(cortePorMetro(l)!, alt - p, x) : direta(l.lmm, alt - p, x)) * (l.umLado ? 1 + REFLEXO_PAREDE : 1)
    case 'marc-cima': { const d = Math.max(0.1, pd - alt); return l.umLado ? faixa(0.5, l.lmm, pd - p, 2 * d, 0, x) : faixa(0.55, l.lmm, pd - p, 3 * d, -1.5 * d, x) } // espalha pros dois lados
    // perfil 45° joga a luz mais pra frente: a faixa refletida fica mais larga e sai mais dela (estimativa)
    case 'sanca': return l.inclinado ? faixa(0.55, l.lmm, pd - p, 1.6, 0.15, x) : faixa(0.5, l.lmm, pd - p, 1.2, 0, x)
    case 'dilatacao': return l.inclinado ? faixa(0.55, l.lmm, (pd - p) * 0.45, 1.1, 0.1, x) : faixa(0.45, l.lmm, (pd - p) * 0.45, 0.8, 0, x)
  }
}

/**
 * Igual a luxLinear, mas com as paredes: a luz que passaria de uma parede volta pra dentro
 * (espelhada), perdendo o que a parede absorve. `frente`/`tras` = distância da linha até a
 * parede do lado do ambiente e do lado oposto; `rho` = refletância da parede.
 */
export function luxComParede(l: LuzLinear, x: number, frente: number, tras: number, rho: number): number {
  let e = luxLinear(l, x)
  if (x >= 0 && x <= frente && isFinite(frente)) e += rho * luxLinear(l, 2 * frente - x)
  if (x <= 0 && -x <= tras && isFinite(tras)) e += rho * luxLinear(l, -2 * tras - x)
  return e
}

/** Resumo pro desenho: pico, onde fica, e até onde vai (10% do pico). */
export function efeitoLinear(l: LuzLinear): { pico: number; xPico: number; ate: number; desde: number } {
  let pico = 0, xPico = 0
  for (let x = -6; x <= 6; x += 0.02) { const e = luxLinear(l, x); if (e > pico) { pico = e; xPico = x } }
  let ate = xPico, desde = xPico
  while (ate < 8 && luxLinear(l, ate) > pico * 0.1) ate += 0.02
  while (desde > -8 && luxLinear(l, desde) > pico * 0.1) desde -= 0.02
  return { pico, xPico, ate, desde }
}

export const DIFUSOR_PADRAO = 0.8
const efetivas = new WeakMap<LuzLinear, LuzLinear>()
/** Luz que realmente sai: no perfil, o difusor (opal) come parte do fluxo da fita nua. */
export function efetiva(l: LuzLinear, noPerfil: boolean): LuzLinear {
  if (!noPerfil) return l
  const k = l.difusor ?? DIFUSOR_PADRAO
  if (k >= 1) return l
  let e = efetivas.get(l)
  if (!e) { e = { ...l, lmm: l.lmm * k }; efetivas.set(l, e) }
  return e
}
