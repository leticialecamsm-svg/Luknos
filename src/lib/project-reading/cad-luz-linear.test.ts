import { describe, it, expect } from 'vitest'
import { luxLinear, efeitoLinear } from './cad-luz-linear'

describe('luz linear', () => {
  it('teto: 1000 lm/m a 2,5 m dá 200 lx embaixo', () => {
    expect(luxLinear({ aplic: 'teto', lmm: 1000, pd: 2.5 }, 0)).toBeCloseTo(200)
  })
  it('sanca: pico dentro do ambiente, mais suave que direta', () => {
    const l = { aplic: 'sanca' as const, lmm: 1000, pd: 2.7 }
    const e = efeitoLinear(l)
    expect(e.xPico).toBeGreaterThan(0)
    expect(e.pico).toBeLessThan(luxLinear({ aplic: 'teto', lmm: 1000, pd: 2.7 }, 0))
    expect(luxLinear(l, -1)).toBeLessThan(luxLinear(l, 1))
  })
  it('marcenaria pra cima espalha dos dois lados', () => {
    const l = { aplic: 'marc-cima' as const, lmm: 800, pd: 2.7, alt: 2.2 }
    expect(luxLinear(l, -0.3)).toBeCloseTo(luxLinear(l, 0.3), 5)
  })
})

describe('encostada na parede', () => {
  it('não passa luz pro outro lado', () => {
    const l = { aplic: 'marc-baixo' as const, lmm: 800, pd: 2.7, alt: 1.5, umLado: true }
    expect(luxLinear(l, -0.5)).toBe(0)
    expect(luxLinear(l, 0.5)).toBeGreaterThan(luxLinear({ ...l, umLado: false }, 0.5))
  })
})
