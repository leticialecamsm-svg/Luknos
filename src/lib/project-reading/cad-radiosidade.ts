// Fase 2 do cálculo luminotécnico: radiosidade com visibilidade.
// O ambiente vira piso, teto e paredes divididos em trechos (patches); cada
// trecho recebe a luz direta das luminárias e das fitas (amostradas a cada
// poucos cm), reemite ρ·E e troca luz com os outros trechos pelo fator de
// forma  F ≈ cosθi·cosθj·Aj / (π·d²), só quando um enxerga o outro (paredes e
// aba da sanca bloqueiam). Resolve:  E_i = E_dir,i + Σ F_ij·ρ_j·E_j.
// Tudo em metros. Superfícies difusas; sem móveis nem janelas (ρ=0 ainda não).

import { curvaDe, intensidadeEm } from './cad-luz'
import { cortePorMetro } from './cad-luz-linear'
import { areaPoligono, dentro, passoOficial, type CalcAmb, type FontePonto, type FonteLinear, type Celula, type Metricas } from './cad-calculo'

interface Obst { ax: number; ay: number; bx: number; by: number; z0: number; z1: number; id: number }
interface Emissor { x: number; y: number; z: number; nx: number; ny: number; nz: number; I: (dx: number, dy: number, dz: number) => number; sanca: boolean }
interface Patch { x: number; y: number; z: number; nx: number; ny: number; nz: number; A: number; rho: number; tipo: 'piso' | 'teto' | 'parede'; parede: number }

export interface Radiosidade {
  patches: Patch[]; E: Float32Array
  piso: Celula[]; passo: number // plano útil, grade fina
  teto: { x: number; y: number; e: number; L: number; l: number }[]; passoTeto: number
  m: Metricas
  emDireta: number // Em só com a luz direta
  luminanciaTeto: number; luminanciaParedes: number // cd/m²
  fitaVista: { x: number; y: number; z: number }[]; olhos: number // pontos de onde a fita aparece (sentado/em pé)
  poly: number[] // contorno em sentido anti-horário (parede i = ponto i → i+1; normal pra dentro)
  /** Iluminância (lux, já com a manutenção) num ponto qualquer com a normal dada; `parede` = parede onde o ponto está (ou -1). */
  ponto: (x: number, y: number, z: number, nx: number, ny: number, nz: number, parede?: number) => number
  emissoras: { x: number; y: number; ref?: FontePonto['ref'] }[]
  iter: number
}

function cruza(o: Obst, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const rx = bx - ax, ry = by - ay, sx = o.bx - o.ax, sy = o.by - o.ay
  const den = rx * sy - ry * sx
  if (Math.abs(den) < 1e-12) return false
  const qx = o.ax - ax, qy = o.ay - ay
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den
  if (t <= 1e-4 || t >= 1 - 1e-4 || u < 0 || u > 1) return false
  const z = az + (bz - az) * t
  return z >= o.z0 && z <= o.z1
}
const visivel = (obs: Obst[], ax: number, ay: number, az: number, bx: number, by: number, bz: number, ig1 = -1, ig2 = -1) => {
  for (const o of obs) if (o.id !== ig1 && o.id !== ig2 && cruza(o, ax, ay, az, bx, by, bz)) return false
  return true
}

