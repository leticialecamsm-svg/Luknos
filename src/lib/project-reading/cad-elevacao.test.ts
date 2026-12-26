import { describe, it, expect } from 'vitest'
import { montarVista, alturaPadrao, type ItemPlanta } from './cad-elevacao'

const pia: ItemPlanta = { nome: 'Pia de cozinha 200 × 60', tipo: 'movel', caixa: [0, 2, 2, 2.6], frente: [0, -1] }
const gel: ItemPlanta = { nome: 'Geladeira 70 × 72', tipo: 'movel', caixa: [2.1, 1.9, 2.8, 2.6], frente: [0, -1] }
const med = [pia, gel].map(i => alturaPadrao(i.nome, i.caixa[2] - i.caixa[0]))
const xs = (p: number[]) => p.filter((_, i) => i % 2 === 0), ys = (p: number[]) => p.filter((_, i) => i % 2 === 1)

describe('vista a partir da planta', () => {
  it('parede com a largura do trecho e o pé-direito', () => {
    const [parede] = montarVista([pia, gel], med, 'cima', 2.6, '#000')
    expect(Math.max(...xs(parede.pts))).toBeCloseTo(2.8); expect(Math.max(...ys(parede.pts))).toBe(2.6)
  })
  it('alturas padrão', () => expect(med.map(m => m.altura)).toEqual([0.9, 1.8]))
  it('posição e altura de cada um; olhando pro outro lado inverte a ordem', () => {
    const corpo = (o: 'cima' | 'baixo') => montarVista([pia, gel], med, o, 2.6, '#000').find(t => t.item === 1 && t.kind === 'rect')!.pts
    expect(Math.min(...xs(corpo('cima')))).toBeCloseTo(2.1); expect(Math.min(...xs(corpo('baixo')))).toBeCloseTo(0)
    expect(Math.max(...ys(corpo('cima')))).toBeCloseTo(1.8)
  })
  it('altura zero não entra; luminária vai no teto', () => {
    const lum: ItemPlanta = { nome: 'Spot', tipo: 'luminaria', caixa: [1, 1, 1.1, 1.1] }
    const r = montarVista([pia, lum], [{ altura: 0, piso: 0 }, { altura: 0, piso: 0 }], 'cima', 3, '#000')
    expect(r.some(t => t.item === 0)).toBe(false)
    expect(Math.max(...ys(r.find(t => t.item === 1)!.pts))).toBe(3)
  })
})

describe('largura pela parede escolhida', () => {
  const linha = (x0: number, x1: number, y: number): ItemPlanta => ({ nome: '', tipo: 'parede', caixa: [x0, y, x1, y] })
  it('usa a face de dentro, mesmo com os móveis só num canto', () => {
    const [parede] = montarVista([gel, linha(-0.2, 5.2, 2.8), linha(0, 5, 2.6)], [med[1], med[1], med[1]], 'cima', 2.6, '#000')
    expect(Math.max(...xs(parede.pts))).toBeCloseTo(5)
  })
})
