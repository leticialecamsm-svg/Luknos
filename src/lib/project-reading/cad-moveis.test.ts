import { describe, it, expect } from 'vitest'
import { blocosMoveis, ehMovel, CATEGORIA_MOVEL, PREFIXO_MOVEL, TIPOS_MOVEL, blocoMovel, lerMovel, valoresPadrao, contornosDoBloco, folgaDireita } from './cad-moveis'

describe('blocosMoveis', () => {
  const bs = blocosMoveis()
  it('todos marcados como móvel, com categoria, e as três cadeiras/poltrona continuam lá', () => {
    expect(bs.every(b => ehMovel(b.name))).toBe(true)
    expect(bs.every(b => CATEGORIA_MOVEL[b.name.replace(PREFIXO_MOVEL, '')])).toBe(true)
    const nomes = bs.map(b => b.name)
    for (const n of ['Cadeira de escritório', 'Cadeira padrão', 'Poltrona']) expect(nomes).toContain(PREFIXO_MOVEL + n)
    expect(new Set(nomes).size).toBe(nomes.length)
  })
  it('geometria válida e do tamanho certo', () => {
    for (const b of bs) {
      expect(b.segs.length % 4).toBe(0)
      expect(b.segC).toHaveLength(b.segs.length / 4)
      expect(b.segs.every(Number.isFinite)).toBe(true)
      const [x0, y0, x1, y1] = b.bbox
      expect(x1 - x0).toBeGreaterThan(0.29); expect(x1 - x0).toBeLessThan(2.3)
      expect(y1 - y0).toBeGreaterThan(0.3); expect(y1 - y0).toBeLessThan(2.1)
    }
  })
})

describe('móveis de medida livre', () => {
  const tipo = (id: string) => TIPOS_MOVEL.find(t => t.id === id)!
  it('o bloco sai no tamanho pedido', () => {
    const [x0, y0, x1, y1] = blocoMovel(tipo('redonda'), { w: 140 }).bbox
    expect(x1 - x0).toBeCloseTo(1.4); expect(y1 - y0).toBeCloseTo(1.4)
    const o = blocoMovel(tipo('oval'), { w: 220, d: 100 }).bbox
    expect(o[2] - o[0]).toBeCloseTo(2.2); expect(o[3] - o[1]).toBeCloseTo(1)
  })
  it('do nome voltam o tipo e as medidas, em todos os tipos', () => {
    for (const t of TIPOS_MOVEL) {
      const r = lerMovel(blocoMovel(t, valoresPadrao(t)).name)!
      expect(r.tipo.id).toBe(t.id); expect(r.v).toEqual({ ...valoresPadrao(t), ...(t.cantosPadrao ? { c: Array(4).fill(t.cantosPadrao) } : {}) })
    }
    expect(lerMovel(PREFIXO_MOVEL + 'Poltrona')).toBeNull()
  })
})

describe('preencher móvel', () => {
  const bloco = (id: string, n = 1) => blocoMovel(TIPOS_MOVEL.find(t => t.id === id)!, { ...valoresPadrao(TIPOS_MOVEL.find(t => t.id === id)!), n })
  it('pia: o tampo com a cuba vazada', () => {
    const b = bloco('pia')
    expect(contornosDoBloco(b.name, b.segs)).toHaveLength(2)
    const b2 = bloco('pia', 2)
    expect(contornosDoBloco(b2.name, b2.segs)).toHaveLength(3)
  })
  it('tanque e bancada: um buraco por cuba', () => {
    for (const id of ['tanque', 'bancada']) { const b = bloco(id); expect(contornosDoBloco(b.name, b.segs)).toHaveLength(2) }
  })
  it('os outros móveis pintam inteiro, sem anel', () => {
    const b = bloco('jantar')
    expect(contornosDoBloco(b.name, b.segs)).toHaveLength(1)
  })
})

describe('posição da cuba', () => {
  const pia = TIPOS_MOVEL.find(t => t.id === 'pia')!
  const meio = (p: number) => { const b = blocoMovel(pia, { ...valoresPadrao(pia), p }), c = contornosDoBloco(b.name, b.segs)[1]; const xs = c.filter((_, i) => i % 2 === 0); return (Math.min(...xs) + Math.max(...xs)) / 2 }
  it('anda pros dois lados, sem sair do tampo, e volta do nome', () => {
    expect(meio(40)).toBeCloseTo(0.4); expect(meio(-30)).toBeCloseTo(-0.3); expect(meio(300)).toBeLessThan(0.65)
    expect(lerMovel(blocoMovel(pia, { ...valoresPadrao(pia), p: -30 }).name)!.v.p).toBe(-30)
  })
})

describe('distância da cuba até a borda', () => {
  const pia = TIPOS_MOVEL.find(t => t.id === 'pia')!
  it('bate com o desenho, nos dois sentidos', () => {
    const v = { w: 200, d: 55, n: 1 }
    expect(folgaDireita(pia, v, 15)).toBe(60)
    const p = folgaDireita(pia, v, 60)
    expect(p).toBe(15)
    const b = blocoMovel(pia, { ...v, p }), xs = contornosDoBloco(b.name, b.segs)[1].filter((_, i) => i % 2 === 0)
    expect(1 - Math.max(...xs)).toBeCloseTo(0.6)
  })
})

describe('decoração em planta e em vista', () => {
  it('todos voltam do nome com as mesmas medidas', () => {
    for (const t of TIPOS_MOVEL.filter(t => t.cat === 'Decoração' || t.cat === 'Vistas')) {
      const b = blocoMovel(t, valoresPadrao(t))
      expect(lerMovel(b.name)?.tipo.id, b.name).toBe(t.id)
      expect(lerMovel(b.name)!.v.w).toBe(valoresPadrao(t).w)
      expect(b.segs.length).toBeGreaterThan(8)
    }
  })
})
