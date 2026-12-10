// Facho de luz de cada luminária no piso (ou no plano de trabalho), a partir
// do fluxo e da abertura informados ou de um arquivo IES (LM-63).
// Iluminância no ponto a distância ρ do pé da luminária, altura h:
//   E = n · I(γ) · cos³γ / h²,  γ = atan(ρ/h)

export interface IesResumo { nome: string; lm: number; curva: number[] /* cd por lâmpada, a cada PASSO graus de 0 a 90 */ }
export interface Luz { qtd: number; fluxo?: number; angulo?: number; pd: number; plano?: number; ies?: IesResumo }

export const PASSO = 2.5
const N = 90 / PASSO + 1

/** Lê um arquivo IES (LM-63) e guarda a curva média (todos os planos C), por lâmpada. */
export function lerIes(texto: string, nome = 'arquivo.ies'): IesResumo {
  const i = texto.search(/TILT\s*=/i)
  if (i < 0) throw new Error('Arquivo IES inválido (sem TILT).')
  const linhas = texto.slice(i).split(/\r?\n/)
  let resto = linhas.slice(1).join(' ')
  if (/TILT\s*=\s*INCLUDE/i.test(linhas[0])) {
    // pula o bloco de inclinação: geometria, n ângulos, ângulos, fatores
    const t = resto.trim().split(/[\s,]+/).map(Number)
    const n = t[1]; resto = t.slice(2 + 2 * n).join(' ')
  }
  const v = resto.trim().split(/[\s,]+/).filter(Boolean).map(Number)
  const [nLamp, lmLamp, mult, nV, nH] = v
  let k = 13
  const angV = v.slice(k, k + nV); k += nV
  k += nH // ângulos horizontais
  const cand: number[][] = []
  for (let h = 0; h < nH; h++) { cand.push(v.slice(k, k + nV).map(c => c * mult)); k += nV }
  if (!nV || !nH || cand.some(c => c.length !== nV || c.some(x => !isFinite(x)))) throw new Error('Arquivo IES incompleto.')
  const media = angV.map((_, j) => cand.reduce((s, c) => s + c[j], 0) / nH)
  const em = (g: number) => {
    if (g <= angV[0]) return media[0]
    for (let j = 1; j < nV; j++) if (g <= angV[j]) { const t = (g - angV[j - 1]) / (angV[j] - angV[j - 1] || 1); return media[j - 1] + (media[j] - media[j - 1]) * t }
    return angV[nV - 1] >= 90 ? media[nV - 1] : 0
  }
  const porLampada = Math.max(1, nLamp || 1)
  const curva = Array.from({ length: N }, (_, j) => em(j * PASSO) / porLampada)
  const lm = lmLamp > 0 ? lmLamp : fluxoDaCurva(curva)
  return { nome, lm: Math.round(lm), curva: curva.map(c => Math.round(c * 10) / 10) }
}

function fluxoDaCurva(c: number[]) {
  let f = 0
  for (let j = 0; j < c.length - 1; j++) { const a = (j * PASSO * Math.PI) / 180, b = ((j + 1) * PASSO * Math.PI) / 180; f += ((c[j] + c[j + 1]) / 2) * 2 * Math.PI * (Math.cos(a) - Math.cos(b)) }
  return f
}

/** Curva (cd por lâmpada) — do IES ou feita do fluxo e da abertura (borda suave). */
export function curvaDe(l: Luz): number[] {
  if (l.ies) return l.ies.curva
  const ang = Math.max(5, Math.min(170, l.angulo || 36)), fl = l.fluxo || 0
  const meia = ang / 2
  const forma = Array.from({ length: N }, (_, j) => {
    const g = j * PASSO
    if (g <= meia * 0.75) return 1
    if (g >= meia * 1.5) return 0
    return 0.5 + 0.5 * Math.cos((Math.PI * (g - meia * 0.75)) / (meia * 0.75))
  })
  const f1 = fluxoDaCurva(forma)
  return forma.map(v => (f1 ? (v * fl) / f1 : 0))
}

const intensidade = (c: number[], g: number) => {
  const p = g / PASSO, j = Math.floor(p)
  if (j >= c.length - 1) return c[c.length - 1]
  return c[j] + (c[j + 1] - c[j]) * (p - j)
}

/** Intensidade (cd por lâmpada) a γ graus do eixo (0 = embaixo); acima de 90° não há luz. */
export const intensidadeEm = (c: number[], gammaDeg: number) => (gammaDeg > 90 ? 0 : intensidade(c, Math.max(0, gammaDeg)))

/** Lux a ρ metros do pé da luminária. */
export function lux(l: Luz, rho: number, c = curvaDe(l)): number {
  const h = Math.max(0.1, l.pd - (l.plano ?? 0))
  const g = Math.atan2(rho, h), cs = Math.cos(g)
  return (Math.max(1, l.qtd || 1) * intensidade(c, (g * 180) / Math.PI) * cs * cs * cs) / (h * h)
}

/** Lux no ponto (dx,dy) metros do pé de uma luminária inclinada (incl a partir da vertical, azim na planta). */
export function luxDirigido(l: Luz, aim: { incl: number; azim: number }, dx: number, dy: number, c = curvaDe(l)): number {
  const h = Math.max(0.1, l.pd - (l.plano ?? 0)), t = (aim.incl * Math.PI) / 180, az = (aim.azim * Math.PI) / 180
  const d2 = dx * dx + dy * dy + h * h, d = Math.sqrt(d2)
  const cs = (dx * Math.sin(t) * Math.cos(az) + dy * Math.sin(t) * Math.sin(az) + h * Math.cos(t)) / d
  const g = (Math.acos(Math.max(-1, Math.min(1, cs))) * 180) / Math.PI
  return (Math.max(1, l.qtd || 1) * intensidadeEm(c, g) * (h / d)) / d2
}

/** Lux no centro e raios (m) onde cai pra 50% e 10% do centro. */
export function facho(l: Luz) {
  const c = curvaDe(l), e0 = lux(l, 0, c)
  const h = Math.max(0.1, l.pd - (l.plano ?? 0))
  let r50 = 0, r10 = 0
  for (let r = 0; r < h * 6; r += h / 400) { const e = lux(l, r, c); if (!r50 && e < e0 * 0.5) r50 = r; if (e < e0 * 0.1) { r10 = r; break } }
  return { e0, r50, r10: r10 || h * 6, curva: c }
}
