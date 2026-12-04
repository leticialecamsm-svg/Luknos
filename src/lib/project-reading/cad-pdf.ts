// PDF vetorial → DXF, no navegador. Lê os traços e textos de uma página do
// PDF (exportado do AutoCAD/Revit etc.) e escreve um DXF simples que o lab
// abre como qualquer outro. A escala real se acerta depois no lab, com
// "Escalar" (duas pontas de uma medida conhecida).

/** Escala de partida: supõe prancha em 1:50 (texto de 2,5 mm vira 12,5 cm), o que deixa as medidas plausíveis até calibrar. */
export const PDF_ESCALA_INICIAL = 50
const PT_MM = 25.4 / 72

type M = [number, number, number, number, number, number]
const mul = (a: M, b: M): M => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
]

export interface PdfTraco { pts: number[]; fechado: boolean; cor: string }
export interface PdfTexto { x: number; y: number; h: number; rot: number; text: string }
export interface PdfPagina { tracos: PdfTraco[]; textos: PdfTexto[] }

// cores próximas viram a mesma camada (o AutoCAD costuma plotar em poucas cores)
const ACI: [number, number, number, number][] = [
  [1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255],
  [7, 0, 0, 0], [8, 128, 128, 128], [9, 192, 192, 192], [30, 255, 127, 0], [140, 0, 127, 255], [210, 255, 0, 127],
]
export function aciMaisProxima(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  if (r > 235 && g > 235 && b > 235) return 7 // branco no papel = preto no CAD
  let best = 7, d = Infinity
  for (const [i, R, G, B] of ACI) { const e = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2; if (e < d) { d = e; best = i } }
  return best
}

const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')

/** Lê os traços (em pontos do PDF, y pra cima) e os textos de uma página. */
export async function lerPaginaPdf(pdfjs: any, page: any): Promise<PdfPagina> {
  const OPS = pdfjs.OPS
  const ol = await page.getOperatorList()
  const tracos: PdfTraco[] = []
  let ctm: M = [1, 0, 0, 1, 0, 0]
  let stroke = '#000000', fill = '#000000'
  const pilha: { ctm: M; stroke: string; fill: string }[] = []
  let pend: { pts: number[]; fechado: boolean }[] = []
  const tp = (x: number, y: number) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]]

  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i], a = ol.argsArray[i]
    switch (fn) {
      case OPS.save: pilha.push({ ctm, stroke, fill }); break
      case OPS.restore: { const s = pilha.pop(); if (s) ({ ctm, stroke, fill } = s); break }
      case OPS.transform: ctm = mul(ctm, a as M); break
      case OPS.paintFormXObjectBegin: pilha.push({ ctm, stroke, fill }); if (a?.[0]) ctm = mul(ctm, a[0] as M); break
      case OPS.paintFormXObjectEnd: { const s = pilha.pop(); if (s) ({ ctm, stroke, fill } = s); break }
      case OPS.setStrokeRGBColor: stroke = hex(a[0], a[1], a[2]); break
      case OPS.setFillRGBColor: fill = hex(a[0], a[1], a[2]); break
      case OPS.setStrokeGray: stroke = hex(a[0] * 255, a[0] * 255, a[0] * 255); break
      case OPS.setFillGray: fill = hex(a[0] * 255, a[0] * 255, a[0] * 255); break
      case OPS.constructPath: {
        const [ops, args] = a as [number[], number[]]
        let cur: number[] | null = null, x = 0, y = 0
        const fecha = () => { if (cur && cur.length >= 4) pend.push({ pts: cur, fechado: false }); cur = null }
        for (let k = 0, j = 0; k < ops.length; k++) {
          switch (ops[k]) {
            case OPS.rectangle: {
              fecha()
              const [x0, y0, w, h] = [args[j++], args[j++], args[j++], args[j++]]
              pend.push({ pts: [...tp(x0, y0), ...tp(x0 + w, y0), ...tp(x0 + w, y0 + h), ...tp(x0, y0 + h)], fechado: true })
              x = x0; y = y0; break
            }
            case OPS.moveTo: fecha(); x = args[j++]; y = args[j++]; cur = [...tp(x, y)]; break
            case OPS.lineTo: x = args[j++]; y = args[j++]; (cur ??= [...tp(x, y)]).push(...tp(x, y)); break
            case OPS.curveTo: case OPS.curveTo2: case OPS.curveTo3: {
              let c1x, c1y, c2x, c2y, ex, ey
              if (ops[k] === OPS.curveTo) { [c1x, c1y, c2x, c2y, ex, ey] = args.slice(j, j + 6); j += 6 }
              else if (ops[k] === OPS.curveTo2) { c1x = x; c1y = y; [c2x, c2y, ex, ey] = args.slice(j, j + 4); j += 4 }
              else { [c1x, c1y, ex, ey] = args.slice(j, j + 4); c2x = ex; c2y = ey; j += 4 }
              cur ??= [...tp(x, y)]
              for (let s = 1; s <= 8; s++) {
                const t = s / 8, u = 1 - t
                const px = u * u * u * x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * ex
                const py = u * u * u * y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * ey
                cur.push(...tp(px, py))
              }
              x = ex; y = ey; break
            }
            case OPS.closePath: if (cur) { pend.push({ pts: cur, fechado: true }); cur = null } break
          }
        }
        fecha()
        break
      }
      // pintura: traço → cor do traço; só preenchimento → contorno na cor do preenchimento
      case OPS.stroke: case OPS.closeStroke:
      case OPS.fill: case OPS.eoFill: case OPS.fillStroke: case OPS.eoFillStroke:
      case OPS.closeFillStroke: case OPS.closeEOFillStroke: {
        const soFill = fn === OPS.fill || fn === OPS.eoFill
        const cor = soFill ? fill : stroke
        if (cor !== '#ffffff') for (const p of pend) tracos.push({ ...p, fechado: p.fechado || fn === OPS.closeStroke, cor })
        pend = []
        break
      }
      case OPS.endPath: pend = []; break // recorte (clip): não desenha
    }
  }

  const tc = await page.getTextContent()
  const textos: PdfTexto[] = []
  for (const it of tc.items as any[]) {
    const s = (it.str ?? '').trim(); if (!s) continue
    const [a, b, c, d, e, f] = it.transform as number[]
    const h = Math.hypot(c, d); if (!h) continue
    textos.push({ x: e, y: f, h, rot: (Math.atan2(b, a) * 180) / Math.PI, text: s })
  }
  // página girada no PDF (/Rotate): gira o desenho pra ficar como aparece na tela
  const R = ((page.rotate ?? 0) % 360 + 360) % 360
  if (R) {
    const f = (-R * Math.PI) / 180, c = Math.round(Math.cos(f)), sn = Math.round(Math.sin(f))
    for (const t of tracos) for (let i = 0; i < t.pts.length; i += 2) { const x = t.pts[i], y = t.pts[i + 1]; t.pts[i] = c * x - sn * y; t.pts[i + 1] = sn * x + c * y }
    for (const t of textos) { const x = t.x, y = t.y; t.x = c * x - sn * y; t.y = sn * x + c * y; t.rot -= R }
  }
  return { tracos, textos }
}

