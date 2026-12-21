import { describe, it, expect } from 'vitest'
import { blocosMoveis, ehMovel } from './cad-moveis'

describe('blocosMoveis', () => {
  const bs = blocosMoveis()
  it('tem as três peças, marcadas como móvel', () => {
    expect(bs.map(b => b.name)).toEqual(['Móvel · Cadeira de escritório', 'Móvel · Cadeira padrão', 'Móvel · Poltrona'])
    expect(bs.every(b => ehMovel(b.name))).toBe(true)
  })
  it('geometria válida e do tamanho certo', () => {
    for (const b of bs) {
      expect(b.segs.length % 4).toBe(0)
      expect(b.segC).toHaveLength(b.segs.length / 4)
      expect(b.segs.every(Number.isFinite)).toBe(true)
      const [x0, y0, x1, y1] = b.bbox
      expect(x1 - x0).toBeGreaterThan(0.4); expect(x1 - x0).toBeLessThan(0.9)
      expect(y1 - y0).toBeGreaterThan(0.4); expect(y1 - y0).toBeLessThan(0.9)
    }
  })
})
