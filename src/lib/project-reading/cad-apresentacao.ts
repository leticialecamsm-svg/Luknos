// Apresentação ao cliente: uma capa e, pra cada ambiente, uma página com o
// recorte da planta (peças numeradas) e, ao lado, cada produto com foto,
// número, especificações e quantidade. A numeração é a mesma na planta e na lista.
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import type { Item } from './cad-legend'
import { describe } from './cad-legend'
import { PdfCanvas, type PlotInfo } from './cad-plot'
import { safeText, quebrarLinhas } from './cad-text'

export interface Vista { planta: boolean; produtos: boolean; luz: boolean }
export const VISTA_PADRAO: Vista = { planta: true, produtos: true, luz: true }
export function vistasDe(a: Pick<AmbienteApres, 'vistas' | 'luz' | 'luzSeparada'>): Vista[] {
  if (a.vistas?.length) return a.vistas
  const base = { planta: true, produtos: true, luz: a.luz !== false && !a.luzSeparada }
  return a.luzSeparada ? [base, { planta: false, produtos: false, luz: true }] : [base]
}
/** Páginas salvas do ambiente, convertendo as escolhas do formato antigo. */
export function vistasSalvas(a: { vistas?: Record<string, Vista[]>; semLuz?: string[]; luzSep?: string[]; semProdutos?: string[] } | null | undefined, nome: string): Vista[] {
  if (a?.vistas?.[nome]?.length) return a.vistas[nome]
  const so = (planta: boolean, produtos: boolean, luz: boolean): Vista => ({ planta, produtos, luz })
  if (a?.semProdutos?.includes(nome)) return [so(true, false, false), so(false, false, true)]
  if (a?.luzSep?.includes(nome)) return [so(true, true, false), so(false, false, true)]
  if (a?.semLuz?.includes(nome)) return [so(true, true, false)]
  return [VISTA_PADRAO]
}

export interface AmbienteApres {
  nome: string
  areaM2: number
  caixa: [number, number, number, number] // recorte da planta, em unidades do desenho
  /** Linhas da legenda presentes no ambiente (na ordem da numeração) e quantas peças de cada. */
  produtos: { item: Item; qtd: number; metros: number; titulo?: string }[]
  /** Cada peça colocada no ambiente: número do produto e posição. */
  marcas: { n: number; x: number; y: number }[]
  /** Imagem escolhida no lugar do recorte da planta (data URL ou URL). */
  imagem?: string | null
  /** Onde cada produto está na imagem escolhida (frações 0..1 da largura/altura). */
  marcasImagem?: { n: number; fx: number; fy: number }[]
  /** Mostrar o gráfico de iluminação embaixo da planta (padrão: sim). */
  luz?: boolean
  /** O gráfico de iluminação ganha uma página só dele, grande. */
  luzSeparada?: boolean
  /** Páginas do ambiente: cada uma com a combinação escolhida. Sem isso, vale `luz`/`luzSeparada`. */
  vistas?: Vista[]
  /** Veredito do cálculo de iluminação do ambiente (card ao lado do gráfico). */
  avaliacao?: { nivel: 'ok' | 'aviso' | 'erro'; titulo: string; texto: string; metricas: { rotulo: string; valor: string }[] }
}

/** Bloco de uma página livre, em pontos da página (y pra baixo). */
export type Bloco =
  | { id: string; tipo: 'texto'; x: number; y: number; w: number; texto: string; tam: number; negrito: boolean }
  | { id: string; tipo: 'imagem'; x: number; y: number; w: number; h: number; img: string }
/** Página criada à mão: mesmo cabeçalho das outras, com textos e imagens soltos. */
export interface PaginaExtra {
  id: string
  /** Ambiente depois do qual ela entra; null = página genérica (fica antes da página final). */
  amb: string | null
  selo: string
  titulo: string
  blocos: Bloco[]
}
/** Altura de linha dos textos livres (o editor usa a mesma). */
export const ENTRELINHA = 1.35

