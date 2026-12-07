// Fase 4: comparação entre alternativas (A/B) do mesmo ambiente.
// Cada alternativa guarda as métricas e o mapa do plano útil; a diferença é
// B − A em lux, ponto a ponto.
import type { Celula, Metricas, CalcAmb } from './cad-calculo'

export interface Alternativa {
  id: number; rotulo: string; roomId: number; ambiente: string
  modo: 'rápido' | 'radiosidade'
  m: Metricas; cells: Celula[]; passo: number; poly: number[]; par: CalcAmb
  indPct: number | null // % do Em que vem da luz indireta (só na radiosidade)
}

export interface Diferenca { cells: Celula[]; passo: number; media: number; max: number; min: number }

/** B − A, nas células de B (A é lida pela célula mais próxima). */
export function diferenca(a: Alternativa, b: Alternativa): Diferenca {
  const pa = a.passo, mapa = new Map<string, number>()
  for (const c of a.cells) mapa.set(Math.floor(c.x / pa) + "," + Math.floor(c.y / pa), c.e)
  const cells: Celula[] = []
  let soma = 0, mx = -Infinity, mn = Infinity
  for (const c of b.cells) {
    const ea = mapa.get(Math.floor(c.x / pa) + "," + Math.floor(c.y / pa))
    if (ea === undefined) continue
    const d = c.e - ea
    cells.push({ x: c.x, y: c.y, e: d }); soma += d; mx = Math.max(mx, d); mn = Math.min(mn, d)
  }
  return { cells, passo: b.passo, media: cells.length ? soma / cells.length : 0, max: cells.length ? mx : 0, min: cells.length ? mn : 0 }
}

/** Cor da diferença: azul onde B tem menos luz, vermelho onde tem mais, cinza perto de zero. */
export function corDiferenca(d: number, esc: number): string {
  const t = Math.max(-1, Math.min(1, d / Math.max(esc, 1e-6)))
  if (t >= 0) return `rgb(${Math.round(90 + 150 * t)},${Math.round(90 - 50 * t)},${Math.round(90 - 50 * t)})`
  return `rgb(${Math.round(90 + 50 * t)},${Math.round(90 - 10 * t)},${Math.round(90 - 150 * t)})`
}

/** Linhas da tabela comparativa. */
export function tabela(alts: Alternativa[]): { rotulo: string; vals: string[] }[] {
  const f = (n: number, d = 0) => n.toFixed(d).replace('.', ',')
  return [
    { rotulo: 'Em (lux)', vals: alts.map(a => f(a.m.em)) },
    { rotulo: 'Emin / Emax (lux)', vals: alts.map(a => `${f(a.m.emin)} / ${f(a.m.emax)}`) },
    { rotulo: 'U0 (Emin/Em)', vals: alts.map(a => f(a.m.u0, 2)) },
    { rotulo: 'g2 (Emin/Emax)', vals: alts.map(a => f(a.m.g2, 2)) },
    { rotulo: 'Peças', vals: alts.map(a => String(a.m.pecas)) },
    { rotulo: 'Potência (W)', vals: alts.map(a => f(a.m.watts)) },
    { rotulo: 'W/m²', vals: alts.map(a => f(a.m.wm2, 1)) },
    { rotulo: 'Eficácia (lux·m²/W)', vals: alts.map(a => (a.m.watts ? f(a.m.eficacia, 1) : '—')) },
    { rotulo: 'Luz indireta no Em', vals: alts.map(a => (a.indPct === null ? '—' : f(a.indPct) + '%')) },
    { rotulo: 'Cálculo', vals: alts.map(a => a.modo) },
  ]
}
