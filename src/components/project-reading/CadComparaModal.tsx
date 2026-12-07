'use client'

// Fase 4: compara duas alternativas lado a lado, com mapa de diferença,
// tabela de métricas e relatório em PDF.
import { useEffect, useMemo, useRef, useState } from 'react'
import { corFalsa, type Celula } from '@/lib/project-reading/cad-calculo'
import { diferenca, corDiferenca, tabela, type Alternativa } from '@/lib/project-reading/cad-compara'
import { relatorioLuzPdf } from '@/lib/project-reading/cad-relatorio-luz'

function caixa(poly: number[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < poly.length; i += 2) { x0 = Math.min(x0, poly[i]); x1 = Math.max(x1, poly[i]); y0 = Math.min(y0, poly[i + 1]); y1 = Math.max(y1, poly[i + 1]) }
  return { x0, y0, x1, y1 }
}

/** Desenha um mapa de células num canvas (contorno do ambiente por cima). */
export function desenharMapa(cv: HTMLCanvasElement, largura: number, poly: number[], cells: Celula[], passo: number, cor: (e: number) => string, rotulos = true) {
  const b = caixa(poly), mx = 14, k = (largura - 2 * mx) / Math.max(b.x1 - b.x0, 0.5), altura = Math.round((b.y1 - b.y0) * k + 2 * mx)
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
  cv.width = largura * dpr; cv.height = altura * dpr; cv.style.width = largura + 'px'; cv.style.height = altura + 'px'
  const ctx = cv.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, largura, altura)
  const X = (x: number) => mx + (x - b.x0) * k, Y = (y: number) => altura - mx - (y - b.y0) * k
  for (const c of cells) { ctx.fillStyle = cor(c.e); ctx.fillRect(X(c.x - passo / 2), Y(c.y + passo / 2), passo * k + 0.7, passo * k + 0.7) }
  ctx.strokeStyle = '#111827'; ctx.lineWidth = 2; ctx.beginPath()
  for (let i = 0; i < poly.length; i += 2) { if (i) ctx.lineTo(X(poly[i]), Y(poly[i + 1])); else ctx.moveTo(X(poly[i]), Y(poly[i + 1])) }
  ctx.closePath(); ctx.stroke()
  if (rotulos) { // valores a cada 1 m
    ctx.fillStyle = '#111827'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'
    const visto = new Set<string>()
    for (const c of cells) { const kx = Math.round(c.x), ky = Math.round(c.y), key = kx + ',' + ky; if (!visto.has(key) && Math.hypot(c.x - kx, c.y - ky) < passo * 0.75) { visto.add(key); ctx.fillText(String(Math.round(c.e)), X(c.x), Y(c.y) + 3) } }
  }
  return altura
}

const png = (cv: HTMLCanvasElement) => { const b64 = cv.toDataURL('image/png').split(',')[1], bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u }

