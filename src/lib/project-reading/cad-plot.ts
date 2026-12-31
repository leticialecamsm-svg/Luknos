// Plotagem em PDF do laboratório CAD, no padrão das pranchas da Luknos:
// planta (vetor) + legenda + carimbo. Todas as medidas do layout estão em
// pontos numa folha A4 deitada (842 × 595) e escalam juntas nas folhas maiores.
import { PDFDocument, PDFFont, PDFPage, PDFOperator, PDFOperatorNames as Op, StandardFonts, degrees, rgb, moveTo, lineTo, closePath, stroke, fill, setFillingRgbColor, setStrokingRgbColor, setLineWidth, setDashPattern, pushGraphicsState, popGraphicsState, appendBezierCurve, setGraphicsState, setLineCap, LineCapStyle, rectangle, clip, endPath } from 'pdf-lib'
import type { Item } from './cad-legend'
import { describe, qtyLabel } from './cad-legend'
import { safeText, quebrarLinhas } from './cad-text'
import { addSummaryPages } from './cad-summary'
export { safeText }

export const PAPEIS = { A4: [842, 595], A3: [1191, 842], A2: [1684, 1191], A1: [2384, 1684] } as const
export type Papel = keyof typeof PAPEIS
export const ESCALAS = [0, 25, 50, 75, 100, 125, 200] // 0 = ajustar à folha

export interface PlotInfo {
  endereco: string; proprietario: string; escritorio: string; data: string
  pavimento: string /* título da planta; cada folha pode ter o seu */; desenho: string /* não é mais digitado: a numeração sai sozinha */
  subtitulo?: string /* linha fina acima do título no carimbo; sem valor = SUBTITULO; cada folha pode ter a sua */
  observacao?: string /* texto livre no carimbo, abaixo do título; cada folha pode ter o seu */
  dataFixada?: boolean /* a data já saiu num PDF: daí em diante só muda se pedirem */
  papel: Papel; escala: number; legenda: boolean
  ambientes: boolean // escreve nome e área dos ambientes marcados
  area?: [number, number, number, number] // x0, y0, x1, y1 no desenho
  semFontes?: boolean; semCotas?: boolean; legendaCorte?: boolean; soFontes?: boolean // opções da primeira folha (ver Folha)
  extras?: Folha[] // outras folhas do mesmo PDF, cada uma com seu recorte
  cores: Cores
  zoom?: number // tamanho da planta em relação ao ajuste (só com escala livre)
  desloc?: [number, number] // posição da planta na folha, em pontos de A4
  giro?: Giro // planta girada no papel (graus, sentido horário)
  semMetragem?: boolean // legenda e resumo sem a metragem dos perfis
  resumo?: boolean // acrescenta a página de resumo para o orçamentista
  legendaPos?: 'baixo' | 'lado' // onde fica a legenda (padrão: embaixo)
  luz?: boolean // imprimir o facho de luz das luminárias
  rotulos?: boolean // nome e potência ao lado de cada luminária
  notaFontes?: Record<string, string> // onde alocar as fontes, por folha (pavimento); sem texto = padrão
  anexo?: { id: string; label: string; cliente?: string; etapa: string } // solicitação onde o PDF é anexado
}
/** Opções que cada página do PDF decide por conta própria. */
const POR_PAGINA = ['soFontes', 'semFontes', 'semCotas', 'legendaCorte', 'legenda', 'legendaPos', 'ambientes', 'luz', 'rotulos', 'cores', 'notaFontes', 'pavimento', 'observacao', 'subtitulo'] as const
type OpcoesPagina = Partial<Pick<PlotInfo, (typeof POR_PAGINA)[number]>>
/** Uma página da planta no PDF: um recorte com suas próprias opções. */
export interface Folha extends OpcoesPagina {
  area: [number, number, number, number]
  zoom?: number; desloc?: [number, number]; giro?: Giro
}
const opcoes = (o: OpcoesPagina): OpcoesPagina => Object.fromEntries(POR_PAGINA.filter(k => o[k] !== undefined).map(k => [k, o[k]]))
/**
 * As páginas do PDF, já com todas as opções resolvidas: a primeira usa os campos
 * de sempre; as outras ficam em `extras` (o que não definirem vem da primeira).
 */
export function folhasDe(info: PlotInfo): Folha[] {
  if (!info.area) return []
  const base = opcoes(info)
  return [
    { ...base, area: info.area, zoom: info.zoom, desloc: info.desloc, giro: info.giro },
    // semFontes/semCotas/legendaCorte nunca são herdados: são a "cara" de cada página
    ...(info.extras ?? []).map(x => ({ ...base, soFontes: false, semFontes: false, semCotas: false, legendaCorte: false, ...x })),
  ]
}
/** O PlotInfo "enxergando" só esta página (área, posição e opções dela). */
export const infoDaFolha = (info: PlotInfo, f: Folha): PlotInfo => ({ ...info, ...opcoes(f), area: f.area, zoom: f.zoom, desloc: f.desloc, giro: f.giro, soFontes: f.soFontes, semFontes: f.semFontes, semCotas: f.semCotas, legendaCorte: f.legendaCorte })
export type Cores = 'ajustadas' | 'originais' | 'pb'
export type Giro = 0 | 90 | 180 | 270
export const SUBTITULO = 'Alocação de pontos luminotécnicos'
/** Poppins (a fonte do sistema) pro PDF; o fontkit vem de quem chama, pra esta biblioteca não depender dele. */
export interface FontesPdf { fontkit: Parameters<PDFDocument['registerFontkit']>[0]; normal: ArrayBuffer | Uint8Array; bold: ArrayBuffer | Uint8Array }
export async function fontesDoPdf(doc: PDFDocument, f?: FontesPdf | null) {
  if (f) try {
    doc.registerFontkit(f.fontkit)
    return { normal: await doc.embedFont(f.normal, { subset: true }), bold: await doc.embedFont(f.bold, { subset: true }) }
  } catch { /* fonte com problema: sai na padrão */ }
  return { normal: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) }
}
export const NOTA_FONTES = 'Alocar fontes nas respectivas luminárias'
export const notaFontes = (i: Pick<PlotInfo, 'notaFontes' | 'pavimento'>) => i.notaFontes?.[i.pavimento] ?? NOTA_FONTES
export const plotPadrao = (): PlotInfo => ({
  endereco: '', proprietario: '', escritorio: '', data: new Date().toLocaleDateString('pt-BR'),
  pavimento: 'TÉRREO', desenho: '01/01', papel: 'A4', escala: 0, legenda: true, ambientes: true, cores: 'ajustadas', dataFixada: false,
})

