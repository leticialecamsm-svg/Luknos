// Cálculo luminotécnico por ambiente, no espírito do DIALux (fase 1):
//  - luz direta de cada luminária pelo IES/fluxo:  E = I(γ)·cos³γ / h²   (soma de todas);
//  - fitas e perfis como fonte linear (cad-luz-linear);
//  - luz refletida como média uniforme (esfera integradora):
//        E_ind = Φ·ρm / (At·(1−ρm));
//  - tudo vezes o fator de manutenção;
//  - métricas Em, Emin, Emax, U0, g2, W/m² e eficácia, e o diagnóstico contra a meta.
// Tudo em METROS. Não entra: sombra de móveis, luz natural, radiosidade (fase 2).

import { lux as luxPonto, luxDirigido, curvaDe, type Luz } from './cad-luz'
import { luxComParede, type LuzLinear } from './cad-luz-linear'
import { paredesDaLinha } from './cad-mira'
import { comprimentoAberto, passaPelaAbertura } from './cad-integrado'

export interface CalcAmb {
  meta: number // lux
  u0: number // uniformidade mínima (Emin/Em)
  pd: number // pé-direito, m
  plano: number // altura do plano útil, m
  fm: number // fator de manutenção
  rt: number; rp: number; rpiso: number // refletâncias teto, paredes, piso
  borda: number // faixa de borda excluída das métricas, m
}
export const CALC_PADRAO: CalcAmb = { meta: 150, u0: 0.4, pd: 2.7, plano: 0.75, fm: 0.8, rt: 0.75, rp: 0.6, rpiso: 0.3, borda: 0.5 }

/** Refletâncias de partida (a ficha da tinta/LRV do fabricante vale mais). */
export const REFLETANCIAS: [string, number][] = [
  ['Branco fosco', 0.78], ['Bege / areia claro', 0.62], ['Cinza médio', 0.37], ['Madeira clara', 0.4],
  ['Porcelanato claro', 0.5], ['Cimento queimado', 0.27], ['Madeira escura', 0.15], ['Preto fosco', 0.05],
]

/** Aponte da luminária: inclinação a partir do eixo vertical (0 = pra baixo) e direção na planta (graus, 0 = +x, 90 = +y). */
export interface Aim { incl: number; azim: number }
export interface FontePonto { x: number; y: number; luz: Luz; watts: number; /** está no ambiente vizinho (integrado): ilumina aqui, mas não conta como peça deste */ vizinho?: boolean; aim?: Aim; ref?: { tipo: 'cp'; id: number } | { tipo: 'trilho'; id: number; k: number } }
export interface FonteLinear { a: [number, number]; b: [number, number]; l: LuzLinear; watts: number; vizinho?: boolean }
/** abertas: paredes integradas com o vizinho. medir: calcula só dentro desta área (m), em vez do ambiente todo. */
export interface Extra { abertas?: number[]; medir?: number[] }
export interface Celula { x: number; y: number; e: number }
export interface Metricas { em: number; emin: number; emax: number; u0: number; g2: number; pontos: number; area: number; watts: number; wm2: number; eficacia: number; fluxo: number; pecas: number; pMin: [number, number]; pMax: [number, number] }

export function areaPoligono(p: number[]) { let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1] } return Math.abs(a) / 2 }
const perimetro = (p: number[]) => { let s = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; s += Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]) } return s }
export function dentro(p: number[], x: number, y: number) {
  let c = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c
  return c
}
function distBorda(p: number[], x: number, y: number) {
  let m = Infinity
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length, ax = p[i], ay = p[i + 1], dx = p[j] - ax, dy = p[j + 1] - ay, d2 = dx * dx + dy * dy
    const t = d2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / d2)) : 0
    m = Math.min(m, Math.hypot(ax + dx * t - x, ay + dy * t - y))
  }
  return m
}

/** Passo da grade oficial (EN 12464-1): p = 0,2·5^log10(d), d = maior dimensão. */
export const passoOficial = (d: number) => 0.2 * Math.pow(5, Math.log10(Math.max(d, 1)))

function distSegmento(x: number, y: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d2 = dx * dx + dy * dy
  const t = d2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / d2 : 0
  const tc = Math.max(0, Math.min(1, t))
  const px = a[0] + dx * tc, py = a[1] + dy * tc
  const lado = (dx * (y - py) - dy * (x - px)) >= 0 ? 1 : -1
  return { d: Math.hypot(x - px, y - py), lado, fora: t < 0 || t > 1 }
}

export interface Resultado { visual: Celula[]; passoVisual: number; m: Metricas; eInd: number }

