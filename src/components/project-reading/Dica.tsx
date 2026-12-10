'use client'
// Ícone "i": a explicação aparece ao passar o mouse ou clicar, sem ocupar a tela.
import { useEffect, useRef, useState } from 'react'
import { Info } from 'lucide-react'

export function Dica({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [fixa, setFixa] = useState(false) // aberta por clique: só fecha clicando fora
  const abrir = () => { const r = ref.current?.getBoundingClientRect(); if (r) setPos({ left: Math.max(8, Math.min(r.left - 8, window.innerWidth - 272)), top: r.bottom + 6 }) }
  const fechar = () => { setPos(null); setFixa(false) }
  useEffect(() => {
    if (!pos) return
    const fora = (e: Event) => { if (!ref.current?.contains(e.target as Node)) fechar() }
    window.addEventListener('pointerdown', fora); window.addEventListener('scroll', fechar, true)
    return () => { window.removeEventListener('pointerdown', fora); window.removeEventListener('scroll', fechar, true) }
  }, [pos])
  return (
    <>
      <button ref={ref} type="button" aria-label="Como funciona" aria-expanded={!!pos}
        onMouseEnter={abrir} onMouseLeave={() => { if (!fixa) setPos(null) }} onFocus={abrir} onBlur={fechar}
        onClick={e => { e.preventDefault(); e.stopPropagation(); if (fixa) fechar(); else { abrir(); setFixa(true) } }}
        onKeyDown={e => { if (e.key === 'Escape') fechar() }}
        className="inline-flex shrink-0 items-center justify-center text-gray-400 hover:text-brand-600 align-middle">
        <Info className="w-4 h-4" />
      </button>
      {pos && <span role="tooltip" className="fixed z-[100] w-64 rounded-lg bg-gray-900 text-white text-[11px] leading-relaxed font-normal normal-case text-left px-3 py-2 shadow-xl pointer-events-none" style={pos}>{children}</span>}
    </>
  )
}
