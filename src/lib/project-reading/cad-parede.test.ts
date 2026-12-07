import { describe, it, expect } from 'vitest'
import { resolver } from './cad-radiosidade'
import { CALC_PADRAO, type FontePonto } from './cad-calculo'
import { elevacao, analisarAlvo, angulosFacho, deltaZ, medidasParede } from './cad-parede'

describe('parede e facho', () => {
  it('Δz do guia: τ=0, x=0,30, facho 50° (α=25°) → 0,64 m; campo 80° (α=40°) → 0,36 m; inclinando 30° → 0,21 m', () => {
    expect(deltaZ(0.3, 0, 25)).toBeCloseTo(0.643, 2)
    expect(deltaZ(0.3, 0, 40)).toBeCloseTo(0.357, 2)
    expect(deltaZ(0.3, 30, 25)).toBeCloseTo(0.21, 2)
  })
  it('ângulos do facho de um spot de 36° ficam perto de 18° (beam) e maiores no field', () => {
    const a = angulosFacho({ qtd: 1, fluxo: 700, angulo: 36, pd: 2.7 })
    expect(a.beam).toBeGreaterThan(14); expect(a.beam).toBeLessThan(24); expect(a.field).toBeGreaterThan(a.beam)
  })
  it('elevação: parede perto do downlight é mais clara embaixo dele que nos cantos; alvo cobre ou não', () => {
    const c = { ...CALC_PADRAO, fm: 1, borda: 0, pd: 2.7, plano: 0, rt: 0.7, rp: 0.5, rpiso: 0.3 }
    const f: FontePonto = { x: 2, y: 0.3, watts: 8, luz: { qtd: 1, fluxo: 700, angulo: 36, pd: 2.7 } }
    const r = resolver([0, 0, 4, 0, 4, 3, 0, 3], [f], [], c)
    const w0 = medidasParede(r.poly, 0); expect(w0.L).toBeCloseTo(4)
    const g = elevacao(r, 0, 2.7, 0.2)
    const meio = g.e[Math.floor(g.v.length * 0.75)][Math.floor(g.u.length / 2)], canto = g.e[Math.floor(g.v.length * 0.75)][1]
    expect(meio).toBeGreaterThan(canto)
    const rel = analisarAlvo(g, { u0: 1.5, u1: 2.5, v0: 1.2, v1: 2.0, meta: 5 })
    expect(rel.pct).toBeGreaterThan(50)
    const ruim = analisarAlvo(g, { u0: 0, u1: 4, v0: 0, v1: 2.7, meta: 5000 })
    expect(ruim.veredito).toBe('nao')
  })
  it('inclinar o spot pra parede aumenta o lux nela', () => {
    const c = { ...CALC_PADRAO, fm: 1, borda: 0, pd: 2.7, plano: 0, rt: 0, rp: 0, rpiso: 0 }
    const base: FontePonto = { x: 2, y: 0.4, watts: 8, luz: { qtd: 1, fluxo: 700, angulo: 36, pd: 2.7 } }
    const a = elevacao(resolver([0, 0, 4, 0, 4, 3, 0, 3], [base], [], c), 0, 2.7, 0.2)
    const b = elevacao(resolver([0, 0, 4, 0, 4, 3, 0, 3], [{ ...base, aim: { incl: 30, azim: 270 } }], [], c), 0, 2.7, 0.2)
    const soma = (g: typeof a) => g.e.flat().reduce((s, x) => s + x, 0)
    expect(soma(b)).toBeGreaterThan(soma(a) * 1.5)
  })
})
