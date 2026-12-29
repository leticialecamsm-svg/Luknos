import { describe, it, expect } from 'vitest'
import { blocosVigo, emEscalaReal, xfNaPlanta } from './cad-vigo'

describe('linha Vigo', () => {
  it('embutir e sobrepor, seis tamanhos cada, um foco aceso por módulo', () => {
    const b = blocosVigo()
    expect(b).toHaveLength(12)
    expect(b.filter(x => x.family === 'Vigo Sobrepor').map(x => x.data.fills.filter(f => f.a === 1).length)).toEqual([1, 2, 3, 5, 10, 15])
    for (const { data } of b) expect(data.segC).toHaveLength(data.segs.length / 4)
  })
  it('em escala real o Vigo volta a 4,5 cm, no mesmo lugar', () => {
    expect(emEscalaReal('Vigo Sobrepor 6W', [1, 0, 0, 1, 3, 4])).toEqual([0.5, 0, 0, 0.5, 3, 4])
    expect(emEscalaReal('Painel Embutido 18W', [1, 0, 0, 1, 3, 4])).toEqual([1, 0, 0, 1, 3, 4])
  })
  it('na folha inteira cresce até dar pra ver, sem passar de 3x', () => {
    const xf: [number, number, number, number, number, number] = [1, 0, 0, 1, 5, 5]
    expect(xfNaPlanta('Vigo Embutir 2W', xf, 100, 18, false)[0]).toBeCloseTo(2) // 9 px -> 18 px
    expect(xfNaPlanta('Vigo Embutir 2W', xf, 10, 18, false)[0]).toBe(3)
    expect(xfNaPlanta('Vigo Embutir 2W', xf, 1000, 18, false)).toEqual(xf)
    expect(xfNaPlanta('Vigo Embutir 2W', xf, 100, 18, true)[0]).toBe(0.5)
  })
})
