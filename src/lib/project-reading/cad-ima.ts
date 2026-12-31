// Ímã do perfil: encosta em outro perfil (ponta com ponta, ou em T) e deita a lateral na parede.
export type Traco = [number, number, number, number]

const projetar = (x: number, y: number, [ax, ay, bx, by]: Traco) => {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0
  return { px: ax + t * dx, py: ay + t * dy, ux: l2 ? dx / Math.sqrt(l2) : 1, uy: l2 ? dy / Math.sqrt(l2) : 0 }
}

/**
 * Ponto do eixo do perfil perto de (x, y). `meia` é a metade da largura: na parede,
 * o eixo fica a essa distância, do lado do cursor; num canto, encosta nas duas.
 */
export function imaDoPerfil(x: number, y: number, perfis: number[][], paredes: Traco[], meia: number, tol: number, lado: [number, number] = [x, y]): [number, number] | null {
  let melhor: [number, number] | null = null, d = tol
  for (const pts of perfis) for (let i = 0; i < pts.length; i += 2) {
    const q = Math.hypot(pts[i] - x, pts[i + 1] - y)
    if (q < d) { d = q; melhor = [pts[i], pts[i + 1]] }
  }
  if (melhor) return melhor
  d = tol
  for (const pts of perfis) for (let i = 0; i + 3 < pts.length; i += 2) {
    const p = projetar(x, y, [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]]), q = Math.hypot(p.px - x, p.py - y)
    if (q < d) { d = q; melhor = [p.px, p.py] }
  }
  if (melhor) return melhor
  const perto = paredes.map(s => {
    const p = projetar(x, y, s)
    let nx = -p.uy, ny = p.ux
    if ((lado[0] - p.px) * nx + (lado[1] - p.py) * ny < 0) { nx = -nx; ny = -ny }
    const afast = (x - p.px) * nx + (y - p.py) * ny
    const naPonta = Math.abs((x - p.px) * p.ux + (y - p.py) * p.uy) > meia + tol
    return { nx, ny, afast, falta: meia - afast, naPonta }
  }).filter(c => !c.naPonta && Math.abs(c.afast) < meia + tol).sort((a, b) => Math.abs(a.afast) - Math.abs(b.afast))
  const a = perto[0]
  if (!a) return null
  let px = x + a.nx * a.falta, py = y + a.ny * a.falta
  const b = perto.find(c => Math.abs(c.nx * a.nx + c.ny * a.ny) < 0.5) // a outra parede do canto
  if (b) { // o deslocamento que acerta as duas distâncias ao mesmo tempo
    const det = a.nx * b.ny - a.ny * b.nx
    px = x + (a.falta * b.ny - b.falta * a.ny) / det
    py = y + (a.nx * b.falta - b.nx * a.falta) / det
  }
  return [px, py]
}

/**
 * Esticando um perfil: a ponta pega a medida dos outros. Com o cursor em cima de um paralelo,
 * termina onde ele termina; senão, alinha com a ponta de qualquer perfil que esteja quase na mesma posição.
 */
export function alinharPonta(fixo: [number, number], ponta: [number, number], cursor: [number, number], perfis: number[][], tol: number): [number, number] {
  const L = Math.hypot(ponta[0] - fixo[0], ponta[1] - fixo[1])
  if (!(L > 0)) return ponta
  let ux = (ponta[0] - fixo[0]) / L, uy = (ponta[1] - fixo[1]) / L
  // quase na horizontal ou na vertical: assume reto
  if (Math.abs(uy) < 0.03) { ux = Math.sign(ux); uy = 0 } else if (Math.abs(ux) < 0.03) { ux = 0; uy = Math.sign(uy) }
  const em = (t: number): [number, number] => [fixo[0] + ux * t, fixo[1] + uy * t]
  const ao = (x: number, y: number) => (x - fixo[0]) * ux + (y - fixo[1]) * uy
  for (const p of perfis) {
    if (p.length !== 4) continue
    const d = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1
    if (Math.abs(((p[2] - p[0]) * uy - (p[3] - p[1]) * ux) / d) > 0.02) continue // não é paralelo
    const q = projetar(cursor[0], cursor[1], p as Traco)
    const t = Math.max(ao(p[0], p[1]), ao(p[2], p[3]))
    if (Math.hypot(q.px - cursor[0], q.py - cursor[1]) <= tol && t > 0) return em(t)
  }
  const tp = ao(ponta[0], ponta[1])
  let melhor = tp, d = tol
  for (const p of perfis) for (let i = 0; i < p.length; i += 2) {
    const t = ao(p[i], p[i + 1])
    if (t > tol && Math.abs(t - tp) < d) { d = Math.abs(t - tp); melhor = t }
  }
  return melhor === tp ? ponta : em(melhor)
}