export function calcular(poly: number[], pontos: FontePonto[], lineares: FonteLinear[], c: CalcAmb, comMapa = true, extra: Extra = {}): Resultado {
  const area = areaPoligono(poly), abertas = extra.abertas ?? []
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < poly.length; i += 2) { x0 = Math.min(x0, poly[i]); x1 = Math.max(x1, poly[i]); y0 = Math.min(y0, poly[i + 1]); y1 = Math.max(y1, poly[i + 1]) }
  const curvas = new Map<Luz, number[]>()
  const ps = pontos.map(p => ({ ...p, luz: { ...p.luz, pd: c.pd, plano: c.plano } }))
  for (const p of ps) curvas.set(p.luz, curvaDe(p.luz))
  const ls = lineares.map(f => ({ ...f, l: { ...f.l, pd: c.pd, plano: c.plano }, paredes: paredesDaLinha(poly, f.a, f.b, f.l.lado ?? 1, abertas) }))
  const meus = ps.filter(p => !p.vizinho), minhas = ls.filter(f => !f.vizinho)

  // fluxo que chega às superfícies (indiretas já contam a perda no teto/parede)
  const lm = (l: Luz) => Math.max(1, l.qtd || 1) * (l.ies ? l.ies.lm : l.fluxo || 0)
  let fluxo = meus.reduce((s, p) => s + lm(p.luz), 0)
  for (const f of minhas) if (f.l.aplic === 'teto' || f.l.aplic === 'marc-baixo') fluxo += f.l.lmm * Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1])
  const per = perimetro(poly), Aparede = per * c.pd, At = 2 * area + Aparede
  // parede aberta não devolve luz
  const rm = At > 0 ? (area * c.rt + area * c.rpiso + (per - comprimentoAberto(poly, abertas)) * c.pd * c.rp) / At : 0
  const eInd = At > 0 && rm < 1 ? (fluxo * rm) / (At * (1 - rm)) : 0

  const E = (x: number, y: number) => {
    let e = 0
    for (const p of ps) if (!p.vizinho || passaPelaAbertura(poly, abertas, p.x, p.y, x, y)) e += p.aim && p.aim.incl > 0 ? luxDirigido(p.luz, p.aim, x - p.x, y - p.y, curvas.get(p.luz)) : luxPonto(p.luz, Math.hypot(x - p.x, y - p.y), curvas.get(p.luz))
    for (const f of ls) {
      if (f.vizinho && !passaPelaAbertura(poly, abertas, (f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2, x, y)) continue
      const s = distSegmento(x, y, f.a, f.b)
      // x positivo = lado pra onde a fita ilumina
      e += luxComParede(f.l, s.d * s.lado * (f.l.lado ?? 1), f.paredes.frente, f.paredes.tras, c.rp) * (s.fora ? 0.5 : 1)
    }
    return (e + eInd) * c.fm
  }

  // grade oficial → métricas (sem a faixa de borda)
  const medir = extra.medir
  if (medir) { // só a área marcada: a grade passa a ser a dela
    x0 = y0 = Infinity; x1 = y1 = -Infinity
    for (let i = 0; i < medir.length; i += 2) { x0 = Math.min(x0, medir[i]); x1 = Math.max(x1, medir[i]); y0 = Math.min(y0, medir[i + 1]); y1 = Math.max(y1, medir[i + 1]) }
  }
  const dmax = Math.max(x1 - x0, y1 - y0), p = medir ? Math.max(0.05, Math.min(x1 - x0, y1 - y0) / 6, dmax / 40) : passoOficial(dmax)
  const vals: { x: number; y: number; e: number }[] = []
  for (let y = y0 + p / 2; y < y1; y += p) for (let x = x0 + p / 2; x < x1; x += p)
    if (medir ? dentro(medir, x, y) : dentro(poly, x, y) && distBorda(poly, x, y) >= c.borda) vals.push({ x, y, e: E(x, y) })
  if (!vals.length) { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; vals.push({ x: cx, y: cy, e: E(cx, cy) }) }
  let soma = 0, mn = vals[0], mx = vals[0]
  for (const v of vals) { soma += v.e; if (v.e < mn.e) mn = v; if (v.e > mx.e) mx = v }
  const em = soma / vals.length
  const watts = meus.reduce((s, q) => s + q.watts, 0) + minhas.reduce((s, f) => s + f.watts, 0)
  const m: Metricas = {
    em, emin: mn.e, emax: mx.e, u0: em ? mn.e / em : 0, g2: mx.e ? mn.e / mx.e : 0, pontos: vals.length, area: medir ? areaPoligono(medir) : area, watts,
    wm2: area ? watts / area : 0, eficacia: watts ? (em * area) / watts : 0, fluxo, pecas: meus.length + minhas.length, pMin: [mn.x, mn.y], pMax: [mx.x, mx.y],
  }

  // mapa visual (grade fina, inclui a borda): pesado, só quando alguém vai ver o mapa
  if (!comMapa) return { visual: [], passoVisual: 0, m, eInd: eInd * c.fm }
  let pv = 0.15
  while (((x1 - x0) / pv) * ((y1 - y0) / pv) > 22000) pv *= 1.25
  const visual: Celula[] = []
  for (let y = y0 + pv / 2; y < y1; y += pv) for (let x = x0 + pv / 2; x < x1; x += pv) if (dentro(poly, x, y)) visual.push({ x, y, e: E(x, y) })
  return { visual, passoVisual: pv, m, eInd: eInd * c.fm }
}

