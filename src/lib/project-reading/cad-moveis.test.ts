import { describe, it, expect } from 'vitest'
import { blocosMoveis, ehMovel, CATEGORIA_MOVEL, PREFIXO_MOVEL } from './cad-moveis'

describe('blocosMoveis', () => {
  const bs = blocosMoveis()
  it('todos marcados como móvel, com categoria, e as três cadeiras/poltrona continuam lá', () => {
    expect(bs.every(b => ehMovel(b.name))).toBe(true)
    expect(bs.every(b => CATEGORIA_MOVEL[b.name.replace(PREFIXO_MOVEL, '')])).toBe(true)
    const nomes = bs.map(b => b.name)
    for (const n of ['Cadeira de escritório', 'Cadeira padrão', 'Poltrona']) expect(nomes).toContain(PREFIXO_MOVEL + n)
    expect(new Set(nomes).size).toBe(nomes.length)
  })
  it('geometria válida e do tamanho certo', () => {
    for (const b of bs) {
      expect(b.segs.length % 4).toBe(0)
      expect(b.segC).toHaveLength(b.segs.length / 4)
      expect(b.segs.every(Number.isFinite)).toBe(true)
      const [x0, y0, x1, y1] = b.bbox
      expect(x1 - x0).toBeGreaterThan(0.3); expect(x1 - x0).toBeLessThan(2.3)
      expect(y1 - y0).toBeGreaterThan(0.3); expect(y1 - y0).toBeLessThan(2.1)
    }
  })
})
