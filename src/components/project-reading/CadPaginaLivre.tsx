'use client'
// Página criada à mão dentro da apresentação: o mesmo cabeçalho das outras, com
// textos editáveis e imagens que dá pra arrastar e redimensionar. As posições são
// em pontos do PDF (842 × 595), então o que aparece aqui é o que sai no arquivo.
import { useEffect, useRef, useState } from 'react'
import { ENTRELINHA, LAYOUT, type Bloco, type PaginaExtra } from '@/lib/project-reading/cad-apresentacao'

const { W, H } = LAYOUT
const NAVY = '#0A1F3B', GOLD = '#CBA455'

/** Texto que só avisa o resto depois de um instante parado (ou ao sair). */
function useAdiado(valor: string, aoMudar: (v: string) => void) {
  const [v, setV] = useState(valor)
  const ultimo = useRef(valor), t = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fn = useRef(aoMudar); fn.current = aoMudar
  useEffect(() => { if (valor !== ultimo.current) { ultimo.current = valor; setV(valor) } }, [valor])
  const enviar = (x: string) => { if (t.current) clearTimeout(t.current); if (x !== ultimo.current) { ultimo.current = x; fn.current(x) } }
  return {
    value: v,
    onChange: (e: { target: { value: string } }) => { const x = e.target.value; setV(x); if (t.current) clearTimeout(t.current); t.current = setTimeout(() => enviar(x), 900) },
    onBlur: () => enviar(v),
  }
}

function Campo({ valor, aoMudar, placeholder, style }: { valor: string; aoMudar: (v: string) => void; placeholder: string; style: React.CSSProperties }) {
  return <input {...useAdiado(valor, aoMudar)} placeholder={placeholder} style={style} className="absolute bg-transparent outline-none text-right rounded hover:bg-amber-50/70 focus:bg-amber-50 focus:ring-1 focus:ring-amber-300" />
}

function Texto({ b, s, aoMudar, aoFocar }: { b: Extract<Bloco, { tipo: 'texto' }>; s: number; aoMudar: (v: string) => void; aoFocar: () => void }) {
  const campo = useAdiado(b.texto, aoMudar)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { const t = ref.current; if (!t) return; t.style.height = '0px'; t.style.height = `${t.scrollHeight}px` }, [campo.value, b.w, b.tam, b.negrito, s])
  return <textarea ref={ref} {...campo} onFocus={aoFocar} placeholder="Escreva aqui…" spellCheck rows={1}
    className="block w-full resize-none overflow-hidden bg-transparent outline-none p-0 border-0"
    style={{ fontFamily: 'PoppinsApres, sans-serif', fontSize: b.tam * s, lineHeight: ENTRELINHA, fontWeight: b.negrito ? 700 : 400, color: b.negrito ? NAVY : '#1F2937' }} />
}

interface Props {
  pagina: PaginaExtra
  numero: number
  mudar: (fn: (p: PaginaExtra) => PaginaExtra) => void
  excluir: () => void
  /** Marca esta página como destino do Ctrl+V. */
  selecionar: () => void
  selecionada: boolean
  adicionarImagem: () => void
}

type Arrasto = { id: string; x: number; y: number; w: number; h: number }

