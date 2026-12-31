import { describe, expect, it } from 'vitest'
import { escalaDaAlca, escalar, noBloco, noMundo, trocarDesenho, type BBox } from './cad-redim-bloco'
import { TIPOS_MOVEL, blocoMovel, lerMovel } from './cad-moveis'
import type { M6 } from './cad-state'

const bb: BBox = [-1, -0.5, 1, 0.5]
const girado: M6 = [0, 1, -1, 0, 10, 5] // 90°

describe('puxar um bloco na planta', () => {
  it('o lado oposto fica parado, mesmo com o bloco girado', () => {
    const { fx, fy, ax, ay } = escalaDaAlca(bb, [1, 0], [3, 0.2], false)
    expect([fx, fy]).toEqual([2, 1])
    const n = escalar(girado, fx, fy, ax, ay)
    expect(noMundo(n, ax, ay)).toEqual(noMundo(girado, ax, ay))
    expect(noMundo(n, 1, 0)).toEqual(noMundo(girado, 3, 0))
  })
  it('uniforme não distorce', () => {
    const r = escalaDaAlca(bb, [1, 1], [3, 0.5], true)
    expect(r.fx).toBe(r.fy)
  })
  it('noBloco desfaz noMundo', () => expect(noBloco(girado, ...noMundo(girado, 0.3, -0.2))).toEqual([expect.closeTo(0.3), expect.closeTo(-0.2)]))
  it('trocar o desenho mantém o mesmo canto no lugar', () => {
    const n = trocarDesenho(girado, bb, [-2, -0.5, 2, 0.5], -1, -0.5)
    expect(noMundo(n, -2, -0.5)).toEqual(noMundo(girado, -1, -0.5))
  })
})

describe('mesa retangular arredondada', () => {
  const t = TIPOS_MOVEL.find(t => t.id === 'arredondada')!
  it('já vem com os cantos redondos', () => expect(lerMovel(blocoMovel(t, { w: 160, d: 90 }).name)?.v.c).toEqual([25, 25, 25, 25]))
  it('cantos zerados à mão continuam retos', () => {
    const lido = lerMovel(blocoMovel(t, { w: 160, d: 90, c: [0, 0, 0, 0] }).name)!
    expect(blocoMovel(lido.tipo, lido.v).name).not.toContain('cantos')
  })
})
