'use client'

import { useEffect, useState } from 'react'
import { Users } from 'lucide-react'
import { listCadLabMembers, setCadLabAccess, type CadLabMember } from '@/lib/project-reading/cad-access'

// Card só da dona: marca quem da equipe pode usar o Laboratório CAD.
export function CadAccessCard() {
  const [aberto, setAberto] = useState(false)
  const [rows, setRows] = useState<CadLabMember[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    listCadLabMembers().then(r => { setRows(r.rows ?? []); setErro(r.error ?? null) }).catch(() => setErro('Sem conexão'))
  }, [])

  async function alternar(m: CadLabMember) {
    const v = !m.liberado
    setRows(rs => rs?.map(x => (x.id === m.id ? { ...x, liberado: v } : x)) ?? null)
    const r = await setCadLabAccess(m.id, v).catch(() => ({ error: 'Sem conexão' }))
    if (r.error) { setErro(r.error); setRows(rs => rs?.map(x => (x.id === m.id ? { ...x, liberado: !v } : x)) ?? null) }
  }

  const liberados = rows?.filter(r => r.liberado) ?? []
  return (
    <div className="relative">
      <button onClick={() => setAberto(a => !a)} title={liberados.length ? `Liberado pra: ${liberados.map(r => r.name).join(', ')}` : 'Só você usa o laboratório'}
        className="flex items-center gap-1.5 text-xs font-medium border border-surface-border rounded-lg px-2.5 py-1 text-navy-muted hover:bg-surface-secondary">
        <Users className="w-3.5 h-3.5 text-brand-600" /> Acesso{rows ? ` (${liberados.length})` : ''}
      </button>
      {aberto && (
        <div className="absolute right-0 top-full mt-1 z-50 w-80 bg-white border border-surface-border rounded-xl shadow-xl p-2">
          <p className="text-xs font-bold text-navy px-2 pb-1">Quem pode usar o laboratório</p>
          {(rows ?? []).map(m => (
            <label key={m.id} className="flex items-center gap-2 text-sm px-2 py-1.5 rounded-lg hover:bg-surface-secondary cursor-pointer">
              <input type="checkbox" checked={m.liberado} onChange={() => alternar(m)} className="accent-brand-600" />
              <span className="font-medium text-navy">{m.name}</span>
              <span className="text-[11px] text-gray-400 truncate">{m.email}</span>
            </label>
          ))}
          <p className="text-[11px] text-navy-muted px-2 pt-1">Cada pessoa vê só os desenhos dela. A biblioteca de blocos é a mesma pra todos.</p>
          {erro && <p className="text-xs text-red-600 px-2 pt-1">{erro}</p>}
        </div>
      )}
    </div>
  )
}
