import { describe, it, expect } from 'vitest'
import { tapeMeters, perfilPoly, gripsOf, setLength, metrosDoGrupo } from './cad-tape'
import type { Shape } from './cad-state'

const descida: Shape = { id: 1, kind: 'perfil', pts: [2, 3, 2, 3], vertical: true, metros: 2.6, w: 0.16, stroke: '#000', fill: null }

describe('perfil/fita na vertical', () => {
  it('a metragem é a altura digitada', () => {
    expect(tapeMeters(descida, 1)).toBe(2.6)
    expect(metrosDoGrupo([descida], descida, 1)).toBe(2.6)
    expect(tapeMeters(setLength(descida, 3), 1)).toBe(3)
  })
  it('na planta é um quadradinho em volta do ponto, sem alças de esticar', () => {
    const p = perfilPoly(descida)
    expect(Math.min(...p.filter((_, i) => i % 2 === 0))).toBeCloseTo(1.92)
    expect(Math.max(...p.filter((_, i) => i % 2 === 1))).toBeCloseTo(3.08)
    expect(gripsOf(descida)).toEqual([])
  })
})
