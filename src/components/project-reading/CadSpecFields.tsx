'use client'

import { CORES_LUZ, MONTAGENS } from '@/lib/project-reading/cad-legend'
import type { Spec } from '@/lib/project-reading/cad-state'
import { facho, lerIes, type Luz } from '@/lib/project-reading/cad-luz'
import { luzPadrao } from '@/lib/project-reading/cad-ies-padrao'

const campo = 'w-full text-sm border border-gray-200 rounded px-2 py-1 text-gray-800 bg-white'

/** Campos de especificação de um item (nome, instalação, potência, cor da luz). */
export function CadSpecFields({ value, onChange, showPower = true, nameLabel = 'Nome', tapeField = false }: { value: Spec; onChange: (v: Spec) => void; showPower?: boolean; nameLabel?: string; tapeField?: boolean }) {
  const set = (patch: Partial<Spec>) => onChange({ ...value, ...patch })
  return (
    <div className="space-y-2">
      <label className="block text-[11px] text-gray-500">{nameLabel}
        <input autoFocus value={value.name} onChange={e => set({ name: e.target.value })} onKeyDown={e => e.stopPropagation()} className={campo} /></label>
      {tapeField && (
        <label className="block text-[11px] text-gray-500">Modelo da fita
          <input value={value.tapeModel ?? ''} onChange={e => set({ tapeModel: e.target.value })} onKeyDown={e => e.stopPropagation()} placeholder="ex. COB 24V 10W/m" className={campo} /></label>
      )}
      <div className="flex gap-2">
        <label className="flex-1 text-[11px] text-gray-500">Instalação
          <select value={value.mounting} onChange={e => set({ mounting: e.target.value })} className={campo}>
            {MONTAGENS.map(m => <option key={m} value={m}>{m || '—'}</option>)}
          </select></label>
        {showPower && (
          <label className="w-24 text-[11px] text-gray-500">Potência
            <input value={value.power} onChange={e => set({ power: e.target.value })} onKeyDown={e => e.stopPropagation()} placeholder="ex. 18W" className={campo} /></label>
        )}
        <label className="w-24 text-[11px] text-gray-500">Cor da luz
          <input list="cad-cores-luz" value={value.light} onChange={e => set({ light: e.target.value })} onKeyDown={e => e.stopPropagation()} placeholder="ex. 3000K" className={campo} />
          <datalist id="cad-cores-luz">{CORES_LUZ.filter(Boolean).map(c => <option key={c} value={c} />)}</datalist></label>
      </div>
      {showPower && <LuzFields value={value.luz} nome={value.name} onChange={luz => set({ luz })} />}
      <label className="block text-[11px] text-gray-500">Ambientes
        <input value={value.rooms ?? ''} onChange={e => set({ rooms: e.target.value })} onKeyDown={e => e.stopPropagation()} placeholder="automático, pelos ambientes marcados" className={campo} /></label>
    </div>
  )
}

const num = (v: string) => { const n = Number(v.replace(',', '.')); return isFinite(n) && v.trim() !== '' ? n : undefined }

/** Facho de luz: lâmpadas no bloco, fluxo e abertura (ou IES), pé-direito e plano. */
function LuzFields({ value, onChange, nome }: { value?: Luz; nome?: string; onChange: (v: Luz | undefined) => void }) {
  const pad = !(value?.ies || value?.fluxo) ? luzPadrao(nome) : undefined
  if (!value) return <div className="space-y-1">{pad?.ies && <p className="text-[11px] text-emerald-700 bg-emerald-50 rounded px-2 py-1">IES padrão já em uso: <b>{pad.ies.nome}</b> · {pad.ies.lm} lm/lâmp. · {pad.qtd} lâmpada(s)</p>}<button type="button" onClick={() => onChange({ qtd: 1, pd: 2.7 })} className="text-[11px] text-brand-600 underline">+ Facho de luz (fluxo, abertura ou IES, pé-direito)</button></div>
  const set = (p: Partial<Luz>) => onChange({ ...value, ...p })
  const f = (value.ies || value.fluxo) ? facho(value) : null
  const n = (label: string, v: number | undefined, k: keyof Luz, ph = '', w = 'w-20') => (
    <label className={`${w} text-[11px] text-gray-500`}>{label}
      <input defaultValue={v ?? ''} onChange={e => set({ [k]: num(e.target.value) } as Partial<Luz>)} onKeyDown={e => e.stopPropagation()} placeholder={ph} className={campo} /></label>
  )
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-2 space-y-2">
      <div className="flex items-center justify-between"><span className="text-[11px] font-bold text-amber-800">Facho de luz</span>
        <button type="button" onClick={() => onChange(undefined)} className="text-[11px] text-gray-400 hover:text-red-500">remover</button></div>
      {pad?.ies && <p className="text-[11px] text-emerald-700 bg-emerald-50 rounded px-2 py-1">IES padrão já em uso: <b>{pad.ies.nome}</b> · {pad.ies.lm} lm/lâmp. Suba outro arquivo ou preencha o fluxo pra trocar.</p>}
      <div className="flex gap-2 flex-wrap">
        {n('Lâmpadas', value.qtd, 'qtd', '1')}
        {!value.ies && n('Fluxo/lâmp. (lm)', value.fluxo, 'fluxo', 'ex. 800', 'w-28')}
        {!value.ies && n('Abertura (°)', value.angulo, 'angulo', 'ex. 24', 'w-24')}
        {n('Pé-direito (m)', value.pd, 'pd', '2,7', 'w-24')}
        {n('Plano (m)', value.plano, 'plano', '0 = piso', 'w-20')}
      </div>
      <div className="flex items-center gap-2 text-[11px]">
        <label className="cursor-pointer text-brand-600 underline">{value.ies ? 'trocar IES' : 'ou subir arquivo IES'}
          <input type="file" accept=".ies,.IES" className="hidden" onChange={async e => {
            const file = e.target.files?.[0]; e.target.value = ''; if (!file) return
            try { set({ ies: lerIes(await file.text(), file.name) }) } catch (err: any) { alert(err?.message ?? 'Não consegui ler o IES.') }
          }} /></label>
        {value.ies && <span className="text-gray-600">{value.ies.nome} · {value.ies.lm} lm/lâmp. <button type="button" onClick={() => set({ ies: undefined })} className="text-gray-400 hover:text-red-500">✕</button></span>}
      </div>
      {f && <p className="text-[11px] text-gray-600">No {value.plano ? 'plano' : 'piso'}: <b>{Math.round(f.e0)} lx</b> no centro · facho (50%) com <b>{(f.r50 * 2).toFixed(2).replace('.', ',')} m</b> de diâmetro</p>}
    </div>
  )
}
