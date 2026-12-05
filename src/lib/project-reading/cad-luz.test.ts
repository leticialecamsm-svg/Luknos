import { describe, it, expect } from 'vitest'
import { facho, lerIes, lux } from './cad-luz'

describe('facho de luz', () => {
  it('fluxo + abertura: raio cresce com o pé-direito e o lux cai com o quadrado', () => {
    const a = facho({ qtd: 1, fluxo: 1000, angulo: 24, pd: 3 }), b = facho({ qtd: 1, fluxo: 1000, angulo: 24, pd: 6 })
    expect(b.r50 / a.r50).toBeCloseTo(2, 0)
    expect(a.e0 / b.e0).toBeCloseTo(4, 0)
    expect(a.r50).toBeGreaterThan(3 * Math.tan((12 * Math.PI) / 180) * 0.7)
    expect(a.r50).toBeLessThan(3 * Math.tan((12 * Math.PI) / 180) * 1.3)
    expect(facho({ qtd: 4, fluxo: 1000, angulo: 24, pd: 3 }).e0).toBeCloseTo(a.e0 * 4, 3)
  })
  it('lê IES simples', () => {
    const ies = `IESNA:LM-63-2002\n[TEST] x\nTILT=NONE\n1 1000 1 4 1 1 2 0 0 0\n1 1 10\n0 30 60 90\n0\n1000 800 100 0\n`
    const r = lerIes(ies, 'x.ies')
    expect(r.lm).toBe(1000)
    expect(r.curva[0]).toBe(1000)
    expect(lux({ qtd: 1, pd: 2, ies: r }, 0)).toBeCloseTo(250)
  })
})