/**
 * Ponta sendo esticada (ou o 2º ponto de um perfil): segue o cursor livremente na direção do
 * perfil e só gruda, de leve, onde cruza uma linha ou alinha com a ponta de um perfil vizinho.
 * A ponta vai até a linha (sem recuar meia largura) e pode passar de qualquer encontro.
 */
export function esticarPonta(fixo: [number, number], cursor: [number, number], perfis: number[][], linhas: Traco[], tol: number): [number, number] {
  for (const p of perfis) for (let i = 0; i < p.length; i += 2) if (Math.hypot(p[i] - cursor[0], p[i + 1] - cursor[1]) <= tol * 0.7) return [p[i], p[i + 1]]
  const L = Math.hypot(cursor[0] - fixo[0], cursor[1] - fixo[1])
  if (!(L > 0)) return cursor
  let ux = (cursor[0] - fixo[0]) / L, uy = (cursor[1] - fixo[1]) / L
  if (Math.abs(uy) < 0.03) { ux = Math.sign(ux); uy = 0 } else if (Math.abs(ux) < 0.03) { ux = 0; uy = Math.sign(uy) }
  const em = (t: number): [number, number] => [fixo[0] + ux * t, fixo[1] + uy * t]
  const ao = (x: number, y: number) => (x - fixo[0]) * ux + (y - fixo[1]) * uy
  const fora = (x: number, y: number) => Math.abs((x - fixo[0]) * uy - (y - fixo[1]) * ux)
  const tc = ao(cursor[0], cursor[1])
  // cursor em cima de um perfil paralelo ao lado (não na mesma reta): pega a medida dele
  for (const p of perfis) {
    if (p.length !== 4 || fora(p[0], p[1]) <= tol) continue
    const d = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1
    if (Math.abs(((p[2] - p[0]) * uy - (p[3] - p[1]) * ux) / d) > 0.02) continue
    const q = projetar(cursor[0], cursor[1], p as Traco), t = Math.max(ao(p[0], p[1]), ao(p[2], p[3]))
    if (Math.hypot(q.px - cursor[0], q.py - cursor[1]) <= tol && t > 0) return em(t)
  }
  let melhor = tc, d = tol * 0.7
  const tenta = (t: number) => { if (t > tol && Math.abs(t - tc) < d) { d = Math.abs(t - tc); melhor = t } }
  for (const [ax, ay, bx, by] of linhas) {
    const dx = bx - ax, dy = by - ay, den = ux * dy - uy * dx, c = Math.hypot(dx, dy)
    if (!c || Math.abs(den / c) < 0.05) continue // paralela
    const s = ((ax - fixo[0]) * uy - (ay - fixo[1]) * ux) / den
    if (s >= -tol / c && s <= 1 + tol / c) tenta(((ax - fixo[0]) * dy - (ay - fixo[1]) * dx) / den)
  }
  // só pontas de perfis vizinhos: um perfil do outro lado do desenho não pode puxar esta ponta
  for (const p of perfis) for (let i = 0; i < p.length; i += 2) if (fora(p[i], p[i + 1]) <= tol * 4) tenta(ao(p[i], p[i + 1]))
  return em(melhor)
}

