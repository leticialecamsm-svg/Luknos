import { describe, it, expect } from 'vitest'
import { alvosDaLuminaria, cotasDaLuminaria, cotasNoAmbiente, temCota, type Seg4 } from './cad-cotar-luz'

// sala de 4 × 3 com a luminária em (1, 2)
const sala: Seg4[] = [[0, 0, 4, 0], [4, 0, 4, 3], [4, 3, 0, 3], [0, 3, 0, 0]]

describe('cotar luminárias', () => {
  it('acha a parede mais próxima nas duas direções', () => {
    const a = alvosDaLuminaria([1, 2], sala, 0.01)
    expect(a.x).toEqual([0, 2]) // esquerda (1 m) é mais perto que a direita (3 m)
    expect(a.y).toEqual([1, 3]) // cima (1 m) é mais perto que baixo (2 m)
  })
  it('gera uma cota por direção, do centro até a parede', () => {
    const d = cotasDaLuminaria([1, 2], sala, 0.01)
    expect(d).toHaveLength(2)
    expect(d[0]).toMatchObject({ ax: 1, ay: 2, bx: 0, by: 2 })
    expect(d[1]).toMatchObject({ ax: 1, ay: 2, bx: 1, by: 3 })
  })
  it('ignora traços colados no centro e quem não está no caminho', () => {
    const segs: Seg4[] = [[1, 0, 1, 5], ...sala, [10, 0, 10, 5]]
    expect(alvosDaLuminaria([1, 2], segs, 0.05).x).toEqual([0, 2]) // o traço vertical em x=1 passa pelo centro: distância 0, ignorado
    expect(cotasDaLuminaria([1, 2], [[8, 8, 9, 9]], 0.01)).toEqual([])
  })
  it('sabe se já tem cota', () => {
    expect(temCota([1, 2], [{ id: 1, ax: 1.01, ay: 2, bx: 0, by: 2, off: 0 }], 0.05)).toBe(true)
    expect(temCota([1, 2], [{ id: 1, ax: 3, ay: 2, bx: 0, by: 2, off: 0 }], 0.05)).toBe(false)
  })
})

describe('cotas até as paredes do ambiente', () => {
  const sala = { pts: [0, 0, 4, 0, 4, 3, 0, 3] }
  it('vai até a parede, sem parar em móvel', () => {
    expect(cotasNoAmbiente([1, 2], [sala], 0.01)).toMatchObject([{ bx: 0, by: 2 }, { bx: 1, by: 3 }])
  })
  it('lado integrado não conta como parede', () => {
    expect(cotasNoAmbiente([1, 2], [{ ...sala, abertas: [3] }], 0.01)![0]).toMatchObject({ bx: 4, by: 2 })
  })
  it('fora de ambiente devolve null', () => {
    expect(cotasNoAmbiente([9, 9], [sala], 0.01)).toBeNull()
  })
})
