import { describe, it, expect } from 'vitest'
import { resolver } from './cad-radiosidade'
import { calcular, CALC_PADRAO, type FontePonto } from './cad-calculo'

const sala = (a: number, b: number) => [0, 0, a, 0, a, b, 0, b]
const base = { ...CALC_PADRAO, fm: 1, borda: 0, pd: 3, plano: 0 }
const f: FontePonto = { x: 2, y: 2, watts: 10, luz: { qtd: 1, fluxo: 1000, angulo: 60, pd: 3 } }

describe('radiosidade', () => {
  it('sem reflexão bate com a luz direta da fase 1', () => {
    const c = { ...base, rt: 0, rp: 0, rpiso: 0 }
    const r = resolver(sala(4, 4), [f], [], c), a = calcular(sala(4, 4), [f], [], c)
    expect(r.m.em).toBeGreaterThan(a.m.em * 0.93); expect(r.m.em).toBeLessThan(a.m.em * 1.07)
  })
  it('conserva energia numa sala fechada: Σ (1−ρ)·E·A = fluxo', () => {
    const c = { ...base, rt: 0.7, rp: 0.5, rpiso: 0.3 }
    const r = resolver(sala(4, 4), [f], [], c)
    let absorvido = 0
    r.patches.forEach((p, i) => { absorvido += (1 - p.rho) * r.E[i] * p.A })
    // fluxo emitido pra baixo (abertura 60°) — quase tudo dos 1000 lm
    expect(absorvido).toBeGreaterThan(900); expect(absorvido).toBeLessThan(1060)
  })
  it('luz refletida média parecida com a esfera integradora', () => {
    const c = { ...base, rt: 0.5, rp: 0.5, rpiso: 0.5 }
    const r = resolver(sala(4, 4), [f], [], c)
    const ind = r.m.em - r.emDireta // esfera: 12,5 lx na média das superfícies; no piso (que já recebe o direto) fica um pouco menos
    expect(ind).toBeGreaterThan(6); expect(ind).toBeLessThan(18)
  })
  it('sanca: o teto vira a fonte (luminância > 0) e o plano recebe só indireta', () => {
    const l = { aplic: 'sanca' as const, lmm: 800, pd: 3, plano: 0, lado: 1 as const }
    const r = resolver(sala(4, 4), [], [{ a: [0.1, 0.1], b: [3.9, 0.1], l, watts: 40 }], { ...base, rt: 0.8, rp: 0.7, rpiso: 0.3 })
    expect(r.luminanciaTeto).toBeGreaterThan(0)
    expect(r.emDireta).toBeLessThan(1) // nada chega direto ao plano
    expect(r.m.em).toBeGreaterThan(5)
  })
  it('contorno com paredes quase coladas não faz a luz explodir', () => {
    // recorte de 2 cm no contorno (comum em planta traçada à mão)
    const poly = [0, 0, 4, 0, 4, 4, 2.02, 4, 2.02, 5.5, 2, 5.5, 2, 4, 0, 4]
    const r = resolver(poly, [f], [], { ...base, rt: 0.8, rp: 0.8, rpiso: 0.3 })
    expect(r.m.em).toBeLessThan(500)
    expect(r.m.emax).toBeLessThan(5000)
    let absorvido = 0
    r.patches.forEach((p, i) => { absorvido += (1 - p.rho) * r.E[i] * p.A })
    expect(absorvido).toBeLessThan(1100) // não sai mais luz do que a luminária emite
  })
})
