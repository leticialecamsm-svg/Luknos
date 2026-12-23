// Nome do ambiente: quebra em linhas e diminui a letra até caber dentro do próprio ambiente.
// Tudo nas coordenadas do texto (tela ou papel), com o ponto do nome na origem e o y pra baixo.

export interface LinhaRotulo { texto: string; y: number; tamanho: number }
export interface Rotulo { x: number; linhas: LinhaRotulo[]; cabe: boolean }

/** Trecho horizontal de dentro do polígono, na altura y, que contém (ou fica mais perto de) x = 0. */
function trecho(poly: number[], y: number): [number, number] | null {
  const xs: number[] = []
  for (let i = 0, n = poly.length; i < n; i += 2) {
    const x1 = poly[i], y1 = poly[i + 1], x2 = poly[(i + 2) % n], y2 = poly[(i + 3) % n]
    if ((y1 > y) !== (y2 > y)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1))
  }
  xs.sort((a, b) => a - b)
  let melhor: [number, number] | null = null, dist = Infinity
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const d = Math.max(xs[i], -xs[i + 1], 0)
    if (d < dist) { dist = d; melhor = [xs[i], xs[i + 1]] }
  }
  return melhor
}

/** Divide as palavras em n linhas deixando a mais comprida a menor possível. */
export function dividir(palavras: string[], n: number, largura: (t: string) => number): string[] {
  if (n <= 1 || palavras.length <= 1) return [palavras.join(' ')]
  let melhor: string[] = [], pior = Infinity
  for (let i = 1; i <= palavras.length - n + 1; i++) {
    const linhas = [palavras.slice(0, i).join(' '), ...dividir(palavras.slice(i), n - 1, largura)]
    const w = Math.max(...linhas.map(largura))
    if (w < pior) { pior = w; melhor = linhas }
  }
  return melhor
}

export function rotuloNoAmbiente(opts: {
  poly: number[]; nome: string; area: string; base: number; min: number
  /** largura do texto com letra de tamanho 1 */
  medir: (t: string) => number
  /** nome arrastado à mão: não muda de lugar na horizontal */
  fixo?: boolean
  /** o que o nome não deve cobrir (cotas, luminárias, spots): caixas [x0, y0, x1, y1] */
  obstaculos?: [number, number, number, number][]
}): Rotulo {
  const { poly, nome, area, base, min, medir, fixo, obstaculos = [] } = opts
  const palavras = nome.split(/\s+/).filter(Boolean)
  const montar = (nomes: string[], t: number) => {
    const todas = [...nomes.map(texto => ({ texto, tamanho: t })), { texto: area, tamanho: t * 0.8 }]
    let y = -todas.reduce((s, l) => s + l.tamanho * 1.15, 0) / 2
    return todas.map(l => { const meio = y + l.tamanho * 0.575; y += l.tamanho * 1.15; return { ...l, y: meio } })
  }
  const encaixar = (linhas: LinhaRotulo[], dx: number): number | null => {
    let esq = -Infinity, dir = Infinity
    const folga = linhas[0].tamanho * 0.25
    for (const l of linhas) for (const dy of [-0.45, 0, 0.45]) {
      const tr = trecho(dx ? poly.map((v, i) => (i % 2 ? v : v - dx)) : poly, l.y + dy * l.tamanho)
      if (!tr) return null
      esq = Math.max(esq, tr[0] + dx + folga); dir = Math.min(dir, tr[1] + dx - folga)
    }
    const w = Math.max(...linhas.map(l => medir(l.texto) * l.tamanho))
    if (dir - esq < w) return null
    if (fixo) return esq <= -w / 2 && dir >= w / 2 ? 0 : null
    return Math.min(Math.max(dx, esq + w / 2), dir - w / 2) // onde foi pedido; encosta pra dentro só se precisar
  }
  const coberto = (linhas: LinhaRotulo[], x: number) => linhas.some(l => {
    const w = medir(l.texto) * l.tamanho, m = l.tamanho * 0.5
    return obstaculos.some(([x0, y0, x1, y1]) => x1 > x - w / 2 && x0 < x + w / 2 && y1 > l.y - m && y0 < l.y + m)
  })
  // lugares a tentar, do mais perto ao mais longe do ponto do nome (em múltiplos do tamanho da letra)
  const lugares: [number, number][] = []
  for (const dx of [0, -2, 2, -4, 4, -7, 7, -11, 11]) for (const dy of [0, -1.5, 1.5, -3, 3, -4.5, 4.5, -6.5, 6.5, -9, 9]) lugares.push([dx, dy])
  lugares.sort((a, b) => Math.hypot(...a) - Math.hypot(...b))
  const maxLinhas = Math.max(1, Math.min(4, palavras.length))
  // 1ª volta: desvia do que está no caminho (antes de diminuir a letra, procura outro lugar); 2ª: se não tiver jeito, só cabe no ambiente
  for (const desviar of obstaculos.length && !fixo ? [true, false] : [false]) {
    for (let t = base; t >= (desviar ? Math.max(min, base * 0.6) : min) - 1e-9; t *= 0.9) {
      for (let n = 1; n <= maxLinhas; n++) {
        const centrado = montar(dividir(palavras, n, medir), t)
        for (const [kx, ky] of desviar ? lugares : lugares.slice(0, 1)) {
          const linhas = ky ? centrado.map(l => ({ ...l, y: l.y + ky * t })) : centrado, x = encaixar(linhas, kx * t)
          if (x !== null && !(desviar && coberto(linhas, x))) return { x, linhas, cabe: true }
        }
      }
    }
  }
  return { x: 0, linhas: montar(dividir(palavras, maxLinhas, medir), min), cabe: false }
}