/** Escreve o DXF (R12, em mm, numa escala 1:k da prancha). Uma camada por cor + uma de textos. */
export function paginaParaDxf(p: PdfPagina, k = PDF_ESCALA_INICIAL): string {
  const f = PT_MM * k
  const n = (v: number) => (Math.round(v * f * 1000) / 1000).toString()
  const camadas = new Map<number, string>()
  const camada = (cor: string) => { const i = aciMaisProxima(cor); if (!camadas.has(i)) camadas.set(i, `PDF-COR-${i}`); return camadas.get(i)! }
  const ent: string[] = []
  for (const t of p.tracos) {
    const L = camada(t.cor), q = t.pts
    if (q.length === 4) { ent.push(`0\nLINE\n8\n${L}\n10\n${n(q[0])}\n20\n${n(q[1])}\n11\n${n(q[2])}\n21\n${n(q[3])}`); continue }
    const v: string[] = []
    for (let i = 0; i < q.length; i += 2) v.push(`0\nVERTEX\n8\n${L}\n10\n${n(q[i])}\n20\n${n(q[i + 1])}`)
    ent.push(`0\nPOLYLINE\n8\n${L}\n66\n1\n70\n${t.fechado ? 1 : 0}\n${v.join('\n')}\n0\nSEQEND\n8\n${L}`)
  }
  for (const t of p.textos) {
    // acentos: \U+XXXX é o jeito que o DXF R12 entende sem depender da página de código
    const txt = t.text.replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, ch => '\\U+' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'))
    ent.push(`0\nTEXT\n8\nPDF-TEXTO\n10\n${n(t.x)}\n20\n${n(t.y)}\n40\n${n(t.h * 0.8)}\n1\n${txt}${t.rot ? `\n50\n${t.rot.toFixed(3)}` : ''}`)
  }
  const layers = Array.from(camadas.entries()).map(([c, nm]) => `0\nLAYER\n2\n${nm}\n70\n0\n62\n${c}\n6\nCONTINUOUS`)
  layers.push('0\nLAYER\n2\nPDF-TEXTO\n70\n0\n62\n8\n6\nCONTINUOUS')
  return [
    '0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n4\n0\nENDSEC',
    `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${layers.length}\n${layers.join('\n')}\n0\nENDTAB\n0\nENDSEC`,
    `0\nSECTION\n2\nENTITIES\n${ent.join('\n')}\n0\nENDSEC`,
    '0\nEOF\n',
  ].join('\n')
}

/** Abre o PDF, converte a página escolhida e devolve um File .dxf pronto pro lab. */
export async function pdfParaDxf(file: File, pagina = 1): Promise<{ dxf: File; paginas: number; tracos: number; textos: number }> {
  const pdfjs: any = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const page = await doc.getPage(Math.min(Math.max(1, pagina), doc.numPages))
  const p = await lerPaginaPdf(pdfjs, page)
  if (p.tracos.length < 20) throw new Error('Este PDF não tem desenho em linhas (parece escaneado ou imagem). Só dá pra converter PDF exportado do AutoCAD/Revit.')
  const nome = file.name.replace(/\.pdf$/i, '') + (doc.numPages > 1 ? ` (pág ${pagina})` : '') + '.dxf'
  const dxf = new File([paginaParaDxf(p)], nome, { type: 'application/dxf' })
  return { dxf, paginas: doc.numPages, tracos: p.tracos.length, textos: p.textos.length }
}
