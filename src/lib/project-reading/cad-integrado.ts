// Ambientes integrados: algumas "paredes" do contorno não existem (é aberto pro vizinho).
// A parede i vai do ponto i ao ponto i+1 do contorno.

const dentro = (p: number[], x: number, y: number) => {
  let d = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) d = !d
  return d
}

/** Comprimento somado das paredes abertas. */
export function comprimentoAberto(poly: number[], abertas: number[] = []) {
  let s = 0
  for (const i of abertas) { const a = i * 2, b = (a + 2) % poly.length; if (a < poly.length) s += Math.hypot(poly[b] - poly[a], poly[b + 1] - poly[a + 1]) }
  return s
}

/** A luz que sai de (ax,ay) chega em (bx,by) sem bater numa parede fechada deste contorno? */
export function passaPelaAbertura(poly: number[], abertas: number[] = [], ax: number, ay: number, bx: number, by: number) {
  for (let i = 0; i + 1 < poly.length; i += 2) {
    if (abertas.includes(i / 2)) continue
    const j = (i + 2) % poly.length, ex = poly[j] - poly[i], ey = poly[j + 1] - poly[i + 1]
    const rx = bx - ax, ry = by - ay, den = rx * ey - ry * ex
    if (Math.abs(den) < 1e-12) continue
    const qx = poly[i] - ax, qy = poly[i + 1] - ay, t = (qx * ey - qy * ex) / den, u = (qx * ry - qy * rx) / den
    if (t > 1e-6 && t < 1 - 1e-6 && u >= 0 && u <= 1) return false
  }
  return true
}

/** Índices (em `outras`) dos ambientes que estão do outro lado das paredes abertas. `metro` = quantas unidades valem 1 m. */
export function vizinhos(poly: number[], abertas: number[] = [], outras: number[][], metro: number): number[] {
  const achados = new Set<number>()
  for (const i of abertas) {
    const a = i * 2, b = (a + 2) % poly.length
    if (a >= poly.length) continue
    const dx = poly[b] - poly[a], dy = poly[b + 1] - poly[a + 1], L = Math.hypot(dx, dy)
    if (!L) continue
    for (const f of [0.2, 0.5, 0.8]) {
      const mx = poly[a] + dx * f, my = poly[a + 1] + dy * f
      // procura do lado de fora, a até 50 cm (o contorno do vizinho nem sempre encosta)
      for (const d of [0.05, 0.15, 0.3, 0.5]) for (const s of [1, -1]) {
        const x = mx - (dy / L) * d * metro * s, y = my + (dx / L) * d * metro * s
        if (dentro(poly, x, y)) continue
        outras.forEach((o, k) => { if (dentro(o, x, y)) achados.add(k) })
      }
    }
  }
  return Array.from(achados)
}

/** Paredes do ambiente `outro` que são a mesma divisa que a parede `i` de `poly` (paralelas, quase encostadas e sobrepostas). */
export function mesmaDivisa(poly: number[], i: number, outro: number[], metro: number): number[] {
  const a = i * 2, b = (a + 2) % poly.length, ax = poly[a], ay = poly[a + 1], dx = poly[b] - ax, dy = poly[b + 1] - ay, L = Math.hypot(dx, dy)
  if (!L) return []
  const ux = dx / L, uy = dy / L, achadas: number[] = []
  for (let k = 0; k < outro.length; k += 2) {
    const j = (k + 2) % outro.length
    const de = (x: number, y: number) => ({ ao: (x - ax) * ux + (y - ay) * uy, fora: Math.abs((x - ax) * -uy + (y - ay) * ux) })
    const p = de(outro[k], outro[k + 1]), q = de(outro[j], outro[j + 1])
    if (p.fora > 0.4 * metro || q.fora > 0.4 * metro) continue
    const sobre = Math.min(L, Math.max(p.ao, q.ao)) - Math.max(0, Math.min(p.ao, q.ao))
    if (sobre > 0.3 * metro) achadas.push(k / 2)
  }
  return achadas
}

/** Ambiente que segura a luz de uma fita: o que contém a própria fita; se ela está em cima da
 *  parede, o do lado que ela ilumina; se desse lado não há nada, o do outro lado.
 *  (cx,cy) = meio da fita, (nx,ny) = direção unitária do lado iluminado, `metro` = unidades por metro. */
export function salaDaFita(salas: number[][], cx: number, cy: number, nx: number, ny: number, metro: number): number[] | null {
  const em = (d: number) => {
    let achada: number[] | null = null, menor = Infinity
    for (const p of salas) {
      if (!dentro(p, cx + nx * d * metro, cy + ny * d * metro)) continue
      let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1] }
      if (Math.abs(a) < menor) { menor = Math.abs(a); achada = p }
    }
    return achada
  }
  const aqui = em(0)
  // "claramente dentro": 3 cm pros dois lados ainda é o mesmo ambiente
  if (aqui && em(0.03) === aqui && em(-0.03) === aqui) return aqui
  return em(0.15) ?? em(-0.15) ?? aqui
}