/** "01/02": número da folha e total, pro carimbo. */
export const numeroDoDesenho = (i: number, n: number) => `${String(i + 1).padStart(2, '0')}/${String(n).padStart(2, '0')}`

const EMPRESA = ['Av. Menino Marcelo, 7737A - Serraria', 'Maceió - AL, 57046-000', '82 9117-9279 | comercial@luknoseletrica.com.br']
export const OBSERVACOES = [
  'Todas as cotas e posições dos pontos de iluminação deverão ser conferidas em obra antes do início da execução.',
  'As alturas indicadas em projeto deverão considerar o nível do piso acabado.',
  'Conferir as dimensões e condições do forro antes da instalação de luminárias embutidas, garantindo espaço suficiente para acomodação dos equipamentos.',
  'Verificar a compatibilidade entre as luminárias especificadas e os sistemas construtivos de forros, sancas, marcenarias e revestimentos.',
  'A infraestrutura elétrica deverá atender à potência e à quantidade de equipamentos previstas no projeto.',
  'Nos pontos destinados à instalação de arandelas, pendentes e luminárias decorativas, respeitar as posições e alturas indicadas em planta.',
  'As luminárias embutidas deverão possuir espaço adequado para instalação, ventilação e manutenção, conforme orientação do fabricante.',
  'Para iluminação integrada à marcenaria, prever antecipadamente os espaços destinados aos perfis, fitas de LED, cabeamentos e respectivos drivers.',
  'A instalação de fitas de LED deverá considerar o dimensionamento correto das fontes de alimentação, de acordo com a potência total e o comprimento utilizado.',
  'Prever acesso para manutenção e substituição de fontes, drivers e demais componentes elétricos, evitando instalações inacessíveis.',
  'Conferir as especificações técnicas, dimensões, acabamentos e temperaturas de cor dos produtos antes da aquisição e instalação.',
  'Qualquer alteração de posicionamento, modelo ou especificação dos equipamentos deverá ser previamente compatibilizada com o projeto luminotécnico.',
  'Em caso de divergências entre as condições encontradas em obra e as informações apresentadas em projeto, consultar a equipe responsável antes da execução.',
  'Os circuitos, dispositivos de proteção, condutores e conexões deverão ser dimensionados e executados por profissional habilitado, em conformidade com as normas técnicas aplicáveis.',
  'A instalação de todos os equipamentos deverá seguir rigorosamente as recomendações dos fabricantes e ser realizada por profissionais qualificados.',
]

const FRAME = { x0: 56.4, x1: 813.4, y0: 28.2, banda: 472.8, y1: 566 }
const MM_POR_PT = 25.4 / 72
const LEG_COLS = [['Símbolo', 28], ['Descrição', 94], ['Instalação', 36], ['Quantidade', 46], ['Lâmp./Fita', 38], ['Temp.', 28], ['Ambientes', 90]] as const
const LEG_W = LEG_COLS.reduce((s, c) => s + c[1], 0)
// legenda na lateral direita: símbolo, descrição (com os detalhes embaixo) e quantidade
const LADO_COLS = [['Símbolo', 28], ['Descrição', 128], ['Qtd.', 34]] as const
export const LADO_W = LADO_COLS.reduce((s, c) => s + c[1], 0)

/** Divisão da folha e escala da planta (medidas em pontos de A4). */
export function plotLayout(info: Pick<PlotInfo, 'papel' | 'escala' | 'legenda' | 'zoom' | 'giro' | 'legendaPos'>, nItens: number, area: [number, number, number, number], unitToMeters: number) {
  const [W, H] = PAPEIS[info.papel]
  const f = W / 842
  const lateral = info.legenda && nItens > 0 && info.legendaPos === 'lado'
  const linhas = info.legenda && !lateral ? nItens : 0
  const tabelas = linhas > 7 ? 2 : linhas > 0 ? 1 : 0
  const porTabela = tabelas ? Math.ceil(linhas / tabelas) : 0
  const rowH = porTabela ? Math.min(9.5, 130 / porTabela) : 0
  const legendaH = porTabela ? 12 + 9 + porTabela * rowH : 0
  const legendaTop = FRAME.banda - 5 - legendaH
  // a planta ocupa do topo da moldura até o título da planta (26 pt) acima da legenda
  // com a legenda ao lado, a planta usa a altura toda (o título vai pro pé da coluna da direita)
  const regiao = lateral
    ? { x: FRAME.x0 + 2, y: FRAME.y0 + 2, w: FRAME.x1 - FRAME.x0 - LADO_W - 14, h: FRAME.banda - FRAME.y0 - 4 }
    : { x: FRAME.x0 + 2, y: FRAME.y0 + 2, w: FRAME.x1 - FRAME.x0 - 4, h: (legendaH ? legendaTop : FRAME.banda) - FRAME.y0 - 30 }
  // girada de lado, a largura da área ocupa a altura da folha e vice-versa
  const deLado = (info.giro ?? 0) % 180 !== 0
  const larg = Math.max(1e-9, area[2] - area[0]), alt = Math.max(1e-9, area[3] - area[1])
  const aw = deLado ? alt : larg, ah = deLado ? larg : alt
  // pontos (na folha final) por unidade do desenho
  const ajuste = Math.min((regiao.w * f) / aw, (regiao.h * f) / ah)
  const ptPorUnidade = info.escala ? (unitToMeters * 1000) / (info.escala * MM_POR_PT) : ajuste * (info.zoom ?? 1)
  const denom = (unitToMeters * 1000) / (ptPorUnidade * MM_POR_PT)
  return {
    W, H, f, lateral, regiao, tabelas, porTabela, rowH, legendaTop, ptPorUnidade, denom,
    aw, ah, // largura e altura da área como saem no papel (unidades do desenho)
    cabe: !info.escala || ptPorUnidade <= ajuste * 1.001,
    rotuloEscala: info.escala ? `1/${info.escala}` : `ajustada (~1/${Math.round(denom)})`,
  }
}

