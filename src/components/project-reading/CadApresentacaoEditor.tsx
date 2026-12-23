'use client'
// Editor da apresentação: mostra o PDF exatamente como vai sair e deixa trocar as imagens
// direto em cima das páginas (clicar, colar com Ctrl+V, escolher arquivo), marcar onde cada
// luminária está na imagem e voltar pra planta / foto do catálogo.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { PALETA_HEX, LAYOUT, mapaPaginas, type AmbienteApres, type PaginaExtra, type PaginaMapa, quadrosDe, vistasDe, vistasSalvas, VISTA_PADRAO, type Vista } from '@/lib/project-reading/cad-apresentacao'
import { CadPaginaLivre } from './CadPaginaLivre'
import { Dica } from './Dica'
import { CadNomeArquivo } from './CadNomeArquivo'
import { describe } from '@/lib/project-reading/cad-legend'

export interface Marca { n: number; fx: number; fy: number }
export interface ApresState {
  titulo: string; cliente: string; endereco: string
  /** Data da capa; sem valor, usa a do desenho. */
  data?: string
  imgAmb?: Record<string, string>; imgProd?: Record<string, string>; marcasImg?: Record<string, Marca[]>
  ocultos?: string[]; nomes?: Record<string, string>; semLuz?: string[]; mostrarCard?: boolean
  /** Ambientes em que o gráfico de iluminação vai numa página só dele. */
  luzSep?: string[]
  semProdutos?: string[]
  semMetragem?: boolean
  vistas?: Record<string, Vista[]>
  paginas?: PaginaExtra[]
}
type Alvo = { k: 'amb'; amb: string } | { k: 'prod'; key: string; nome: string } | { k: 'pag'; id: string } | null
const PARTES: [keyof Vista, string][] = [['planta', 'Planta'], ['produtos', 'Produtos'], ['luz', 'Iluminação']]

