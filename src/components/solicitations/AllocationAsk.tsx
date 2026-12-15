'use client'

// Venda fechada -> pergunta se quer solicitar o Projeto de Alocação de pontos.
// Uso: const { ask, askModal } = useAllocationAsk(); await ask({ solicitationId }) ; {askModal}

import { useState, useRef } from 'react'
import { Crosshair, Loader2 } from 'lucide-react'
import { Portal } from '@/components/ui/Portal'
import { useToast } from '@/components/ui/Toast'
import { getAllocationAsk, createDesignProjectForSolicitation } from '@/lib/solicitations/actions'

type Target = { solicitationId: string; clientId: string; architectId: string | null }

export function useAllocationAsk() {
  const [target, setTarget] = useState<Target | null>(null)
  const [date, setDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const done = useRef<(() => void) | null>(null)
  const toast = useToast()

  // Resolve quando a pessoa responde (ou na hora, se não há o que perguntar).
  async function ask(ref: { solicitationId?: string | null; quoteId?: string | null }): Promise<void> {
    const t = await getAllocationAsk(ref).catch(() => null)
    if (!t) return
    setDate(''); setError(null); setTarget(t)
    await new Promise<void>(resolve => { done.current = resolve })
  }

  function close() {
    setTarget(null)
    done.current?.()
    done.current = null
  }

  async function confirm() {
    if (!target) return
    setSaving(true)
    const r = await createDesignProjectForSolicitation({ ...target, kind: 'alocacao_pontos', deliveryDate: date || null })
    setSaving(false)
    if (r.error) { setError(r.error); return }
    toast.success('SOLICITADO', 'Projeto de alocação de pontos criado', { action: { label: 'Ver solicitação', href: `/solicitacoes/${target.solicitationId}?tab=alocacao` } })
    close()
  }

  const askModal = target ? (
    <Portal>
      <div className="fixed inset-0 modal-backdrop z-[9999] flex items-center justify-center p-4" onClick={e => e.stopPropagation()}>
        <div role="dialog" aria-modal="true" aria-label="Solicitar alocação de pontos" className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-5">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0"><Crosshair className="w-5 h-5" /></span>
            <p className="text-base font-semibold text-gray-900 leading-snug">Solicitar um projeto de alocação de pontos para essa venda?</p>
          </div>
          <label className="block text-xs text-gray-500 mt-4">Data de entrega (opcional)
            <input type="date" value={date} onChange={e => setDate(e.target.value)} className="input mt-1 w-full" />
          </label>
          {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
          <div className="flex gap-2 mt-4">
            <button type="button" onClick={close} disabled={saving} className="btn-secondary flex-1 justify-center">Agora não</button>
            <button type="button" onClick={confirm} disabled={saving} className="btn-primary flex-1 justify-center">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} Sim, solicitar
            </button>
          </div>
        </div>
      </div>
    </Portal>
  ) : null

  return { ask, askModal }
}