/** Gera e baixa o relatório em PDF de uma ou duas alternativas. */
export async function baixarRelatorio(A: Alternativa, B: Alternativa | null, nomeArquivo: string) {
  const lista = B ? [A, B] : [A]
  const dif = B ? diferenca(A, B) : null
  const mapas: Uint8Array[] = []
  for (const a of lista) { const c = document.createElement('canvas'); desenharMapa(c, 520, a.poly, a.cells, a.passo, e => corFalsa(e, a.par.meta)); mapas.push(png(c)) }
  let diferencaPng: Uint8Array | undefined
  if (dif && B) { const c = document.createElement('canvas'), esc = Math.max(Math.abs(dif.max), Math.abs(dif.min), 1); desenharMapa(c, 520, B.poly, dif.cells, dif.passo, e => corDiferenca(e, esc), false); diferencaPng = png(c) }
  const bytes = await relatorioLuzPdf({ titulo: `Relatório de iluminação — ${A.ambiente}`, subtitulo: nomeArquivo, data: new Date().toLocaleDateString('pt-BR') }, lista, { mapas, diferenca: diferencaPng })
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  const a = document.createElement('a'); a.href = url; a.download = `Luz - ${A.ambiente}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export function CadComparaModal({ alts, onRemover, onClose, nomeArquivo }: { alts: Alternativa[]; onRemover: (id: number) => void; onClose: () => void; nomeArquivo: string }) {
  const [ia, setIa] = useState(0), [ib, setIb] = useState(Math.min(1, alts.length - 1))
  const A = alts[ia], B = alts[ib], dois = alts.length > 1 && ia !== ib
  const dif = useMemo(() => (dois ? diferenca(A, B) : null), [A, B, dois])
  const cA = useRef<HTMLCanvasElement>(null), cB = useRef<HTMLCanvasElement>(null), cD = useRef<HTMLCanvasElement>(null)
  const LARG = 280

  useEffect(() => {
    if (cA.current && A) desenharMapa(cA.current, LARG, A.poly, A.cells, A.passo, e => corFalsa(e, A.par.meta))
    if (cB.current && B && dois) desenharMapa(cB.current, LARG, B.poly, B.cells, B.passo, e => corFalsa(e, B.par.meta))
    if (cD.current && dif && B) { const esc = Math.max(Math.abs(dif.max), Math.abs(dif.min), 1); desenharMapa(cD.current, LARG, B.poly, dif.cells, dif.passo, e => corDiferenca(e, esc)) }
  }, [A, B, dif, dois])

  const pdf = () => baixarRelatorio(A, dois ? B : null, nomeArquivo)

  const tab = tabela(dois ? [A, B] : [A])
  return (
    <div data-nozoom className="fixed inset-0 z-[70] p-3 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="w-full max-w-[680px] max-h-full overflow-y-auto bg-white rounded-xl shadow-2xl p-4 space-y-3" onClick={e => e.stopPropagation()} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') onClose() }}>
        <div className="flex items-center gap-2">
          <p className="text-sm font-bold text-navy flex-1">Comparar alternativas — {A.ambiente}</p>
          <button onClick={pdf} className="text-xs font-medium border border-brand-400 text-brand-600 rounded-lg px-2.5 py-1 hover:bg-brand-50">Relatório em PDF</button>
          <button onClick={onClose} className="text-xs text-gray-500">fechar</button>
        </div>
        <div className="flex flex-wrap gap-2 text-xs items-center">
          <label className="flex items-center gap-1">A <select value={ia} onChange={e => setIa(Number(e.target.value))} className="border border-gray-200 rounded px-1.5 py-1">{alts.map((a, i) => <option key={a.id} value={i}>{a.rotulo}</option>)}</select></label>
          {alts.length > 1 && <label className="flex items-center gap-1">B <select value={ib} onChange={e => setIb(Number(e.target.value))} className="border border-gray-200 rounded px-1.5 py-1">{alts.map((a, i) => <option key={a.id} value={i}>{a.rotulo}</option>)}</select></label>}
          <button onClick={() => { onRemover(A.id); setIa(0); setIb(0) }} className="text-[11px] text-red-600 underline ml-auto">apagar A</button>
          {dois && <button onClick={() => { onRemover(B.id); setIa(0); setIb(0) }} className="text-[11px] text-red-600 underline">apagar B</button>}
        </div>
        {alts.length < 2 && <p className="text-[11px] text-amber-800 bg-amber-50 rounded px-2 py-1">Só há uma alternativa guardada. Mude as luminárias (outro IES, outra quantidade) e clique em "Guardar como alternativa" de novo pra comparar.</p>}
        <div className="flex flex-wrap gap-3">
          <div><p className="text-[11px] font-semibold text-gray-600">A — {A.rotulo}</p><canvas ref={cA} className="rounded border border-gray-300" /></div>
          {dois && <div><p className="text-[11px] font-semibold text-gray-600">B — {B.rotulo}</p><canvas ref={cB} className="rounded border border-gray-300" /></div>}
          {dif && <div><p className="text-[11px] font-semibold text-gray-600">B − A (lux)</p><canvas ref={cD} className="rounded border border-gray-300" />
            <p className="text-[10px] text-gray-500 mt-1">média {dif.media >= 0 ? '+' : ''}{dif.media.toFixed(0)} lx · de {dif.min.toFixed(0)} a {dif.max >= 0 ? '+' : ''}{dif.max.toFixed(0)} lx<br />vermelho: B com mais luz · azul: B com menos</p></div>}
        </div>
        <table className="w-full text-xs">
          <thead><tr className="text-left text-gray-500 border-b border-gray-200"><th className="py-1 font-medium"></th><th className="font-medium">A</th>{dois && <th className="font-medium">B</th>}</tr></thead>
          <tbody>{tab.map(l => <tr key={l.rotulo} className="border-b border-gray-100"><td className="py-1 text-gray-600">{l.rotulo}</td>{l.vals.map((v, i) => <td key={i} className="font-semibold text-gray-800">{v}</td>)}</tr>)}</tbody>
        </table>
        <p className="text-[10px] text-gray-400">Custo por lux ainda não entra: depende de ligar os blocos aos preços do catálogo.</p>
      </div>
    </div>
  )
}
