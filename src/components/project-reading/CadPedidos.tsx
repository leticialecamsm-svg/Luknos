'use client'

// Pedidos de acesso esperando resposta: a dona do desenho (ou a administradora) libera ou recusa.
import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { responderPedidoCad, type CadPedido } from '@/lib/project-reading/cad-drawing-actions'

export function CadPedidos({ pedidos, onFeito, onError }: { pedidos: CadPedido[]; onFeito: () => void; onError: (m: string) => void }) {
  const [indo, setIndo] = useState<string | null>(null)
  if (!pedidos.length) return null
  async function responder(p: CadPedido, aprovar: boolean) {
    setIndo(p.drawingId + p.userId)
    const r = await responderPedidoCad(p.drawingId, p.userId, aprovar).catch(() => ({ error: 'Sem conexão' }))
    setIndo(null)
    if (r.error) onError(r.error); else onFeito()
  }
  return (
    <div className="mb-3 border border-amber-200 bg-amber-50 rounded-xl p-3 space-y-2">
      <p className="text-xs font-bold text-amber-800 flex items-center gap-1.5"><KeyRound className="w-3.5 h-3.5" /> Pedidos de acesso ({pedidos.length})</p>
      {pedidos.map(p => (
        <div key={p.drawingId + p.userId} className="flex items-center gap-2 flex-wrap text-xs text-gray-700">
          <span className="flex-1 min-w-[12rem]"><b>{p.userName}</b> quer editar <b>{p.drawingName}</b>{p.donoName ? ` (de ${p.donoName})` : ''}</span>
          <button disabled={indo === p.drawingId + p.userId} onClick={() => responder(p, true)} className="font-medium bg-brand-600 text-white rounded-lg px-3 py-1 disabled:opacity-50">Liberar</button>
          <button disabled={indo === p.drawingId + p.userId} onClick={() => responder(p, false)} className="text-gray-600 border border-gray-300 bg-white rounded-lg px-3 py-1 disabled:opacity-50">Recusar</button>
        </div>
      ))}
    </div>
  )
}
