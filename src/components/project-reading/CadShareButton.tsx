'use client'

import { useState } from 'react'
import { Share2 } from 'lucide-react'
import { listCadDrawingShare, setCadDrawingShare, type CadShareMember } from '@/lib/project-reading/cad-drawing-actions'

// Escolhe com quem o desenho é compartilhado (só quem criou). Quem recebe
// vê o desenho na lista dela, abre e edita; não renomeia nem apaga.
export function CadShareButton({ id, onChange }: { id: string; onChange?: () => void }) {
  const [aberto, setAberto] = useState(false)
  const [rows, setRows] = useState<CadShareMember[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  function abrir() {
    const v = !aberto; setAberto(v)
    if (v) { setRows(null); setErro(null); listCadDrawingShare(id).then(r => { setRows(r.rows ?? []); setErro(r.error ?? null) }).catch(() => setErro('Sem conexão')) }
  }
  async function alternar(m: CadShareMember) {
    const v = !m.marcado
    setRows(rs => rs?.map(x => (x.id === m.id ? { ...x, marcado: v } : x)) ?? null)
    const r = await setCadDrawingShare(id, m.id, v).catch(() => ({ error: 'Sem conexão' }))
    if (r.error) { setErro(r.error); setRows(rs => rs?.map(x => (x.id === m.id ? { ...x, marcado: !v } : x)) ?? null) } else onChange?.()
  }
  const n = rows?.filter(r => r.marcado).length
  return (
    <div className="relative">
      <button onClick={abrir} className="flex items-center gap-1 text-xs font-medium border border-brand-600 text-brand-600 rounded-lg px-2.5 py-1 hover:bg-brand-50">
        <Share2 className="w-3.5 h-3.5" /> Compartilhar{n ? ` (${n})` : ''}
      </button>
      {aberto && (
        <div className="absolute left-0 top-full mt-1 z-50 w-80 bg-white border border-surface-border rounded-xl shadow-xl p-2">
          <p className="text-xs font-bold text-navy px-2 pb-1">Quem pode abrir e editar este desenho</p>
          {rows === null && !erro && <p className="text-xs text-gray-400 px-2 py-1">Carregando...</p>}
          {rows?.length === 0 && <p className="text-xs text-gray-400 px-2 py-1">Ninguém liberado no laboratório ainda (botão &quot;Acesso&quot;).</p>}
          {(rows ?? []).map(m => (
            <label key={m.id} className="flex items-center gap-2 text-sm px-2 py-1.5 rounded-lg hover:bg-surface-secondary cursor-pointer">
              <input type="checkbox" checked={m.marcado} onChange={() => alternar(m)} className="accent-brand-600" />
              <span className="font-medium text-navy">{m.name}</span>
              <span className="text-[11px] text-gray-400 truncate">{m.email}</span>
            </label>
          ))}
          <p className="text-[11px] text-navy-muted px-2 pt-1">Aparece na lista de desenhos dela. Evitem editar ao mesmo tempo: vale o que for salvo por último.</p>
          {erro && <p className="text-xs text-red-600 px-2 pt-1">{erro}</p>}
          <button onClick={() => setAberto(false)} className="w-full text-xs text-gray-500 pt-1">fechar</button>
        </div>
      )}
    </div>
  )
}
