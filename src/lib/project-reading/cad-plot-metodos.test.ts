import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// O mesmo paint() desenha na tela e no PDF: tudo que ele chama no ctx precisa existir no PdfCanvas.
const ler = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

describe('PDF sabe desenhar tudo que a tela desenha', () => {
  const chamados = Array.from(new Set(Array.from(ler('../../components/project-reading/CadLab.tsx').matchAll(/\bctx\.([a-zA-Z]+)\(/g), m => m[1])))
  const plot = ler('./cad-plot.ts'), classe = plot.slice(plot.indexOf('export class PdfCanvas'), plot.indexOf('export function trimArea'))
  it.each(chamados)('%s', nome => expect(new RegExp(`(^\\s+|[;}]\\s+)${nome}\\(`, 'm').test(classe)).toBe(true))
})
