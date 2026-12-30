import type { TrilhoItem, TrilhoTipo } from './cad-trilho'
// Estado editável do laboratório CAD e sua forma salva.
// Os objetos do arquivo são referenciados pelo "handle" do CAD (estável), e não
// pela posição na lista — assim um desenho salvo continua certo mesmo se o
// leitor passar a enxergar mais objetos numa versão futura.
import { appendLibBlock, unitName, type CadModel, type LibBlock } from './cad'
import type { PlotInfo } from './cad-plot'
import type { Luz } from './cad-luz'
import type { LuzLinear } from './cad-luz-linear'
import type { CalcAmb, Aim } from './cad-calculo'

export type M6 = [number, number, number, number, number, number]
/** Especificação de um item do projeto (vai pra contagem e legenda). */
export interface ProdutoLigado { source: string; ref: string; nome: string; foto: string | null; modelo?: string | null }
export interface Spec { perfilModelo?: string; fitaTipo?: string; ip?: string; produto?: ProdutoLigado /* produto do catálogo (foto na apresentação) */; name: string; mounting: string; power: string; light: string; color: string; acabamento?: 'Branco' | 'Preto'; rooms?: string /* ambientes digitados; vazio = automático */; tapeModel?: string /* perfil: modelo da fita */; luz?: Luz /* facho: lâmpadas, fluxo/IES, pé-direito */; aim?: Aim /* luminária inclinada: ângulo e direção */; luzLin?: LuzLinear /* fita/perfil: efeito de luz (teto, marcenaria, sanca) */ }
export interface AreaMedida { id: number; nome: string; pts: number[]; meta: number; plano: number /* altura onde a luz é medida, m */ }
export interface Shape {
  spec?: Spec
  dash?: boolean // linha de eixo (traço-ponto)
  estilo?: 'tracejada' | 'pontilhada' // traço do contorno (projeção, oculto); vazio = contínua
  id: number
  kind: 'line' | 'rect' | 'circle' | 'text' | 'arrow' | 'perfil' | 'fita' | 'fonte' | 'legenda' | 'ambiente' | 'trilho' | 'area' | 'porta' | 'janela'
  pts: number[]; stroke: string; fill: string | null
  text?: string; h?: number; rot?: number
  w?: number // espessura do perfil / largura da fonte (unidades do desenho)
  tapeColor?: string // cor da fita dentro do perfil
  wm?: number; volt?: number // fita: potência por metro e tensão
  folhas?: number /* porta de vidro: nº de folhas (vazio = porta de giro) */; lado?: 1 | -1 /* porta: para que lado abre */
  caixaW?: number /* texto/seta: largura da caixa (quebra em linhas); vazio = automática */; opac?: number /* texto/seta: opacidade do balão (fundo = fill) */; borda?: boolean /* texto/seta: contorno do balão */
  grupo?: number /* itens agrupados andam juntos */
  quina?: [number, number] /* perfil: quanto cada ponta passa do eixo pra fechar a quina (calculado) */
  cantos?: number /* perfil em L numa linha só: o que os cantos somam na metragem (calculado) */
  estante?: number /* vista: desenho da estante (id da peça na planta) */
  vista?: boolean /* parte de uma vista: ao mudar a medida, a base fica no lugar */
  vertical?: boolean /* perfil/fita descendo na parede: na planta é um ponto; a altura fica em `metros` */
  padrao?: 'madeira' | 'marmore' | `ceramica-${number}x${number}` /* veios de madeira (marcenaria), de mármore (bancada) ou cerâmica (peça L x A em cm); vazio = cor lisa */
  fonte?: number[] /* área (parede): ids das linhas que a formam */
  anel?: number /* retângulo preenchido só até o retângulo de dentro (id): parede entre os dois */
  facho45?: boolean /* linha que é um perfil 45° visto em corte: [origem, alcance] */; forca?: number /* facho em corte: potência da fita, W/m (9,6 se vazio) */; alcanceVista?: number /* vista: alcance da luz puxado à mão, m (vazio = medido no desenho) */; cor?: string; dentro?: number /* fonte alojada na luminária (id em cp) */; watts?: number /* fonte */; alimenta?: number[] /* fonte: pontos da fita onde ela chega, 0 a 1 (vazio = sugestão) */
  soCota?: boolean // linha que existe só pra cotar uma curva: aparece a cota, não a linha
  cotaC?: boolean // fita/perfil curvo: mostra o comprimento numa cota que acompanha a curva
  metros?: number // fita/perfil: metragem informada à mão (quando o desenho não mostra tudo)
  link?: number // fonte: id da fita/perfil que ela alimenta
  uniao?: number // perfis/fitas unidos: id do primeiro; a fita é uma só e a fonte liga nele
  specs?: Partial<Record<TrilhoTipo, Spec>> // trilho: especificação de cada tipo de peça (nome, potência, facho...)
  calc?: CalcAmb // ambiente: parâmetros do cálculo luminotécnico (meta, pé-direito, refletâncias...)
  itens?: TrilhoItem[] // trilho: spots/lineares que correm nele
  rotulo?: [number, number] // ambiente: onde o nome foi arrastado (padrão: no centro)
  areas?: AreaMedida[] // ambiente: áreas internas medidas à parte (bancada, mesa...)
  abertas?: number[] // ambiente: paredes integradas com o vizinho (parede i = ponto i → i+1)
}
export interface Dim { grupo?: number; id: number; ax: number; ay: number; bx: number; by: number; off: number }
export interface Cp { grupo?: number; id: number; src: number; xf: M6; attrs?: Record<string, string>; spec?: Spec }
/** Item trazido de outro desenho, pronto pra colocar. */
export interface ItemModelo {
  key: string; kind: 'bloco' | 'perfil' | 'fita'; nome: string; spec: Spec
  lib?: LibBlock; lin?: [number, number, number, number] // bloco: definição e giro/escala relativos ao tamanho real
  stroke?: string; tapeColor?: string; wm?: number; volt?: number; espessura?: number /* perfil, em metros */
}
export interface Edits { ov: Record<number, M6 | null>; cp: Cp[]; shapes: Shape[]; dims: Dim[]; next: number; modelos?: ItemModelo[]; /** traços do arquivo apagados um a um (índice do traço) */ cut?: number[] }
export const EMPTY_EDITS: Edits = { ov: {}, cp: [], shapes: [], dims: [], next: 1 }

