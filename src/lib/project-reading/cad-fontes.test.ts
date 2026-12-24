import { describe, it, expect } from 'vitest'
import { coresDasFontes, padronizarFontes, seguirLuminarias } from './cad-fontes'
import { EMPTY_EDITS, type Shape } from './cad-state'

const fonte = (id: number, watts: number, volt = 12): Shape => ({ id, kind: 'fonte', pts: [0, 0], w: 0.9, watts, volt, stroke: '#22d3ee', fill: null })

describe('drivers', () => {
  it('modelo igual repete a cor, modelo diferente muda', () => {
    const c = coresDasFontes([fonte(1, 100), fonte(2, 60), fonte(3, 100), fonte(4, 100, 24)])
    expect(c.get(3)).toBe(c.get(1))
    expect(new Set([c.get(1), c.get(2), c.get(4)]).size).toBe(3)
  })
  it('encolhe as fontes antigas', () => {
    expect(padronizarFontes({ ...EMPTY_EDITS, shapes: [fonte(1, 100)] }, 1).shapes[0].w).toBe(0.26)
  })
})

describe('driver dentro da luminária', () => {
  const base = { ...EMPTY_EDITS, cp: [{ id: 9, src: 0, xf: [1, 0, 0, 1, 0, 0] }] as any, shapes: [{ ...fonte(1, 100), dentro: 9 }] }
  it('acompanha a luminária', () => {
    const r = seguirLuminarias(base, () => [1, 1, 2, 2], 1)
    expect(r.shapes[0].pts[0]).toBeCloseTo(2.32)
    expect(seguirLuminarias(r, () => [1, 1, 2, 2], 1)).toBe(r)
  })
  it('volta a ser bloco se a luminária for apagada', () => {
    const r = seguirLuminarias({ ...base, cp: [] }, () => null, 1)
    expect(r.shapes[0].dentro).toBeUndefined()
    expect(r.shapes[0].w).toBe(0.26)
  })
})