const cruzar = (a: number[], b: number[]): [number, number] | null => {
  const ux = a[2] - a[0], uy = a[3] - a[1], vx = b[2] - b[0], vy = b[3] - b[1], det = ux * vy - uy * vx
  if (Math.abs(det) < 1e-6 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return null
  const t = ((b[0] - a[0]) * vy - (b[1] - a[1]) * vx) / det
  return [a[0] + ux * t, a[1] + uy * t]
}

/**
 * Perfil marcado de quina em quina: cada trecho que ficou com o eixo em cima de uma parede
 * desliza meia largura pra dentro, até a lateral encostar. O começo e o fim continuam na quina.
 * `dentro` diz de que lado é o ambiente (1, -1 ou 0 se não souber); `dica` são os cliques.
 */
export function encostarPorDentro(pts: number[], paredes: Traco[], meia: number, dentro: (x: number, y: number, nx: number, ny: number) => number, dica: [number, number][] = []): number[] {
  const n = pts.length / 2
  if (n < 2 || !(meia > 0)) return pts
  let cx = 0, cy = 0
  for (let i = 0; i < n; i++) { cx += pts[i * 2] / n; cy += pts[i * 2 + 1] / n }
  const linhas = Array.from({ length: n - 1 }, (_, i) => {
    const s = pts.slice(i * 2, i * 2 + 4), [ax, ay, bx, by] = s, L = Math.hypot(bx - ax, by - ay)
    if (L < 1e-9) return { s, mexeu: false }
    const ux = (bx - ax) / L, uy = (by - ay) / L
    for (const [px, py, qx, qy] of paredes) {
      const M = Math.hypot(qx - px, qy - py)
      if (!M || Math.abs(((qx - px) * uy - (qy - py) * ux) / M) > 0.05) continue // não é paralela
      const wx = (qx - px) / M, wy = (qy - py) / M, sinal = wx * ux + wy * uy < 0 ? -1 : 1
      const nx = -wy * sinal, ny = wx * sinal // normal à parede
      const da = (ax - px) * nx + (ay - py) * ny, db = (bx - px) * nx + (by - py) * ny
      if (Math.max(Math.abs(da), Math.abs(db)) > meia * 1.1 || Math.min(Math.abs(da), Math.abs(db)) > meia * 0.35) continue
      // tem que correr junto da parede, não só encostar na ponta dela
      const t0 = (ax - px) * wx + (ay - py) * wy, t1 = (bx - px) * wx + (by - py) * wy
      if (Math.min(M, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1)) < Math.min(L, M) * 0.5) continue
      const mx = (ax + bx) / 2, my = (ay + by) / 2
      const lado = (v: number) => (Math.abs(v) < meia * 0.35 ? 0 : Math.sign(v))
      // 1) a ponta que já estava encostada; 2) o ambiente; 3) o resto do contorno; 4) onde clicaram
      const sinalDe = lado(da) || lado(db) || dentro(mx, my, nx, ny) || lado(((cx - mx) * nx + (cy - my) * ny) * 2)
        || Math.sign(dica.reduce((t, [x, y]) => t + (x - px) * nx + (y - py) * ny, 0))
      if (!sinalDe) continue
      const alvo = sinalDe * meia
      return { s: [ax + nx * (alvo - da), ay + ny * (alvo - da), bx + nx * (alvo - db), by + ny * (alvo - db)], mexeu: true }
    }
    return { s, mexeu: false }
  })
  if (!linhas.some(l => l.mexeu)) return pts
  const fechado = n > 3 && Math.hypot(pts[0] - pts[n * 2 - 2], pts[1] - pts[n * 2 - 1]) < 1e-9
  const junta = (a: typeof linhas[number], b: typeof linhas[number]): [number, number] => cruzar(a.s, b.s) ?? (a.mexeu ? [a.s[2], a.s[3]] : [b.s[0], b.s[1]])
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const antes = i > 0 ? linhas[i - 1] : fechado ? linhas[n - 2] : null, depois = i < n - 1 ? linhas[i] : fechado ? linhas[0] : null
    out.push(...(antes && depois ? junta(antes, depois) : depois ? [depois.s[0], depois.s[1]] : [antes!.s[2], antes!.s[3]]))
  }
  return out
}

/** Arrastando a ponta de um perfil até uma quina ao lado dele: vai até lá no comprimento, sem sair de lado. */
export function pontaNaQuina(fixo: [number, number], ponta: [number, number], quina: [number, number], folga: number): [number, number] {
  const L = Math.hypot(ponta[0] - fixo[0], ponta[1] - fixo[1])
  if (!(L > 0)) return quina
  const ux = (ponta[0] - fixo[0]) / L, uy = (ponta[1] - fixo[1]) / L, dx = quina[0] - fixo[0], dy = quina[1] - fixo[1], t = dx * ux + dy * uy
  return Math.abs(dx * uy - dy * ux) <= folga && t > 0 ? [fixo[0] + ux * t, fixo[1] + uy * t] : quina
}
