import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { buildApresentacao } from './cad-apresentacao'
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
})
