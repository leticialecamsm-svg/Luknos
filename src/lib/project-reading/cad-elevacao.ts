// Vista (elevação) a partir de um trecho da planta: cada objeto entra na posição e largura
// que tem na planta, com altura padrão que dá pra mudar antes e depois.
import type { Shape } from './cad-state'
import { desenharEstante, lerEstante, type CfgEstante } from './cad-estante'
import { TIPOS_MOVEL, blocoMovel, valoresPadrao } from './cad-moveis'

/** Objetos que têm bloco próprio "em vista": a elevação usa o mesmo desenho. */
const COM_VISTA: [RegExp, string][] = [[/^frutas/i, 'frutasvista'], [/jiboia/i, 'jiboiavista'], [/^planta/i, 'plantavista'], [/gel[aá]gua/i, 'gelaguavista'], [/gal[aã]o/i, 'galaovista'], [/potes/i, 'potesvista'], [/bandeja/i, 'bandejavista']]

export type Olhando = 'cima' | 'direita' | 'baixo' | 'esquerda'
export interface ItemPlanta {
  nome: string
  /** bloco, ou formas desenhadas na mão (entram só se informarem a altura), ou luminária (vai no teto) */
  tipo: 'movel' | 'desenho' | 'luminaria' | 'parede' /* traço do desenho original: só dá a largura */
  caixa: [number, number, number, number] // na planta: x0, y0, x1, y1
  /** pra onde a frente do bloco aponta na planta (vetor); sem isso vale a vista de frente */
  frente?: [number, number]
  /** chaves na planta, pra mostrar qual é */
  chaves?: string[]
  estante?: { id: number; cfg: CfgEstante; uni: number /* unidades do desenho por metro */ }
}
export interface Medida { altura: number; piso: number } // metros

/** Altura e distância do piso de cada objeto, pelo nome. */
export function alturaPadrao(nome: string, larguraM: number): Medida {
  const regras: [RegExp, number, number?][] = [
    [/arm[aá]rio baixo/i, 0.9], [/chuveiro/i, 0.1, 2.1], [/box (reto|em l)/i, 1.9],
    [/^estante/i, (lerEstante(nome)?.a || 250) / 100],
    [/^frutas/i, 0.24, 0.9], [/jiboia/i, 0.7, 1.1], [/^planta/i, 0.8], [/gel[aá]gua/i, 0.4, 0.9], [/gal[aã]o/i, 0.48], [/potes/i, 0.25, 0.9], [/bandeja/i, 0.06, 0.9],
    [/tapete/i, 0.02], [/pia de cozinha|bancada/i, 0.9], [/cooktop/i, 0.04, 0.9], [/geladeira/i, 1.8], [/tanque/i, 0.9],
    [/lava e seca/i, 0.85], [/lavar/i, 1.0], [/fruteira/i, 0.9], [/mesa lateral/i, 0.55], [/mesa de centro|centro/i, 0.4],
    [/mesa|escrivaninha/i, 0.75], [/rack/i, 0.5], [/^TV|\bTV /i, +(larguraM * 0.57).toFixed(2), 1.0],
    [/cama/i, 0.55], [/sof[aá]/i, 0.85], [/poltrona/i, 0.85], [/cadeira/i, 0.9], [/vaso/i, 0.75], [/guarda|arm[aá]rio|roupeiro/i, 2.4],
    [/criado|c[oô]moda/i, 0.6], [/ar.condicionado/i, 0.3, 2.2],
  ]
  const r = regras.find(([re]) => re.test(nome))
  return { altura: r?.[1] ?? 0.75, piso: r?.[2] ?? 0 }
}

/** Posição do objeto na parede (u, da esquerda pra direita de quem olha) e a distância até o observador. */
function projetar(c: ItemPlanta['caixa'], olhando: Olhando, area: ItemPlanta['caixa']) {
  const [x0, y0, x1, y1] = c
  if (olhando === 'cima') return { u0: x0 - area[0], u1: x1 - area[0], longe: y1 }
  if (olhando === 'baixo') return { u0: area[2] - x1, u1: area[2] - x0, longe: -y0 }
  if (olhando === 'direita') return { u0: area[3] - y1, u1: area[3] - y0, longe: x1 }
  return { u0: y0 - area[1], u1: y1 - area[1], longe: -x0 }
}
const OLHAR: Record<Olhando, [number, number]> = { cima: [0, 1], baixo: [0, -1], direita: [1, 0], esquerda: [-1, 0] }

export type Traco = Pick<Shape, 'kind' | 'pts' | 'stroke' | 'fill'> & { item: number; estante?: number }

