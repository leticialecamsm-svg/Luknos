'use client'
import { DIRECOES } from '@/lib/project-reading/cad-vista'

import { efeitoLinear, soUmLado, DIFUSOR_PADRAO, lmmDoIes, APLICACOES, type LuzLinear, type Aplicacao } from '@/lib/project-reading/cad-luz-linear'
import { lerIes } from '@/lib/project-reading/cad-luz'
import { IES_FITA } from '@/lib/project-reading/cad-ies-fabricantes'

const num = (v: string, d = 0) => { const n = parseFloat(v.replace(',', '.')); return isNaN(n) ? d : n }

/** Efeito de luz de fita/perfil (aplicação, fluxo, IES, lado). `wm` = W/m da fita, só pra sugerir o fluxo. */
export function LuzLinearFields({ id, ll, onChange: setLL, wm, perfil = false, largo = false }: { largo?: boolean; perfil?: boolean; id: string | number; ll: LuzLinear | undefined; onChange: (v: LuzLinear | undefined) => void; wm?: number }) {
  const ef = ll && ll.lmm > 0 ? efeitoLinear(ll) : null
  const inp = (rotulo: string, chave: keyof LuzLinear, valor: number | undefined, ph: string) => (
    <label key={`${id}:${chave}:${valor}`} className="flex flex-col text-[10px] text-gray-500">{rotulo}
      <input defaultValue={valor !== undefined ? String(valor).replace('.', ',') : ''} placeholder={ph} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
        onBlur={e => { const n = num(e.target.value, NaN); if (ll && !isNaN(n) && n !== valor) setLL({ ...ll, [chave]: n }); else if (ll && chave === 'nicho' && !e.target.value.trim() && valor !== undefined) setLL({ ...ll, nicho: undefined }) }}
        className="text-xs border border-gray-200 rounded px-1.5 py-0.5 bg-white text-gray-800" />
    </label>
  )
  return (
                      <div className={`border border-amber-200 bg-amber-50/50 rounded-lg p-2 min-w-0 ${largo ? 'md:columns-2 md:gap-3 [&>*]:mb-1.5 [&>*]:break-inside-avoid' : 'space-y-1.5'}`}>
                        <p className="text-[11px] font-bold text-amber-800">Efeito de luz</p>
                        <select value={ll?.aplic ?? ''} onChange={e => { const a = e.target.value as Aplicacao | ''; setLL(a ? { ies: ll?.ies ?? IES_FITA, iesCompr: ll?.iesCompr, difusor: ll?.difusor, lmm: ll?.lmm ?? (wm ? Math.round(wm * 90) : 900), pd: ll?.pd ?? 2.7, alt: ll?.alt ?? 2.1, plano: ll?.plano ?? 0, lado: ll?.lado, umLado: ll?.umLado, inclinado: ll?.inclinado, vista: ll?.vista, nicho: ll?.nicho, aplic: a } : undefined) }}
                          className="w-full text-xs border border-gray-200 rounded px-1 py-1 bg-white">
                          <option value="">Sem cálculo</option>
                          {APLICACOES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                        </select>
                        {ll && (<>
                          <div className="grid grid-cols-2 gap-1.5">
                            {inp(perfil ? 'Fluxo da fita nua (lm/m)' : 'Fluxo (lm/m)', 'lmm', ll.lmm, '900')}
                            {perfil && inp('Transmissão do difusor (0–1)', 'difusor', ll.difusor ?? DIFUSOR_PADRAO, '0,8')}
                            {inp('Pé-direito (m)', 'pd', ll.pd, '2,7')}
                            {(ll.aplic === 'marc-baixo' || ll.aplic === 'marc-cima') && inp('Altura da fita (m)', 'alt', ll.alt, '2,1')}
                            {ll.aplic === 'sanca' && <>{inp('Fita ao teto (m)', 'folga', ll.folga, '0,25')}{inp('Altura da aba (m)', 'aba', ll.aba, '0,12')}{inp('Recuo da aba (m)', 'recuo', ll.recuo, '0,08')}</>}
                            {inp('Plano (m)', 'plano', ll.plano, '0')}
                            {!ll.vista && (ll.aplic === 'teto' || ll.aplic === 'marc-baixo') && inp('Altura do nicho (m)', 'nicho', ll.nicho, 'sem nicho')}
                          </div>
                          <div className="space-y-1 rounded-md bg-white border border-amber-100 p-1.5">
                            <label className="flex items-center justify-between gap-2 text-[11px] text-gray-700">
                              <span className="truncate">{ll.ies ? `IES: ${ll.ies.nome}` : 'Arquivo IES da fita (opcional)'}</span>
                              <input type="file" accept=".ies,.IES" className="hidden" onChange={async e => {
                                const f = e.target.files?.[0]; e.target.value = ''; if (!f) return
                                try { const ies = lerIes(await f.text(), f.name); setLL({ ...ll, ies, iesCompr: ll.iesCompr ?? 1, lmm: lmmDoIes(ies, ll.iesCompr ?? 1) }) } catch (err: any) { alert(err?.message ?? 'Não consegui ler o IES.') }
                              }} />
                              <span className="shrink-0 text-[11px] font-medium text-amber-800 border border-amber-300 rounded px-1.5 py-0.5 cursor-pointer">{ll.ies ? 'trocar' : 'enviar'}</span>
                            </label>
                            {ll.ies && (<>
                              <div className="grid grid-cols-2 gap-1.5">
                                {inp('Comprimento medido no IES (m)', 'iesCompr', ll.iesCompr ?? 1, '1')}
                                <p className="text-[10px] text-gray-500 self-end">{ll.ies.lm} lm no arquivo → {lmmDoIes(ll.ies, ll.iesCompr ?? 1)} lm/m</p>
                              </div>
                              <button onClick={() => setLL({ ...ll, lmm: lmmDoIes(ll.ies!, ll.iesCompr ?? 1) })} className="text-[10px] text-amber-800 underline">usar o fluxo do IES</button>
                              <button onClick={() => setLL({ ...ll, ies: undefined })} className="ml-2 text-[10px] text-gray-500 underline">tirar o IES</button>
                              <p className="text-[10px] text-gray-500">{ll.aplic === 'teto' || ll.aplic === 'marc-baixo' ? 'O formato da luz direta vem do corte do IES.' : 'Nas aplicações que rebatem (sanca, dilatação, marcenaria pra cima) o IES define só o fluxo; o espalhamento vem do rebote.'}</p>
                            </>)}
                          </div>
                          <label className="flex items-center gap-1.5 text-[11px] text-gray-700"><input type="checkbox" checked={!!ll.inclinado} onChange={e => setLL({ ...ll, inclinado: e.target.checked ? 45 : undefined })} /> Perfil 45° (facho inclinado)</label>
                          <label className="block text-[11px] text-gray-700">Este desenho é
                            <select value={ll.vista ?? ''} onChange={e => setLL({ ...ll, vista: (e.target.value || undefined) as typeof ll.vista })} className="w-full text-xs border border-gray-200 rounded px-1 py-1 bg-white">
                              <option value="">Planta baixa</option>
                              {DIRECOES.map(([v, t]) => <option key={v} value={v}>Vista / corte: luz pra {t}</option>)}
                            </select></label>
                          {ll.inclinado && !ll.vista && !soUmLado(ll) && <button onClick={() => setLL({ ...ll, lado: (ll.lado ?? 1) === 1 ? -1 : 1 })} className="w-full text-[11px] font-medium border border-amber-300 bg-white text-amber-800 rounded py-1">⇄ Trocar o lado da inclinação</button>}
                          {!ll.vista && ll.aplic !== 'sanca' && ll.aplic !== 'dilatacao' && (
                            <select value={ll.umLado ? '1' : ''} onChange={e => setLL({ ...ll, umLado: !!e.target.value })} className="w-full text-xs border border-gray-200 rounded px-1 py-1 bg-white">
                              <option value="">Luz pros dois lados</option>
                              <option value="1">Só um lado (encostada na parede)</option>
                            </select>
                          )}
                          {!ll.vista && soUmLado(ll) && <button onClick={() => setLL({ ...ll, lado: (ll.lado ?? 1) === 1 ? -1 : 1 })} className="w-full text-[11px] font-medium border border-amber-300 bg-white text-amber-800 rounded py-1">⇄ Trocar o lado da luz</button>}
                          {perfil && <p className="text-[10px] text-gray-500">Sai do perfil: {Math.round(ll.lmm * (ll.difusor ?? DIFUSOR_PADRAO))} lm/m (a fita sozinha é {ll.lmm}).</p>}
                          {ll.vista && <p className="text-[11px] text-amber-900">A altura de cada nicho é medida no desenho, e o lux aparece dentro dele.</p>}
                          {ef && !ll.vista && <p className="text-[11px] text-amber-900">Até {Math.round(ef.pico)} lx no plano · ilumina uma faixa de ~{(ef.ate - ef.desde).toFixed(1).replace('.', ',')} m</p>}
                          <p className="text-[10px] text-gray-500">{ll.aplic === 'sanca' || ll.aplic === 'marc-cima' ? 'A luz bate no teto (reflete ~70%) e desce espalhada.' : ll.aplic === 'dilatacao' ? 'A luz lava a parede e reflete pro ambiente, perto dela.' : 'Luz direta, pra baixo.'} Não conta a luz refletida pelas outras paredes.</p>
                        </>)}
                      </div>
  )
}
