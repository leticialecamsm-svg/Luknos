import { describe, it, expect } from 'vitest'
import { blocosVigo } from './cad-vigo'

describe('linha Vigo', () => {
  it('embutir e sobrepor, seis tamanhos cada, um foco aceso por módulo', () => {
    const b = blocosVigo()
    expect(b).toHaveLength(12)
    expect(b.filter(x => x.family === 'Vigo Sobrepor').map(x => x.data.fills.filter(f => f.a === 1).length)).toEqual([1, 2, 3, 5, 10, 15])
    for (const { data } of b) expect(data.segC).toHaveLength(data.segs.length / 4)
  })
})
