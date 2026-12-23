'use client'

// Medidas de um móvel, antes de colocar na planta (ou pra mudar um já colocado).
import { useState } from 'react'
import { valoresPadrao, type TipoMovel, type ValoresMovel } from '@/lib/project-reading/cad-moveis'

export function CadMovelModal({ tipo, inicial, confirmar, onOk, onCancel }: { tipo: TipoMovel; inicial?: ValoresMovel; confirmar: string; onOk: (v: ValoresMovel) => void; onCancel: () => void }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries({ ...valoresPadrao(tipo), ...inicial }).map(([k, x]) => [k, String(x)])))
  const ok = () => onOk(Object.fromEntries(tipo.campos.map(c => [c.key, Number((v[c.key] ?? '').replace(',', '.')) || c.padrao])) as ValoresMovel)
  return (
    <div className="fixed inset-0 z-[90] bg-black/50 flex items-center justify-center p-4" onClick={onCancel}>
      <form className="w-full max-w-xs bg-white rounded-xl p-4 space-y-3" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); ok() }}>
        <p className="text-sm font-bold text-navy">{tipo.rotulo}</p>
        <div className="grid grid-cols-2 gap-2">
          {tipo.campos.map((c, i) => (
            <label key={c.key} className="block text-[11px] text-gray-500">{c.rotulo}
              <input autoFocus={!i} inputMode="numeric" value={v[c.key] ?? ''} onFocus={e => e.target.select()} onChange={e => setV({ ...v, [c.key]: e.target.value })} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') onCancel() }} className="w-full text-sm border border-gray-300 rounded-lg px-2 py-1.5 text-gray-800" />
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="text-sm text-gray-600 border border-gray-200 rounded-lg px-3 py-1.5">Cancelar</button>
          <button type="submit" className="text-sm font-medium bg-brand-600 text-white rounded-lg px-4 py-1.5">{confirmar}</button>
        </div>
      </form>
    </div>
  )
}
