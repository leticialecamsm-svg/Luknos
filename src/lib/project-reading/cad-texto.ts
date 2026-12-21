/** Caixa de texto: quebra em linhas pela largura escolhida e calcula o tamanho da caixa (largura de letra ≈ 0,55 da altura, como no resto do lab). */
export const LARG_LETRA = 0.55
export const ESPACO_LINHA = 1.2

export interface CaixaTexto { linhas: string[]; w: number; alto: number }

export function linhasDoTexto(texto: string, h: number, caixaW?: number): string[] {
  const max = caixaW && caixaW > 0 ? Math.max(1, Math.floor(caixaW / (h * LARG_LETRA) + 1e-6)) : Infinity
  const out: string[] = []
  for (const par of (texto ?? '').split('\n')) {
    if (!Number.isFinite(max)) { out.push(par); continue }
    let atual = ''
    for (let palavra of par.split(' ')) {
      while (palavra.length > max) { // palavra maior que a caixa: parte no meio
        if (atual) { out.push(atual); atual = '' }
        out.push(palavra.slice(0, max)); palavra = palavra.slice(max)
      }
      if (!atual) atual = palavra
      else if ((atual + ' ' + palavra).length <= max) atual += ' ' + palavra
      else { out.push(atual); atual = palavra }
    }
    out.push(atual)
  }
  return out.length ? out : ['']
}

export function caixaDoTexto(s: { text?: string; h?: number; caixaW?: number }): CaixaTexto {
  const h = s.h ?? 0.1, linhas = linhasDoTexto(s.text ?? '', h, s.caixaW)
  const natural = Math.max(1, ...linhas.map(l => l.length)) * h * LARG_LETRA
  return { linhas, w: s.caixaW && s.caixaW > 0 ? Math.max(s.caixaW, h * LARG_LETRA) : natural, alto: linhas.length * h * ESPACO_LINHA }
}
