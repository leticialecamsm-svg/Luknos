'use client'
// Editor da apresentação: mostra o PDF exatamente como vai sair e deixa trocar as imagens
// direto em cima das páginas (clicar, colar com Ctrl+V, escolher arquivo), marcar onde cada
// luminária está na imagem e voltar pra planta / foto do catálogo.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { PALETA_HEX, LAYOUT, mapaPaginas, type AmbienteApres, type PaginaMapa } from '@/lib/project-reading/cad-apresentacao'
import { describe } from '@/lib/project-reading/cad-legend'

export interface Marca { n: number; fx: number; fy: number }
export interface ApresState {
  titulo: string; cliente: string; endereco: string
  imgAmb?: Record<string, string>; imgProd?: Record<string, string>; marcasImg?: Record<string, Marca[]>
  ocultos?: string[]; nomes?: Record<string, string>; semLuz?: string[]; mostrarCard?: boolean
}
type Alvo = { k: 'amb'; amb: string } | { k: 'prod'; key: string; nome: string } | null

interface Props {
  apres: ApresState
  setApres: (fn: (a: ApresState) => ApresState) => void
  dados: (a: ApresState) => AmbienteApres[]
  gerar: (a: ApresState, ambs: AmbienteApres[]) => Promise<Uint8Array>
  salvar: (a: ApresState) => Promise<boolean>
  onClose: () => void
  onBaixou: () => void
  /** Páginas já desenhadas (vale enquanto o desenho não muda); sobrevive ao fechar e abrir de novo. */
  cachePaginas: Map<string, string>
}

const { W, H, quadros, LX, TOP, LH, fotoX, fotoTam, fotoDy } = LAYOUT
/** Campo que só avisa o resto depois de um instante parado (ou ao sair), pra digitar sem travar. */
function CampoAdiado({ valor, aoMudar, className, ms = 600 }: { valor: string; aoMudar: (v: string) => void; className?: string; ms?: number }) {
  const [v, setV] = useState(valor)
  const ultimo = useRef(valor), t = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => { if (valor !== ultimo.current) { ultimo.current = valor; setV(valor) } }, [valor])
  const enviar = (x: string) => { if (t.current) clearTimeout(t.current); t.current = null; if (x !== ultimo.current) { ultimo.current = x; aoMudar(x) } }
  return <input value={v} className={className} onChange={e => { setV(e.target.value); if (t.current) clearTimeout(t.current); const x = e.target.value; t.current = setTimeout(() => enviar(x), ms) }} onBlur={() => enviar(v)} onKeyDown={e => { if (e.key === 'Enter') enviar(v) }} />
}
const pc = (v: number, tot: number) => `${(v / tot) * 100}%`

