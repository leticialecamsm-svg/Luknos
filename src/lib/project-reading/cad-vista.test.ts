import { describe, it, expect } from 'vitest'
import { normalPara, ateObstaculo } from './cad-vista'
import { luxLinear, type LuzLinear } from './cad-luz-linear'

describe('luz em vista', () => {
  it('aponta pra baixo não importa o sentido do traço', () => {
    expect(normalPara(0, 0, 2, 0, 'baixo')![1]).toBeCloseTo(-1)
    expect(normalPara(2, 0, 0, 0, 'baixo')![1]).toBeCloseTo(-1)
    expect(normalPara(0, 0, 0, 2, 'baixo')).toBeNull()
  })
  it('para na prateleira de baixo, ignorando a que segura a fita', () => {
    expect(ateObstaculo(1, 0, 0, -1, [[0, -0.02, 2, -0.02], [0, -0.4, 2, -0.4], [0, -1, 2, -1]], 0.08, 1.5)).toBeCloseTo(0.4)
  })
})

describe('perfil 45°', () => {
  const l: LuzLinear = { aplic: 'teto', lmm: 900, pd: 2.7, inclinado: 45 }
  it('joga a luz pro lado da inclinação', () => {
    expect(luxLinear(l, 1)).toBeGreaterThan(luxLinear(l, -1))
    expect(luxLinear(l, -5)).toBe(0)
  })
})

describe('nicho, sanca e dilatação', () => {
  const base = { lmm: 900, pd: 2.7, alt: 2.1 }
  it('com a altura do nicho, o lux é o da prateleira', () => {
    expect(luxLinear({ ...base, aplic: 'marc-baixo', nicho: 0.4 }, 0)).toBeCloseTo(900 / 0.8)
    expect(luxLinear({ ...base, aplic: 'marc-baixo', nicho: 0.4, inclinado: 45 }, 0)).toBeGreaterThan(700)
  })
  it('perfil 45° muda o resultado na sanca e na dilatação', () => {
    for (const aplic of ['sanca', 'dilatacao'] as const) expect(luxLinear({ ...base, aplic, inclinado: 45 }, 1.3)).toBeGreaterThan(luxLinear({ ...base, aplic }, 1.3))
  })
})
