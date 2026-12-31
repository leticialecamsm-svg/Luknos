import { describe, expect, it } from 'vitest'
import { TIPOS_MOVEL, blocoMovel, lerMovel } from './cad-moveis'
import { alturaPadrao } from './cad-elevacao'

describe('armário baixo', () => {
  const b = blocoMovel(TIPOS_MOVEL.find(t => t.id === 'armariobaixo')!, { w: 180, d: 60, n: 3 })
  it('não tem diagonal (só traços retos)', () => {
    for (let i = 0; i < b.segs.length; i += 4) expect(b.segs[i] === b.segs[i + 2] || b.segs[i + 1] === b.segs[i + 3]).toBe(true)
  })
  it('guarda as medidas no nome', () => expect(lerMovel(b.name)?.v).toMatchObject({ w: 180, d: 60, n: 3 }))
  it('na vista é baixo', () => expect(alturaPadrao(b.name, 1.8).altura).toBe(0.9))
})
