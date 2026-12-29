'use client'

import { useEffect, useState } from 'react'
import { buscarProdutosCatalogo, type ProdutoCatalogo } from '@/lib/project-reading/cad-catalog-actions'
import { CORES_LUZ, MONTAGENS } from '@/lib/project-reading/cad-legend'
import type { Spec } from '@/lib/project-reading/cad-state'
import { facho, lerIes, type Luz } from '@/lib/project-reading/cad-luz'
import { luzPadrao } from '@/lib/project-reading/cad-ies-padrao'

const campo = 'w-full text-sm border border-gray-200 rounded px-2 py-1 text-gray-800 bg-white'

/** Campos de especificação de um item (nome, instalação, potência, cor da luz). */
export function CadSpecFields({ value, onChange, showPower = true, nameLabel = 'Nome', tapeField = false, soExtras = false }: { value: Spec; onChange: (v: Spec) => void; showPower?: boolean; nameLabel?: string; tapeField?: boolean; soExtras?: boolean /* a tela do perfil já tem o resto: só foto e ambientes */ }) {
  const set = (patch: Partial<Spec>) => onChange({ ...value, ...patch })
  const extras = (
    <label className="block text-[11px] text-gray-500">Ambientes
      <input value={value.rooms ?? ''} onChange={e => set({ rooms: e.target.value })} onKeyDown={e => e.stopPropagation()} placeholder="automático, pelos ambientes marcados" className={campo} /></label>
  )
  if (soExtras) return <div className="space-y-2"><ProdutoFields value={value.produto} onChange={produto => set({ produto })} />{extras}</div>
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
      <label className="block text-[11px] text-gray-500">Cor do acabamento
        <span className="flex gap-1.5 mt-0.5">
          {([undefined, 'Branco', 'Preto'] as const).map(c => (
            <button key={c ?? ''} type="button" onClick={() => set({ acabamento: c })} className={`flex-1 flex items-center justify-center gap-1.5 text-xs rounded border py-1 ${value.acabamento === c ? 'border-brand-600 bg-brand-50 text-gray-900 font-semibold' : 'border-gray-200 text-gray-600'}`}>
              {c && <span className={`w-3 h-3 rounded-full border border-gray-400 ${c === 'Preto' ? 'bg-black' : 'bg-white'}`} />}{c ?? 'Não informado'}
            </button>
          ))}
        </span></label>
      <ProdutoFields value={value.produto} onChange={produto => set({ produto, name: value.name.trim() || !produto ? value.name : produto.nome })} />
      {showPower && <LuzFields value={value.luz} nome={value.name} onChange={luz => set({ luz })} />}
      {extras}
    </div>
  )
}

const num = (v: string) => { const n = Number(v.replace(',', '.')); return isFinite(n) && v.trim() !== '' ? n : undefined }

/** Facho de luz: lâmpadas no bloco, fluxo e abertura (ou IES), pé-direito e plano. */
function LuzFields({ value, onChange, nome }: { value?: Luz; nome?: string; onChange: (v: Luz | undefined) => void }) {
  const pad = !(value?.ies || value?.fluxo) ? luzPadrao(nome) : undefined
  if (!value) return <div className="space-y-1">{pad?.ies && <p className="text-[11px] text-emerald-700 bg-emerald-50 rounded px-2 py-1">IES padrão já em uso: <b>{pad.ies.nome}</b> · {pad.ies.lm} lm/lâmp. · {pad.qtd} lâmpada(s)</p>}<button type="button" onClick={() => onChange({ qtd: 1, pd: 2.5 })} className="text-[11px] text-brand-600 underline">+ Facho de luz (fluxo, abertura ou IES, pé-direito)</button></div>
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
        {n('Pé-direito (m)', value.pd, 'pd', '2,5', 'w-24')}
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

/** Liga o item a um produto do catálogo (a foto vai pra apresentação ao cliente). */
function ProdutoFields({ value, onChange }: { value?: Spec['produto']; onChange: (v: Spec['produto']) => void }) {
  const [aberto, setAberto] = useState(false)
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<ProdutoCatalogo[] | null>(null)
  useEffect(() => {
    if (!aberto || q.trim().length < 2) { setRows(null); return }
    const t = setTimeout(() => { buscarProdutosCatalogo(q).then(r => setRows(r.rows ?? [])).catch(() => setRows([])) }, 300)
    return () => clearTimeout(t)
  }, [q, aberto])
  return (
    <div className="border border-gray-200 rounded-lg p-2 space-y-1.5">
      <div className="flex items-center gap-2">
        {value?.foto ? <img src={value.foto} alt="" className="w-12 h-12 object-contain rounded bg-white border border-gray-100" /> : <div className="w-12 h-12 rounded bg-gray-50 border border-dashed border-gray-300" />}
        <div className="flex-1 min-w-0">
          <p className="text-[11px] text-gray-500">Produto do catálogo (foto da apresentação)</p>
          <p className="text-xs font-medium text-gray-800 truncate">{value ? `${value.nome} · ref. ${value.ref}` : 'nenhum escolhido'}</p>
        </div>
        <button type="button" onClick={() => setAberto(a => !a)} className="text-[11px] text-brand-600 underline">{aberto ? 'fechar' : value ? 'trocar' : 'escolher'}</button>
        {value && <button type="button" onClick={() => onChange(undefined)} className="text-[11px] text-gray-400 hover:text-red-500">tirar</button>}
      </div>
      {aberto && (
        <>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.stopPropagation()} placeholder="buscar por nome, referência ou modelo..." className={campo} />
          {rows?.length === 0 && <p className="text-[11px] text-gray-400">Nada encontrado no catálogo.</p>}
          <div className="grid grid-cols-3 gap-1.5 max-h-56 overflow-y-auto">
            {(rows ?? []).map(r => (
              <button type="button" key={`${r.source}:${r.ref}`} onClick={() => { onChange({ source: r.source, ref: r.ref, nome: r.nome, foto: r.foto, modelo: r.modelo }); setAberto(false) }}
                className="border border-gray-200 rounded-lg p-1 text-center hover:border-brand-400 hover:bg-brand-50">
                {r.foto && <img src={r.foto} alt="" loading="lazy" className="w-full h-16 object-contain" />}
                <p className="text-[10px] text-gray-700 leading-tight line-clamp-2">{r.nome}</p>
                <p className="text-[9px] text-gray-400">ref. {r.ref}</p>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
