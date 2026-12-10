import { describe, it, expect } from 'vitest'
import { vizinhos, passaPelaAbertura, mesmaDivisa, salaDaFita } from './cad-integrado'
import { calcular, CALC_PADRAO, type FontePonto } from './cad-calculo'
import { resolver } from './cad-radiosidade'

const sala = [0, 0, 4, 0, 4, 4, 0, 4] // parede 1 = direita (x = 4)
const vizinha = [4.1, 0, 8, 0, 8, 4, 4.1, 4]
const luz = { qtd: 1, fluxo: 1500, angulo: 100, pd: 2.7 }
const daqui: FontePonto = { x: 2, y: 2, watts: 15, luz }
const doVizinho: FontePonto = { x: 4.8, y: 2, watts: 15, luz, vizinho: true }

describe('ambientes integrados', () => {
  it('acha o vizinho do outro lado da parede aberta', () => {
    expect(vizinhos(sala, [1], [vizinha], 1)).toEqual([0])
    expect(vizinhos(sala, [3], [vizinha], 1)).toEqual([])
  })
  it('a luz do vizinho só entra pela parede aberta', () => {
    expect(passaPelaAbertura(sala, [1], 4.8, 2, 3, 2)).toBe(true)
    expect(passaPelaAbertura(sala, [], 4.8, 2, 3, 2)).toBe(false)
    const fechada = calcular(sala, [daqui, doVizinho], [], CALC_PADRAO)
    const aberta = calcular(sala, [daqui, doVizinho], [], CALC_PADRAO, true, { abertas: [1] })
    expect(aberta.m.emax).toBeGreaterThan(0)
    expect(aberta.m.pecas).toBe(1) // a peça do vizinho não conta como deste ambiente
    expect(aberta.m.watts).toBe(15)
    expect(fechada.m.watts).toBe(15)
  })
  it('parede aberta reflete menos', () => {
    expect(calcular(sala, [daqui], [], CALC_PADRAO, false, { abertas: [0, 1, 2] }).m.em).toBeLessThan(calcular(sala, [daqui], [], CALC_PADRAO, false).m.em)
    expect(resolver(sala, [daqui], [], CALC_PADRAO, { abertas: [0, 1, 2] }).m.em).toBeLessThan(resolver(sala, [daqui], [], CALC_PADRAO).m.em)
  })
  it('mede só a área marcada, na altura dela', () => {
    const embaixo = calcular(sala, [daqui], [], CALC_PADRAO, false, { medir: [1.7, 1.7, 2.3, 1.7, 2.3, 2.3, 1.7, 2.3] })
    const canto = calcular(sala, [daqui], [], CALC_PADRAO, false, { medir: [0, 0, 0.6, 0, 0.6, 0.6, 0, 0.6] })
    expect(embaixo.m.em).toBeGreaterThan(canto.m.em * 1.5)
    expect(embaixo.m.area).toBeCloseTo(0.36)
  })
})

describe('divisa comum', () => {
  it('acha a parede correspondente do vizinho', () => {
    expect(mesmaDivisa(sala, 1, vizinha, 1)).toEqual([3])
    expect(mesmaDivisa(sala, 3, vizinha, 1)).toEqual([])
  })
})

describe('ambiente que segura a luz da fita', () => {
  it('fita perto da parede não vaza pro lado de fora', () => {
    // 7 cm abaixo da parede de cima, olhando pra cima (fora) e pra baixo (dentro)
    expect(salaDaFita([sala], 2, 3.93, 0, 1, 1)).toBe(sala)
    expect(salaDaFita([sala], 2, 3.93, 0, -1, 1)).toBe(sala)
  })
  it('fita em cima da parede, ou um pouco pra fora, também fica no ambiente', () => {
    expect(salaDaFita([sala], 2, 4, 0, 1, 1)).toBe(sala)
    expect(salaDaFita([sala], 2, 4.05, 0, 1, 1)).toBe(sala)
  })
  it('na divisa, cada lado ilumina o seu ambiente', () => {
    expect(salaDaFita([sala, vizinha], 4.05, 2, 1, 0, 1)).toBe(vizinha)
    expect(salaDaFita([sala, vizinha], 4.05, 2, -1, 0, 1)).toBe(sala)
  })
  it('sem ambiente por perto, não recorta', () => expect(salaDaFita([sala], 20, 20, 0, 1, 1)).toBeNull())
})