/** Quebra uma lista separada por vírgulas em até duas linhas. */
export function duasLinhas(t: string, cabe: (s: string) => boolean): string[] {
  if (cabe(t)) return [t]
  const partes = t.split(', ')
  if (partes.length < 2) return [t]
  let corte = 1
  while (corte < partes.length - 1 && cabe(partes.slice(0, corte + 1).join(', ') + ',')) corte++
  return [partes.slice(0, corte).join(', ') + ',', partes.slice(corte).join(', ')]
}

// ── Contexto "canvas" que escreve no PDF ─────────────────────────────────────
type RGB = [number, number, number]
export function parseColor(c: string): RGB {
  let m = /^#([0-9a-f]{6})$/i.exec(c)
  if (m) { const n = parseInt(m[1], 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] }
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c)
  if (m) return [parseInt(m[1], 16) / 15, parseInt(m[2], 16) / 15, parseInt(m[3], 16) / 15]
  const h = /^hsl\(\s*([\d.]+),\s*([\d.]+)%,\s*([\d.]+)%/.exec(c)
  if (h) {
    const hue = Number(h[1]) / 360, s = Number(h[2]) / 100, l = Number(h[3]) / 100
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q
    const ch = (t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p }
    return [ch(hue + 1 / 3), ch(hue), ch(hue - 1 / 3)]
  }
  const r = /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/.exec(c)
  return r ? [Number(r[1]) / 255, Number(r[2]) / 255, Number(r[3]) / 255] : [0, 0, 0]
}
/** Degradê da tela (createLinearGradient / createRadialGradient) guardado pra ser aproximado em faixas no PDF. */
export interface PdfGrad { kind: 'l' | 'r'; a: [number, number, number, number]; stops: { t: number; c: RGB; a: number }[]; addColorStop(t: number, c: string): void }
const alfaDe = (c: string) => { const m = /^rgba\(\s*\d+,\s*\d+,\s*\d+,\s*([\d.]+)/.exec(c); return m ? Number(m[1]) : 1 }
const lumOf = ([r, g, b]: RGB) => 0.299 * r + 0.587 * g + 0.114 * b
const escurecer = (c: RGB, ate: number): RGB => { const k = Math.min(1, ate / (lumOf(c) || 1)); return [c[0] * k, c[1] * k, c[2] * k] }
/**
 * Cor de linhas e textos no papel. Cinzas claros (feitos pro fundo escuro) viram
 * preto; em "ajustadas", cores claras como amarelo e ciano escurecem sem mudar
 * de tom; "pb" imprime tudo em preto.
 */
export function ink(c: RGB, modo: Cores = 'ajustadas'): RGB {
  if (modo === 'pb') return [0.08, 0.08, 0.08]
  const [r, g, b] = c
  if (Math.max(r, g, b) - Math.min(r, g, b) < 0.14 && lumOf(c) > 0.6) return [0.08, 0.08, 0.08]
  return modo === 'ajustadas' ? escurecer(c, 0.46) : c
}
/** Cor de preenchimento no papel (só os tons claros demais ganham corpo). */
export function paper(c: RGB, modo: Cores = 'ajustadas'): RGB {
  if (modo === 'pb') { const l = lumOf(c); return [l, l, l] }
  if (modo === 'originais') return c
  const colorido = Math.max(...c) - Math.min(...c) > 0.14
  return colorido && lumOf(c) > 0.72 ? escurecer(c, 0.72) : c
}

type M = [number, number, number, number, number, number]

export class PdfCanvas {
  fillStyle: string | PdfGrad = '#000000'; strokeStyle = '#000000'; lineWidth = 1; lineCap = 'round'; globalAlpha = 1
  font = '10px sans-serif'; textAlign: string = 'start'; textBaseline: string = 'alphabetic'
  private m: M = [1, 0, 0, 1, 0, 0]
  private stack: any[] = []
  private clipDepth = 0 // recortes por caminho abertos (cada um é um q no PDF, fechado no restore)
  private path: PDFOperator[] = []
  private ops: PDFOperator[] = []
  private dash: number[] = []
  private alphas = new Map<number, any>()
  // lineScale: espessuras pensadas pra tela ficam finas no papel
  constructor(private doc: PDFDocument, private page: PDFPage, private fonts: { normal: PDFFont; bold: PDFFont }, private ox: number, private oy: number, private lineScale: number, private cores: Cores = 'ajustadas') {}

  private pt(x: number, y: number): [number, number] {
    const [a, b, c, d, e, f] = this.m
    return [this.ox + a * x + c * y + e, this.page.getHeight() - (this.oy + b * x + d * y + f)]
  }
  // listas grandes (um traçado pode ter centenas de milhares de operações) vão em blocos
  push(...ops: PDFOperator[]) { this.pushList(ops) }
  private pushList(ops: PDFOperator[]) { for (let i = 0; i < ops.length; i++) this.ops.push(ops[i]); if (this.ops.length > 4000) this.flush() }
  flush() { for (let i = 0; i < this.ops.length; i += 4000) this.page.pushOperators(...this.ops.slice(i, i + 4000)); this.ops = [] }
  clipRect(x: number, y: number, w: number, h: number) { const H = this.page.getHeight(); this.push(pushGraphicsState(), rectangle(x, H - y - h, w, h), clip(), endPath()) }
  endClip() { this.push(popGraphicsState()); this.flush() }

  save() { this.stack.push({ cd: this.clipDepth, m: [...this.m] as M, f: this.fillStyle, s: this.strokeStyle, w: this.lineWidth, a: this.globalAlpha, font: this.font, ta: this.textAlign, tb: this.textBaseline }) }
  restore() { const s = this.stack.pop(); if (!s) return; while (this.clipDepth > s.cd) { this.push(popGraphicsState()); this.clipDepth-- } this.m = s.m; this.fillStyle = s.f; this.strokeStyle = s.s; this.lineWidth = s.w; this.globalAlpha = s.a; this.font = s.font; this.textAlign = s.ta; this.textBaseline = s.tb }
  setTransform() { this.m = [1, 0, 0, 1, 0, 0] }
  translate(x: number, y: number) { const [a, b, c, d, e, f] = this.m; this.m = [a, b, c, d, a * x + c * y + e, b * x + d * y + f] }
  rotate(r: number) { const [a, b, c, d, e, f] = this.m, cos = Math.cos(r), sin = Math.sin(r); this.m = [a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f] }
  setLineDash(d: number[]) { this.dash = d }
  beginPath() { this.path = [] }
  moveTo(x: number, y: number) { this.path.push(moveTo(...this.pt(x, y))) }
  lineTo(x: number, y: number) { this.path.push(this.path.length ? lineTo(...this.pt(x, y)) : moveTo(...this.pt(x, y))) }
  closePath() { this.path.push(closePath()) }
  bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number) {
    if (!this.path.length) this.moveTo(x1, y1)
    this.path.push(appendBezierCurve(...this.pt(x1, y1), ...this.pt(x2, y2), ...this.pt(x, y)))
  }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): PdfGrad { return this.novoGrad('l', [x0, y0, x1, y1]) }
  createRadialGradient(x0: number, y0: number, _r0: number, _x1: number, _y1: number, r1: number): PdfGrad { return this.novoGrad('r', [x0, y0, 0, r1]) }
  private novoGrad(kind: 'l' | 'r', a: [number, number, number, number]): PdfGrad {
    const g: PdfGrad = { kind, a, stops: [], addColorStop(t, c) { g.stops.push({ t, c: parseColor(c), a: alfaDe(c) }); g.stops.sort((p, q) => p.t - q.t) } }
    return g
  }
  private amostra(g: PdfGrad, t: number): { c: RGB; a: number } {
    const st = g.stops; if (!st.length) return { c: [0, 0, 0], a: 0 }
    if (t <= st[0].t) return { c: st[0].c, a: st[0].a }
    for (let i = 1; i < st.length; i++) if (t <= st[i].t) {
      const p = st[i - 1], q = st[i], k = q.t === p.t ? 0 : (t - p.t) / (q.t - p.t)
      return { c: [p.c[0] + (q.c[0] - p.c[0]) * k, p.c[1] + (q.c[1] - p.c[1]) * k, p.c[2] + (q.c[2] - p.c[2]) * k], a: p.a + (q.a - p.a) * k }
    }
    const u = st[st.length - 1]; return { c: u.c, a: u.a }
  }
  /** Preenche o caminho atual com um degradê, em faixas (anéis no radial, tiras no linear). */
  private fillGrad(g: PdfGrad) {
    const N = 28, base = this.path, H = this.page.getHeight()
    const pintar = (c: RGB, a: number, caminho: PDFOperator[], regra?: string) => {
      if (a < 0.004) return
      const [r, gg, b] = paper(c, this.cores)
      this.push(pushGraphicsState(), this.alpha(a * this.globalAlpha), setFillingRgbColor(r, gg, b))
      this.pushList(caminho); this.push(regra === 'evenodd' ? PDFOperator.of(Op.FillEvenOdd) : fill(), popGraphicsState())
    }
    if (g.kind === 'r') {
      const [cx, cy, , R] = g.a
      for (let i = 0; i < N; i++) {
        const r0 = (R * i) / N, r1 = (R * (i + 1)) / N, { c, a } = this.amostra(g, (i + 0.5) / N)
        this.path = []; this.arc(cx, cy, r1, 0, Math.PI * 2); if (r0 > 0) this.arc(cx, cy, r0, 0, Math.PI * 2)
        const caminho = this.path; this.path = []; pintar(c, a, caminho, 'evenodd')
      }
    } else {
      const [x0, y0, x1, y1] = g.a, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, E = 1e5
      for (let i = 0; i < N; i++) {
        const t0 = i / N, t1 = (i + 1) / N, { c, a } = this.amostra(g, (i + 0.5) / N)
        const P = (t: number, s: number): [number, number] => this.pt(x0 + dx * t + nx * s, y0 + dy * t + ny * s)
        const [p1, p2, p3, p4] = [P(t0 - (i === 0 ? 1e3 : 0), -E), P(t1 + (i === N - 1 ? 1e3 : 0), -E), P(t1 + (i === N - 1 ? 1e3 : 0), E), P(t0 - (i === 0 ? 1e3 : 0), E)]
        this.push(pushGraphicsState(), moveTo(...p1), lineTo(...p2), lineTo(...p3), lineTo(...p4), closePath(), clip(), endPath())
        this.path = base; pintar(c, a, base); this.path = base
        this.push(popGraphicsState())
      }
    }
    this.path = base; void H
  }
  clip() { if (!this.path.length) return; this.push(pushGraphicsState()); this.pushList(this.path); this.push(clip(), endPath()); this.clipDepth++ }
  rect(x: number, y: number, w: number, h: number) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath() }
  arc(x: number, y: number, r: number, a0: number, a1: number) {
    const n = 48
    for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; const px = x + r * Math.cos(a), py = y + r * Math.sin(a); if (i === 0) this.moveTo(px, py); else this.lineTo(px, py) }
  }
  private alpha(a: number) {
    const k = Math.round(a * 100) / 100
    let name = this.alphas.get(k)
    if (!name) { name = this.page.node.newExtGState('GS', this.doc.context.obj({ Type: 'ExtGState', ca: k, CA: k })); this.alphas.set(k, name) }
    return setGraphicsState(name)
  }
  stroke() {
    if (!this.path.length) return
    const [r, g, b] = ink(parseColor(this.strokeStyle), this.cores)
    this.push(pushGraphicsState(), this.alpha(this.globalAlpha), setStrokingRgbColor(r, g, b), setLineWidth(Math.max(0.1, this.lineWidth * this.lineScale)), setLineCap(LineCapStyle.Round), setDashPattern(this.dash.map(v => v * this.lineScale * 1.4), 0))
    this.pushList(this.path)
    this.push(stroke(), popGraphicsState())
  }
  fill(rule?: string) {
    if (!this.path.length) return
    if (typeof this.fillStyle === 'object') { this.fillGrad(this.fillStyle); return }
    const [r, g, b] = paper(parseColor(this.fillStyle), this.cores)
    this.push(pushGraphicsState(), this.alpha(this.globalAlpha), setFillingRgbColor(r, g, b))
    this.pushList(this.path)
    this.push(rule === 'evenodd' ? PDFOperator.of(Op.FillEvenOdd) : fill(), popGraphicsState())
  }
  fillRect(x: number, y: number, w: number, h: number) { const p = this.path; this.path = []; this.rect(x, y, w, h); this.fill(); this.path = p }
  strokeRect(x: number, y: number, w: number, h: number) { const p = this.path; this.path = []; this.rect(x, y, w, h); this.stroke(); this.path = p }
  strokeText() { /* o halo de leitura da tela não é usado no papel */ }
  private fontInfo() { const size = parseFloat(/([\d.]+)px/.exec(this.font)?.[1] ?? '10'); return { size, font: /bold/.test(this.font) ? this.fonts.bold : this.fonts.normal } }
  measureText(t: string) { const { size, font } = this.fontInfo(); return { width: font.widthOfTextAtSize(safeText(t), size) } }
  fillText(t: string, x: number, y: number) {
    const text = safeText(t)
    const { size, font } = this.fontInfo()
    if (!(size > 0.2) || !text) return
    const w = font.widthOfTextAtSize(text, size)
    const dx = this.textAlign === 'center' ? -w / 2 : this.textAlign === 'right' ? -w : 0
    const dy = this.textBaseline === 'middle' ? size * 0.35 : this.textBaseline === 'top' ? size * 0.76 : this.textBaseline === 'bottom' ? -size * 0.2 : 0
    const [px, py] = this.pt(x + dx, y + dy)
    const [r, g, b] = ink(parseColor(this.fillStyle as string), this.cores)
    this.flush()
    this.page.drawText(text, { x: px, y: py, size, font, color: rgb(r, g, b), opacity: this.globalAlpha, rotate: degrees((-Math.atan2(this.m[1], this.m[0]) * 180) / Math.PI) })
  }
}

