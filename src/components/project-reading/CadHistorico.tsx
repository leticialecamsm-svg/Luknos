'use client'

import { useEffect, useState } from 'react'
import { X, History, Loader2, RotateCcw } from 'lucide-react'
import { listCadVersions, type CadVersao } from '@/lib/project-reading/cad-drawing-actions'

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Histórico do desenho: quem mudou, quando, o quê, e voltar pra uma versão. */
export default function CadHistorico({ drawingId, onVoltar, onClose }: { drawingId: string; onVoltar: (versao: string) => Promise<string | null>; onClose: () => void }) {
  const [rows, setRows] = useState<CadVersao[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pedindo, setPedindo] = useState<string | null>(null) // versão aguardando confirmação
  const [voltando, setVoltando] = useState(false)
  useEffect(() => {
    // espera um instante pro salvamento pendente entrar na lista
    const t = setTimeout(() => listCadVersions(drawingId).then(r => { setRows(r.rows ?? []); setErro(r.error ?? null) }).catch(() => { setRows([]); setErro('Sem conexão.') }), 900)
    return () => clearTimeout(t)
  }, [drawingId])
  async function voltar(id: string) {
    setVoltando(true); setErro(null)
    const e = await onVoltar(id).catch(() => 'Sem conexão.')
    if (e) { setErro(e); setVoltando(false) }
  }
  return (
    <div className="fixed inset-y-0 right-0 z-50 w-80 max-w-full bg-white border-l border-surface-border shadow-2xl flex flex-col text-left">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-surface-border">
        <History className="w-4 h-4 text-brand-600" /><p className="font-semibold text-navy">Histórico</p>
        <button onClick={onClose} className="ml-auto text-gray-400 hover:text-navy" title="Fechar"><X className="w-4 h-4" /></button>
      </div>
      {erro && <p className="m-3 text-xs text-red-600">{erro}</p>}
      {!rows && <p className="p-4 flex items-center gap-2 text-xs text-gray-500"><Loader2 className="w-3.5 h-3.5 animate-spin" />Carregando...</p>}
      {rows?.length === 0 && !erro && <p className="p-4 text-xs text-gray-500">Ainda não há versões. A primeira aparece na próxima alteração.</p>}
      <ul className="flex-1 overflow-y-auto divide-y divide-surface-border">
        {rows?.map((v, i) => (
          <li key={v.id} className="px-4 py-2.5">
            <p className="text-xs text-navy"><span className="font-semibold">{v.quem}</span> · {quando(v.quando)}</p>
            <p className="text-[11px] text-gray-500">{v.resumo}</p>
            {i === 0 ? <p className="text-[11px] text-green-700 mt-1">Versão atual</p>
              : pedindo === v.id ? (
                <div className="flex gap-2 mt-1.5">
                  <button disabled={voltando} onClick={() => voltar(v.id)} className="text-[11px] font-medium bg-brand-600 text-white rounded-lg px-2.5 py-1 disabled:opacity-60">{voltando ? 'Voltando...' : 'Confirmar'}</button>
                  <button disabled={voltando} onClick={() => setPedindo(null)} className="text-[11px] text-gray-500">Cancelar</button>
                </div>
              ) : <button onClick={() => setPedindo(v.id)} className="mt-1 flex items-center gap-1 text-[11px] font-medium text-brand-700 hover:underline"><RotateCcw className="w-3 h-3" />Voltar para esta</button>}
          </li>
        ))}
      </ul>
    </div>
  )
}
