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
  if (!e.shapes.some(s => s.kind === 'fonte' && s.w !== w)) return e
  return { ...e, shapes: e.shapes.map(s => (s.kind === 'fonte' ? { ...s, w } : s)) }
}
