import { describe, it, expect } from 'vitest'
import { soLigadas, camadaDe, type Onde } from './cad-camadas'
import type { Edits, Shape } from './cad-state'

const sala = (id: number, x0: number, off?: number[]): Shape => ({ id, kind: 'ambiente', pts: [x0, 0, x0 + 10, 0, x0 + 10, 10, x0, 10], stroke: '', fill: null, camadasOff: off })
const fita = (id: number, x: number, camada?: number): Shape => ({ id, kind: 'fita', pts: [x, 5, x + 1, 5], stroke: '', fill: null, camada })
const onde: Onde = { cp: c => [c.xf[4], c.xf[5]], shape: s => [s.pts[0], s.pts[1]] }
const base: Edits = {
  ov: {}, dims: [], next: 20,
  cp: [{ id: 1, src: 0, xf: [1, 0, 0, 1, 2, 2], camada: 7 }, { id: 2, src: 0, xf: [1, 0, 0, 1, 22, 2], camada: 7 }],
  shapes: [sala(10, 0), sala(11, 20), fita(3, 3), { id: 4, kind: 'fonte', pts: [50, 50], link: 3, stroke: '', fill: null }],
  camadas: [{ id: 7, nome: 'Destaque', cor: '#000' }],
}

describe('camadas de luz', () => {
  it('sem nada desligado devolve o próprio desenho', () => expect(soLigadas(base, onde)).toBe(base))
  it('desliga no desenho todo', () => {
    const r = soLigadas({ ...base, camadas: [{ ...base.camadas![0], off: true }] }, onde)
    expect(r.cp).toHaveLength(0)
    expect(r.shapes).toHaveLength(4)
  })
  it('desliga só num ambiente', () => {
    const r = soLigadas({ ...base, shapes: [sala(10, 0, [7]), ...base.shapes.slice(1)] }, onde)
    expect(r.cp.map(c => c.id)).toEqual([2])
  })
  it('"sem camada" também desliga, e a fonte acompanha a fita', () => {
    const r = soLigadas({ ...base, semCamadaOff: true }, onde)
    expect(r.shapes.map(s => s.id)).toEqual([10, 11])
    expect(r.cp).toHaveLength(2)
  })
  it('camada apagada vale como sem camada', () => expect(camadaDe(base.camadas, { camada: 99 })).toBe(0))
})
