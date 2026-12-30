// Linha Vigo (embutir e sobrepor), desenhada aqui: os blocos vindos do AutoCAD
// ficavam deformados na conversão das hachuras. Um quadrado por foco, com o "X"
// do refletor e o foco aceso.
import type { LibBlock } from './cad'

const r5 = (v: number) => Math.round(v * 1e5) / 1e5
/** [potência, largura em metros, focos] — a mesma pegada nas duas versões */
const MODELOS = [[2, 0.045, 1], [4, 0.075, 2], [6, 0.105, 3], [10, 0.145, 5], [20, 0.28, 10], [30, 0.415, 15]] as const
const H = 0.045
export const SIMBOLO = 2
/** Matriz pra desenhar no tamanho real: os blocos Vigo (centrados na origem) são guardados ampliados. */
export function emEscalaReal(nome: string, xf: [number, number, number, number, number, number]): [number, number, number, number, number, number] {
  if (!/^Vigo (Embutir|Sobrepor) /.test(nome)) return xf
  const k = 1 / SIMBOLO
  return [xf[0] * k, xf[1] * k, xf[2] * k, xf[3] * k, xf[4], xf[5]]
}
export const ehVigo = (nome: string) => /^Vigo (Embutir|Sobrepor) /.test(nome)

/**
 * Matriz com que o bloco é desenhado. Na folha inteira os Vigos pequenos somem: fora da escala real
 * quem tiver menos de `minPx` de comprimento na tela cresce um pouco (no máximo 1,6×).
 */
export function xfNaPlanta(nome: string, xf: [number, number, number, number, number, number], pxPorUnidade: number, minPx: number, real: boolean, comprimento: number /* largura do bloco, m */): [number, number, number, number, number, number] {
  if (!ehVigo(nome)) return xf
  if (real) return emEscalaReal(nome, xf)
  const px = comprimento * Math.hypot(xf[0], xf[1]) * pxPorUnidade
  const k = px > 0 ? Math.max(1, Math.min(1.6, minPx / px)) : 1
  return [xf[0] * k, xf[1] * k, xf[2] * k, xf[3] * k, xf[4], xf[5]]
}

/** Cor padrão do que é de sobrepor (embutir fica no vinho). */
export const COR_SOBREPOR = '#14b8a6'

function vigo(nome: string, W: number, n: number, sobrepor: boolean): LibBlock {
  const segs: number[] = [], segC: number[] = [], fills: LibBlock['fills'] = []
  const linha = (p: [number, number][], fechada = true) => {
    const q = fechada ? [...p, p[0]] : p
    for (let i = 0; i + 1 < q.length; i++) { segs.push(r5(q[i][0]), r5(q[i][1]), r5(q[i + 1][0]), r5(q[i + 1][1])); segC.push(0) }
  }
  const ret = (x0: number, y0: number, x1: number, y1: number) => { const p: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; linha(p); return p }
  const anel = (p: [number, number][]) => p.flatMap(([x, y]) => [r5(x), r5(y)])
  // sobrepor = caixa de parede fina (dois contornos juntos); embutir = aba larga em volta
  const aba = sobrepor ? 0.0018 : 0.0045
  ret(-W / 2, -H / 2, W / 2, H / 2)
  ret(-W / 2 + aba, -H / 2 + aba, W / 2 - aba, H / 2 - aba)
  const passo = (W - 2 * aba) / n, alto = H / 2 - aba
  for (let i = 0; i < n; i++) {
    const x0 = -W / 2 + aba + passo * i, x1 = x0 + passo, cx = (x0 + x1) / 2, m = 0.0022
    if (i) linha([[x0, -alto], [x0, alto]], false)
    const q = ret(x0 + m, -alto + m, x1 - m, alto - m)
    fills.push({ rings: [anel(q)], c: 0, a: 0.35 })
    const raio = Math.min(passo, 2 * alto) * 0.29, k = raio * Math.SQRT1_2
    const nasPontas: [number, number][] = [[cx - k, -k], [cx + k, -k], [cx + k, k], [cx - k, k]]
    q.forEach((p, j) => linha([p, nasPontas[j]], false))
    const circulo = Array.from({ length: 32 }, (_, j): [number, number] => [cx + raio * Math.cos((j * Math.PI) / 16), raio * Math.sin((j * Math.PI) / 16)])
    fills.push({ rings: [anel(circulo)], c: 1, a: 1 }); linha(circulo)
  }
  // na planta o Vigo real (4,5 cm) some: o símbolo é desenhado no dobro do tamanho
  const g = (v: number) => r5(v * SIMBOLO)
  return { name: nome, unitToMeters: 1, cols: [sobrepor ? COR_SOBREPOR : '#74253a', '#f2e45a'], segs: segs.map(g), segC, texts: [], fills: fills.map(x => ({ ...x, rings: x.rings.map(a => a.map(g)) })), bbox: [g(-W / 2), g(-H / 2), g(W / 2), g(H / 2)] }
}

export function blocosVigo(): { data: LibBlock; family: string }[] {
  return (['Embutir', 'Sobrepor'] as const).flatMap(tipo => MODELOS.map(([w, larg, n]) => ({ family: `Vigo ${tipo}`, data: vigo(`Vigo ${tipo} ${w}W`, larg, n, tipo === 'Sobrepor') })))
}
