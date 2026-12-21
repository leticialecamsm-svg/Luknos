import { describe, it, expect } from 'vitest'
import { linhasDoTexto, caixaDoTexto } from './cad-texto'

describe('caixa de texto', () => {
  it('sem largura escolhida fica numa linha só (ou nas linhas digitadas)', () => {
    expect(linhasDoTexto('Forro de gesso rebaixado', 0.1)).toEqual(['Forro de gesso rebaixado'])
    expect(linhasDoTexto('a\nb', 0.1)).toEqual(['a', 'b'])
  })
  it('quebra por palavras na largura da caixa', () => {
    // h 0,1 → 0,055 por letra; 0,33 m cabe 6 letras
    expect(linhasDoTexto('forro de gesso', 0.1, 0.33)).toEqual(['forro', 'de', 'gesso'])
    expect(linhasDoTexto('um dois tres', 0.1, 0.55)).toEqual(['um dois', 'tres'])
  })
  it('palavra maior que a caixa é partida', () => {
    expect(linhasDoTexto('abcdefghij', 0.1, 0.22)).toEqual(['abcd', 'efgh', 'ij'])
  })
  it('tamanho da caixa acompanha linhas e largura', () => {
    const c = caixaDoTexto({ text: 'forro de gesso', h: 0.1, caixaW: 0.33 })
    expect(c.linhas).toHaveLength(3)
    expect(c.w).toBeCloseTo(0.33)
    expect(c.alto).toBeCloseTo(0.36)
    expect(caixaDoTexto({ text: 'abc', h: 0.1 }).w).toBeCloseTo(0.165)
  })
})
