import type { LibBlock } from './cad'

/** Blocos de móveis (em planta, em metros, centrados na origem). O prefixo deixa o programa tratá-los à parte das luminárias. */
import { lerEstante } from './cad-estante'

export const PREFIXO_MOVEL = 'Móvel · '
export const ehMovel = (nome: string) => nome.startsWith(PREFIXO_MOVEL)

type Pt = [number, number]
const r5 = (v: number) => Math.round(v * 1e5) / 1e5

function bloco(nome: string, desenho: (add: (a: Pt, b: Pt) => void) => void): LibBlock {
  const segs: number[] = []
  const add = (a: Pt, b: Pt) => { segs.push(r5(a[0]), r5(a[1]), r5(b[0]), r5(b[1])) }
  desenho(add)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < segs.length; i += 2) { x0 = Math.min(x0, segs[i]); x1 = Math.max(x1, segs[i]); y0 = Math.min(y0, segs[i + 1]); y1 = Math.max(y1, segs[i + 1]) }
  return { name: PREFIXO_MOVEL + nome, unitToMeters: 1, cols: ['#d1d5db'], segs, segC: new Array(segs.length / 4).fill(0), texts: [], fills: [], bbox: [x0, y0, x1, y1] }
}
const linha = (add: (a: Pt, b: Pt) => void, pts: Pt[], fechada = false) => { for (let i = 0; i + 1 < pts.length; i++) add(pts[i], pts[i + 1]); if (fechada && pts.length > 2) add(pts[pts.length - 1], pts[0]) }
const arco = (cx: number, cy: number, r: number, a0: number, a1: number, n = 14): Pt[] => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as Pt })
/** Retângulo com os cantos arredondados (raio r). */
const retArredondado = (add: (a: Pt, b: Pt) => void, x0: number, y0: number, x1: number, y1: number, r: number) => {
  linha(add, [
    ...arco(x1 - r, y1 - r, r, 0, 90, 5), ...arco(x0 + r, y1 - r, r, 90, 180, 5),
    ...arco(x0 + r, y0 + r, r, 180, 270, 5), ...arco(x1 - r, y0 + r, r, 270, 360, 5),
  ], true)
}

const ret = (add: (a: Pt, b: Pt) => void, x0: number, y0: number, x1: number, y1: number) => linha(add, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true)
const circ = (add: (a: Pt, b: Pt) => void, cx: number, cy: number, r: number) => linha(add, arco(cx, cy, r, 0, 360, 40))

/* ── Móveis de medida livre (valores em centímetros) ───────────────────────── */
export interface CampoMovel { key: 'w' | 'd' | 'n' | 'p' | 'a' | 'k'; rotulo: string; padrao: number }
export interface TipoMovel {
  id: string; rotulo: string; cat: 'Mesas' | 'Assentos' | 'Dormitório' | 'Banheiro' | 'Estar' | 'Cozinha' | 'Lavanderia' | 'Decoração' | 'Vistas'
  campos: CampoMovel[]
  /** largura (m) que as cubas ocupam no tampo, pra converter a posição em distância até a borda */
  cubas?: (w: number, n: number) => number
  /** o contorno é um retângulo que aceita canto arredondado */
  cantos?: boolean
  /** raio (cm) com que os quatro cantos já vêm */
  cantosPadrao?: number
  /** w e d em metros; n = lugares ou cubas */
  desenho: (add: (a: Pt, b: Pt) => void, w: number, d: number, n: number, p: number, c: number[]) => void
}

const medidas = (w: number, d: number): CampoMovel[] => [{ key: 'w', rotulo: 'Largura (cm)', padrao: w }, { key: 'd', rotulo: 'Profundidade (cm)', padrao: d }]
const elipse = (add: (a: Pt, b: Pt) => void, rx: number, ry: number) => linha(add, arco(0, 0, 1, 0, 360, 48).map(([x, y]) => [x * rx, y * ry] as Pt))
/** Retângulo com raio próprio em cada canto: [em cima à esquerda, em cima à direita, embaixo à direita, embaixo à esquerda]. */
const retCantos = (add: (a: Pt, b: Pt) => void, x0: number, y0: number, x1: number, y1: number, c: number[] = []) => {
  const max = Math.min(x1 - x0, y1 - y0) / 2
  const canto = (i: number, x: number, y: number, sx: number, sy: number, a0: number): Pt[] => {
    const r = Math.max(0, Math.min(max, c[i] ?? 0))
    return r > 0 ? arco(x + sx * r, y + sy * r, r, a0, a0 - 90, 6) : [[x, y]]
  }
  linha(add, [...canto(0, x0, y1, 1, -1, 180), ...canto(1, x1, y1, -1, -1, 90), ...canto(2, x1, y0, -1, 1, 0), ...canto(3, x0, y0, 1, 1, 270)], true)
}
const retangulo2 = (add: (a: Pt, b: Pt) => void, w: number, d: number, _n = 1, _p = 0, c: number[] = []) => {
  const m = Math.min(0.04, w / 8, d / 8)
  retCantos(add, -w / 2, -d / 2, w / 2, d / 2, c); retCantos(add, -w / 2 + m, -d / 2 + m, w / 2 - m, d / 2 - m, c.map(r => Math.max(0, r - m)))
}

// guardado como deslocamento a partir do centro; na janela aparece como distância até a borda direita
const cubaNaPosicao: CampoMovel = { key: 'p', rotulo: 'Da cuba até a borda direita (cm)', padrao: 0 }
const larguraDaCubaPia = (w: number, n: number) => Math.min(0.5, (w * 0.8) / n)
const ocupadoPia = (w: number, n: number) => n * larguraDaCubaPia(w, n) + (n - 1) * 0.04
const raioDaCubaBancada = (w: number, n: number) => Math.min(0.23, (w / n) * 0.36)
const ocupadoBancada = (w: number, n: number) => (w * (n - 1)) / n + 2 * raioDaCubaBancada(w, n)

