import { describe, it, expect } from 'vitest'
import { arredondarCanto } from './cad-fillet'
import { TIPOS_MOVEL, blocoMovel, lerMovel, valoresPadrao, contornosDoBloco } from './cad-moveis'

const q = [0, 0, 10, 0, 10, 10, 0, 10]
describe('arredondar só um canto', () => {
  it('troca o vértice por um arco tangente', () => {
    const r = arredondarCanto(q, true, 1, 2)!
    expect(r.length).toBe(q.length - 2 + 18)
    expect([r[2], r[3], r[18], r[19]].map(Math.round)).toEqual([8, 0, 10, 2])
  })
  it('recusa ponta solta e raio que não cabe', () => {
    expect(arredondarCanto(q, false, 0, 2)).toBeNull()
    expect(arredondarCanto(q, true, 1, 20)).toBeNull()
  })
  it('no móvel o canto fica no nome e o resto não muda', () => {
    for (const t of TIPOS_MOVEL.filter(t => t.cantos)) {
      const b = blocoMovel(t, { ...valoresPadrao(t), c: [0, 15, 0, 0] })
      expect(lerMovel(b.name)!.v.c).toEqual([0, 15, 0, 0])
      expect(b.bbox).toEqual(blocoMovel(t, valoresPadrao(t)).bbox)
      expect(contornosDoBloco(b.name, b.segs)[0].length).toBeGreaterThan(8)
    }
  })
})
