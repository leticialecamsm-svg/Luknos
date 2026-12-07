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
  logo: ArrayBuffer | Uint8Array | null
  drawPlan: (ctx: CanvasRenderingContext2D, view: { cx: number; cy: number; scale: number }, w: number, h: number) => void
  /** Baixa a foto e devolve JPEG/PNG (ou null se não deu). */
  foto: (url: string) => Promise<{ bytes: Uint8Array; tipo: 'jpg' | 'png' } | null>
}

const W = 842, H = 595
const OURO = rgb(0.71, 0.58, 0.32), ESCURO = rgb(0.12, 0.13, 0.16), CINZA = rgb(0.45, 0.47, 0.5)
const POR_PAGINA = 5

export async function buildApresentacao(p: ApresentacaoInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const fonts = { normal: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) }
  doc.setTitle(`Apresentação - ${p.titulo}`)
  const logo = p.logo ? await doc.embedPng(p.logo).catch(() => null) : null

  // texto em coordenadas de topo (y pra baixo)
  const texto = (page: PDFPage, t: string, x: number, y: number, size: number, o: { bold?: boolean; color?: ReturnType<typeof rgb>; align?: 'left' | 'center' | 'right'; max?: number } = {}) => {
    const font: PDFFont = o.bold ? fonts.bold : fonts.normal
    let s = safeText(t), sz = size
    if (o.max) while (sz > 5 && font.widthOfTextAtSize(s, sz) > o.max) sz -= 0.5
    const w = font.widthOfTextAtSize(s, sz)
    const x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x
    page.drawText(s, { x: x0, y: H - y - sz * 0.8, size: sz, font, color: o.color ?? ESCURO })
  }
  const barra = (page: PDFPage, x: number, y: number, w: number, h: number, c = OURO) => page.drawRectangle({ x, y: H - y - h, width: w, height: h, color: c })

  // ── capa ──
  const capa = doc.addPage([W, H])
  barra(capa, 0, 0, W, H, rgb(0.11, 0.12, 0.15))
  barra(capa, 56, 250, 70, 3)
  if (logo) { const k = Math.min(140 / logo.width, 60 / logo.height); capa.drawImage(logo, { x: 56, y: H - 70 - logo.height * k, width: logo.width * k, height: logo.height * k }) }
  texto(capa, 'PROJETO DE ILUMINAÇÃO', 56, 200, 13, { color: OURO, bold: true })
  texto(capa, p.titulo || 'Apresentação', 56, 262, 34, { bold: true, color: rgb(1, 1, 1), max: W - 112 })
  if (p.info.proprietario) texto(capa, p.info.proprietario, 56, 312, 16, { color: rgb(0.85, 0.85, 0.85) })
  if (p.info.endereco) texto(capa, p.info.endereco, 56, 336, 11, { color: rgb(0.7, 0.7, 0.7), max: W - 112 })
  texto(capa, `${p.ambientes.length} ambiente${p.ambientes.length === 1 ? '' : 's'} · ${p.info.data}`, 56, H - 60, 10, { color: rgb(0.7, 0.7, 0.7) })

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
  const PL = { x: 28, y: 64, w: 440, h: 470 } // planta
  const LX = 490, LW = W - 28 - LX // lista
  for (const amb of p.ambientes) {
    const [x0, y0, x1, y1] = amb.caixa
    const k = Math.min(PL.w / (x1 - x0), PL.h / (y1 - y0))
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    const paginas = Math.max(1, Math.ceil(amb.produtos.length / POR_PAGINA))
    for (let pg = 0; pg < paginas; pg++) {
      const page = doc.addPage([W, H])
      barra(page, 0, 0, W, 8)
      texto(page, amb.nome.toUpperCase(), 28, 24, 18, { bold: true, max: 520 })
      texto(page, `${amb.areaM2 > 0 ? amb.areaM2.toFixed(2).replace('.', ',') + ' m²' : ''}${paginas > 1 ? `  ·  página ${pg + 1} de ${paginas}` : ''}`, 28, 46, 9, { color: CINZA })
      if (logo) { const s = Math.min(70 / logo.width, 24 / logo.height); page.drawImage(logo, { x: W - 28 - logo.width * s, y: H - 40 - logo.height * s / 2, width: logo.width * s, height: logo.height * s }) }

      // planta recortada
      page.drawRectangle({ x: PL.x, y: H - PL.y - PL.h, width: PL.w, height: PL.h, borderColor: rgb(0.8, 0.8, 0.82), borderWidth: 0.6, color: rgb(1, 1, 1) })
      const rx = PL.x + (PL.w - (x1 - x0) * k) / 2, ry = PL.y + (PL.h - (y1 - y0) * k) / 2, rw = (x1 - x0) * k, rh = (y1 - y0) * k
      const plan = new PdfCanvas(doc, page, fonts, rx, ry, 0.28, p.info.cores)
      plan.clipRect(rx, ry, rw, rh)
      plan.save()
      p.drawPlan(plan as unknown as CanvasRenderingContext2D, { cx, cy, scale: k }, rw, rh)
      plan.restore(); plan.endClip()
      // números sobre as peças
      for (const m of amb.marcas) {
        const sx = rx + rw / 2 + (m.x - cx) * k, sy = ry + rh / 2 - (m.y - cy) * k
        if (sx < PL.x || sx > PL.x + PL.w || sy < PL.y || sy > PL.y + PL.h) continue
        const bx = sx + 7, by = sy - 7
        page.drawCircle({ x: bx, y: H - by, size: 6.2, color: OURO, borderColor: rgb(1, 1, 1), borderWidth: 0.8 })
        const t = String(m.n), tw = fonts.bold.widthOfTextAtSize(t, 7)
        page.drawText(t, { x: bx - tw / 2, y: H - by - 2.5, size: 7, font: fonts.bold, color: rgb(1, 1, 1) })
      }

      // produtos
      const fatia = amb.produtos.slice(pg * POR_PAGINA, (pg + 1) * POR_PAGINA)
      const LH = (PL.h) / POR_PAGINA
      for (let i = 0; i < fatia.length; i++) {
        const { item, qtd, metros } = fatia[i], n = pg * POR_PAGINA + i + 1
        const top = PL.y + i * LH
        if (i > 0) page.drawLine({ start: { x: LX, y: H - top }, end: { x: LX + LW, y: H - top }, thickness: 0.4, color: rgb(0.85, 0.85, 0.87) })
        page.drawCircle({ x: LX + 11, y: H - top - 14, size: 9.5, color: OURO })
        const nt = String(n), nw = fonts.bold.widthOfTextAtSize(nt, 10)
        page.drawText(nt, { x: LX + 11 - nw / 2, y: H - top - 17.5, size: 10, font: fonts.bold, color: rgb(1, 1, 1) })
        // foto
        const fx = LX + 28, fs = LH - 14
        page.drawRectangle({ x: fx, y: H - top - 6 - fs, width: fs, height: fs, color: rgb(0.97, 0.97, 0.98), borderColor: rgb(0.88, 0.88, 0.9), borderWidth: 0.5 })
        const im = await imagem(item.produto?.foto)
        if (im) { const s = Math.min((fs - 6) / im.width, (fs - 6) / im.height); page.drawImage(im, { x: fx + (fs - im.width * s) / 2, y: H - top - 6 - fs + (fs - im.height * s) / 2, width: im.width * s, height: im.height * s }) }
        else texto(page, 'sem foto', fx + fs / 2, top + 6 + fs / 2 - 3, 7, { color: CINZA, align: 'center' })
        // textos
        const tx = fx + fs + 10, tw = LX + LW - tx
        let y = top + 10
        for (const l of quebrarLinhas(describe(item), s => fonts.bold.widthOfTextAtSize(s, 10), tw).slice(0, 3)) { texto(page, l, tx, y, 10, { bold: true }); y += 12 }
        const det = [item.produto?.ref ? `Ref. ${item.produto.ref}` : '', item.mounting, item.power, item.light].filter(Boolean).join('  ·  ')
        if (det) for (const l of quebrarLinhas(det, s => fonts.normal.widthOfTextAtSize(s, 8), tw).slice(0, 2)) { texto(page, l, tx, y, 8, { color: CINZA }); y += 10 }
        const q = item.kind === 'perfil' || item.kind === 'fita' || item.kind === 'trilho' ? `${metros.toFixed(2).replace('.', ',')} m (${qtd} pç)` : `${qtd} un`
        texto(page, q, tx, Math.min(top + LH - 18, y + 4), 9, { bold: true, color: OURO })
      }
    }
  }
  return doc.save()
}
