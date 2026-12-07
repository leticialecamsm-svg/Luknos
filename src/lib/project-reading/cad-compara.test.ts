import { describe, it, expect } from 'vitest'
import { diferenca, tabela, type Alternativa } from './cad-compara'
import { CALC_PADRAO, type Metricas } from './cad-calculo'

const m = (em: number): Metricas => ({ em, emin: em / 2, emax: em * 2, u0: 0.5, g2: 0.25, pontos: 4, area: 4, watts: 20, wm2: 5, eficacia: (em * 4) / 20, fluxo: 1000, pecas: 2, pMin: [0, 0], pMax: [1, 1] })
const alt = (id: number, e: number): Alternativa => ({ id, rotulo: 'X' + id, roomId: 1, ambiente: 'Sala', modo: 'rápido', m: m(e), cells: [{ x: 0.1, y: 0.1, e }, { x: 0.3, y: 0.1, e: e * 2 }], passo: 0.2, poly: [], par: CALC_PADRAO, indPct: null })

describe('comparação', () => {
  it('B − A ponto a ponto', () => {
    const d = diferenca(alt(1, 100), alt(2, 150))
    expect(d.cells.map(c => c.e)).toEqual([50, 100]); expect(d.media).toBe(75); expect(d.max).toBe(100)
  })
  it('tabela com uma coluna por alternativa', () => {
    const t = tabela([alt(1, 100), alt(2, 150)])
    expect(t[0].vals).toEqual(['100', '150'])
  })
})