export function CadPaginaLivre({ pagina, numero, mudar, excluir, selecionar, selecionada, adicionarImagem }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [s, setS] = useState(1) // pixels por ponto
  const [ativo, setAtivo] = useState<string | null>(null)
  const [arrasto, setArrasto] = useState<Arrasto | null>(null)
  useEffect(() => {
    const el = ref.current; if (!el) return
    const medir = () => setS(el.clientWidth / W)
    medir(); const o = new ResizeObserver(medir); o.observe(el); return () => o.disconnect()
  }, [])
  const mudarBloco = (id: string, d: Partial<Bloco>) => mudar(p => ({ ...p, blocos: p.blocos.map(b => (b.id === id ? ({ ...b, ...d } as Bloco) : b)) }))
  const apagar = (id: string) => mudar(p => ({ ...p, blocos: p.blocos.filter(b => b.id !== id) }))
  const novoTexto = () => {
    const id = Math.random().toString(36).slice(2, 10)
    mudar(p => ({ ...p, blocos: [...p.blocos, { id, tipo: 'texto', x: 36, y: Math.min(480, 120 + p.blocos.filter(b => b.tipo === 'texto').length * 60), w: 340, texto: '', tam: 14, negrito: false }] }))
    setAtivo(id)
  }
  // mover (arrastando) ou redimensionar (pelo canto); só grava quando solta
  const pegar = (e: React.PointerEvent, b: Bloco, modo: 'mover' | 'tamanho') => {
    e.preventDefault(); e.stopPropagation(); setAtivo(b.id); selecionar()
    const alt = b.tipo === 'imagem' ? b.h : ((e.currentTarget.closest('[data-bloco]') as HTMLElement).offsetHeight / s)
    const ini = { x: e.clientX, y: e.clientY }, base: Arrasto = { id: b.id, x: b.x, y: b.y, w: b.w, h: alt }
    let fim = base
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - ini.x) / s, dy = (ev.clientY - ini.y) / s
      if (modo === 'mover') fim = { ...base, x: Math.max(0, Math.min(W - base.w, base.x + dx)), y: Math.max(0, Math.min(H - 20, base.y + dy)) }
      else if (b.tipo === 'imagem') { const prop = base.h / base.w, w = Math.max(30, Math.min(W - base.x, (H - base.y) / prop, base.w + dx)); fim = { ...base, w, h: w * prop } }
      else fim = { ...base, w: Math.max(60, Math.min(W - base.x, base.w + dx)) }
      setArrasto(fim)
    }
    const solta = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', solta); window.removeEventListener('pointercancel', solta)
      setArrasto(null)
      if (fim !== base) mudarBloco(b.id, b.tipo === 'imagem' ? { x: fim.x, y: fim.y, w: fim.w, h: fim.h } : { x: fim.x, y: fim.y, w: fim.w })
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', solta); window.addEventListener('pointercancel', solta)
  }
  const bt = 'text-xs font-medium border border-gray-300 bg-white rounded-lg px-3 py-1 text-gray-700 hover:bg-gray-50'
  const mini = 'px-1.5 py-0.5 text-[11px] text-white hover:bg-white/20 rounded'
  const pos = (x: number, y: number) => ({ left: x * s, top: y * s })

  return (
    <div className="mx-auto" style={{ maxWidth: 1060 }}>
      <style>{`@font-face{font-family:PoppinsApres;src:url(/fonts/Poppins-Regular.ttf);font-weight:400}@font-face{font-family:PoppinsApres;src:url(/fonts/Poppins-Bold.ttf);font-weight:700}`}</style>
      <div className="flex flex-wrap items-center gap-2 mb-1.5">
        <span className="text-xs font-semibold text-gray-700">Página livre{pagina.amb ? ` · ${pagina.amb}` : ' · genérica'}</span>
        <button onClick={novoTexto} className={bt}>+ Texto</button>
        <button onClick={() => { selecionar(); adicionarImagem() }} className={bt}>+ Imagem</button>
        <span className="text-[11px] text-gray-500">{selecionada ? 'Ctrl+V cola uma imagem nesta página' : 'Clique na página pra poder colar com Ctrl+V'}</span>
        <button onClick={() => { if (window.confirm('Excluir esta página da apresentação?')) excluir() }} className="ml-auto text-xs text-red-600 hover:underline">Excluir página</button>
      </div>
      <div ref={ref} onPointerDown={e => { selecionar(); if (e.target === e.currentTarget) setAtivo(null) }}
        className={`relative overflow-hidden bg-white shadow-md ${selecionada ? 'ring-2 ring-brand-600' : ''}`} style={{ aspectRatio: `${W}/${H}`, fontFamily: 'PoppinsApres, sans-serif' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-full.svg" alt="Luknos" draggable={false} className="absolute pointer-events-none" style={{ ...pos(36, 30), height: 30 * s }} />
        <Campo valor={pagina.selo} aoMudar={v => mudar(p => ({ ...p, selo: v }))} placeholder="SUBTÍTULO"
          style={{ right: 36 * s, top: 22 * s, width: 400 * s, fontSize: 7.5 * s, height: 13 * s, color: GOLD, fontWeight: 700, letterSpacing: 1.8 * s, textTransform: 'uppercase' }} />
        <Campo valor={pagina.titulo} aoMudar={v => mudar(p => ({ ...p, titulo: v }))} placeholder="Título da página"
          style={{ right: 36 * s, top: 37 * s, width: 520 * s, fontSize: 20 * s, height: 28 * s, color: NAVY, fontWeight: 700 }} />
        <div className="absolute pointer-events-none" style={{ ...pos(36, 85.2), width: (W - 72) * s, height: 1.6 * s, background: NAVY }} />

        {pagina.blocos.map(b => {
          const g = arrasto?.id === b.id ? arrasto : b, sel = ativo === b.id
          return (
            <div key={b.id} data-bloco className={`absolute group ${sel ? 'outline outline-2 outline-brand-600' : 'hover:outline hover:outline-1 hover:outline-brand-400'}`}
              style={{ ...pos(g.x, g.y), width: g.w * s, height: b.tipo === 'imagem' ? (g as Arrasto).h * s : undefined, zIndex: sel ? 5 : 1 }}>
              <div className={`absolute left-0 -top-6 h-6 flex items-center gap-0.5 rounded-t bg-gray-800 px-1 whitespace-nowrap z-10 ${sel ? '' : 'opacity-0 group-hover:opacity-100'}`}>
                <button onPointerDown={e => pegar(e, b, 'mover')} className={`${mini} cursor-move touch-none`}>✥ mover</button>
                {b.tipo === 'texto' && (
                  <>
                    <button onClick={() => mudarBloco(b.id, { tam: Math.max(7, b.tam - 2) })} className={mini} title="Diminuir letra">A−</button>
                    <button onClick={() => mudarBloco(b.id, { tam: Math.min(60, b.tam + 2) })} className={mini} title="Aumentar letra">A+</button>
                    <button onClick={() => mudarBloco(b.id, { negrito: !b.negrito })} className={`${mini} font-bold ${b.negrito ? 'bg-white/25' : ''}`} title="Negrito">N</button>
                  </>
                )}
                <button onClick={() => apagar(b.id)} className={mini} title="Apagar">✕</button>
              </div>
              {b.tipo === 'texto'
                ? <Texto b={{ ...b, w: g.w }} s={s} aoMudar={v => mudarBloco(b.id, { texto: v })} aoFocar={() => { setAtivo(b.id); selecionar() }} />
                // eslint-disable-next-line @next/next/no-img-element
                : <img src={b.img} alt="" draggable={false} onPointerDown={e => pegar(e, b, 'mover')} className="w-full h-full cursor-move select-none touch-none" />}
              <div onPointerDown={e => pegar(e, b, 'tamanho')} title="Redimensionar"
                className={`absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-brand-600 border-2 border-white cursor-nwse-resize touch-none ${sel ? '' : 'opacity-0 group-hover:opacity-100'}`} />
            </div>
          )
        })}

        <div className="absolute pointer-events-none bg-gray-200" style={{ ...pos(36, H - 34), width: (W - 72) * s, height: Math.max(1, 0.5 * s) }} />
        <div className="absolute pointer-events-none text-center text-gray-500" style={{ left: 0, right: 0, top: (H - 29) * s, fontSize: 7 * s }}>Luknos Iluminação · CNPJ 45.118.870/0001-06 · luknosiluminacao.com.br</div>
        <div className="absolute pointer-events-none text-gray-500" style={{ right: 36 * s, top: (H - 29) * s, fontSize: 7 * s }}>{numero}</div>
      </div>
    </div>
  )
}
