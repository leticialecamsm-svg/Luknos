import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { somarItens, juntarApresentacoes } from './cad-projeto'
import type { Item } from './cad-legend'

const item = (qty: number, amb: string) => ({ key: 'a', kind: 'bloco', name: 'Spot', mounting: '', power: '7W', light: '', color: '', qty, meters: 0, keys: [], rooms: '', porAmbiente: { [amb]: { qty, meters: 0 } } }) as Item

describe('projeto com vários desenhos', () => {
  it('soma itens iguais e usa o nome do desenho quando não há ambiente', () => {
    const [r, ...resto] = somarItens([{ nome: 'Planta', itens: [item(2, 'Sala')] }, { nome: 'Vista B', itens: [item(3, '')] }])
    expect(resto).toHaveLength(0)
    expect(r.qty).toBe(5)
    expect(r.porAmbiente['Vista B'].qty).toBe(3)
  })
  it('fica com uma capa e uma página final só', async () => {
    const tres = async () => { const d = await PDFDocument.create(); for (let i = 0; i < 3; i++) d.addPage(); return d.save() }
    const inicios: number[] = []
    const out = await PDFDocument.load(await juntarApresentacoes(3, (i, p) => { inicios.push(p); return tres() }))
    expect(out.getPageCount()).toBe(5)
    expect(inicios).toEqual([1, 2, 3])
  })
})
