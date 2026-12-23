import { describe, it, expect } from 'vitest'
import { seguirCurva, paralelaPoly, type Traco } from './cad-seguir'

const arco = (n: number): Traco[] => Array.from({ length: n }, (_, i) => {
  const a = (Math.PI * i) / n, b = (Math.PI * (i + 1)) / n
  return [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]
})

describe('seguirCurva', () => {
  it('emenda o arco inteiro a partir de um traço do meio, mesmo fora de ordem e duplicado', () => {
    const t = arco(20), pts = seguirCurva([...t].reverse().concat([t[5]]), 8, 0.001)
    expect(pts.length).toBe(42)
  })
  it('na bifurcação segue reto e ignora o ramal', () => {
    const t: Traco[] = [[0, 0, 1, 0], [1, 0, 2, 0], [1, 0, 1, 1]]
    expect(seguirCurva(t, 0, 0.001)).toEqual([0, 0, 1, 0, 2, 0])
  })
  it('contorna um bico quando só há um caminho', () => {
    const t: Traco[] = [[0, 0, 1, 1], [1, 1, 2, 0]]
    expect(seguirCurva(t, 0, 0.001)).toEqual([0, 0, 1, 1, 2, 0])
  })
  it('paralela de uma reta', () => {
    expect(paralelaPoly([0, 0, 2, 0], 1)).toEqual([0, 1, 2, 1])
  })
})
