import { describe, it, expect } from 'vitest'
import { fillet, ajustarPolilinha } from './cad-fillet'

describe('fillet', () => {
  it('estende as duas até o canto', () => {
    const f = fillet([0, 0, 4, 0], [1, 0], [5, 1, 5, 6], [5, 3])!
    expect(f.a.seg).toEqual([0, 0, 5, 0])
    expect(f.b.seg).toEqual([5, 0, 5, 6])
  })
  it('apara o que passa, ficando o lado clicado', () => {
    const f = fillet([0, 0, 10, 0], [2, 0], [5, -3, 5, 8], [5, 4])!
    expect(f.a.seg).toEqual([0, 0, 5, 0])
    expect(f.b.seg).toEqual([5, 0, 5, 8])
  })
  it('paralelas não se encontram', () => {
    expect(fillet([0, 0, 4, 0], [1, 0], [0, 1, 4, 1], [1, 1])).toBeNull()
  })
  it('com raio, o arco é tangente às duas', () => {
    const f = fillet([0, 0, 4, 0], [1, 0], [5, 1, 5, 6], [5, 3], 1)!
    expect(f.a.seg[2]).toBeCloseTo(4); expect(f.b.seg[1]).toBeCloseTo(1)
    expect(f.arco!.slice(0, 2).map(v => +v.toFixed(6))).toEqual([4, 0])
    expect(f.arco!.slice(-2).map(v => +v.toFixed(6))).toEqual([5, 1])
  })
  it('no meio de uma polilinha, o restante continua', () => {
    expect(ajustarPolilinha([0, 0, 4, 0, 4, 4], 0, { seg: [0, 0, 3, 0], ponta: 1 })).toEqual([[0, 0, 3, 0], [4, 0, 4, 4]])
  })
})
