// Camadas de luz: o projetista separa as luminárias em camadas (geral, destaque,
// marcenaria...) e liga/desliga cada uma, no desenho inteiro ou só num ambiente.
// Camada desligada some da planta e não entra no cálculo de luz.
import type { Edits, Shape, Cp } from './cad-state'
import { isRoom, polyArea, pointInPoly } from './cad-rooms'

export interface CamadaLuz { id: number; nome: string; cor: string; off?: boolean }
/** Id das luminárias que não foram postas em camada nenhuma. */
export const SEM_CAMADA = 0
export const CORES_CAMADA = ['#f59e0b', '#38bdf8', '#a78bfa', '#34d399', '#f472b6', '#fb7185', '#a3e635', '#2dd4bf']

export const ehLuminariaLinear = (s: Shape) => s.kind === 'perfil' || s.kind === 'fita' || s.kind === 'trilho' || s.kind === 'fonte'

/** Camada em que está; camada apagada volta a valer como "sem camada". */
export const camadaDe = (camadas: CamadaLuz[] | undefined, x: { camada?: number }) => (camadas?.some(c => c.id === x.camada) ? x.camada! : SEM_CAMADA)

function salaDoPonto(shapes: Shape[], x: number, y: number) {
  let sala: Shape | null = null, area = Infinity
  for (const s of shapes) {
    if (!isRoom(s) || !pointInPoly(s.pts, x, y)) continue
    const a = polyArea(s.pts)
    if (a < area) { area = a; sala = s }
  }
  return sala
}

/** A camada está desligada no desenho todo ou no ambiente onde a peça está? */
export function desligada(ed: Edits, camada: number, sala: Shape | null) {
  const global = camada === SEM_CAMADA ? !!ed.semCamadaOff : !!ed.camadas?.find(c => c.id === camada)?.off
  return global || !!sala?.camadasOff?.includes(camada)
}

export interface Onde { cp: (c: Cp) => [number, number] | null; shape: (s: Shape) => [number, number] | null }

/** O desenho sem o que está desligado. Devolve o mesmo objeto quando nada está desligado. */
export function soLigadas(ed: Edits, onde: Onde): Edits {
  const algo = ed.semCamadaOff || ed.camadas?.some(c => c.off) || ed.shapes.some(s => isRoom(s) && s.camadasOff?.length)
  if (!algo) return ed
  const some = (x: { camada?: number }, p: [number, number] | null) => desligada(ed, camadaDe(ed.camadas, x), p ? salaDoPonto(ed.shapes, p[0], p[1]) : null)
  const fora = new Set(ed.shapes.filter(s => ehLuminariaLinear(s) && some(s, onde.shape(s))).map(s => s.id))
  return {
    ...ed,
    cp: ed.cp.filter(c => !some(c, onde.cp(c))),
    // fonte some junto com a fita que ela alimenta
    shapes: ed.shapes.filter(s => !fora.has(s.id) && !(s.kind === 'fonte' && s.link !== undefined && fora.has(s.link))),
  }
}
