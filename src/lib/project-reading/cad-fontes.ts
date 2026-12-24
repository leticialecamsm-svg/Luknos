// Bloco padrão das fontes ("Driver"): pequeno, e com uma cor para cada modelo.
import type { Shape, Edits } from './cad-state'

export const DRIVER_LARGURA = 0.26 // m
export const CORES_DRIVER = ['#ef4444', '#d946ef', '#eab308', '#22d3ee', '#22c55e', '#f97316', '#3b82f6', '#f472b6', '#14b8a6', '#a78bfa', '#84cc16', '#b45309']

/** Mesmo modelo = mesma potência, tensão e nome. */
export const modeloDaFonte = (s: Shape) => `${s.watts ?? 0}|${s.volt ?? 12}|${(s.spec?.name ?? '').trim().toLowerCase()}`

/** Cor de cada fonte: modelos iguais repetem a cor; cada modelo novo ganha a próxima (na ordem em que entrou). */
export function coresDasFontes(shapes: Shape[]): Map<number, string> {
  const porModelo = new Map<string, string>(), cores = new Map<number, string>()
  for (const s of shapes.filter(x => x.kind === 'fonte').sort((a, b) => a.id - b.id)) {
    const k = modeloDaFonte(s)
    if (!porModelo.has(k)) porModelo.set(k, CORES_DRIVER[porModelo.size % CORES_DRIVER.length])
    cores.set(s.id, s.cor ?? porModelo.get(k)!)
  }
  return cores
}

/** Fontes antigas (grandes) passam pro tamanho do bloco padrão, sem sair do lugar. */
export function padronizarFontes(e: Edits, unitToMeters: number): Edits {
  const w = DRIVER_LARGURA / unitToMeters
  if (!e.shapes.some(s => s.kind === 'fonte' && s.dentro === undefined && s.w !== w)) return e
  return { ...e, shapes: e.shapes.map(s => (s.kind === 'fonte' && s.dentro === undefined ? { ...s, w } : s)) }
}

export const DRIVER_ETIQUETA = 0.24 // m: etiqueta "Driver" de quem está dentro de uma luminária

/** Raio do anel em volta da luminária que tem driver: sobra um respiro entre a peça e o anel. */
export const raioDoAnel = (bb: [number, number, number, number]) => (Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2) * 1.4

/**
 * Driver alojado no buraco de uma luminária: a etiqueta dele fica logo fora do
 * anel, em cima à direita. Se a luminária sumir, ele volta a ser um bloco solto.
 * `caixa` devolve a caixa [x0,y0,x1,y1] da luminária, ou null se não existe.
 */
export function seguirLuminarias(e: Edits, caixa: (cp: number) => [number, number, number, number] | null, unitToMeters: number): Edits {
  const w = DRIVER_ETIQUETA / unitToMeters, ocupadas = new Map<number, number>()
  let mudou = false
  const shapes = e.shapes.map(s => {
    if (s.kind !== 'fonte' || s.dentro === undefined) return s
    const bb = e.cp.some(c => c.id === s.dentro) ? caixa(s.dentro) : null
    if (!bb) { mudou = true; return { ...s, dentro: undefined, w: DRIVER_LARGURA / unitToMeters } }
    const n = ocupadas.get(s.dentro) ?? 0; ocupadas.set(s.dentro, n + 1)
    const fora = raioDoAnel(bb) * Math.SQRT1_2, alto = w * 0.68
    const x = (bb[0] + bb[2]) / 2 + fora + w / 2, y = (bb[1] + bb[3]) / 2 + fora + alto / 2 + n * alto * 1.1
    if (s.w === w && Math.abs(s.pts[0] - x) < 1e-9 && Math.abs(s.pts[1] - y) < 1e-9) return s
    mudou = true
    return { ...s, pts: [x, y], w }
  })
  return mudou ? { ...e, shapes } : e
}
