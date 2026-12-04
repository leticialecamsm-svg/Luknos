// Acha na planta todos os símbolos iguais a um exemplo (ex.: o símbolo da
// legenda). Serve sobretudo pro PDF convertido, onde as luminárias viraram
// linhas soltas: compara a geometria — mesma cor/camada, mesmo desenho,
// em qualquer giro — e devolve a posição de cada ocorrência.

import type { CadModel } from './cad'

export type Xf = [number, number, number, number, number, number]
export interface Modelo { segs: number[]; layers: number[]; cx: number; cy: number; size: number; idx: number[] }
export interface Achado { xf: Xf; cx: number; cy: number; segs: number[] }

/** Os traços inteiramente dentro da caixa viram o modelo (coordenadas relativas ao centro). */
export function modeloDaCaixa(m: CadModel, box: [number, number, number, number], pular?: (i: number) => boolean): Modelo | null {
  const [x0, y0, x1, y1] = box
  const idx: number[] = []
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity
  for (let i = 0; i < m.segLayer.length; i++) {
    if (pular?.(i)) continue
    const p = m.segs.subarray(i * 4, i * 4 + 4)
    if (p[0] < x0 || p[0] > x1 || p[2] < x0 || p[2] > x1 || p[1] < y0 || p[1] > y1 || p[3] < y0 || p[3] > y1) continue
    if (Math.hypot(p[2] - p[0], p[3] - p[1]) < 1e-9) continue
    idx.push(i)
    a = Math.min(a, p[0], p[2]); c = Math.max(c, p[0], p[2]); b = Math.min(b, p[1], p[3]); d = Math.max(d, p[1], p[3])
  }
  if (!idx.length || idx.length > 400) return null
  const cx = (a + c) / 2, cy = (b + d) / 2
  const segs: number[] = [], layers: number[] = []
  for (const i of idx) { segs.push(m.segs[i * 4] - cx, m.segs[i * 4 + 1] - cy, m.segs[i * 4 + 2] - cx, m.segs[i * 4 + 3] - cy); layers.push(m.segLayer[i]) }
  return { segs, layers, cx, cy, size: Math.max(c - a, d - b, 1e-9), idx }
}

interface Comp { x0: number; y0: number; x1: number; y1: number; n: number }
/** Agrupa traços que se encostam (peças) e devolve a caixa de cada peça. */
function pecas(get: (k: number) => [number, number, number, number], n: number, eps: number): Comp[] {
  const pai = new Int32Array(n).map((_, i) => i)
  const raiz = (i: number): number => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i] } return i }
  const dono = new Map<string, number>()
  const q = (v: number) => Math.round(v / eps)
  for (let k = 0; k < n; k++) {
    const p = get(k)
    for (const [x, y] of [[p[0], p[1]], [p[2], p[3]]]) {
      const key = q(x) + ',' + q(y), o = dono.get(key)
      if (o === undefined) dono.set(key, k); else { const a = raiz(o), b = raiz(k); if (a !== b) pai[a] = b }
    }
  }
  const caixas = new Map<number, Comp>()
  for (let k = 0; k < n; k++) {
    const p = get(k), r = raiz(k)
    let c = caixas.get(r); if (!c) caixas.set(r, (c = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, n: 0 }))
    c.x0 = Math.min(c.x0, p[0], p[2]); c.x1 = Math.max(c.x1, p[0], p[2]); c.y0 = Math.min(c.y0, p[1], p[3]); c.y1 = Math.max(c.y1, p[1], p[3]); c.n++
  }
  return Array.from(caixas.values())
}

/**
 * Procura o modelo no desenho, em qualquer tamanho dentro de `escala`
 * ([mín, máx] em relação ao modelo) e girado de 90 em 90°. Fica só com o
 * tamanho mais comum entre os achados (a legenda costuma estar ampliada,
 * mas na planta todos têm o mesmo tamanho). Ignora o que está em `ignorar`.
 */
