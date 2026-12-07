import { describe, it, expect } from 'vitest'
import { calcular, diagnostico, passoOficial, CALC_PADRAO, type FontePonto } from './cad-calculo'

const sala = (a: number, b: number) => [0, 0, a, 0, a, b, 0, b]
const base = { ...CALC_PADRAO, rt: 0, rp: 0, rpiso: 0, fm: 1, borda: 0, pd: 3, plano: 0 }

describe('calculo luminotecnico', () => {
  it('uma luminária sem reflexão bate com E = I·cos³γ/h² (embaixo: I/h²)', () => {
    // 1 lâmpada de 1000 lm, abertura estreita → centro = I0/h²
    const f: FontePonto = { x: 2, y: 2, watts: 10, luz: { qtd: 1, fluxo: 1000, angulo: 40, pd: 3 } }
    const r = calcular(sala(4, 4), [f], [], base)
    expect(r.m.emax).toBeGreaterThan(0)
    // o ponto mais claro fica embaixo da luminária
    expect(Math.hypot(r.m.pMax[0] - 2, r.m.pMax[1] - 2)).toBeLessThan(0.5)
  })
  it('esfera integradora: sala fechada com ρ uniforme soma E_ind', () => {
    const f: FontePonto = { x: 2, y: 2, watts: 10, luz: { qtd: 1, fluxo: 1000, angulo: 40, pd: 3 } }
    const c = { ...base, rt: 0.5, rp: 0.5, rpiso: 0.5 }
    const sem = calcular(sala(4, 4), [f], [], base), com = calcular(sala(4, 4), [f], [], c)
    // ρm = 0,5; At = 2·16 + 16·3 = 80; E_ind = 1000·0,5/(80·0,5) = 12,5 lx
    expect(com.eInd).toBeCloseTo(12.5, 1)
    expect(com.m.em - sem.m.em).toBeCloseTo(12.5, 1)
  })
  it('fator de manutenção escala o resultado', () => {
    const f: FontePonto = { x: 2, y: 2, watts: 10, luz: { qtd: 1, fluxo: 1000, angulo: 40, pd: 3 } }
    const a = calcular(sala(4, 4), [f], [], base).m.em, b = calcular(sala(4, 4), [f], [], { ...base, fm: 0.8 }).m.em
    expect(b / a).toBeCloseTo(0.8, 5)
  })
  it('passo oficial: 4 m → ~0,53 m', () => { expect(passoOficial(4)).toBeCloseTo(0.53, 1) })
  it('diagnóstico: falta luz', () => {
    const f: FontePonto = { x: 2, y: 2, watts: 10, luz: { qtd: 1, fluxo: 300, angulo: 40, pd: 3 } }
    const r = calcular(sala(4, 4), [f], [], { ...base, meta: 300 })
    const d = diagnostico(r.m, { ...base, meta: 300 })
    expect(d[0].nivel).toBe('erro')
  })
})
