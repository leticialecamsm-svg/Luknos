import { describe, it, expect } from 'vitest'
import { agrupar, desagrupar, comGrupo } from './cad-grupo'
import type { Edits } from './cad-state'

const e: Edits = { ov: {}, cp: [], dims: [], next: 10, shapes: [
  { id: 1, kind: 'line', pts: [], stroke: '', fill: null },
  { id: 2, kind: 'line', pts: [], stroke: '', fill: null },
  { id: 3, kind: 'area', pts: [], stroke: '', fill: '#fff', fonte: [1, 2] },
  { id: 4, kind: 'line', pts: [], stroke: '', fill: null },
] }

describe('agrupar', () => {
  const g = agrupar(e, ['s1', 's2'])!
  it('leva o preenchimento junto e um item pega todos', () => {
    expect(g.keys.sort()).toEqual(['s1', 's2', 's3'])
    expect(comGrupo(g.ed, ['s2']).sort()).toEqual(['s1', 's2', 's3'])
    expect(comGrupo(g.ed, ['s4'])).toEqual(['s4'])
  })
  it('shift + clique num item tira o grupo inteiro', () => {
    expect(comGrupo(g.ed, ['s1', 's3', 's4'], ['s1', 's2', 's3', 's4'])).toEqual(['s4'])
  })
  it('desagrupar solta', () => {
    expect(comGrupo(desagrupar(g.ed, g.keys), ['s2'])).toEqual(['s2'])
    expect(agrupar(e, ['s4'])).toBeNull()
  })
})