export function resolver(poly0: number[], pontos: FontePonto[], lineares: FonteLinear[], c: CalcAmb, opts: { maxPatches?: number; abertas?: number[] } = {}): Radiosidade {
  // contorno anti-horário (normais das paredes pra dentro)
  let poly = poly0
  let sg = 0; for (let i = 0; i < poly.length; i += 2) { const j = (i + 2) % poly.length; sg += poly[i] * poly[j + 1] - poly[j] * poly[i + 1] }
  if (sg < 0) { poly = []; for (let i = poly0.length - 2; i >= 0; i -= 2) poly.push(poly0[i], poly0[i + 1]) }
  const nE = poly.length / 2, pd = c.pd
  // paredes integradas (se o contorno foi invertido, o número da parede muda junto)
  const abertas = new Set((opts.abertas ?? []).map(i => (sg < 0 ? (2 * nE - 2 - i) % nE : i)))
  const area = areaPoligono(poly)

  // obstáculos: paredes (cheias) e abas das sancas
  const obs: Obst[] = []
  for (let i = 0; i < nE; i++) { if (abertas.has(i)) continue; const j = (i + 1) % nE; obs.push({ ax: poly[i * 2], ay: poly[i * 2 + 1], bx: poly[j * 2], by: poly[j * 2 + 1], z0: -1, z1: pd + 1, id: i }) }

  // emissores
  const em: Emissor[] = []
  for (const p of pontos) {
    const cv = curvaDe({ ...p.luz, pd, plano: 0 }), q = Math.max(1, p.luz.qtd || 1), z = pd
    const t = ((p.aim?.incl ?? 0) * Math.PI) / 180, az = ((p.aim?.azim ?? 0) * Math.PI) / 180
    const ax = Math.sin(t) * Math.cos(az), ay = Math.sin(t) * Math.sin(az), azz = -Math.cos(t) // eixo do facho
    em.push({ x: p.x, y: p.y, z, nx: 0, ny: 0, nz: -1, sanca: false, I: (dx, dy, dz) => q * intensidadeEm(cv, (Math.acos(Math.max(-1, Math.min(1, dx * ax + dy * ay + dz * azz))) * 180) / Math.PI) })
  }
  let nAba = nE
  const amostrasLin: number[] = []
  for (const f of lineares) {
    const L = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), ux = (f.b[0] - f.a[0]) / (L || 1), uy = (f.b[1] - f.a[1]) / (L || 1)
    const ap = f.l.aplic, sobe = ap === 'marc-cima' || ap === 'sanca' || ap === 'dilatacao'
    const z = ap === 'teto' ? pd - 0.01 : ap === 'sanca' ? pd - (f.l.folga ?? 0.25) : ap === 'dilatacao' ? pd - 0.03 : (f.l.alt ?? 2.1)
    const step = Math.max(0.05, L / 120), n = Math.max(1, Math.ceil(L / step)), fl = (f.l.lmm * L) / n
    const nz = sobe ? 1 : -1
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n
      const J = !sobe ? cortePorMetro(f.l) : null
      em.push({ x: f.a[0] + ux * L * t, y: f.a[1] + uy * L * t, z, nx: 0, ny: 0, nz, sanca: ap === 'sanca',
        I: J
          ? (dx, dy, dz) => {
              // fator do IES sobre o lambertiano, no corte perpendicular à fita
              const c = dz * nz; if (c <= 0) return 0
              const pr = Math.abs(-uy * dx + ux * dy), g = Math.atan2(pr, c), lamb = (f.l.lmm * Math.cos(g)) / 2
              return (fl / Math.PI) * c * (lamb > 1e-9 ? J((g * 180) / Math.PI) / lamb : 0)
            }
          : (_dx, _dy, dz) => ((fl / Math.PI) * Math.max(0, dz * nz)) })
    }
    amostrasLin.push(n)
    if (ap === 'sanca' && L > 1e-6) {
      const lado = f.l.lado ?? 1, rc = f.l.recuo ?? 0.08, nxp = -uy * lado * rc, nyp = ux * lado * rc
      obs.push({ ax: f.a[0] + nxp, ay: f.a[1] + nyp, bx: f.b[0] + nxp, by: f.b[1] + nyp, z0: z - 0.15, z1: z + (f.l.aba ?? 0.12), id: nAba++ })
    }
  }

  // trechos: piso/teto em grade, teto mais fino perto das fitas; paredes em grade u×v
  let s = 0.25, patches: Patch[] = []
  const maxP = opts.maxPatches ?? 2200
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < poly.length; i += 2) { x0 = Math.min(x0, poly[i]); x1 = Math.max(x1, poly[i]); y0 = Math.min(y0, poly[i + 1]); y1 = Math.max(y1, poly[i + 1]) }
  const pertoLin = (x: number, y: number) => lineares.some(f => {
    const dx = f.b[0] - f.a[0], dy = f.b[1] - f.a[1], d2 = dx * dx + dy * dy, t = d2 ? Math.max(0, Math.min(1, ((x - f.a[0]) * dx + (y - f.a[1]) * dy) / d2)) : 0
    return Math.hypot(f.a[0] + dx * t - x, f.a[1] + dy * t - y) < 0.7
  })
  for (;;) {
    patches = []
    for (let y = y0 + s / 2; y < y1; y += s) for (let x = x0 + s / 2; x < x1; x += s) if (dentro(poly, x, y)) {
      patches.push({ x, y, z: 0, nx: 0, ny: 0, nz: 1, A: s * s, rho: c.rpiso, tipo: 'piso', parede: -1 })
      if (pertoLin(x, y)) for (const dx of [-s / 4, s / 4]) for (const dy of [-s / 4, s / 4]) patches.push({ x: x + dx, y: y + dy, z: pd, nx: 0, ny: 0, nz: -1, A: (s / 2) ** 2, rho: c.rt, tipo: 'teto', parede: -1 })
      else patches.push({ x, y, z: pd, nx: 0, ny: 0, nz: -1, A: s * s, rho: c.rt, tipo: 'teto', parede: -1 })
    }
    for (let i = 0; i < nE; i++) {
      const j = (i + 1) % nE, ax = poly[i * 2], ay = poly[i * 2 + 1], bx = poly[j * 2], by = poly[j * 2 + 1], L = Math.hypot(bx - ax, by - ay)
      if (L < 1e-6) continue
      const nu = Math.max(1, Math.round(L / s)), nv = Math.max(1, Math.round(pd / s)), ex = (bx - ax) / L, ey = (by - ay) / L, nxw = -ey, nyw = ex
      for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
        const t = (a + 0.5) / nu
        patches.push({ x: ax + (bx - ax) * t + nxw * 0.002, y: ay + (by - ay) * t + nyw * 0.002, z: ((b + 0.5) / nv) * pd, nx: nxw, ny: nyw, nz: 0, A: (L / nu) * (pd / nv), rho: abertas.has(i) ? 0 : c.rp, tipo: 'parede', parede: i })
      }
    }
    if (patches.length <= maxP || s > 2) break
    s *= 1.25
  }
  const N = patches.length

  // luz direta nos trechos
  const Edir = new Float32Array(N)
  const direta = (px: number, py: number, pz: number, nx: number, ny: number, nz: number, ig: number) => {
    let e = 0
    for (const m of em) {
      const dx = px - m.x, dy = py - m.y, dz = pz - m.z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2)
      if (d < 1e-4) continue
      const ux = dx / d, uy = dy / d, uz = dz / d
      const ct = -(nx * ux + ny * uy + nz * uz); if (ct <= 0) continue
      const I = m.I(ux, uy, uz); if (I <= 0) continue
      if (!visivel(obs, m.x, m.y, m.z, px, py, pz, ig)) continue
      e += (I * ct) / d2
    }
    return e
  }
  for (let i = 0; i < N; i++) { const p = patches[i]; Edir[i] = direta(p.x, p.y, p.z, p.nx, p.ny, p.nz, p.parede) }

  // fatores de forma (com visibilidade) e iteração
  const F = new Float32Array(N * N)
  for (let i = 0; i < N; i++) {
    const a = patches[i]
    for (let j = 0; j < N; j++) {
      if (i === j) continue
      const b = patches[j]
      if (a.tipo === b.tipo && a.tipo !== 'parede') continue // piso-piso, teto-teto: coplanares
      if (a.tipo === 'parede' && b.tipo === 'parede' && a.parede === b.parede) continue
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2)
      const ci = (a.nx * dx + a.ny * dy + a.nz * dz) / d, cj = -(b.nx * dx + b.ny * dy + b.nz * dz) / d
      if (ci <= 0 || cj <= 0) continue
      if (!visivel(obs, a.x, a.y, a.z, b.x, b.y, b.z, a.parede, b.parede)) continue
      // o "+ A" (fórmula do disco) impede que dois trechos quase colados passem de 100%
      F[i * N + j] = (ci * cj * b.A) / (Math.PI * d2 + b.A)
    }
    // um trecho não pode "enxergar" mais que o hemisfério inteiro: senão cria luz do nada
    let soma = 0
    for (let j = 0; j < N; j++) soma += F[i * N + j]
    if (soma > 1) for (let j = 0; j < N; j++) F[i * N + j] /= soma
  }
  const E = Float32Array.from(Edir)
  let iter = 0
  for (; iter < 30; iter++) {
    let dif = 0, tot = 0
    for (let i = 0; i < N; i++) {
      let acc = Edir[i]
      const row = i * N
      for (let j = 0; j < N; j++) { const f = F[row + j]; if (f) acc += f * patches[j].rho * E[j] }
      dif += Math.abs(acc - E[i]); tot += acc; E[i] = acc
    }
    if (tot > 0 && dif / tot < 0.005) { iter++; break }
  }

  // iluminância no plano útil: direta + luz dos trechos
  const plano = c.plano
  const Eponto = (x: number, y: number, z: number, nx: number, ny: number, nz: number, ig = -1, soDireta = false) => {
    let e = direta(x, y, z, nx, ny, nz, ig)
    if (soDireta) return e
    let refletida = 0, visto = 0
    for (let j = 0; j < N; j++) {
      const b = patches[j]
      const dx = b.x - x, dy = b.y - y, dz = b.z - z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2)
      if (d < 1e-4) continue
      const ci = (nx * dx + ny * dy + nz * dz) / d, cj = -(b.nx * dx + b.ny * dy + b.nz * dz) / d
      if (ci <= 0 || cj <= 0) continue
      if (!visivel(obs, x, y, z, b.x, b.y, b.z, ig, b.parede)) continue
      const ff = (ci * cj * b.A) / (Math.PI * d2 + b.A)
      visto += ff; refletida += ff * b.rho * E[j]
    }
    return e + refletida / Math.max(1, visto)
  }
  const Eplano = (x: number, y: number, soDireta = false) => Eponto(x, y, plano, 0, 0, 1, -1, soDireta)

  const dmax = Math.max(x1 - x0, y1 - y0), p = passoOficial(dmax)
  const distBorda = (x: number, y: number) => { let m = Infinity; for (let i = 0; i < nE; i++) { const j = (i + 1) % nE, ax = poly[i * 2], ay = poly[i * 2 + 1], dx = poly[j * 2] - ax, dy = poly[j * 2 + 1] - ay, d2 = dx * dx + dy * dy, t = d2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / d2)) : 0; m = Math.min(m, Math.hypot(ax + dx * t - x, ay + dy * t - y)) } return m }
  const vals: { x: number; y: number; e: number; ed: number }[] = []
  for (let y = y0 + p / 2; y < y1; y += p) for (let x = x0 + p / 2; x < x1; x += p) if (dentro(poly, x, y) && distBorda(x, y) >= c.borda) vals.push({ x, y, e: Eplano(x, y) * c.fm, ed: Eplano(x, y, true) * c.fm })
  if (!vals.length) { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; vals.push({ x: cx, y: cy, e: Eplano(cx, cy) * c.fm, ed: Eplano(cx, cy, true) * c.fm }) }
  let soma = 0, somaD = 0, mn = vals[0], mx = vals[0]
  for (const v of vals) { soma += v.e; somaD += v.ed; if (v.e < mn.e) mn = v; if (v.e > mx.e) mx = v }
  const emv = soma / vals.length
  const meus = pontos.filter(q => !q.vizinho), minhas = lineares.filter(f => !f.vizinho)
  const watts = meus.reduce((a, q) => a + q.watts, 0) + minhas.reduce((a, f) => a + f.watts, 0)
  let fluxo = meus.reduce((a, q) => a + Math.max(1, q.luz.qtd || 1) * (q.luz.ies ? q.luz.ies.lm : q.luz.fluxo || 0), 0)
  for (const f of minhas) fluxo += f.l.lmm * Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1])
  const m: Metricas = { em: emv, emin: mn.e, emax: mx.e, u0: emv ? mn.e / emv : 0, g2: mx.e ? mn.e / mx.e : 0, pontos: vals.length, area, watts, wm2: area ? watts / area : 0, eficacia: watts ? (emv * area) / watts : 0, fluxo, pecas: meus.length + minhas.length, pMin: [mn.x, mn.y], pMax: [mx.x, mx.y] }

  // mapa fino no plano útil
  let pv = 0.2; while (((x1 - x0) / pv) * ((y1 - y0) / pv) > 3500) pv *= 1.25
  const piso: Celula[] = []
  for (let y = y0 + pv / 2; y < y1; y += pv) for (let x = x0 + pv / 2; x < x1; x += pv) if (dentro(poly, x, y)) piso.push({ x, y, e: Eplano(x, y) * c.fm })

  // teto: iluminância e luminância L = ρ·E/π
  const teto = patches.map((q, i) => ({ q, i })).filter(({ q }) => q.tipo === 'teto').map(({ q, i }) => ({ x: q.x, y: q.y, e: E[i] * c.fm, L: (c.rt * E[i] * c.fm) / Math.PI, A: q.A }))
  const lumMed = (tipo: 'teto' | 'parede', rho: number) => { let sA = 0, sE = 0; patches.forEach((q, i) => { if (q.tipo === tipo) { sA += q.A; sE += q.A * E[i] } }); return sA ? (rho * (sE / sA) * c.fm) / Math.PI : 0 }

  // fita escondida: de pontos do olhar (sentado 1,10 m e em pé 1,60 m), alguma amostra da sanca aparece?
  const sancas = em.filter(m => m.sanca)
  const fitaVista: { x: number; y: number; z: number }[] = []
  let olhos = 0
  if (sancas.length) {
    const passoOlho = 0.5, amost = sancas.filter((_, i) => i % 3 === 0)
    for (let y = y0 + passoOlho / 2; y < y1; y += passoOlho) for (let x = x0 + passoOlho / 2; x < x1; x += passoOlho) if (dentro(poly, x, y) && distBorda(x, y) > 0.3)
      for (const z of [1.1, 1.6]) { olhos++; if (amost.some(m => visivel(obs, x, y, z, m.x, m.y, m.z))) fitaVista.push({ x, y, z }) }
  }
  return { poly, ponto: (x, y, z, nx, ny, nz, parede = -1) => Eponto(x, y, z, nx, ny, nz, parede) * c.fm, emissoras: pontos.map(q => ({ x: q.x, y: q.y, ref: q.ref })), patches, E, piso, passo: pv, teto: teto.map(({ x, y, e, L, A }) => ({ x, y, e, L, l: Math.sqrt(A) })), passoTeto: s, m, emDireta: somaD / vals.length, luminanciaTeto: lumMed('teto', c.rt), luminanciaParedes: lumMed('parede', c.rp), fitaVista, olhos, iter }
}