/**
 * Encolhe a área marcada até o que existe de desenho dentro dela (com uma folga),
 * pra planta ocupar o máximo da folha.
 */
export function trimArea(area: [number, number, number, number], boxes: Iterable<[number, number, number, number]>): [number, number, number, number] {
  const [ax0, ay0, ax1, ay1] = area
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [a, b, c, d] of Array.from(boxes)) {
    if (c < ax0 || a > ax1 || d < ay0 || b > ay1) continue
    x0 = Math.min(x0, Math.max(a, ax0)); y0 = Math.min(y0, Math.max(b, ay0))
    x1 = Math.max(x1, Math.min(c, ax1)); y1 = Math.max(y1, Math.min(d, ay1))
  }
  if (!(x1 > x0) || !(y1 > y0)) return area
  const m = Math.max(x1 - x0, y1 - y0) * 0.012
  return [Math.max(ax0, x0 - m), Math.max(ay0, y0 - m), Math.min(ax1, x1 + m), Math.min(ay1, y1 + m)]
}

// ── Montagem da prancha ──────────────────────────────────────────────────────
export interface PlotInput {
  info: PlotInfo
  area: [number, number, number, number]
  unitToMeters: number
  items: Item[]
  logo: ArrayBuffer | Uint8Array | null
  fontes?: FontesPdf | null
  temCotas?: boolean // a planta tem cotas: a prancha avisa que estão em metros
  /** Desenha a planta num "canvas" de w×h com `scale` pontos por unidade, centrado em (cx, cy). */
  drawPlan: (ctx: CanvasRenderingContext2D, view: { cx: number; cy: number; scale: number }, w: number, h: number, giro: number, folha: Folha) => void
  /** Itens da legenda de uma folha (sem isso, todos os itens do projeto, menos as fontes nas folhas sem fontes). */
  itensDaFolha?: (f: Folha) => Item[]
  /** Desenha o símbolo do item numa célula centrada em (x, y), em pontos a partir do canto superior esquerdo da folha. */
  drawSymbol: (ctx: CanvasRenderingContext2D, item: Item, x: number, y: number, w: number, h: number) => void
}

