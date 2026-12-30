import { describe, it, expect } from 'vitest'
import { imaDoPerfil, esticarPonta } from './cad-ima'
import { nomeDaFita, nomeDoPerfil, corLivre } from './cad-perfil-nome'
import { paralelaPoly } from './cad-seguir'
import { gripsOf, dragGrip } from './cad-tape'
import type { Shape } from './cad-state'

describe('perfil: ímã, nome e cantos', () => {
  it('ponta com ponta, lateral na parede e canto', () => {
    expect(imaDoPerfil(2.02, 0.01, [[0, 0, 2, 0]], [], 0.0125, 0.1)).toEqual([2, 0])
    expect(imaDoPerfil(1, 0.05, [], [[0, 0, 4, 0]], 0.0125, 0.1)).toEqual([1, expect.closeTo(0.0125)])
    const c = imaDoPerfil(0.05, 0.04, [], [[0, 0, 4, 0], [0, 0, 0, 4]], 0.0125, 0.1)!
    expect(c[0]).toBeCloseTo(0.0125); expect(c[1]).toBeCloseTo(0.0125)
    expect(imaDoPerfil(1, 1, [], [[0, 0, 4, 0]], 0.0125, 0.1)).toBeNull()
  })
  it('monta os nomes', () => {
    const s = { name: '', mounting: 'Embutir', power: '', light: '3000K', color: '', acabamento: 'Preto' as const, perfilModelo: '25x14', fitaTipo: '120 leds/m', ip: 'IP20' }
    expect(nomeDoPerfil(s)).toBe('Perfil 25x14 Embutir PT')
    expect(nomeDaFita(s, '10', 12)).toBe('Fita 120 leds/m 10W 12V 3.000K IP20')
    expect(corLivre(['#38BDF8'])).toBe('#a3e635')
  })
  it('retângulo fechado fecha em esquadria e tem alça em cada canto', () => {
    const q = [0, 0, 2, 0, 2, 1, 0, 1, 0, 0]
    expect(paralelaPoly(q, 0.1).slice(0, 2).map(v => Math.round(v * 1000) / 1000)).toEqual([0.1, 0.1])
    const s: Shape = { id: 1, kind: 'perfil', pts: q, w: 0.02, stroke: '', fill: null }
    expect(gripsOf(s)).toHaveLength(4)
    expect(dragGrip(s, 0, -1, 0, 0.01).pts).toEqual([-1, 0, 2, 0, 2, 1, 0, 1, -1, 0])
  })
})

describe('esticar a ponta', () => {
  const chao: [number, number, number, number][] = [[-1, 2, 1, 2]]
  it('vai até a linha, sem parar antes', () => {
    expect(esticarPonta([0, 0], [0.002, 1.97], [], chao, 0.1)).toEqual([0, 2])
  })
  it('passa da linha quando o cursor passa', () => {
    expect(esticarPonta([0, 0], [0, 2.3], [], chao, 0.1)).toEqual([0, 2.3])
  })
  it('passa por cima de um trecho na mesma reta', () => {
    expect(esticarPonta([0, 0], [0, 1.5], [[0, 1, 0, 3]], [], 0.1)).toEqual([0, 1.5])
  })
})
