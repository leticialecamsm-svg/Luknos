// Desenha a planta num canvas de verdade (rápido, sem gerar centenas de milhares de operações de PDF)
// com as mesmas regras de cor e espessura do PDF (cad-plot): linhas mais finas, tons ajustados pro papel.
import { ink, paper, parseColor, type Cores } from './cad-plot'

const alfaDe = (c: string) => { const m = /^rgba\(\s*\d+,\s*\d+,\s*\d+,\s*([\d.]+)/.exec(c); return m ? Number(m[1]) : 1 }
const css = (rgb: [number, number, number], a = 1) => `rgba(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)},${a})`

/** Contexto que se comporta como o PdfCanvas (coordenadas em pt, espessuras ×escala, cores de papel), mas desenha num canvas real. */
export function ctxDePapel(real: CanvasRenderingContext2D, pxPorPt: number, lineScale: number, cores: Cores): CanvasRenderingContext2D {
  let fillRaw: unknown = '#000000', strokeRaw: unknown = '#000000', lw = 1
  const cor = (raw: unknown, f: typeof ink) => (typeof raw === 'string' ? css(f(parseColor(raw), cores), alfaDe(raw)) : raw)
  const aplicaFill = (f: typeof ink) => { real.fillStyle = cor(fillRaw, f) as string | CanvasGradient }
  const aplicaStroke = () => { real.strokeStyle = cor(strokeRaw, ink) as string }
  real.setTransform(pxPorPt, 0, 0, pxPorPt, 0, 0); real.lineCap = 'round'; real.lineJoin = 'round'
  const grad = (g: CanvasGradient): CanvasGradient => ({ addColorStop: (t: number, c: string) => g.addColorStop(t, css(paper(parseColor(c), cores), alfaDe(c))) })
  const wrap: Record<string, unknown> = {
    setTransform: () => real.setTransform(pxPorPt, 0, 0, pxPorPt, 0, 0),
    setLineDash: (d: number[]) => real.setLineDash(d.map(v => v * lineScale * 1.4)),
    fill: (...a: unknown[]) => { aplicaFill(paper); (real.fill as (...x: unknown[]) => void)(...a) },
    fillRect: (x: number, y: number, w: number, h: number) => { aplicaFill(paper); real.fillRect(x, y, w, h) },
    stroke: () => { aplicaStroke(); real.stroke() },
    strokeRect: (x: number, y: number, w: number, h: number) => { aplicaStroke(); real.strokeRect(x, y, w, h) },
    fillText: (t: string, x: number, y: number) => { aplicaFill(ink); real.fillText(t, x, y) },
    strokeText: () => {}, // o halo de leitura da tela não vale no papel
    createLinearGradient: (...a: [number, number, number, number]) => { const g = real.createLinearGradient(...a); const w = grad(g); return Object.assign(g, { addColorStop: w.addColorStop }) },
    createRadialGradient: (...a: [number, number, number, number, number, number]) => { const g = real.createRadialGradient(...a); const w = grad(g); return Object.assign(g, { addColorStop: w.addColorStop }) },
  }
  return new Proxy(real, {
    get(t, p: string) {
      if (p in wrap) return wrap[p]
      if (p === 'fillStyle') return fillRaw
      if (p === 'strokeStyle') return strokeRaw
      if (p === 'lineWidth') return lw
      const v = (t as unknown as Record<string, unknown>)[p]
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v
    },
    set(t, p: string, v) {
      if (p === 'fillStyle') { fillRaw = v; return true }
      if (p === 'strokeStyle') { strokeRaw = v; return true }
      if (p === 'lineWidth') { lw = v; t.lineWidth = Math.max(0.1, v * lineScale); return true }
      ;(t as unknown as Record<string, unknown>)[p] = v; return true
    },
  })
}
