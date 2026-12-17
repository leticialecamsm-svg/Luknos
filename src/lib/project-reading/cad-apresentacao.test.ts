import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { buildApresentacao, mapaPaginas } from './cad-apresentacao'
import { plotPadrao } from './cad-plot'
import type { Item } from './cad-legend'

const item = (n: number): Item => ({ key: 'k' + n, kind: 'bloco', name: `Luminária ${n}`, mounting: 'Embutir', power: '12W', light: '3000K', color: '', qty: 2, meters: 0, keys: [], rooms: '', porAmbiente: {} })

describe('apresentação', () => {
  it('capa + páginas por ambiente (continua quando passa de 5 produtos)', async () => {
    const bytes = await buildApresentacao({
      info: plotPadrao(), titulo: 'Casa Teste', logoAzul: null, logoBranca: null, foto: async () => null,
      drawPlan: () => {},
      ambientes: [
        { nome: 'Sala de Estar', areaM2: 20, caixa: [0, 0, 5, 4], produtos: Array.from({ length: 7 }, (_, i) => ({ item: item(i), qtd: 2, metros: 0 })), marcas: [{ n: 1, x: 1, y: 1 }, { n: 2, x: 3, y: 2 }] },
        { nome: 'Cozinha', areaM2: 8, caixa: [5, 0, 8, 3], produtos: [{ item: item(9), qtd: 1, metros: 0 }], marcas: [{ n: 1, x: 6, y: 1 }] },
      ],
    })
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(1 + 2 + 1 + 1)
  })

  it('iluminação em página própria e páginas livres, na mesma ordem do mapa', async () => {
    const ambientes = [
      { nome: 'Sala', areaM2: 20, caixa: [0, 0, 5, 4] as [number, number, number, number], produtos: [{ item: item(1), qtd: 1, metros: 0 }], marcas: [], luz: false, luzSeparada: true },
      { nome: 'Cozinha', areaM2: 8, caixa: [5, 0, 8, 3] as [number, number, number, number], produtos: [{ item: item(2), qtd: 1, metros: 0 }], marcas: [] },
    ]
    const extras = [
      { id: 'g', amb: null, selo: 'Projeto', titulo: 'Observações', blocos: [{ id: 't', tipo: 'texto' as const, x: 36, y: 120, w: 300, texto: 'Primeira linha\n\nOutra linha com um texto bem comprido que precisa quebrar em várias.', tam: 14, negrito: false }] },
      { id: 's', amb: 'Sala', selo: 'Ambiente', titulo: 'Sala', blocos: [] },
    ]
    expect(mapaPaginas(ambientes, extras).map(p => p.id ?? p.tipo)).toEqual(['capa', 'amb', 'amb', 's', 'amb', 'g', 'fim'])
    const bytes = await buildApresentacao({ info: plotPadrao(), titulo: 'X', logoAzul: null, logoBranca: null, foto: async () => null, drawPlan: () => {}, ambientes, extras })
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(7)
  })

  it('cada página do ambiente tem a sua combinação', async () => {
    const vistas = [{ planta: true, produtos: false, luz: false }, { planta: false, produtos: false, luz: true }, { planta: false, produtos: true, luz: false }, { planta: true, produtos: false, luz: true }]
    const ambientes = [{ nome: 'Sala', areaM2: 20, caixa: [0, 0, 5, 4] as [number, number, number, number], produtos: Array.from({ length: 7 }, (_, i) => ({ item: item(i), qtd: 1, metros: 0 })), marcas: [], vistas }]
    expect(mapaPaginas(ambientes).map(p => p.v ?? p.tipo)).toEqual(['capa', 0, 1, 2, 2, 3, 'fim'])
    const bytes = await buildApresentacao({ info: plotPadrao(), titulo: 'X', logoAzul: null, logoBranca: null, foto: async () => null, drawPlan: () => {}, ambientes })
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(7)
  })
})
