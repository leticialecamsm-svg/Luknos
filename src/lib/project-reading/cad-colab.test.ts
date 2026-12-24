import { describe, it, expect } from 'vitest'
import { mesclar, pacoteEntre, resumoMudancas, igual } from './cad-colab'
import type { SavedState } from './cad-state'

const forma = (id: number, x = 0) => ({ id, kind: 'line', pts: [x, 0, 1, 1], stroke: '#000', fill: null }) as any
const st = (shapes: any[], extra: Partial<SavedState> = {}): SavedState => ({ v: 1, ov: [], cp: [], shapes, dims: [], next: 10, libs: [], hidden: [], ...extra })

describe('duas pessoas no mesmo desenho', () => {
  it('ficam as mudanças das duas', () => {
    const base = st([forma(1), forma(2)])
    const r = mesclar(base, st([forma(1, 5), forma(2), forma(3)]), st([forma(1), forma(4)]))
    expect(r.shapes.map(s => s.id).sort()).toEqual([1, 3, 4])
    expect(r.shapes.find(s => s.id === 1)!.pts[0]).toBe(5)
  })
  it('ordem das chaves não conta como mudança', () => {
    expect(igual({ a: 1, b: 2 }, { b: 2, a: 1, c: undefined })).toBe(true)
    expect(pacoteEntre(st([forma(1)]), st([forma(1)]))).toBeNull()
  })
  it('objeto do arquivo que voltou ao lugar', () => {
    expect(pacoteEntre(st([], { ovg: [[[1, 0, 0, 1, 2, 2], ['A']]] }), st([]))?.ov).toEqual([['A', 0]])
  })
  it('resume o que mudou', () => {
    expect(resumoMudancas(st([forma(1), forma(2)]), st([forma(1, 3), forma(3)]))).toBe('✎ 1 traço · +1 traço · −1 traço')
  })
})
