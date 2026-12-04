import { describe, it, expect } from 'vitest'
import { modeloDaCaixa, acharIguais, descricaoAoLado } from './cad-symbols'
import type { CadModel } from './cad'

// quadrado com X + um tracinho (assimétrico), centrado em (cx,cy), tamanho s, girado 90°·g
function simbolo(cx: number, cy: number, s: number, g = 0): number[] {
  const base = [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, 1], [1, -1, -1, 1], [1, 1, 1.6, 1]]
  const rot = (x: number, y: number) => { for (let i = 0; i < g; i++) [x, y] = [-y, x]; return [cx + x * s / 2, cy + y * s / 2] }
  return base.flatMap(([a, b, c, d]) => [...rot(a, b), ...rot(c, d)])
}
function modelo(segs: number[], texts: CadModel['texts'] = []): CadModel {
  const n = segs.length / 4
  return { layers: [{ name: 'A', color: '#fff', visible: true, segs: n, texts: 0 }], segs: Float64Array.from(segs), segLayer: new Uint16Array(n), texts, inserts: [], fills: [], objs: [], segObj: new Uint32Array(n), segCol: new Uint16Array(n), palette: [], unitName: 'mm', unitToMeters: 0.001, unitKnown: true }
}

describe('achar símbolos iguais', () => {
  it('acha os da planta em outro tamanho e girados, sem contar a legenda', () => {
    const legenda = simbolo(0, 0, 100)
    const planta = [...simbolo(1000, 1000, 15), ...simbolo(1200, 1000, 15, 1), ...simbolo(1400, 900, 15, 2)]
    const distrator = [500, 500, 515, 500, 515, 500, 515, 515] // pedaço parecido mas incompleto
    const texts = [{ x: 80, y: 10, h: 10, rot: 0, text: 'PAINEL LED 18W', layer: 0, col: 0, obj: 0 }, { x: 300, y: 5, h: 10, rot: 0, text: '3 UND.', layer: 0, col: 0, obj: 0 }]
    const m = modelo([...legenda, ...planta, ...distrator], texts)
    const box: [number, number, number, number] = [-60, -60, 85, 60]
    const mod = modeloDaCaixa(m, box)!
    expect(mod).toBeTruthy()
    const ach = acharIguais(m, mod, { ignorar: box })
    expect(ach.length).toBe(3)
    expect(descricaoAoLado(m, [-50, -50, 50, 50])).toEqual({ nome: 'PAINEL LED 18W', qtd: 3 })
  })
})
