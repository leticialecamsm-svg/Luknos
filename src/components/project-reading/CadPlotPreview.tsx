'use client'

// Prévia da plotagem: mostra a folha exatamente como vai sair, com os dados do
// carimbo e os ajustes de tamanho e posição da planta.
import { useEffect, useRef, useState } from 'react'
import { FileDown, Loader2, Minus, Plus, RotateCcw, RotateCw, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CadAttach, AvisoAnexo, anexarPdf, nomeDaEtapa, type Anexo } from './CadAttach'
import { plotLayout, notaFontes, folhasDe, infoDaFolha, type Folha, NOTA_FONTES, PAPEIS, ESCALAS, type PlotInfo, type Papel, type Cores, type Giro } from '@/lib/project-reading/cad-plot'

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
  onDownload: (bytes: Uint8Array, manterAberto?: boolean) => void
  nomeArquivo: string
  onClose: () => void
  rotuloBaixar?: string // num projeto de vários desenhos: o botão confirma e passa pro próximo
  semResumo?: boolean // o resumo sai uma vez só, no fim do projeto
  onMarcar: (alvo?: 'nova' | number) => void // sem alvo: refaz o recorte da primeira folha
}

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
    if (ativa === 0) return { ...v, ...p, extras }
    return { ...v, extras: extras.map((x, i) => (i === ativa - 1 ? { ...x, ...p } : x)) }
  })
  const infoF = fo ? infoDaFolha(plot, fo) : plot
  const L = fo ? plotLayout(infoF, nIt, fo.area, unitToMeters) : null

  // textos esperam a digitação parar; ajustes da folha atualizam logo
  const textos = [plot.endereco, plot.proprietario, plot.escritorio, plot.data, plot.pavimento, plot.desenho, ...folhasDe(plot).map(x => notaFontes(infoDaFolha(plot, x)))].join('|')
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

  async function baixar() {
    const pdf = bytes.current
    if (!pdf || enviando) return
    const alvo = anexar && !rotuloBaixar ? plot.anexo : undefined
    onDownload(pdf, !!alvo)
    if (!alvo) return
    // data e hora no nome: cada envio fica como uma versão, sem se confundir com a anterior
    const agora = new Date()
    const quando = `${agora.toLocaleDateString('pt-BR').replace(/\//g, '-')} ${String(agora.getHours()).padStart(2, '0')}h${String(agora.getMinutes()).padStart(2, '0')}`
    setEnvio({ pct: 0 })
    try {
      await anexarPdf(alvo, `${nomeArquivo} - ${quando}.pdf`.replace(/[\\/:*?"<>|]+/g, '-'), pdf, pct => setEnvio({ pct }))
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

  const area2 = (label: string, k: 'endereco' | 'proprietario' | 'escritorio', ph: string) => (
    <label className="block text-[11px] text-gray-500">{label}
      <textarea rows={2} value={plot[k]} onChange={e => set({ [k]: e.target.value })} onKeyDown={e => e.stopPropagation()} placeholder={ph} className={`${input} resize-none`} /></label>
  )
  const campo = (label: string, k: 'data' | 'pavimento' | 'desenho') => (
    <label className="text-[11px] text-gray-500">{label}<input value={plot[k]} onChange={e => set({ [k]: e.target.value })} onKeyDown={e => e.stopPropagation()} className={input} /></label>
  )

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

      <div className="w-80 shrink-0 overflow-y-auto bg-white rounded-xl p-4 space-y-2">
        <div className="flex items-center">
          <p className="text-sm font-bold text-navy flex items-center gap-1.5"><FileDown className="w-4 h-4 text-brand-500" /> Plotar PDF</p>
          <button onClick={onClose} className="ml-auto text-gray-400 hover:text-gray-700" title="Fechar"><X className="w-4 h-4" /></button>
        </div>
        {plot.area && (
          <div className="rounded-lg border border-gray-200 p-2 space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-gray-600">
              <span className="flex-1">Tamanho da planta</span>
              {plot.escala ? <span className="text-[11px] text-gray-400">definido pela escala</span> : (<>
                <button onClick={() => setZoom(zoom / 1.1)} className="border border-gray-200 rounded p-1"><Minus className="w-3 h-3" /></button>
                <b className="w-10 text-center">{Math.round(zoom * 100)}%</b>
                <button onClick={() => setZoom(zoom * 1.1)} className="border border-gray-200 rounded p-1"><Plus className="w-3 h-3" /></button>
              </>)}
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-600">
              <span className="flex-1">Girar planta</span>
              <button onClick={() => girar(-90)} className="border border-gray-200 rounded p-1" title="Girar 90° pra esquerda"><RotateCcw className="w-3 h-3" /></button>
              <b className="w-10 text-center">{giro}°</b>
              <button onClick={() => girar(90)} className="border border-gray-200 rounded p-1" title="Girar 90° pra direita"><RotateCw className="w-3 h-3" /></button>
            </div>
            {ganho > 1.1 && <button onClick={() => girar(90)} className="w-full text-[11px] bg-amber-50 text-amber-700 rounded px-2 py-1 text-left">Girando, a planta fica {Math.round((ganho - 1) * 100)}% maior. <u>Girar</u></button>}
            <div className="flex gap-2">
              <button onClick={() => set({ zoom: 1, desloc: [0, 0] })} className="flex-1 text-[11px] border border-gray-200 rounded py-1 text-gray-600">Ajustar e centralizar</button>
              <button onClick={() => onMarcar(naPlanta ? ativa : undefined)} className="flex-1 text-[11px] border border-brand-400 text-brand-600 rounded py-1">Marcar outra área</button>
            </div>
            {L && <p className={cn('text-[11px]', L.cabe ? 'text-gray-500' : 'text-red-600')}>Escala {L.rotuloEscala}{!L.cabe && ' — não cabe inteira: use uma folha maior ou outra escala'}{zoom > 1.001 && !plot.escala && ' — o que passar do quadro é cortado'}</p>}
          </div>
        )}
        {plot.area && naPlanta && fo && (
          <div className="rounded-lg border border-gray-200 p-2 space-y-1.5">
            <p className="text-xs font-semibold text-navy">Página {ativa + 1}{nF > 1 && ` de ${nF}`}</p>
            <label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={!!fo.semFontes} onChange={e => setFolha({ semFontes: e.target.checked })} /> Sem as fontes</label>
            <label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={!!fo.semCotas} onChange={e => setFolha({ semCotas: e.target.checked })} /> Sem as cotas</label>
            <label className="flex items-start gap-1.5 text-xs text-gray-600"><input type="checkbox" className="mt-0.5" checked={!!fo.legendaCorte} onChange={e => setFolha({ legendaCorte: e.target.checked })} /> <span>Legenda só com o que está neste recorte <span className="text-gray-400">({nIt} {nIt === 1 ? 'item' : 'itens'})</span></span></label>
        {temFontes && (
          <label className="block text-[11px] text-gray-500">Aviso das fontes (desta folha)
            <textarea rows={2} value={notaFontes(infoF)} onChange={e => setFolha({ notaFontes: { ...infoF.notaFontes, [plot.pavimento]: e.target.value } })} onKeyDown={e => e.stopPropagation()} className={`${input} resize-none`} />
            {notaFontes(infoF) !== NOTA_FONTES && <button type="button" onClick={() => { const n = { ...infoF.notaFontes }; delete n[plot.pavimento]; setFolha({ notaFontes: n }) }} className="text-brand-600 underline">voltar ao padrão</button>}
          </label>
        )}
        <label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={!!infoF.luz} onChange={e => setFolha({ luz: e.target.checked })} /> Facho de luz das luminárias</label>
        <label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={!!infoF.rotulos} onChange={e => setFolha({ rotulos: e.target.checked })} /> Nome e potência ao lado de cada luminária</label>
        <label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={infoF.legenda} onChange={e => setFolha({ legenda: e.target.checked })} /> Legenda na prancha ({nIt} {nIt === 1 ? 'item' : 'itens'})</label>
        {infoF.legenda && nIt > 0 && (
          <div className="pl-5 space-y-1">
            <div className="flex rounded-lg border border-gray-200 overflow-hidden text-[11px]">
              {([['baixo', 'Embaixo'], ['lado', 'Lado direito']] as const).map(([v, nome]) => (
                <button key={v} onClick={() => porLegenda(v)} className={cn('flex-1 py-1', (infoF.legendaPos ?? 'baixo') === v ? 'bg-brand-600 text-white font-medium' : 'text-gray-600 hover:bg-gray-50')}>{nome}</button>
              ))}
            </div>
            {ganhoLegenda > 1.1 && <button onClick={() => porLegenda(outraPos)} className="w-full text-[11px] bg-amber-50 text-amber-700 rounded px-2 py-1 text-left">Com a legenda {outraPos === 'lado' ? 'ao lado' : 'embaixo'}, a planta fica {Math.round((ganhoLegenda - 1) * 100)}% maior. <u>Mudar</u></button>}
          </div>
        )}
        {temAmbientes && <label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={infoF.ambientes} onChange={e => setFolha({ ambientes: e.target.checked })} /> Escrever nome e área dos ambientes</label>}
          <label className="block text-[11px] text-gray-500">Cores no papel
            <select value={infoF.cores} onChange={e => setFolha({ cores: e.target.value as Cores })} className={input}>
              <option value="ajustadas">Ajustadas pro papel (claras escurecem)</option>
              <option value="originais">Originais da tela</option>
              <option value="pb">Preto e branco</option>
            </select></label>
            <div className="flex flex-col gap-1 pt-0.5">
              <button onClick={() => { setPlot(v => ({ ...v, extras: [...(v.extras ?? []), { ...fo, semFontes: true, semCotas: true }] })); setPagina(nF + 1) }} className="text-[11px] border border-gray-200 rounded py-1 text-gray-700 hover:bg-gray-50">+ Página igual a esta, sem fontes e sem cotas</button>
              <button onClick={() => onMarcar('nova')} className="text-[11px] border border-brand-400 text-brand-600 rounded py-1 hover:bg-brand-50">+ Página de outro recorte da planta</button>
              {ativa > 0 && <button onClick={() => { setPlot(v => ({ ...v, extras: (v.extras ?? []).filter((_, i) => i !== ativa - 1) })); setPagina(ativa) }} className="text-[11px] text-red-600 underline text-left">Tirar esta página do PDF</button>}
            </div>
          </div>
        )}
        <p className="text-[11px] font-semibold text-navy pt-1">Vale pra todas as páginas</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] text-gray-500">Folha<select value={plot.papel} onChange={e => set({ papel: e.target.value as Papel })} className={input}>{Object.keys(PAPEIS).map(p => <option key={p}>{p}</option>)}</select></label>
          <label className="text-[11px] text-gray-500">Escala<select value={plot.escala} onChange={e => set({ escala: Number(e.target.value) })} className={input}>{ESCALAS.map(v => <option key={v} value={v}>{v ? `1/${v}` : 'Ajustar à folha'}</option>)}</select></label>
        </div>
        {!semResumo && <label className={cn('flex items-start gap-1.5 text-xs rounded-lg border p-2 cursor-pointer', plot.resumo ? 'border-brand-400 bg-brand-50 text-navy' : 'border-gray-200 text-gray-600', !nItens && 'opacity-50')}>
          <input type="checkbox" className="mt-0.5" disabled={!nItens} checked={!!plot.resumo} onChange={e => { set({ resumo: e.target.checked }); setPagina(e.target.checked ? nF + 1 : 1) }} />
          <span><b className="block">Incluir resumo para o orçamentista</b>Página extra com quantidades por ambiente e total geral{!nItens && ' (adicione itens ao projeto)'}</span>
        </label>}
        <label className={cn('flex items-start gap-1.5 text-xs rounded-lg border p-2 cursor-pointer', plot.semMetragem ? 'border-brand-400 bg-brand-50 text-navy' : 'border-gray-200 text-gray-600')}>
          <input type="checkbox" className="mt-0.5" checked={!!plot.semMetragem} onChange={e => set({ semMetragem: e.target.checked })} />
          <span><b className="block">Sem a metragem dos perfis</b>Legenda e resumo sem os metros de perfil, fita e trilho</span>
        </label>
        {area2('Endereço da obra', 'endereco', 'Condomínio, quadra, lote, cidade')}
        {area2('Proprietário', 'proprietario', 'Nome do cliente')}
        {area2('Escritório responsável', 'escritorio', 'Escritório e telefone')}
        <div className="grid grid-cols-3 gap-2">{campo('Data', 'data')}{campo('Pavimento', 'pavimento')}{campo('Desenho', 'desenho')}</div>
        {!rotuloBaixar && <CadAttach ativo={anexar} setAtivo={v => { setAnexar(v); setEnvio(null) }} anexo={plot.anexo} setAnexo={a => { set({ anexo: a }); setEnvio(null) }} />}
        <button onClick={baixar} disabled={!plot.area || busy || enviando || (!rotuloBaixar && anexar && !plot.anexo)} className="w-full text-sm font-medium bg-brand-600 text-white rounded-lg py-2 disabled:opacity-50">
          {enviando ? `Anexando... ${envio!.pct}%` : busy && plot.area ? 'Preparando...' : rotuloBaixar ? rotuloBaixar : !anexar ? 'Baixar PDF' : plot.anexo ? `Baixar e anexar em ${nomeDaEtapa(plot.anexo.etapa)}` : 'Escolha a solicitação'}
        </button>
        {envio?.erro && <p className="text-xs text-red-600 bg-red-50 rounded px-2 py-1.5">O PDF foi baixado, mas não anexou: {envio.erro} Clique no botão pra tentar de novo.</p>}
        {envio?.feito && <AvisoAnexo anexo={envio.feito} />}
      </div>
    </div>
  )
}
