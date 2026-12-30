import { describe, it, expect } from 'vitest'
import { sugerirAlimentacao, percurso, pontoDoPercurso, fracaoNoPercurso } from './cad-alimentacao'

describe('retroalimentação', () => {
  it('sugere pelas regras de 12 e 24 V', () => {
    expect(sugerirAlimentacao(3, 12)).toEqual([0])
    expect(sugerirAlimentacao(4.2, 12)).toEqual([0, 1])
    expect(sugerirAlimentacao(9, 12)).toEqual([0, 0.5, 1])
    expect(sugerirAlimentacao(12, 24)).toEqual([0, 1])
    expect(sugerirAlimentacao(17, 24)).toEqual([0, 0.5, 1])
    expect(sugerirAlimentacao(30, 220)).toEqual([0])
  })
  it('percorre os trechos unidos a partir do driver', () => {
    const p = percurso([{ pts: [2, 0, 2, 2], metros: 2 }, { pts: [0, 0, 2, 0], metros: 2 }], [-1, 0])
    expect(pontoDoPercurso(p, 0)).toEqual([0, 0])
    expect(pontoDoPercurso(p, 0.5)).toEqual([2, 0])
    expect(pontoDoPercurso(p, 1)).toEqual([2, 2])
    expect(fracaoNoPercurso(p, 2.1, 1)).toBeCloseTo(0.75, 2)
  })
})
