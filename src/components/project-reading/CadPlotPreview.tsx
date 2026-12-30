'use client'

// Prévia da plotagem: mostra a folha exatamente como vai sair, com os dados do
// carimbo e os ajustes de tamanho e posição da planta.
import { useEffect, useRef, useState } from 'react'
import { Building2, Calculator, CalendarDays, Crop, FileDown, FilePlus2, Frame, Lightbulb, List, Loader2, Maximize2, MapPin, Minus, Plug, Plus, RefreshCw, RotateCcw, RotateCw, Ruler, Sun, Tag, Trash2, Type, User, X, type LucideIcon, Zap } from 'lucide-react'
import { CadNomeArquivo } from './CadNomeArquivo'
import { cn } from '@/lib/utils'
import { CadAttach, AvisoAnexo, anexarPdf, nomeDaEtapa, type Anexo } from './CadAttach'
import { plotLayout, notaFontes, folhasDe, infoDaFolha, type Folha, NOTA_FONTES, SUBTITULO, PAPEIS, ESCALAS, type PlotInfo, type Papel, type Cores, type Giro } from '@/lib/project-reading/cad-plot'

interface Props {
  plot: PlotInfo
  setPlot: React.Dispatch<React.SetStateAction<PlotInfo>>
  unitToMeters: number
  nItens: number
  nItensFolhas: number[] // itens da legenda de cada folha
  paginaInicial?: number
  temAmbientes: boolean
  temFontes: boolean
  conteudo: unknown // muda quando o desenho muda
  build: () => Promise<Uint8Array | null>
  onDownload: (bytes: Uint8Array, manterAberto?: boolean, nome?: string) => void
  nomeArquivo: string
  onClose: () => void
  rotuloBaixar?: string // num projeto de vários desenhos: o botão confirma e passa pro próximo
  semResumo?: boolean // o resumo sai uma vez só, no fim do projeto
  onMarcar: (alvo?: 'nova' | number) => void // sem alvo: refaz o recorte da primeira folha
}

// textos que a página 1 passa pras outras, a não ser que a página tenha o seu
const HERDADOS = ['pavimento', 'observacao', 'subtitulo'] as const

const input = 'w-full text-sm border border-gray-200 rounded px-2 py-1 text-gray-800 bg-white'