export async function buildPlotPdf(p: PlotInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const fonts = await fontesDoPdf(doc, p.fontes)
  doc.setTitle(`Planta de iluminação - ${p.info.proprietario || p.info.pavimento}`)
  const logo = p.logo ? await doc.embedPng(p.logo) : null
  const folhas = folhasDe({ ...p.info, area: p.area, extras: p.info.extras })
  for (let i = 0; i < folhas.length; i++) {
    const folha = folhas[i]
    const itens = p.itensDaFolha ? p.itensDaFolha(folha) : folha.semFontes ? p.items.filter(i => i.kind !== 'fonte') : p.items
    await desenharFolha(doc, fonts, p, folha, itens, logo, numeroDoDesenho(i, folhas.length))
  }
  doc.setSubject(`plantas:${folhas.length}`) // ao juntar vários desenhos, a numeração é refeita no conjunto
  if (p.info.resumo) await addSummaryPages(doc, p.info, p.items)
  return doc.save()
}

async function desenharFolha(doc: PDFDocument, fonts: { normal: PDFFont; bold: PDFFont }, p: PlotInput, folha: Folha, items: Item[], logo: Awaited<ReturnType<PDFDocument['embedPng']>> | null, numero: string) {
  const info = infoDaFolha(p.info, folha), area0 = folha.area
  const L = plotLayout(info, items.length, area0, p.unitToMeters)
  const { f } = L
  const page = doc.addPage([L.W, L.H])
  const H = L.H

  // planta, recortada na região
  // só a área marcada vai pro papel, centralizada no espaço da planta
  const area = { w: L.regiao.w * f, h: L.regiao.h * f }
  const cw = Math.min(area.w, L.aw * L.ptPorUnidade), ch = Math.min(area.h, L.ah * L.ptPorUnidade)
  // posição escolhida na prévia: planta menor que o espaço anda pela folha; maior, desliza dentro dele
  const [dx, dy] = (info.desloc ?? [0, 0]).map(v => v * f)
  const folgaX = (area.w - cw) / 2, folgaY = (area.h - ch) / 2
  const entre = (v: number, m: number) => Math.max(-m, Math.min(m, v))
  const R = { x: L.regiao.x * f + folgaX + entre(dx, folgaX), y: L.regiao.y * f + folgaY + entre(dy, folgaY), w: cw, h: ch }
  const sobraX = Math.max(0, (L.aw * L.ptPorUnidade - cw) / 2), sobraY = Math.max(0, (L.ah * L.ptPorUnidade - ch) / 2)
  // o deslize é medido na folha; desfaz o giro pra saber pra onde vai a vista no desenho
  const rad = ((info.giro ?? 0) * Math.PI) / 180, cos = Math.round(Math.cos(rad)), sin = Math.round(Math.sin(rad))
  const px = entre(dx, sobraX), py = entre(dy, sobraY)
  const centro = {
    cx: (area0[0] + area0[2]) / 2 - (cos * px + sin * py) / L.ptPorUnidade,
    cy: (area0[1] + area0[3]) / 2 + (-sin * px + cos * py) / L.ptPorUnidade,
  }
  const plan = new PdfCanvas(doc, page, fonts, R.x, R.y, 0.28 * f, info.cores)
  plan.clipRect(R.x, R.y, R.w, R.h)
  // a planta é desenhada "em pé" num quadro que depois é girado pra dentro da região
  const giro = info.giro ?? 0, deLado = giro % 180 !== 0
  plan.save()
  if (giro === 90) plan.translate(R.w, 0)
  else if (giro === 180) plan.translate(R.w, R.h)
  else if (giro === 270) plan.translate(0, R.h)
  plan.rotate(rad)
  p.drawPlan(plan as unknown as CanvasRenderingContext2D, { ...centro, scale: L.ptPorUnidade }, deLado ? R.h : R.w, deLado ? R.w : R.h, giro, folha)
  plan.restore()
  plan.endClip()

  // helpers em coordenadas de A4 (origem no topo), escaladas por f
  const line = (x0: number, y0: number, x1: number, y1: number, width = 0.4) => page.drawLine({ start: { x: x0 * f, y: H - y0 * f }, end: { x: x1 * f, y: H - y1 * f }, thickness: width * f, color: rgb(0.25, 0.25, 0.25) })
  const box = (x: number, y: number, w: number, h: number, gray: number) => page.drawRectangle({ x: x * f, y: H - (y + h) * f, width: w * f, height: h * f, color: rgb(gray, gray, gray) })
  const text = (t: string, x: number, y: number, size: number, o: { bold?: boolean; align?: 'left' | 'center' | 'right'; max?: number; color?: RGB } = {}) => {
    const font = o.bold ? fonts.bold : fonts.normal
    const s = safeText(t)
    let sz = size
    if (o.max) { const w = font.widthOfTextAtSize(s, sz); if (w > o.max) sz = (sz * o.max) / w }
    const w = font.widthOfTextAtSize(s, sz)
    const x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x
    const c = o.color ?? [0.05, 0.05, 0.05]
    page.drawText(s, { x: x0 * f, y: H - y * f, size: sz * f, font, color: rgb(...c) })
  }

  // título da planta (à direita, abaixo do desenho)
  const baseTit = L.lateral ? FRAME.banda - 22 : L.regiao.y + L.regiao.h + 8
  text('PLANTA DE LUMINÁRIAS', FRAME.x1 - 6, baseTit, 6.5, { align: 'right' })
  const variante = [folha.soFontes && 'FONTES E ALIMENTAÇÃO', folha.semFontes && 'SEM FONTES', folha.semCotas && !folha.soFontes && 'SEM COTAS'].filter(Boolean).join(' · ')
  text(`PLANTA BAIXA - ${info.pavimento.toUpperCase()}${variante ? ` (${variante})` : ''}`, FRAME.x1 - 6, baseTit + 8, 6.5, { align: 'right' })
  // "ajustada" não aparece; as cotas saem sem o "m", então a unidade vai escrita aqui
  const rodape = [info.escala ? `ESCALA ${L.rotuloEscala}` : '', p.temCotas && !folha.semCotas ? 'COTAS EM METROS' : ''].filter(Boolean).join(' · ')
  if (rodape) text(rodape, FRAME.x1 - 6, baseTit + 16, 5.5, { align: 'right' })

  // aviso fixo das fontes: à esquerda, na altura do título da planta (editável por folha)
  if (items.some(i => i.kind === 'fonte')) {
    notaFontes(info).split('\n').map(l => l.trim()).filter(Boolean).slice(0, 3)
      .forEach((l, i) => text(l, FRAME.x0 + 8, baseTit + i * 8, 6.5, { bold: true, max: L.lateral ? L.regiao.w - 130 : 560 }))
  }

  // legenda
  if (L.tabelas) {
    const top = L.legendaTop
    for (let t = 0; t < L.tabelas; t++) {
      const x = FRAME.x0 + 8 + t * (LEG_W + 10)
      const linhas = items.slice(t * L.porTabela, (t + 1) * L.porTabela)
      if (!linhas.length) continue
      if (t === 0) text(`LEGENDA ${info.pavimento.toUpperCase()}`, x, top + 8, 7)
      const y0 = top + 12, headH = 9, h = headH + linhas.length * L.rowH
      box(x, y0, LEG_W, h, 1)
      for (let r = 0; r <= linhas.length; r++) line(x, y0 + headH + r * L.rowH, x + LEG_W, y0 + headH + r * L.rowH, 0.25)
      line(x, y0, x + LEG_W, y0, 0.25)
      let cx = x
      for (const [nome, w] of LEG_COLS) { line(cx, y0, cx, y0 + h, 0.25); text(nome, cx + w / 2, y0 + 6, 3.8, { align: 'center' }); cx += w }
      line(cx, y0, cx, y0 + h, 0.25)
      const sym = new PdfCanvas(doc, page, fonts, 0, 0, 0.28 * f, info.cores)
      linhas.forEach((it, r) => {
        const my = y0 + headH + r * L.rowH + L.rowH / 2
        const size = Math.min(3.6, L.rowH * 0.45)
        const cells = [describe(it), it.mounting || '-', qtyLabel(it), it.power || '-', it.light || '-']
        let c = x + LEG_COLS[0][1]
        cells.forEach((v, i) => {
          const w = LEG_COLS[i + 1][1]
          // perfil: o modelo da fita vai na segunda linha da descrição
          const linhas2 = i === 0 && it.tapeModel ? [v, `Fita: ${it.tapeModel}`] : [v]
          linhas2.forEach((l, k) => text(l, c + w / 2, my + size * 0.36 + (k - (linhas2.length - 1) / 2) * size * 1.05, size, { align: 'center', max: w - 3 }))
          c += w
        })
        // ambientes: lista longa quebra em duas linhas
        const wA = LEG_COLS[LEG_COLS.length - 1][1]
        const linhasAmb = duasLinhas(it.rooms || '-', t => fonts.normal.widthOfTextAtSize(safeText(t), size) <= wA - 3)
        linhasAmb.forEach((l, i) => text(l, c + wA / 2, my + size * 0.36 + (i - (linhasAmb.length - 1) / 2) * size * 1.05, size, { align: 'center', max: wA - 3 }))
        p.drawSymbol(sym as unknown as CanvasRenderingContext2D, it, (x + LEG_COLS[0][1] / 2) * f, my * f, (LEG_COLS[0][1] - 6) * f, (L.rowH * 0.75) * f)
      })
      sym.flush()
    }
  }

  // legenda na lateral direita: cada item numa linha com os detalhes empilhados
  if (L.lateral) {
    const x = FRAME.x1 - LADO_W - 6, topo = FRAME.y0 + 8, headH = 9
    const disponivel = baseTit - 12 - (topo + 12 + headH)
    const montar = (k: number) => items.map(it => {
      const bloco = (t: string, size: number, bold = false, gray = 0.05) =>
        quebrarLinhas(t, v => (bold ? fonts.bold : fonts.normal).widthOfTextAtSize(v, size * k), LADO_COLS[1][1] - 6).map(l => ({ l, size: size * k, bold, gray }))
      const linhas = [
        ...bloco(describe(it), 4.8, true),
        ...(it.tapeModel ? bloco(`Fita: ${it.tapeModel}`, 4.2) : []),
        ...([it.mounting, it.power, it.light].some(Boolean) ? bloco([it.mounting, it.power, it.light].filter(Boolean).join(' · '), 4.2) : []),
        ...(it.rooms ? bloco(it.rooms, 3.9, false, 0.35) : []),
      ]
      const texto = linhas.reduce((s, l) => s + l.size * 1.2, 0)
      return { it, linhas, texto, alto: Math.max(texto + 5 * k, 17 * k) }
    })
    // muitos itens: a letra diminui até a tabela caber na folha
    let k = 1, rows = montar(k)
    for (let n = 0; n < 8 && rows.reduce((s, r) => s + r.alto, 0) > disponivel; n++) {
      k *= Math.min(0.95, disponivel / rows.reduce((s, r) => s + r.alto, 0))
      rows = montar(k)
    }
    const h = headH + rows.reduce((s, r) => s + r.alto, 0)
    text(`LEGENDA ${info.pavimento.toUpperCase()}`, x, topo + 8, 7, { max: LADO_W })
    const y0 = topo + 12
    box(x, y0, LADO_W, h, 1)
    line(x, y0, x + LADO_W, y0, 0.25); line(x, y0 + headH, x + LADO_W, y0 + headH, 0.25)
    let cx = x
    for (const [nome, w] of LADO_COLS) { line(cx, y0, cx, y0 + h, 0.25); text(nome, cx + w / 2, y0 + 6, 3.8, { align: 'center' }); cx += w }
    line(cx, y0, cx, y0 + h, 0.25)
    const sym = new PdfCanvas(doc, page, fonts, 0, 0, 0.28 * f, info.cores)
    let y = y0 + headH
    for (const r of rows) {
      const my = y + r.alto / 2
      let ty = my - r.texto / 2
      for (const l of r.linhas) { text(l.l, x + LADO_COLS[0][1] + 3, ty + l.size * 0.95, l.size, { bold: l.bold, color: [l.gray, l.gray, l.gray] }); ty += l.size * 1.2 }
      // metragem: "3,50 m" em cima e as peças embaixo
      const [qtd, pecas] = qtyLabel(r.it).split(' (')
      const wq = LADO_COLS[2][1], qx = x + LADO_W - wq / 2
      text(qtd, qx, my + (pecas ? -0.6 : 1.7) * k, 4.8 * k, { align: 'center', bold: true, max: wq - 3 })
      if (pecas) text(`(${pecas}`, qx, my + 4.8 * k, 3.8 * k, { align: 'center', max: wq - 3 })
      p.drawSymbol(sym as unknown as CanvasRenderingContext2D, r.it, (x + LADO_COLS[0][1] / 2) * f, my * f, (LADO_COLS[0][1] - 6) * f, Math.min(r.alto * 0.7, 18 * k) * f)
      y += r.alto
      line(x, y, x + LADO_W, y, 0.25)
    }
    sym.flush()
  }

  // moldura e carimbo
  const { x0, x1, y0, banda, y1 } = FRAME
  box(x0, banda, x1 - x0, y1 - banda, 0.937)
  box(x0, banda, 128.8, y1 - banda, 0.89)
  line(x0, y0, x1, y0); line(x1, y0, x1, y1 + 10); line(x0, y0, x0, y1 + 10)
  line(x0 - 11, banda, x1 + 11, banda); line(x0 - 11, y1, x1 + 11, y1)

  if (logo) page.drawImage(logo, { x: 62 * f, y: H - 529 * f, width: 122 * f, height: ((122 * logo.height) / logo.width) * f })
  // endereço: centralizado embaixo do logo, ocupando o rodapé do quadro
  EMPRESA.forEach((l, i) => text(l, x0 + 64.4, 540 + i * 7.6, 4.4, { align: 'center', max: 122 }))

  const col2 = 192, max2 = 114
  const bloco = (titulo: string, valor: string, yt: number, yv: number) => {
    text(titulo, col2, yt, 7.4, { bold: true, max: max2 })
    valor.split('\n').slice(0, 2).forEach((l, i) => text(l.trim(), col2, yv + i * 7.4, 5.6, { max: max2 }))
  }
  bloco('ENDEREÇO DA OBRA', info.endereco, 491, 503)
  bloco('PROPRIETÁRIO', info.proprietario, 524, 533)
  bloco('ESCRITÓRIO RESPONSÁVEL', info.escritorio, 545, 554)

  line(311.5, 481, 311.5, 558)
  text(info.subtitulo ?? SUBTITULO, 317, 492, 7.6, { max: 146 })
  // o título da planta é o destaque; comprido, vai em duas linhas
  const titulo = safeText(info.pavimento.trim().toUpperCase())
  const linhasTitulo = duasLinhas(titulo, s => fonts.bold.widthOfTextAtSize(s, 13) <= 146)
  linhasTitulo.forEach((l, i) => text(l, 317, 512 + i * 15, 13, { bold: true, max: 146 }))
  // observações: no espaço entre o título e a data; texto grande diminui a letra até caber
  const obs = (info.observacao ?? '').trim()
  if (obs) {
    const topo = linhasTitulo.length > 1 ? 537 : 524, fim = 546
    let size = 7, linhas: string[] = []
    for (; size >= 3.6; size -= 0.2) {
      linhas = obs.split('\n').flatMap(p => quebrarLinhas(p, t => fonts.normal.widthOfTextAtSize(t, size), 146)) // respeita os Enter digitados
      if (topo + (linhas.length - 1) * size * 1.2 <= fim) break
    }
    linhas.filter((_, i) => topo + i * size * 1.2 <= fim + 0.5).forEach((l, i) => text(l, 317, topo + i * size * 1.2, size, { max: 146 }))
  }
  text(`DATA: ${info.data}`, 317, 554, 5.8)
  text('DESENHO:', 383, 554, 5.8)
  text(numero, 465, 554, 10, { align: 'right', max: 46 })

  line(468.6, 478, 468.6, 560)
  text('OBSERVAÇÕES GERAIS', 473, 480, 4.2)
  OBSERVACOES.forEach((o, i) => {
    const y = 489 + i * 4.8
    text(`${i + 1}.`, 480, y, 3.6, { align: 'right' })
    text(o, 484, y, 3.6, { max: x1 - 484 - 3 })
  })

}
