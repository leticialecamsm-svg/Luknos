import { describe, it, expect } from 'vitest'
import { recortarEdits } from './cad-folhas'
import { folhasDe, infoDaFolha, plotPadrao } from './cad-plot'
import { EMPTY_EDITS, type Shape } from './cad-state'

const sh = (id: number, kind: Shape['kind'], pts: number[], extra: Partial<Shape> = {}): Shape => ({ id, kind, pts, stroke: '#000', fill: null, w: 0.03, ...extra })

describe('recorte da legenda', () => {
  const model: any = { objs: [{ bbox: [0, 0, 2, 2] }] }
  const ed = {
    ...EMPTY_EDITS,
    cp: [{ id: 1, src: 0, xf: [1, 0, 0, 1, 0, 0] }, { id: 2, src: 0, xf: [1, 0, 0, 1, 50, 0] }] as any,
    shapes: [sh(1, 'perfil', [0, 0, 4, 0]), sh(2, 'perfil', [40, 0, 44, 0]), sh(3, 'fonte', [90, 90], { link: 1 }), sh(4, 'fonte', [90, 91], { link: 2 }), sh(5, 'ambiente', [0, 0, 100, 0, 100, 100, 0, 100])],
  }
  it('mantém só o que está dentro da área', () => {
    const r = recortarEdits(ed as any, model, [-1, -1, 10, 10])
    expect(r.cp.map(c => c.id)).toEqual([1])
    expect(r.shapes.map(s => s.id)).toEqual([1, 3, 5]) // a fonte 3 vem junto da fita 1
  })
})

describe('folhas do PDF', () => {
  it('a primeira folha usa os campos de sempre e as outras vêm de extras', () => {
    const info = { ...plotPadrao(), area: [0, 0, 1, 1] as [number, number, number, number], semFontes: true, extras: [{ area: [2, 2, 3, 3] as [number, number, number, number], semCotas: true }] }
    const fs = folhasDe(info)
    expect(fs).toHaveLength(2)
    expect(fs[0].semFontes).toBe(true)
    expect(infoDaFolha(info, fs[1]).area).toEqual([2, 2, 3, 3])
    expect(folhasDe(plotPadrao())).toEqual([])
  })
})

describe('PDF com várias páginas', () => {
  it('uma página por folha e cada uma recebe o seu recorte e as suas opções', async () => {
    const { buildPlotPdf } = await import('./cad-plot')
    const { PDFDocument } = await import('pdf-lib')
    const vistas: { semFontes?: boolean; semCotas?: boolean; area: number[] }[] = []
    const item = (kind: any, name: string) => ({ key: name, kind, name, mounting: '', power: '', light: '', color: '', qty: 1, meters: 0, keys: [], rooms: '', porAmbiente: {} })
    const todos = [item('bloco', 'Vigo'), item('fonte', 'Fonte 100W')]
    const bytes = await buildPlotPdf({
      info: { ...plotPadrao(), area: [0, 0, 10, 8], extras: [{ area: [0, 0, 10, 8], semFontes: true, semCotas: true }, { area: [20, 0, 30, 8], legendaCorte: true }], resumo: false },
      area: [0, 0, 10, 8], unitToMeters: 1, logo: null, items: todos,
      itensDaFolha: f => (f.legendaCorte ? [todos[0]] : f.semFontes ? [todos[0]] : todos),
      drawPlan: (_c, _v, _w, _h, _g, f) => { vistas.push({ semFontes: f.semFontes, semCotas: f.semCotas, area: f.area }) },
      drawSymbol: () => {},
    })
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(3)
    expect(vistas.map(v => [!!v.semFontes, !!v.semCotas])).toEqual([[false, false], [true, true], [false, false]])
    expect(vistas[2].area).toEqual([20, 0, 30, 8])
  })
})

describe('opções por página', () => {
  it('cada página tem a sua legenda, facho e cores; o que não definir vem da primeira', () => {
    const area = [0, 0, 1, 1] as [number, number, number, number]
    const info = { ...plotPadrao(), area, legenda: true, semFontes: true, cores: 'pb' as const, extras: [{ area, legenda: false }, { area }] }
    const [a, b, c] = folhasDe(info)
    expect([a.legenda, b.legenda, c.legenda]).toEqual([true, false, true])
    expect(infoDaFolha(info, b)).toMatchObject({ legenda: false, cores: 'pb' })
    expect([b.semFontes, c.semFontes]).toEqual([false, false])
  })
})
