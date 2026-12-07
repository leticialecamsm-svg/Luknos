// Apresentação ao cliente: uma capa e, pra cada ambiente, uma página com o
// recorte da planta (peças numeradas) e, ao lado, cada produto com foto,
// número, especificações e quantidade. A numeração é a mesma na planta e na lista.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import type { Item } from './cad-legend'
import { describe } from './cad-legend'
import { PdfCanvas, type PlotInfo } from './cad-plot'
import { safeText, quebrarLinhas } from './cad-text'

export interface AmbienteApres {
  nome: string
  areaM2: number
  caixa: [number, number, number, number] // recorte da planta, em unidades do desenho
  /** Linhas da legenda presentes no ambiente (na ordem da numeração) e quantas peças de cada. */
  produtos: { item: Item; qtd: number; metros: number }[]
  /** Cada peça colocada no ambiente: número do produto e posição. */
  marcas: { n: number; x: number; y: number }[]
}

export interface ApresentacaoInput {
  info: PlotInfo
  titulo: string
  ambientes: AmbienteApres[]
  logoAzul: ArrayBuffer | Uint8Array | null // fundo claro
  logoBranca: ArrayBuffer | Uint8Array | null // fundo escuro
  drawPlan: (ctx: CanvasRenderingContext2D, view: { cx: number; cy: number; scale: number }, w: number, h: number) => void
  /** Baixa a foto e devolve JPEG/PNG (ou null se não deu). */
  foto: (url: string) => Promise<{ bytes: Uint8Array; tipo: 'jpg' | 'png' } | null>
}

const W = 842, H = 595
// mesma paleta do orçamento impresso do sistema
const NAVY = rgb(0.039, 0.122, 0.231), GOLD = rgb(0.796, 0.643, 0.333), TXT = rgb(0.122, 0.161, 0.216)
const CINZA = rgb(0.42, 0.45, 0.5), LINHA = rgb(0.9, 0.91, 0.93), BRANCO = rgb(1, 1, 1)
const POR_PAGINA = 5
const EMPRESA = 'Luknos Iluminação · CNPJ 45.118.870/0001-06 · luknosiluminacao.com.br'

