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
    <section className="border border-surface-border rounded-card bg-white p-3">
      <button onClick={() => setAberto(a => !a)} className="flex items-center gap-2 w-full text-left">
        <Users className="w-4 h-4 text-brand-600" />
        <span className="text-sm font-bold text-navy">Quem pode usar o laboratório</span>
        <span className="text-xs text-navy-muted truncate">
          {rows === null ? 'carregando...' : liberados.length ? liberados.map(r => r.name).join(', ') : 'só você'}
        </span>
        <span className="ml-auto text-xs text-brand-600 font-medium">{aberto ? 'fechar' : 'escolher'}</span>
      </button>
      {aberto && (
        <div className="mt-3 grid sm:grid-cols-2 lg:grid-cols-3 gap-1">
          {(rows ?? []).map(m => (
            <label key={m.id} className="flex items-center gap-2 text-sm px-2 py-1.5 rounded-lg hover:bg-surface-secondary cursor-pointer">
              <input type="checkbox" checked={m.liberado} onChange={() => alternar(m)} className="accent-brand-600" />
              <span className="font-medium text-navy">{m.name}</span>
              <span className="text-xs text-gray-400 truncate">{m.email}</span>
            </label>
          ))}
          <p className="sm:col-span-2 lg:col-span-3 text-xs text-navy-muted px-2 pt-1">
            Cada pessoa vê só os desenhos dela. A biblioteca de blocos é a mesma pra todos. Link pra mandar: app.luknos.com.br/dashboard/project-reading/cad-lab
          </p>
        </div>
      )}
      {erro && <p className="text-xs text-red-600 mt-2">{erro}</p>}
    </section>
  )
}
