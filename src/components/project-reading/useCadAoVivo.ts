'use client'

// Cursores ao vivo no laboratório CAD (estilo Figma): quem está com o mesmo
// desenho aberto vê o mouse dos outros, com nome e cor. Usa o Realtime do
// Supabase só em "broadcast" e "presence" (nada vai pro banco).

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export interface CursorRemoto { id: string; nome: string; cor: string; x: number | null; y: number | null; t: number }
const CORES = ['#f43f5e', '#8b5cf6', '#10b981', '#f59e0b', '#3b82f6', '#ec4899', '#14b8a6']
const corDe = (id: string) => CORES[Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0) % CORES.length]

export function useCadAoVivo(drawingId: string | null, aoMudar: () => void, aoReceberEd?: (p: unknown) => void, aoConectar?: () => void) {
  const cursores = useRef(new Map<string, CursorRemoto>())
  const [presentes, setPresentes] = useState<{ id: string; nome: string; cor: string }[]>([])
  const enviar = useRef<(x: number | null, y: number | null) => void>(() => {})
  const muda = useRef(aoMudar); muda.current = aoMudar
  const recebe = useRef(aoReceberEd); recebe.current = aoReceberEd
  const conecta = useRef(aoConectar); conecta.current = aoConectar
  const enviaEd = useRef<(p: unknown) => void>(() => {})

  useEffect(() => {
    if (!drawingId) return
    const sb = createClient()
    let canal: ReturnType<typeof sb.channel> | null = null
    let vivo = true
    sb.auth.getUser().then(({ data: { user } }) => {
      if (!user || !vivo) return
      const eu = { id: user.id, nome: (user.user_metadata?.name as string) || (user.email ?? '').split('@')[0], cor: corDe(user.id) }
      canal = sb.channel(`cad-${drawingId}`, { config: { presence: { key: user.id }, broadcast: { self: false } } })
      canal.on('broadcast', { event: 'cursor' }, ({ payload }) => {
        const p = payload as CursorRemoto
        cursores.current.set(p.id, { ...p, t: Date.now() }); muda.current()
      })
      canal.on('broadcast', { event: 'ed' }, ({ payload }) => recebe.current?.(payload))
      canal.on('presence', { event: 'sync' }, () => {
        const st = canal!.presenceState<{ nome: string; cor: string }>()
        const lista = Object.entries(st).filter(([k]) => k !== user.id).map(([k, v]) => ({ id: k, nome: v[0]?.nome ?? '?', cor: v[0]?.cor ?? '#888' }))
        setPresentes(lista)
        for (const k of Array.from(cursores.current.keys())) if (!st[k]) cursores.current.delete(k)
        muda.current()
      })
      canal.subscribe(s => { if (s === 'SUBSCRIBED') { canal!.track({ nome: eu.nome, cor: eu.cor }); conecta.current?.() } }) // ao reconectar, busca o que perdeu
      let ult = 0, pend: ReturnType<typeof setTimeout> | null = null, ultimo: [number | null, number | null] = [null, null]
      const manda = () => { ult = Date.now(); pend = null; canal?.send({ type: 'broadcast', event: 'cursor', payload: { ...eu, x: ultimo[0], y: ultimo[1] } }) }
      enviaEd.current = p => { canal?.send({ type: 'broadcast', event: 'ed', payload: p }) }
      enviar.current = (x, y) => {
        ultimo = [x, y]
        if (Date.now() - ult > 50) manda(); else if (!pend) pend = setTimeout(manda, 50)
      }
    })
    return () => { vivo = false; enviar.current = () => {}; enviaEd.current = () => {}; cursores.current.clear(); setPresentes([]); if (canal) sb.removeChannel(canal) }
  }, [drawingId])

  return { cursores, presentes, enviarCursor: (x: number | null, y: number | null) => enviar.current(x, y), enviarEd: (p: unknown) => enviaEd.current(p) }
}
