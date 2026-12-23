// PDF e apresentação do projeto inteiro: junta o que cada desenho da pasta gerou.
import { PDFDocument, rgb } from 'pdf-lib'
import { numeroDoDesenho, fontesDoPdf, type FontesPdf } from './cad-plot'
import type { Item } from './cad-legend'
import { addSummaryPages, type CabecalhoResumo } from './cad-summary'

/** Soma os itens iguais de vários desenhos. Peças fora de ambiente ficam sob o nome do desenho. */
export function somarItens(desenhos: { nome: string; itens: Item[] }[]): Item[] {
  const soma = new Map<string, Item>()
  for (const d of desenhos) for (const it of d.itens) {
    const k = [it.kind, it.name, it.mounting, it.power, it.light, it.block, it.tapeModel, it.tapeColor, it.acabamento].join('|')
    let a = soma.get(k)
    if (!a) { a = { ...it, key: k, qty: 0, meters: 0, keys: [], porAmbiente: {} }; soma.set(k, a) }
    a.qty += it.qty; a.meters += it.meters
    for (const [amb, v] of Object.entries(it.porAmbiente)) {
      const nome = amb || d.nome, p = (a.porAmbiente[nome] ??= { qty: 0, meters: 0 })
      p.qty += v.qty; p.meters += v.meters
    }
  }
  return Array.from(soma.values())
}

export async function juntarPdfs(partes: Uint8Array[], resumo?: { info: CabecalhoResumo; itens: Item[] }, fontes?: FontesPdf | null): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const plantas: number[] = [] // páginas do conjunto que têm carimbo
  for (const b of partes) {
    const src = await PDFDocument.load(b), antes = doc.getPageCount()
    const n = Number(/plantas:(\d+)/.exec(src.getSubject() ?? '')?.[1] ?? 0)
    for (let i = 0; i < n; i++) plantas.push(antes + i)
    for (const p of await doc.copyPages(src, src.getPageIndices())) doc.addPage(p)
  }
  // cada desenho saiu numerado sozinho: refaz a numeração contando o conjunto
  if (plantas.length) {
    const fonte = (await fontesDoPdf(doc, fontes)).normal
    plantas.forEach((pg, i) => {
      const page = doc.getPage(pg), f = page.getWidth() / 842, H = page.getHeight(), t = numeroDoDesenho(i, plantas.length)
      page.drawRectangle({ x: 425 * f, y: H - 557 * f, width: 41 * f, height: 12 * f, color: rgb(0.937, 0.937, 0.937) })
      page.drawText(t, { x: 465 * f - fonte.widthOfTextAtSize(t, 10 * f), y: H - 554 * f, size: 10 * f, font: fonte, color: rgb(0.05, 0.05, 0.05) })
    })
  }
  if (resumo) await addSummaryPages(doc, resumo.info, resumo.itens)
  return doc.save()
}

/** Uma capa (a do primeiro), as páginas de todos e uma página final (a do último). */
export async function juntarApresentacoes(n: number, gerar: (i: number, paginaInicial: number) => Promise<Uint8Array>): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < n; i++) {
    const src = await PDFDocument.load(await gerar(i, i ? doc.getPageCount() : 1))
    const ids = src.getPageIndices().slice(i ? 1 : 0, i < n - 1 ? -1 : undefined)
    for (const p of await doc.copyPages(src, ids)) doc.addPage(p)
  }
  return doc.save()
}
