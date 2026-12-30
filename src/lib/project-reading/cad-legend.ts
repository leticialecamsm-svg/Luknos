// Itens do projeto (blocos da biblioteca, perfis, fitas e fontes colocados no
// desenho), agrupados por variação, e o desenho da tabela de legenda.
import { lerCfg, lerEstante, larguraDoVao, resumoLuz } from './cad-estante'
import { dimensionarFonte } from './cad-tape'
import type { CadModel } from './cad'
import type { Edits, Shape, Spec, ProdutoLigado } from './cad-state'
import { coresDasFontes } from './cad-fontes'
import { ehMovel } from './cad-moveis'
import { tapeMeters } from './cad-tape'
import { roomAt, roomOfPath } from './cad-rooms'
import { pontoEm, comprimento, TRILHO_NOME } from './cad-trilho'

export const MONTAGENS = ['', 'Embutir', 'Sobrepor', 'Pendente', 'Arandela', 'Trilho']
export const CORES_LUZ = ['', '2400K', '2700K', '3000K', '4000K', '5000K', '6500K', 'RGB']

export interface Item {
  key: string
  kind: 'bloco' | 'perfil' | 'fita' | 'fonte' | 'trilho' | 'peca' // peca: spot/linear no trilho (block = tipo)
  block?: string
  name: string
  mounting: string
  power: string
  light: string
  color: string // '' = cores originais do bloco
  tapeColor?: string
  qty: number
  meters: number
  keys: string[] // chaves de seleção no desenho
  rooms: string // ambientes onde o item aparece
  tapeModel?: string // modelo da fita dentro do perfil
  produto?: ProdutoLigado // produto do catálogo ligado (foto na apresentação)
  acabamento?: string // Branco ou Preto
  semMetros?: boolean // saída sem a metragem dos perfis, fitas e trilhos
  porAmbiente: Record<string, { qty: number; meters: number; keys?: string[] }> // chave '' = fora de ambiente
}

const br = (n: number, d = 2) => n.toFixed(d).replace('.', ',')

/** Especificação sugerida a partir do nome do bloco ("Painel Embutido 18W"). */
export function guessSpec(name: string): Spec {
  const w = /(\d+(?:[.,]\d+)?)\s*w\b/i.exec(name)
  return {
    name, color: '', light: '',
    mounting: /embut/i.test(name) ? 'Embutir' : /sobrep/i.test(name) ? 'Sobrepor' : /pendent/i.test(name) ? 'Pendente' : '',
    power: w ? `${w[1]}W` : '',
  }
}

/** O que diferencia uma linha da legenda da outra. */
export const chaveDoItem = (it: Pick<Item, 'kind' | 'block' | 'name' | 'mounting' | 'power' | 'light' | 'color' | 'tapeColor' | 'tapeModel' | 'acabamento'>) =>
  [it.kind, it.block ?? '', it.name, it.mounting, it.power, it.light, it.color, it.tapeColor ?? '', it.tapeModel ?? '', it.acabamento ?? ''].join('|').toLowerCase()
export const nomePadrao = (kind: 'perfil' | 'fita') => (kind === 'perfil' ? 'Perfil + Fita' : 'Fita LED')

