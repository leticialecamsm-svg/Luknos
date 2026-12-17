// PDF e apresentação do projeto inteiro: junta o que cada desenho da pasta gerou.
import { PDFDocument } from 'pdf-lib'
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

export async function juntarPdfs(partes: Uint8Array[], resumo?: { info: CabecalhoResumo; itens: Item[] }): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const b of partes) {
    const src = await PDFDocument.load(b)
    for (const p of await doc.copyPages(src, src.getPageIndices())) doc.addPage(p)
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