/** Desenho de frente (ou de lado, liso) de um objeto, na caixa u0..u0+w × z..z+h (metros). */
function frenteDe(nome: string, u: number, z: number, w: number, h: number, deFrente: boolean, stroke: string, item: number): Traco[] {
  const out: Traco[] = [], fill = '#d8dade'
  const ret = (a: number, b: number, c: number, d: number, f: string | null = fill) => out.push({ item, kind: 'rect', pts: [u + a, z + b, u + c, z + b, u + c, z + d, u + a, z + d], stroke, fill: f })
  const lin = (a: number, b: number, c: number, d: number) => out.push({ item, kind: 'line', pts: [u + a, z + b, u + c, z + d], stroke, fill: null })
  const cir = (a: number, b: number, r: number) => out.push({ item, kind: 'circle', pts: [u + a, z + b, r], stroke, fill: null })
  const pes = (altura: number, recuo: number, esp = 0.03) => { for (const a of [recuo, w - recuo - esp]) ret(a, 0, a + esp, altura) }
  const portas = (b: number, d: number, larg = 0.45) => {
    const n = Math.max(1, Math.round(w / larg)), v = w / n
    for (let i = 0; i < n; i++) { ret(i * v + 0.008, b + 0.008, (i + 1) * v - 0.008, d - 0.008, null); const x = i % 2 ? i * v + 0.05 : (i + 1) * v - 0.05; lin(x, d - 0.2, x, d - 0.08) }
  }
  const proprio = TIPOS_MOVEL.find(t => t.id === COM_VISTA.find(([re]) => re.test(nome))?.[1])
  if (proprio) {
    const n = Number(/· (\d+) pote/.exec(nome)?.[1] ?? 0)
    const b = blocoMovel(proprio, { ...valoresPadrao(proprio), w: w * 100, d: h * 100, ...(n ? { n } : {}) })
    let atual: number[] = []
    for (let i = 0; i + 3 < b.segs.length; i += 4) { // emenda os segmentos em linhas
      const [x0, y0, x1, y1] = [b.segs[i] + u + w / 2, b.segs[i + 1] + z + h / 2, b.segs[i + 2] + u + w / 2, b.segs[i + 3] + z + h / 2]
      if (atual.length && Math.hypot(atual[atual.length - 2] - x0, atual[atual.length - 1] - y0) < 1e-4) atual.push(x1, y1)
      else { atual = [x0, y0, x1, y1]; out.push({ item, kind: 'line', pts: atual, stroke, fill: null }) }
    }
  }
  else if (/tapete/i.test(nome)) ret(0, 0, w, h)
  else if (/mesa|escrivaninha/i.test(nome)) { ret(0, h - 0.04, w, h); pes(h - 0.04, Math.min(0.06, w / 8)) }
  else if (/fruteira/i.test(nome)) { pes(h, 0, 0.015); for (const k of [0.12, 0.54, 0.96]) ret(0, h * k - 0.02, w, h * k + 0.02); for (const a of [0.02, w - 0.02]) cir(a, 0.02, 0.02) }
  else if (!deFrente) ret(0, 0, w, h)
  else if (/pia de cozinha|bancada/i.test(nome)) {
    ret(0, 0.1, w, h - 0.04); ret(-0.01, h - 0.04, w + 0.01, h); ret(0.03, 0, w - 0.03, 0.1); portas(0.1, h - 0.04)
    lin(w / 2, h, w / 2, h + 0.22); lin(w / 2, h + 0.22, w / 2 + 0.12, h + 0.22); lin(w / 2 + 0.12, h + 0.22, w / 2 + 0.12, h + 0.17)
  } else if (/geladeira/i.test(nome)) { ret(0, 0, w, h); lin(0, h * 0.68, w, h * 0.68); ret(w - 0.09, h * 0.72, w - 0.06, h * 0.9, null); ret(w - 0.09, h * 0.35, w - 0.06, h * 0.64, null) }
  else if (/lava e seca|m[aá]quina/i.test(nome)) { ret(0, 0, w, h); lin(0, h - 0.13, w, h - 0.13); cir(w * 0.78, h - 0.065, 0.025); ret(w * 0.1, h - 0.095, w * 0.4, h - 0.035, null); const r = Math.min(w, h) * 0.3; cir(w / 2, h * 0.43, r); cir(w / 2, h * 0.43, r * 0.72) }
  else if (/tanque/i.test(nome)) { ret(0, h - 0.3, w, h); pes(h - 0.3, 0.04); lin(w / 2, h, w / 2, h + 0.18) }
  else if (/rack|criado|c[oô]moda/i.test(nome)) { ret(0, 0.08, w, h); pes(0.08, 0.05); portas(0.08, h, 0.6) }
  else if (/guarda|arm[aá]rio|roupeiro/i.test(nome)) { ret(0, 0, w, h); portas(0, h, 0.5) }
  else if (/^TV|\bTV /i.test(nome)) { ret(0, 0, w, h); ret(0.012, 0.012, w - 0.012, h - 0.012, '#4b5563') }
  else if (/sof[aá]|poltrona/i.test(nome)) { const b = Math.min(0.16, w / 6); ret(0, 0.08, w, h * 0.5); ret(b, h * 0.5, w - b, h); ret(0, 0.08, b, h * 0.72); ret(w - b, 0.08, w, h * 0.72); pes(0.08, 0.05) }
  else if (/cama/i.test(nome)) { ret(0, 0.1, w, h); lin(0, h * 0.55, w, h * 0.55); ret(0, h, w, h + 0.5); pes(0.1, 0.04, 0.05) }
  else if (/cadeira/i.test(nome)) { ret(w * 0.08, h * 0.46, w * 0.92, h * 0.53); ret(w * 0.14, h * 0.62, w * 0.86, h); pes(h * 0.46, w * 0.1); for (const a of [w * 0.14, w * 0.86 - 0.03]) ret(a, h * 0.53, a + 0.03, h * 0.62) }
  else ret(0, 0, w, h)
  return out
}

