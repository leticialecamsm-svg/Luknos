/** Junta linhas soltas (as pontas que se tocam) em contornos e devolve o polígono a preencher: uma parede feita com linhas e offset. */
type P = [number, number]

export function faixaDeLinhas(linhas: number[][], tol: number): number[] | null {
  let cadeias: P[][] = linhas.map(l => { const c: P[] = []; for (let i = 0; i + 1 < l.length; i += 2) c.push([l[i], l[i + 1]]); return c }).filter(c => c.length >= 2)
  const perto = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol
  let mudou = true
  while (mudou) {
    mudou = false
    ach: for (let i = 0; i < cadeias.length; i++) for (let j = i + 1; j < cadeias.length; j++) {
      const a = cadeias[i], b = cadeias[j], a0 = a[0], a1 = a[a.length - 1], b0 = b[0], b1 = b[b.length - 1]
      let nova: P[] | null = null
      if (perto(a1, b0)) nova = [...a, ...b.slice(1)]
      else if (perto(a1, b1)) nova = [...a, ...[...b].reverse().slice(1)]
      else if (perto(a0, b1)) nova = [...b, ...a.slice(1)]
      else if (perto(a0, b0)) nova = [...[...b].reverse(), ...a.slice(1)]
      if (nova) { cadeias = cadeias.filter((_, k) => k !== i && k !== j); cadeias.push(nova); mudou = true; break ach }
    }
  }
  let poly: P[]
  if (cadeias.length === 1) poly = cadeias[0]
  else if (cadeias.length === 2) {
    const [a, b] = cadeias, fim = a[a.length - 1]
    const dIni = Math.hypot(fim[0] - b[0][0], fim[1] - b[0][1]), dFim = Math.hypot(fim[0] - b[b.length - 1][0], fim[1] - b[b.length - 1][1])
    poly = dIni <= dFim ? [...a, ...b] : [...a, ...[...b].reverse()]
  } else return null
  if (poly.length > 2 && perto(poly[0], poly[poly.length - 1])) poly = poly.slice(0, -1)
  return poly.length >= 3 ? poly.flat() : null
}