/** Espaço livre (cm) entre a borda direita do tampo e a cuba, com a cuba deslocada `p` cm do centro. A conta é a mesma na volta. */
export function folgaDireita(t: TipoMovel, v: ValoresMovel, p: number): number {
  return Math.round((v.w - (t.cubas?.(v.w / 100, v.n ?? 1) ?? 0) * 100) / 2 - p)
}
/** Quanto as cubas podem andar sem sair do tampo. `ocupado` = largura do conjunto de cubas. */
const andar = (p: number, w: number, ocupado: number) => { const max = Math.max(0, (w - ocupado) / 2 - 0.03); return Math.max(-max, Math.min(max, p)) }

/** Folha saindo de (x, y): dois arcos que se encontram na ponta. */
const folha = (add: (a: Pt, b: Pt) => void, x: number, y: number, graus: number, L: number) => {
  const a = (graus * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  const lado = (k: number) => Array.from({ length: 9 }, (_, i): Pt => { const t = i / 8, u = L * t, v = k * L * 0.16 * Math.sin(Math.PI * t); return [x + c * u - s * v, y + s * u + c * v] })
  linha(add, lado(1)); linha(add, lado(-1))
}
/** Folha em formato de coração: o cabo em (x, y) e a ponta a `L` na direção `graus`. */
const coracao = (add: (a: Pt, b: Pt) => void, x: number, y: number, graus: number, L: number) => {
  const a = (graus * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  const meio: [number, number][] = [[0, 0], [-0.1, 0.22], [0.08, 0.4], [0.34, 0.45], [0.62, 0.34], [0.85, 0.16], [1, 0]]
  const volta = [...meio, ...meio.slice(1, -1).reverse().map(([u, v]): [number, number] => [u, -v])]
  linha(add, volta.map(([u, v]): Pt => [x + (c * u - s * v) * L, y + (s * u + c * v) * L]), true)
  add([x, y], [x + c * L * 0.7, y + s * L * 0.7])
}
const maca = (add: (a: Pt, b: Pt) => void, x: number, y: number, r: number) => {
  // duas metades que se encontram numa covinha em cima, com o cabinho
  linha(add, Array.from({ length: 33 }, (_, i): Pt => { const t = (i / 32) * 2 * Math.PI, k = 1 - 0.16 * Math.pow(Math.max(0, Math.cos(t)), 8); return [x + r * k * Math.sin(t), y + r * k * Math.cos(t)] }))
  add([x, y + r * 0.84], [x + r * 0.16, y + r * 1.25])
}
/** Banana: um crescente entre dois arcos, de `a0` a `a1` graus. */
const banana = (add: (a: Pt, b: Pt) => void, x: number, y: number, R: number, a0: number, a1: number) => {
  const pts = (grosso: number) => Array.from({ length: 17 }, (_, i): Pt => { const t = i / 16, a = ((a0 + (a1 - a0) * t) * Math.PI) / 180, k = R * (1 + grosso * Math.sin(Math.PI * t)); return [x + k * Math.cos(a), y + k * Math.sin(a)] })
  linha(add, [...pts(0.17), ...pts(-0.04).reverse()], true)
}
/** Campos de um bloco em vista: largura e altura. */
const alturaDe = (w: number, h: number): CampoMovel[] => [{ key: 'w', rotulo: 'Largura (cm)', padrao: w }, { key: 'd', rotulo: 'Altura (cm)', padrao: h }]

export const TIPOS_MOVEL: TipoMovel[] = [
  { id: 'jantar', rotulo: 'Mesa de jantar', cat: 'Mesas', cantos: true, campos: medidas(160, 90), desenho: retangulo2 },
  { id: 'arredondada', rotulo: 'Mesa retangular arredondada', cat: 'Mesas', cantos: true, cantosPadrao: 25, campos: medidas(160, 90), desenho: retangulo2 },
  { id: 'redonda', rotulo: 'Mesa redonda', cat: 'Mesas', campos: [{ key: 'w', rotulo: 'Diâmetro (cm)', padrao: 120 }], desenho: (add, w) => { circ(add, 0, 0, w / 2); circ(add, 0, 0, w / 2 - Math.min(0.04, w / 8)) } },
  { id: 'oval', rotulo: 'Mesa oval', cat: 'Mesas', campos: medidas(200, 110), desenho: (add, w, d) => { const m = Math.min(0.04, w / 8, d / 8); elipse(add, w / 2, d / 2); elipse(add, w / 2 - m, d / 2 - m) } },
  { id: 'escrivaninha', rotulo: 'Escrivaninha', cat: 'Mesas', cantos: true, campos: medidas(140, 70), desenho: retangulo2 },
  { id: 'centro', rotulo: 'Mesa de centro', cat: 'Mesas', campos: medidas(90, 50), desenho: (add, w, d) => retArredondado(add, -w / 2, -d / 2, w / 2, d / 2, Math.min(0.05, w / 4, d / 4)) },
  // sofá: encosto em cima, braços nas laterais, uma almofada por lugar
  { id: 'sofa', rotulo: 'Sofá', cat: 'Assentos', campos: [...medidas(220, 90), { key: 'n', rotulo: 'Lugares', padrao: 3 }], desenho: (add, w, d, n) => {
    const L = w / 2, p = d / 2, br = Math.min(0.15, w / 6), enc = Math.min(0.17, d / 3)
    retArredondado(add, -L, -p, L, p, Math.min(0.07, d / 6))
    linha(add, [[-L, p - enc], [L, p - enc]])
    linha(add, [[-L + br, -p], [-L + br, p - enc]]); linha(add, [[L - br, -p], [L - br, p - enc]])
    for (let i = 1; i < n; i++) { const x = -L + br + (2 * L - 2 * br) * i / n; linha(add, [[x, -p], [x, p - enc]]) }
  } },
  { id: 'guardaroupa', rotulo: 'Guarda-roupa', cat: 'Dormitório', campos: medidas(200, 60), desenho: (add, w, d) => {
    ret(add, -w / 2, -d / 2, w / 2, d / 2); linha(add, [[-w / 2, -d / 2 + Math.min(0.05, d / 4)], [w / 2, -d / 2 + Math.min(0.05, d / 4)]])
    const portas = Math.max(1, Math.round(w / 0.5))
    for (let i = 1; i < portas; i++) { const x = -w / 2 + (w * i) / portas; linha(add, [[x, -d / 2], [x, d / 2]]) }
  } },
  // bancada: tampo encostado na parede (em cima), cubas ovais com torneira
  // vaso: caixa encostada na parede (em cima) e a bacia com o assento na frente
  { id: 'vaso', rotulo: 'Vaso sanitário', cat: 'Banheiro', campos: medidas(38, 65), desenho: (add, w, d) => {
    const caixa = d * 0.28, topo = d / 2 - caixa, cy = (topo - d / 2) / 2, ry = (topo + d / 2) / 2
    retArredondado(add, -w / 2, topo, w / 2, d / 2, Math.min(0.03, caixa / 4))
    const oval = (kx: number, ky: number) => linha(add, arco(0, 0, 1, 0, 360, 40).map(([x, y]) => [x * (w / 2) * kx, cy + y * ry * ky] as Pt))
    oval(0.92, 1); oval(0.66, 0.74)
    circ(add, 0, d / 2 - caixa / 2, Math.min(0.02, caixa / 5))
  } },
  // chuveiro visto de cima: o crivo redondo com os furos
  { id: 'chuveiro', rotulo: 'Chuveiro', cat: 'Banheiro', campos: [{ key: 'w', rotulo: 'Diâmetro (cm)', padrao: 25 }], desenho: (add, w) => {
    const r = w / 2
    circ(add, 0, 0, r); circ(add, 0, 0, r * 0.82); circ(add, 0, 0, r * 0.07)
    for (const [k, n] of [[0.33, 6], [0.6, 12]] as const) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; circ(add, Math.cos(a) * r * k, Math.sin(a) * r * k, r * 0.045) }
  } },
  // box de frente: duas folhas de vidro que passam uma pela outra
  { id: 'boxreto', rotulo: 'Box reto', cat: 'Banheiro', campos: [{ key: 'w', rotulo: 'Largura (cm)', padrao: 120 }, { key: 'd', rotulo: 'Espessura (cm)', padrao: 4 }], desenho: (add, w, d) => {
    ret(add, -w / 2, 0, 0.04, d / 2); ret(add, -0.04, -d / 2, w / 2, 0)
  } },
  // box de canto: vidro na frente (com a porta) e numa lateral; as paredes ficam em cima e à esquerda
  { id: 'boxl', rotulo: 'Box em L', cat: 'Banheiro', campos: [{ key: 'w', rotulo: 'Largura (cm)', padrao: 100 }, { key: 'd', rotulo: 'Profundidade (cm)', padrao: 90 }], desenho: (add, w, d) => {
    const e = 0.02, x = w / 2, y = -d / 2
    ret(add, x - e * 2, y + e * 2, x, d / 2) // lateral fixa
    ret(add, -x, y + e, 0.04, y + e * 2); ret(add, -0.04, y, x, y + e) // as duas folhas da frente
  } },
  { id: 'bancada', rotulo: 'Bancada de banheiro', cat: 'Banheiro', campos: [...medidas(120, 55), { key: 'n', rotulo: 'Cubas', padrao: 1 }, cubaNaPosicao], cubas: ocupadoBancada, cantos: true, desenho: (add, w, d, n, p, c) => {
    retCantos(add, -w / 2, -d / 2, w / 2, d / 2, c)
    const rx = raioDaCubaBancada(w, n), ry = Math.min(0.17, d * 0.32)
    const dx = andar(p, w, ocupadoBancada(w, n))
    for (let i = 0; i < n; i++) {
      const x = dx - w / 2 + (w * (i + 0.5)) / n, y = -d * 0.07
      for (const k of [1, 0.82]) linha(add, arco(0, 0, 1, 0, 360, 32).map(([px, py]) => [x + px * rx * k, y + py * ry * k] as Pt))
      circ(add, x, y + ry + 0.05, 0.018); linha(add, [[x, y + ry + 0.035], [x, y + ry * 0.55]])
    }
  } },
  // pia: tampo encostado na parede (em cima), cubas retangulares com ralo e torneira
  { id: 'pia', rotulo: 'Pia de cozinha', cat: 'Cozinha', campos: [...medidas(180, 60), { key: 'n', rotulo: 'Cubas', padrao: 1 }, cubaNaPosicao], cubas: ocupadoPia, cantos: true, desenho: (add, w, d, n, p, c) => {
    retCantos(add, -w / 2, -d / 2, w / 2, d / 2, c)
    const lc = larguraDaCubaPia(w, n), pc = Math.min(0.4, d * 0.62), y = -d * 0.08, dx = andar(p, w, ocupadoPia(w, n))
    for (let i = 0; i < n; i++) {
      const x = dx + (i - (n - 1) / 2) * (lc + 0.04)
      retArredondado(add, x - lc / 2, y - pc / 2, x + lc / 2, y + pc / 2, Math.min(0.06, lc / 4, pc / 4)); circ(add, x, y, 0.025)
    }
    const yt = Math.min(d / 2 - 0.035, y + pc / 2 + 0.05) // torneira: base atrás da cuba e bica por cima dela
    circ(add, dx, yt, 0.025); ret(add, dx - 0.012, yt - 0.16, dx + 0.012, yt - 0.025)
  } },
  // geladeira vista de cima: corpo, porta na frente e o puxador
  { id: 'geladeira', rotulo: 'Geladeira', cat: 'Cozinha', campos: medidas(70, 72), desenho: (add, w, d) => {
    const porta = Math.min(0.07, d / 6)
    ret(add, -w / 2, -d / 2 + porta, w / 2, d / 2); ret(add, -w / 2, -d / 2, w / 2, -d / 2 + porta)
    ret(add, w / 2 - 0.09, -d / 2 - 0.025, w / 2 - 0.05, -d / 2)
    linha(add, [[-w / 2, -d / 2 + porta], [w / 2, d / 2]])
  } },
  // tanque: cuba com o esfregador inclinado na frente e a torneira atrás
  { id: 'tanque', rotulo: 'Tanque', cat: 'Lavanderia', campos: medidas(60, 50), desenho: (add, w, d) => {
    const x = w / 0.6, y = d / 0.5 // o desenho base é de 60 × 50
    const l = (pts: Pt[], fechada = false) => linha(add, pts.map(([a, b]) => [a * x, b * y] as Pt), fechada)
    l([[-0.3, -0.25], [0.3, -0.25], [0.3, 0.25], [-0.3, 0.25]], true)
    l([[-0.25, 0.14], [0.25, 0.14], [0.22, -0.21], [-0.22, -0.21]], true)
    l([[-0.232, -0.07], [0.232, -0.07]])
    for (const yy of [-0.105, -0.14, -0.175]) l([[-0.19, yy], [0.19, yy]])
    circ(add, 0, 0.04 * y, 0.022); circ(add, 0, 0.195 * y, 0.022); ret(add, -0.01, 0.195 * y - 0.105, 0.01, 0.195 * y - 0.02) // torneira não estica
  } },
  // fruteira de carrinho vista de cima: tampo, as alças dos lados, a gradinha da frente e os rodízios
  { id: 'fruteira', rotulo: 'Fruteira 3 andares', cat: 'Cozinha', campos: medidas(40, 20), desenho: (add, w, d) => {
    const t = Math.min(0.015, w / 20)
    retArredondado(add, -w / 2 + t, -d / 2, w / 2 - t, d / 2, 0.012)
    for (const x of [-w / 2, w / 2 - t]) retArredondado(add, x, -d / 2 + 0.01, x + t, d / 2 - 0.01, t / 2)
    linha(add, [[-w / 2 + t, -d / 2 + 0.018], [w / 2 - t, -d / 2 + 0.018]])
    for (const x of [-w / 2 + 0.035, w / 2 - 0.035]) for (const y of [-d / 2 + 0.04, d / 2 - 0.022]) circ(add, x, y, 0.012)
  } },
  { id: 'lateral', rotulo: 'Mesa lateral', cat: 'Estar', campos: [{ key: 'w', rotulo: 'Diâmetro (cm)', padrao: 45 }], desenho: (add, w) => { circ(add, 0, 0, w / 2); circ(add, 0, 0, w / 2 - 0.025) } },
  // composição de duas: a maior por cima, a menor aparece só no pedaço que sobra ao lado
  { id: 'lateraldupla', rotulo: 'Mesa lateral dupla', cat: 'Estar', campos: [{ key: 'w', rotulo: 'Diâmetro maior (cm)', padrao: 50 }, { key: 'd', rotulo: 'Diâmetro menor (cm)', padrao: 35 }], desenho: (add, w, d) => {
    const R = w / 2, r = d / 2, dist = Math.max(R, r) + Math.min(R, r) * 0.35, total = dist + R + r, a = -total / 2 + R, b = a + dist
    circ(add, a, 0, R); circ(add, a, 0, R - 0.025)
    // só o arco da menor que fica fora da maior
    for (const [raio, k] of [[r, 0], [r - 0.025, 0]] as const) {
      const cos = Math.max(-1, Math.min(1, (R * R - dist * dist - raio * raio) / (2 * dist * raio))), corte = (Math.acos(cos) * 180) / Math.PI
      linha(add, arco(b + k, 0, raio, -corte, corte, 32))
    }
  } },
  // tapete: a borda interna e as franjas nas pontas
  { id: 'estante', rotulo: 'Estante', cat: 'Estar', campos: [...medidas(180, 35), { key: 'a', rotulo: 'Altura (cm, 0 = até o teto)', padrao: 0 }, { key: 'n', rotulo: 'Prateleiras', padrao: 4 }, { key: 'k', rotulo: 'Nichos lado a lado', padrao: 3 }], desenho: (add, w, d) => {
    ret(add, -w / 2, -d / 2, w / 2, d / 2); linha(add, [[-w / 2, -d / 2], [w / 2, d / 2]])
  } },
  { id: 'tapete', rotulo: 'Tapete', cat: 'Estar', campos: medidas(200, 150), desenho: (add, w, d) => {
    const f = Math.min(0.05, w / 20), m = Math.min(0.1, Math.min(w, d) / 10)
    ret(add, -w / 2 + f, -d / 2, w / 2 - f, d / 2); ret(add, -w / 2 + f + m, -d / 2 + m, w / 2 - f - m, d / 2 - m)
    for (let y = -d / 2 + 0.02; y < d / 2; y += 0.05) { add([-w / 2, y], [-w / 2 + f, y]); add([w / 2 - f, y], [w / 2, y]) }
  } },
  // decoração e utensílios: cada um em planta (visto de cima) e em vista (de frente, com "altura" no lugar da profundidade)
  { id: 'planta', rotulo: 'Planta', cat: 'Decoração', campos: [{ key: 'w', rotulo: 'Diâmetro (cm)', padrao: 40 }], desenho: (add, w) => {
    const r = w / 2
    circ(add, 0, 0, r * 0.45)
    for (let i = 0; i < 9; i++) folha(add, 0, 0, i * 40 + (i % 2) * 8, r * (i % 2 ? 0.8 : 1))
  } },
  // jiboia de prateleira: o vaso baixo cheio de folhas de coração, com ramos caindo
  { id: 'jiboia', rotulo: 'Jiboia', cat: 'Decoração', campos: medidas(45, 30), desenho: (add, w, d) => {
    const u = Math.min(w, d) * 0.2
    circ(add, 0, 0, u * 1.1)
    for (const [x, y, ang, k] of [[-0.12, 0.14, 120, 1], [0.14, 0.16, 55, 1.05], [0, 0.22, 92, 0.85], [-0.24, -0.04, 190, 1], [0.24, -0.02, -8, 1], [-0.1, -0.18, 245, 1.1], [0.13, -0.2, 300, 1], [-0.38, -0.18, 215, 0.7], [0.37, -0.22, 325, 0.75], [0.01, -0.03, 265, 0.8]] as const)
    { coracao(add, x * w, y * d, ang, u * k); add([x * w * 0.35, y * d * 0.35], [x * w, y * d]) } // folha e cabinho
  } },
  // tigela com frutas: maçã, laranjas, cacho de uva e bananas
  { id: 'frutas', rotulo: 'Frutas', cat: 'Decoração', campos: [{ key: 'w', rotulo: 'Diâmetro (cm)', padrao: 40 }], desenho: (add, w) => {
    const R = w / 2
    circ(add, 0, 0, R); circ(add, 0, 0, R * 0.9)
    maca(add, -R * 0.36, R * 0.3, R * 0.27)
    circ(add, R * 0.3, R * 0.42, R * 0.24); circ(add, R * 0.3, R * 0.42, R * 0.03)
    circ(add, R * 0.55, -R * 0.03, R * 0.23); circ(add, R * 0.55, -R * 0.03, R * 0.03)
    for (const [x, y] of [[-0.6, -0.08], [-0.42, -0.04], [-0.52, -0.23], [-0.34, -0.2], [-0.43, -0.38]]) circ(add, x * R, y * R, R * 0.1)
    for (const k of [0, 0.16]) banana(add, R * (0.08 + k * 0.3), R * (0.24 - k), R * 0.66, 238, 314)
  } },
  { id: 'gelagua', rotulo: 'Gelágua de mesa', cat: 'Decoração', campos: medidas(30, 34), desenho: (add, w, d) => {
    retArredondado(add, -w / 2, -d / 2, w / 2, d / 2, 0.04)
    circ(add, 0, d * 0.08, Math.min(w, d) * 0.3); circ(add, 0, d * 0.08, Math.min(w, d) * 0.1)
    for (const x of [-w * 0.18, w * 0.18]) ret(add, x - 0.015, -d / 2 - 0.025, x + 0.015, -d / 2)
  } },
  { id: 'galao', rotulo: 'Galão de água', cat: 'Decoração', campos: [{ key: 'w', rotulo: 'Diâmetro (cm)', padrao: 28 }], desenho: (add, w) => { for (const k of [1, 0.82, 0.22]) circ(add, 0, 0, (w / 2) * k) } },
  { id: 'potes', rotulo: 'Potes de mantimentos', cat: 'Decoração', campos: [...medidas(60, 20), { key: 'n', rotulo: 'Potes', padrao: 3 }], desenho: (add, w, d, n) => {
    const r = Math.min(w / n - 0.015, d) / 2
    for (let i = 0; i < n; i++) { const x = -w / 2 + (w * (i + 0.5)) / n; circ(add, x, 0, r); circ(add, x, 0, r * 0.78); circ(add, x, 0, r * 0.18) }
  } },
  { id: 'bandeja', rotulo: 'Bandeja', cat: 'Decoração', campos: medidas(40, 26), desenho: (add, w, d) => {
    retArredondado(add, -w / 2, -d / 2, w / 2, d / 2, 0.04); retArredondado(add, -w / 2 + 0.02, -d / 2 + 0.02, w / 2 - 0.02, d / 2 - 0.02, 0.025)
    const a = Math.min(0.1, d * 0.4) / 2
    for (const x of [-w / 2 + 0.006, w / 2 - 0.014]) ret(add, x, -a, x + 0.008, a)
  } },
  { id: 'plantavista', rotulo: 'Planta (vista)', cat: 'Vistas', campos: alturaDe(40, 80), desenho: (add, w, h) => {
    const base = -h / 2, boca = base + h * 0.34, lv = Math.min(w * 0.3, h * 0.2)
    linha(add, [[-lv, boca], [-lv * 0.7, base], [lv * 0.7, base], [lv, boca]], true); ret(add, -lv - 0.008, boca, lv + 0.008, boca + 0.025)
    const topo = h / 2 - boca
    for (const [ang, k] of [[90, 0.95], [68, 0.85], [112, 0.82], [45, 0.62], [135, 0.66], [20, 0.45], [160, 0.48]] as const) {
      const rad = (ang * Math.PI) / 180, L = Math.min(topo * k, Math.abs(Math.cos(rad)) > 0.05 ? w / 2 / Math.abs(Math.cos(rad)) : topo)
      folha(add, 0, boca + 0.025, ang, L - 0.025)
    }
  } },
  { id: 'jiboiavista', rotulo: 'Jiboia (vista)', cat: 'Vistas', campos: alturaDe(45, 70), desenho: (add, w, h) => {
    const u = Math.min(w * 0.17, h * 0.11), boca = h / 2 - h * 0.2, base = boca - Math.min(h * 0.18, w * 0.3)
    linha(add, [[-w * 0.2, boca], [-w * 0.15, base], [w * 0.15, base], [w * 0.2, boca]], true)
    for (const [x, ang, k] of [[-0.16, 140, 1], [-0.06, 105, 1.15], [0.07, 70, 1.1], [0.17, 35, 1], [0, 88, 0.8]] as const) coracao(add, x * w, boca + u * 0.2, ang, u * k)
    // ramos pendurados: cada um desce ondulando, com folhas dos dois lados
    for (const [x0, fim, lado] of [[-0.19, -0.5, -1], [-0.07, -0.22, -1], [0.19, -0.36, 1]] as const) {
      const yFim = fim === -0.5 ? -h / 2 + u : boca + (fim * h)
      const ramo = Array.from({ length: 17 }, (_, i): Pt => { const t = i / 16; return [x0 * w + lado * w * 0.1 * Math.sin(t * Math.PI * 0.6) + w * 0.025 * Math.sin(t * 9), boca + (yFim - boca) * t] })
      linha(add, ramo)
      for (let i = 3; i < 17; i += 3) coracao(add, ramo[i][0], ramo[i][1], (i % 2 ? 215 : 325), u * (1 - i / 45))
    }
  } },
  { id: 'frutasvista', rotulo: 'Frutas (vista)', cat: 'Vistas', campos: alturaDe(40, 24), desenho: (add, w, h) => {
    const boca = -h * 0.02, r = Math.min(w * 0.13, h * 0.24)
    linha(add, [[-w / 2, boca], [-w * 0.4, -h * 0.28], [-w * 0.2, -h * 0.42], [w * 0.2, -h * 0.42], [w * 0.4, -h * 0.28], [w / 2, boca]], true)
    ret(add, -w * 0.14, -h / 2, w * 0.14, -h * 0.42)
    maca(add, -w * 0.25, boca + r, r)
    circ(add, w * 0.02, boca + r, r); circ(add, w * 0.02, boca + r, r * 0.12)
    const u = r * 0.36 // cacho de uva
    for (const [a, b] of [[-2, 0], [0, 0], [2, 0], [-1, 1.7], [1, 1.7], [0, 3.4]]) circ(add, w * 0.27 + a * u, boca + u + b * u, u)
  } },
  { id: 'gelaguavista', rotulo: 'Gelágua de mesa (vista)', cat: 'Vistas', campos: alturaDe(30, 40), desenho: (add, w, h) => {
    retArredondado(add, -w / 2, -h / 2 + 0.015, w / 2, h / 2 - 0.03, 0.03); ret(add, -w * 0.3, h / 2 - 0.03, w * 0.3, h / 2)
    for (const x of [-w / 2 + 0.03, w / 2 - 0.055]) ret(add, x, -h / 2, x + 0.025, -h / 2 + 0.015)
    ret(add, -w * 0.36, -h * 0.22, w * 0.36, h * 0.16) // nicho das torneiras, com a bandeja embaixo
    for (const x of [-w * 0.16, w * 0.16]) { ret(add, x - 0.022, h * 0.06, x + 0.022, h * 0.12); ret(add, x - 0.008, h * 0.01, x + 0.008, h * 0.06) }
    ret(add, -w * 0.3, -h * 0.22, w * 0.3, -h * 0.19)
  } },
  { id: 'galaovista', rotulo: 'Galão de água (vista)', cat: 'Vistas', campos: alturaDe(28, 48), desenho: (add, w, h) => {
    const corpo = -h / 2 + h * 0.78, gargalo = w * 0.14
    linha(add, [[-w / 2, -h / 2 + 0.02], [-w / 2 + 0.02, -h / 2], [w / 2 - 0.02, -h / 2], [w / 2, -h / 2 + 0.02], [w / 2, corpo], [gargalo, corpo + h * 0.12], [-gargalo, corpo + h * 0.12], [-w / 2, corpo]], true)
    ret(add, -gargalo * 0.8, corpo + h * 0.12, gargalo * 0.8, h / 2 - h * 0.035); ret(add, -gargalo, h / 2 - h * 0.035, gargalo, h / 2)
    for (const k of [0.18, 0.36, 0.54]) { const y = -h / 2 + h * k; linha(add, [[-w / 2, y], [w / 2, y]]) }
  } },
  { id: 'potesvista', rotulo: 'Potes (vista)', cat: 'Vistas', campos: [...alturaDe(60, 25), { key: 'n', rotulo: 'Potes', padrao: 3 }], desenho: (add, w, h, n) => {
    const l = Math.min(w / n - 0.015, 0.25)
    for (let i = 0; i < n; i++) { // do maior pro menor
      const x = -w / 2 + (w * (i + 0.5)) / n, alto = h * (1 - (0.35 * i) / Math.max(1, n - 1)), topo = -h / 2 + alto
      retArredondado(add, x - l / 2, -h / 2, x + l / 2, topo - 0.035, 0.015); ret(add, x - l / 2 - 0.004, topo - 0.035, x + l / 2 + 0.004, topo - 0.008); ret(add, x - l * 0.18, topo - 0.008, x + l * 0.18, topo)
    }
  } },
  { id: 'bandejavista', rotulo: 'Bandeja (vista)', cat: 'Vistas', campos: [{ key: 'w', rotulo: 'Largura (cm)', padrao: 40 }, { key: 'd', rotulo: 'Espessura (cm)', padrao: 6 }], desenho: (add, w, h) => {
    const base = -h / 2 + h * 0.55
    ret(add, -w / 2, -h / 2, w / 2, base)
    for (const s of [-1, 1]) linha(add, [[s * w / 2, base], [s * w / 2, h / 2], [s * (w / 2 - 0.05), h / 2], [s * (w / 2 - 0.05), base]])
  } },
  // móvel baixo de cozinha: sem a diagonal (que é de móvel alto), só a frente das portas
  { id: 'armariobaixo', rotulo: 'Armário baixo', cat: 'Cozinha', cantos: true, campos: [...medidas(180, 60), { key: 'n', rotulo: 'Portas', padrao: 3 }], desenho: (add, w, d, n, _p, c) => {
    retCantos(add, -w / 2, -d / 2, w / 2, d / 2, c)
    const frente = -d / 2 + Math.min(0.03, d / 6)
    add([-w / 2 + (c[3] ?? 0), frente], [w / 2 - (c[2] ?? 0), frente])
    for (let i = 1; i < n; i++) add([-w / 2 + (w * i) / n, -d / 2], [-w / 2 + (w * i) / n, frente])
  } },
  { id: 'rack', rotulo: 'Rack de TV', cat: 'Estar', cantos: true, campos: medidas(180, 40), desenho: (add, w, d, _n, _p, c) => { retCantos(add, -w / 2, -d / 2, w / 2, d / 2, c); for (const x of [-w / 6, w / 6]) linha(add, [[x, -d / 2], [x, d / 2]]) } },
  // TV vista de cima: tela fina e o suporte atrás
  { id: 'tv', rotulo: 'TV', cat: 'Estar', campos: [{ key: 'w', rotulo: 'Largura (cm)', padrao: 145 }, { key: 'd', rotulo: 'Espessura (cm)', padrao: 8 }], desenho: (add, w, d) => {
    ret(add, -w / 2, -d / 2, w / 2, -d / 2 + d * 0.5); ret(add, -w / 8, -d / 2 + d * 0.5, w / 8, d / 2)
  } },
]

export type ValoresMovel = { w: number; d?: number; n?: number; p?: number; a?: number; k?: number; c?: number[] /* raio de cada canto, cm */ }
const limite = (c: CampoMovel, v: number | undefined) => c.key === 'a' ? (v && v > 0 ? Math.max(40, Math.min(600, Math.round(v))) : 0) : c.key === 'k' ? Math.max(1, Math.min(10, Math.round(v || c.padrao))) : c.key === 'p' ? Math.max(-400, Math.min(400, Math.round(v || 0))) : c.key === 'n' ? Math.max(1, Math.min(8, Math.round(v || c.padrao))) : Math.max(c.rotulo.startsWith('Espessura') ? 3 : 20, Math.min(800, Math.round(v || c.padrao)))
export const valoresPadrao = (t: TipoMovel): ValoresMovel => Object.fromEntries(t.campos.map(c => [c.key, c.padrao])) as unknown as ValoresMovel

/** O nome do bloco leva as medidas: é por ele que se sabe o que mudar depois. */
function nomeMovel(t: TipoMovel, v: ValoresMovel) {
  if (t.campos.length === 1) return `${t.rotulo} Ø ${v.w}`
  if (t.id === 'estante') return `${t.rotulo} ${v.w} × ${v.d} · altura ${v.a ?? 0} · ${v.n} prat · ${v.k} nichos`
  const extra = t.id === 'sofa' ? ` · ${v.n} ${v.n === 1 ? 'lugar' : 'lugares'}` : t.id === 'bancada' || t.id === 'pia' ? ` · ${v.n} ${v.n === 1 ? 'cuba' : 'cubas'}` : t.id.startsWith('potes') ? ` · ${v.n} ${v.n === 1 ? 'pote' : 'potes'}` : t.id === 'armariobaixo' ? ` · ${v.n} ${v.n === 1 ? 'porta' : 'portas'}` : ''
  return `${t.rotulo} ${v.w} × ${v.d}${extra}${v.p ? ` · cuba ${v.p}` : ''}${v.c?.some(r => r > 0) ? ` · cantos ${v.c.join('-')}` : ''}`
}

export function blocoMovel(t: TipoMovel, valores: ValoresMovel): LibBlock {
  const v = Object.fromEntries(t.campos.map(c => [c.key, limite(c, valores[c.key])])) as unknown as ValoresMovel
  const c = t.cantos ? (valores.c ?? (t.cantosPadrao ? Array(4).fill(t.cantosPadrao) as number[] : undefined))?.map(r => Math.max(0, Math.round(r))) : undefined
  return bloco(nomeMovel(t, { ...v, c }), add => t.desenho(add, v.w / 100, (v.d ?? v.w) / 100, v.n ?? 1, (v.p ?? 0) / 100, (c ?? []).map(r => r / 100)))
}

/** De volta do nome do bloco pro tipo e medidas (null = móvel de medida fixa). */
export function lerMovel(nome: string): { tipo: TipoMovel; v: ValoresMovel } | null {
  if (!ehMovel(nome)) return null
  // tanque colocado quando a medida era fixa
  if (nome === PREFIXO_MOVEL + 'Tanque') return { tipo: TIPOS_MOVEL.find(t => t.id === 'tanque')!, v: { w: 60, d: 50 } }
  const e = lerEstante(nome)
  if (e) return { tipo: TIPOS_MOVEL.find(t => t.id === 'estante')!, v: { ...e } }
  const m = /^(.+?) (?:Ø (\d+)|(\d+) × (\d+)(?: · (\d+) \S+)?(?: · cuba (-?\d+))?(?: · cantos ([\d-]+))?)$/.exec(nome.slice(PREFIXO_MOVEL.length))
  const tipo = m && TIPOS_MOVEL.find(t => t.rotulo === m[1])
  if (!m || !tipo) return null
  return { tipo, v: m[2] ? { w: Number(m[2]) } : { w: Number(m[3]), d: Number(m[4]), ...(m[5] ? { n: Number(m[5]) } : {}), ...(tipo.campos.some(c => c.key === 'p') ? { p: Number(m[6] ?? 0) } : {}), ...(m[7] ? { c: m[7].split('-').map(Number) } : tipo.cantosPadrao ? { c: [0, 0, 0, 0] } : {}) } }
}

/* ── Móveis de medida fixa ─────────────────────────────────────────────────── */
const cama = (nome: string, larg: number, comp: number, travesseiros: number) => bloco(nome, add => {
  const L = larg / 2, C = comp / 2
  ret(add, -L, -C, L, C)
  const vao = larg / travesseiros
  for (let i = 0; i < travesseiros; i++) { const x = -L + vao * (i + 0.5), meia = Math.min(0.33, vao / 2 - 0.08); retArredondado(add, x - meia, C - 0.39, x + meia, C - 0.07, 0.05) }
  linha(add, [[-L, C - 0.74], [L, C - 0.74]])
})

/** Categoria de cada móvel fixo (pra agrupar no menu). */
export const CATEGORIA_MOVEL: Record<string, string> = {
  'Cadeira de jantar': 'Assentos', 'Cadeira de escritório': 'Assentos', 'Cadeira padrão': 'Assentos', 'Poltrona': 'Assentos',
  'Cooktop 2 bocas': 'Cozinha', 'Cooktop 4 bocas': 'Cozinha', 'Cooktop 6 bocas': 'Cozinha',
  'Máquina de lavar (abre em cima)': 'Lavanderia', 'Lava e seca (abre na frente)': 'Lavanderia',
  'Cama de solteiro 88 × 188': 'Dormitório', 'Cama de casal 138 × 188': 'Dormitório', 'Cama queen 158 × 198': 'Dormitório', 'Cama king 193 × 203': 'Dormitório',
}

/** Cooktop: vidro, queimadores (anel e miolo) e os botões na frente. */
const cooktop = (nome: string, larg: number, bocas: [number, number, number][]) => bloco(nome, add => {
  const L = larg / 2, P = 0.26
  retArredondado(add, -L, -P, L, P, 0.025)
  for (const [x, y, r] of bocas) { circ(add, x, y, r); circ(add, x, y, r * 0.45) }
  const n = bocas.length
  for (let i = 0; i < n; i++) circ(add, (i - (n - 1) / 2) * 0.05, -P + 0.035, 0.015)
})

export function blocosMoveis(): LibBlock[] {
  return [
    cooktop('Cooktop 2 bocas', 0.3, [[0, 0.13, 0.08], [0, -0.08, 0.065]]),
    cooktop('Cooktop 4 bocas', 0.59, [[-0.15, 0.12, 0.085], [0.15, 0.12, 0.07], [-0.15, -0.09, 0.07], [0.15, -0.09, 0.085]]),
    cooktop('Cooktop 6 bocas', 0.9, [[-0.3, 0.12, 0.075], [0, 0.12, 0.095], [0.3, 0.12, 0.075], [-0.3, -0.09, 0.075], [0, -0.09, 0.075], [0.3, -0.09, 0.075]]),
    // tambor pra cima: tampa redonda grande e o painel atrás
    bloco('Máquina de lavar (abre em cima)', add => {
      retArredondado(add, -0.31, -0.33, 0.31, 0.33, 0.04)
      linha(add, [[-0.31, 0.2], [0.31, 0.2]]); circ(add, 0.18, 0.265, 0.035); ret(add, -0.22, 0.24, 0.04, 0.29)
      circ(add, 0, -0.065, 0.23); circ(add, 0, -0.065, 0.17)
    }),
    // porta e botões ficam na frente: de cima só aparecem o que avança (a porta redonda e o seletor)
    bloco('Lava e seca (abre na frente)', add => {
      retArredondado(add, -0.3, -0.29, 0.3, 0.32, 0.03)
      const bojo = (rx: number, ry: number) => arco(0, 0, 1, 180, 360, 24).map(([x, y]) => [x * rx, -0.29 + y * ry] as Pt)
      linha(add, bojo(0.2, 0.07)); linha(add, bojo(0.14, 0.04))
      ret(add, -0.265, -0.315, -0.225, -0.29)
    }),
    cama('Cama de solteiro 88 × 188', 0.88, 1.88, 1),
    cama('Cama de casal 138 × 188', 1.38, 1.88, 2),
    cama('Cama queen 158 × 198', 1.58, 1.98, 2),
    cama('Cama king 193 × 203', 1.93, 2.03, 2),
    // cadeira de jantar com braços (57 × 60): assento, encosto curvo abraçando e as duas pernas/braços de madeira
    bloco('Cadeira de jantar', add => {
      retArredondado(add, -0.215, -0.27, 0.215, 0.17, 0.09)
      const curva = (rx: number, ry: number) => arco(0, 0, 1, 0, 180, 20).map(([x, y]) => [x * rx, 0.07 + y * ry] as Pt)
      const ext = curva(0.285, 0.25), int = curva(0.225, 0.18)
      linha(add, ext); linha(add, int); add(ext[0], int[0]); add(ext[ext.length - 1], int[int.length - 1])
      for (const s of [-1, 1]) linha(add, [[s * 0.285, 0.07], [s * 0.285, -0.23], [s * 0.245, -0.23], [s * 0.245, 0.07]]) // braços de madeira
    }),
    // cadeira giratória: assento, encosto curvo e braços (encosto pra cima)
    bloco('Cadeira de escritório', add => {
      retArredondado(add, -0.25, -0.27, 0.25, 0.17, 0.07)
      const ext = arco(0, -0.02, 0.31, 35, 145), int = arco(0, -0.02, 0.255, 35, 145)
      linha(add, ext); linha(add, int); add(ext[0], int[0]); add(ext[ext.length - 1], int[int.length - 1])
      for (const s of [-1, 1]) linha(add, [[s * 0.255, -0.13], [s * 0.305, -0.13], [s * 0.305, 0.1], [s * 0.255, 0.1]])
    }),
    // cadeira fixa: assento e encosto reto
    bloco('Cadeira padrão', add => {
      retArredondado(add, -0.23, -0.25, 0.23, 0.18, 0.03)
      linha(add, [[-0.23, 0.2], [0.23, 0.2], [0.23, 0.25], [-0.23, 0.25]], true)
    }),
    // poltrona: encosto e braços grossos com almofada de assento
    bloco('Poltrona', add => {
      retArredondado(add, -0.4, -0.4, 0.4, 0.4, 0.08)
      linha(add, [[-0.4, 0.22], [0.4, 0.22]])
      linha(add, [[-0.25, -0.4], [-0.25, 0.22]]); linha(add, [[0.25, -0.4], [0.25, 0.22]])
      retArredondado(add, -0.22, -0.35, 0.22, 0.18, 0.05)
    }),
  ]
}

/**
 * O que pintar quando se preenche um móvel: os contornos de fora e, na pia, na
 * bancada e no tanque, as cubas como buracos (o preenchimento fica em volta).
 * `segs` = x1,y1,x2,y2…; devolve anéis pra preencher com a regra par-ímpar.
 */
export function contornosDoBloco(nome: string, segs: ArrayLike<number>): number[][] {
  const aneis: number[][] = []
  let atual: number[] = []
  let folga = 0
  for (let i = 0; i + 3 < segs.length; i += 4) folga = Math.max(folga, Math.abs(segs[i + 2] - segs[i]), Math.abs(segs[i + 3] - segs[i + 1]))
  folga *= 1e-4
  const perto = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) <= folga && Math.abs(ay - by) <= folga
  for (let i = 0; i + 3 < segs.length; i += 4) {
    const n = atual.length
    if (!n || !perto(atual[n - 2], atual[n - 1], segs[i], segs[i + 1])) atual = [segs[i], segs[i + 1]]
    atual.push(segs[i + 2], segs[i + 3])
    if (atual.length >= 8 && perto(atual[0], atual[1], segs[i + 2], segs[i + 3])) { aneis.push(atual.slice(0, -2)); atual = [] }
  }
  const area = (r: number[]) => { let a = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; a += r[i] * r[j + 1] - r[j] * r[i + 1] } return Math.abs(a / 2) }
  const dentro = (r: number[], x: number, y: number) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c }
  const porTamanho = aneis.map(r => ({ r, a: area(r) })).sort((p, q) => q.a - p.a)
  const fora: typeof porTamanho = [], cubas: typeof porTamanho = []
  const temCuba = /(Pia de cozinha|Bancada de banheiro|Tanque)/.test(nome)
  for (const p of porTamanho) {
    const pai = fora.find(f => dentro(f.r, p.r[0], p.r[1]))
    if (!pai) { fora.push(p); continue }
    if (temCuba && p.a > pai.a * 0.03 && !cubas.some(c => dentro(c.r, p.r[0], p.r[1]))) cubas.push(p)
  }
  return [...fora, ...cubas].map(p => p.r)
}
