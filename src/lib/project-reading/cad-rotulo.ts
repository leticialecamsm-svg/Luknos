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
}): Rotulo {
  const { poly, nome, area, base, min, medir, fixo } = opts
  const palavras = nome.split(/\s+/).filter(Boolean)
  const montar = (nomes: string[], t: number) => {
    const todas = [...nomes.map(texto => ({ texto, tamanho: t })), { texto: area, tamanho: t * 0.8 }]
    let y = -todas.reduce((s, l) => s + l.tamanho * 1.15, 0) / 2
    return todas.map(l => { const meio = y + l.tamanho * 0.575; y += l.tamanho * 1.15; return { ...l, y: meio } })
  }
  const encaixar = (linhas: LinhaRotulo[]): number | null => {
    let esq = -Infinity, dir = Infinity
    const folga = linhas[0].tamanho * 0.25
    for (const l of linhas) for (const dy of [-0.45, 0, 0.45]) {
      const tr = trecho(poly, l.y + dy * l.tamanho)
      if (!tr) return null
      esq = Math.max(esq, tr[0] + folga); dir = Math.min(dir, tr[1] - folga)
    }
    const w = Math.max(...linhas.map(l => medir(l.texto) * l.tamanho))
    if (dir - esq < w) return null
    if (fixo) return esq <= -w / 2 && dir >= w / 2 ? 0 : null
    return Math.min(Math.max(0, esq + w / 2), dir - w / 2) // no ponto do nome; encosta pra dentro só se precisar
  }
  const maxLinhas = Math.max(1, Math.min(4, palavras.length))
  for (let t = base; t >= min - 1e-9; t *= 0.9) {
    for (let n = 1; n <= maxLinhas; n++) {
      const linhas = montar(dividir(palavras, n, medir), t), x = encaixar(linhas)
      if (x !== null) return { x, linhas, cabe: true }
    }
  }
  return { x: 0, linhas: montar(dividir(palavras, maxLinhas, medir), min), cabe: false }
}
