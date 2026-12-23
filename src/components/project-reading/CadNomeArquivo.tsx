'use client'

// Antes de baixar: mostra o nome sugerido do arquivo e deixa trocar.
import { useState } from 'react'
import { FileDown } from 'lucide-react'

export const limparNome = (n: string) => n.replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '-').trim()

export function CadNomeArquivo({ sugestao, onOk, onCancel }: { sugestao: string; onOk: (nome: string) => void; onCancel: () => void }) {
  const [nome, setNome] = useState(() => limparNome(sugestao))
  const ok = () => onOk(limparNome(nome) || limparNome(sugestao))
  return (
    <div className="fixed inset-0 z-[90] bg-black/50 flex items-center justify-center p-4" onClick={onCancel}>
      <form className="w-full max-w-md bg-white rounded-xl p-4 space-y-3" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); ok() }}>
        <label className="block text-sm font-bold text-navy" htmlFor="nome-arquivo">Nome do arquivo</label>
        <div className="flex items-center gap-2">
          <input id="nome-arquivo" autoFocus value={nome} onFocus={e => e.target.select()} onChange={e => setNome(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') onCancel() }} className="flex-1 min-w-0 text-sm border border-gray-300 rounded-lg px-3 py-2 text-gray-800" />
          <span className="text-sm text-gray-400">.pdf</span>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="text-sm text-gray-600 border border-gray-200 rounded-lg px-4 py-2">Cancelar</button>
          <button type="submit" className="flex items-center gap-1.5 text-sm font-medium bg-brand-600 text-white rounded-lg px-4 py-2"><FileDown className="w-4 h-4" /> Baixar</button>
        </div>
      </form>
    </div>
  )
}
