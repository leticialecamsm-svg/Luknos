// Leitura das cotas: medida repetida em peças alinhadas sai uma vez só,
// e cada número procura um lugar onde não cubra outro.

export type Caixa = [number, number, number, number] // x0, y0, x1, y1

export interface CotaMedida { id: number; a: [number, number]; b: [number, number]; grupo: string /* ambiente */ }

/** Ids das cotas que só repetem outra: mesma direção, mesmo começo e fim no eixo, mesmo ambiente. */
export function cotasRepetidas(cotas: CotaMedida[], tol: number, alcance: number): Set<number> {
  const vistas: { ang: number; de: number; ate: number; lado: number; grupo: string }[] = [], fora = new Set<number>()
  for (const c of cotas) {
    let ang = Math.atan2(c.b[1] - c.a[1], c.b[0] - c.a[0])
    if (ang < -0.01) ang += Math.PI
    if (ang > Math.PI - 0.01) ang -= Math.PI
    const ux = Math.cos(ang), uy = Math.sin(ang), pa = c.a[0] * ux + c.a[1] * uy, pb = c.b[0] * ux + c.b[1] * uy
    const v = { ang, de: Math.min(pa, pb), ate: Math.max(pa, pb), lado: c.a[1] * ux - c.a[0] * uy, grupo: c.grupo }
    if (vistas.some(o => o.grupo === v.grupo && Math.abs(o.ang - v.ang) < 0.02 && Math.abs(o.de - v.de) <= tol && Math.abs(o.ate - v.ate) <= tol && Math.abs(o.lado - v.lado) <= alcance)) fora.add(c.id)
    else vistas.push(v)
  }
  return fora
}

export interface Linha { id: number; p1: [number, number]; p2: [number, number]; texto: string }
export interface Rotulo { x: number; y: number; ang: number; caixa: Caixa }

const sobra = (a: Caixa, b: Caixa) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))

/** Posição (na tela) do número de cada cota. `virar` diz quando o texto ficaria de cabeça pra baixo. */
export function posicionarRotulos(linhas: Linha[], fonte: number, ocupado: Caixa[], virar: (ang: number) => boolean): Map<number, Rotulo> {
  const out = new Map<number, Rotulo>(), cheias = [...ocupado]
  const comp = (l: Linha) => Math.hypot(l.p2[0] - l.p1[0], l.p2[1] - l.p1[1])
  for (const l of [...linhas].sort((a, b) => comp(a) - comp(b))) { // as curtas primeiro: têm menos opção
    const L = comp(l), dir = Math.atan2(l.p2[1] - l.p1[1], l.p2[0] - l.p1[0]), ang = virar(dir) ? dir + Math.PI : dir
    const ux = Math.cos(dir), uy = Math.sin(dir), cima: [number, number] = [Math.sin(ang), -Math.cos(ang)]
    const larg = l.texto.length * fonte * 0.58, alt = fonte
    const meiaX = (Math.abs(Math.cos(ang)) * larg + Math.abs(Math.sin(ang)) * alt) / 2
    const meiaY = (Math.abs(Math.sin(ang)) * larg + Math.abs(Math.cos(ang)) * alt) / 2
    const dentro = [0, -0.3, 0.3].map(k => k * L), fora = [1, -1].map(s => s * (L / 2 + larg / 2 + fonte * 0.6))
    const aolongo = larg + 4 > L ? [...fora, ...dentro] : [...dentro, ...fora]
    let melhor: Rotulo | null = null, menor = Infinity
    busca: for (const d of aolongo) for (const lado of [1, -1]) {
      const x = (l.p1[0] + l.p2[0]) / 2 + ux * d + cima[0] * lado * fonte * 0.68
      const y = (l.p1[1] + l.p2[1]) / 2 + uy * d + cima[1] * lado * fonte * 0.68
      const caixa: Caixa = [x - meiaX, y - meiaY, x + meiaX, y + meiaY]
      const total = cheias.reduce((s, o) => s + sobra(caixa, o), 0)
      if (total < menor) { menor = total; melhor = { x, y, ang, caixa } }
      if (!total) break busca
    }
    out.set(l.id, melhor!); cheias.push(melhor!.caixa)
  }
  return out
}