/**
 * Monta a vista em metros, com o canto do piso em (0, 0). `medidas[i]` acompanha `itens[i]`
 * (altura 0 = não entra). O `item` -1 é a parede com o piso.
 */
export function montarVista(itens: ItemPlanta[], medidas: Medida[], olhando: Olhando, peDireito: number, stroke: string): Traco[] {
  const deitada = olhando === 'cima' || olhando === 'baixo' // a parede corre em x
  const junta = (l: ItemPlanta[]) => l.reduce<ItemPlanta['caixa']>((a, i) => [Math.min(a[0], i.caixa[0]), Math.min(a[1], i.caixa[1]), Math.max(a[2], i.caixa[2]), Math.max(a[3], i.caixa[3])], [Infinity, Infinity, -Infinity, -Infinity])
  const objetos = itens.filter(i => i.tipo !== 'parede')
  const area = junta(objetos.length ? objetos : itens)
  // traços de parede escolhidos, no sentido da parede: vale o mais curto que abraça os objetos (a face de dentro)
  const [de, ate] = deitada ? [0, 2] : [1, 3], folga = (area[ate] - area[de]) * 0.05
  const faces = itens.filter(i => i.tipo === 'parede' && i.caixa[ate] - i.caixa[de] > 5 * Math.abs(deitada ? i.caixa[3] - i.caixa[1] : i.caixa[2] - i.caixa[0])
    && i.caixa[de] <= area[de] + folga && i.caixa[ate] >= area[ate] - folga).sort((a, b) => a.caixa[ate] - a.caixa[de] - (b.caixa[ate] - b.caixa[de]))
  const limites = faces.length ? faces[0].caixa : junta(itens)
  area[de] = limites[de]; area[ate] = limites[ate]
  const largura = area[ate] - area[de]
  const out: Traco[] = [
    { item: -1, kind: 'rect', pts: [0, 0, largura, 0, largura, peDireito, 0, peDireito], stroke, fill: '#f7f7f7' },
    { item: -1, kind: 'line', pts: [-0.15, 0, largura + 0.15, 0], stroke, fill: null },
  ]
  // do mais longe pro mais perto, pra quem está na frente cobrir
  const ordem = itens.map((it, i) => ({ it, i, ...projetar(it.caixa, olhando, area) }))
    .sort((a, b) => Number(a.it.tipo === 'luminaria') - Number(b.it.tipo === 'luminaria') || b.longe - a.longe || b.u1 - b.u0 - (a.u1 - a.u0))
  for (const { it, i, u0, u1 } of ordem) {
    const w = u1 - u0
    if (it.tipo === 'parede') continue
    if (it.tipo === 'luminaria') { out.push({ item: i, kind: 'rect', pts: [u0, peDireito - 0.03, u1, peDireito - 0.03, u1, peDireito, u0, peDireito], stroke: '#b45309', fill: '#fbbf24' }); continue }
    const m = medidas[i]
    if (!m || !(m.altura > 0) || !(w > 0.005)) continue
    const o = OLHAR[olhando], deFrente = !it.frente || it.frente[0] * o[0] + it.frente[1] * o[1] < -0.7
    const est = it.estante && lerEstante(it.nome)
    if (it.estante && est && deFrente) { // altura 0 na peça = até o teto
      out.push(...desenharEstante(u0, 0, w, est.a ? m.altura : peDireito, it.estante.uni, est, it.estante.cfg, stroke).map(t => ({ ...t, item: i, estante: it.estante!.id })))
      continue
    }
    out.push(...frenteDe(it.tipo === 'desenho' ? '' : it.nome, u0, m.piso, w, m.altura, deFrente, stroke, i))
  }
  return out
}
