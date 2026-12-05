// Acha o contorno de um cômodo a partir de um ponto dentro dele: desenha as
// linhas visíveis numa grade fina em volta do ponto e "derrama tinta" até
// bater nas paredes (portas e janelas desenhadas fecham os vãos). Se a tinta
// vaza pra fora da área de busca, o cômodo está aberto e é descartado.

export interface AchaOpts { cel: number; raio: number; fecharVaos?: number }

/** Polígono do cômodo em volta de (x, y), ou null se vazou / ficou pequeno demais. */
export function comodoEm(segs: ArrayLike<number>, x: number, y: number, o: AchaOpts): number[] | null {
  const c = o.cel, n = Math.ceil((o.raio * 2) / c)
  const x0 = x - o.raio, y0 = y - o.raio
  const W = n, H = n
  const parede = new Uint8Array(W * H)
  const marca = (gx: number, gy: number) => { if (gx >= 0 && gy >= 0 && gx < W && gy < H) parede[gy * W + gx] = 1 }
  for (let i = 0; i + 3 < segs.length; i += 4) {
    const ax = segs[i], ay = segs[i + 1], bx = segs[i + 2], by = segs[i + 3]
    if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x0 + n * c || Math.max(ay, by) < y0 || Math.min(ay, by) > y0 + n * c) continue
    const L = Math.hypot(bx - ax, by - ay), passos = Math.max(1, Math.ceil(L / (c * 0.5)))
    for (let k = 0; k <= passos; k++) { const t = k / passos; marca(Math.floor((ax + (bx - ax) * t - x0) / c), Math.floor((ay + (by - ay) * t - y0) / c)) }
  }
  // engrossa as paredes pra fechar frestinhas entre linhas que quase se tocam
  const r = Math.max(1, Math.round((o.fecharVaos ?? c) / c))
  const grossa = new Uint8Array(W * H)
  for (let gy = 0; gy < H; gy++) for (let gx = 0; gx < W; gx++) if (parede[gy * W + gx])
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = gx + dx, Y = gy + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) grossa[Y * W + X] = 1 }
  // ponto de partida: a célula livre mais perto do clique
  let sx = Math.floor((x - x0) / c), sy = Math.floor((y - y0) / c)
  if (grossa[sy * W + sx]) {
    let achou = false
    for (let d = 1; d < 6 && !achou; d++) for (let dy = -d; dy <= d && !achou; dy++) for (let dx = -d; dx <= d && !achou; dx++)
      if (!grossa[(sy + dy) * W + sx + dx]) { sx += dx; sy += dy; achou = true }
    if (!achou) return null
  }
  const cheio = new Uint8Array(W * H)
  const fila = new Int32Array(W * H); let ini = 0, fim = 0
  fila[fim++] = sy * W + sx; cheio[sy * W + sx] = 1
  let qtd = 0
  while (ini < fim) {
    const p = fila[ini++], px = p % W, py = (p - px) / W
    qtd++
    if (px === 0 || py === 0 || px === W - 1 || py === H - 1) return null // vazou
    for (const q of [p - 1, p + 1, p - W, p + W]) if (!cheio[q] && !grossa[q]) { cheio[q] = 1; fila[fim++] = q }
  }
  if (qtd * c * c < (o.raio * o.raio) * 0.0005) return null
  // devolve a tinta até a face das paredes (desfaz o engrossamento)
  const exp = new Uint8Array(cheio)
  for (let gy = 1; gy < H - 1; gy++) for (let gx = 1; gx < W - 1; gx++) if (cheio[gy * W + gx])
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = gx + dx, Y = gy + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && !parede[Y * W + X]) exp[Y * W + X] = 1 }
  const contorno = contornar(exp, W, H)
  if (contorno.length < 6) return null
  const simples = simplificar(contorno, c * 1.2)
  if (simples.length < 6) return null
  return simples.map((v, i) => (i % 2 === 0 ? x0 + (v + 0.5) * c : y0 + (v + 0.5) * c))
}

/** Contorno externo (Moore) da mancha, em coordenadas de célula. */
function contornar(m: Uint8Array, W: number, H: number): number[] {
  let s = -1
  for (let i = 0; i < m.length; i++) if (m[i]) { s = i; break }
  if (s < 0) return []
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && m[y * W + x] === 1
  const sx = s % W, sy = (s - sx) / W
  const out: number[] = [sx, sy]
  let cx = sx, cy = sy, d = 6
  for (let passo = 0; passo < W * H * 4; passo++) {
    let achou = false
    for (let k = 0; k < 8; k++) {
      const nd = (d + 6 + k) % 8, nx = cx + dirs[nd][0], ny = cy + dirs[nd][1]
      if (on(nx, ny)) { cx = nx; cy = ny; d = nd; achou = true; break }
    }
    if (!achou || (cx === sx && cy === sy)) break
    out.push(cx, cy)
  }
  return out
}

/** Douglas-Peucker num polígono fechado. */
export function simplificar(p: number[], tol: number): number[] {
  const n = p.length / 2
  if (n < 4) return p
  const manter = new Uint8Array(n); manter[0] = 1
  // ponto mais longe do primeiro vira a outra âncora
  let far = 0, fd = -1
  for (let i = 1; i < n; i++) { const d = Math.hypot(p[i * 2] - p[0], p[i * 2 + 1] - p[1]); if (d > fd) { fd = d; far = i } }
  manter[far] = 1
  const dp = (a: number, b: number) => {
    const pilha: [number, number][] = [[a, b]]
    while (pilha.length) {
      const [i, j] = pilha.pop()!
      const ax = p[i * 2], ay = p[i * 2 + 1], bx = p[(j % n) * 2], by = p[(j % n) * 2 + 1]
      const L = Math.hypot(bx - ax, by - ay) || 1e-12
      let mx = -1, mi = -1
      for (let k = i + 1; k < j; k++) { const d = Math.abs((bx - ax) * (ay - p[(k % n) * 2 + 1]) - (ax - p[(k % n) * 2]) * (by - ay)) / L; if (d > mx) { mx = d; mi = k } }
      if (mx > tol) { manter[mi % n] = 1; pilha.push([i, mi], [mi, j]) }
    }
  }
  dp(0, far); dp(far, n)
  const out: number[] = []
  for (let i = 0; i < n; i++) if (manter[i]) out.push(p[i * 2], p[i * 2 + 1])
  return out
}

/** Nome de cômodo plausível: tem letras, não é cota/área/código. */
export function pareceNomeDeAmbiente(t: string) {
  const s = t.trim()
  if (s.length < 3 || s.length > 40) return false
  if (!/[a-zà-ú]{3}/i.test(s)) return false
  if (/m²|m2\b|^a[=:]|^h[=:]|^p[=:]|^pd\b|^cota|^esc|^n[ºo°]|^\d/i.test(s)) return false
  return true
}
