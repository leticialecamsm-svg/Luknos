'use client'

// Fase 3: elevação da parede (mapa de lux vertical), área alvo com veredito e
// corte do facho (50% / 10%) de uma luminária perto da parede.
import { useEffect, useMemo, useRef, useState } from 'react'
import { corFalsa, type CalcAmb, type FontePonto } from '@/lib/project-reading/cad-calculo'
import type { Radiosidade } from '@/lib/project-reading/cad-radiosidade'
import { elevacao, medidasParede, analisarAlvo, angulosFacho, deltaZ, espacamento, type GradeParede, type Alvo } from '@/lib/project-reading/cad-parede'

const br = (n: number, d = 0) => n.toFixed(d).replace('.', ',')
const num = (v: string, d = 0) => { const n = parseFloat(v.replace(',', '.')); return isNaN(n) ? d : n }

export function CadParedeModal({ rad, par, fontes, parede, onParede, onClose, onAim }: {
  rad: Radiosidade; par: CalcAmb; fontes: FontePonto[]; parede: number; onParede: (i: number) => void; onClose: () => void
  onAim: (alvos: { ref: NonNullable<FontePonto['ref']>; aim: { incl: number; azim: number } | null }[]) => void
}) {
  const nP = rad.poly.length / 2
  const w = useMemo(() => medidasParede(rad.poly, parede), [rad, parede])
  const [grade, setGrade] = useState<GradeParede | null>(null)
  const [alvo, setAlvo] = useState<Alvo>({ u0: 0, u1: 1, v0: 0.8, v1: 2, meta: 150 })
  const [luzK, setLuzK] = useState(0)
  const [incl, setIncl] = useState('0')

  useEffect(() => { // mede a parede (pode levar um instante) e põe o alvo no meio dela
    setGrade(null)
    const t = setTimeout(() => setGrade(elevacao(rad, parede, par.pd)), 20)
    setAlvo(a => ({ ...a, u0: w.L * 0.3, u1: w.L * 0.7, v0: Math.min(0.8, par.pd * 0.3), v1: Math.min(2, par.pd * 0.75) }))
    return () => clearTimeout(t)
  }, [rad, parede, par.pd, w.L])

  // luminárias perto da parede (até 2 m), com a distância e a posição ao longo dela
  const perto = useMemo(() => fontes.map((f, idx) => {
    const x = (f.x - w.ax) * w.nx + (f.y - w.ay) * w.ny, u = (f.x - w.ax) * w.ex + (f.y - w.ay) * w.ey
    return { f, idx, x, u }
  }).filter(o => o.x > 0.03 && o.x < 2 && o.u > -0.2 && o.u < w.L + 0.2).sort((a, b) => a.u - b.u), [fontes, w])
  useEffect(() => { setLuzK(0); const o = perto[0]; setIncl(String(o?.f.aim?.incl ?? 0)) }, [perto])
  const sel = perto[Math.min(luzK, perto.length - 1)]

  const rel = useMemo(() => (grade ? analisarAlvo(grade, alvo) : null), [grade, alvo])
  const pares = useMemo(() => (grade ? espacamento(grade, perto.map(o => o.u), (alvo.v0 + alvo.v1) / 2) : []), [grade, perto, alvo])

  const cvE = useRef<HTMLCanvasElement>(null), cvC = useRef<HTMLCanvasElement>(null), cvP = useRef<HTMLCanvasElement>(null)
  const arrasto = useRef<null | [number, number]>(null)
  const EW = 560, EH = Math.max(120, Math.min(300, (EW * par.pd) / Math.max(w.L, 0.5)))

  // elevação
  useEffect(() => {
    const cv = cvE.current; if (!cv) return
    const dpr = window.devicePixelRatio || 1; cv.width = EW * dpr; cv.height = EH * dpr
    const ctx = cv.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, EW, EH)
    if (!grade) { ctx.fillStyle = '#9ca3af'; ctx.font = '12px sans-serif'; ctx.fillText('Calculando a parede...', 12, 22); return }
    const kx = EW / grade.L, ky = EH / grade.pd
    grade.v.forEach((y, b) => grade.u.forEach((x, a) => { ctx.fillStyle = corFalsa(grade.e[b][a], alvo.meta); ctx.fillRect((x - grade.passo / 2) * kx, EH - (y + (grade.pd / grade.v.length) / 2) * ky, grade.passo * kx + 0.8, (grade.pd / grade.v.length) * ky + 0.8) }))
    ctx.fillStyle = '#fff'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'
    for (let u = 0.5; u < grade.L; u += 0.5) for (let v = 0.5; v < grade.pd; v += 0.5) {
      const a = Math.min(grade.u.length - 1, Math.round((u / grade.L) * grade.u.length)), b = Math.min(grade.v.length - 1, Math.round((v / grade.pd) * grade.v.length))
      ctx.fillText(String(Math.round(grade.e[b][a])), u * kx, EH - v * ky + 3)
    }
    ctx.textAlign = 'start'
    ctx.setLineDash([5, 3]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5
    ctx.strokeRect(alvo.u0 * kx, EH - alvo.v1 * ky, (alvo.u1 - alvo.u0) * kx, (alvo.v1 - alvo.v0) * ky); ctx.setLineDash([])
    perto.forEach((o, i) => { ctx.fillStyle = o === sel ? '#facc15' : '#e5e7eb'; ctx.beginPath(); ctx.moveTo(o.u * kx - 5, 0); ctx.lineTo(o.u * kx + 5, 0); ctx.lineTo(o.u * kx, 9); ctx.fill(); void i })
  }, [grade, alvo, perto, sel, EH])

  // perfis (vista 3): lux ao longo da altura e do comprimento, pelo centro do alvo
  useEffect(() => {
    const cv = cvP.current; if (!cv || !grade) return
    const W = 560, H = 110, dpr = window.devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr
    const ctx = cv.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H)
    const ua = Math.min(grade.u.length - 1, Math.round(((alvo.u0 + alvo.u1) / 2 / grade.L) * grade.u.length)), vb = Math.min(grade.v.length - 1, Math.round(((alvo.v0 + alvo.v1) / 2 / grade.pd) * grade.v.length))
    const alt = grade.v.map((_, b) => grade.e[b][ua]), comp = grade.u.map((_, a) => grade.e[vb][a])
    const mx = Math.max(alvo.meta * 1.2, ...alt, ...comp, 1)
    const graf = (x0: number, w0: number, ys: number[], rot: string, faixa: [number, number], total: number) => {
      ctx.strokeStyle = '#e5e7eb'; ctx.strokeRect(x0, 8, w0, H - 28)
      ctx.fillStyle = 'rgba(59,130,246,.12)'; ctx.fillRect(x0 + (faixa[0] / total) * w0, 8, ((faixa[1] - faixa[0]) / total) * w0, H - 28)
      const ym = 8 + (H - 28) * (1 - alvo.meta / mx); ctx.strokeStyle = '#16a34a'; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(x0, ym); ctx.lineTo(x0 + w0, ym); ctx.stroke(); ctx.setLineDash([])
      ctx.strokeStyle = '#d97706'; ctx.lineWidth = 1.5; ctx.beginPath(); ys.forEach((y, i) => { const px = x0 + ((i + 0.5) / ys.length) * w0, py = 8 + (H - 28) * (1 - y / mx); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py) }); ctx.stroke(); ctx.lineWidth = 1
      ctx.fillStyle = '#6b7280'; ctx.font = '10px sans-serif'; ctx.fillText(rot, x0, H - 6)
    }
    graf(34, 240, alt, 'lux × altura (0 a ' + br(grade.pd, 1) + ' m)', [alvo.v0, alvo.v1], grade.pd)
    graf(310, 240, comp, 'lux × comprimento (0 a ' + br(grade.L, 1) + ' m)', [alvo.u0, alvo.u1], grade.L)
    ctx.fillStyle = '#6b7280'; ctx.font = '9px sans-serif'; ctx.fillText(String(Math.round(mx)), 2, 16); ctx.fillText('0', 22, H - 22)
  }, [grade, alvo])

  // corte do facho (perpendicular à parede, pela luminária escolhida)
  const ang = useMemo(() => (sel ? angulosFacho({ ...sel.f.luz, pd: par.pd }) : null), [sel, par.pd])
  const tau = num(incl)
  useEffect(() => {
    const cv = cvC.current; if (!cv) return
    const W = 560, H = 300, dpr = window.devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr
    const ctx = cv.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, W, H)
    if (!sel || !ang) { ctx.fillStyle = '#9ca3af'; ctx.font = '12px sans-serif'; ctx.fillText('Nenhuma luminária com facho preenchido perto desta parede (até 2 m).', 12, 22); return }
    const x = sel.x, vao = Math.max(x * 2.2, 1.6), k = Math.min((W - 60) / vao, (H - 40) / par.pd), ox = W - 30 // parede à direita
    const x0 = ox - x * k, yTeto = 16, yPiso = yTeto + par.pd * k
    ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(ox, yTeto); ctx.lineTo(ox, yPiso); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(ox - vao * k, yTeto); ctx.lineTo(ox, yTeto); ctx.moveTo(ox - vao * k, yPiso); ctx.lineTo(ox, yPiso); ctx.stroke(); ctx.lineWidth = 1
    const raio = (aDeg: number, cor: string, larg: number, rot: string) => {
      const a = (aDeg * Math.PI) / 180, dx = Math.sin(a), dz = -Math.cos(a) // dx>0 = pra parede; dz<0 = pra baixo
      let t = Infinity
      if (dx > 1e-6) t = Math.min(t, (x - 0) / dx / 1) // até a parede (x metros à frente)
      if (dz < -1e-6) t = Math.min(t, par.pd / -dz) // até o piso
      if (!isFinite(t)) t = 3
      ctx.strokeStyle = cor; ctx.lineWidth = larg; ctx.beginPath(); ctx.moveTo(x0, yTeto); ctx.lineTo(x0 + dx * t * k, yTeto - dz * t * k); ctx.stroke()
      if (rot) { ctx.fillStyle = cor; ctx.font = '10px sans-serif'; ctx.fillText(rot, Math.min(x0 + dx * t * k + 4, W - 70), yTeto - dz * t * k - 4) }
    }
    ctx.setLineDash([])
    for (const s of [1, -1]) raio(tau + s * ang.field, '#fbbf2480', 1.5, '')
    for (const s of [1, -1]) raio(tau + s * ang.beam, '#facc15', 2.5, '')
    raio(tau, '#ffffff55', 1, '')
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(x0, yTeto, 5, 0, Math.PI * 2); ctx.fill()
    const dz50 = deltaZ(x, tau, ang.beam), dz10 = deltaZ(x, tau, ang.field)
    ctx.font = '11px sans-serif'; ctx.fillStyle = '#e5e7eb'
    if (isFinite(dz50) && dz50 < par.pd) { ctx.fillText(`facho 50%: ${br(par.pd - dz50, 2)} m do piso`, 8, H - 26) }
    if (isFinite(dz10) && dz10 < par.pd) { ctx.fillText(`campo 10%: ${br(par.pd - dz10, 2)} m do piso`, 8, H - 10) }
  }, [sel, ang, tau, par.pd])

  const dz50 = sel && ang ? deltaZ(sel.x, tau, ang.beam) : null, dz10 = sel && ang ? deltaZ(sel.x, tau, ang.field) : null
  const aplicar = (todas: boolean) => {
    if (!sel) return
    const azim = (Math.atan2(-w.ny, -w.nx) * 180) / Math.PI
    const alvos = (todas ? perto : [sel]).filter(o => o.f.ref).map(o => ({ ref: o.f.ref!, aim: tau === 0 ? null : { incl: tau, azim } }))
    onAim(alvos)
  }
  const cor = (v: RelatorioV) => (v === 'coberta' ? 'bg-green-50 text-green-800' : v === 'falhas' ? 'bg-amber-100 text-amber-900' : 'bg-red-50 text-red-700')
  type RelatorioV = 'coberta' | 'falhas' | 'nao'

  return (
    <div data-nozoom className="fixed inset-0 z-[70] p-3 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="w-full max-w-[640px] max-h-full overflow-y-auto bg-white rounded-xl shadow-2xl p-4 space-y-3" onClick={e => e.stopPropagation()} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') onClose() }}>
        <div className="flex items-center gap-2">
          <p className="text-sm font-bold text-navy flex-1">Parede e facho</p>
          <select value={parede} onChange={e => onParede(Number(e.target.value))} className="text-xs border border-gray-200 rounded px-1.5 py-1">
            {Array.from({ length: nP }, (_, i) => <option key={i} value={i}>Parede {i + 1} — {br(medidasParede(rad.poly, i).L, 2)} m</option>)}
          </select>
          <button onClick={onClose} className="text-xs text-gray-500">fechar</button>
        </div>

        <div>
          <p className="text-[11px] font-semibold text-gray-600 mb-1">Elevação — lux na parede (vista de frente). Arraste pra marcar a área alvo.</p>
          <canvas ref={cvE} style={{ width: EW, height: EH, maxWidth: '100%' }} className="rounded border border-gray-300 cursor-crosshair"
            onMouseDown={e => { const r = e.currentTarget.getBoundingClientRect(); arrasto.current = [((e.clientX - r.left) / r.width) * w.L, (1 - (e.clientY - r.top) / r.height) * par.pd] }}
            onMouseMove={e => { const a = arrasto.current; if (!a) return; const r = e.currentTarget.getBoundingClientRect(); const u = ((e.clientX - r.left) / r.width) * w.L, v = (1 - (e.clientY - r.top) / r.height) * par.pd; setAlvo(s => ({ ...s, u0: Math.max(0, Math.min(a[0], u)), u1: Math.min(w.L, Math.max(a[0], u)), v0: Math.max(0, Math.min(a[1], v)), v1: Math.min(par.pd, Math.max(a[1], v)) })) }}
            onMouseUp={() => { arrasto.current = null }} onMouseLeave={() => { arrasto.current = null }} />
          <div className="flex items-center gap-1 text-[9px] text-gray-500 mt-1"><span className="w-3 h-3 rounded-sm" style={{ background: corFalsa(alvo.meta * 0.25, alvo.meta) }} /> &lt; 50% da meta <span className="w-3 h-3 rounded-sm ml-1" style={{ background: corFalsa(alvo.meta, alvo.meta) }} /> na faixa <span className="w-3 h-3 rounded-sm ml-1" style={{ background: corFalsa(alvo.meta * 2.5, alvo.meta) }} /> &gt; 150% · triângulos no topo = luminárias perto da parede</div>
        </div>

        <div className="border border-gray-200 rounded-lg p-2 space-y-1.5">
          <p className="text-[11px] font-bold text-gray-700">Área alvo (quadro, nicho, bancada)</p>
          <div className="grid grid-cols-5 gap-1.5">
            {([['De (m)', 'u0'], ['Até (m)', 'u1'], ['Altura de', 'v0'], ['Altura até', 'v1'], ['Meta (lx)', 'meta']] as const).map(([rot, k]) => (
              <label key={k + alvo[k].toFixed(2)} className="flex flex-col text-[10px] text-gray-500">{rot}
                <input defaultValue={br(alvo[k], k === 'meta' ? 0 : 2)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} onBlur={e => setAlvo(s => ({ ...s, [k]: num(e.target.value, s[k]) }))} className="text-xs border border-gray-200 rounded px-1.5 py-0.5" />
              </label>
            ))}
          </div>
          {rel && (
            <>
              <p className={`text-xs font-semibold rounded px-2 py-1 ${cor(rel.veredito)}`}>
                {rel.veredito === 'coberta' ? 'Área coberta' : rel.veredito === 'falhas' ? 'Coberta com falhas' : 'Não coberta'} — {Math.round(rel.pct)}% da área acima da meta
              </p>
              <p className="text-[11px] text-gray-600">mín {br(rel.min)} · média {br(rel.med)} · máx {br(rel.max)} lx · máx/mín {isFinite(rel.razao) ? br(rel.razao, 1) : '—'}</p>
              {rel.motivos.map((m, i) => <p key={i} className="text-[11px] text-gray-700">• {m}</p>)}
              {rel.veredito !== 'coberta' && pares.length > 0 && (() => {
                const pior = pares.reduce((a, b) => (b.min < a.min ? b : a))
                return pior.min < alvo.meta && <p className="text-[11px] text-amber-900 bg-amber-50 rounded px-2 py-1">Entre duas luminárias vizinhas ({br(pior.dist, 2)} m de distância) a luz cai a {Math.round(pior.min)} lx na altura da área. Sugestões: reduzir o espaçamento, aproximar as luminárias da parede, inclinar mais pra ela, ou usar um facho mais aberto.</p>
              })()}
            </>
          )}
        </div>

        <canvas ref={cvP} style={{ width: 560, height: 110, maxWidth: '100%' }} className="rounded border border-gray-200" />

        <div className="border border-gray-200 rounded-lg p-2 space-y-1.5">
          <p className="text-[11px] font-bold text-gray-700">Corte do facho (perpendicular à parede, pela luminária)</p>
          {perto.length === 0 ? <p className="text-[11px] text-gray-500">Nenhuma luminária com facho preenchido a menos de 2 m desta parede.</p> : (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select value={Math.min(luzK, perto.length - 1)} onChange={e => { const k = Number(e.target.value); setLuzK(k); setIncl(String(perto[k].f.aim?.incl ?? 0)) }} className="border border-gray-200 rounded px-1.5 py-1">
                  {perto.map((o, i) => <option key={i} value={i}>Luminária {i + 1} — a {br(o.x, 2)} m da parede, em {br(o.u, 2)} m</option>)}
                </select>
                <label className="flex items-center gap-1">Inclinação pra parede <input value={incl} onChange={e => setIncl(e.target.value)} onKeyDown={e => e.stopPropagation()} className="w-12 border border-gray-200 rounded px-1 py-0.5 text-center" />°</label>
                <button onClick={() => aplicar(false)} className="px-2 py-1 rounded border border-brand-400 text-brand-600 text-[11px]">Aplicar nesta</button>
                {perto.length > 1 && <button onClick={() => aplicar(true)} className="px-2 py-1 rounded border border-brand-400 text-brand-600 text-[11px]">Aplicar em todas ({perto.length})</button>}
              </div>
              <canvas ref={cvC} style={{ width: 560, height: 300, maxWidth: '100%' }} className="rounded border border-gray-300" />
              {ang && <p className="text-[11px] text-gray-600">Facho (50%): {br(ang.beam * 2)}° · campo (10%): {br(ang.field * 2)}°. {dz50 !== null && isFinite(dz50) && `A luz forte começa a ${br(Math.max(0, par.pd - dz50), 2)} m do piso (Δz ${br(dz50, 2)} m abaixo da luminária) e a fraca chega a ${dz10 !== null && isFinite(dz10) ? br(Math.max(0, par.pd - dz10), 2) : '—'} m.`}</p>}
              <p className="text-[10px] text-gray-400">Conta rápida (Δz = x / tan(τ+α)) pra conferir. O mapa de cima é quem vale: mostra a queda gradual da luz. Depois de aplicar a inclinação, clique em "Recalcular com radiosidade" no painel.</p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
