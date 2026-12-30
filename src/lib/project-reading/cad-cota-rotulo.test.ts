import { describe, it, expect } from 'vitest'
import { posNaCurva, trechoDaCurva } from './cad-seguir'
import { trechoInteiro } from './cad-cotar'
import { cotasRepetidas, posicionarRotulos, type Caixa } from './cad-cota-rotulo'

const cruza = (a: Caixa, b: Caixa) => Math.min(a[2], b[2]) > Math.max(a[0], b[0]) && Math.min(a[3], b[3]) > Math.max(a[1], b[1])

describe('leitura das cotas', () => {
  it('peças alinhadas mostram a medida uma vez só', () => {
    const c = (id: number, x: number, ate = 0.3, grupo = 'a') => ({ id, a: [x, ate] as [number, number], b: [x, 0] as [number, number], grupo })
    expect(Array.from(cotasRepetidas([c(1, 0), c(2, 1), c(3, 2), c(4, 3, 0.5), c(5, 4, 0.3, 'b')], 0.02, 4))).toEqual([2, 3])
  })
  it('números próximos não ficam um em cima do outro', () => {
    const linhas = [0, 1, 2].map(i => ({ id: i, p1: [i * 6, 0] as [number, number], p2: [i * 6 + 20, 0] as [number, number], texto: '0,35' }))
    const r = Array.from(posicionarRotulos(linhas, 10, [], () => false).values()).map(x => x.caixa)
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) expect(cruza(r[i], r[j])).toBe(false)
  })
})

describe('cotar a linha inteira', () => {
  it('junta os pedaços da mesma parede e para no vão da porta', () => {
    const r = trechoInteiro([1, 0, 2, 0], [[0, 0, 1, 0], [2, 0, 3.5, 0], [4.4, 0, 6, 0], [2, 0, 2, 3]], 0.01)
    expect(r.map(v => Math.round(v * 100) / 100)).toEqual([0, 0, 3.5, 0])
  })
})

describe('cotar um pedaço da curva', () => {
  it('corta entre os dois pontos, em qualquer ordem', () => {
    const c = [0, 0, 2, 0, 2, 2]
    expect(trechoDaCurva(c, posNaCurva(c, 2.1, 1).s, posNaCurva(c, 0.5, -0.1).s)).toEqual([0.5, 0, 2, 0, 2, 1])
  })
  it('no contorno fechado vai pelo lado mais curto', () => {
    const q = [0, 0, 4, 0, 4, 4, 0, 4, 0, 0]
    expect(trechoDaCurva(q, 1, 15)).toEqual([0, 1, 0, 0, 1, 0])
  })
})
