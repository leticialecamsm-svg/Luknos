import { describe, it, expect } from 'vitest'
import { distribuirNoGrupo, moverSpot, spotsDoGrupo } from './cad-perfil-spot'
import type { Shape } from './cad-state'

const perfil = (id: number, pts: number[], extra: Partial<Shape> = {}): Shape => ({ id, kind: 'perfil', pts, stroke: '#000', fill: null, w: 0.03, ...extra })

describe('spot no perfil', () => {
  const unidos = [perfil(1, [0, 0, 2, 0], { uniao: 1 }), perfil(2, [2, 0, 2, 2], { uniao: 1 })]
  it('reparte por igual pelo conjunto unido', () => {
    const r = distribuirNoGrupo(unidos, unidos[0], Array.from({ length: 4 }, () => ({ t: 'spot' as const, f: 0 })))
    expect(r[0].itens!.map(i => i.f)).toEqual([0.25, 0.75])
    expect(r[1].itens!.map(i => i.f)).toEqual([0.25, 0.75])
  })
  it('arrastar passa o spot pro outro perfil do conjunto, levando a especificação', () => {
    const spec = { name: 'Spot X', mounting: '', power: '', light: '', color: '' }
    const base = [{ ...unidos[0], itens: [{ t: 'spot' as const, f: 0.5 }], specs: { spot: spec } }, unidos[1]]
    const r = moverSpot(base, 1, 0, 2.05, 1.5)
    expect(r[0].itens).toHaveLength(0)
    expect(r[1].itens![0].f).toBeCloseTo(0.75)
    expect(r[1].specs?.spot?.name).toBe('Spot X')
    expect(spotsDoGrupo(r, r[0])).toHaveLength(1)
  })
  it('sem união, fica no próprio perfil', () => {
    const s = [perfil(1, [0, 0, 2, 0], { itens: [{ t: 'spot', f: 0.5 }] }), perfil(2, [0, 1, 2, 1])]
    const r = moverSpot(s, 1, 0, 1.5, 1)
    expect(r[0].itens![0].f).toBeCloseTo(0.75)
    expect(r[1].itens).toBeUndefined()
  })
})
