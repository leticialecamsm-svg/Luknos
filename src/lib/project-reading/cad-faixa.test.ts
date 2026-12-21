import { describe, it, expect } from 'vitest'
import { faixaDeLinhas } from './cad-faixa'

describe('faixaDeLinhas', () => {
  it('contorno fechado de segmentos soltos vira um polígono', () => {
    const f = faixaDeLinhas([[0, 0, 4, 0], [4, 0, 4, 1], [4, 1, 0, 1], [0, 1, 0, 0]], 0.01)
    expect(f).toHaveLength(8)
  })
  it('duas linhas abertas (parede sem as pontas) viram a faixa entre elas', () => {
    const f = faixaDeLinhas([[0, 0, 4, 0, 4, 3], [0, 0.2, 3.8, 0.2, 3.8, 3]], 0.01)!
    expect(f).toHaveLength(12)
    expect(f.slice(6, 8)).toEqual([3.8, 3]) // a segunda entra pelo lado mais próximo
  })
  it('linhas que não se tocam não formam nada', () => {
    expect(faixaDeLinhas([[0, 0, 1, 0], [5, 5, 6, 5], [9, 9, 9, 10]], 0.01)).toBeNull()
  })
})