/** `ocs` (opcional) recebe cada peça colocada: a que linha da legenda pertence e onde está. */
export function collectItems(model: CadModel, ed: Edits, unitToMeters: number, ocs?: { key: string; x: number; y: number }[]): Item[] {
  const map = new Map<string, Item>()
  const rooms = new Map<string, Set<string>>()
  const add = (it: Omit<Item, 'key' | 'qty' | 'meters' | 'keys' | 'rooms' | 'porAmbiente'>, selKey: string, where: [number, number], typed: string | undefined, meters = 0) => {
    const key = chaveDoItem(it)
    ocs?.push({ key, x: where[0], y: where[1] })
    let cur = map.get(key)
    if (!cur) { cur = { ...it, key, qty: 0, meters: 0, keys: [], rooms: '', porAmbiente: {} }; map.set(key, cur); rooms.set(key, new Set()) }
    cur.qty++; cur.meters += meters; cur.keys.push(selKey)
    const names = typed?.trim() ? typed.split(',') : [roomAt(ed.shapes, where[0], where[1])]
    for (const n of names) if (n.trim()) rooms.get(key)!.add(n.trim())
    // vários ambientes digitados no mesmo item não dá pra repartir: ficam como um grupo só
    const grupo = names.map(n => n.trim()).filter(Boolean).join(', ')
    const parte = (cur.porAmbiente[grupo] ??= { qty: 0, meters: 0 })
    ;(parte.keys ??= []).push(selKey)
    parte.qty++; parte.meters += meters
  }
  const cores = coresDasFontes(ed.shapes)
  /** Ambiente de uma peça linear: folga de meia largura + 8 cm da parede. */
  const salaDe = (s: Shape) => roomOfPath(ed.shapes, s.pts, (s.w ?? 0) / 2 + 0.08 / unitToMeters)
  for (const c of ed.cp) {
    const o = model.objs[c.src]
    if (!o || o.kind !== 'LIB') continue
    const est = lerEstante(o.name)
    if (est) { // a luz definida na estante conta daqui, e só daqui (a vista é só desenho)
      const cfg = lerCfg(c.attrs), r = resumoLuz(est, cfg), [ex0, ey0, ex1, ey1] = o.bbox, ex = (ex0 + ex1) / 2, ey = (ey0 + ey1) / 2
      const onde: [number, number] = [c.xf[0] * ex + c.xf[2] * ey + c.xf[4], c.xf[1] * ex + c.xf[3] * ey + c.xf[5]]
      for (let i = 0; i < r.spots; i++) add({ kind: 'peca', block: 'spot', name: cfg.spot, mounting: 'Marcenaria', power: cfg.spotW, light: '', color: '' }, 'c' + c.id, onde, undefined)
      for (let i = 0; i < r.fitas; i++) add({ kind: 'fita', name: cfg.fita, mounting: 'Marcenaria', power: cfg.wm ? `${String(cfg.wm).replace('.', ',')} W/m` : '', light: '', color: '#f59e0b' }, 'c' + c.id, onde, undefined, larguraDoVao(est))
      if (r.fitas && cfg.wm > 0 && cfg.volt !== 220) {
        const f = dimensionarFonte(r.metros, cfg.wm)
        for (let i = 0; i < f.quantidade; i++) add({ kind: 'fonte', name: 'Driver', mounting: 'Marcenaria', power: `${f.potencia}W ${cfg.volt}V`, light: '', color: '#22d3ee' }, 'c' + c.id, onde, undefined)
      }
    }
    if (ehMovel(o.name)) continue // móveis ficam fora da legenda e da contagem
    const s = c.spec ?? guessSpec(o.name)
    const [x0, y0, x1, y1] = o.bbox, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, m = c.xf
    add({ kind: 'bloco', block: o.name, name: s.name || o.name, mounting: s.mounting, power: s.power, light: s.light, color: s.color, produto: s.produto, acabamento: s.acabamento }, 'c' + c.id,
      [m[0] * mx + m[2] * my + m[4], m[1] * mx + m[3] * my + m[5]], s.rooms)
  }
  for (const s of ed.shapes) {
    if (s.kind === 'perfil' || s.kind === 'fita') {
      const sp = s.spec, sala = salaDe(s)
      add({
        kind: s.kind, name: sp?.name || nomePadrao(s.kind),
        mounting: sp?.mounting ?? '', power: s.wm ? `${String(s.wm).replace('.', ',')} W/m` : '', light: sp?.light ?? '',
        color: s.stroke, tapeColor: s.kind === 'perfil' ? s.tapeColor : undefined,
        tapeModel: s.kind === 'perfil' ? sp?.tapeModel?.trim() || undefined : undefined, produto: sp?.produto, acabamento: sp?.acabamento,
      }, 's' + s.id, sala.ponto, sp?.rooms || sala.nome, tapeMeters(s, unitToMeters))
      for (const it of s.itens ?? []) { // spots encaixados no perfil
        const pp = s.specs?.[it.t], q = pontoEm(s.pts, it.f)
        add({ kind: 'peca', block: it.t, name: pp?.name || 'Spot de perfil', mounting: pp?.mounting || 'Perfil', power: pp?.power ?? '', light: pp?.light ?? '', color: '', produto: pp?.produto, acabamento: pp?.acabamento }, 's' + s.id, [q.x, q.y], pp?.rooms ?? sp?.rooms)
      }
    } else if (s.kind === 'trilho') {
      const sp = s.spec, sala = salaDe(s)
      add({ kind: 'trilho', name: sp?.name || 'Trilho eletrificado', mounting: sp?.mounting ?? '', power: '', light: '', color: s.stroke, produto: sp?.produto, acabamento: sp?.acabamento }, 's' + s.id, sala.ponto, sp?.rooms || sala.nome, comprimento(s.pts) * unitToMeters)
      for (const it of s.itens ?? []) {
        const pp = s.specs?.[it.t], q = pontoEm(s.pts, it.f)
        add({ kind: 'peca', block: it.t, name: pp?.name || TRILHO_NOME[it.t], mounting: pp?.mounting || 'Trilho', power: pp?.power ?? '', light: pp?.light ?? '', color: '', produto: pp?.produto, acabamento: pp?.acabamento }, 's' + s.id, [q.x, q.y], pp?.rooms ?? sp?.rooms)
      }
    } else if (s.kind === 'fonte') {
      const sp = s.spec
      // fonte guardada fora dos ambientes conta no ambiente da fita que ela alimenta
      const fita = ed.shapes.find(x => x.id === s.link)
      const daFita = fita && !roomAt(ed.shapes, s.pts[0], s.pts[1]) ? salaDe(fita) : null
      const onde: [number, number] = daFita ? daFita.ponto : [s.pts[0], s.pts[1]]
      add({ kind: 'fonte', name: sp?.name || 'Driver', mounting: s.dentro !== undefined ? 'Dentro da luminária' : sp?.mounting ?? '', power: `${s.watts ?? 0}W ${s.volt ?? 12}V`, light: '', color: cores.get(s.id)!, produto: sp?.produto }, 's' + s.id, onde, sp?.rooms || daFita?.nome)
    }
  }
  rooms.forEach((set, key) => { map.get(key)!.rooms = Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).join(', ') })
  const ordem = { bloco: 0, peca: 1, trilho: 2, perfil: 3, fita: 4, fonte: 5 }
  return Array.from(map.values()).sort((a, b) => ordem[a.kind] - ordem[b.kind] || a.name.localeCompare(b.name, 'pt-BR', { numeric: true }))
}

