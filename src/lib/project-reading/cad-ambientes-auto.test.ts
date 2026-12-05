import { describe, it, expect } from 'vitest'
import { comodoEm, pareceNomeDeAmbiente } from './cad-ambientes-auto'

const caixa = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0]
const area = (p: number[]) => { let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1] } return Math.abs(a / 2) }

describe('comodoEm', () => {
  it('acha o retângulo de 4x3 m', () => {
    const p = comodoEm(caixa(0, 0, 4, 3), 2, 1.5, { cel: 0.05, raio: 10 })!
    expect(p).not.toBeNull()
    expect(area(p)).toBeGreaterThan(11); expect(area(p)).toBeLessThan(12.5)
    expect(p.length / 2).toBeLessThan(10)
  })
  it('cômodo em L com divisória', () => {
    const segs = [...caixa(0, 0, 6, 4), 3, 0, 3, 4] // dois cômodos 3x4
    const p = comodoEm(segs, 1, 1, { cel: 0.05, raio: 10 })!
    expect(area(p)).toBeGreaterThan(11); expect(area(p)).toBeLessThan(12.5)
  })
  it('vaza se aberto', () => {
    expect(comodoEm([0, 0, 4, 0, 4, 0, 4, 3], 2, 1, { cel: 0.05, raio: 10 })).toBeNull()
  })
  it('nomes', () => {
    expect(pareceNomeDeAmbiente('SALA DE ESTAR')).toBe(true)
    expect(pareceNomeDeAmbiente('A=12,5m²')).toBe(false)
    expect(pareceNomeDeAmbiente('1,20')).toBe(false)
  })
})
