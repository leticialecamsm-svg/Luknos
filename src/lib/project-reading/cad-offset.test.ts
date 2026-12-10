import { describe, it, expect } from 'vitest'
import { paralela, ladoDoClique } from './cad-offset'

const arred = (v: number[]) => v.map(n => Math.round(n * 1000) / 1000 + 0)

describe('offset', () => {
  it('linha reta vai pro lado clicado', () => {
    expect(ladoDoClique([0, 0, 4, 0], false, 2, 1)).toBe(1)
    expect(arred(paralela([0, 0, 4, 0], false, 0.15, 1))).toEqual([0, 0.15, 4, 0.15])
    expect(arred(paralela([0, 0, 4, 0], false, 0.15, ladoDoClique([0, 0, 4, 0], false, 2, -1)))).toEqual([0, -0.15, 4, -0.15])
  })
  it('retângulo: clicando dentro encolhe, fora cresce', () => {
    const r = [0, 0, 4, 0, 4, 3, 0, 3]
    expect(arred(paralela(r, true, 0.5, ladoDoClique(r, true, 2, 0.2)))).toEqual([0.5, 0.5, 3.5, 0.5, 3.5, 2.5, 0.5, 2.5])
    expect(arred(paralela(r, true, 0.5, ladoDoClique(r, true, 2, -1)))).toEqual([-0.5, -0.5, 4.5, -0.5, 4.5, 3.5, -0.5, 3.5])
  })
  it('canto em L fica emendado', () => expect(arred(paralela([0, 0, 4, 0, 4, 3], false, 1, 1))).toEqual([0, 1, 3, 1, 3, 3]))
})
