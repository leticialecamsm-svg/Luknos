import { describe, it, expect } from 'vitest'
import { cruzamento, trechoAparar, cortarPolilinha } from './cad-trim'

describe('aparar', () => {
  it('acha cruzamento e o trecho entre os vizinhos do clique', () => {
    expect(cruzamento([0, 0, 10, 0], [5, -1, 5, 1])).toBeCloseTo(0.5)
    expect(cruzamento([0, 0, 10, 0], [0, 1, 10, 1])).toBeNull()
    expect(trechoAparar([0.2, 0.5, 0.8], 0.6)).toEqual([0.5, 0.8])
    expect(trechoAparar([], 0.3)).toEqual([0, 1])
  })
  it('corta a polilinha (U) tirando só a perna esquerda inteira', () => {
    const U = [0, 10, 0, 0, 10, 0, 10, 10]
    expect(cortarPolilinha(U, 0, 0, 1)).toEqual([[0, 0, 10, 0, 10, 10]])
    expect(cortarPolilinha(U, 1, 0.4, 0.6)).toEqual([[0, 10, 0, 0, 4, 0], [6, 0, 10, 0, 10, 10]])
  })
})
