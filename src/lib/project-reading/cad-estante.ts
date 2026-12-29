// Estante: medidas vêm do nome do bloco; portas, nichos e luz ficam guardados na própria peça.
// É a única fonte: a vista e a marca na planta só desenham, e a legenda conta daqui (uma vez).

export interface Estante { w: number; d: number; a: number /* cm; 0 = até o teto */; n: number /* prateleiras */; k: number /* nichos lado a lado */ }
export type Luz = 'fita' | 'spot'
export interface CfgEstante {
  portas: string[] // vãos fechados, "linha,coluna" (linha 0 = de baixo)
  luz: Record<string, Luz>
  fita: string; wm: number; volt: number
  spot: string; spotW: string
}
export const CFG_PADRAO: CfgEstante = { portas: [], luz: {}, fita: 'Fita COB 10W 12V 3.000K', wm: 10, volt: 12, spot: 'Spot de marcenaria', spotW: '2W' }
const ATR = '_estante'

export const lerCfg = (attrs?: Record<string, string>): CfgEstante => {
  try { return { ...CFG_PADRAO, ...JSON.parse(attrs?.[ATR] ?? '{}') } } catch { return CFG_PADRAO }
}
export const gravarCfg = (attrs: Record<string, string> | undefined, cfg: CfgEstante) => ({ ...attrs, [ATR]: JSON.stringify(cfg) })

/** "… Estante 200 × 35 · altura 0 · 4 prat · 3 nichos" */
export function lerEstante(nome: string): Estante | null {
  const m = /Estante (\d+) × (\d+) · altura (\d+) · (\d+) prat · (\d+) nichos/.exec(nome)
  return m ? { w: +m[1], d: +m[2], a: +m[3], n: +m[4], k: +m[5] } : null
}

/** Vãos que ainda existem (a estante pode ter sido redimensionada depois). */
const existe = (e: Estante, chave: string) => { const [l, c] = chave.split(',').map(Number); return l >= 0 && l <= e.n && c >= 0 && c < e.k }
export const ESP = 0.018 // chapa, m
export const larguraDoVao = (e: Estante) => (e.w / 100 - ESP * (e.k + 1)) / e.k

export function resumoLuz(e: Estante, cfg: CfgEstante) {
  const acesos = Object.entries(cfg.luz).filter(([k]) => existe(e, k) && !cfg.portas.includes(k))
  const fitas = acesos.filter(([, t]) => t === 'fita').length, spots = acesos.length - fitas
  return { fitas, spots, metros: fitas * larguraDoVao(e) }
}

export interface TracoEstante { kind: 'rect' | 'line'; pts: number[]; fill: string | null; stroke: string }

/** Desenho de frente, com o canto inferior esquerdo em (u, z) e `uni` unidades do desenho por metro. O 1º traço é o contorno. */
export function desenharEstante(u: number, z: number, w: number, h: number, uni: number, e: Estante, cfg: CfgEstante, stroke: string): TracoEstante[] {
  const out: TracoEstante[] = [], esp = ESP * uni
  const ret = (x0: number, y0: number, x1: number, y1: number, fill: string | null, cor = stroke) => out.push({ kind: 'rect', pts: [u + x0, z + y0, u + x1, z + y0, u + x1, z + y1, u + x0, z + y1], fill, stroke: cor })
  ret(0, 0, w, h, '#d8c3a5')
  const linhas = e.n + 1, vw = (w - esp * (e.k + 1)) / e.k, vh = (h - esp * (linhas + 1)) / linhas
  for (let l = 0; l < linhas; l++) for (let c = 0; c < e.k; c++) {
    const x = esp + c * (vw + esp), y = esp + l * (vh + esp), chave = `${l},${c}`
    if (cfg.portas.includes(chave)) {
      ret(x, y, x + vw, y + vh, '#e8d9c0')
      const px = x + (c % 2 ? 0.05 * uni : vw - 0.05 * uni), meio = y + vh / 2, meia = Math.min(vh / 3, 0.08 * uni)
      out.push({ kind: 'line', pts: [px, z + meio - meia, px, z + meio + meia].map((v, i) => (i % 2 ? v : u + v)), fill: null, stroke })
      continue
    }
    ret(x, y, x + vw, y + vh, '#8a7458')
    const luz = cfg.luz[chave], topo = y + vh
    if (luz === 'fita') ret(x + vw * 0.04, topo - 0.022 * uni, x + vw * 0.96, topo - 0.008 * uni, '#fbbf24', '#f59e0b')
    if (luz === 'spot') ret(x + vw / 2 - 0.035 * uni, topo - 0.025 * uni, x + vw / 2 + 0.035 * uni, topo - 0.004 * uni, '#fbbf24', '#f59e0b')
    if (luz) for (const k of [0.3, 0.5, 0.7]) out.push({ kind: 'line', pts: [u + x + vw * k, z + topo - 0.04 * uni, u + x + vw * (k + (k - 0.5) * 0.35), z + topo - Math.min(vh * 0.4, 0.14 * uni)], fill: null, stroke: '#f59e0b' })
  }
  return out
}
