import { describe, it, expect } from 'vitest'
import { paraRedimensionar, caixaDe, alcasDe, arrastarAlca, comTamanho } from './cad-redim'
import type { Shape } from './cad-state'

const s = (id: number, kind: Shape['kind'], pts: number[], extra: Partial<Shape> = {}) => ({ id, kind, pts, stroke: '#fff', fill: null, ...extra }) as Shape
const ret = s(1, 'rect', [0, 0, 4, 0, 4, 2, 0, 2])

describe('redimensionar formas', () => {
  it('medidas digitadas prendem o canto de cima à esquerda', () => {
    expect(caixaDe(comTamanho([ret], 6, 1))).toEqual([0, 1, 6, 2])
  })
  it('alça de lado estica só numa direção', () => {
    const i = alcasDe([ret]).findIndex(a => a.lados![0] === 1 && a.lados![1] === 0)
    expect(caixaDe(arrastarAlca([ret], i, 10, 99, 0.1))).toEqual([0, 0, 10, 2])
  })
  it('círculo muda o raio; linha sozinha mexe o vértice', () => {
    expect(arrastarAlca([s(2, 'circle', [0, 0, 1])], 0, 3, 0, 0.1)[0].pts).toEqual([0, 0, 3])
    expect(arrastarAlca([s(3, 'line', [0, 0, 1, 1])], 1, 5, 2, 0.1)[0].pts).toEqual([0, 0, 5, 2])
  })
  it('o preenchimento vai junto com as linhas que o fecharam', () => {
    const l = s(4, 'line', [0, 0, 1, 0]), m = s(5, 'line', [1, 0, 1, 1]), a = s(6, 'area', [0, 0, 1, 0, 1, 1], { fonte: [4, 5] })
    expect(paraRedimensionar([l, m, a], [4, 5])!.map(x => x.id)).toEqual([4, 5, 6])
    expect(paraRedimensionar([l, m, a], [4])!.map(x => x.id)).toEqual([4])
    expect(paraRedimensionar([s(7, 'text', [0, 0])], [7])).toBeNull()
  })
})
