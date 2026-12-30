import { describe, it, expect } from 'vitest'
import { comQuinas } from './cad-quina'
import { perfilPoly, tapeMeters, setLength } from './cad-tape'
import { imaDoPerfil } from './cad-ima'
import type { Shape } from './cad-state'

const perfil = (id: number, pts: number[]): Shape => ({ id, kind: 'perfil', pts, w: 0.04, stroke: '', fill: null })

describe('quina dos perfis', () => {
  it('duas barras em L vão até a face de fora e contam essa medida', () => {
    const [a, b] = comQuinas([perfil(1, [0, 0, 2, 0]), perfil(2, [2, 0, 2, -1])])
    expect(tapeMeters(a, 1)).toBeCloseTo(2.02)
    expect(tapeMeters(b, 1)).toBeCloseTo(1.02)
    expect(Math.max(...perfilPoly(a).filter((_, i) => !(i % 2)))).toBeCloseTo(2.02)
    expect(Math.max(...perfilPoly(b).filter((_, i) => i % 2))).toBeCloseTo(0.02)
    expect(tapeMeters(setLength(a, 3), 1)).toBeCloseTo(3)
  })
  it('L numa marcação só e retângulo contam o lado de fora', () => {
    const [l, r] = comQuinas([perfil(1, [0, 0, 2, 0, 2, -1]), perfil(2, [5, 0, 7, 0, 7, 1, 5, 1, 5, 0])])
    expect(tapeMeters(l, 1)).toBeCloseTo(3.04)
    expect(tapeMeters(r, 1)).toBeCloseTo(6.16)
  })
  it('em linha reta não cresce, e sem mudança devolve a mesma lista', () => {
    const s = comQuinas([perfil(1, [0, 0, 1, 0]), perfil(2, [1, 0, 2, 0])])
    expect(tapeMeters(s[0], 1)).toBe(1)
    expect(comQuinas(s)).toBe(s)
  })
  it('em cima da parede, o perfil vai pro lado do cursor, encostado pela lateral', () => {
    expect(imaDoPerfil(1, 0, [], [[0, 0, 4, 0]], 0.2, 0.05, [1, -0.01])).toEqual([1, expect.closeTo(-0.2)])
    expect(imaDoPerfil(1, 0.01, [], [[0, 0, 4, 0]], 0.2, 0.05)).toEqual([1, expect.closeTo(0.2)])
  })
})