/** Traço do arquivo: "handle" do objeto e posição do traço dentro dele. */
export type Corte = [string, number]
export const cortesParaSalvar = (model: CadModel, cut: number[] = []): Corte[] => cut.map(i => { const o = model.objs[model.segObj[i]]; return [o.h, i - o.s0] })
export function cortesDeVolta(model: CadModel, cortes: Corte[], porHandle: Map<string, number>): number[] {
  const out: number[] = []
  for (const [h, k] of cortes) { const i = porHandle.get(h); if (i === undefined) continue; const o = model.objs[i]; if (o.s0 + k < o.s1) out.push(o.s0 + k) }
  return out
}

export interface SavedState {
  v: 1
  ov: [string, M6 | null][]
  ovg?: [M6 | null, string[]][] // mesmas alterações agrupadas por matriz (girar o desenho todo = 1 grupo)
  cp: { grupo?: number; id: number; ref: { h: string } | { lib: string }; xf: M6; attrs?: Record<string, string>; spec?: Spec }[]
  shapes: Shape[]
  dims: Dim[]
  next: number
  modelos?: ItemModelo[] // itens trazidos de outros desenhos
  cut?: Corte[] // traços apagados um a um
  libs: LibBlock[] // definições usadas, guardadas junto pra não depender da biblioteca
  hidden: string[] // camadas desligadas
  plot?: PlotInfo // dados do carimbo e área da última plotagem
  unit?: number // metros por unidade do desenho usados neste trabalho
}

/**
 * Reajusta o que foi colocado depois de uma troca de unidade: blocos voltam ao
 * tamanho real (mantendo giro e espelho) e medidas digitadas (espessura,
 * fonte, textos) acompanham a nova unidade. Pontos clicados não mudam.
 */
export function refitSizes(model: CadModel, ed: Edits, libDefs: Map<string, LibBlock>, oldUnit: number): Edits {
  const k = oldUnit / model.unitToMeters
  return {
    ...ed,
    cp: ed.cp.map(c => {
      const o = model.objs[c.src]
      const def = o?.kind === 'LIB' ? libDefs.get(o.name) : undefined
      if (!def) return c
      const [a, b, cc, d, e, f] = c.xf
      const r = def.unitToMeters / model.unitToMeters / (Math.hypot(a, b) || 1)
      return { ...c, xf: [a * r, b * r, cc * r, d * r, e, f] as M6 }
    }),
    shapes: ed.shapes.map(s => {
      if (s.kind === 'perfil' || s.kind === 'fonte' || s.kind === 'janela') return { ...s, w: (s.w ?? 0) * k }
      if (s.kind === 'text' || s.kind === 'arrow') return { ...s, h: (s.h ?? 0) * k, caixaW: s.caixaW ? s.caixaW * k : undefined }
      return s
    }),
  }
}

// guardar cada objeto com a sua matriz estoura o tamanho do envio em desenhos grandes girados por inteiro
function agruparOv(model: CadModel, ov: Edits['ov']): [M6 | null, string[]][] {
  const g = new Map<string, [M6 | null, string[]]>()
  for (const [i, xf] of Object.entries(ov)) {
    const k = JSON.stringify(xf)
    let e = g.get(k); if (!e) g.set(k, (e = [xf, []]))
    e[1].push(model.objs[Number(i)].h)
  }
  return Array.from(g.values())
}

