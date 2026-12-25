import { describe, it, expect } from 'vitest'
import { luzPadrao, luzDoItem, luzDoSpot } from './cad-ies-padrao'
import { efetiva } from './cad-luz-linear'

describe('IES padrão dos blocos', () => {
  it('casa pelo nome', () => {
    expect(luzPadrao('Vigo 1 foco')?.ies?.nome).toMatch(/2W/)
    expect(luzPadrao('Vigo 2 focos')?.ies?.nome).toMatch(/4W/)
    expect(luzPadrao('Painel Embutido 24W')?.ies?.nome).toMatch(/Kais/)
    expect(luzPadrao('Dicroica simples')?.ies?.nome).toMatch(/MR16/)
    expect(luzPadrao('Pendente')).toBeUndefined()
  })
  it('linha Vigo Embutir: cada potência com o seu IES', () => {
    for (const [f, w] of [[1, 2], [2, 4], [3, 6], [5, 10], [10, 20]]) {
      expect(luzPadrao(`Vigo Embutir ${w}W`)?.ies?.nome).toBe(`Pix Vigo Embutir ${w}W`)
      expect(luzPadrao(`Vigo ${f} focos`)?.ies?.nome).toBe(`Pix Vigo Embutir ${w}W`)
    }
  })
  it('o que foi digitado na especificação manda', () => {
    const meu = { qtd: 1, pd: 2.7, fluxo: 300, angulo: 30 }
    expect(luzDoItem(meu, 'Vigo 1 foco')).toBe(meu)
  })
  it('difusor do perfil reduz o fluxo', () => {
    const l = { aplic: 'teto' as const, lmm: 1000, pd: 2.7 }
    expect(efetiva(l, true).lmm).toBe(800)
    expect(efetiva(l, false).lmm).toBe(1000)
    expect(efetiva({ ...l, difusor: 0.7 }, true).lmm).toBe(700)
  })
})

describe('dicroica dupla e luz já preenchida', () => {
  it('duplo = 2 lâmpadas e mantém o pé-direito digitado', () => {
    expect(luzPadrao('Spot Dicróica Duplo')?.qtd).toBe(2)
    const l = luzDoItem({ qtd: 1, pd: 3 }, 'Spot Dicróica Duplo')
    expect(l?.qtd).toBe(2); expect(l?.pd).toBe(3); expect(l?.ies?.nome).toMatch(/MR16/)
  })
})

describe('refletor', () => {
  it('bloco com "refletor" no nome recebe o IES genérico de 5000 lm', () => {
    const l = luzPadrao('Refletor LED 30x20')
    expect(l?.ies?.lm).toBe(5000); expect(l?.ies?.nome).toMatch(/Refletor/)
  })
})

describe('spot sem lâmpada', () => {
  it('entra com a dicroica e mantém o pé-direito digitado', () => {
    const l = luzDoSpot({ qtd: 1, pd: 3 }, 'Spot de perfil')
    expect(l.ies?.nome).toMatch(/MR16/); expect(l.pd).toBe(3)
    expect(luzDoSpot(undefined).ies?.nome).toMatch(/MR16/)
  })
  it('o fluxo digitado manda', () => {
    expect(luzDoSpot({ qtd: 1, pd: 2.7, fluxo: 400, abertura: 36 } as never).ies).toBeUndefined()
  })
})
