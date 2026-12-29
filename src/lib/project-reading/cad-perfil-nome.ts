// Perfil e fita como a Luknos referencia: o nome é montado pelas escolhas.
import type { Spec } from './cad-state'

/** Largura em metros tirada da medida digitada ("25x14" = 25 mm); sem isso, fica a espessura desenhada. */
export function larguraDoPerfil(medida?: string): number | undefined {
  const mm = Number(/^\s*(\d+(?:[.,]\d+)?)\s*x/i.exec(medida ?? '')?.[1].replace(',', '.'))
  return mm >= 5 && mm <= 200 ? mm / 1000 : undefined
}
export const TIPOS_FITA = ['60 leds/m', '120 leds/m', '180 leds/m', '240 leds/m', 'COB'] as const
export const IPS = ['IP20', 'IP65', 'IP68'] as const
export const KELVINS = ['2700K', '3000K', '4000K', '6500K'] as const
export const CORES_FITA = ['#f59e0b', '#facc15'] // laranja e amarelo
const CORES_PERFIL = ['#38bdf8', '#a3e635', '#c084fc', '#f472b6', '#2dd4bf', '#fb7185', '#e5e7eb', '#818cf8']

const milhar = (k: string) => k.replace(/^(\d)(\d{3})\s*k$/i, '$1.$2K')

/** "Perfil 25x14 Embutir PT" (a metragem a legenda soma). */
export function nomeDoPerfil(s: Spec): string {
  return ['Perfil', s.perfilModelo, s.mounting, s.acabamento === 'Preto' ? 'PT' : s.acabamento === 'Branco' ? 'BR' : ''].filter(Boolean).join(' ')
}
/** "Fita 120 leds/m 10W 12V 3.000K IP20" */
export function nomeDaFita(s: Spec, wm: string, volt: number): string {
  return ['Fita', s.fitaTipo, wm.trim() ? `${wm.trim()}W` : '', `${volt}V`, milhar(s.light), s.ip].filter(Boolean).join(' ')
}
/** Primeira cor da paleta que ainda não está no desenho. */
export function corLivre(usadas: string[]): string {
  const u = new Set(usadas.map(c => c.toLowerCase()))
  return CORES_PERFIL.find(c => !u.has(c)) ?? CORES_PERFIL[u.size % CORES_PERFIL.length]
}