export async function buildApresentacao(p: ApresentacaoInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const fonts = { normal: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) }
  doc.setTitle(`Apresentação - ${p.titulo}`)
  const logoAzul = p.logoAzul ? await doc.embedPng(p.logoAzul).catch(() => null) : null
  const logoBranca = p.logoBranca ? await doc.embedPng(p.logoBranca).catch(() => null) : null

  // texto em coordenadas de topo (y pra baixo); `trilha` = espaço entre letras (títulos em caixa alta)
  const texto = (page: PDFPage, t: string, x: number, y: number, size: number, o: { bold?: boolean; color?: ReturnType<typeof rgb>; align?: 'left' | 'center' | 'right'; max?: number; trilha?: number } = {}) => {
    const font: PDFFont = o.bold ? fonts.bold : fonts.normal, tr = o.trilha ?? 0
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

  // ── capa (fundo azul: logo branca) ──
  const capa = doc.addPage([W, H])
  ret(capa, 0, 0, W, H, NAVY)
  ret(capa, 0, H - 10, W, 10, GOLD)
  logoEm(capa, logoBranca, 64, 60, 46)
  linha(capa, 64, 250, 64 + 56, 250, 2.5, GOLD)
  texto(capa, 'PROJETO DE ILUMINAÇÃO', 64, 268, 10, { color: GOLD, bold: true, trilha: 2.6 })
  texto(capa, p.titulo || 'Apresentação', 64, 292, 32, { bold: true, color: BRANCO, max: W - 128 })
  if (p.info.proprietario) texto(capa, p.info.proprietario, 64, 344, 15, { color: rgb(0.9, 0.91, 0.94) })
  if (p.info.endereco) texto(capa, p.info.endereco, 64, 368, 10, { color: rgb(0.68, 0.72, 0.78), max: W - 128 })
  texto(capa, `${p.ambientes.length} ambiente${p.ambientes.length === 1 ? '' : 's'}  ·  ${p.info.data}`, 64, H - 62, 9, { color: rgb(0.68, 0.72, 0.78) })
  texto(capa, 'luknosiluminacao.com.br', W - 64, H - 62, 9, { color: GOLD, align: 'right' })

  // ── cache de fotos ──
  const imgs = new Map<string, PDFImage | null>()
  async function imagem(url: string | null | undefined): Promise<PDFImage | null> {
    if (!url) return null
    if (imgs.has(url)) return imgs.get(url)!
    let im: PDFImage | null = null
    try { const r = await p.foto(url); if (r) im = r.tipo === 'png' ? await doc.embedPng(r.bytes) : await doc.embedJpg(r.bytes) } catch { im = null }
    imgs.set(url, im); return im
  }

  // ── uma (ou mais) página por ambiente ──
  const M = 36 // margem
  const PL = { x: M, y: 104, w: 404, h: 432 } // planta
  const LX = PL.x + PL.w + 26, LW = W - M - LX // lista de produtos
  let nPag = 1
  for (const amb of p.ambientes) {
    const [x0, y0, x1, y1] = amb.caixa
    const k = Math.min(PL.w / (x1 - x0), PL.h / (y1 - y0))
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    const paginas = Math.max(1, Math.ceil(amb.produtos.length / POR_PAGINA))
    for (let pg = 0; pg < paginas; pg++) {
      const page = doc.addPage([W, H]); nPag++
      // cabeçalho do sistema: logo à esquerda; selo dourado + título azul à direita; filete azul
      logoEm(page, logoAzul, M, 30, 30)
      texto(page, paginas > 1 ? `AMBIENTE  ·  PÁGINA ${pg + 1} DE ${paginas}` : 'AMBIENTE', W - M, 26, 7.5, { color: GOLD, bold: true, align: 'right', trilha: 1.8 })
      texto(page, amb.nome, W - M, 40, 20, { bold: true, color: NAVY, align: 'right', max: 520 })
      const sub = [amb.areaM2 > 0 ? `${amb.areaM2.toFixed(2).replace('.', ',')} m²` : '', `${amb.produtos.length} ${amb.produtos.length === 1 ? 'produto' : 'produtos'}`].filter(Boolean).join('  ·  ')
      texto(page, sub, W - M, 66, 8.5, { color: CINZA, align: 'right' })
      linha(page, M, 86, W - M, 86, 1.6, NAVY)

      // planta recortada, em moldura clara
      page.drawRectangle({ x: PL.x, y: H - PL.y - PL.h, width: PL.w, height: PL.h, borderColor: LINHA, borderWidth: 0.8, color: BRANCO })
      const rw = (x1 - x0) * k, rh = (y1 - y0) * k
      const rx = PL.x + (PL.w - rw) / 2, ry = PL.y + (PL.h - rh) / 2
      const plan = new PdfCanvas(doc, page, fonts, rx, ry, 0.28, p.info.cores)
      plan.clipRect(rx, ry, rw, rh)
      plan.save()
      p.drawPlan(plan as unknown as CanvasRenderingContext2D, { cx, cy, scale: k }, rw, rh)
      plan.restore(); plan.endClip()
      // números sobre as peças: bolinha azul com número branco e anel dourado (igual à lista)
      for (const m of amb.marcas) {
        const sx = rx + rw / 2 + (m.x - cx) * k, sy = ry + rh / 2 - (m.y - cy) * k
        if (sx < PL.x || sx > PL.x + PL.w || sy < PL.y || sy > PL.y + PL.h) continue
        const bx = sx + 7, by = sy - 7
        page.drawCircle({ x: bx, y: H - by, size: 6.4, color: NAVY, borderColor: GOLD, borderWidth: 0.9 })
        const t = String(m.n), tw = fonts.bold.widthOfTextAtSize(t, 6.8)
        page.drawText(t, { x: bx - tw / 2, y: H - by - 2.4, size: 6.8, font: fonts.bold, color: BRANCO })
      }

      // produtos: título de seção com filete dourado, como nos ambientes do orçamento
      texto(page, 'PRODUTOS', LX, 104, 9.5, { bold: true, color: NAVY, trilha: 1.2 })
      const fatia = amb.produtos.slice(pg * POR_PAGINA, (pg + 1) * POR_PAGINA)
      linha(page, LX, 120, LX + LW, 120, 0.9, GOLD)
      texto(page, 'QTD', LX + LW, 125, 6.8, { color: CINZA, bold: true, align: 'right', trilha: 1 })
      texto(page, 'PRODUTO', LX + 34, 125, 6.8, { color: CINZA, bold: true, trilha: 1 })
      const TOP = 140, LH = (PL.y + PL.h - TOP) / POR_PAGINA
      for (let i = 0; i < fatia.length; i++) {
        const { item, qtd, metros } = fatia[i], n = pg * POR_PAGINA + i + 1
        const top = TOP + i * LH
        if (i > 0) linha(page, LX, top, LX + LW, top, 0.5)
        const cyN = top + LH / 2
        page.drawCircle({ x: LX + 10, y: H - cyN, size: 9, color: NAVY, borderColor: GOLD, borderWidth: 1 })
        const nt = String(n), nw = fonts.bold.widthOfTextAtSize(nt, 9.5)
        page.drawText(nt, { x: LX + 10 - nw / 2, y: H - cyN - 3.4, size: 9.5, font: fonts.bold, color: BRANCO })
        // foto (sem moldura cinza: o produto aparece sobre o branco da página)
        const fx = LX + 30, fs = LH - 14
        const im = await imagem(item.produto?.foto)
        if (im) { const s = Math.min(fs / im.width, fs / im.height); page.drawImage(im, { x: fx + (fs - im.width * s) / 2, y: H - top - 7 - fs + (fs - im.height * s) / 2, width: im.width * s, height: im.height * s }) }
        else { page.drawRectangle({ x: fx, y: H - top - 7 - fs, width: fs, height: fs, borderColor: LINHA, borderWidth: 0.6, color: rgb(0.98, 0.98, 0.99) }); texto(page, 'sem foto', fx + fs / 2, top + 7 + fs / 2 - 3, 6.5, { color: CINZA, align: 'center' }) }
        // textos
        const tx = fx + fs + 10, qw = 54, tw = LX + LW - qw - tx
        const nome = quebrarLinhas(describe(item), s => fonts.bold.widthOfTextAtSize(s, 9.5), tw).slice(0, 3)
        const det = [item.produto?.ref ? `Ref. ${item.produto.ref}` : '', item.mounting, item.power, item.light].filter(Boolean).join('  ·  ')
        const detL = det ? quebrarLinhas(det, s => fonts.normal.widthOfTextAtSize(s, 7.8), tw).slice(0, 2) : []
        let y = cyN - (nome.length * 11.5 + detL.length * 9.8) / 2
        for (const l of nome) { texto(page, l, tx, y, 9.5, { bold: true, color: TXT }); y += 11.5 }
        for (const l of detL) { texto(page, l, tx, y + 1, 7.8, { color: CINZA }); y += 9.8 }
        const q = item.kind === 'perfil' || item.kind === 'fita' || item.kind === 'trilho' ? `${metros.toFixed(2).replace('.', ',')} m` : String(qtd)
        texto(page, q, LX + LW, cyN - 8, 15, { bold: true, color: NAVY, align: 'right' })
        if (item.kind === 'perfil' || item.kind === 'fita' || item.kind === 'trilho') texto(page, `${qtd} ${qtd === 1 ? 'peça' : 'peças'}`, LX + LW, cyN + 8, 7, { color: CINZA, align: 'right' })
        else texto(page, qtd === 1 ? 'unidade' : 'unidades', LX + LW, cyN + 8, 7, { color: CINZA, align: 'right' })
      }

      // rodapé
      linha(page, M, H - 34, W - M, H - 34, 0.5)
      texto(page, EMPRESA, W / 2, H - 28, 7, { color: CINZA, align: 'center' })
      texto(page, String(nPag), W - M, H - 28, 7, { color: CINZA, align: 'right' })
    }
  }
  return doc.save()
}
