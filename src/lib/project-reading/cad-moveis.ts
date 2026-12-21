import type { LibBlock } from './cad'

/** Blocos de móveis (em planta, em metros, centrados na origem). O prefixo deixa o programa tratá-los à parte das luminárias. */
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

/** Categoria de cada móvel (pra agrupar no menu). */
export const CATEGORIA_MOVEL: Record<string, string> = {
  'Cadeira de escritório': 'Assentos', 'Cadeira padrão': 'Assentos', 'Poltrona': 'Assentos', 'Sofá 2 lugares': 'Assentos', 'Sofá 3 lugares': 'Assentos',
  'Mesa de jantar 160 × 90': 'Mesas', 'Mesa redonda Ø 120': 'Mesas', 'Mesa de escritório 140 × 70': 'Mesas', 'Mesa de centro 90 × 50': 'Mesas',
  'Cama de casal': 'Dormitório', 'Cama de solteiro': 'Dormitório', 'Guarda-roupa 200 × 60': 'Dormitório',
  'Rack de TV 180 × 40': 'Estar',
}

export function blocosMoveis(): LibBlock[] {
  return [
    bloco('Mesa de jantar 160 × 90', add => { ret(add, -0.8, -0.45, 0.8, 0.45); ret(add, -0.76, -0.41, 0.76, 0.41) }),
    bloco('Mesa redonda Ø 120', add => { circ(add, 0, 0, 0.6); circ(add, 0, 0, 0.56) }),
    bloco('Mesa de escritório 140 × 70', add => { ret(add, -0.7, -0.35, 0.7, 0.35); ret(add, -0.66, -0.31, 0.66, 0.31) }),
    bloco('Mesa de centro 90 × 50', add => retArredondado(add, -0.45, -0.25, 0.45, 0.25, 0.05)),
    // sofás: encosto em cima, braços nas laterais, uma almofada por lugar
    ...[['Sofá 2 lugares', 1.6, 2], ['Sofá 3 lugares', 2.2, 3]].map(([nome, larg, n]) => bloco(nome as string, add => {
      const L = (larg as number) / 2, N = n as number, br = 0.15, p = 0.45
      retArredondado(add, -L, -p, L, p, 0.07)
      linha(add, [[-L, p - 0.17], [L, p - 0.17]])
      linha(add, [[-L + br, -p], [-L + br, p - 0.17]]); linha(add, [[L - br, -p], [L - br, p - 0.17]])
      for (let i = 1; i < N; i++) { const x = -L + br + (2 * L - 2 * br) * i / N; linha(add, [[x, -p], [x, p - 0.17]]) }
    })),
    bloco('Cama de casal', add => {
      ret(add, -0.79, -0.99, 0.79, 0.99)
      for (const x of [-0.4, 0.4]) retArredondado(add, x - 0.3, 0.6, x + 0.3, 0.92, 0.05)
      linha(add, [[-0.79, 0.25], [0.79, 0.25]])
    }),
    bloco('Cama de solteiro', add => {
      ret(add, -0.44, -0.94, 0.44, 0.94)
      retArredondado(add, -0.3, 0.55, 0.3, 0.87, 0.05)
      linha(add, [[-0.44, 0.2], [0.44, 0.2]])
    }),
    bloco('Guarda-roupa 200 × 60', add => {
      ret(add, -1, -0.3, 1, 0.3); linha(add, [[-1, -0.25], [1, -0.25]])
      for (let i = 1; i < 4; i++) linha(add, [[-1 + i * 0.5, -0.3], [-1 + i * 0.5, 0.3]])
    }),
    bloco('Rack de TV 180 × 40', add => { ret(add, -0.9, -0.2, 0.9, 0.2); for (const x of [-0.3, 0.3]) linha(add, [[x, -0.2], [x, 0.2]]) }),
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
