import { describe, it, expect } from 'vitest'
import { rotuloNoAmbiente, dividir } from './cad-rotulo'

const medir = (t: string) => t.length * 0.6
const caixa = (w: number, h: number) => [-w / 2, -h / 2, w / 2, -h / 2, w / 2, h / 2, -w / 2, h / 2]
const base = { area: '1,57 m²', base: 10, min: 4, medir }

describe('nome dentro do ambiente', () => {
  it('ambiente grande: uma linha no tamanho normal', () => {
    const r = rotuloNoAmbiente({ ...base, poly: caixa(400, 200), nome: 'HALL BANHEIROS' })
    expect(r.linhas.map(l => l.texto)).toEqual(['HALL BANHEIROS', '1,57 m²'])
    expect(r.linhas[0].tamanho).toBe(10)
  })
  it('ambiente estreito: quebra o nome e nada passa da largura', () => {
    const r = rotuloNoAmbiente({ ...base, poly: caixa(70, 120), nome: 'HALL BANHEIROS' })
    expect(r.linhas.map(l => l.texto)).toEqual(['HALL', 'BANHEIROS', '1,57 m²'])
    for (const l of r.linhas) expect(medir(l.texto) * l.tamanho).toBeLessThanOrEqual(70)
    expect(r.cabe).toBe(true)
  })
  it('menor ainda: diminui a letra', () => {
    const r = rotuloNoAmbiente({ ...base, poly: caixa(40, 60), nome: 'HALL BANHEIROS' })
    expect(r.cabe).toBe(true)
    expect(r.linhas[0].tamanho).toBeLessThan(10)
  })
  it('minúsculo: avisa que não cabe', () => {
    expect(rotuloNoAmbiente({ ...base, poly: caixa(6, 6), nome: 'HALL BANHEIROS' }).cabe).toBe(false)
  })
  it('ponto do nome perto da parede: encosta pra dentro', () => {
    const r = rotuloNoAmbiente({ ...base, poly: [-10, -50, 190, -50, 190, 50, -10, 50], nome: 'LAVABO' })
    expect(r.x - medir('LAVABO') * r.linhas[0].tamanho / 2).toBeGreaterThanOrEqual(-10)
  })
  it('desvia de uma cota que cruza o meio', () => {
    const cota: [number, number, number, number] = [30, -20, 45, 20]
    const r = rotuloNoAmbiente({ ...base, poly: caixa(400, 200), nome: 'HALL BANHEIROS', obstaculos: [cota] })
    expect(r.linhas[0].tamanho).toBe(10)
    for (const l of r.linhas) {
      const w = medir(l.texto) * l.tamanho
      expect(r.x + w / 2 <= 30 || r.x - w / 2 >= 45 || l.y + 5 <= -20 || l.y - 5 >= 20).toBe(true)
    }
  })
  it('sem lugar livre, continua dentro do ambiente', () => {
    const r = rotuloNoAmbiente({ ...base, poly: caixa(200, 100), nome: 'LAVABO', obstaculos: [[-500, -500, 500, 500]] })
    expect(r.cabe).toBe(true)
    expect(r.linhas[0].tamanho).toBe(10)
  })
  it('divide equilibrando as linhas', () => {
    expect(dividir(['CIRCULAÇÃO', 'CONTORNO', '-', 'LAGO'], 2, medir)).toEqual(['CIRCULAÇÃO', 'CONTORNO - LAGO'])
  })
})