interface Props {
  dataPadrao: string
  apres: ApresState
  setApres: (fn: (a: ApresState) => ApresState) => void
  dados: (a: ApresState) => AmbienteApres[]
  gerar: (a: ApresState, ambs: AmbienteApres[]) => Promise<Uint8Array>
  salvar: (a: ApresState) => Promise<boolean>
  onClose: () => void
  onBaixou: () => void
  /** Projeto de vários desenhos: em vez de baixar, entrega o PDF e passa pro próximo. */
  rotuloBaixar?: string
  /** Projeto de vários desenhos: do segundo em diante, capa e página final são as do primeiro. */
  semCapaFim?: boolean
  onConfirmar?: (bytes: Uint8Array) => void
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

export function CadApresentacaoEditor({ dataPadrao, apres, setApres, dados, gerar, salvar, onClose, onBaixou, rotuloBaixar, onConfirmar, semCapaFim, cachePaginas }: Props) {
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
  const [novaAberta, setNovaAberta] = useState(false)
  const [ambNova, setAmbNova] = useState('')
  const irPara = useRef<string | null>(null) // página recém-criada: rolar até ela quando aparecer
  useEffect(() => {
    if (!irPara.current) return
    const el = document.getElementById(`pag-${irPara.current}`)
    if (el) { irPara.current = null; el.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
  }, [mapa])
  const criarPagina = (amb: string | null) => {
    const id = Math.random().toString(36).slice(2, 10)
    irPara.current = id; setNovaAberta(false); setMarcandoN(null); setAlvo({ k: 'pag', id })
    setApres(p => ({ ...p, paginas: [...(p.paginas ?? []), { id, amb, selo: amb ? 'Ambiente' : 'Projeto', titulo: amb ?? 'Nova página', blocos: [{ id: id + 't', tipo: 'texto', x: 36, y: 120, w: 340, texto: '', tam: 14, negrito: false }] }] }))
  }
  const mudarPagina = (id: string, fn: (p: PaginaExtra) => PaginaExtra) => setApres(a => ({ ...a, paginas: (a.paginas ?? []).map(p => (p.id === id ? fn(p) : p)) }))
  const mudarVistas = (nomes: string[], vistas: (antes: Vista[]) => Vista[]) => setApres(p => ({ ...p, vistas: { ...p.vistas, ...Object.fromEntries(nomes.map(n => [n, vistas(vistasSalvas(p, n))])) } }))
  const alvoRef = useRef<Alvo>(null); alvoRef.current = alvo

  // ── gera o PDF de verdade e desenha as páginas (debounce: o PDF leva um instante) ──
  const chave = JSON.stringify([apres.data, apres.titulo, apres.cliente, apres.endereco, Object.entries(apres.imgAmb ?? {}).map(([k, v]) => [k, v.length]), Object.entries(apres.imgProd ?? {}).map(([k, v]) => [k, v.length]), apres.marcasImg, apres.ocultos, apres.nomes, apres.semLuz, apres.mostrarCard, apres.luzSep, apres.semProdutos, apres.semMetragem, apres.vistas, apres.paginas?.map(p => ({ ...p, blocos: p.blocos.map(b => (b.tipo === 'imagem' ? { ...b, img: b.img.length } : b)) }))])
  useEffect(() => {
    const minha = ++ficha.current
    setAtualizando(true)
    const t = setTimeout(async () => {
      try {
        const T0 = performance.now(), a = apresRef.current, lista = dados(a), T1 = performance.now()
        if (!lista.length && !(a.ocultos?.length) && !(a.paginas?.length)) { setErro('Nenhum ambiente com produtos. Marque os ambientes (aba Ambientes) e coloque as luminárias dentro deles.'); setAtualizando(false); return }
        const bytes = await gerar(a, lista), T2 = performance.now()
        if (minha !== ficha.current) return
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
        const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise
        // cada página tem uma "assinatura" do que ela mostra: só redesenha as que mudaram
        const mp = mapaPaginas(lista, a.paginas), str = (x: unknown) => JSON.stringify(x, (_, y) => (typeof y === 'string' && y.length > 400 ? `#${y.length}:${y.slice(0, 30)}${y.slice(-30)}` : y))
        const sigs = mp.map((m, i) => {
          if (m.tipo === 'capa') return str(['capa', a.titulo, a.cliente, a.endereco, a.data, lista.length])
          if (m.tipo === 'fim') return str(['fim', i])
          if (m.tipo === 'extra') return `extra:${m.id}` // desenhada na própria tela, não vem do PDF
          const am = lista[m.amb!]
          return str([i, am.nome, am.areaM2, am.luz, am.avaliacao, am.imagem, am.marcasImagem, m.v, vistasDe(am)[m.v ?? 0], am.produtos.length, (m.chaves ?? []).map(k => { const p = am.produtos.find(x => x.item.key === k)!; return [k, p.qtd, p.metros, p.titulo, p.item.produto?.foto, describe(p.item)] })])
        })
        const imgs: string[] = new Array(doc.numPages).fill('')
        const cache = cachePag.current, aRender: number[] = []
        sigs.forEach((s, i) => { if (mp[i].tipo === 'extra') return; const c = cache.get(s); if (c) imgs[i] = c; else aRender.push(i) })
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
    const url = await lerBlob(blob, a.k === 'prod' ? 800 : 1600)
    if (!url) { setAviso('Não consegui ler essa imagem.'); return }
    setAviso(null)
    if (a.k === 'pag') {
      const d = dims.current.get(url)!, k = Math.min(370 / d.w, 390 / d.h), w = d.w * k, h = d.h * k
      setApres(p => ({ ...p, paginas: (p.paginas ?? []).map(pg => {
        if (pg.id !== a.id) return pg
        const n = pg.blocos.filter(b => b.tipo === 'imagem').length
        return { ...pg, blocos: [...pg.blocos, { id: Math.random().toString(36).slice(2, 10), tipo: 'imagem' as const, x: Math.max(36, W - 36 - w - n * 24), y: 110 + n * 24, w, h, img: url }] }
      }) }))
      return
    }
    if (a.k === 'amb') { setMarcandoN(null); setApres(p => { const mi = { ...p.marcasImg }; delete mi[a.amb]; return { ...p, imgAmb: { ...p.imgAmb, [a.amb]: url }, marcasImg: mi } }) }
    else setApres(p => ({ ...p, imgProd: { ...p.imgProd, [a.key]: url } }))
  }, [lerBlob, setApres])
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      // colando texto num campo: deixa o campo cuidar
      if ((tag === 'INPUT' || tag === 'TEXTAREA') && e.clipboardData?.types.includes('text/plain')) return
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
  const escolherArquivo = () => { // vale pro alvo selecionado no momento
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { const f = i.files?.[0]; if (f) void aplicar(f) }; i.click() }
  const voltar = () => {
    const a = alvo; if (!a || a.k === 'pag') return
    if (a.k === 'amb') { setMarcandoN(null); setApres(p => { const n = { ...p.imgAmb }, mi = { ...p.marcasImg }; delete n[a.amb]; delete mi[a.amb]; return { ...p, imgAmb: n, marcasImg: mi } }) }
    else setApres(p => { const n = { ...p.imgProd }; delete n[a.key]; return { ...p, imgProd: n } })
  }

  const [nomeando, setNomeando] = useState(false) // pergunta o nome do arquivo antes de baixar
  const baixar = (nome?: string) => {
    if (!bytesRef.current) return
    if (onConfirmar) { const b = bytesRef.current; void salvar(apresRef.current).then(() => onConfirmar(b)); return }
    if (!nome) { setNomeando(true); return }
    setNomeando(false)
    const url = URL.createObjectURL(new Blob([bytesRef.current as BlobPart], { type: 'application/pdf' }))
    const l = document.createElement('a'); l.href = url; l.download = `${nome}.pdf`; l.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000); onBaixou()
  }

  // ── clique na planta/imagem do ambiente ──
  const cliqueQuadro = (e: React.MouseEvent<HTMLDivElement>, amb: AmbienteApres, PL: { w: number; h: number }) => {
    const url = apres.imgAmb?.[amb.nome]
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
  const nomesAmbs = ambs.map(a => a.nome)
  const marcasAlvo = alvo?.k === 'amb' ? apres.marcasImg?.[alvo.amb] ?? [] : []
  const cor = (n: number) => PALETA_HEX[(n - 1) % PALETA_HEX.length]
  const btn = 'text-xs font-medium border border-gray-300 rounded-lg px-3 py-1.5 text-gray-700 hover:bg-gray-50'

  return (
    <div data-nozoom className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-3">
      <div className="bg-white rounded-xl shadow-2xl w-[min(1400px,98vw)] h-[95vh] flex overflow-hidden" onKeyDown={e => e.stopPropagation()}>
        {/* lateral */}
        <div className="w-64 shrink-0 border-r border-gray-200 p-4 space-y-3 overflow-y-auto">
          <p className="text-sm font-bold text-navy flex items-center gap-1.5">Apresentação
            <Dica>É o PDF de verdade. Clique numa <b>foto de produto</b> ou na <b>imagem do ambiente</b> pra trocar: cole com <b>Ctrl+V</b>, escolha um arquivo ou volte pra original. Numa imagem do ambiente, depois de trocar, marque onde cada item está. Em cada produto também dá pra mudar o título ou ocultar da apresentação.</Dica></p>
          {semCapaFim && <p className="text-[11px] text-gray-500 bg-gray-50 rounded-lg px-2.5 py-2">A capa e a página final do projeto são as do primeiro desenho. Aqui você ajusta só as páginas.</p>}
          {!semCapaFim && (['titulo', 'cliente', 'endereco'] as const).map(k => (
            <label key={k} className="block text-[11px] text-gray-500">{k === 'titulo' ? 'Título' : k === 'cliente' ? 'Cliente' : 'Endereço'}
              <CampoAdiado valor={apres[k]} aoMudar={v => setApres(p => ({ ...p, [k]: v }))} className="w-full text-sm border border-gray-200 rounded px-2 py-1 text-gray-800" /></label>
          ))}
          {!semCapaFim && <label className="block text-[11px] text-gray-500">Data
            <CampoAdiado valor={apres.data ?? dataPadrao} aoMudar={v => setApres(p => ({ ...p, data: v }))} className="w-full text-sm border border-gray-200 rounded px-2 py-1 text-gray-800" /></label>}
          <button onClick={() => { setNovaAberta(v => !v); setAmbNova(n => n || nomesAmbs[0] || '') }} className="w-full text-xs font-semibold border border-brand-600 text-brand-600 rounded-lg py-2 hover:bg-brand-50">+ Nova página</button>
          {novaAberta && (
            <div className="rounded-lg border border-gray-200 p-2 space-y-2">
              <p className="text-[11px] font-semibold text-gray-700">Onde entra a página nova?</p>
              <div className="flex items-center gap-1.5">
                <button onClick={() => criarPagina(null)} className={`${btn} flex-1 text-left`}>Página genérica</button>
                <Dica>Entra antes da página final, pra escrever o que quiser.</Dica>
              </div>
              {nomesAmbs.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] text-gray-500">Ou dentro de um ambiente:</p>
                  <div className="flex gap-1.5">
                    <select value={ambNova} onChange={e => setAmbNova(e.target.value)} className="flex-1 min-w-0 text-xs border border-gray-200 rounded px-1.5 py-1 text-gray-800">
                      {nomesAmbs.map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                    <button onClick={() => criarPagina(ambNova || nomesAmbs[0])} className={btn}>Criar</button>
                  </div>
                </div>
              )}
            </div>
          )}
          <label className="flex items-start gap-2 text-[11px] text-gray-700 cursor-pointer rounded-lg border border-gray-200 p-2">
            <input type="checkbox" className="mt-0.5" checked={!!apres.mostrarCard} onChange={e => { const on = e.target.checked; setApres(p => ({ ...p, mostrarCard: on })) }} />
            <span className="flex-1"><b>Card de veredito da iluminação</b></span>
            <Dica>Mostra em todos os ambientes o lux médio, a meta, a uniformidade e se a luz está suficiente.</Dica>
          </label>
          <label className="flex items-start gap-1.5 text-[11px] text-gray-700 rounded-lg border border-gray-200 p-2 cursor-pointer">
            <input type="checkbox" className="mt-0.5" checked={!!apres.semMetragem} onChange={e => { const on = e.target.checked; setApres(p => ({ ...p, semMetragem: on })) }} />
            <span><b className="block">Sem a metragem dos perfis</b>Perfis, fitas e trilhos saem sem metros nem peças</span>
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
            <button onClick={() => baixar()} disabled={atualizando || !bytesRef.current} className="text-xs font-medium bg-brand-600 text-white rounded-lg py-2 disabled:opacity-40">{rotuloBaixar ?? 'Baixar PDF'}</button>
            <button onClick={onClose} className="text-xs text-gray-500 py-1">Fechar</button>
          </div>
        </div>

        {/* páginas */}
        <div className="flex-1 min-w-0 flex flex-col bg-gray-100">
          <div className="shrink-0 bg-white border-b border-gray-200 px-4 py-2 min-h-[3.25rem] flex flex-wrap items-center gap-2">
            {!alvo && <Dica>Clique numa foto de produto ou na imagem de um ambiente pra trocar. Depois cole com Ctrl+V.</Dica>}
            {alvo?.k === 'pag' && <><span className="text-xs font-semibold text-gray-800">Página livre</span><Dica>Edite os textos direto na página, arraste as imagens e puxe o canto pra redimensionar. Ctrl+V cola uma imagem.</Dica></>}
            {alvo && alvo.k !== 'pag' && (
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
                    <Dica>Escolha um produto e clique na imagem pra marcar onde ele está. Pra remover, clique na marca.</Dica>
                    {marcasAlvo.length > 0 && <button onClick={() => setApres(p => { const mi = { ...p.marcasImg }; delete mi[alvo.amb]; return { ...p, marcasImg: mi } })} className="text-[11px] text-gray-500 hover:underline">Limpar marcas</button>}
                    {!marcasAlvo.length && !marcandoN && <span className="text-[11px] text-amber-600">Ainda sem marcas</span>}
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
              if (semCapaFim && (m?.tipo === 'capa' || m?.tipo === 'fim')) return null
              if (m?.tipo === 'extra') {
                const pg = apres.paginas?.find(x => x.id === m.id); if (!pg) return null
                return <div key={pg.id} id={`pag-${pg.id}`}><CadPaginaLivre pagina={pg} numero={i + 1} selecionada={alvo?.k === 'pag' && alvo.id === pg.id}
                  selecionar={() => { alvoRef.current = { k: 'pag', id: pg.id }; setAlvo(alvoRef.current); setMarcandoN(null) }}
                  mudar={fn => mudarPagina(pg.id, fn)} adicionarImagem={escolherArquivo}
                  excluir={() => { setAlvo(null); setApres(a => ({ ...a, paginas: (a.paginas ?? []).filter(x => x.id !== pg.id) })) }} /></div>
              }
              // em cima da primeira folha de cada página do ambiente: o que entra nela
              const k = m?.v ?? 0, vistas = amb ? vistasDe(amb) : [], vista = vistas[k] ?? VISTA_PADRAO
              const primeira = !!amb && mapa.findIndex(x => x.tipo === 'amb' && x.amb === m!.amb && x.v === m!.v) === i
              const { planta: PL, lx } = quadrosDe(vista), fx = lx + 30
              const urlAmb = amb ? apres.imgAmb?.[amb.nome] : undefined
              const d = urlAmb ? dims.current.get(urlAmb) : undefined
              return (
                <div key={i}>
                {primeira && (
                  <div className="mx-auto mb-1.5 flex flex-wrap items-center gap-3" style={{ maxWidth: 1060 }}>
                    <span className="text-xs font-semibold text-gray-700">{amb!.nome}{vistas.length > 1 ? ` · página ${k + 1} de ${vistas.length}` : ''}</span>
                    {PARTES.map(([parte, rotulo]) => (
                      <label key={parte} className="flex items-center gap-1 text-xs text-gray-700">
                        <input type="checkbox" checked={vista[parte]} disabled={vista[parte] && PARTES.filter(([x]) => vista[x]).length === 1}
                          onChange={e => { const on = e.target.checked; mudarVistas([amb!.nome], l => l.map((x, j) => (j === k ? { ...x, [parte]: on } : x))) }} />{rotulo}
                      </label>
                    ))}
                    <button onClick={() => mudarVistas([amb!.nome], l => [...l.slice(0, k + 1), { ...l[k] }, ...l.slice(k + 1)])} className="text-xs font-medium border border-brand-400 text-brand-600 rounded-lg px-2.5 py-1 hover:bg-brand-50">Duplicar página</button>
                    {vistas.length > 1 && <button onClick={() => mudarVistas([amb!.nome], l => l.filter((_, j) => j !== k))} className="text-[11px] text-red-600 hover:underline">Excluir página</button>}
                    {nomesAmbs.length > 1 && <button onClick={() => mudarVistas(nomesAmbs, () => vistas.map(x => ({ ...x })))} className="text-[11px] text-gray-500 hover:underline">Usar em todos os ambientes</button>}
                  </div>
                )}
                <div className={`relative mx-auto shadow-md bg-white ${atualizando ? 'opacity-90' : ''}`} style={{ maxWidth: 1060, aspectRatio: `${W}/${H}` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Página ${i + 1}`} draggable={false} className="absolute inset-0 w-full h-full select-none" />
                  {amb && m?.chaves && (
                    <>
                      {PL && (
                      <div onClick={e => cliqueQuadro(e, amb, PL)} title="Trocar imagem do ambiente"
                        className={`absolute cursor-pointer hover:ring-2 hover:ring-brand-400/70 ${alvo?.k === 'amb' && alvo.amb === amb.nome ? 'ring-2 ring-brand-600' : ''} ${marcandoN && alvo?.k === 'amb' && alvo.amb === amb.nome ? '!cursor-crosshair' : ''}`}
                        style={{ left: pc(PL.x, W), top: pc(PL.y, H), width: pc(PL.w, W), height: pc(PL.h, H) }}>
                        {urlAmb && d && marcandoN && alvo?.k === 'amb' && alvo.amb === amb.nome && (apres.marcasImg?.[amb.nome] ?? []).map((mk, j) => {
                          const s = Math.min((PL.w - 2) / d.w, (PL.h - 2) / d.h), iw = d.w * s, ih = d.h * s
                          return <button key={j} title="Remover marca" onClick={ev => { ev.stopPropagation(); setApres(p => ({ ...p, marcasImg: { ...p.marcasImg, [amb.nome]: (p.marcasImg?.[amb.nome] ?? []).filter((_, q) => q !== j) } })) }}
                            className="absolute rounded-full ring-2 ring-white/0 hover:ring-red-500 -translate-x-1/2 -translate-y-1/2" style={{ left: pc((PL.w - iw) / 2 + mk.fx * iw, PL.w), top: pc((PL.h - ih) / 2 + mk.fy * ih, PL.h), width: pc(18, PL.w), aspectRatio: '1' }} />
                        })}
                      </div>
                      )}
                      {m.chaves.map((key, j) => {
                        const p = amb.produtos.find(x => x.item.key === key); if (!p) return null
                        const sel = alvo?.k === 'prod' && alvo.key === key
                        return <div key={key} onClick={() => { setAlvo({ k: 'prod', key, nome: describe(p.item) }); setMarcandoN(null); setAviso(null) }} title="Trocar foto do produto"
                          className={`absolute cursor-pointer hover:ring-2 hover:ring-brand-400/70 ${sel ? 'ring-2 ring-brand-600' : ''}`}
                          style={{ left: pc(fx, W), top: pc(TOP + j * LH + fotoDy, H), width: pc(fotoTam, W), height: pc(fotoTam, H) }} />
                        })}
                      {m.chaves.map((key, j) => {
                        const p = amb.produtos.find(x => x.item.key === key); if (!p) return null
                        const nx = fx + fotoTam + 6
                        return <div key={'n' + key} onClick={() => { setAlvo({ k: 'prod', key, nome: describe(p.item) }); setMarcandoN(null); setAviso(null) }} title="Editar título / ocultar"
                          className="absolute cursor-pointer hover:ring-2 hover:ring-brand-400/70 rounded"
                          style={{ left: pc(nx, W), top: pc(TOP + j * LH + fotoDy, H), width: pc(lx + quadrosDe(vista).lw - 60 - nx, W), height: pc(fotoTam, H) }} />
                      })}
                    </>
                  )}
                </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {nomeando && <div onKeyDown={e => e.stopPropagation()}><CadNomeArquivo sugestao={`Apresentação - ${apres.titulo}`} onOk={baixar} onCancel={() => setNomeando(false)} /></div>}
    </div>
  )
}