export function serializeState(model: CadModel, ed: Edits, layerVis: boolean[], libDefs: Map<string, LibBlock>, plot?: PlotInfo): SavedState {
  const used = new Set<string>()
  const cp: SavedState['cp'] = ed.cp.map(c => {
    const o = model.objs[c.src]
    if (o.kind === 'LIB') used.add(o.name)
    return { id: c.id, grupo: c.grupo, ref: o.kind === 'LIB' ? { lib: o.name } : { h: o.h }, xf: c.xf, attrs: c.attrs, spec: c.spec }
  })
  return {
    v: 1,
    ov: [],
    ovg: agruparOv(model, ed.ov),
    cp, shapes: ed.shapes, dims: ed.dims, next: ed.next, modelos: ed.modelos, cut: ed.cut?.length ? cortesParaSalvar(model, ed.cut) : undefined,
    libs: Array.from(used).map(n => libDefs.get(n)).filter((b): b is LibBlock => !!b),
    hidden: model.layers.filter((_, i) => !layerVis[i]).map(l => l.name),
    plot,
    unit: model.unitToMeters,
  }
}

/**
 * Troca as definições guardadas no desenho pelas atuais (de mesmo nome), pra um
 * bloco consertado na biblioteca aparecer consertado nos desenhos já salvos.
 */
export function atualizarBlocos(saved: SavedState, atuais: Map<string, LibBlock>): SavedState {
  const novo = (b: LibBlock) => atuais.get(b.name) ?? b
  return { ...saved, libs: (saved.libs ?? []).map(novo), modelos: saved.modelos?.map(m => (m.lib ? { ...m, lib: novo(m.lib) } : m)) }
}

export function restoreState(base: CadModel, saved: SavedState) {
  const unit = saved.unit ?? base.unitToMeters
  let model: CadModel = unit === base.unitToMeters ? base : { ...base, unitToMeters: unit, unitName: unitName(unit) === 'unidades' ? 'escala calibrada' : unitName(unit) }
  const libObj = new Map<string, number>()
  const libDefs = new Map<string, LibBlock>()
  for (const b of saved.libs ?? []) {
    const r = appendLibBlock(model, b)
    model = r.model
    libObj.set(b.name, r.obj); libDefs.set(b.name, b)
  }
  const byHandle = new Map<string, number>()
  base.objs.forEach((o, i) => byHandle.set(o.h, i))
  let lost = 0
  const ov: Edits['ov'] = {}
  for (const [h, xf] of saved.ov ?? []) { const i = byHandle.get(h); if (i === undefined) lost++; else ov[i] = xf }
  for (const [xf, hs] of saved.ovg ?? []) for (const h of hs) { const i = byHandle.get(h); if (i === undefined) lost++; else ov[i] = xf }
  const cp: Cp[] = []
  for (const c of saved.cp ?? []) {
    const src = 'lib' in c.ref ? libObj.get(c.ref.lib) : byHandle.get(c.ref.h)
    if (src === undefined) lost++; else cp.push({ id: c.id, grupo: c.grupo, src, xf: c.xf, attrs: c.attrs, spec: c.spec })
  }
  let edits: Edits = { ov, cp, shapes: saved.shapes ?? [], dims: saved.dims ?? [], next: saved.next ?? 1, modelos: saved.modelos, cut: saved.cut ? cortesDeVolta(base, saved.cut, byHandle) : undefined }
  // guias (linhas ciano tracejadas) salvas com milhões de metros por causa de um traço perdido: reencurta em torno do ponto de origem
  const maxGuia = 500 / unit
  edits = { ...edits, shapes: edits.shapes.map(sh => {
    if (sh.kind !== 'line' || !sh.dash || sh.stroke !== '#22d3ee' || sh.pts.length !== 4) return sh
    const [x0, y0, x1, y1] = sh.pts, L = Math.hypot(x1 - x0, y1 - y0)
    if (Number.isFinite(L) && L <= 2 * maxGuia) return sh
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, ux = (x1 - x0) / L, uy = (y1 - y0) / L
    if (!Number.isFinite(cx + cy + ux + uy)) return sh
    return { ...sh, pts: [cx - ux * maxGuia, cy - uy * maxGuia, cx + ux * maxGuia, cy + uy * maxGuia] }
  }) }
  // trabalho salvo antes da correção de unidade: ajusta o tamanho do que foi colocado
  const antes = base.declaredUnitToMeters
  if (saved.unit === undefined && antes !== undefined && antes !== unit) edits = refitSizes(model, edits, libDefs, antes)
  const hidden = new Set(saved.hidden ?? [])
  const layerVis = model.layers.map(l => !hidden.has(l.name))
  return { model, edits, layerVis, libObj, libDefs, lost }
}