/** Texto de diagnóstico: o que está errado e o que fazer (como no guia). */
export function diagnostico(m: Metricas, c: CalcAmb): { nivel: 'ok' | 'aviso' | 'erro'; texto: string }[] {
  const out: { nivel: 'ok' | 'aviso' | 'erro'; texto: string }[] = []
  if (!m.pecas && !(m.em > 0.5)) return [{ nivel: 'aviso', texto: 'Nenhuma luminária com fluxo ou IES dentro deste ambiente. Preencha o facho de luz dos blocos e das fitas.' }]
  if (!m.pecas) return [{ nivel: m.em >= c.meta * 0.9 ? 'ok' : 'aviso', texto: `Luz emprestada: este ambiente não tem luminária própria. Os ${Math.round(m.em)} lx vêm do ambiente integrado (meta ${c.meta} lx).` }]
  const r = c.meta / Math.max(m.em, 1e-6)
  if (m.em < c.meta * 0.9) {
    const extra = Math.max(1, Math.ceil((r - 1) * m.pecas))
    out.push({ nivel: 'erro', texto: `Falta luz: Em ${Math.round(m.em)} lx para meta de ${Math.round(c.meta)} lx. Precisa de cerca de ${Math.round((r - 1) * 100)}% mais fluxo (~${Math.round(m.fluxo * r).toLocaleString('pt-BR')} lm no total) — equivale a mais ${extra} peça(s) iguais às atuais, ou luminárias mais fortes.` })
  } else if (m.em > c.meta * 1.3) {
    out.push({ nivel: 'aviso', texto: `Sobra luz: Em ${Math.round(m.em)} lx para meta de ${Math.round(c.meta)} lx. Dá para reduzir o fluxo em ~${Math.round((1 - 1 / (m.em / c.meta)) * 100)}% (dimerizar ou retirar peças), economizando cerca de ${(m.wm2 * (1 - c.meta / m.em)).toFixed(1).replace('.', ',')} W/m².` })
  } else out.push({ nivel: 'ok', texto: `Luz suficiente: Em ${Math.round(m.em)} lx, dentro da meta de ${Math.round(c.meta)} lx.` })
  if (m.u0 < c.u0) out.push({ nivel: 'aviso', texto: `Uniformidade baixa: U0 ${m.u0.toFixed(2).replace('.', ',')} (pede ao menos ${c.u0.toFixed(2).replace('.', ',')}). O problema é posição ou ângulo, não quantidade: veja onde está a mancha escura no mapa e redistribua as peças ou use um facho mais aberto.` })
  if (m.emax > m.em * 3) out.push({ nivel: 'aviso', texto: `Ponto estourado: máximo de ${Math.round(m.emax)} lx perto de uma peça (3× a média). Facho estreito demais ou peça perto demais do plano.` })
  return out
}

/** Cor falsa pela meta: azul abaixo de 50%, verde na faixa (50–150%), laranja/vermelho acima. */
export function corFalsa(e: number, meta: number): string {
  const r = e / Math.max(meta, 1)
  if (r < 0.5) { const t = r / 0.5; return `rgb(${Math.round(30 + 20 * t)},${Math.round(60 + 90 * t)},${Math.round(200 - 20 * t)})` }
  if (r <= 1.5) { const t = r - 0.5; return `rgb(${Math.round(70 + 40 * t)},${Math.round(190 + 20 * t)},${Math.round(100 - 40 * t)})` }
  const t = Math.min(1, (r - 1.5) / 1.5)
  return `rgb(240,${Math.round(160 - 120 * t)},30)`
}
