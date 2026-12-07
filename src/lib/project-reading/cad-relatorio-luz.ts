// Relatório em PDF do cálculo de luz de um ambiente (uma ou mais alternativas).
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { safeText, quebrarLinhas } from './cad-text'
import { tabela, type Alternativa } from './cad-compara'
import { diagnostico } from './cad-calculo'

export interface ImagensRelatorio { mapas: Uint8Array[] /* um por alternativa */; diferenca?: Uint8Array }

const W = 595, H = 842, M = 44
const br = (n: number, d = 0) => n.toFixed(d).replace('.', ',')

export async function relatorioLuzPdf(info: { titulo: string; subtitulo: string; data: string }, alts: Alternativa[], img: ImagensRelatorio): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const normal = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold)
  let page!: PDFPage, y = 0
  const T = (t: string, x: number, yy: number, size: number, f: PDFFont = normal, g = 0.1) => page.drawText(safeText(t), { x, y: H - yy, size, font: f, color: rgb(g, g, g) })
  const nova = () => { page = doc.addPage([W, H]); y = M + 8 }
  const par = (t: string, size = 9, f: PDFFont = normal, indent = 0, g = 0.15) => {
    for (const l of quebrarLinhas(t, v => f.widthOfTextAtSize(v, size), W - 2 * M - indent)) { if (y > H - M) nova(); T(l, M + indent, y, size, f, g); y += size + 3 }
  }
  nova()
  T(info.titulo, M, y, 16, bold); y += 20
  par(info.subtitulo + ' · ' + info.data, 9, normal, 0, 0.4); y += 6

  const a0 = alts[0]
  par('Parâmetros', 10, bold)
  par(`Meta ${br(a0.par.meta)} lx · U0 mínimo ${br(a0.par.u0, 2)} · manutenção ${br(a0.par.fm, 2)} · pé-direito ${br(a0.par.pd, 2)} m · plano útil ${br(a0.par.plano, 2)} m · refletâncias: teto ${br(a0.par.rt, 2)}, paredes ${br(a0.par.rp, 2)}, piso ${br(a0.par.rpiso, 2)} · área ${br(a0.m.area, 1)} m²`, 8.5)
  y += 6

  // tabela comparativa
  par(alts.length > 1 ? 'Comparação entre alternativas' : 'Resultados', 10, bold)
  const colW = (W - 2 * M - 150) / alts.length
  T('', M, y, 8, bold)
  alts.forEach((a, i) => T(a.rotulo, M + 150 + i * colW, y, 8.5, bold))
  y += 12
  page.drawLine({ start: { x: M, y: H - y + 8 }, end: { x: W - M, y: H - y + 8 }, thickness: 0.5, color: rgb(0.6, 0.6, 0.6) })
  for (const l of tabela(alts)) { T(l.rotulo, M, y, 8.5); l.vals.forEach((v, i) => T(v, M + 150 + i * colW, y, 8.5, bold)); y += 12 }
  if (alts.length === 2) { const d = alts[1].m.em - alts[0].m.em; y += 4; par(`${alts[1].rotulo} menos ${alts[0].rotulo}: Em ${d >= 0 ? '+' : ''}${br(d)} lx, ${alts[1].m.watts - alts[0].m.watts >= 0 ? '+' : ''}${br(alts[1].m.watts - alts[0].m.watts)} W.`, 8.5, bold) }
  y += 8

  // mapas
  const embed = async (png: Uint8Array) => doc.embedPng(png)
  const desenhar = async (png: Uint8Array, rot: string, x: number, larg: number) => {
    const im = await embed(png), alt = (im.height / im.width) * larg
    if (y + alt + 16 > H - M) { nova() }
    T(rot, x, y, 8.5, bold); page.drawImage(im, { x, y: H - y - 6 - alt, width: larg, height: alt })
    return alt + 16
  }
  if (img.mapas.length) {
    par('Mapa de iluminância no plano útil (lux, cores pela meta)', 10, bold)
    const larg = alts.length > 1 ? (W - 2 * M - 12) / 2 : Math.min(360, W - 2 * M)
    let maior = 0
    for (let i = 0; i < img.mapas.length; i++) maior = Math.max(maior, await desenhar(img.mapas[i], alts[i].rotulo, M + i * (larg + 12), larg))
    y += maior + 4
    if (img.diferenca) { par('Diferença (B menos A): vermelho = B tem mais luz, azul = B tem menos', 10, bold); y += 2; y += await desenhar(img.diferenca, `${alts[1].rotulo} − ${alts[0].rotulo}`, M, Math.min(360, W - 2 * M)) }
  }

  // diagnóstico por alternativa
  for (const a of alts) {
    if (y > H - M - 60) nova()
    par(`Diagnóstico — ${a.rotulo}`, 10, bold)
    for (const d of diagnostico(a.m, a.par)) par('• ' + d.texto, 8.5, normal, 6)
    y += 4
  }
  par('Ferramenta de decisão e pré-dimensionamento: luz direta pelo IES/fluxo, refletida pela cor das superfícies e fator de manutenção. Não considera luz natural, móveis nem superfícies espelhadas. O laudo final continua no DIALux.', 7.5, normal, 0, 0.45)
  return doc.save()
}