export function acharIguais(m: CadModel, mod0: Modelo, opts: { escala?: [number, number]; ignorar?: [number, number, number, number]; tol?: number; pular?: (i: number) => boolean } = {}): Achado[] {
  const [smin, smax] = opts.escala ?? [0.05, 3]
  const tolRel = opts.tol ?? 0.06
  // só a cor principal do símbolo (a caixa da legenda pode pegar pedaço da linha vizinha)
  const conta = new Map<number, number>(); for (const l of mod0.layers) conta.set(l, (conta.get(l) ?? 0) + 1)
  const layerA = Array.from(conta.entries()).sort((a, b) => b[1] - a[1])[0][0]
  const ks = mod0.layers.map((l, k) => (l === layerA ? k : -1)).filter(k => k >= 0)
  const segs = ks.flatMap(k => mod0.segs.slice(k * 4, k * 4 + 4))
  const n = ks.length
  const tg = (k: number) => segs.slice(k * 4, k * 4 + 4) as [number, number, number, number]
  const tc = pecas(tg, n, mod0.size * 0.004)
  const ancora = tc.sort((a, b) => Math.max(b.x1 - b.x0, b.y1 - b.y0) - Math.max(a.x1 - a.x0, a.y1 - a.y0))[0]
  const aw = ancora.x1 - ancora.x0, ah = ancora.y1 - ancora.y0, acx = (ancora.x0 + ancora.x1) / 2, acy = (ancora.y0 + ancora.y1) / 2
  const asz = Math.max(aw, ah)

  // grade dos traços da cor do símbolo (cada traço em todas as células que cruza)
  const cell = mod0.size * 0.3
  const grid = new Map<string, number[]>()
  const da: number[] = []
  for (let i = 0; i < m.segLayer.length; i++) if (m.segLayer[i] === layerA && !opts.pular?.(i)) da.push(i)
  for (const i of da) {
    const p0 = m.segs[i * 4], p1 = m.segs[i * 4 + 1], p2 = m.segs[i * 4 + 2], p3 = m.segs[i * 4 + 3]
    const gx0 = Math.floor(Math.min(p0, p2) / cell), gx1 = Math.floor(Math.max(p0, p2) / cell)
    const gy0 = Math.floor(Math.min(p1, p3) / cell), gy1 = Math.floor(Math.max(p1, p3) / cell)
    if ((gx1 - gx0 + 1) * (gy1 - gy0 + 1) > 400) continue
    for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) { const k = gx + ',' + gy; let g = grid.get(k); if (!g) grid.set(k, (g = [])); g.push(i) }
  }
  const pertoDe = (x: number, y: number, tol: number): number => {
    const g = grid.get(Math.floor(x / cell) + ',' + Math.floor(y / cell)); if (!g) return -1
    for (const i of g) {
      const p0 = m.segs[i * 4], p1 = m.segs[i * 4 + 1], dx = m.segs[i * 4 + 2] - p0, dy = m.segs[i * 4 + 3] - p1
      const L2 = dx * dx + dy * dy
      const t = L2 ? Math.max(0, Math.min(1, ((x - p0) * dx + (y - p1) * dy) / L2)) : 0
      if (Math.hypot(p0 + t * dx - x, p1 + t * dy - y) < tol) return i
    }
    return -1
  }

  // candidatos: peças do desenho com o formato da peça-âncora
  const dc = pecas(k => [m.segs[da[k] * 4], m.segs[da[k] * 4 + 1], m.segs[da[k] * 4 + 2], m.segs[da[k] * 4 + 3]], da.length, mod0.size * smin * 0.004)
  const ig = opts.ignorar
  const falhasMax = Math.floor(n * 0.12)
  const achados: (Achado & { s: number })[] = []
  for (const c of dc) {
    const cw = c.x1 - c.x0, ch = c.y1 - c.y0, ccx = (c.x0 + c.x1) / 2, ccy = (c.y0 + c.y1) / 2
    for (const giro of [0, 1, 2, 3]) {
      const [rw, rh] = giro % 2 ? [ah, aw] : [aw, ah]
      const s = Math.max(cw, ch) / asz
      if (!(s >= smin && s <= smax)) break
      if (Math.abs(cw - rw * s) > asz * s * 0.08 || Math.abs(ch - rh * s) > asz * s * 0.08) continue
      const th = (giro * Math.PI) / 2, co = Math.round(Math.cos(th)) * s, si = Math.round(Math.sin(th)) * s
      const tx = ccx - (co * acx - si * acy), ty = ccy - (si * acx + co * acy)
      if (ig && tx >= ig[0] && tx <= ig[2] && ty >= ig[1] && ty <= ig[3]) break
      if (achados.some(o => Math.hypot(o.cx - tx, o.cy - ty) < mod0.size * s * 0.4)) break
      const tol = mod0.size * s * tolRel
      let falhas = 0; const usados: number[] = []
      for (let k = 0; k < n && falhas <= falhasMax; k++) {
        const [u0, u1, u2, u3] = tg(k)
        const x1 = co * u0 - si * u1 + tx, y1 = si * u0 + co * u1 + ty, x2 = co * u2 - si * u3 + tx, y2 = si * u2 + co * u3 + ty
        let j = -1
        for (const t of [0.15, 0.5, 0.85]) { j = pertoDe(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, tol); if (j < 0) break }
        if (j < 0) falhas++; else usados.push(j)
      }
      if (falhas > falhasMax) continue
      achados.push({ xf: [co, si, -si, co, tx, ty], cx: tx, cy: ty, segs: usados, s })
      break
    }
  }
  if (!achados.length) return []
  // tamanho mais comum (faixas de 10%)
  const faixa = (s: number) => Math.round(Math.log(s) / Math.log(1.1))
  const votos = new Map<number, number>(); for (const a of achados) { const f = faixa(a.s); for (const d of [-1, 0, 1]) votos.set(f + d, (votos.get(f + d) ?? 0) + 1) }
  const melhor = Array.from(votos.entries()).sort((a, b) => b[1] - a[1])[0][0]
  return achados.filter(a => Math.abs(faixa(a.s) - melhor) <= 1).map(({ s: _s, ...a }) => a)
}

/** Texto da legenda na mesma linha, à direita do símbolo: descrição e quantidade ("13 UND."). */
export function descricaoAoLado(m: CadModel, box: [number, number, number, number]): { nome: string; qtd: number | null } {
  const [x0, y0, x1, y1] = box
  const hy = (y1 - y0) * 0.6
  const linha = m.texts.filter(t => t.x > x1 - (x1 - x0) * 0.2 && t.y > y0 - hy && t.y < y1 + hy)
  if (!linha.length) return { nome: '', qtd: null }
  let qtd: number | null = null
  for (const t of linha) { const r = /^(\d+)\s*UN/i.exec(t.text.trim()); if (r) qtd = Number(r[1]) }
  const desc = linha.filter(t => !/^(\d+)\s*UN/i.test(t.text.trim()))
  if (!desc.length) return { nome: '', qtd }
  const xmin = Math.min(...desc.map(t => t.x))
  const h = Math.max(...desc.map(t => t.h))
  const col = desc.filter(t => t.x - xmin < h * 3).sort((a, b) => b.y - a.y || a.x - b.x)
  return { nome: col.map(t => t.text.trim()).join(' ').replace(/\s+/g, ' '), qtd }
}