export function CadApresentacaoEditor({ apres, setApres, dados, gerar, salvar, onClose, onBaixou, cachePaginas }: Props) {
  const [paginas, setPaginas] = useState<string[]>([])
  const [mapa, setMapa] = useState<PaginaMapa[]>([])
  const [ambs, setAmbs] = useState<AmbienteApres[]>([])
  const [atualizando, setAtualizando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<Alvo>(null)
  const [marcandoN, setMarcandoN] = useState<number | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [todos, setTodos] = useState<{ key: string; nome: string }[]>([])
  const [tempos, setTempos] = useState<string>('')
  const [salvo, setSalvo] = useState<'ok' | 'salvando' | 'erro' | null>(null)
  const bytesRef = useRef<Uint8Array | null>(null)
  const cachePag = useRef(cachePaginas) // página desenhada, por assinatura do conteúdo
  const dims = useRef(new Map<string, { w: number; h: number }>())
  const [, tick] = useState(0)
  // imagens que vieram salvas ainda não têm as medidas: carrega pra poder marcar
  useEffect(() => {
    for (const u of Object.values(apres.imgAmb ?? {})) {
      if (dims.current.has(u)) continue
      const im = new Image(); im.onload = () => { dims.current.set(u, { w: im.naturalWidth, h: im.naturalHeight }); tick(n => n + 1) }; im.src = u
    }
  }, [apres.imgAmb])
  const ficha = useRef(0)
  const apresRef = useRef(apres); apresRef.current = apres
  const alvoRef = useRef<Alvo>(null); alvoRef.current = alvo

  // ── gera o PDF de verdade e desenha as páginas (debounce: o PDF leva um instante) ──
  const chave = JSON.stringify([apres.titulo, apres.cliente, apres.endereco, Object.entries(apres.imgAmb ?? {}).map(([k, v]) => [k, v.length]), Object.entries(apres.imgProd ?? {}).map(([k, v]) => [k, v.length]), apres.marcasImg, apres.ocultos, apres.nomes, apres.semLuz, apres.mostrarCard])
  useEffect(() => {
    const minha = ++ficha.current
    setAtualizando(true)
    const t = setTimeout(async () => {
      try {
        const T0 = performance.now(), a = apresRef.current, lista = dados(a), T1 = performance.now()
        if (!lista.length && !(a.ocultos?.length)) { setErro('Nenhum ambiente com produtos. Marque os ambientes (aba Ambientes) e coloque as luminárias dentro deles.'); setAtualizando(false); return }
        const bytes = await gerar(a, lista), T2 = performance.now()
        if (minha !== ficha.current) return
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
        const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise
        // cada página tem uma "assinatura" do que ela mostra: só redesenha as que mudaram
        const mp = mapaPaginas(lista), str = (x: unknown) => JSON.stringify(x, (_, y) => (typeof y === 'string' && y.length > 400 ? `#${y.length}:${y.slice(0, 30)}${y.slice(-30)}` : y))
        const sigs = mp.map((m, i) => {
          if (m.tipo === 'capa') return str(['capa', a.titulo, a.cliente, a.endereco, lista.length])
          if (m.tipo === 'fim') return str(['fim', i])
          const am = lista[m.amb!]
          return str([i, am.nome, am.areaM2, am.luz, am.avaliacao, am.imagem, am.marcasImagem, am.produtos.length, (m.chaves ?? []).map(k => { const p = am.produtos.find(x => x.item.key === k)!; return [k, p.qtd, p.metros, p.titulo, p.item.produto?.foto, describe(p.item)] })])
        })
        const imgs: string[] = new Array(doc.numPages).fill('')
        const cache = cachePag.current, aRender: number[] = []
        sigs.forEach((s, i) => { const c = cache.get(s); if (c) imgs[i] = c; else aRender.push(i) })
        setAmbs(lista); setMapa(mp); setPaginas(imgs.slice()); setErro(null)
        for (const i of aRender) {
          await new Promise(r => setTimeout(r, 0))
          if (minha !== ficha.current) return
          const pg = await doc.getPage(i + 1), vp = pg.getViewport({ scale: 1.6 })
          const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height)
          await pg.render({ canvasContext: cv.getContext('2d')!, viewport: vp }).promise
          const url = cv.toDataURL('image/jpeg', 0.82); cv.width = cv.height = 0
          cache.set(sigs[i], url); imgs[i] = url; setPaginas(imgs.slice())
        }
        void doc.destroy()
        if (minha !== ficha.current) return
        const ts = new Map<string, string>(); dados({ ...a, ocultos: [], semAvaliacao: true } as ApresState).forEach(x => x.produtos.forEach(p => ts.set(p.item.key, describe(p.item))))
        setTodos(Array.from(ts, ([key, nome]) => ({ key, nome })))
        const T3 = performance.now(), s1 = (n: number) => (n / 1000).toFixed(1).replace('.', ',')
        setTempos(`Montado em ${s1(T3 - T0)} s (dados ${s1(T1 - T0)} · PDF ${s1(T2 - T1)} · páginas ${s1(T3 - T2)})`)
        bytesRef.current = bytes; setAtualizando(false)
      } catch (e) { if (minha === ficha.current) { setErro(`Não consegui montar: ${(e as Error).message}`); setAtualizando(false) } }
    }, paginas.length ? 250 : 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])

  // ── salva sozinho, um instante depois de cada mudança (a primeira carga não conta) ──
  const primeira = useRef(true)
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return }
    setSalvo('salvando')
    const t = setTimeout(async () => { setSalvo((await salvar(apresRef.current)) ? 'ok' : 'erro') }, 1500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])

  // ── ler imagem (arquivo, colar) ──
  const lerBlob = useCallback(async (blob: Blob, max: number) => {
    try {
      const bmp = await createImageBitmap(blob)
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas')
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k)
      const c = cv.getContext('2d')!; c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(bmp, 0, 0, cv.width, cv.height)
      const url = cv.toDataURL('image/jpeg', 0.88); dims.current.set(url, { w: cv.width, h: cv.height }); return url
    } catch { return null }
  }, [])
  const aplicar = useCallback(async (blob: Blob) => {
    const a = alvoRef.current
    if (!a) { setAviso('Antes, clique na foto do produto ou na planta que você quer trocar.'); return }
    const url = await lerBlob(blob, a.k === 'amb' ? 1600 : 800)
    if (!url) { setAviso('Não consegui ler essa imagem.'); return }
    setAviso(null)
    if (a.k === 'amb') { setMarcandoN(null); setApres(p => { const mi = { ...p.marcasImg }; delete mi[a.amb]; return { ...p, imgAmb: { ...p.imgAmb, [a.amb]: url }, marcasImg: mi } }) }
    else setApres(p => ({ ...p, imgProd: { ...p.imgProd, [a.key]: url } }))
  }, [lerBlob, setApres])
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      const f = Array.from(e.clipboardData?.items ?? []).find(i => i.type.startsWith('image/'))?.getAsFile()
      if (f) { e.preventDefault(); void aplicar(f) }
    }
    window.addEventListener('paste', onPaste); return () => window.removeEventListener('paste', onPaste)
  }, [aplicar])
  const colarDoBotao = async () => {
    try {
      for (const it of await navigator.clipboard.read()) { const tp = it.types.find(t => t.startsWith('image/')); if (tp) { await aplicar(await it.getType(tp)); return } }
      setAviso('Não há imagem copiada. Copie uma imagem e tente de novo (ou use Ctrl+V).')
    } catch { setAviso('O navegador não deixou ler a área de transferência. Use Ctrl+V.') }
  }
  const escolherArquivo = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { const f = i.files?.[0]; if (f) void aplicar(f) }; i.click() }
  const voltar = () => {
    const a = alvo; if (!a) return
    if (a.k === 'amb') { setMarcandoN(null); setApres(p => { const n = { ...p.imgAmb }, mi = { ...p.marcasImg }; delete n[a.amb]; delete mi[a.amb]; return { ...p, imgAmb: n, marcasImg: mi } }) }
    else setApres(p => { const n = { ...p.imgProd }; delete n[a.key]; return { ...p, imgProd: n } })
  }

  const baixar = () => {
    if (!bytesRef.current) return
    const url = URL.createObjectURL(new Blob([bytesRef.current as BlobPart], { type: 'application/pdf' }))
    const l = document.createElement('a'); l.href = url; l.download = `Apresentação - ${apres.titulo}.pdf`; l.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000); onBaixou()
  }

  // ── clique na planta/imagem do ambiente ──
  const cliqueQuadro = (e: React.MouseEvent<HTMLDivElement>, amb: AmbienteApres) => {
    const url = apres.imgAmb?.[amb.nome], PL = quadros(amb.luz !== false).planta
    if (marcandoN && url && alvo?.k === 'amb' && alvo.amb === amb.nome) {
      const d = dims.current.get(url); if (!d) return
      const r = e.currentTarget.getBoundingClientRect()
      const px = ((e.clientX - r.left) / r.width) * PL.w, py = ((e.clientY - r.top) / r.height) * PL.h
      const s = Math.min((PL.w - 2) / d.w, (PL.h - 2) / d.h), iw = d.w * s, ih = d.h * s
      const fx = (px - (PL.w - iw) / 2) / iw, fy = (py - (PL.h - ih) / 2) / ih
      if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return
      setApres(p => ({ ...p, marcasImg: { ...p.marcasImg, [amb.nome]: [...(p.marcasImg?.[amb.nome] ?? []), { n: marcandoN, fx, fy }] } }))
      return
    }
    setAlvo({ k: 'amb', amb: amb.nome }); setMarcandoN(null); setAviso(null)
  }

  const ambAlvo = alvo?.k === 'amb' ? ambs.find(a => a.nome === alvo.amb) : undefined
  const imgDoAlvo = alvo?.k === 'amb' ? apres.imgAmb?.[alvo.amb] : alvo?.k === 'prod' ? apres.imgProd?.[alvo.key] : undefined
  const marcasAlvo = alvo?.k === 'amb' ? apres.marcasImg?.[alvo.amb] ?? [] : []
  const cor = (n: number) => PALETA_HEX[(n - 1) % PALETA_HEX.length]
  const btn = 'text-xs font-medium border border-gray-300 rounded-lg px-3 py-1.5 text-gray-700 hover:bg-gray-50'

  return (
    <div data-nozoom className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-3">
      <div className="bg-white rounded-xl shadow-2xl w-[min(1400px,98vw)] h-[95vh] flex overflow-hidden" onKeyDown={e => e.stopPropagation()}>
        {/* lateral */}
        <div className="w-64 shrink-0 border-r border-gray-200 p-4 space-y-3 overflow-y-auto">
          <p className="text-sm font-bold text-navy">Apresentação</p>
          {(['titulo', 'cliente', 'endereco'] as const).map(k => (
            <label key={k} className="block text-[11px] text-gray-500">{k === 'titulo' ? 'Título' : k === 'cliente' ? 'Cliente' : 'Endereço'}
              <CampoAdiado valor={apres[k]} aoMudar={v => setApres(p => ({ ...p, [k]: v }))} className="w-full text-sm border border-gray-200 rounded px-2 py-1 text-gray-800" /></label>
          ))}
          <p className="text-[11px] text-gray-500 leading-relaxed">É o PDF de verdade. Clique numa <b>foto de produto</b> ou na <b>imagem do ambiente</b> pra trocar: cole com <b>Ctrl+V</b>, escolha um arquivo ou volte pra original. Numa imagem do ambiente, depois de trocar, marque onde cada item está. Em cada produto também dá pra mudar o título ou ocultar da apresentação.</p>
          <label className="flex items-start gap-2 text-[11px] text-gray-700 cursor-pointer rounded-lg border border-gray-200 p-2">
            <input type="checkbox" className="mt-0.5" checked={!!apres.mostrarCard} onChange={e => { const on = e.target.checked; setApres(p => ({ ...p, mostrarCard: on })) }} />
            <span><b>Card de veredito da iluminação</b> em todos os ambientes (lux médio, meta, uniformidade e se a luz está suficiente)</span>
          </label>
          {(apres.ocultos?.length ?? 0) > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-semibold text-gray-700">Ocultos da apresentação</p>
              {apres.ocultos!.map(k => (
                <div key={k} className="flex items-center gap-1.5 text-[11px] text-gray-600">
                  <span className="flex-1 truncate">{todos.find(t => t.key === k)?.nome ?? k}</span>
                  <button onClick={() => setApres(p => ({ ...p, ocultos: (p.ocultos ?? []).filter(x => x !== k) }))} className="text-brand-600 hover:underline shrink-0">Mostrar</button>
                </div>
              ))}
            </div>
          )}
          {tempos && <p className="text-[10px] text-gray-400">{tempos}</p>}
          {salvo && <p className="text-[11px] text-gray-400">{salvo === 'salvando' ? 'Salvando…' : salvo === 'ok' ? 'Alterações salvas no desenho' : 'Não consegui salvar (as alterações continuam aqui)'}</p>}
          {atualizando && <p className="text-[11px] text-gray-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Atualizando…</p>}
          {erro && <p className="text-[11px] text-red-600">{erro}</p>}
          <div className="flex flex-col gap-2 pt-1">
            <button onClick={baixar} disabled={atualizando || !bytesRef.current} className="text-xs font-medium bg-brand-600 text-white rounded-lg py-2 disabled:opacity-40">Baixar PDF</button>
            <button onClick={onClose} className="text-xs text-gray-500 py-1">Fechar</button>
          </div>
        </div>

        {/* páginas */}
        <div className="flex-1 min-w-0 flex flex-col bg-gray-100">
          <div className="shrink-0 bg-white border-b border-gray-200 px-4 py-2 min-h-[3.25rem] flex flex-wrap items-center gap-2">
            {!alvo && <p className="text-xs text-gray-500">Clique numa foto de produto ou na imagem de um ambiente pra trocar. Depois cole com Ctrl+V.</p>}
            {alvo && (
              <>
                <span className="text-xs font-semibold text-gray-800 max-w-[18rem] truncate">{alvo.k === 'amb' ? `Imagem: ${alvo.amb}` : `Foto: ${alvo.nome}`}</span>
                <button onClick={colarDoBotao} className={btn}>Colar imagem</button>
                <button onClick={escolherArquivo} className={btn}>Escolher arquivo</button>
                {alvo.k === 'prod' && (
                  <div className="flex items-center gap-2 basis-full">
                    <label className="text-[11px] text-gray-500 flex items-center gap-1.5 flex-1 min-w-[12rem]">Título na apresentação
                      <CampoAdiado key={alvo.key} valor={apres.nomes?.[alvo.key] ?? alvo.nome} aoMudar={v => { setApres(p => { const n = { ...p.nomes }; if (v.trim() && v !== alvo.nome) n[alvo.key] = v; else delete n[alvo.key]; return { ...p, nomes: n } }) }}
                        className="flex-1 text-xs border border-gray-200 rounded px-2 py-1 text-gray-800" /></label>
                    {apres.nomes?.[alvo.key] && <button onClick={() => setApres(p => { const n = { ...p.nomes }; delete n[alvo.key]; return { ...p, nomes: n } })} className="text-[11px] text-gray-500 hover:underline">Título original</button>}
                    <button onClick={() => { const k = alvo.key; setAlvo(null); setApres(p => ({ ...p, ocultos: [...(p.ocultos ?? []), k] })) }} className="text-xs font-medium border border-red-200 text-red-600 rounded-lg px-3 py-1.5 hover:bg-red-50">Ocultar da apresentação</button>
                  </div>
                )}
                {alvo.k === 'amb' && (
                  <label className="text-xs text-gray-700 flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={!(apres.semLuz ?? []).includes(alvo.amb)} onChange={e => { const on = e.target.checked, nome = alvo.amb; setApres(p => ({ ...p, semLuz: on ? (p.semLuz ?? []).filter(x => x !== nome) : [...(p.semLuz ?? []), nome] })) }} />
                    Gráfico de iluminação nesta página
                  </label>
                )}
                {imgDoAlvo && <button onClick={voltar} className={btn}>{alvo.k === 'amb' ? 'Voltar pra planta' : 'Voltar pra foto do catálogo'}</button>}
                {alvo.k === 'amb' && imgDoAlvo && ambAlvo && (
                  <div className="flex flex-wrap items-center gap-1.5 basis-full pt-1">
                    <span className="text-[11px] text-gray-500">Marcar onde está:</span>
                    {ambAlvo.produtos.map((p, i) => {
                      const n = i + 1, ativo = marcandoN === n, q = marcasAlvo.filter(m => m.n === n).length
                      return <button key={p.item.key} onClick={() => setMarcandoN(ativo ? null : n)} className={`flex items-center gap-1.5 text-[11px] rounded-full pl-1 pr-2.5 py-0.5 border ${ativo ? 'border-gray-800 bg-gray-100' : 'border-gray-200'}`}>
                        <span className="w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center" style={{ background: cor(n) }}>{n}</span>
                        <span className="max-w-[14rem] truncate">{describe(p.item)}</span><span className="text-gray-400">{q}/{p.qtd}</span>
                      </button>
                    })}
                    {marcandoN && <span className="text-[11px] text-emerald-700">Clique na imagem pra marcar · clique numa marca pra remover</span>}
                    {marcasAlvo.length > 0 && <button onClick={() => setApres(p => { const mi = { ...p.marcasImg }; delete mi[alvo.amb]; return { ...p, marcasImg: mi } })} className="text-[11px] text-gray-500 hover:underline">Limpar marcas</button>}
                    {!marcasAlvo.length && !marcandoN && <span className="text-[11px] text-amber-600">Ainda sem marcas: escolha um produto e clique na imagem.</span>}
                  </div>
                )}
              </>
            )}
            {aviso && <span className="text-[11px] text-amber-700 basis-full">{aviso}</span>}
            <button onClick={onClose} className="ml-auto text-gray-400 hover:text-gray-700" title="Fechar"><X className="w-4 h-4" /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {paginas.length === 0 && !erro && <p className="text-sm text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Montando a apresentação…</p>}
            {paginas.map((src, i) => {
              const m = mapa[i], amb = m?.tipo === 'amb' && m.amb !== undefined ? ambs[m.amb] : undefined
              const PL = quadros(amb?.luz !== false).planta
              const urlAmb = amb ? apres.imgAmb?.[amb.nome] : undefined
              const d = urlAmb ? dims.current.get(urlAmb) : undefined
              return (
                <div key={i} className={`relative mx-auto shadow-md bg-white ${atualizando ? 'opacity-90' : ''}`} style={{ maxWidth: 1060, aspectRatio: `${W}/${H}` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Página ${i + 1}`} draggable={false} className="absolute inset-0 w-full h-full select-none" />
                  {amb && m?.chaves && (
                    <>
                      <div onClick={e => cliqueQuadro(e, amb)} title="Trocar imagem do ambiente"
                        className={`absolute cursor-pointer hover:ring-2 hover:ring-brand-400/70 ${alvo?.k === 'amb' && alvo.amb === amb.nome ? 'ring-2 ring-brand-600' : ''} ${marcandoN && alvo?.k === 'amb' && alvo.amb === amb.nome ? '!cursor-crosshair' : ''}`}
                        style={{ left: pc(PL.x, W), top: pc(PL.y, H), width: pc(PL.w, W), height: pc(PL.h, H) }}>
                        {urlAmb && d && marcandoN && alvo?.k === 'amb' && alvo.amb === amb.nome && (apres.marcasImg?.[amb.nome] ?? []).map((mk, j) => {
                          const s = Math.min((PL.w - 2) / d.w, (PL.h - 2) / d.h), iw = d.w * s, ih = d.h * s
                          return <button key={j} title="Remover marca" onClick={ev => { ev.stopPropagation(); setApres(p => ({ ...p, marcasImg: { ...p.marcasImg, [amb.nome]: (p.marcasImg?.[amb.nome] ?? []).filter((_, q) => q !== j) } })) }}
                            className="absolute rounded-full ring-2 ring-white/0 hover:ring-red-500 -translate-x-1/2 -translate-y-1/2" style={{ left: pc((PL.w - iw) / 2 + mk.fx * iw, PL.w), top: pc((PL.h - ih) / 2 + mk.fy * ih, PL.h), width: pc(18, PL.w), aspectRatio: '1' }} />
                        })}
                      </div>
                      {m.chaves.map((key, j) => {
                        const p = amb.produtos.find(x => x.item.key === key); if (!p) return null
                        const sel = alvo?.k === 'prod' && alvo.key === key
                        return <div key={key} onClick={() => { setAlvo({ k: 'prod', key, nome: describe(p.item) }); setMarcandoN(null); setAviso(null) }} title="Trocar foto do produto"
                          className={`absolute cursor-pointer hover:ring-2 hover:ring-brand-400/70 ${sel ? 'ring-2 ring-brand-600' : ''}`}
                          style={{ left: pc(fotoX, W), top: pc(TOP + j * LH + fotoDy, H), width: pc(fotoTam, W), height: pc(fotoTam, H) }} />
                        })}
                      {m.chaves.map((key, j) => {
                        const p = amb.produtos.find(x => x.item.key === key); if (!p) return null
                        const nx = fotoX + fotoTam + 6
                        return <div key={'n' + key} onClick={() => { setAlvo({ k: 'prod', key, nome: describe(p.item) }); setMarcandoN(null); setAviso(null) }} title="Editar título / ocultar"
                          className="absolute cursor-pointer hover:ring-2 hover:ring-brand-400/70 rounded"
                          style={{ left: pc(nx, W), top: pc(TOP + j * LH + fotoDy, H), width: pc(LAYOUT.LX + LAYOUT.LW - 60 - nx, W), height: pc(fotoTam, H) }} />
                      })}
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