export function CadPlotPreview({ plot, setPlot, unitToMeters, nItens, nItensFolhas, paginaInicial, temAmbientes, temFontes, conteudo, build, onDownload, nomeArquivo, onClose, onMarcar, rotuloBaixar, semResumo }: Props) {
  // anexar começa desligado a cada vez; a solicitação escolhida fica guardada no desenho
  const [anexar, setAnexar] = useState(false)
  const [envio, setEnvio] = useState<null | { pct?: number; erro?: string; feito?: Anexo }>(null)
  const enviando = envio?.pct !== undefined
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const bytes = useRef<Uint8Array | null>(null)
  const seq = useRef(0)
  const buildRef = useRef(build); buildRef.current = build
  const [busy, setBusy] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pagina, setPagina] = useState(paginaInicial ?? 1)
  const [total, setTotal] = useState(1)
  const [arrasto, setArrasto] = useState<null | { x: number; y: number; dx: number; dy: number }>(null)
  const set = (p: Partial<PlotInfo>) => setPlot(v => ({ ...v, ...p }))
  // folhas do PDF: as de planta vêm primeiro (páginas 1..N), depois o resumo
  const folhas = folhasDe(plot), nF = folhas.length
  const ativa = Math.max(0, Math.min(pagina, nF) - 1)
  const naPlanta = pagina <= nF // a página aberta é uma folha de planta (não o resumo)
  const fo: Folha | undefined = folhas[ativa]
  const nIt = nItensFolhas[ativa] ?? nItens
  /** Muda as opções só da folha aberta (a primeira fica nos campos de sempre, as outras em `extras`). */
  const setFolha = (p: Partial<Folha>) => setPlot(v => {
    // grava as outras páginas já resolvidas, pra mexer numa não mudar as demais
    const extras = folhasDe(v).slice(1)
    // o título só fica gravado na página que ganhou um próprio; as outras seguem o da página 1
    extras.forEach((x, i) => HERDADOS.forEach(k => { if (v.extras?.[i]?.[k] === undefined) delete x[k] }))
    if (ativa === 0) return { ...v, ...p, extras }
    return { ...v, extras: extras.map((x, i) => (i === ativa - 1 ? { ...x, ...p } : x)) }
  })
  const tituloProprio = ativa > 0 && plot.extras?.[ativa - 1]?.pavimento !== undefined
  const usarTituloDaPrimeira = () => setPlot(v => ({ ...v, extras: (v.extras ?? []).map((x, i) => { if (i !== ativa - 1) return x; const { pavimento: _, ...resto } = x; return resto }) }))
  const infoF = fo ? infoDaFolha(plot, fo) : plot
  const L = fo ? plotLayout(infoF, nIt, fo.area, unitToMeters) : null

  // textos esperam a digitação parar; ajustes da folha atualizam logo
  const textos = [plot.endereco, plot.proprietario, plot.escritorio, plot.data, plot.pavimento, ...folhasDe(plot).map(x => x.pavimento + '/' + x.subtitulo + '/' + x.observacao + '/' + notaFontes(infoDaFolha(plot, x)))].join('|')
  const folha = JSON.stringify([plot.semMetragem, plot.area, plot.papel, plot.escala, plot.legenda, plot.ambientes, plot.cores, plot.zoom, plot.desloc, plot.giro, plot.resumo, plot.legendaPos, plot.luz, plot.rotulos, plot.semFontes, plot.semCotas, plot.legendaCorte, plot.extras])
  const textosAntes = useRef(textos)
  useEffect(() => {
    if (!plot.area) return
    const digitando = textosAntes.current !== textos
    textosAntes.current = textos
    const n = ++seq.current
    setBusy(true)
    const timer = setTimeout(async () => {
      try {
        const out = await buildRef.current()
        if (n !== seq.current || !out) return
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
        const doc = await pdfjs.getDocument({ data: out.slice() }).promise
        const mostrar = Math.min(pagina, doc.numPages)
        setTotal(doc.numPages)
        const page = await doc.getPage(mostrar)
        const el = boxRef.current, cv = canvasRef.current
        if (n !== seq.current || !el || !cv) return
        const base = page.getViewport({ scale: 1 })
        const k = Math.min((el.clientWidth - 24) / base.width, (el.clientHeight - 24) / base.height)
        const dpr = window.devicePixelRatio || 1
        const vp = page.getViewport({ scale: k * dpr })
        // desenha fora da tela e só então troca, pra prévia não piscar
        const tmp = document.createElement('canvas'); tmp.width = vp.width; tmp.height = vp.height
        await page.render({ canvasContext: tmp.getContext('2d')!, viewport: vp }).promise
        if (n !== seq.current) return
        cv.width = tmp.width; cv.height = tmp.height
        cv.style.width = `${base.width * k}px`; cv.style.height = `${base.height * k}px`
        cv.getContext('2d')!.drawImage(tmp, 0, 0)
        bytes.current = out
        setErro(null); setArrasto(null); setBusy(false)
      } catch (e: any) {
        if (n === seq.current) { setErro(e?.message ?? 'Não consegui montar a prévia.'); setBusy(false) }
      }
    }, digitando ? 1100 : 250)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textos, folha, conteudo, nItens, pagina])

  const [nomeando, setNomeando] = useState(false) // pergunta o nome do arquivo antes de baixar
  const hoje = new Date().toLocaleDateString('pt-BR')
  async function baixar(nome: string) {
    const pdf = bytes.current
    if (!pdf || enviando) return
    setNomeando(false)
    const alvo = anexar && !rotuloBaixar ? plot.anexo : undefined
    onDownload(pdf, !!alvo, nome)
    if (!plot.dataFixada) set({ dataFixada: true })
    if (!alvo) return
    // data e hora no nome: cada envio fica como uma versão, sem se confundir com a anterior
    const agora = new Date()
    const quando = `${agora.toLocaleDateString('pt-BR').replace(/\//g, '-')} ${String(agora.getHours()).padStart(2, '0')}h${String(agora.getMinutes()).padStart(2, '0')}`
    setEnvio({ pct: 0 })
    try {
      await anexarPdf(alvo, `${nome} - ${quando}.pdf`.replace(/[\\/:*?"<>|]+/g, '-'), pdf, pct => setEnvio({ pct }))
      setEnvio({ feito: alvo })
    } catch (e: any) {
      setEnvio({ erro: e?.message ?? 'Não foi possível anexar o PDF.' })
    }
  }
  const zoom = fo?.zoom ?? 1
  const setZoom = (z: number) => setFolha({ zoom: Math.round(Math.max(0.3, Math.min(4, z)) * 100) / 100 })
  const giro = fo?.giro ?? 0
  const girar = (d: number) => setFolha({ giro: ((giro + d + 360) % 360) as Giro, zoom: 1, desloc: [0, 0] })
  // quanto a planta cresceria virada de lado (só faz sentido com escala livre)
  const ganho = L && fo && !plot.escala ? plotLayout({ ...infoF, giro: ((giro + 90) % 360) as Giro }, nIt, fo.area, unitToMeters).ptPorUnidade / L.ptPorUnidade : 1
  // quanto a planta cresceria com a legenda no outro lugar
  const outraPos = infoF.legendaPos === 'lado' ? 'baixo' : 'lado'
  const ganhoLegenda = L && fo && !plot.escala && infoF.legenda && nIt ? plotLayout({ ...infoF, legendaPos: outraPos }, nIt, fo.area, unitToMeters).ptPorUnidade / L.ptPorUnidade : 1
  const porLegenda = (legendaPos: 'baixo' | 'lado') => setFolha({ legendaPos, zoom: 1, desloc: [0, 0] })
  function soltar() {
    if (!arrasto || !canvasRef.current || !L) return
    if (!arrasto.dx && !arrasto.dy) { setArrasto(null); return }
    // pixels da prévia → pontos de A4
    const k = L.W / canvasRef.current.clientWidth / L.f
    const [x, y] = fo?.desloc ?? [0, 0]
    setFolha({ desloc: [x + arrasto.dx * k, y + arrasto.dy * k] })
  }

  const campo = (Icone: LucideIcon, k: 'proprietario' | 'endereco' | 'escritorio', nome: string) => (
    <label className="flex items-start gap-2" title={nome}><Icone className="w-4 h-4 mt-1.5 shrink-0 text-gray-400" />
      <textarea rows={1} value={plot[k]} onChange={e => set({ [k]: e.target.value })} onKeyDown={e => e.stopPropagation()} placeholder={nome} aria-label={nome} className={`${input} resize-y`} /></label>
  )
  /** Botão de liga/desliga com ícone: aceso = sai no papel. */
  const chip = (Icone: LucideIcon, nome: string, ligado: boolean, mudar: (v: boolean) => void, dica: string, desabilitado?: boolean) => (
    <button key={nome} type="button" title={dica} aria-pressed={ligado} disabled={desabilitado} onClick={() => mudar(!ligado)}
      className={cn('flex flex-col items-center gap-1 rounded-lg border py-2 text-[11px] leading-none disabled:opacity-40', ligado ? 'border-brand-500 bg-brand-50 text-brand-700 font-medium' : 'border-gray-200 text-gray-400 hover:bg-gray-50')}>
      <Icone className="w-4 h-4" />{nome}
    </button>
  )
  const botao = (Icone: LucideIcon, dica: string, fazer: () => void) => (
    <button type="button" title={dica} aria-label={dica} onClick={fazer} className="border border-gray-200 rounded-lg p-1.5 text-gray-600 hover:bg-gray-50"><Icone className="w-3.5 h-3.5" /></button>
  )
  const secao = 'text-[10px] font-semibold uppercase tracking-wide text-gray-400'
  const paginar = (i: number) => setPagina(i + 1)

  return (
    <div className="fixed inset-0 z-[80] bg-black/70 p-3 flex gap-3">
      <div ref={boxRef} className="relative flex-1 min-w-0 flex items-center justify-center overflow-hidden rounded-xl bg-gray-600"
        onWheel={e => { if (plot.area && !plot.escala && naPlanta) setZoom(zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06)) }}>
        {!plot.area && <button onClick={() => onMarcar()} className="text-sm font-medium bg-brand-600 text-white rounded-lg px-5 py-3">Marcar área na planta</button>}
        <canvas ref={canvasRef} className={cn('bg-white shadow-2xl select-none', !plot.area && 'hidden', arrasto ? 'cursor-grabbing' : 'cursor-grab')}
          style={{ transform: arrasto ? `translate(${arrasto.dx * 0.15}px, ${arrasto.dy * 0.15}px)` : undefined }}
          onPointerDown={e => { if (!naPlanta) return; (e.target as HTMLElement).setPointerCapture(e.pointerId); setArrasto({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 }) }}
          onPointerMove={e => { if (arrasto && e.buttons & 1) setArrasto({ ...arrasto, dx: e.clientX - arrasto.x, dy: e.clientY - arrasto.y }) }}
          onPointerUp={soltar} />
        {busy && plot.area && <span className="absolute top-3 left-3 flex items-center gap-1.5 text-xs bg-white/95 rounded-full px-3 py-1 text-gray-600"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Atualizando a prévia...</span>}
        {total > 1 && plot.area && (
          <div className="absolute top-3 right-3 flex items-center gap-2 text-xs bg-white/95 rounded-full px-2 py-1 text-gray-700">
            {folhas.map((_, i) => (
              <button key={i} onClick={() => setPagina(i + 1)} className={cn('rounded-full px-2.5 py-0.5', pagina === i + 1 && 'bg-brand-600 text-white')}>{nF > 1 ? `Planta ${i + 1}` : 'Planta'}</button>
            ))}
            {total > nF && <button onClick={() => setPagina(nF + 1)} className={cn('rounded-full px-2.5 py-0.5', pagina > nF && 'bg-brand-600 text-white')}>Resumo</button>}
            {total > nF + 1 && pagina > nF && <>
              <button disabled={pagina <= nF + 1} onClick={() => setPagina(p => p - 1)} className="px-1 disabled:opacity-30">‹</button>
              <span>{Math.min(pagina, total) - nF}/{total - nF}</span>
              <button disabled={pagina >= total} onClick={() => setPagina(p => p + 1)} className="px-1 disabled:opacity-30">›</button>
            </>}
          </div>
        )}
        {erro && <span className="absolute bottom-3 text-xs bg-red-50 text-red-600 rounded px-3 py-1">{erro}</span>}
        {plot.area && naPlanta && <span className="absolute bottom-3 right-3 text-[11px] text-white/80">Arraste a folha pra posicionar a planta · rodinha muda o tamanho</span>}
      </div>

      <div className="w-80 shrink-0 flex flex-col bg-white rounded-xl overflow-hidden">
        <div className="flex items-center px-4 py-3 border-b border-gray-100">
          <p className="text-sm font-bold text-navy flex items-center gap-1.5"><FileDown className="w-4 h-4 text-brand-500" /> Plotar PDF</p>
          <button onClick={onClose} className="ml-auto text-gray-400 hover:text-gray-700" title="Fechar"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {plot.area && (
            <div className="flex flex-wrap items-center gap-1.5">
              {folhas.map((_, i) => (
                <button key={i} onClick={() => paginar(i)} className={cn('rounded-lg px-2.5 py-1 text-xs border', naPlanta && ativa === i ? 'bg-brand-600 border-brand-600 text-white font-medium' : 'border-gray-200 text-gray-600')}>{i + 1}/{nF}</button>
              ))}
              {botao(FilePlus2, 'Nova página com outro recorte da planta', () => onMarcar('nova'))}
              {fo && botao(Plug, 'Nova página igual a esta, sem fontes e sem cotas', () => { setPlot(v => {
                const copia: Folha = { ...fo }, dela = ativa > 0 ? v.extras?.[ativa - 1] : undefined
                HERDADOS.forEach(k => { if (dela?.[k] === undefined) delete copia[k] })
                return { ...v, extras: [...(v.extras ?? []), { ...copia, semFontes: true, semCotas: true }] }
              }); setPagina(nF + 1) })}
              {fo && temFontes && botao(Zap, 'Nova página só com as fontes e os pontos de alimentação (pro instalador)', () => { setPlot(v => ({ ...v, extras: [...(v.extras ?? []), { ...fo, soFontes: true, semFontes: false, semCotas: true, luz: false, rotulos: false }] })); setPagina(nF + 1) })}
              {naPlanta && ativa > 0 && <span className="ml-auto">{botao(Trash2, 'Tirar esta página do PDF', () => { setPlot(v => ({ ...v, extras: (v.extras ?? []).filter((_, i) => i !== ativa - 1) })); setPagina(ativa) })}</span>}
            </div>
          )}

          {fo && naPlanta && (<>
            <div>
              <input aria-label="Linha acima do título" title="Linha fina acima do título" value={fo.subtitulo ?? plot.subtitulo ?? SUBTITULO} onChange={e => setFolha({ subtitulo: e.target.value })} onKeyDown={e => e.stopPropagation()} className={`${input} text-xs mb-1`} />
              {(ativa === 0 ? plot.subtitulo !== undefined && plot.subtitulo !== SUBTITULO : plot.extras?.[ativa - 1]?.subtitulo !== undefined) && <button type="button" onClick={() => setPlot(v => ativa === 0 ? { ...v, subtitulo: undefined } : { ...v, extras: (v.extras ?? []).map((x, i) => { if (i !== ativa - 1) return x; const { subtitulo: _, ...resto } = x; return resto }) })} className="block mb-1 text-[11px] text-brand-600 underline">{ativa === 0 ? 'voltar ao padrão' : 'usar o da página 1'}</button>}
              <label className="block text-xs font-semibold text-navy mb-1" htmlFor="titulo-planta">Título da planta</label>
              <input id="titulo-planta" value={fo.pavimento ?? plot.pavimento} onChange={e => setFolha({ pavimento: e.target.value })} onKeyDown={e => e.stopPropagation()} placeholder="Térreo, 1º pavimento..." className="w-full text-lg font-bold uppercase border-2 border-brand-400 rounded-lg px-3 py-2 text-navy bg-white" />
              {tituloProprio ? <button type="button" onClick={usarTituloDaPrimeira} className="mt-1 text-[11px] text-brand-600 underline">usar o da página 1</button>
                : nF > 1 && <p className="mt-1 text-[11px] text-gray-400">{ativa === 0 ? 'Vale para as outras páginas' : 'Igual à página 1 — digite para mudar só esta'}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-navy mb-1" htmlFor="obs-planta">Observações <span className="font-normal text-gray-400">(opcional)</span></label>
              <textarea id="obs-planta" rows={2} value={fo.observacao ?? plot.observacao ?? ''} onChange={e => setFolha({ observacao: e.target.value })} onKeyDown={e => e.stopPropagation()} placeholder="Aparece no carimbo, abaixo do título" className={`${input} resize-y`} />
              {ativa > 0 && plot.extras?.[ativa - 1]?.observacao !== undefined && <button type="button" onClick={() => setPlot(v => ({ ...v, extras: (v.extras ?? []).map((x, i) => { if (i !== ativa - 1) return x; const { observacao: _, ...resto } = x; return resto }) }))} className="text-[11px] text-brand-600 underline">usar a da página 1</button>}
            </div>

            <div className="space-y-1.5">
              <p className={secao}>O que aparece</p>
              <div className="grid grid-cols-3 gap-1.5">
                {chip(Plug, 'Fontes', !fo.semFontes, v => setFolha({ semFontes: !v }), 'Fontes e drivers')}
                {chip(Ruler, 'Cotas', !fo.semCotas, v => setFolha({ semCotas: !v }), 'Cotas')}
                {chip(List, 'Legenda', infoF.legenda, v => setFolha({ legenda: v }), `Legenda na prancha (${nIt} ${nIt === 1 ? 'item' : 'itens'})`)}
                {chip(Type, 'Ambientes', temAmbientes && !!infoF.ambientes, v => setFolha({ ambientes: v }), 'Nome e área dos ambientes', !temAmbientes)}
                {chip(Sun, 'Facho', !!infoF.luz, v => setFolha({ luz: v }), 'Facho de luz das luminárias')}
                {chip(Tag, 'Potência', !!infoF.rotulos, v => setFolha({ rotulos: v }), 'Nome e potência ao lado de cada luminária')}
              </div>
              {infoF.legenda && nIt > 0 && (<>
                <div className="flex rounded-lg border border-gray-200 overflow-hidden text-[11px]">
                  {([['baixo', 'Legenda embaixo'], ['lado', 'Ao lado']] as const).map(([v, nome]) => (
                    <button key={v} onClick={() => porLegenda(v)} className={cn('flex-1 py-1', (infoF.legendaPos ?? 'baixo') === v ? 'bg-brand-600 text-white font-medium' : 'text-gray-600 hover:bg-gray-50')}>{nome}</button>
                  ))}
                </div>
                {ganhoLegenda > 1.1 && <button onClick={() => porLegenda(outraPos)} className="w-full text-[11px] bg-amber-50 text-amber-700 rounded px-2 py-1 text-left">Planta {Math.round((ganhoLegenda - 1) * 100)}% maior com a legenda {outraPos === 'lado' ? 'ao lado' : 'embaixo'}. <u>Mudar</u></button>}
                <label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={!!fo.legendaCorte} onChange={e => setFolha({ legendaCorte: e.target.checked })} /> Só os itens deste recorte</label>
              </>)}
              {temFontes && !fo.semFontes && (
                <label className="flex items-start gap-2" title="Aviso das fontes (desta página)"><Plug className="w-4 h-4 mt-1.5 shrink-0 text-gray-400" />
                  <span className="flex-1"><textarea rows={2} aria-label="Aviso das fontes" value={notaFontes(infoF)} onChange={e => setFolha({ notaFontes: { ...infoF.notaFontes, [infoF.pavimento]: e.target.value } })} onKeyDown={e => e.stopPropagation()} className={`${input} text-xs resize-none`} />
                    {notaFontes(infoF) !== NOTA_FONTES && <button type="button" onClick={() => { const n = { ...infoF.notaFontes }; delete n[infoF.pavimento]; setFolha({ notaFontes: n }) }} className="text-[11px] text-brand-600 underline">voltar ao padrão</button>}</span>
                </label>
              )}
              <select aria-label="Cores no papel" value={infoF.cores} onChange={e => setFolha({ cores: e.target.value as Cores })} className={`${input} text-xs`}>
                <option value="ajustadas">Cores ajustadas pro papel</option>
                <option value="originais">Cores da tela</option>
                <option value="pb">Preto e branco</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <p className={secao}>Enquadramento</p>
              <div className="flex items-center gap-1.5">
                {!plot.escala && (<>
                  {botao(Minus, 'Diminuir a planta', () => setZoom(zoom / 1.1))}
                  <b className="w-10 text-center text-xs text-gray-700">{Math.round(zoom * 100)}%</b>
                  {botao(Plus, 'Aumentar a planta', () => setZoom(zoom * 1.1))}
                </>)}
                <span className="flex-1" />
                {botao(RotateCcw, 'Girar 90° pra esquerda', () => girar(-90))}
                {botao(RotateCw, `Girar 90° pra direita (agora ${giro}°)`, () => girar(90))}
                {botao(Maximize2, 'Ajustar e centralizar', () => set({ zoom: 1, desloc: [0, 0] }))}
                {botao(Crop, 'Marcar outra área', () => onMarcar(ativa))}
              </div>
              {ganho > 1.1 && <button onClick={() => girar(90)} className="w-full text-[11px] bg-amber-50 text-amber-700 rounded px-2 py-1 text-left">Planta {Math.round((ganho - 1) * 100)}% maior se girar. <u>Girar</u></button>}
              {L && !L.cabe && <p className="text-[11px] text-red-600">Não cabe inteira: use uma folha maior ou outra escala.</p>}
            </div>
          </>)}

          <div className="space-y-1.5">
            <p className={secao}>Carimbo</p>
            {campo(User, 'proprietario', 'Proprietário')}
            {campo(MapPin, 'endereco', 'Endereço da obra')}
            {campo(Building2, 'escritorio', 'Escritório responsável')}
            <div className="flex items-center gap-2" title="Data"><CalendarDays className="w-4 h-4 shrink-0 text-gray-400" />
              <input aria-label="Data" value={plot.data} onChange={e => set({ data: e.target.value, dataFixada: true })} onKeyDown={e => e.stopPropagation()} className={`${input} w-28`} />
              {plot.data !== hoje && <button type="button" onClick={() => set({ data: hoje })} className="flex items-center gap-1 text-[11px] text-brand-600 border border-brand-400 rounded-lg px-2 py-1 hover:bg-brand-50"><RefreshCw className="w-3 h-3" /> Atualizar data</button>}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className={secao}>Documento</p>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="flex items-center gap-2" title="Folha"><Frame className="w-4 h-4 shrink-0 text-gray-400" /><select aria-label="Folha" value={plot.papel} onChange={e => set({ papel: e.target.value as Papel })} className={`${input} text-xs`}>{Object.keys(PAPEIS).map(p => <option key={p}>{p}</option>)}</select></label>
              <label className="flex items-center gap-2" title="Escala"><Ruler className="w-4 h-4 shrink-0 text-gray-400" /><select aria-label="Escala" value={plot.escala} onChange={e => set({ escala: Number(e.target.value) })} className={`${input} text-xs`}>{ESCALAS.map(v => <option key={v} value={v}>{v ? `1/${v}` : 'Ajustar'}</option>)}</select></label>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {!semResumo && chip(Calculator, 'Resumo', !!plot.resumo, v => { set({ resumo: v }); setPagina(v ? nF + 1 : 1) }, 'Página extra pro orçamentista, com quantidades por ambiente e total', !nItens)}
              {chip(Lightbulb, 'Metragem', !plot.semMetragem, v => set({ semMetragem: !v }), 'Metros de perfil, fita e trilho na legenda e no resumo')}
            </div>
          </div>
          {!rotuloBaixar && <CadAttach ativo={anexar} setAtivo={v => { setAnexar(v); setEnvio(null) }} anexo={plot.anexo} setAnexo={a => { set({ anexo: a }); setEnvio(null) }} />}
        </div>
        <div className="border-t border-gray-100 p-3 space-y-2">
          {envio?.erro && <p className="text-xs text-red-600 bg-red-50 rounded px-2 py-1.5">O PDF foi baixado, mas não anexou: {envio.erro} Clique no botão pra tentar de novo.</p>}
          {envio?.feito && <AvisoAnexo anexo={envio.feito} />}
          <button onClick={() => { if (rotuloBaixar) void baixar(nomeArquivo); else setNomeando(true) }} disabled={!plot.area || busy || enviando || (!rotuloBaixar && anexar && !plot.anexo)} className="w-full flex items-center justify-center gap-1.5 text-sm font-medium bg-brand-600 text-white rounded-lg py-2.5 disabled:opacity-50">
            {busy || enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
            {enviando ? `Anexando... ${envio!.pct}%` : busy && plot.area ? 'Preparando...' : rotuloBaixar ? rotuloBaixar : !anexar ? 'Baixar PDF' : plot.anexo ? `Baixar e anexar em ${nomeDaEtapa(plot.anexo.etapa)}` : 'Escolha a solicitação'}
          </button>
        </div>
      </div>
      {nomeando && <CadNomeArquivo sugestao={nomeArquivo} onOk={n => { void baixar(n) }} onCancel={() => setNomeando(false)} />}
    </div>
  )
}
