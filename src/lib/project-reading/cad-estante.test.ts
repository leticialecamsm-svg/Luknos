import { describe, it, expect } from 'vitest'
import { blocoMovel, lerMovel, TIPOS_MOVEL, valoresPadrao } from './cad-moveis'
import { CFG_PADRAO, desenharEstante, gravarCfg, lerEstante, resumoLuz } from './cad-estante'
import { collectItems } from './cad-legend'
import { buildCadModel, appendLibBlock } from './cad'
import { EMPTY_EDITS } from './cad-state'

const tipo = TIPOS_MOVEL.find(t => t.id === 'estante')!
const bloco = blocoMovel(tipo, valoresPadrao(tipo))
const cfg = { ...CFG_PADRAO, portas: ['0,0'], luz: { '0,0': 'fita' as const, '1,0': 'fita' as const, '1,1': 'spot' as const, '9,9': 'fita' as const } }

describe('estante', () => {
  it('as medidas vão no nome do bloco e voltam', () => {
    expect(lerEstante(bloco.name)).toEqual({ w: 180, d: 35, a: 0, n: 4, k: 3 })
    expect(lerMovel(bloco.name)?.v).toEqual({ w: 180, d: 35, a: 0, n: 4, k: 3 })
  })
  it('porta apaga a luz do vão e vão que não existe não conta', () => {
    const e = lerEstante(bloco.name)!
    expect(resumoLuz(e, cfg)).toMatchObject({ fitas: 1, spots: 1 })
    expect(desenharEstante(0, 0, 1.8, 2.5, 1, e, cfg, '#000').filter(t => t.fill === '#8a7458')).toHaveLength(14)
  })
  it('a legenda conta a luz da estante uma vez, com a fonte', () => {
    const base = buildCadModel({ header: { INSUNITS: 6 }, tables: { LAYER: { entries: [] }, BLOCK_RECORD: { entries: [{ name: '*Model_Space', entities: [] }] } } })
    const { model, obj } = appendLibBlock(base, bloco)
    const itens = collectItems(model, { ...EMPTY_EDITS, cp: [{ id: 1, src: obj, xf: [1, 0, 0, 1, 0, 0], attrs: gravarCfg(undefined, cfg) }], next: 2 }, 1)
    expect(itens.map(i => [i.kind, i.qty])).toEqual([['peca', 1], ['fita', 1], ['fonte', 1]])
    expect(itens[1].meters).toBeCloseTo((1.8 - 0.018 * 4) / 3)
  })
})