/** Cópia dos itens sem a metragem dos trechos (perfil, fita, trilho). */
export const semMetragem = (lista: Item[]): Item[] => lista.map(i => (i.kind === 'perfil' || i.kind === 'fita' || i.kind === 'trilho' ? { ...i, semMetros: true } : i))
export const qtyLabel = (it: Item) => (it.semMetros ? '—' : it.kind === 'perfil' || it.kind === 'fita' || it.kind === 'trilho' ? `${br(it.meters)} m (${it.qty} pç)` : `${it.qty} un`)

// o nome digitado vale; o do bloco original e a espessura do perfil não aparecem.
// Na fonte, potência e tensão vão junto do nome ("Fonte 18w 12v").
export function describe(it: Item) {
  // o acabamento vai junto do nome em tudo (legenda, apresentação, resumo), sem repetir o que já foi digitado
  if (it.kind !== 'fonte') return it.acabamento && !new RegExp(it.acabamento.slice(0, -1) + '[oa]', 'i').test(it.name) ? `${it.name} - ${it.acabamento}` : it.name
  const faltam = it.power.toLowerCase().split(' ').filter(p => p && !new RegExp(`(^|[^\\d.,])${p.replace(/([wv])$/, '\\s*$1')}(?![a-z])`, 'i').test(it.name))
  return [it.name, ...faltam].join(' ')
}

export const LEGEND_HEADERS = ['Símbolo', 'Descrição', 'Instalação', 'Potência', 'Cor da luz', 'Qtd.', 'Ambientes']
export const legendCells = (it: Item) => [describe(it) + (it.tapeModel ? ` · Fita ${it.tapeModel}` : ''), it.mounting || '—', it.power || '—', it.light || '—', qtyLabel(it), it.rooms || '—']

/**
 * Medidas da tabela em unidades do desenho, a partir da altura do texto `h`.
 * A largura das colunas acompanha o maior texto.
 */
export function legendLayout(items: Item[], h: number) {
  const rows = items.map(legendCells)
  const widths = LEGEND_HEADERS.map((head, c) => {
    if (c === 0) return h * 5
    const longest = Math.max(head.length, ...rows.map(r => r[c - 1].length))
    return h * (longest * 0.62 + 1.6)
  })
  const titleH = h * 2.4, headH = h * 2, rowH = h * 3
  const width = widths.reduce((a, b) => a + b, 0)
  const height = titleH + headH + rowH * Math.max(1, rows.length)
  return { rows, widths, titleH, headH, rowH, width, height }
}

/** Cantos da tabela (âncora no canto superior esquerdo). */
export function legendPoly(s: Shape, width: number, height: number): number[] {
  const [x, y] = s.pts
  return [x, y, x + width, y, x + width, y - height, x, y - height]
}