export interface ApresentacaoInput {
  extras?: PaginaExtra[]
  /** Número da capa (quando as páginas vão ser juntadas às de outro desenho). */
  paginaInicial?: number
  info: PlotInfo
  titulo: string
  ambientes: AmbienteApres[]
  logoAzul: ArrayBuffer | Uint8Array | null // fundo claro
  logoBranca: ArrayBuffer | Uint8Array | null // fundo escuro
  /** Poppins (a mesma do sistema); sem ela cai em Helvetica. */
  /** Fundo da página final (JPEG já com os degradês escuros), a foto do topo do site. */
  fotoFinal?: Uint8Array | ArrayBuffer | null
  /** Montserrat (a do site), usada na página final. */
  fontesSite?: { thin: ArrayBuffer | Uint8Array; thinItalic: ArrayBuffer | Uint8Array; light: ArrayBuffer | Uint8Array; medium: ArrayBuffer | Uint8Array } | null
  fontes?: { regular: ArrayBuffer | Uint8Array; medium: ArrayBuffer | Uint8Array; semibold: ArrayBuffer | Uint8Array } | null
  /** Desenha a planta/gráfico como imagem (rápido). Sem isso, desenha em vetor no próprio PDF. */
  imagemDoPlano?: (view: { cx: number; cy: number; scale: number }, w: number, h: number, luz: boolean) => Promise<{ bytes: Uint8Array; tipo: 'jpg' | 'png' } | null>
  drawPlan: (ctx: CanvasRenderingContext2D, view: { cx: number; cy: number; scale: number }, w: number, h: number, luz?: boolean) => void
  /** Baixa a foto e devolve JPEG/PNG (ou null se não deu). */
  foto: (url: string) => Promise<{ bytes: Uint8Array; tipo: 'jpg' | 'png' } | null>
}

const W = 842, H = 595
// mesma paleta do orçamento impresso do sistema
const NAVY = rgb(0.039, 0.122, 0.231), GOLD = rgb(0.796, 0.643, 0.333), TXT = rgb(0.122, 0.161, 0.216)
const CINZA = rgb(0.42, 0.45, 0.5), LINHA = rgb(0.9, 0.91, 0.93), BRANCO = rgb(1, 1, 1)
const POR_PAGINA = 5
const M = 36 // margem
const PL = { x: M, y: 104, w: 404, h: 432 } // planta
const LX = PL.x + PL.w + 26, LW = W - M - LX // lista de produtos
/** Quadros da coluna esquerda: planta (ou imagem) e, embaixo, o gráfico de iluminação (opcional). */
const quadros = (comLuz: boolean) => comLuz
  ? { planta: { x: M, y: 104, w: 404, h: 290 }, luz: { x: M, y: 410, w: 404, h: 126 } as { x: number; y: number; w: number; h: number } | null }
  : { planta: PL, luz: null as { x: number; y: number; w: number; h: number } | null }
const TOP = 140, LH = (PL.y + PL.h - TOP) / POR_PAGINA
/** Medidas da página (pontos, y pra baixo): o editor usa pra pôr os controles em cima do PDF. */
type Quadro = { x: number; y: number; w: number; h: number }
/** Onde entra cada parte na página, conforme o que foi marcado. */
export function quadrosDe(v: Vista): { planta: Quadro | null; luz: Quadro | null; lx: number; lw: number } {
  const area: Quadro = v.produtos ? PL : { x: M, y: PL.y, w: W - 2 * M, h: PL.h }
  const lista = v.planta || v.luz ? { lx: LX, lw: LW } : { lx: M, lw: W - 2 * M }
  if (!v.planta || !v.luz) return { planta: v.planta ? area : null, luz: v.luz ? area : null, ...lista }
  if (v.produtos) { const q = quadros(true); return { planta: q.planta, luz: q.luz, ...lista } }
  const w = (area.w - 12) / 2 // só planta e iluminação: lado a lado
  return { planta: { ...area, w }, luz: { ...area, x: area.x + w + 12, w }, ...lista }
}
export const LAYOUT = { W, H, PL, quadros, LX, LW, TOP, LH, POR_PAGINA, fotoX: LX + 30, fotoTam: LH - 14, fotoDy: 7 }
export interface PaginaMapa { tipo: 'capa' | 'amb' | 'extra' | 'fim'; amb?: number; v?: number; chaves?: string[]; id?: string }
/** Ordem das páginas do PDF (a mesma de buildApresentacao). */
export function mapaPaginas(ambs: AmbienteApres[], extras: PaginaExtra[] = []): PaginaMapa[] {
  const out: PaginaMapa[] = [{ tipo: 'capa' }]
  ambs.forEach((a, i) => {
    vistasDe(a).forEach((v, k) => {
      const n = v.produtos ? Math.max(1, Math.ceil(a.produtos.length / POR_PAGINA)) : 1
      for (let pg = 0; pg < n; pg++) out.push({ tipo: 'amb', amb: i, v: k, chaves: v.produtos ? a.produtos.slice(pg * POR_PAGINA, (pg + 1) * POR_PAGINA).map(p => p.item.key) : [] })
    })
    for (const e of extras) if (e.amb === a.nome) out.push({ tipo: 'extra', amb: i, id: e.id })
  })
  for (const e of extras) if (!e.amb || !ambs.some(a => a.nome === e.amb)) out.push({ tipo: 'extra', id: e.id })
  out.push({ tipo: 'fim' })
  return out
}
// uma cor por produto: a mesma na bolinha da planta e na lista, pro cliente achar cada peça
export const PALETA_HEX = ['#E5484D', '#2F80ED', '#12A150', '#F5A524', '#8E4EC6', '#00A3BF', '#E93D82', '#7C5A3A', '#5B6B2E', '#3E63DD']
const PALETA = PALETA_HEX.map(h => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255))
const corDoItem = (n: number) => PALETA[(n - 1) % PALETA.length]
const EMPRESA = 'Luknos Iluminação · CNPJ 45.118.870/0001-06 · luknosiluminacao.com.br'

