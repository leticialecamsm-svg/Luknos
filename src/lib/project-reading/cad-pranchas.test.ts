import { describe, expect, it } from 'vitest'
import { agruparVistas, caixaDe } from './cad-pranchas'

describe('abas de vistas', () => {
  it('junta os traços de uma mesma vista e separa as vistas afastadas', () => {
    const v = agruparVistas([[10, 0, 13, 2.5], [10.2, 0, 11, 1], [14, 0, 16, 2.5], [15, 1, 15.5, 2]], 0.3)
    expect(v).toEqual([[10, 0, 13, 2.5], [14, 0, 16, 2.5]])
  })
  it('um traço que liga dois grupos junta tudo', () => {
    expect(agruparVistas([[0, 0, 1, 1], [3, 0, 4, 1], [0.9, 0, 3.1, 1]], 0.1)).toEqual([[0, 0, 4, 1]])
  })
  it('caixa de círculo usa o raio', () => expect(caixaDe({ kind: 'circle', pts: [2, 3, 1] })).toEqual([1, 2, 3, 4]))
})
