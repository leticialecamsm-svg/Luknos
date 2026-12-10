import { describe, it, expect } from 'vitest'
import { cotarPerfis, tirarCotasDosPerfis, todosCotados } from './cad-cotar'
import { EMPTY_EDITS, type Shape } from './cad-state'

const perfil = (id: number, pts: number[]): Shape => ({ id, kind: 'perfil', pts, stroke: '#000', fill: null, w: 0.03 })

describe('cotar perfis', () => {
  const base = {
    ...EMPTY_EDITS, next: 10, shapes: [perfil(1, [0, 0, 2, 0]), perfil(2, [0, 0, 0, 3])],
    dims: [{ id: 3, ax: 2, ay: 0, bx: 0, by: 0, off: 0.4 }, { id: 4, ax: 5, ay: 5, bx: 8, by: 5, off: 0.4 }],
  }
  it('cota só quem não tem', () => {
    expect(todosCotados(base, 1)).toBe(false)
    const r = cotarPerfis(base, 1)
    expect(r.novas).toBe(1)
    expect(r.ed.dims).toHaveLength(3)
    expect(todosCotados(r.ed, 1)).toBe(true)
    expect(cotarPerfis(r.ed, 1).novas).toBe(0)
  })
  it('tira só as cotas de perfil', () => {
    expect(tirarCotasDosPerfis(cotarPerfis(base, 1).ed, 1).dims.map(d => d.id)).toEqual([4])
  })
})
