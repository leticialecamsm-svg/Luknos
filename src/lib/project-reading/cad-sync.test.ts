import { describe, it, expect } from 'vitest'
import { diferenca, aplicar } from './cad-sync'
import type { Edits } from './cad-state'

const model = { objs: [{ kind: 'LINE', h: 'A1' }, { kind: 'LINE', h: 'B2' }, { kind: 'LIB', name: 'Spot', h: '' }] } as never
describe('sync', () => {
  it('manda só o que mudou e reaplica do outro lado', () => {
    const a: Edits = { ov: {}, cp: [], shapes: [{ id: 1, kind: 'line', pts: [0, 0, 1, 1], stroke: '#fff', fill: null }], dims: [], next: 2 }
    const b: Edits = { ...a, ov: { 1: null }, cp: [{ id: 2, src: 2, xf: [1, 0, 0, 1, 5, 5] }], shapes: [], next: 3 }
    const p = diferenca(model, a, b, 'x', new Map())!
    expect(p.shapes?.del).toEqual([1])
    expect(p.cp?.up[0].ref).toEqual({ lib: 'Spot' })
    const outro = aplicar(a, p, new Map([['A1', 0], ['B2', 1]]), () => 7)
    expect(outro.ov).toEqual({ 1: null })
    expect(outro.cp[0].src).toBe(7)
    expect(outro.shapes).toEqual([])
    expect(outro.next).toBe(3)
    expect(diferenca(model, b, b, 'x', new Map())).toBeNull()
  })
})

describe('driver dentro de luminária no ao vivo', () => {
  const driver = { id: 1, kind: 'fonte', pts: [1, 1], w: 0.1, dentro: 9, stroke: '#000', fill: null } as any
  const de = (shape: any) => ({ shapes: [shape], cp: [], dims: [], ov: {}, next: 2 }) as any
  it('não envia quando só a posição calculada mudou', () => {
    expect(diferenca({ objs: [] } as any, de(driver), de({ ...driver, pts: [2, 2], w: 0.24 }), 'a', new Map())).toBeNull()
  })
  it('envia quando muda de luminária', () => {
    expect(diferenca({ objs: [] } as any, de(driver), de({ ...driver, dentro: 10 }), 'a', new Map())?.shapes?.up).toHaveLength(1)
  })
})