export async function buildApresentacao(p: ApresentacaoInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const fonts = { normal: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) }
  doc.registerFontkit(fontkit)
  const embP = async (b: ArrayBuffer | Uint8Array | undefined, fb: PDFFont) => { if (!b) return fb; try { return await doc.embedFont(b, { subset: true }) } catch { return fb } }
  const tipo = { normal: await embP(p.fontes?.regular, fonts.normal), medium: await embP(p.fontes?.medium, fonts.normal), bold: await embP(p.fontes?.semibold, fonts.bold) }
  doc.setTitle(`Apresentação - ${p.titulo}`)
  const logoAzul = p.logoAzul ? await doc.embedPng(p.logoAzul).catch(() => null) : null
  const logoBranca = p.logoBranca ? await doc.embedPng(p.logoBranca).catch(() => null) : null

  // texto em coordenadas de topo (y pra baixo); `trilha` = espaço entre letras (títulos em caixa alta)
  const texto = (page: PDFPage, t: string, x: number, y: number, size: number, o: { bold?: boolean | 'medium'; color?: ReturnType<typeof rgb>; align?: 'left' | 'center' | 'right'; max?: number; trilha?: number } = {}) => {
    const font: PDFFont = o.bold === 'medium' ? tipo.medium : o.bold ? tipo.bold : tipo.normal, tr = o.trilha ?? 0
    const s = safeText(t); let sz = size
    const larg = (z: number) => font.widthOfTextAtSize(s, z) + tr * Math.max(0, s.length - 1)
    if (o.max) while (sz > 5 && larg(sz) > o.max) sz -= 0.5
    const w = larg(sz)
    let cx = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x
    if (!tr) { page.drawText(s, { x: cx, y: H - y - sz * 0.8, size: sz, font, color: o.color ?? TXT }); return }
    for (const ch of s) { page.drawText(ch, { x: cx, y: H - y - sz * 0.8, size: sz, font, color: o.color ?? TXT }); cx += font.widthOfTextAtSize(ch, sz) + tr }
  }
  const ret = (page: PDFPage, x: number, y: number, w: number, h: number, c = NAVY) => page.drawRectangle({ x, y: H - y - h, width: w, height: h, color: c })
  const linha = (page: PDFPage, x0: number, y0: number, x1: number, y1: number, esp: number, c = LINHA) => page.drawLine({ start: { x: x0, y: H - y0 }, end: { x: x1, y: H - y1 }, thickness: esp, color: c })
  const logoEm = (page: PDFPage, im: PDFImage | null, x: number, y: number, altura: number, direita = false) => {
    if (!im) return
    const w = (im.width / im.height) * altura
    page.drawImage(im, { x: direita ? x - w : x, y: H - y - altura, width: w, height: altura })
  }

  // ── capa: fundo azul-marinho, brilho de luz ao fundo, tipografia leve e muito respiro ──
  const capa = doc.addPage([W, H])
  ret(capa, 0, 0, W, H, NAVY)
  const gx = W - 170, gy = H - 150 // foco de luz (canto inferior direito)
  for (let i = 0; i < 14; i++) capa.drawCircle({ x: gx, y: gy, size: 40 + i * 36, color: rgb(0.80, 0.64, 0.33), opacity: 0.012 })
  for (const r of [70, 130, 205, 290]) capa.drawCircle({ x: gx, y: gy, size: r, borderColor: GOLD, borderWidth: 0.5, borderOpacity: r < 150 ? 0.55 : 0.22, opacity: 0 })
  capa.drawCircle({ x: gx, y: gy, size: 3.2, color: GOLD })
  logoEm(capa, logoBranca, 64, 58, 40)
  texto(capa, 'PROJETO LUMINOTÉCNICO', 64, 224, 8.5, { color: GOLD, bold: 'medium', trilha: 3.4 })
  const tl = quebrarLinhas(p.titulo || 'Apresentação', s2 => tipo.medium.widthOfTextAtSize(s2, 44), W * 0.55)
  let ty = 248
  for (const l of tl.slice(0, 3)) { texto(capa, l, 64, ty, 44, { bold: 'medium', color: BRANCO }); ty += 54 }
  linha(capa, 64, ty + 14, 64 + 44, ty + 14, 1.2, GOLD)
  const cols: [string, string][] = [['CLIENTE', p.info.proprietario || ''], ['ENDEREÇO', p.info.endereco || ''], ['DATA', p.info.data || '']].filter(c => c[1]) as [string, string][]
  let cxx = 64
  for (const [rot, val] of cols) {
    texto(capa, rot, cxx, H - 92, 6.5, { color: GOLD, bold: 'medium', trilha: 2 })
    const w = rot === 'ENDEREÇO' ? 250 : 160
    texto(capa, val, cxx, H - 76, 10, { color: rgb(0.92, 0.93, 0.96), max: w })
    cxx += w + 36
  }
  texto(capa, 'luknosiluminacao.com.br', W - 64, H - 76, 8, { color: rgb(0.68, 0.72, 0.78), align: 'right', trilha: 0.6 })

  // ── cache de fotos ──
  const imgs = new Map<string, PDFImage | null>()
  async function imagem(url: string | null | undefined): Promise<PDFImage | null> {
    if (!url) return null
    if (imgs.has(url)) return imgs.get(url)!
    let im: PDFImage | null = null
    try { const r = await p.foto(url); if (r) im = r.tipo === 'png' ? await doc.embedPng(r.bytes) : await doc.embedJpg(r.bytes) } catch { im = null }
    imgs.set(url, im); return im
  }

  let nPag = p.paginaInicial ?? 1
  // cabeçalho do sistema: logo à esquerda; selo dourado + título azul à direita; filete azul
  const novaPagina = (selo: string, titulo: string, sub = '') => {
    const page = doc.addPage([W, H]); nPag++
    logoEm(page, logoAzul, M, 30, 30)
    if (selo) texto(page, selo, W - M, 26, 7.5, { color: GOLD, bold: true, align: 'right', trilha: 1.8, max: 520 })
    if (titulo) texto(page, titulo, W - M, 40, 20, { bold: true, color: NAVY, align: 'right', max: 520 })
    if (sub) texto(page, sub, W - M, 66, 8.5, { color: CINZA, align: 'right' })
    linha(page, M, 86, W - M, 86, 1.6, NAVY)
    return page
  }
  const rodape = (page: PDFPage) => {
    linha(page, M, H - 34, W - M, H - 34, 0.5)
    texto(page, EMPRESA, W / 2, H - 28, 7, { color: CINZA, align: 'center' })
    texto(page, String(nPag), W - M, H - 28, 7, { color: CINZA, align: 'right' })
  }

  // gráfico de iluminação (facho e lux de cada luminária) dentro de um quadro
  const grafico = async (page: PDFPage, caixa: AmbienteApres['caixa'], q: { x: number; y: number; w: number; h: number }) => {
    const [x0, y0, x1, y1] = caixa, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    page.drawRectangle({ x: q.x, y: H - q.y - q.h, width: q.w, height: q.h, borderColor: LINHA, borderWidth: 0.8, color: BRANCO })
    const k = Math.min(q.w / (x1 - x0), q.h / (y1 - y0)), w = (x1 - x0) * k, h = (y1 - y0) * k
    const x = q.x + (q.w - w) / 2, y = q.y + (q.h - h) / 2
    const foto = p.imagemDoPlano ? await p.imagemDoPlano({ cx, cy, scale: k }, w, h, true) : null
    if (foto) {
      const im = foto.tipo === 'png' ? await doc.embedPng(foto.bytes) : await doc.embedJpg(foto.bytes)
      page.drawImage(im, { x, y: H - y - h, width: w, height: h })
    } else {
      const pl = new PdfCanvas(doc, page, fonts, x, y, 0.28, p.info.cores)
      pl.clipRect(x, y, w, h); pl.save()
      p.drawPlan(pl as unknown as CanvasRenderingContext2D, { cx, cy, scale: k }, w, h, true)
      pl.restore(); pl.endClip()
    }
  }
  // card do veredito: verde = luz suficiente, âmbar = atenção, vermelho = falta (e = escala)
  const card = (page: PDFPage, av: NonNullable<AmbienteApres['avaliacao']>, x: number, y: number, h: number, e = 1) => {
    const [bg, bd, fg]: [ReturnType<typeof rgb>, ReturnType<typeof rgb>, ReturnType<typeof rgb>] = av.nivel === 'ok'
      ? [rgb(0.94, 0.99, 0.95), rgb(0.72, 0.9, 0.78), rgb(0.1, 0.45, 0.22)]
      : av.nivel === 'aviso' ? [rgb(1, 0.97, 0.9), rgb(0.97, 0.85, 0.55), rgb(0.62, 0.36, 0.02)] : [rgb(1, 0.94, 0.94), rgb(0.96, 0.7, 0.7), rgb(0.7, 0.15, 0.15)]
    const w = 146 * e
    page.drawRectangle({ x, y: H - y - h, width: w, height: h, color: bg, borderColor: bd, borderWidth: 0.8 })
    ret(page, x, y, 3, h, fg)
    texto(page, av.titulo.toUpperCase(), x + 11 * e, y + 10 * e, 7.5 * e, { color: fg, bold: true, trilha: 0.6, max: 126 * e })
    let yy = y + 24 * e
    for (const l of quebrarLinhas(av.texto, s2 => tipo.normal.widthOfTextAtSize(s2, 7.6 * e), 126 * e).slice(0, 3)) { texto(page, l, x + 11 * e, yy, 7.6 * e, { color: TXT }); yy += 10 * e }
    yy = y + h - (12 + av.metricas.length * 11 - 6) * e
    for (const mt of av.metricas) {
      texto(page, mt.rotulo, x + 11 * e, yy, 6.8 * e, { color: CINZA })
      texto(page, mt.valor, x + 138 * e, yy, 7 * e, { color: fg, bold: true, align: 'right' })
      yy += 11 * e
    }
  }

  // páginas criadas à mão
  const extras = p.extras ?? []
  const paginaLivre = async (e: PaginaExtra) => {
    const page = novaPagina(e.selo.toUpperCase(), e.titulo)
    for (const b of e.blocos) {
      if (b.tipo === 'imagem') {
        const im = await imagem(b.img)
        if (im) page.drawImage(im, { x: b.x, y: H - b.y - b.h, width: b.w, height: b.h })
        continue
      }
      const font = b.negrito ? tipo.bold : tipo.normal
      let y = b.y
      for (const par of b.texto.split('\n')) {
        const ls = par.trim() ? quebrarLinhas(safeText(par), s2 => font.widthOfTextAtSize(s2, b.tam), b.w) : ['']
        for (const l of ls) {
          if (l && y < H - 40) texto(page, l, b.x, y + b.tam * 0.22, b.tam, { bold: b.negrito, color: b.negrito ? NAVY : TXT })
          y += b.tam * ENTRELINHA
        }
      }
    }
    rodape(page)
  }

  // ── uma (ou mais) página por ambiente ──
  for (const amb of p.ambientes) {
    const [x0, y0, x1, y1] = amb.caixa
    for (const v of vistasDe(amb)) {
    const { planta: PL, luz: QL, lx: LXv, lw: LWv } = quadrosDe(v)
    const k = PL ? Math.min(PL.w / (x1 - x0), PL.h / (y1 - y0)) : 1
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    const paginas = !v.produtos ? 1 : Math.max(1, Math.ceil(amb.produtos.length / POR_PAGINA))
    for (let pg = 0; pg < paginas; pg++) {
      await new Promise(r => setTimeout(r, 0)) // deixa a tela respirar entre páginas
      const sub = [amb.areaM2 > 0 ? `${amb.areaM2.toFixed(2).replace('.', ',')} m²` : '', !v.produtos ? '' : `${amb.produtos.length} ${amb.produtos.length === 1 ? 'produto' : 'produtos'}`].filter(Boolean).join('  ·  ')
      const selo = !v.planta && !v.produtos ? 'AMBIENTE  ·  ILUMINAÇÃO' : 'AMBIENTE'
      const page = novaPagina(paginas > 1 ? `${selo}  ·  PÁGINA ${pg + 1} DE ${paginas}` : selo, amb.nome, sub)

      if (PL) {
      // planta recortada (ou a imagem escolhida no lugar dela), em moldura clara
      page.drawRectangle({ x: PL.x, y: H - PL.y - PL.h, width: PL.w, height: PL.h, borderColor: LINHA, borderWidth: 0.8, color: BRANCO })
      const imgAmb = amb.imagem ? await imagem(amb.imagem) : null
      if (imgAmb) {
        const s2 = Math.min((PL.w - 2) / imgAmb.width, (PL.h - 2) / imgAmb.height), iw = imgAmb.width * s2, ih = imgAmb.height * s2
        page.drawImage(imgAmb, { x: PL.x + (PL.w - iw) / 2, y: H - PL.y - (PL.h + ih) / 2, width: iw, height: ih })
        for (const m of v.produtos ? amb.marcasImagem ?? [] : []) {
          const bx = PL.x + (PL.w - iw) / 2 + m.fx * iw, by = PL.y + (PL.h - ih) / 2 + m.fy * ih
          page.drawCircle({ x: bx, y: H - by, size: 8, color: corDoItem(m.n), borderColor: BRANCO, borderWidth: 1.4 })
          const t = String(m.n), tw = tipo.bold.widthOfTextAtSize(t, 8)
          page.drawText(t, { x: bx - tw / 2, y: H - by - 2.9, size: 8, font: tipo.bold, color: BRANCO })
        }
      } else {
      const rw = (x1 - x0) * k, rh = (y1 - y0) * k
      const rx = PL.x + (PL.w - rw) / 2, ry = PL.y + (PL.h - rh) / 2
      const foto = p.imagemDoPlano ? await p.imagemDoPlano({ cx, cy, scale: k }, rw, rh, false) : null
      if (foto) {
        const im = foto.tipo === 'png' ? await doc.embedPng(foto.bytes) : await doc.embedJpg(foto.bytes)
        page.drawImage(im, { x: rx, y: H - ry - rh, width: rw, height: rh })
      } else {
        const plan = new PdfCanvas(doc, page, fonts, rx, ry, 0.28, p.info.cores)
        plan.clipRect(rx, ry, rw, rh)
        plan.save()
        p.drawPlan(plan as unknown as CanvasRenderingContext2D, { cx, cy, scale: k }, rw, rh)
        plan.restore(); plan.endClip()
      }
      // números sobre as peças: uma cor por produto (a mesma da lista)
      for (const m of !v.produtos ? [] : amb.marcas) {
        const sx = rx + rw / 2 + (m.x - cx) * k, sy = ry + rh / 2 - (m.y - cy) * k
        if (sx < PL.x || sx > PL.x + PL.w || sy < PL.y || sy > PL.y + PL.h) continue
        // a bolinha fica afastada da peça (com um fio fino até ela) pra não cobrir o símbolo
        const bx = sx + 13, by = sy - 13, cor = corDoItem(m.n)
        page.drawLine({ start: { x: sx + 2, y: H - (sy - 2) }, end: { x: bx - 3.2, y: H - (by + 3.2) }, thickness: 0.5, color: cor })
        page.drawCircle({ x: bx, y: H - by, size: 4.6, color: cor, borderColor: BRANCO, borderWidth: 0.9 })
        const t = String(m.n), tw = tipo.bold.widthOfTextAtSize(t, 5.4)
        page.drawText(t, { x: bx - tw / 2, y: H - by - 1.9, size: 5.4, font: tipo.bold, color: BRANCO })
      }
      }

      }

      // gráfico de iluminação: pequeno embaixo da planta, ou grande quando sobra espaço
      if (QL) {
        const av = amb.avaliacao
        if (QL.h > 200) { // grande: o veredito vai ao lado (quadro largo) ou embaixo (meia página)
          const CW = 182.5, aoLado = !!av && QL.w > 500, embaixo = !!av && !aoLado
          page.drawRectangle({ x: QL.x, y: H - QL.y - QL.h, width: QL.w, height: QL.h, borderColor: LINHA, borderWidth: 0.8, color: BRANCO })
          await grafico(page, amb.caixa, { ...QL, w: aoLado ? QL.w - CW - 10 : QL.w, h: embaixo ? QL.h - 180 : QL.h })
          if (av) card(page, av, aoLado ? QL.x + QL.w - CW : QL.x, aoLado ? QL.y : QL.y + QL.h - 170, 170, 1.25)
        } else {
          await grafico(page, amb.caixa, { ...QL, w: av ? QL.w - 154 : QL.w })
          if (av) card(page, av, QL.x + QL.w - 146, QL.y, QL.h)
        }
        texto(page, 'ILUMINAÇÃO', QL.x + 7, QL.y + 7, 6, { color: GOLD, bold: 'medium', trilha: 1.4 })
      }

      if (v.produtos) {
      // produtos: título de seção com filete dourado, como nos ambientes do orçamento
      texto(page, 'PRODUTOS', LXv, 104, 9.5, { bold: true, color: NAVY, trilha: 1.2 })
      const fatia = amb.produtos.slice(pg * POR_PAGINA, (pg + 1) * POR_PAGINA)
      linha(page, LXv, 120, LXv + LWv, 120, 0.9, GOLD)
      texto(page, 'QTD', LXv + LWv, 125, 6.8, { color: CINZA, bold: true, align: 'right', trilha: 1 })
      texto(page, 'PRODUTO', LXv + 34, 125, 6.8, { color: CINZA, bold: true, trilha: 1 })
      for (let i = 0; i < fatia.length; i++) {
        const { item, qtd, metros, titulo } = fatia[i], n = pg * POR_PAGINA + i + 1
        const top = TOP + i * LH
        if (i > 0) linha(page, LXv, top, LXv + LWv, top, 0.5)
        const cyN = top + LH / 2
        page.drawCircle({ x: LXv + 10, y: H - cyN, size: 9.5, color: corDoItem(n) })
        const nt = String(n), nw = tipo.bold.widthOfTextAtSize(nt, 9.5)
        page.drawText(nt, { x: LXv + 10 - nw / 2, y: H - cyN - 3.5, size: 9.5, font: tipo.bold, color: BRANCO })
        // foto (sem moldura cinza: o produto aparece sobre o branco da página)
        const fx = LXv + 30, fs = LH - 14
        const im = await imagem(item.produto?.foto)
        if (im) { const s = Math.min(fs / im.width, fs / im.height); page.drawImage(im, { x: fx + (fs - im.width * s) / 2, y: H - top - 7 - fs + (fs - im.height * s) / 2, width: im.width * s, height: im.height * s }) }
        else { page.drawRectangle({ x: fx, y: H - top - 7 - fs, width: fs, height: fs, borderColor: LINHA, borderWidth: 0.6, color: rgb(0.98, 0.98, 0.99) }); texto(page, 'sem foto', fx + fs / 2, top + 7 + fs / 2 - 3, 6.5, { color: CINZA, align: 'center' }) }
        page.drawRectangle({ x: fx, y: H - top - 7 - fs, width: fs, height: fs, borderColor: corDoItem(n), borderWidth: 1.2, opacity: 0 })
        // textos
        const tx = fx + fs + 10, qw = 54, tw = LXv + LWv - qw - tx
        const nome = quebrarLinhas(titulo || describe(item), s => tipo.bold.widthOfTextAtSize(s, 9.5), tw).slice(0, 3)
        const det = [item.produto?.ref ? `Ref. ${item.produto.ref}` : '', item.mounting, item.power, item.light].filter(Boolean).join('  ·  ')
        const detL = det ? quebrarLinhas(det, s => tipo.normal.widthOfTextAtSize(s, 7.8), tw).slice(0, 2) : []
        let y = cyN - (nome.length * 11.5 + detL.length * 9.8) / 2
        for (const l of nome) { texto(page, l, tx, y, 9.5, { bold: true, color: TXT }); y += 11.5 }
        for (const l of detL) { texto(page, l, tx, y + 1, 7.8, { color: CINZA }); y += 9.8 }
        const q = item.kind === 'perfil' || item.kind === 'fita' || item.kind === 'trilho' ? `${metros.toFixed(2).replace('.', ',')} m` : String(qtd)
        if (item.semMetros) { /* sem quantidade na linha */ } else {
        texto(page, q, LXv + LWv, cyN - 8, 15, { bold: true, color: NAVY, align: 'right' })
        if (item.kind === 'perfil' || item.kind === 'fita' || item.kind === 'trilho') texto(page, `${qtd} ${qtd === 1 ? 'peça' : 'peças'}`, LXv + LWv, cyN + 8, 7, { color: CINZA, align: 'right' })
        else texto(page, qtd === 1 ? 'unidade' : 'unidades', LXv + LWv, cyN + 8, 7, { color: CINZA, align: 'right' })
        }
      }

      }

      rodape(page)
    }
    }
    for (const e of extras) if (e.amb === amb.nome) await paginaLivre(e)
  }
  for (const e of extras) if (!e.amb || !p.ambientes.some(a => a.nome === e.amb)) await paginaLivre(e)
  // ── página final: foto do site com os mesmos degradês escuros, slogan e contato ──
  const fim = doc.addPage([W, H])
  ret(fim, 0, 0, W, H, rgb(0, 0.039, 0.098))
  const foto = p.fotoFinal ? await doc.embedJpg(p.fotoFinal).catch(() => null) : null
  if (foto) {
    const k = Math.max(W / foto.width, H / foto.height), iw = foto.width * k, ih = foto.height * k
    fim.drawImage(foto, { x: (W - iw) / 2, y: (H - ih) / 2, width: iw, height: ih })
  }
  // os mesmos textos e a mesma tipografia do topo do site
  const site = async (b: ArrayBuffer | Uint8Array | undefined, fb: PDFFont) => { if (!b) return fb; try { return await doc.embedFont(b) } catch { return fb } }
  const fs = p.fontesSite
  const thin = await site(fs?.thin, tipo.normal), thinIt = await site(fs?.thinItalic, tipo.normal), light = await site(fs?.light, tipo.normal), medium = await site(fs?.medium, tipo.medium)
  const CREME = rgb(0.965, 0.949, 0.91), CHAMPAGNE = rgb(0.796, 0.643, 0.333), APOIO = rgb(0.78, 0.808, 0.859)
  // trechos na mesma linha, cada um com seu peso; o espacejamento é -0,02em como no site
  const frase = (y: number, tam: number, trechos: [string, PDFFont, ReturnType<typeof rgb>][]) => {
    let x = 48
    for (const [t, font, color] of trechos) for (const ch of t) {
      fim.drawText(ch, { x, y: H - y, size: tam, font, color })
      x += font.widthOfTextAtSize(ch, tam) - tam * 0.02
    }
  }
  logoEm(fim, logoBranca, 48, 40, 34)
  frase(372, 72, [['A Luz do', thin, CREME]])
  frase(441, 72, [['futuro ', medium, CREME], ['brilha ', thin, CREME], ['aqui', thinIt, CHAMPAGNE]])
  ;['Iluminação técnica e decorativa que abrilhanta o projeto', 'e traz destaque ao conceito do ambiente.'].forEach((l, i) => frase(482 + i * 18, 12, [[l, light, APOIO]]))
  frase(H - 30, 8, [['luknosiluminacao.com.br', light, CHAMPAGNE]])
  const cnpj = 'Luknos Iluminação  ·  CNPJ 45.118.870/0001-06'
  texto(fim, cnpj, W - 48, H - 37, 7, { color: rgb(0.62, 0.66, 0.73), align: 'right' })

  return doc.save()
}
