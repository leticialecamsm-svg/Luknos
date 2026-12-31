import { describe, expect, it } from 'vitest'
import { encostarPorDentro, pontaNaQuina, type Traco } from './cad-ima'

const sala: Traco[] = [[0, 0, 4, 0], [4, 0, 4, 3], [4, 3, 0, 3], [0, 3, 0, 0]]
const semAmbiente = () => 0
const arred = (p: number[]) => p.map(v => Math.round(v * 1000) / 1000)

describe('perfil de quina em quina encosta por dentro', () => {
  it('reto: desliza meia largura pro lado do ambiente e mantém começo e fim', () => {
    expect(arred(encostarPorDentro([0, 0, 4, 0], sala, 0.05, (_x, y, _nx, ny) => Math.sign(ny)))).toEqual([0, 0.05, 4, 0.05])
  })
  it('sem ambiente, usa o lado dos cliques', () => {
    expect(arred(encostarPorDentro([0, 0, 4, 0], sala, 0.05, semAmbiente, [[1, 0.01]]))).toEqual([0, 0.05, 4, 0.05])
  })
  it('em L: o canto fecha por dentro', () => {
    expect(arred(encostarPorDentro([0, 0, 4, 0, 4, 3], sala, 0.05, semAmbiente))).toEqual([0, 0.05, 3.95, 0.05, 3.95, 3])
  })
  it('contorno fechado fica todo por dentro', () => {
    expect(arred(encostarPorDentro([0, 0, 4, 0, 4, 3, 0, 3, 0, 0], sala, 0.05, semAmbiente))).toEqual([0.05, 0.05, 3.95, 0.05, 3.95, 2.95, 0.05, 2.95, 0.05, 0.05])
  })
  it('no meio do ambiente não mexe', () => expect(encostarPorDentro([1, 1.5, 3, 1.5], sala, 0.05, semAmbiente)).toEqual([1, 1.5, 3, 1.5]))
  it('já encostado não mexe duas vezes', () => {
    expect(arred(encostarPorDentro([0, 0.05, 4, 0.05], sala, 0.05, semAmbiente))).toEqual([0, 0.05, 4, 0.05])
  })
  it('esticando a ponta até a quina, não entorta', () => {
    expect(pontaNaQuina([0, 0.05], [2, 0.05], [4, 0], 0.08)).toEqual([4, 0.05])
    expect(pontaNaQuina([0, 0.05], [2, 0.05], [4, 2], 0.08)).toEqual([4, 2])
  })
})
