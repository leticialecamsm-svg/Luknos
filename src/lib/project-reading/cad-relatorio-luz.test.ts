import { describe, it, expect } from 'vitest'
import { relatorioLuzPdf } from './cad-relatorio-luz'
import { CALC_PADRAO, type Metricas } from './cad-calculo'
import type { Alternativa } from './cad-compara'

const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))
const m: Metricas = { em: 120, emin: 60, emax: 300, u0: 0.5, g2: 0.2, pontos: 9, area: 12, watts: 40, wm2: 3.3, eficacia: 36, fluxo: 3000, pecas: 4, pMin: [0, 0], pMax: [1, 1] }
const alt = (id: number): Alternativa => ({ id, rotulo: 'Alt ' + id, roomId: 1, ambiente: 'Sala', modo: 'radiosidade', m, cells: [], passo: 0.2, poly: [], par: CALC_PADRAO, indPct: 30 })

describe('relatório PDF', () => {
  it('gera o PDF com 1 e com 2 alternativas', async () => {
    const um = await relatorioLuzPdf({ titulo: 'Relatório', subtitulo: 'x.dwg', data: '06/12/2026' }, [alt(1)], { mapas: [PNG] })
    const dois = await relatorioLuzPdf({ titulo: 'Relatório', subtitulo: 'x.dwg', data: '06/12/2026' }, [alt(1), alt(2)], { mapas: [PNG, PNG], diferenca: PNG })
    expect(Buffer.from(um.slice(0, 5)).toString()).toBe('%PDF-'); expect(dois.length).toBeGreaterThan(um.length)
  })
})
