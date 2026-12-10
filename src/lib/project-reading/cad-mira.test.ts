import { describe, it, expect } from 'vitest'
import { aimDoItem, alvo, distParede, mirarEm } from './cad-mira'
import { calcular, CALC_PADRAO } from './cad-calculo'

const sala = [0, 0, 4, 0, 4, 4, 0, 4]
describe('parede devolve a luz da fita', () => {
  const l = { aplic: 'sanca' as const, lmm: 800, pd: 2.7, lado: 1 as const }
  const c = { ...CALC_PADRAO, borda: 0, rt: 0, rpiso: 0 }
  // sanca a 0,6 m da parede de baixo, virada pra ela (lado -1) numa sala 4x4
  const linha = (lado: 1 | -1) => [{ a: [0.01, 0.6] as [number, number], b: [3.99, 0.6] as [number, number], l: { ...l, lado }, watts: 40 }]
  it('com parede clara fica mais luz dentro do que com parede preta', () => {
    const preta = calcular(sala, [], linha(-1), { ...c, rp: 0 }).m.em
    const clara = calcular(sala, [], linha(-1), { ...c, rp: 0.8 }).m.em
    expect(clara).toBeGreaterThan(preta * 1.1)
  })
  it('o lado da fita vale no cálculo: virada pro meio da sala ilumina mais que virada pra parede', () => {
    expect(calcular(sala, [], linha(1), { ...c, rp: 0 }).m.em).toBeGreaterThan(calcular(sala, [], linha(-1), { ...c, rp: 0 }).m.em)
  })
})

describe('mira do spot', () => {
  it('sem ajuste, aponta pro lado desenhado; invertendo o lado, pro oposto', () => {
    expect(aimDoItem({ t: 'spot', f: 0 }, { ux: 1, uy: 0 })!.azim).toBeCloseTo(90)
    expect(aimDoItem({ t: 'spot', f: 0, lado: -1 }, { ux: 1, uy: 0 })!.azim).toBeCloseTo(-90)
    expect(aimDoItem({ t: 'difusa', f: 0 }, { ux: 1, uy: 0 })).toBeUndefined()
  })
  it('acha a parede e diz quando o facho bate nela', () => {
    expect(distParede(sala, 3, 2, 0)).toBeCloseTo(1)
    expect(alvo({ incl: 60, azim: 0 }, 2, 1).naParede).toBe(true)
    expect(alvo({ incl: 10, azim: 0 }, 2, 1).naParede).toBe(false)
  })
  it('arrastar a mira até a parede ilumina a parede', () => {
    const a = mirarEm(1.2, 0, 2.25, 3, () => 1)
    expect(a.azim).toBe(0)
    expect(alvo(a, 2.25, 1).naParede).toBe(true)
  })
  it('o cálculo rápido segue a mira: mais luz do lado apontado', () => {
    const luz = { qtd: 1, fluxo: 800, angulo: 36, pd: 2.7 }
    const r = calcular(sala, [{ x: 2, y: 2, watts: 7, luz, aim: { incl: 35, azim: 0 } }], [], { ...CALC_PADRAO, rt: 0, rp: 0, rpiso: 0 })
    expect(r.m.pMax[0]).toBeGreaterThan(2.5)
  })
})
