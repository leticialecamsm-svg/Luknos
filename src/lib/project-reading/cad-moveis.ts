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

export function blocosMoveis(): LibBlock[] {
  return [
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
