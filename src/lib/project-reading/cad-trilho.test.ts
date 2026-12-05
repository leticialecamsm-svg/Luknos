import { describe, it, expect } from 'vitest'
import { comprimento, pontoEm, projetar, barras, juntarLinhas, distribuirIgual } from './cad-trilho'

const L = [0, 0, 2, 0, 2, 1] // L: 2 m + 1 m
describe('trilho', () => {
  it('comprimento e ponto no L', () => {
    expect(comprimento(L)).toBeCloseTo(3)
    const p = pontoEm(L, 2.5 / 3)
    expect(p.x).toBeCloseTo(2); expect(p.y).toBeCloseTo(0.5); expect(p.uy).toBeCloseTo(1)
  })
  it('projeta o mouse no trecho mais perto, virando a esquina', () => {
    expect(projetar(L, 2.3, 0.6) * 3).toBeCloseTo(2.6)
    expect(projetar(L, 1, -0.2) * 3).toBeCloseTo(1)
  })
  it('barras', () => {
    expect(barras(7.4)).toEqual({ barras: [3, 3, 1], corte: 0.4 })
    expect(barras(3)).toEqual({ barras: [3], corte: null })
  })
  it('junta linhas soltas em L, mesmo invertidas', () => {
    expect(juntarLinhas([[2, 1, 2, 0], [0, 0, 2, 0]], 0.01)).toEqual([2, 1, 2, 0, 0, 0])
  })
  it('distribui igual', () => {
    expect(distribuirIgual([{ t: 'spot', f: 0 }, { t: 'spot', f: 0 }]).map(i => i.f)).toEqual([0.25, 0.75])
  })
})
import { mudarTrecho } from './cad-trilho'
describe('mudarTrecho', () => {
  it('estica o 1º lado do L e o 2º anda junto', () => {
    expect(mudarTrecho([0, 0, 2, 0, 2, 1], 0, 3)).toEqual([0, 0, 3, 0, 3, 1])
  })
})
