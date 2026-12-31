'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { loadCadFile, computeRegions, appendLibBlock, loadCadLibraryFile, normalizeLibBlock, UNIDADES, unitName, type CadModel, type LibBlock } from '@/lib/project-reading/cad'
import { listCadLibrary, saveCadLibraryBlock, deleteCadLibraryBlock, setCadLibraryFamily, type CadLibRow } from '@/lib/project-reading/cad-library-actions'
import { Flower2, PanelTop, Loader2, Upload, Ruler, Hand, Maximize, MousePointer, Minus, Square, Circle as CircleIcon, Copy, ClipboardPaste, ChevronDown, ChevronRight, Table2, Sofa, BedDouble, Tv, LayoutGrid, BringToFront, SendToBack, Armchair, AppWindow, DoorOpen, ChevronsUpDown, CornerDownRight, Files, Lightbulb, Scaling, ScanSearch, MoveDiagonal, Scissors, Spline, RotateCw, FlipHorizontal, FlipVertical, Trash2, Undo2, Redo2, CopyPlus, Type as TypeIcon, ArrowUpRight, Boxes, RectangleHorizontal, MoreHorizontal, Zap, Tag, Table, FileDown, Shapes, Plus, SeparatorHorizontal, GripHorizontal, Bath, Group, Ungroup, CookingPot, WashingMachine, Eye, Plug, ShieldCheck, Magnet } from 'lucide-react'
import { cn } from '@/lib/utils'
import { isRoom, polyArea, roomLabel, roomAt, roomOfPath, pointInPoly } from '@/lib/project-reading/cad-rooms'
import { type FontesPdf, buildPlotPdf, plotLayout, plotPadrao, trimArea, folhasDe, PAPEIS, ESCALAS, type Folha, type PlotInfo, type Papel } from '@/lib/project-reading/cad-plot'
import { centerline, distribuirLuz, type Seg } from '@/lib/project-reading/cad-commands'
import { alinhar, comMedidas, retasDaCota, type Guia } from '@/lib/project-reading/cad-align'
import { itensDoDesenho } from '@/lib/project-reading/cad-models'
import { recortarEdits } from '@/lib/project-reading/cad-folhas'
import { fillet, ajustarPolilinha, arredondarCanto, type Ajuste } from '@/lib/project-reading/cad-fillet'
import { coresDasFontes, padronizarFontes, seguirLuminarias, raioDoAnel, DRIVER_LARGURA } from '@/lib/project-reading/cad-fontes'
import { normalPara, ateObstaculo, medirNicho, lequeNoNicho } from '@/lib/project-reading/cad-vista'
import { paraRedimensionar, alcasDe, arrastarAlca } from '@/lib/project-reading/cad-redim'
import { ALCAS_DO_BLOCO, noBloco, pontoDaAlca, escalaDaAlca, escalar, trocarDesenho, type BBox, type Lados } from '@/lib/project-reading/cad-redim-bloco'
import { CadRedimensionar } from './CadRedimensionar'
import { montarVista, type ItemPlanta, type Medida, type Olhando } from '@/lib/project-reading/cad-elevacao'
import { CadElevacaoModal } from './CadElevacaoModal'
import { cotasRepetidas, posicionarRotulos, type Caixa } from '@/lib/project-reading/cad-cota-rotulo'
import { CadItensPorAmbiente } from './CadItensPorAmbiente'
import { comQuinas, eixoComQuinas } from '@/lib/project-reading/cad-quina'
import { sugerirAlimentacao, percurso, metrosDoPercurso, pontoDoPercurso, fracaoNoPercurso } from '@/lib/project-reading/cad-alimentacao'
import { CadSemAmbiente, type Orfao } from './CadSemAmbiente'
import { CadBusca } from './CadBusca'
import { CadPedidos } from './CadPedidos'
import { CadEstanteModal } from './CadEstanteModal'
import { desenharEstante, gravarCfg, lerCfg, lerEstante, resumoLuz, type CfgEstante } from '@/lib/project-reading/cad-estante'
import { CadPerfilFitaFields } from './CadPerfilFitaFields'
import { corLivre, CORES_FITA, larguraDoPerfil, nomeDaFita, nomeDoPerfil } from '@/lib/project-reading/cad-perfil-nome'
import { agruparVistas, caixaDe } from '@/lib/project-reading/cad-pranchas'
import { imaDoPerfil, esticarPonta, encostarPorDentro, pontaNaQuina, type Traco as TracoIma } from '@/lib/project-reading/cad-ima'
import { COR_SOBREPOR, ehVigo, xfNaPlanta } from '@/lib/project-reading/cad-vigo'
import { contornosDoBloco, blocosMoveis, ehMovel, CATEGORIA_MOVEL, PREFIXO_MOVEL, TIPOS_MOVEL, blocoMovel, lerMovel, type TipoMovel, type ValoresMovel } from '@/lib/project-reading/cad-moveis'
import { CadMovelModal } from './CadMovelModal'
import { rotuloNoAmbiente } from '@/lib/project-reading/cad-rotulo'
import { caixaDoTexto, ESPACO_LINHA } from '@/lib/project-reading/cad-texto'
import { faixaDeLinhas } from '@/lib/project-reading/cad-faixa'
import { collectItems, semMetragem, guessSpec, qtyLabel, describe, legendLayout, legendPoly, LEGEND_HEADERS, type Item } from '@/lib/project-reading/cad-legend'
import { CadSpecFields } from './CadSpecFields'
import { LuzLinearFields } from './CadLuzLinearFields'
import { deCabecaPraBaixo } from '@/lib/project-reading/cad-text'
import { CadPlotPreview } from './CadPlotPreview'
import { CadNomeArquivo } from './CadNomeArquivo'
import { CATALOGO_FONTES_12V } from '@/lib/project-reading/calculations'
import { Dica } from './Dica'
import { CadParedeModal } from './CadParedeModal'
import { CadComparaModal, baixarRelatorio } from './CadComparaModal'
import type { Alternativa } from '@/lib/project-reading/cad-compara'
import { resolver, type Radiosidade } from '@/lib/project-reading/cad-radiosidade'
import { calcular, diagnostico, corFalsa, CALC_PADRAO, REFLETANCIAS, type CalcAmb, type FontePonto, type FonteLinear } from '@/lib/project-reading/cad-calculo'
import { luxLinear, lmmDoIes, efetiva, efeitoLinear, soUmLado, APLICACOES, type LuzLinear, type Aplicacao, luxComParede } from '@/lib/project-reading/cad-luz-linear'
import { comodoEm, pareceNomeDeAmbiente } from '@/lib/project-reading/cad-ambientes-auto'
import { comprimento as trilhoComp, pontoEm, projetar, distribuirIgual, barras, juntarLinhas, TRILHO_TAM, TRILHO_NOME, mudarTrecho, spotDesenho, spotPerfilDesenho, SPOT_COMP, TRILHO_LARG, type TrilhoTipo } from '@/lib/project-reading/cad-trilho'
import { distribuirNoGrupo, moverSpot, spotsDoGrupo, perfisDoGrupo } from '@/lib/project-reading/cad-perfil-spot'
import { cotasNoAmbiente, cotasDaLuminaria, temCota, type Seg4 as SegCota } from '@/lib/project-reading/cad-cotar-luz'
import { seguirCurva, posNaCurva, trechoDaCurva, paralelaPoly, type Traco } from '@/lib/project-reading/cad-seguir'
import { trechoInteiro, cotarPerfis, tirarCotasDosPerfis, todosCotados, redimensionarCota } from '@/lib/project-reading/cad-cotar'
import { isTape, tapeMeters, polyLength, perfilPoly, setLength, gripsOf, dragGrip, nearestNoGrupo, dimensionarFonte, grupoDe, cabecaDe, metrosDoGrupo, emenda } from '@/lib/project-reading/cad-tape'
import { createClient } from '@/lib/supabase/client'
import { pdfParaDxf } from '@/lib/project-reading/cad-pdf'
import { cruzamento, trechoAparar, type Seg4 } from '@/lib/project-reading/cad-trim'
import { luzDoItem, luzDoSpot } from '@/lib/project-reading/cad-ies-padrao'
import { facho, lux, luxDirigido, intensidadeEm, lerIes, type Luz } from '@/lib/project-reading/cad-luz'
import { paralela, ladoDoClique } from '@/lib/project-reading/cad-offset'
import { vizinhos, mesmaDivisa, salaDaFita } from '@/lib/project-reading/cad-integrado'
import { aimDoItem, alvo, distParede, paredesDaLinha, mirarEm, INCL_PADRAO } from '@/lib/project-reading/cad-mira'

// lux que já pinta o amarelo "cheio": abaixo disso a mancha fica mais fraca
const LUX_CHEIO = 400
/** Contorno do menor ambiente que contém o ponto. */
const salaEm = (shapes: Shape[], x: number, y: number) => {
  let sala: number[] | null = null, area = Infinity
  for (const r of shapes) { if (!isRoom(r) || !pointInPoly(r.pts, x, y)) continue; const a = polyArea(r.pts); if (a < area) { area = a; sala = r.pts } }
  return sala
}
/** Paredes integradas do ambiente que tem este contorno. */
const abertasDe = (shapes: Shape[], pts: number[]) => shapes.find(r => r.pts === pts)?.abertas
/** Contornos dos ambientes do outro lado das paredes integradas. */
const vizinhosDe = (shapes: Shape[], pts: number[], metro?: number) => {
  const abertas = abertasDe(shapes, pts); if (!abertas?.length) return []
  const outras = shapes.filter(r => isRoom(r) && r.pts !== pts).map(r => r.pts)
  const xs = pts.filter((_, i) => i % 2 === 0)
  // sem a escala do desenho, estima: um cômodo tem poucos metros de largura
  return vizinhos(pts, abertas, outras, metro ?? (Math.max(...xs) - Math.min(...xs)) / 4).map(i => outras[i])
}
/** Linha escolhida pro comando offset. */
type LinhaOffset = { pts: number[]; fechada: boolean; circulo?: boolean; stroke: string; dash?: boolean; estilo?: Shape['estilo'] }
/** Coordenadas de um traço do arquivo onde ele está agora (`xf` = o quanto o objeto dele foi movido/girado). */
const tracoNoLugar = (m: CadModel, i: number, xf?: M6 | null): [number, number, number, number] => {
  const a: [number, number] = [m.segs[i * 4], m.segs[i * 4 + 1]], b: [number, number] = [m.segs[i * 4 + 2], m.segs[i * 4 + 3]]
  return xf ? [...ap6(xf, a[0], a[1]), ...ap6(xf, b[0], b[1])] : [...a, ...b]
}
const SPOT_FORMA = spotDesenho()
const SPOT_PERFIL_FORMA = spotPerfilDesenho()
const efeitos = new WeakMap<LuzLinear, ReturnType<typeof efeitoLinear>>()
const efeitoDe = (l: LuzLinear) => { let f = efeitos.get(l); if (!f) { f = efeitoLinear(l); efeitos.set(l, f) } return f }
const fachos = new WeakMap<Luz, ReturnType<typeof facho>>()
const fachoDe = (l: Luz) => { let f = fachos.get(l); if (!f) { f = facho(l); fachos.set(l, f) } return f }
import { modeloDaCaixa, acharIguais, descricaoAoLado, type Modelo, type Achado } from '@/lib/project-reading/cad-symbols'
import { serializeState, restoreState, refitSizes, EMPTY_EDITS as EMPTY, type M6, type Shape, type Dim, type Cp, type Edits, type SavedState, type Spec, type ItemModelo, atualizarBlocos } from '@/lib/project-reading/cad-state'
import { CadShareButton } from './CadShareButton'
import { CadApresentacaoEditor, type ApresState } from './CadApresentacaoEditor'
import { ctxDePapel } from '@/lib/project-reading/cad-raster'
import { juntarPdfs, juntarApresentacoes, somarItens } from '@/lib/project-reading/cad-projeto'
import { CadGaleria } from './CadGaleria'
import { CadEquipe } from './CadEquipe'
import { buildApresentacao, PALETA_HEX, type AmbienteApres, vistasSalvas, type Vista } from '@/lib/project-reading/cad-apresentacao'
import { useCadAoVivo } from './useCadAoVivo'
import { diferenca, aplicar, type Pacote } from '@/lib/project-reading/cad-sync'
import { listCadEquipe, setCadOculto, pedirAcessoCad, listCadPedidos, type CadPedido, type CadEquipePessoa, listCadFolders, saveCadThumb, getCadApresentacao, saveCadApresentacao, uploadCadApresImagem, type CadFolderRow } from '@/lib/project-reading/cad-drawing-actions'
import CadHistorico from './CadHistorico'
import { agrupar, desagrupar, comGrupo, grupoDaChave } from '@/lib/project-reading/cad-grupo'
import { mesclar, pacoteEntre, igual } from '@/lib/project-reading/cad-colab'
import { listCadDrawings, createCadUpload, finalizeCadDrawing, openCadDrawing, saveCadDrawingState, getCadState, restoreCadVersion, renameCadDrawing, deleteCadDrawing, duplicateCadDrawing, type CadDrawingRow } from '@/lib/project-reading/cad-drawing-actions'

type TracoFillet = { q: [number, number, number, number]; alvo: { t: 's'; id: number } | { t: 'o'; obj: number } | { t: 'c'; id: number; obj: number }; k: number; clique: [number, number] }
type Tool = 'select' | 'pan' | 'medir' | 'linha' | 'retangulo' | 'circulo' | 'texto' | 'seta' | 'inserir' | 'perfil' | 'fita' | 'fillet' | 'copiar' | 'alojar' | 'alimentar' | 'facho' | 'centro' | 'distribuir' | 'plotar' | 'ambiente' | 'escalar' | 'identificar' | 'guia' | 'aparar' | 'trilho' | 'areacalc' | 'abrir' | 'offset' | 'porta' | 'janela'
// ferramentas que usam guias de alinhamento; nas de RETAS o traço já sai reto (Shift solta)
const COM_GUIAS: string[] = ['linha', 'retangulo', 'circulo', 'perfil', 'fita', 'ambiente', 'texto', 'seta', 'inserir', 'medir', 'distribuir', 'escalar', 'guia', 'trilho', 'copiar', 'facho', 'porta', 'janela']
const RETAS: string[] = ['linha', 'perfil', 'fita', 'ambiente', 'seta', 'medir', 'distribuir', 'escalar', 'guia', 'trilho', 'copiar']
interface Snap { x: number; y: number; kind: 'ponta' | 'meio' | 'bloco' | 'centro' }
/** eixo = ponto do eixo de um perfil (a cota ignora); bico = canto ou ponta do corpo dele (só a cota usa). */
type SoCota = { eixo?: boolean; bico?: boolean }
const ID6: M6 = [1, 0, 0, 1, 0, 0]
const mul6 = (p: M6, q: M6): M6 => [
  p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1],
  p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3],
  p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5],
]
const ap6 = (m: M6, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
const inv6 = (m: M6): M6 => {
  const det = m[0] * m[3] - m[1] * m[2]
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])]
}
const rotAbout = (deg: number, cx: number, cy: number): M6 => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy]
}

const BG = '#1b1d23'
const SEL = '#38bdf8'
function lum(c: string) {
  const m = /^#([0-9a-f]{6})$/i.exec(c)
  if (!m) return 1
  const n = parseInt(m[1], 16)
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
}
// fundo escuro: cores quase pretas (ACI 7 etc.) viram claras, como no AutoCAD
const cor = (c: string) => (lum(c) < 0.2 ? '#e5e7eb' : c)

function distSeg(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1, dy = y2 - y1
  const l2 = dx * dx + dy * dy
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2))
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}
function inRings(rings: Float64Array[], x: number, y: number) {
  let inside = false
  for (const r of rings) {
    const n = r.length / 2
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = r[i * 2], yi = r[i * 2 + 1], xj = r[j * 2], yj = r[j * 2 + 1]
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
  }
  return inside
}
function dimGeom(d: Dim) {
  const dx = d.bx - d.ax, dy = d.by - d.ay
  const len = Math.hypot(dx, dy) || 1e-9
  const nx = -dy / len, ny = dx / len
  return { len, nx, ny, p1: [d.ax + nx * d.off, d.ay + ny * d.off] as [number, number], p2: [d.bx + nx * d.off, d.by + ny * d.off] as [number, number] }
}
// caixa (polígono) do texto de uma forma 'text' (ancorado no ponto) ou 'arrow' (texto na cauda, do lado oposto à ponta); pad abre a caixa (balão)
function textPoly(s: Shape, pad = 0): number[] {
  const h = s.h ?? 0.1, { w, alto, linhas } = caixaDoTexto(s)
  if (s.kind === 'text') {
    const r = s.rot ?? 0, c = Math.cos(r), sn = Math.sin(r), x = s.pts[0], y = s.pts[1], base = -0.3 * h - (linhas.length - 1) * h * ESPACO_LINHA
    return [[-pad, base - pad], [w + pad, base - pad], [w + pad, 1.1 * h + pad], [-pad, 1.1 * h + pad]].flatMap(([a, b]) => [x + a * c - b * sn, y + a * sn + b * c])
  }
  const left = s.pts[0] < s.pts[2], gap = h * 0.3
  const x0 = (left ? s.pts[0] - gap - w : s.pts[0] + gap) - pad, x1 = x0 + w + 2 * pad, y = s.pts[1], yb = y - alto / 2 - pad, yt = y + alto / 2 + pad
  return [x0, yb, x1, yb, x1, yt, x0, yt]
}
// retângulo da fonte (centrado no ponto)
function fontePoly(s: Shape): number[] {
  const hw = (s.w ?? 0.26) / 2, hh = hw * 0.68, [x, y] = s.pts
  return [x - hw, y - hh, x + hw, y - hh, x + hw, y + hh, x - hw, y + hh]
}
/** Porta: pts = [dobradiça, ponta da folha fechada]. Giro abre pra um lado (arco); vidro tem N folhas em trilhos alternados. */
function portaPontos(s: Pick<Shape, 'pts' | 'lado'>) {
  const [hx, hy, ex, ey] = s.pts, L = Math.hypot(ex - hx, ey - hy) || 1e-9, ux = (ex - hx) / L, uy = (ey - hy) / L, k = s.lado === -1 ? -1 : 1
  const nx = -uy * k, ny = ux * k
  return { hx, hy, ex, ey, L, ux, uy, k, nx, ny, tx: hx + nx * L, ty: hy + ny * L }
}
function desenharPorta(ctx: CanvasRenderingContext2D, s: Pick<Shape, 'pts' | 'lado' | 'folhas'>, P: (x: number, y: number) => [number, number], u: number, cor: string, lw: number) {
  const g = portaPontos(s)
  ctx.save(); ctx.strokeStyle = cor; ctx.lineWidth = lw; ctx.lineCap = 'round'
  if (!s.folhas) {
    ctx.beginPath(); let [a, b] = P(g.hx, g.hy); ctx.moveTo(a, b); [a, b] = P(g.tx, g.ty); ctx.lineTo(a, b); ctx.stroke()
    ctx.lineWidth = Math.max(0.8, lw * 0.55); ctx.beginPath()
    const a0 = Math.atan2(g.uy, g.ux), da = g.k * Math.PI / 2
    for (let i = 0; i <= 18; i++) { const ang = a0 + da * i / 18; const [x, y] = P(g.hx + Math.cos(ang) * g.L, g.hy + Math.sin(ang) * g.L); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }
    ctx.stroke()
  } else {
    const n = Math.max(1, Math.round(s.folhas)), e = 0.05 / u, esp = 0.02 / u, ov = 0.04 / u
    for (let i = 0; i < n; i++) {
      const s0 = i * g.L / n - (i > 0 ? ov : 0), s1 = (i + 1) * g.L / n + (i < n - 1 ? ov : 0), off = (i % 2 ? 0.5 : -0.5) * e
      const c = ([[s0, off - esp / 2], [s1, off - esp / 2], [s1, off + esp / 2], [s0, off + esp / 2]] as const).map(([d, o]) => P(g.hx + g.ux * d + g.nx * o, g.hy + g.uy * d + g.ny * o))
      ctx.beginPath(); c.forEach(([x, y], j) => { if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }); ctx.closePath()
      ctx.globalAlpha = 0.35; ctx.fillStyle = '#93c5fd'; ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = Math.max(0.8, lw * 0.7); ctx.stroke()
    }
  }
  ctx.restore()
}
/** Veios de madeira discretos dentro do caminho atual (precisa estar com o caminho da forma montado). x0..y1 = caixa da forma na tela. */
function veiosDeMadeira(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, passo: number, cor: string) {
  const W = x1 - x0, H = y1 - y0; if (!(W > 2 && H > 2)) return
  const horiz = W >= H, along = horiz ? W : H, across = horiz ? H : W
  const sp = Math.max(passo, across / 70, 3)
  if (sp > across) return
  ctx.save(); ctx.clip()
  ctx.strokeStyle = cor; ctx.lineWidth = 0.7; ctx.globalAlpha = 0.55; ctx.lineCap = 'round'
  const n = Math.floor(across / sp)
  for (let i = 1; i <= n; i++) {
    const h1 = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1, h2 = Math.abs(Math.sin(i * 78.233) * 12345.678) % 1 // "aleatório" fixo por veio
    const a0 = along * (h1 * 0.25), a1 = along * (1 - h2 * 0.3), amp = sp * (0.25 + 0.3 * h1), freq = (2 * Math.PI) / (along * (0.35 + 0.5 * h2)), ph = h1 * 6
    ctx.beginPath()
    for (let t = a0; t <= a1; t += Math.max(2, along / 40)) {
      const off = i * sp + amp * Math.sin(t * freq + ph)
      const x = horiz ? x0 + t : x0 + off, y = horiz ? y0 + off : y0 + t
      if (t === a0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  ctx.restore()
}
/** Cerâmica: juntas em quadrados (ou retângulos) do tamanho real da peça, começando do canto de baixo à esquerda (o piso). */
function juntasDeCeramica(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, pw: number, ph: number, cor: string) {
  if (!(x1 - x0 > 2 && y1 - y0 > 2) || pw < 3 || ph < 3) return // muito longe: as juntas virariam um borrão
  ctx.save(); ctx.clip()
  // a peça é pintada na cor cheia; o rejunte escurece (ou clareia, se a peça for escura)
  const n = parseInt(cor.slice(1), 16), clara = !/^#[0-9a-f]{6}$/i.test(cor) || 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 110
  ctx.strokeStyle = clara ? '#000000' : '#ffffff'; ctx.lineWidth = 1; ctx.globalAlpha = 0.28
  ctx.beginPath()
  for (let x = x0 + pw; x < x1 - 0.5; x += pw) { ctx.moveTo(x, y0); ctx.lineTo(x, y1) }
  for (let y = y1 - ph; y > y0 + 0.5; y -= ph) { ctx.moveTo(x0, y); ctx.lineTo(x1, y) }
  ctx.stroke(); ctx.restore()
}
/** Madeira e mármore deixam o fundo claro atrás dos veios; a cerâmica é a cor cheia. */
const opacidadeDoFundo = (padrao: string) => (padrao.startsWith('ceramica') ? 1 : 0.3)
/** `passo` = 4 cm na tela. */
function desenharPadrao(padrao: string, ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, passo: number, cor: string) {
  const m = /^ceramica-(\d+)x(\d+)$/.exec(padrao)
  if (m) juntasDeCeramica(ctx, x0, y0, x1, y1, (passo * Number(m[1])) / 4, (passo * Number(m[2])) / 4, cor)
  else (padrao === 'marmore' ? veiosDeMarmore : veiosDeMadeira)(ctx, x0, y0, x1, y1, passo, cor)
}
/** Veios de mármore: poucas linhas inclinadas e tremidas, com ramificações, dentro do caminho atual. */
function veiosDeMarmore(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, passo: number, cor: string) {
  const W = x1 - x0, H = y1 - y0; if (!(W > 2 && H > 2)) return
  const sp = Math.max(passo * 5, (W + H) / 40, 14), n = Math.ceil((W + H) / sp)
  const sorte = (i: number) => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1 // "aleatório" fixo
  ctx.save(); ctx.clip()
  ctx.strokeStyle = cor; ctx.lineCap = 'round'
  for (let i = 0; i < n; i++) {
    let x = x0 - H * 0.5 + (i + sorte(i)) * sp, y = y0
    const forte = sorte(i + 50) > 0.5
    ctx.lineWidth = forte ? 1 : 0.6; ctx.globalAlpha = forte ? 0.75 : 0.45
    ctx.beginPath(); ctx.moveTo(x, y)
    const dy = Math.max(3, H / 9)
    for (let k = 1; y < y1; k++) {
      y += dy; x += dy * 0.55 + (sorte(i * 31 + k) - 0.5) * dy * 1.3; ctx.lineTo(x, y)
      if (forte && k % 4 === 2) { ctx.lineTo(x + dy * 1.4, y + dy * 0.35); ctx.moveTo(x, y) } // ramo
    }
    ctx.stroke()
  }
  ctx.restore()
}
/** Janela em planta: retângulo da espessura da parede com o vidro no meio. pts = [início, fim] do vão; w = espessura. */
function desenharJanela(ctx: CanvasRenderingContext2D, s: Pick<Shape, 'pts' | 'w'>, P: (x: number, y: number) => [number, number], cor: string, lw: number) {
  const [x0, y0, x1, y1] = s.pts, L = Math.hypot(x1 - x0, y1 - y0) || 1e-9, nx = -(y1 - y0) / L * (s.w ?? 0) / 2, ny = (x1 - x0) / L * (s.w ?? 0) / 2
  const c = [P(x0 + nx, y0 + ny), P(x1 + nx, y1 + ny), P(x1 - nx, y1 - ny), P(x0 - nx, y0 - ny)]
  ctx.save(); ctx.strokeStyle = cor; ctx.lineWidth = lw; ctx.lineCap = 'round'
  ctx.beginPath(); c.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }); ctx.closePath()
  ctx.globalAlpha = 0.25; ctx.fillStyle = '#93c5fd'; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke()
  const [a, b] = P(x0, y0), [d, e] = P(x1, y1); ctx.lineWidth = Math.max(0.8, lw * 0.6); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(d, e); ctx.stroke()
  ctx.restore()
}
const polyOf = (s: Shape) => (s.kind === 'perfil' || s.vertical ? perfilPoly(s) : s.kind === 'fonte' ? fontePoly(s) : null)
const fmtM = (v: number) => v.toFixed(2).replace('.', ',') + ' m'

export function CadLab({ acesso }: { acesso?: React.ReactNode } = {}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [model, setModel] = useState<CadModel | null>(null)
  const [fileName, setFileName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tempo, setTempo] = useState<number | null>(null)
  const [layerVis, setLayerVis] = useState<boolean[]>([])
  const [layerFilter, setLayerFilter] = useState('')
  const [tool, setTool] = useState<Tool>('select')
  const [selBlock, setSelBlock] = useState<string | null>(null)
  const [hover, setHover] = useState<Snap | null>(null)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [, setTick] = useState(0)
  const redraw = useCallback(() => setTick(t => t + 1), [])

  // edição
  const [ed, setEd] = useState<Edits>(EMPTY)
  const edRef = useRef(ed); edRef.current = ed
  const past = useRef<Edits[]>([])
  const future = useRef<Edits[]>([])
  const [sel, setSelSo] = useState<string[]>([])
  const selRef = useRef(sel); selRef.current = sel
  /** Seleciona levando o grupo junto. */
  const setSel = (v: string[] | ((antes: string[]) => string[])) => {
    const antes = selRef.current, novo = typeof v === 'function' ? v(antes) : v
    selRef.current = comGrupo(edRef.current, novo, antes); setSelSo(selRef.current)
  }
  const clip = useRef<{ ed: Edits; keys: string[] } | null>(null)
  const [draft, setDraft] = useState<number[][]>([]) // pontos já clicados da ferramenta atual
  const [stroke, setStroke] = useState('#a9b0b2')
  const [fill, setFill] = useState('#c7c5c2')
  const [useFill, setUseFill] = useState(false)
  const [padraoFill, setPadraoFill] = useState<Shape['padrao']>(undefined) // preenchimento das formas novas: liso ou madeira
  const [estiloLinha, setEstiloLinha] = useState<Shape['estilo']>(undefined) // traço das linhas novas
  const [angulo, setAngulo] = useState('45')
  // medidas digitadas depois do primeiro clique (linha, retângulo, círculo), em metros
  const [medidas, setMedidas] = useState({ a: '', b: '' })
  // alinhamento: Shift solta o traço; referências são pontos/linhas em que o mouse parou
  const [shift, setShift] = useState(false)
  const refs = useRef<{ pontos: [number, number][]; linhas: Seg[] }>({ pontos: [], linhas: [] })
  const parada = useRef<ReturnType<typeof setTimeout> | null>(null)
  // ambientes
  const [roomModal, setRoomModal] = useState<null | { id?: number; pts?: number[]; name: string; color: string }>(null)
  const [verAmbientes, setVerAmbientes] = useState(true)
  // plotagem: dados do carimbo (salvos junto com o desenho) e janela aberta
  const [plot, setPlot] = useState<PlotInfo>(plotPadrao)
  const plotRef = useRef(plot); plotRef.current = plot
  const plotEstado = plot
  const plotOverride = useRef<Partial<PlotInfo> | null>(null) // a apresentação desenha a planta sem legenda, facho e nomes
  const [apres, setApres] = useState<ApresState | null>(null)
  const [plotUi, setPlotUi] = useState(false)
  const marcarFolha = useRef<'nova' | number | null>(null) // o próximo recorte marcado vira folha nova (ou refaz a folha de índice N)
  const [plotPag, setPlotPag] = useState(1) // página que a prévia abre
  // centerline: primeira linha escolhida e a linha sob o cursor
  const [centroA, setCentroA] = useState<Seg | null>(null)
  const [filletA, setFilletA] = useState<TracoFillet | null>(null)
  const [filletR, setFilletR] = useState('0')
  const [copias, setCopias] = useState('1') // ferramenta copiar: quantas cópias por clique
  const [cotaEdit, setCotaEdit] = useState<null | { id: number; value: string }>(null) // tamanho digitado na cota
  const [segHover, setSegHover] = useState<Seg | null>(null)
  // distribuir luz: pontos clicados e parâmetros
  const [verLuz, setVerLuz] = useState(true)
  const [verRotulos, setVerRotulos] = useState(true)
  const [ident, setIdent] = useState<{ mod: Modelo; achados: Achado[]; nome: string; qtd: number | null } | null>(null)
  const [dist, setDist] = useState<{ pts: [number, number][]; escolhendo: boolean }>({ pts: [], escolhendo: false })
  const [distAfast, setDistAfast] = useState('50')
  const [distQtd, setDistQtd] = useState('4')
  const [distCota, setDistCota] = useState('20')
  const [distComCota, setDistComCota] = useState(false) // cotas da distribuição: opcionais, desligadas por padrão
  const [aviso, setAviso] = useState<string | null>(null)
  // trilho
  const [trilhoQtd, setTrilhoQtd] = useState('3')
  const [aba, setAba] = useState<'projeto' | 'ambientes' | 'original'>('projeto')
  const [porSala, setPorSala] = useState(false) // itens do projeto abertos por ambiente
  const [busca, setBusca] = useState('') // procura em todos os projetos
  const [conferencia, setConferencia] = useState<{ responder: (gerar: boolean) => void } | null>(null) // itens sem ambiente antes de gerar
  const [curvaSel, setCurvaSel] = useState<{ pts: number[]; s: number } | null>(null) // cota de curva: a linha acesa e o 1º ponto
  const [abertos, setAbertos] = useState<Record<string, boolean>>({})
  const [libModal, setLibModal] = useState(false)
  const [trocar, setTrocar] = useState<{ keys: string[]; titulo: string } | null>(null)
  const [trocarBusca, setTrocarBusca] = useState('')
  const [escolherModelo, setEscolherModelo] = useState<string[] | null>(null) // chaves selecionadas pra receber um modelo já usado no desenho
  const [calcId, setCalcId] = useState<number | null>(null)
  const [areaSel, setAreaSel] = useState<number | null>(null) // aba aberta no cálculo (null = Geral)
  const [abrirId, setAbrirId] = useState<number | null>(null) // ambiente em que se está marcando as paredes integradas
  const [recorte, setRecorte] = useState<number[] | null>(null) // traços do arquivo inteiros dentro da última caixa
  const recorteRef = useRef(recorte); recorteRef.current = recorte
  const [offsetTxt, setOffsetTxt] = useState('0,15') // distância do offset, em metros
  const [offsetAlvo, setOffsetAlvo] = useState<LinhaOffset | null>(null)
  const [mapaLux, setMapaLux] = useState(true)
  const [radRes, setRadRes] = useState<null | { id: number; r: Radiosidade; ms: number }>(null)
  const [radBusy, setRadBusy] = useState(false)
  const [verTeto, setVerTeto] = useState(false)
  const [paredeModal, setParedeModal] = useState(false)
  const [paredeIdx, setParedeIdx] = useState(0)
  const [alts, setAlts] = useState<Alternativa[]>([])
  const [comparaModal, setComparaModal] = useState(false)
  const altSeq = useRef(1)
  const [menuLinear, setMenuLinear] = useState(false)
  const [menuGerar, setMenuGerar] = useState(false)
  const [menuMais, setMenuMais] = useState(false)
  const [slot, setSlot] = useState<HTMLElement | null>(null) // faixa do topo do sistema
  const [alturaTela, setAlturaTela] = useState<number | null>(null)
  useEffect(() => {
    const ver = () => setSlot(window.innerWidth >= 768 ? document.getElementById('header-slot') : null)
    ver(); window.addEventListener('resize', ver); return () => window.removeEventListener('resize', ver)
  }, [])
  const [menuPorta, setMenuPorta] = useState(false)
  const [menuCotaLuz, setMenuCotaLuz] = useState(false)
  const [verCotasLuz, setVerCotasLuz] = useState(true) // esconde as cotas das luminárias só na tela
  const [cotaCurva, setCotaCurva] = useState(false) // ferramenta de cota: clicar numa curva
  const posNomes = useRef(new Map<number, [number, number]>()) // onde cada nome de ambiente saiu na tela (ele desvia de cotas e spots)
  const vistaSel = useRef<string[]>([]) // a seleção de quando abriu (a janela muda a seleção pra mostrar cada item)
  const [vistaDe, setVistaDe] = useState<ItemPlanta[] | null>(null) // objetos escolhidos pra virar vista
  const [estanteModal, setEstanteModal] = useState<number | null>(null) // id da estante na planta
  const [medirMovel, setMedirMovel] = useState<null | { tipo: TipoMovel; v?: ValoresMovel; trocar?: number[] }>(null) // quadrinho de medidas (novo ou já colocado)
  const [grupoBloco, setGrupoBloco] = useState<string | null>(null) // grupo do menu Blocos com a lista aberta ao lado
  const [janelaCfg, setJanelaCfg] = useState({ larg: 1.2, esp: 0.15 }) // comprimento do vão e espessura da parede, em metros
  const [portaCfg, setPortaCfg] = useState<{ tipo: 'giro' | 'vidro'; larg: number; folhas: number; lado: 1 | -1 }>({ tipo: 'giro', larg: 0.8, folhas: 2, lado: 1 })
  const [libModalBusca, setLibModalBusca] = useState('')
  const [trilhoEsp, setTrilhoEsp] = useState<TrilhoTipo | 'trilho' | null>(null)
  // perfil + fita
  const [perfilCm, setPerfilCm] = useState('3') // espessura
  const [descida, setDescida] = useState(false) // perfil/fita na vertical: um clique marca o ponto
  const [alturaDesc, setAlturaDesc] = useState('2,60')
  const [seguir, setSeguir] = useState(false) // fita/perfil: clicar numa curva do desenho em vez de marcar pontos
  // ímã (snap, encaixe e guias): a pessoa desliga pra desenhar totalmente livre; a escolha fica no navegador
  const [prancha, setPrancha] = useState<'planta' | 'vistas'>('planta') // aba aberta: a planta ou as vistas geradas
  const [vistaAberta, setVistaAberta] = useState<number | null>(null) // null = todas
  const [imaLigado, setImaLigado] = useState(true)
  useEffect(() => { setImaLigado(window.localStorage.getItem('kotta.ima') !== '0') }, [])
  const alternarIma = () => { setImaLigado(v => { window.localStorage.setItem('kotta.ima', v ? '0' : '1'); return !v }); setHover(null); limparReferencias() }
  const [perfilM, setPerfilM] = useState('') // comprimento digitado (vazio = pelos cliques)
  const [perfilCor, setPerfilCor] = useState('#e5e7eb')
  const [fitaCor, setFitaCor] = useState(CORES_FITA[0])
  const [wmPadrao, setWmPadrao] = useState('10')
  const [voltPadrao, setVoltPadrao] = useState(12)
  const [fonteModal, setFonteModal] = useState<null | { id: number; wm: string; volt: number; spec: Spec; tapeColor: string; len: string; lenAntes: string /* como abriu: só muda o desenho se for redigitado */; watts: number; corManual?: boolean; nomeAntes: string }>(null)
  const ultimoPerfil = useRef<Partial<Spec>>({ fitaTipo: 'COB', ip: 'IP20', light: '3000K' })
  const [perfilModo, setPerfilModo] = useState<'linha' | 'retangulo'>('linha')
  const [verCotas, setVerCotas] = useState(true)
  // foi cotar com "Cotas" desligado: religa, senão a cota é salva e parece que sumiu
  useEffect(() => { if (tool === 'medir') setVerCotas(true) }, [tool])
  const [verDrivers, setVerDrivers] = useState(true)
  const [escalaReal, setEscalaReal] = useState(false) // luminárias do tamanho que são, na tela e no que for gerado
  const [specModal, setSpecModal] = useState<null | { block?: LibBlock; keys?: string[]; title: string; form: Spec; showPower: boolean; fita?: { wm: string; volt: number } }>(null)
  const lastSpec = useRef(new Map<string, Spec>())
  const [placeScale, setPlaceScale] = useState('1') // multiplicador do tamanho ao colocar bloco
  const [scaleBy, setScaleBy] = useState('2') // fator do botão Escalar
  const [textH, setTextH] = useState('0.15') // altura do texto em metros
  const [setaDobras, setSetaDobras] = useState(false) // seta com dobras (L, inclinada...): vários cliques, duplo clique termina
  const [balaoCor, setBalaoCor] = useState('#fde68a')
  const [textEdit, setTextEdit] = useState<null | { kind: 'text' | 'arrow'; x: number; y: number; tip?: number[]; via?: number[]; id?: number; value: string }>(null)
  const textEditRef = useRef(textEdit); textEditRef.current = textEdit
  // biblioteca
  const [lib, setLib] = useState<CadLibRow[]>([])
  const [openFam, setOpenFam] = useState<string | null>(null)
  const [stateMenu, setStateMenu] = useState(false)
  const [libMsg, setLibMsg] = useState<string | null>(null)
  const [libFilter, setLibFilter] = useState('')
  const [cand, setCand] = useState<LibBlock[] | null>(null)
  const [candSel, setCandSel] = useState<Set<string>>(new Set())
  const [libBusy, setLibBusy] = useState(false)
  const [placing, setPlacing] = useState<null | { name: string; obj: number; s: number; spec: Spec; lin?: [number, number, number, number] }>(null)
  // perfil/fita repetido a partir de um item já especificado
  const modeloTape = useRef<null | { kind: 'perfil' | 'fita'; spec?: Spec; wm?: number; volt?: number; nome: string }>(null)
  const libObj = useRef(new Map<string, number>())
  const modelRef = useRef<CadModel | null>(null); modelRef.current = model
  const needFit = useRef(false)
  // desenhos salvos
  const [drawings, setDrawings] = useState<CadDrawingRow[] | null>(null)
  const [equipe, setEquipe] = useState<CadEquipePessoa[] | null>(null) // desenhos das outras pessoas
  const [pedidos, setPedidos] = useState<CadPedido[]>([])
  const [acessoAberto, setAcessoAberto] = useState<{ pedido: boolean; oculto: boolean; podeOcultar: boolean }>({ pedido: false, oculto: false, podeOcultar: false })
  const [abaLista, setAbaLista] = useState<'meus' | 'equipe'>('meus')
  const somenteVer = useRef(false) // desenho de outra pessoa aberto pela aba Equipe: nada é gravado
  const [vendo, setVendo] = useState(false)
  const [pastas, setPastas] = useState<CadFolderRow[]>([])
  const [drawing, setDrawing] = useState<{ id: string | null; name: string } | null>(null)
  const aoVivo = useCadAoVivo(drawing?.id ?? null, redraw, p => receberAlteracao(p as Pacote), () => { void puxarDoServidor() })
  const salvoEm = useRef<string | undefined>(undefined) // versão do servidor que esta tela conhece
  const slotIds = useRef(1 + Math.floor(Math.random() * 999)) // faixa de números desta tela: duas pessoas não criam o mesmo id
  const doOutro = useRef<Edits | null>(null)
  const [historico, setHistorico] = useState(false)
  // ── alterações ao vivo (só o que mudou vai pros outros) ──
  const abaId = useRef(Math.random().toString(36).slice(2))
  const syncBase = useRef<Edits | null>(null)
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const handles = useRef<{ m: CadModel; map: Map<string, number> } | null>(null)
  useEffect(() => { syncBase.current = null }, [drawing?.id, model === null])
  useEffect(() => {
    if (!model || !drawing?.id || somenteVer.current) return
    if (!syncBase.current) { syncBase.current = ed; return }
    if (ed === syncBase.current || syncTimer.current) return
    syncTimer.current = setTimeout(() => {
      syncTimer.current = null
      const m = modelRef.current, base = syncBase.current, cur = edRef.current
      if (!m || !base || cur === base) return
      syncBase.current = cur
      const p = diferenca(m, base, cur, abaId.current, libDefs.current)
      if (!p) return
      const json = JSON.stringify(p)
      aoVivo.enviarEd(json.length > 200000 ? { de: abaId.current, next: cur.next, grande: true } : p)
    }, 80)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ed, model, drawing?.id])
  function receberAlteracao(p: Pacote) {
    const m = modelRef.current
    if (!m || !p || p.de === abaId.current) return
    if ((p as Pacote & { recarregar?: boolean }).recarregar) { setAviso('Alguém voltou o desenho pra uma versão anterior.'); if (drawingRef.current?.id) void openSaved(drawingRef.current.id); return }
    if (p.grande) { setTimeout(() => { void puxarDoServidor() }, 3500); return } // grande demais pra ir direto: busca depois que salvar
    aplicarDeFora(p)
  }
  /** Aplica o que veio de outra tela, também no desfazer e no arrasto em andamento (senão eles apagam o que o outro fez). */
  function aplicarDeFora(p: Pacote) {
    const m = modelRef.current
    if (!m) return
    if (!handles.current || handles.current.m.objs !== m.objs) {
      const map = new Map<string, number>()
      m.objs.forEach((o, i) => { if (o.kind !== 'LIB' && o.h) map.set(o.h, i) })
      handles.current = { m, map }
    }
    const obj = (nome: string) => {
      const d = p.libs?.find(b => b.name === nome) ?? libDefs.current.get(nome)
      return d ? ensureObj(d) : libObj.current.get(nome)
    }
    const com = (e: Edits): Edits => ({ ...aplicar(e, p, handles.current!.map, obj, modelRef.current!), next: e.next })
    const novo = com(edRef.current)
    past.current = past.current.map(com); future.current = future.current.map(com)
    if (gesture.current?.base) gesture.current.base = com(gesture.current.base)
    syncBase.current = novo; edRef.current = novo; doOutro.current = novo
    setEd(novo)
  }
  const estadoDaTela = () => serializeState(modelRef.current!, edRef.current, layerVisRef.current, libDefs.current, plotRef.current)
  /** Junta o que está salvo no servidor com o que está nesta tela (o que mudei aqui prevalece). */
  function juntarDoServidor(deles: SavedState, updatedAt: string) {
    const m = modelRef.current
    if (!m || !lastSaved.current || layerVisRef.current.length !== m.layers.length) return
    const meu = estadoDaTela(), junto = mesclar(JSON.parse(lastSaved.current), meu, deles)
    const p = pacoteEntre(meu, junto)
    if (p) aplicarDeFora(p)
    if (!igual(junto.plot, meu.plot) && junto.plot) setPlot({ ...plotPadrao(), ...junto.plot })
    if (!igual(junto.hidden, meu.hidden)) setLayerVis(modelRef.current!.layers.map(l => !junto.hidden.includes(l.name)))
    lastSaved.current = JSON.stringify(deles); salvoEm.current = updatedAt
  }
  async function puxarDoServidor() {
    const id = drawingRef.current?.id
    if (!id || !modelRef.current || !salvoEm.current || inflight.current || gesture.current) return
    try {
      const r = await getCadState(id, salvoEm.current)
      if (r.state && r.updatedAt && drawingRef.current?.id === id && !inflight.current && !gesture.current) juntarDoServidor(r.state, r.updatedAt)
    } catch { /* sem conexão: tenta na próxima */ }
  }
  // confere o servidor enquanto há mais gente no desenho e quando a aba volta pra frente
  const juntos = aoVivo.presentes.length > 0
  useEffect(() => {
    const volta = () => { if (document.visibilityState === 'visible') void puxarDoServidor() }
    document.addEventListener('visibilitychange', volta)
    const t = juntos ? setInterval(volta, 15000) : null
    return () => { document.removeEventListener('visibilitychange', volta); if (t) clearInterval(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [juntos, drawing?.id])
  async function voltarVersao(versao: string) {
    const id = drawingRef.current?.id
    if (!id || !(await flushSave())) return 'Não consegui salvar o que está na tela antes de voltar.'
    const r = await restoreCadVersion(id, versao)
    if (r.error) return r.error
    aoVivo.enviarEd({ de: abaId.current, next: 0, recarregar: true })
    setHistorico(false)
    await openSaved(id)
    setAviso('Desenho voltou pra versão escolhida. O que estava antes continua no histórico.')
    return null
  }
  const [donoAberto, setDonoAberto] = useState<{ id: string; nome: string } | null>(null) // desenho de outra pessoa
  const alheio = (() => {
    const r = drawing?.id ? drawings?.find(d => d.id === drawing.id) : undefined
    if (r && !r.mine) return r
    return donoAberto && donoAberto.id === drawing?.id ? { ownerName: donoAberto.nome } : null
  })()
  const [saveStatus, setSaveStatus] = useState<{ kind: 'salvo' | 'salvando' | 'pendente' | 'erro'; msg?: string } | null>(null)
  const libDefs = useRef(new Map<string, LibBlock>())
  const lastSaved = useRef('')
  const dirty = useRef(false)
  const inflight = useRef(0)
  const drawingRef = useRef(drawing); drawingRef.current = drawing
  const layerVisRef = useRef(layerVis); layerVisRef.current = layerVis
  const asLoaded = useRef<null | { ed: Edits; vis: boolean[]; plot: PlotInfo }>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loadSeq = useRef(0)

  const baseRef = useRef<null | { sig: string; layerVis: boolean[]; model: CadModel; cv: HTMLCanvasElement }>(null)
  const view = useRef({ cx: 0, cy: 0, scale: 1 })
  const arrasto = useRef<null | { px: number; py: number; p: number[] }>(null) // perfil: segurar e arrastar
  const gesture = useRef<null | {
    type: 'pan' | 'move' | 'box' | 'dimdrag' | 'grip' | 'redim' | 'rotulo' | 'trilhoItem' | 'mira' | 'dimponta' | 'alcance' | 'caixa' | 'bloco'
    escala?: { fx: number; fy: number; ax: number; ay: number }
    grip?: number
    x: number; y: number; cx: number; cy: number
    base?: Edits; start?: [number, number]; moved?: boolean; keys?: string[]; dim?: number
    centro?: [number, number] // mover bloco: centro dele no início (é o que gruda nas cotas e linhas)
    bx?: number; by?: number
  }>(null)
  const [box, setBoxState] = useState<null | { x0: number; y0: number; x1: number; y1: number }>(null)
  const boxRef = useRef<typeof box>(null)
  const setBox = (b: typeof box) => { boxRef.current = b; setBoxState(b) }

  const toScreen = (x: number, y: number, w: number, h: number): [number, number] =>
    [(x - view.current.cx) * view.current.scale + w / 2, h / 2 - (y - view.current.cy) * view.current.scale]
  const toWorld = (px: number, py: number, w: number, h: number): [number, number] =>
    [(px - w / 2) / view.current.scale + view.current.cx, (h / 2 - py) / view.current.scale + view.current.cy]

  // histórico
  function commit(next: Edits) {
    past.current.push(edRef.current); future.current = []
    setEd(next)
  }
  function undo() {
    const p = past.current.pop(); if (!p) return
    future.current.push(edRef.current); setEd(p); setSel([])
  }
  function redo() {
    const f = future.current.pop(); if (!f) return
    past.current.push(edRef.current); setEd(f); setSel([])
  }

  // ── Geometria das chaves de seleção ──────────────────────────────────────
  // chaves: o<n> = objeto do arquivo, c<id> = cópia, s<id> = forma, d<id> = cota
  const items = useMemo(() => (model ? collectItems(model, ed, model.unitToMeters) : []), [model, ed])
  // itens trazidos de outro desenho que ainda não foram colocados neste
  // quantos itens tem a legenda de cada folha do PDF (o recorte e "sem fontes" mudam isso)
  const nItensFolhas = useMemo(() => (model && plotUi ? folhasDe(plot).map(fo => itensDaFolha(fo).length) : []), [model, plotUi, ed, items, plot.area, plot.extras, plot.semFontes, plot.soFontes, plot.legendaCorte, plot.semMetragem]) // eslint-disable-line react-hooks/exhaustive-deps
  // cores já usadas neste desenho (as mais usadas primeiro): aparecem em todo seletor de cor
  const coresUsadas = useMemo(() => {
    const n = new Map<string, number>()
    const soma = (c?: string | null) => { if (c && /^#[0-9a-f]{6}$/i.test(c)) n.set(c.toLowerCase(), (n.get(c.toLowerCase()) ?? 0) + 1) }
    for (const s of ed.shapes) { soma(s.stroke); soma(s.fill); soma(s.tapeColor); soma(s.spec?.color) }
    for (const c of ed.cp) soma(c.spec?.color)
    return Array.from(n.entries()).sort((a, b) => b[1] - a[1]).slice(0, 24).map(x => x[0])
  }, [ed.shapes, ed.cp])
  const prontos = (ed.modelos ?? []).filter(m => !items.some(i => i.key === m.key))
  // janela "trazer itens de outro desenho"
  const [trazer, setTrazer] = useState<null | { origem?: string; carregando?: boolean; erro?: string; itens?: ItemModelo[]; marcados: string[] }>(null)
  // cantos da legenda (o tamanho depende dos itens do projeto)
  function legendBox(sh: Shape, e: Edits) {
    const l = legendLayout(collectItems(model!, e, model!.unitToMeters), sh.h ?? 0.2)
    return legendPoly(sh, l.width, l.height)
  }
  function insertLegend() {
    const el = wrapRef.current; if (!el) return
    const [x, y] = toWorld(40, 40, el.clientWidth, el.clientHeight)
    const e0 = edRef.current
    commit({ ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'legenda', pts: [x, y], h: 11 / view.current.scale, stroke: '#e5e7eb', fill: null }], next: e0.next + 1 })
    setSel(['s' + e0.next]); setTool('select')
  }
  /**
   * Caixa usada pelo anel do driver: mede até onde o desenho da peça vai de verdade.
   * A diagonal da caixa comum exagera em símbolos em cruz (ponto existente), que não têm nada nos cantos.
   */
  function caixaDaPeca(e: Edits, cp: number): [number, number, number, number] | null {
    const bb = bboxOf(e, 'c' + cp), c = e.cp.find(c => c.id === cp)
    if (!bb || !c || !model) return bb
    const o = model.objs[c.src], cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2
    let r = 0
    for (let i = o.s0 * 4; i < o.s1 * 4; i += 2) { const [x, y] = ap6(c.xf, model.segs[i], model.segs[i + 1]); r = Math.max(r, Math.hypot(x - cx, y - cy)) }
    if (!(r > 0)) return bb
    const m = r * Math.SQRT1_2
    return [cx - m, cy - m, cx + m, cy + m]
  }
  function bboxOf(e: Edits, key: string): [number, number, number, number] | null {
    if (!model) return null
    const id = Number(key.slice(1))
    const k = key[0]
    if (k === 'o' || k === 'c') {
      let src = id, xf: M6 = ID6
      if (k === 'o') { const v = e.ov[id]; if (v === null) return null; if (v) xf = v }
      else { const c = e.cp.find(c => c.id === id); if (!c) return null; src = c.src; xf = c.xf }
      const [x0, y0, x1, y1] = model.objs[src].bbox
      const cs = [ap6(xf, x0, y0), ap6(xf, x1, y0), ap6(xf, x1, y1), ap6(xf, x0, y1)]
      return [Math.min(...cs.map(c => c[0])), Math.min(...cs.map(c => c[1])), Math.max(...cs.map(c => c[0])), Math.max(...cs.map(c => c[1]))]
    }
    if (k === 's') {
      const s = e.shapes.find(s => s.id === id); if (!s) return null
      if (s.kind === 'text' || s.kind === 'arrow') {
        const q = [...textPoly(s), ...(s.kind === 'arrow' ? s.pts : [])]
        const xs = q.filter((_, i) => i % 2 === 0), ys = q.filter((_, i) => i % 2 === 1)
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
      }
      const poly = s.kind === 'legenda' ? legendBox(s, e) : polyOf(s)
      if (poly) {
        const xs = poly.filter((_, i) => i % 2 === 0), ys = poly.filter((_, i) => i % 2 === 1)
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
      }
      if (s.kind === 'circle') return [s.pts[0] - s.pts[2], s.pts[1] - s.pts[2], s.pts[0] + s.pts[2], s.pts[1] + s.pts[2]]
      const xs = s.pts.filter((_, i) => i % 2 === 0), ys = s.pts.filter((_, i) => i % 2 === 1)
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    }
    const d = e.dims.find(d => d.id === id); if (!d) return null
    const g = dimGeom(d)
    return [Math.min(d.ax, d.bx, g.p1[0], g.p2[0]), Math.min(d.ay, d.by, g.p1[1], g.p2[1]), Math.max(d.ax, d.bx, g.p1[0], g.p2[0]), Math.max(d.ay, d.by, g.p1[1], g.p2[1])]
  }
  function unionBox(e: Edits, keys: string[]) {
    let b: [number, number, number, number] | null = null
    for (const k of keys) {
      const bb = bboxOf(e, k); if (!bb) continue
      b = b ? [Math.min(b[0], bb[0]), Math.min(b[1], bb[1]), Math.max(b[2], bb[2]), Math.max(b[3], bb[3])] : bb
    }
    return b
  }

  const xfShape = (s: Shape, T: M6): Shape => {
    if (s.kind === 'circle') { const [x, y] = ap6(T, s.pts[0], s.pts[1]); return { ...s, pts: [x, y, s.pts[2]] } }
    const out: number[] = []
    for (let i = 0; i < s.pts.length; i += 2) out.push(...ap6(T, s.pts[i], s.pts[i + 1]))
    const areas = s.areas?.map(a => { const q: number[] = []; for (let i = 0; i < a.pts.length; i += 2) q.push(...ap6(T, a.pts[i], a.pts[i + 1])); return { ...a, pts: q } })
    // espelhar inverte o lado: pra onde a porta abre e pra onde os spots do trilho/perfil saem
    const espelhou = T[0] * T[3] - T[1] * T[2] < 0
    const lado = espelhou && s.kind === 'porta' ? (s.lado === -1 ? 1 : -1) : s.lado
    const itens = espelhou && s.itens ? s.itens.map(it => (it.t === 'spot' ? { ...it, lado: ((it.lado ?? 1) === -1 ? 1 : -1) as 1 | -1 } : it)) : s.itens
    return { ...s, lado, itens, areas, pts: out, rotulo: s.rotulo ? ap6(T, ...s.rotulo) : undefined, rot: s.kind === 'text' ? (s.rot ?? 0) + Math.atan2(T[1], T[0]) : s.rot }
  }
  const xfDim = (d: Dim, T: M6): Dim => {
    const [ax, ay] = ap6(T, d.ax, d.ay), [bx, by] = ap6(T, d.bx, d.by)
    const det = T[0] * T[3] - T[1] * T[2]
    return { ...d, ax, ay, bx, by, off: d.off * (det < 0 ? -1 : 1) }
  }
  function applyXf(e: Edits, keys: string[], T: M6): Edits {
    const ov = { ...e.ov }
    let cp = e.cp, shapes = e.shapes, dims = e.dims
    for (const k of keys) {
      const id = Number(k.slice(1))
      if (k[0] === 'o') { if (ov[id] !== null) ov[id] = mul6(T, ov[id] ?? ID6) }
      else if (k[0] === 'c') cp = cp.map(c => (c.id === id ? { ...c, xf: mul6(T, c.xf) } : c))
      else if (k[0] === 's') shapes = shapes.map(s => (s.id === id ? xfShape(s, T) : s))
      else dims = dims.map(d => (d.id === id ? xfDim(d, T) : d))
    }
    return { ...e, ov, cp, shapes, dims }
  }
  function cloneItems(from: Edits, keys: string[], T: M6, into: Edits): { ed: Edits; keys: string[] } {
    let next = into.next
    const cp = [...into.cp], shapes = [...into.shapes], dims = [...into.dims]
    const nk: string[] = []
    for (const k of keys) {
      const id = Number(k.slice(1))
      if (k[0] === 'o') { const v = from.ov[id]; if (v === null) continue; cp.push({ id: next, src: id, xf: mul6(T, v ?? ID6) }); nk.push('c' + next++) }
      else if (k[0] === 'c') { const c = from.cp.find(c => c.id === id); if (!c) continue; cp.push({ ...c, id: next, xf: mul6(T, c.xf) }); nk.push('c' + next++) }
      else if (k[0] === 's') { const s = from.shapes.find(s => s.id === id); if (!s) continue; shapes.push({ ...xfShape(s, T), id: next }); nk.push('s' + next++) }
      else { const d = from.dims.find(d => d.id === id); if (!d) continue; dims.push({ ...xfDim(d, T), id: next }); nk.push('d' + next++) }
    }
    // cópia de um grupo vira outro grupo, pra não andar junto com o original
    const novosGrupos = new Map<number, number>(), feitos = new Set(nk)
    const regrupa = <T extends { id: number; grupo?: number }>(t: string, l: T[]) => l.forEach((x, i) => {
      if (x.grupo === undefined || !feitos.has(t + x.id)) return
      if (!novosGrupos.has(x.grupo)) novosGrupos.set(x.grupo, next++)
      l[i] = { ...x, grupo: novosGrupos.get(x.grupo) }
    })
    regrupa('s', shapes); regrupa('c', cp); regrupa('d', dims)
    // fonte copiada junto com a sua fita passa a apontar pra cópia
    const remap = new Map<number, number>()
    keys.filter(k => k[0] === 's').forEach(k => { const i = keys.indexOf(k); if (nk[i]) remap.set(Number(k.slice(1)), Number(nk[i].slice(1))) })
    const made = new Set(nk.filter(k => k[0] === 's').map(k => Number(k.slice(1))))
    const fixed = shapes.map(s => {
      if (!made.has(s.id)) return s
      if (s.kind === 'fonte') {
        const i = s.dentro === undefined ? -1 : keys.indexOf('c' + s.dentro)
        const dentro = i >= 0 && nk[i] ? Number(nk[i].slice(1)) : undefined
        return { ...s, dentro, w: dentro === undefined && s.dentro !== undefined ? DRIVER_LARGURA / u2m : s.w, link: s.link !== undefined && remap.has(s.link) ? remap.get(s.link) : s.link }
      }
      // união copiada inteira continua unida entre as cópias; copiada pela metade, a cópia fica solta
      if (s.uniao !== undefined) return remap.has(s.uniao) ? { ...s, uniao: remap.get(s.uniao) } : { ...s, uniao: undefined }
      return s
    })
    return { ed: { ...into, cp, shapes: fixed, dims, next }, keys: nk }
  }
  function deleteKeys(e: Edits, keys: string[]): Edits {
    const ov = { ...e.ov }
    const set = new Set(keys)
    for (const k of keys) if (k[0] === 'o') ov[Number(k.slice(1))] = null
    return {
      ...e, ov,
      cp: e.cp.filter(c => !set.has('c' + c.id)),
      // apagar uma fita/perfil leva junto a fonte ligada a ela
      shapes: e.shapes.filter(s => !set.has('s' + s.id) && !(s.kind === 'fonte' && s.link !== undefined && set.has('s' + s.link))),
      dims: e.dims.filter(d => !set.has('d' + d.id)),
    }
  }

  /** Seleciona e enquadra os itens. */
  function verItens(keys: string[]) {
    setTool('select'); setSel(keys)
    const b = unionBox(edRef.current, keys); if (!b) return
    const folga = 1.2 / (modelRef.current?.unitToMeters ?? 1)
    fitBox(b[0] - folga, b[1] - folga, b[2] + folga, b[3] + folga)
  }
  /** O que a legenda não consegue colocar em ambiente nenhum. */
  function orfaos(): Orfao[] {
    const m = modelRef.current, e0 = edRef.current
    if (!m || !e0.shapes.some(isRoom)) return []
    const out = new Map<string, Orfao>()
    for (const i of collectItems(m, e0, m.unitToMeters)) {
      const fora = i.porAmbiente['']
      if (!fora) continue
      const linear = i.kind === 'perfil' || i.kind === 'fita' || i.kind === 'trilho'
      for (const k of fora.keys ?? []) if (!out.has(k)) out.set(k, { key: k, nome: describe(i), podeMover: !(k[0] === 'c' && estanteDe(k) !== null),
        medida: linear ? `${fora.meters.toFixed(2).replace('.', ',')} m` : '' })
    }
    return Array.from(out.values())
  }
  /** Antes de gerar: se algo ficou sem ambiente, abre o aviso e espera a resposta. */
  function conferirSemAmbiente(): Promise<boolean> {
    if (!orfaos().length) return Promise.resolve(true)
    setProjetoBusy(null)
    return new Promise(res => setConferencia({ responder: v => { setConferencia(null); res(v) } }))
  }
  function porNoAmbiente(key: string, sala: string) {
    const e0 = edRef.current, id = Number(key.slice(1)), m = modelRef.current
    const vazio = { name: '', mounting: '', power: '', light: '', color: '' }
    if (key[0] === 's') commit({ ...e0, shapes: e0.shapes.map(s => (s.id === id ? { ...s, spec: { ...(s.spec ?? vazio), rooms: sala } } : s)) })
    else commit({ ...e0, cp: e0.cp.map(c => (c.id === id ? { ...c, spec: { ...(c.spec ?? guessSpec(m?.objs[c.src]?.name ?? '')), rooms: sala } } : c)) })
  }
  /** Tira de um ambiente o que a legenda conta nele. Null = não se tira pela lista (luz de estante). */
  function tirarDoAmbiente(i: Item, sala: string, keys: string[]) {
    if (keys.some(k => k[0] === 'c' && estanteDe(k) !== null)) return null
    return () => {
      const e0 = edRef.current
      if (i.kind !== 'peca') { commit(deleteKeys(e0, keys)); setSel([]); return }
      // spot/módulo: sai só ele, o perfil ou trilho fica
      const alvo = new Set(keys)
      commit({ ...e0, shapes: e0.shapes.map(s => (alvo.has('s' + s.id) ? { ...s, itens: (s.itens ?? []).filter(it => { const q = pontoEm(s.pts, it.f); return it.t !== i.block || (!s.specs?.[it.t]?.rooms && !s.spec?.rooms && roomAt(e0.shapes, q.x, q.y).trim() !== sala) }) } : s)) })
    }
  }
  function editarItens(i: Item, keys: string[]) {
    const est = keys[0][0] === 'c' ? estanteDe(keys[0]) : null
    if (est !== null) setEstanteModal(est)
    else if (i.kind === 'trilho' || i.kind === 'peca') { setTool('select'); setSel([keys[0]]); setTrilhoEsp(i.kind === 'peca' ? (i.block as TrilhoTipo) : 'trilho'); setTimeout(() => document.getElementById('painel-trilho')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60) }
    else openSpecs(keys)
  }

  // ── Ações da barra ───────────────────────────────────────────────────────
  const u2m = model?.unitToMeters ?? 1
  function actRotate(deg: number) {
    const b = unionBox(edRef.current, selRef.current); if (!b || !selRef.current.length) return
    commit(applyXf(edRef.current, selRef.current, rotAbout(deg, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2)))
  }
  // aumenta/diminui blocos selecionados (só blocos e cópias; formas desenhadas não mudam)
  /** Seleção só de formas desenhadas que dá pra redimensionar (com os preenchimentos delas). */
  function formasEscolhidas(e: Edits, keys: string[]) {
    return keys.length && keys.every(k => k[0] === 's') ? paraRedimensionar(e.shapes, keys.map(k => Number(k.slice(1)))) : null
  }
  function actScale(f: number) {
    const keys = selRef.current.filter(k => k[0] === 'c' || k[0] === 'o')
    const b = unionBox(edRef.current, keys); if (!b || !keys.length || !(f > 0)) return
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2
    commit(applyXf(edRef.current, keys, [f, 0, 0, f, cx - f * cx, cy - f * cy]))
  }
  // ── Perfil, fita e fonte ─────────────────────────────────────────────────
  const num = (v: string, d = 0) => { const n = parseFloat(v.replace(',', '.')); return isNaN(n) ? d : n }
  function openFonte(id: number, from: Edits = edRef.current) {
    from = { ...from, shapes: comQuinas(from.shapes) } // a metragem mostrada já vem com as quinas
    const s0 = from.shapes.find(x => x.id === id)
    if (!s0) return
    id = cabecaDe(s0)
    const s = from.shapes.find(x => x.id === id) ?? s0
    const total = metrosDoGrupo(from.shapes, s0, u2m)
    const fontes = from.shapes.filter(x => x.kind === 'fonte' && x.link === id)
    const sug = s.wm && fontes[0]?.watts ? dimensionarFonte(total, s.wm).sugerida : 0
    const wm = s.wm ? String(s.wm) : wmPadrao, volt = s.volt ?? voltPadrao, perfil = s.kind === 'perfil'
    let spec: Spec = { ...specOfShape(s), color: s.stroke }
    if (!s.spec) { // trecho novo
      spec = { ...spec, ...ultimoPerfil.current }
      spec = { ...spec, name: perfil ? nomeDoPerfil(spec) : nomeDaFita(spec, wm, volt), tapeModel: perfil ? nomeDaFita(spec, wm, volt) : undefined }
      spec.color = perfil ? corDoPerfil(from.shapes, id, spec.name) : s.stroke
    }
    setFonteModal({ id, wm, volt, spec, tapeColor: s.tapeColor ?? fitaCor, nomeAntes: s.spec ? spec.name : '',
      len: total.toFixed(2).replace('.', ','), lenAntes: total.toFixed(2).replace('.', ','), watts: fontes[0]?.watts && fontes[0].watts !== sug ? fontes[0].watts : 0 })
  }
  /** O mesmo modelo repete a cor; modelo novo ganha uma que ainda não está no desenho. */
  function corDoPerfil(shapes: Shape[], id: number, nome: string) {
    const igual = shapes.find(x => x.id !== id && x.kind === 'perfil' && x.spec?.name === nome)
    return igual ? igual.stroke : corLivre([...coresUsadas, ...shapes.filter(x => x.id !== id && x.kind === 'perfil').map(x => x.stroke)])
  }
  function addTape(shape: Omit<Shape, 'id'>) {
    const e0 = edRef.current
    const t = modeloTape.current
    const repetido = t && t.kind === shape.kind ? { spec: t.spec && { ...t.spec, color: shape.stroke }, wm: t.wm, volt: t.volt } : {}
    const next: Edits = { ...e0, shapes: [...e0.shapes, { ...shape, ...repetido, id: e0.next }], next: e0.next + 1 }
    commit(next); setSel(['s' + e0.next]); setDraft([])
    openFonte(e0.next, next)
  }
  /** Fita ou perfil acompanhando a curva do desenho que foi clicada. */
  /** Linha contínua do desenho que passa pelo ponto clicado. */
  function curvaEm(wx: number, wy: number): number[] | null {
    const m = modelRef.current; if (!m) return null
    const e0 = edRef.current, apagados = new Set(e0.cut), tracos: Traco[] = []
    for (let i = 0; i < m.segs.length / 4; i++) {
      const o = m.segObj[i], v = e0.ov[o]
      if (v === null || apagados.has(i) || !layerVisRef.current[m.segLayer[i]] || m.objs[o].kind === 'LIB') continue
      tracos.push(tracoNoLugar(m, i, v))
    }
    for (const s of e0.shapes) if (s.kind === 'line' && !s.soCota) for (let i = 0; i + 3 < s.pts.length; i += 2) tracos.push([s.pts[i], s.pts[i + 1], s.pts[i + 2], s.pts[i + 3]])
    let melhor = -1, dist = 10 / view.current.scale
    tracos.forEach(([ax, ay, bx, by], i) => {
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy
      const t = l2 ? Math.max(0, Math.min(1, ((wx - ax) * dx + (wy - ay) * dy) / l2)) : 0
      const d = Math.hypot(wx - ax - t * dx, wy - ay - t * dy)
      if (d < dist) { dist = d; melhor = i }
    })
    return melhor < 0 ? null : seguirCurva(tracos, melhor, 0.005 / m.unitToMeters)
  }
  /** Cota de curva: o 1º clique acende a linha, o 2º diz até onde vai. */
  function cotarCurva(wx: number, wy: number) {
    const m = modelRef.current; if (!m) return
    if (!curvaSel) {
      const pts = curvaEm(wx, wy)
      if (!pts) { setAviso('Clique em cima de uma linha do desenho.'); return }
      const q = posNaCurva(pts, wx, wy), folga = 10 / view.current.scale
      setCurvaSel({ pts, s: q.s < folga ? 0 : q.total - q.s < folga ? q.total : q.s })
      setAviso('Mova o mouse até onde quer cotar e clique. Enter cota a curva inteira.'); return
    }
    const q = posNaCurva(curvaSel.pts, wx, wy), folga = 10 / view.current.scale
    gravarCurva(trechoDaCurva(curvaSel.pts, curvaSel.s, q.s < folga ? 0 : q.total - q.s < folga ? q.total : q.s))
  }
  function gravarCurva(pts: number[]) {
    if (pts.length < 4) return
    const e0 = edRef.current
    commit({ ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'line', pts, stroke: '#f87171', fill: null, cotaC: true, soCota: true }], next: e0.next + 1 })
    setCurvaSel(null); setAviso(null); setVerCotas(true)
  }
  useEffect(() => { setCurvaSel(null) }, [tool, cotaCurva])
  function seguirNoDesenho(wx: number, wy: number) {
    const m = modelRef.current; if (!m) return
    const pts = curvaEm(wx, wy)
    if (!pts) { setAviso('Clique em cima de uma linha do desenho.'); return }
    setAviso(null)
    if (tool === 'fita') addTape({ kind: 'fita', pts, stroke: fitaCor, fill: null, cotaC: true })
    else addTape({ kind: 'perfil', pts, w: num(perfilCm, 3) / 100 / m.unitToMeters, stroke: perfilCor, tapeColor: fitaCor, fill: null, cotaC: true })
  }
  function finishTrilho() {
    const pts = draft.filter((p, i) => i === 0 || Math.hypot(p[0] - draft[i - 1][0], p[1] - draft[i - 1][1]) > 1e-6)
    setDraft([])
    if (pts.length < 2) return
    const e0 = edRef.current
    commit({ ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'trilho', pts: pts.flat(), stroke: '#1f2937', fill: null, itens: [] }], next: e0.next + 1 })
    setSel(['s' + e0.next]); setTool('select')
  }
  /** Linhas selecionadas (desenhadas aqui ou do arquivo) viram um trilho só. */
  function selecaoEmTrilho() {
    const m = modelRef.current; if (!m) return
    const e0 = edRef.current
    const linhas: number[][] = [], tiraS = new Set<number>(), ov = { ...e0.ov }
    for (const k of selRef.current) {
      const id = Number(k.slice(1))
      if (k[0] === 's') {
        const sh = e0.shapes.find(x => x.id === id)
        if (sh && (sh.kind === 'line' || sh.kind === 'fita' || sh.kind === 'trilho')) { linhas.push(sh.pts); tiraS.add(id) }
      } else if (k[0] === 'o') {
        const o = m.objs[id], xf = (e0.ov[id] ?? ID6) as M6
        if (!o || e0.ov[id] === null) continue
        let cur: number[] = []
        for (let i = o.s0; i < o.s1; i++) {
          const [ax, ay] = ap6(xf, m.segs[i * 4], m.segs[i * 4 + 1]), [bx, by] = ap6(xf, m.segs[i * 4 + 2], m.segs[i * 4 + 3])
          if (cur.length && Math.hypot(cur[cur.length - 2] - ax, cur[cur.length - 1] - ay) < 1e-9) cur.push(bx, by)
          else { if (cur.length) linhas.push(cur); cur = [ax, ay, bx, by] }
        }
        if (cur.length) linhas.push(cur)
        ov[id] = null
      }
    }
    const pts = juntarLinhas(linhas, 0.02 / m.unitToMeters)
    if (!pts) { setAviso('Selecione as linhas do trilho (Shift+clique pra pegar várias) e clique de novo.'); return }
    const itens = e0.shapes.filter(x => tiraS.has(x.id) && x.kind === 'trilho').flatMap(x => x.itens ?? [])
    commit({ ...e0, ov, shapes: [...e0.shapes.filter(x => !tiraS.has(x.id)), { id: e0.next, kind: 'trilho', pts, stroke: '#1f2937', fill: null, itens: distribuirIgual(itens) }], next: e0.next + 1 })
    setSel(['s' + e0.next]); setTool('select'); setAviso(null)
  }
  function patchTrilho(id: number, f: (it: NonNullable<Shape['itens']>) => NonNullable<Shape['itens']>) {
    const e0 = edRef.current
    commit({ ...e0, shapes: e0.shapes.map(x => (x.id === id ? { ...x, itens: f(x.itens ?? []) } : x)) })
  }
  function finishPerfil() {
    const pts = draft.filter((p, i) => i === 0 || Math.hypot(p[0] - draft[i - 1][0], p[1] - draft[i - 1][1]) > 1e-6)
    if (pts.length < 2) { setDraft([]); return }
    addTape({ kind: 'perfil', pts: porDentro(pts.flat()), w: num(perfilCm, 3) / 100 / u2m, stroke: perfilCor, tapeColor: fitaCor, fill: null })
  }
  function finishFita() {
    const pts = draft.filter((p, i) => i === 0 || Math.hypot(p[0] - draft[i - 1][0], p[1] - draft[i - 1][1]) > 1e-6)
    if (pts.length < 2) { setDraft([]); return }
    addTape({ kind: 'fita', pts: pts.flat(), stroke: fitaCor, fill: null })
  }
  // grava W/m e tensão na fita e, se pedido, cria (ou atualiza) a fonte ligada a ela
  function confirmFonte(incluir: boolean) {
    const m = fonteModal
    if (!m) return
    setFonteModal(null)
    const e0 = edRef.current
    const tape = e0.shapes.find(x => x.id === m.id)
    if (!tape) return
    const wm = num(m.wm)
    const spec = { ...m.spec, name: m.spec.name.trim() || specOfShape(tape).name }
    if (tape.kind === 'perfil' && !m.corManual && spec.name !== m.nomeAntes) spec.color = corDoPerfil(e0.shapes, m.id, spec.name)
    const { perfilModelo, fitaTipo, ip, light } = spec
    ultimoPerfil.current = { fitaTipo, ip, light } // o perfil começa só como "Perfil"
    const lm = tape.kind === 'perfil' ? larguraDoPerfil(perfilModelo) : undefined, larg = lm ? lm / u2m : undefined
    if (lm) setPerfilCm(String(Number((lm * 100).toFixed(2))))
    if (wm > 0) { setWmPadrao(m.wm); setVoltPadrao(m.volt) }
    // metragem digitada: trecho reto muda no desenho; fita com cantos guarda o valor informado
    const len = num(m.len)
    const grupo = grupoDe(e0.shapes, tape), unidos = grupo.length > 1
    const ids = new Set(grupo.map(x => x.id))
    let medida = tape
    if (!unidos && len > 0 && m.len !== m.lenAntes && Math.abs(len - tapeMeters(tape, u2m)) > 0.005) medida = tape.pts.length === 4 && !tape.vertical ? { ...setLength(tape, len / u2m), metros: undefined } : { ...tape, metros: len }
    let shapes = e0.shapes.map(x => (x.id === m.id || ids.has(x.id) ? { ...(x.id === m.id ? medida : x), wm: wm > 0 ? wm : x.wm, volt: m.volt, spec, stroke: spec.color || x.stroke, tapeColor: x.kind === 'perfil' ? m.tapeColor : x.tapeColor, w: x.kind === 'perfil' && !x.vertical && larg ? larg : x.w } : x))
    let next = e0.next
    if (m.volt === 220) shapes = shapes.filter(x => !(x.kind === 'fonte' && x.link === m.id)) // 220 V liga direto: não leva fonte
    else if (incluir && wm > 0) {
      const r = dimensionarFonte(unidos ? metrosDoGrupo(shapes, tape, u2m) : tapeMeters(medida, u2m), wm, m.watts || undefined)
      const antigas = shapes.filter(x => x.kind === 'fonte' && x.link === m.id)
      shapes = shapes.filter(x => !(x.kind === 'fonte' && x.link === m.id))
      const w = DRIVER_LARGURA / u2m
      const abaixo = tape.pts[1] - (tape.w ?? 0) / 2 - w * 0.8 // fora do perfil
      for (let i = 0; i < r.quantidade; i++) {
        const old = antigas[i]
        const base = { watts: r.potencia, volt: m.volt, text: `Fonte ${r.potencia}W ${m.volt}V`, link: m.id }
        shapes.push(old ? { ...old, ...base } : { ...base, id: next++, kind: 'fonte', pts: [tape.pts[0] + i * w * 1.2, abaixo], w, stroke: '#22d3ee', fill: null })
      }
    }
    commit({ ...e0, shapes, next })
  }
  // vários perfis viram uma fita só (ex.: canto em L): uma fonte pro total
  function unir(keys: string[]) {
    const e0 = edRef.current
    const ids = new Set(keys.filter(k => k[0] === 's').map(k => Number(k.slice(1))))
    const tapes = e0.shapes.filter(x => ids.has(x.id) && isTape(x))
    if (tapes.length < 2) return
    // quem já estava unido a algum dos escolhidos entra junto
    const grupos = new Set(tapes.map(cabecaDe))
    const todos = e0.shapes.filter(x => isTape(x) && (ids.has(x.id) || grupos.has(cabecaDe(x)))).sort((a, b) => a.id - b.id)
    const cab = todos[0], outros = new Set(todos.slice(1).map(x => x.id))
    const shapes = e0.shapes
      .filter(x => !(x.kind === 'fonte' && x.link !== undefined && outros.has(x.link)))
      .map(x => (x.id === cab.id || outros.has(x.id) ? { ...x, uniao: cab.id, wm: x.wm ?? cab.wm, volt: x.volt ?? cab.volt } : x))
    const next = { ...e0, shapes }
    commit(next); setSel(['s' + cab.id])
    openFonte(cab.id, next)
  }
  function separar(s: Shape) {
    const e0 = edRef.current, u = s.uniao
    if (u === undefined) return
    commit({ ...e0, shapes: e0.shapes.map(x => (x.uniao === u ? { ...x, uniao: undefined } : x)) })
  }
  function patchShape(id: number, fn: (s: Shape) => Shape) {
    const e0 = edRef.current
    commit({ ...e0, shapes: e0.shapes.map(x => (x.id === id ? fn(x) : x)) })
  }
  // ── Centerline e Distribuir Luz ──────────────────────────────────────────
  // trecho reto mais próximo do cursor (do arquivo, movido, copiado ou desenhado)
  function pickSegment(wx: number, wy: number, semBlocos?: Set<string>): Seg | null {
    const m = modelRef.current; if (!m) return null
    const e0 = edRef.current, tol = 8 / view.current.scale
    let best: Seg | null = null, bd = tol
    const test = (a: number, b: number, c: number, d: number) => { const dist = distSeg(wx, wy, a, b, c, d); if (dist < bd) { bd = dist; best = [a, b, c, d] } }
    const apagados = new Set(e0.cut)
    for (let i = 0; i < m.segLayer.length; i++) {
      if (!layerVis[m.segLayer[i]] || m.segObj[i] in e0.ov || m.objs[m.segObj[i]].kind === 'LIB') continue
      if (apagados.has(i)) continue
      const x1 = m.segs[i * 4], y1 = m.segs[i * 4 + 1], x2 = m.segs[i * 4 + 2], y2 = m.segs[i * 4 + 3]
      if (wx < Math.min(x1, x2) - bd || wx > Math.max(x1, x2) + bd || wy < Math.min(y1, y2) - bd || wy > Math.max(y1, y2) + bd) continue
      test(x1, y1, x2, y2)
    }
    const inst = (src: number, xf: M6) => {
      const o = m.objs[src]
      for (let i = o.s0; i < o.s1; i++) { const [a, b] = ap6(xf, m.segs[i * 4], m.segs[i * 4 + 1]), [c, d] = ap6(xf, m.segs[i * 4 + 2], m.segs[i * 4 + 3]); test(a, b, c, d) }
    }
    for (const k of Object.keys(e0.ov)) { const v = e0.ov[Number(k)]; if (v) inst(Number(k), v) }
    // pro ímã de um bloco, o desenho dos próprios blocos não conta (nem o que está sendo movido)
    for (const c of e0.cp) if (!semBlocos || (m.objs[c.src]?.kind !== 'LIB' && !semBlocos.has('c' + c.id))) inst(c.src, c.xf)
    for (const s of e0.shapes) {
      if (semBlocos?.has('s' + s.id)) continue
      const poly = s.kind === 'rect' ? s.pts : s.kind === 'perfil' ? perfilPoly(s) : null
      if (poly) for (let i = 0; i < 8; i += 2) test(poly[i], poly[i + 1], poly[(i + 2) % 8], poly[(i + 3) % 8])
      else if (s.kind === 'line' || s.kind === 'fita') for (let i = 0; i + 3 < s.pts.length; i += 2) test(s.pts[i], s.pts[i + 1], s.pts[i + 2], s.pts[i + 3])
    }
    return best
  }
  /** Cota: o que está embaixo do mouse por inteiro (barra de perfil, trecho de trilho ou a linha/parede). */
  function alvoDaCota(wx: number, wy: number): [number, number, number, number] | null {
    const m = modelRef.current; if (!m) return null
    const e0 = edRef.current, tol = 8 / view.current.scale
    for (const s of e0.shapes) {
      if ((s.kind !== 'perfil' && s.kind !== 'trilho') || s.vertical) continue
      const p = s.kind === 'perfil' ? eixoComQuinas(s) : s.pts, meia = s.kind === 'perfil' ? (s.w ?? 0) / 2 : 0
      for (let i = 0; i + 3 < p.length; i += 2) {
        if (distSeg(wx, wy, p[i], p[i + 1], p[i + 2], p[i + 3]) > meia + tol) continue
        // em L numa linha só, o trecho vai até a face de fora de cada canto
        const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) || 1, ux = (p[i + 2] - p[i]) / l, uy = (p[i + 3] - p[i + 1]) / l
        const a = i > 0 ? meia : 0, b = i + 4 < p.length ? meia : 0
        return [p[i] - ux * a, p[i + 1] - uy * a, p[i + 2] + ux * b, p[i + 3] + uy * b]
      }
    }
    const hit = pickSegment(wx, wy); if (!hit) return null
    const tracos: [number, number, number, number][] = []
    cadaTraco(q => tracos.push(q))
    return trechoInteiro(hit, tracos, 0.005 / m.unitToMeters)
  }
  // cálculo atual da distribuição (usado na pré-visualização e ao aplicar)
  function planoDistribuir() {
    if (dist.pts.length < 3) return null
    const [p1, p2, lado] = dist.pts
    const r = distribuirLuz({ p1, p2, lado, afastamento: num(distAfast) / 100 / u2m, quantidade: num(distQtd), distCota: num(distCota, 20) / 100 / u2m })
    return r && !distComCota ? { ...r, cotas: [] } : r
  }
  function inverterLado() {
    setDist(d => {
      const [p1, p2, lado] = d.pts
      const dx = p2[0] - p1[0], dy = p2[1] - p1[1], l2 = dx * dx + dy * dy || 1
      const t = ((lado[0] - p1[0]) * dx + (lado[1] - p1[1]) * dy) / l2
      const fx = p1[0] + t * dx, fy = p1[1] + t * dy
      return { ...d, pts: [p1, p2, [2 * fx - lado[0], 2 * fy - lado[1]]] }
    })
  }
  // copia a luminária modelo pra cada centro e cria as cotas (a modelo original continua onde está)
  function aplicarDistribuir(modelos: string[]) {
    const plano = planoDistribuir()
    if (!plano) { setAviso('Confira a quantidade (pelo menos 1).'); return }
    const e0 = edRef.current
    const bb = unionBox(e0, modelos)
    if (!bb) return
    const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2
    let acc = e0
    const novos: string[] = []
    for (const [x, y] of plano.centros) {
      const r = cloneItems(e0, modelos, [1, 0, 0, 1, x - cx, y - cy], acc)
      acc = r.ed; novos.push(...r.keys)
    }
    let next = acc.next
    const dims = [...acc.dims, ...plano.cotas.map(c => ({ ...c, id: next++ }))]
    commit({ ...acc, dims, next })
    setTool('select'); setSel(novos)
    setAviso(`Distribuídas ${plano.centros.length}: ${fmtM(plano.passo * u2m)} entre elas, ${fmtM((plano.passo * u2m) / 2)} nas pontas.`)
  }
  // ── Pedaço de um bloco: apaga ou vira linhas soltas ───────────────────────
  function usarRecorte(separar: boolean) {
    const m = modelRef.current; if (!m || !recorte) return
    const e0 = edRef.current
    let next = e0.next
    const novas: Shape[] = []
    if (separar) for (const i of recorte) {
      const stroke = (m.segCol[i] ? m.palette[m.segCol[i]] : m.layers[m.segLayer[i]].color) || '#e5e7eb'
      const [x1, y1, x2, y2] = tracoNoLugar(m, i, e0.ov[m.segObj[i]])
      const u = novas[novas.length - 1] // traços emendados viram uma linha só
      if (u && u.stroke === stroke && Math.hypot(u.pts[u.pts.length - 2] - x1, u.pts[u.pts.length - 1] - y1) < 1e-9) u.pts.push(x2, y2)
      else novas.push({ id: next++, kind: 'line', stroke, fill: null, pts: [x1, y1, x2, y2] })
    }
    commit({ ...e0, cut: [...(e0.cut ?? []), ...recorte], shapes: [...e0.shapes, ...novas], next })
    setSel(separar ? [...selRef.current, ...novas.map(s => 's' + s.id)] : selRef.current)
    setRecorte(null)
  }
  useEffect(() => { setRecorte(null) }, [tool, model])

  // ── Offset (paralela) ─────────────────────────────────────────────────────
  function offset(wx: number, wy: number) {
    const m = modelRef.current; if (!m) return
    const e0 = edRef.current
    if (!offsetAlvo) { // 1º clique: escolhe a linha
      const tol = 8 / view.current.scale
      let bd = tol, achado = null as LinhaOffset | null
      for (const s of e0.shapes) if (s.kind === 'circle') { const d = Math.abs(Math.hypot(wx - s.pts[0], wy - s.pts[1]) - s.pts[2]); if (d < bd) { bd = d; achado = { pts: s.pts, fechada: true, circulo: true, stroke: s.stroke, dash: s.dash } } }
      cadaTraco((q, alvo, k) => {
        const d = distSeg(wx, wy, q[0], q[1], q[2], q[3]); if (d >= bd) return
        bd = d
        const s = alvo?.t === 's' ? e0.shapes.find(x => x.id === alvo.id) : undefined
        if (s) achado = { pts: s.pts, fechada: s.kind === 'rect', stroke: s.stroke, dash: s.dash, estilo: s.estilo } // desenhada aqui: copia a linha toda
        else {
          const i = alvo && alvo.t !== 's' ? m.objs[alvo.obj].s0 + k : -1
          achado = { pts: [...q], fechada: false, stroke: i >= 0 ? (m.segCol[i] ? m.palette[m.segCol[i]] : m.layers[m.segLayer[i]].color) : '#e5e7eb' }
        }
      })
      if (!achado) { setAviso('Clique em cima da linha que você quer copiar.'); return }
      setOffsetAlvo(achado); setAviso(null)
      return
    }
    const d = num(offsetTxt, NaN) / m.unitToMeters
    if (!(d > 0)) { setAviso('Digite a distância do offset (em metros).'); return }
    const a = offsetAlvo
    let nova: Shape
    if (a.circulo) {
      const r = a.pts[2] + (Math.hypot(wx - a.pts[0], wy - a.pts[1]) > a.pts[2] ? d : -d)
      if (r <= 0) { setAviso('A distância é maior que o raio do círculo.'); return }
      nova = { id: e0.next, kind: 'circle', stroke: a.stroke, fill: null, dash: a.dash, estilo: a.estilo, pts: [a.pts[0], a.pts[1], r] }
    } else {
      const pts = paralela(a.pts, a.fechada, d, ladoDoClique(a.pts, a.fechada, wx, wy))
      if (pts.length < 4) { setAviso('Não deu pra fazer o offset dessa linha.'); setOffsetAlvo(null); return }
      nova = { id: e0.next, kind: a.fechada ? 'rect' : 'line', stroke: a.stroke, fill: null, dash: a.dash, estilo: a.estilo, pts }
    }
    commit({ ...e0, shapes: [...e0.shapes, nova], next: e0.next + 1 })
    setOffsetAlvo(null)
  }
  useEffect(() => { setOffsetAlvo(null) }, [tool])

  // ── Fillet (completar canto) ─────────────────────────────────────────────
  function tracoEm(wx: number, wy: number): TracoFillet | null {
    let bd = 8 / view.current.scale, achado = null as TracoFillet | null
    cadaTraco((q, alvo, k) => {
      if (!alvo) return
      const d = distSeg(wx, wy, q[0], q[1], q[2], q[3]); if (d < bd) { bd = d; achado = { q: [...q] as Seg4, alvo, k, clique: [wx, wy] } }
    })
    return achado
  }
  /** Clique em cima de um canto: arredonda só ele (formas desenhadas e móveis retangulares). */
  function arredondarEm(wx: number, wy: number): boolean {
    const m = modelRef.current!, e0 = edRef.current, tol = 10 / view.current.scale, raio = num(filletR, 0) / m.unitToMeters
    for (const c of [...e0.cp].reverse()) {
      const o = m.objs[c.src], lido = o ? lerMovel(o.name) : null
      if (!lido?.tipo.cantos) continue
      const [x0, y0, x1, y1] = o.bbox, atual = lido.v.c ?? [0, 0, 0, 0]
      const i = [[x0, y1], [x1, y1], [x1, y0], [x0, y0]].findIndex(([x, y], k) => { const [px, py] = ap6(c.xf, x, y); return Math.hypot(px - wx, py - wy) <= tol + (atual[k] ?? 0) / 100 / m.unitToMeters * 0.5 })
      if (i < 0) continue
      const cantos = atual.map((r, k) => (k === i ? Math.round(raio * m.unitToMeters * 100) : r))
      trocarMovel([c.id], blocoMovel(lido.tipo, { ...lido.v, c: cantos }))
      setAviso(raio > 0 ? 'Canto arredondado.' : 'Canto reto de novo.'); return true
    }
    for (const sh of [...e0.shapes].reverse()) {
      if (sh.kind !== 'rect' && sh.kind !== 'line') continue
      let i = -1
      for (let k = 0; k < sh.pts.length; k += 2) if (Math.hypot(sh.pts[k] - wx, sh.pts[k + 1] - wy) <= tol) { i = k / 2; break }
      if (i < 0) continue
      const pts = arredondarCanto(sh.pts, sh.kind === 'rect', i, raio)
      if (!pts) { // ponta solta ou canto entre duas linhas: segue o fillet de duas linhas
        if (sh.kind === 'rect') { setAviso(raio > 0 ? 'Não coube: diminua o raio.' : 'Digite o raio (no quadro acima) pra arredondar o canto.'); return true }
        continue
      }
      commit({ ...e0, shapes: e0.shapes.map(x => (x.id === sh.id ? { ...x, pts } : x)) })
      setAviso('Canto arredondado.'); return true
    }
    return false
  }
  function filetar(wx: number, wy: number) {
    const m = modelRef.current; if (!m) return
    const b = tracoEm(wx, wy)
    if (!b) { setAviso('Clique em cima da linha.'); return }
    const a = filletA
    if (!a && arredondarEm(wx, wy)) return
    if (!a) { setFilletA(b); setAviso(null); return }
    const raio = num(filletR, 0) / m.unitToMeters
    const f = fillet(a.q, a.clique, b.q, b.clique, raio > 0 ? raio : 0)
    if (!f) { setAviso(raio > 0 ? 'Não coube: diminua o raio ou escolha linhas que não sejam paralelas.' : 'Essas linhas são paralelas: escolha duas que se cruzem.'); setFilletA(null); return }
    let e1: Edits = edRef.current
    let cor = '#e5e7eb', ok = true
    const corDe = (t: TracoFillet) => {
      if (t.alvo.t === 's') return e1.shapes.find(x => x.id === (t.alvo as { id: number }).id)?.stroke ?? cor
      const i = m.objs[t.alvo.obj].s0 + t.k
      return (m.segCol[i] ? m.palette[m.segCol[i]] : m.layers[m.segLayer[i]].color) || cor
    }
    const aplicar = (t: TracoFillet, aj: Ajuste) => {
      cor = corDe(t)
      if (t.alvo.t === 's') { // linha ou retângulo desenhado aqui
        const id = t.alvo.id, sh = e1.shapes.find(x => x.id === id)
        if (!sh) { ok = false; return }
        const pts = sh.kind === 'rect' ? [...sh.pts, sh.pts[0], sh.pts[1]] : sh.pts
        const [p, resto] = ajustarPolilinha(pts, t.k, aj)
        const shapes = e1.shapes.map(x => (x.id === id ? { ...x, kind: 'line' as const, pts: p, fill: null } : x))
        if (resto) shapes.push({ ...sh, id: e1.next, kind: 'line', pts: resto, fill: null })
        e1 = { ...e1, shapes, next: resto ? e1.next + 1 : e1.next }
      } else if (t.alvo.t === 'o') { // linha do arquivo: some o traço antigo e entra o ajustado
        const i = m.objs[t.alvo.obj].s0 + t.k
        e1 = { ...e1, cut: [...(e1.cut ?? []), i], shapes: [...e1.shapes, { id: e1.next, kind: 'line', stroke: cor, fill: null, pts: [...aj.seg] }], next: e1.next + 1 }
      } else { // cópia: o traço dela não muda, só ganha o complemento até o canto
        const p = aj.ponta * 2
        e1 = { ...e1, shapes: [...e1.shapes, { id: e1.next, kind: 'line', stroke: cor, fill: null, pts: [t.q[p], t.q[p + 1], aj.seg[p], aj.seg[p + 1]] }], next: e1.next + 1 }
      }
    }
    const mesmaLinha = a.alvo.t === 's' && b.alvo.t === 's' && a.alvo.id === b.alvo.id
    if (mesmaLinha && a.k === b.k) { setAviso('Clique em duas linhas diferentes.'); return }
    // na mesma polilinha, ajusta primeiro o trecho do fim pra não mudar a contagem do outro
    const pares: [TracoFillet, Ajuste][] = [[a, f.a], [b, f.b]]
    if (mesmaLinha && a.k < b.k) pares.reverse()
    for (const [t, aj] of pares) aplicar(t, aj)
    if (f.arco) e1 = { ...e1, shapes: [...e1.shapes, { id: e1.next, kind: 'line', stroke: cor, fill: null, pts: f.arco }], next: e1.next + 1 }
    if (ok) commit(e1)
    setFilletA(null); setAviso(null)
  }
  useEffect(() => { setFilletA(null) }, [tool, model])

  // ── Aparar (trim) ────────────────────────────────────────────────────────
  type Alvo = { t: 's'; id: number } | { t: 'o'; obj: number } | { t: 'c'; id: number; obj: number } | null
  // percorre tudo o que aparece na tela, já no lugar; `alvo` = de quem é o traço (null = só corta)
  function cadaTraco(cb: (q: Seg4, alvo: Alvo, k: number) => void) {
    const m = modelRef.current!, e0 = edRef.current
    for (let i = 0; i < m.segLayer.length; i++) {
      const o = m.segObj[i]
      if (!layerVis[m.segLayer[i]] || o in e0.ov || m.objs[o].kind === 'LIB' || e0.cut?.includes(i)) continue
      cb([m.segs[i * 4], m.segs[i * 4 + 1], m.segs[i * 4 + 2], m.segs[i * 4 + 3]], { t: 'o', obj: o }, i - m.objs[o].s0)
    }
    const inst = (obj: number, xf: M6, alvo: Alvo) => {
      const o = m.objs[obj]; if (!o || !layerVis[o.layer]) return
      for (let i = o.s0; i < o.s1; i++) { if (e0.cut?.includes(i)) continue; const [a, b] = ap6(xf, m.segs[i * 4], m.segs[i * 4 + 1]), [c, d] = ap6(xf, m.segs[i * 4 + 2], m.segs[i * 4 + 3]); cb([a, b, c, d], alvo, i - o.s0) }
    }
    for (const k of Object.keys(e0.ov)) { const v = e0.ov[Number(k)]; if (v) inst(Number(k), v, m.objs[Number(k)].kind === 'LIB' ? null : { t: 'o', obj: Number(k) }) }
    for (const c of e0.cp) inst(c.src, c.xf, m.objs[c.src]?.kind === 'LIB' ? null : { t: 'c', id: c.id, obj: c.src })
    for (const sh of e0.shapes) {
      const pts = sh.kind === 'rect' ? [...sh.pts, sh.pts[0], sh.pts[1]] : sh.kind === 'ambiente' ? [...sh.pts, sh.pts[0], sh.pts[1]] : sh.kind === 'line' || sh.kind === 'fita' ? sh.pts : null
      if (!pts || sh.facho45 || sh.soCota) continue
      const alvo: Alvo = sh.kind === 'line' || sh.kind === 'rect' ? { t: 's', id: sh.id } : null
      for (let i = 0; i + 3 < pts.length; i += 2) cb([pts[i], pts[i + 1], pts[i + 2], pts[i + 3]], alvo, i / 2)
    }
  }
  // ── Cotar luminárias ─────────────────────────────────────────────────────
  const luminariasDe = (e0: Edits) => { const m = modelRef.current; return m ? e0.cp.filter(c => m.objs[c.src]?.kind === 'LIB' && !ehMovel(m.objs[c.src].name)) : [] }
  /** Cotas que aparecem na tela (sem as das luminárias, quando estão escondidas). */
  function dimsNaTela(e: Edits) {
    if (!verCotas) return []
    if (verCotasLuz) return e.dims
    const tol = 0.05 / (modelRef.current?.unitToMeters ?? 1), centros = luminariasDe(e).map(c => centroDoBloco(c.src, c.xf))
    return e.dims.filter(d => !temCota([d.ax, d.ay], centros.map((c, id) => ({ id, ax: c[0], ay: c[1], bx: c[0], by: c[1], off: 0 })), tol))
  }
  /** modo: 'selecionadas' (só as marcadas), 'sem' (todas que ainda não têm cota) ou 'tirar' (tira as cotas das marcadas). */
  function cotarLuminarias(modo: 'selecionadas' | 'sem' | 'tirar') {
    const m = modelRef.current; if (!m) return
    const e0 = edRef.current, u = m.unitToMeters, tolC = 0.05 / u
    const marcadas = new Set(selRef.current.filter(k => k[0] === 'c').map(k => Number(k.slice(1))))
    const todas = luminariasDe(e0), centro = (c: Cp) => centroDoBloco(c.src, c.xf)
    if (modo === 'tirar') {
      const alvo = todas.filter(c => marcadas.has(c.id)).map(centro)
      if (!alvo.length) { setAviso('Selecione as luminárias que perdem a cota.'); return }
      const dims = e0.dims.filter(d => !alvo.some(c => Math.hypot(d.ax - c[0], d.ay - c[1]) <= tolC || Math.hypot(d.bx - c[0], d.by - c[1]) <= tolC))
      commit({ ...e0, dims }); setAviso(`${e0.dims.length - dims.length} cota(s) de luminária retirada(s).`); return
    }
    // nas selecionadas, cotar de novo troca as cotas antigas
    const alvo = todas.filter(c => (modo === 'sem' ? !temCota(centro(c), e0.dims, tolC) : marcadas.has(c.id)))
    if (!alvo.length) { setAviso(modo === 'sem' ? 'Todas as luminárias já têm cota.' : 'Selecione as luminárias que quer cotar.'); return }
    // com o ambiente marcado, mede até as paredes dele; só sem ambiente vale o traço mais próximo do desenho
    const segs: SegCota[] = [], minLen = 0.4 / u
    cadaTraco((q, alvoT) => {
      if (Math.hypot(q[2] - q[0], q[3] - q[1]) < minLen) return
      if (alvoT?.t === 's' && e0.shapes.find(x => x.id === alvoT.id)?.dash) return // linha guia não é parede
      segs.push(q)
    })
    const salas = e0.shapes.filter(isRoom)
    const antigas = modo === 'selecionadas' ? alvo.map(centro) : []
    const ficam = e0.dims.filter(d => !antigas.some(c => Math.hypot(d.ax - c[0], d.ay - c[1]) <= tolC))
    let next = e0.next, sem = 0, semSala = 0
    const novas: Dim[] = []
    for (const c of alvo) {
      const naSala = cotasNoAmbiente(centro(c), salas, 0.02 / u)
      if (!naSala) semSala++
      const ds = naSala ?? cotasDaLuminaria(centro(c), segs, 0.02 / u)
      if (!ds.length) { sem++; continue }
      for (const d of ds) novas.push({ ...d, id: next++ })
    }
    if (!novas.length) { setAviso('Não achei parede por perto dessas luminárias.'); return }
    setVerCotasLuz(true); setVerCotas(true)
    commit({ ...e0, dims: [...ficam, ...novas], next })
    setAviso(`${novas.length} cota(s) em ${alvo.length - sem} luminária(s).${semSala ? ` ${semSala} fora de ambiente marcado: confira, a cota foi até o traço mais próximo.` : ''}${sem ? ` ${sem} sem parede por perto.` : ''}`)
  }
  function aparar(wx: number, wy: number, inteira = false) {
    const m = modelRef.current; if (!m) return
    const e0 = edRef.current, tol = 8 / view.current.scale
    let hit: { q: Seg4; alvo: Alvo; k: number } | null = null, bd = tol
    cadaTraco((q, alvo, k) => {
      if (!alvo) return
      if (wx < Math.min(q[0], q[2]) - bd || wx > Math.max(q[0], q[2]) + bd || wy < Math.min(q[1], q[3]) - bd || wy > Math.max(q[1], q[3]) + bd) return
      const d = distSeg(wx, wy, q[0], q[1], q[2], q[3]); if (d < bd) { bd = d; hit = { q, alvo, k } }
    })
    if (!hit) { setAviso('Clique em cima do pedaço de linha que deve sumir.'); return }
    const h: { q: Seg4; alvo: NonNullable<Alvo>; k: number } = hit
    const q = h.q, L2 = (q[2] - q[0]) ** 2 + (q[3] - q[1]) ** 2
    const tc = Math.max(0, Math.min(1, ((wx - q[0]) * (q[2] - q[0]) + (wy - q[1]) * (q[3] - q[1])) / (L2 || 1)))
    const ts: number[] = []
    cadaTraco((r, alvo, k) => {
      if (alvo && h.alvo.t === alvo.t && k === h.k && ('id' in alvo ? alvo.id === (h.alvo as any).id : alvo.obj === (h.alvo as any).obj)) return
      if (Math.max(r[0], r[2]) < Math.min(q[0], q[2]) || Math.min(r[0], r[2]) > Math.max(q[0], q[2]) || Math.max(r[1], r[3]) < Math.min(q[1], q[3]) || Math.min(r[1], r[3]) > Math.max(q[1], q[3])) return
      const t = cruzamento(q, r); if (t !== null) ts.push(t)
    })
    const [lo, hi] = inteira ? [0, 1] : trechoAparar(ts, tc)
    // linha que veio no arquivo: some só o traço clicado; o resto do bloco (textos, preenchimentos) fica como está
    if (h.alvo.t === 'o') {
      const i = m.objs[h.alvo.obj].s0 + h.k
      const cor = (m.segCol[i] ? m.palette[m.segCol[i]] : m.layers[m.segLayer[i]].color) || '#e5e7eb'
      const em = (t: number) => [q[0] + (q[2] - q[0]) * t, q[1] + (q[3] - q[1]) * t]
      let next = e0.next
      const novas: Shape[] = []
      if (lo > 1e-9) novas.push({ id: next++, kind: 'line', stroke: cor, fill: null, pts: [q[0], q[1], ...em(lo)] })
      if (hi < 1 - 1e-9) novas.push({ id: next++, kind: 'line', stroke: cor, fill: null, pts: [...em(hi), q[2], q[3]] })
      commit({ ...e0, cut: [...(e0.cut ?? []), i], shapes: [...e0.shapes, ...novas], next })
      setAviso(null)
      return
    }
    // traços do dono, já no lugar, trocando o clicado pelo que sobra dele
    const dono: Seg4[] = []
    let cor = '#e5e7eb'; let base: Shape | null = null
    if (h.alvo.t === 's') {
      const sh = e0.shapes.find(x => x.id === (h.alvo as any).id)!; base = sh; cor = sh.stroke
      const pts = sh.kind === 'rect' ? [...sh.pts, sh.pts[0], sh.pts[1]] : sh.pts
      for (let i = 0; i + 3 < pts.length; i += 2) dono.push([pts[i], pts[i + 1], pts[i + 2], pts[i + 3]])
    } else {
      const ob = m.objs[h.alvo.obj]
      if (ob.t1 > ob.t0 || ob.f1 > ob.f0) { setAviso('Essa é uma cópia com texto ou preenchimento: apague a cópia inteira (selecione e Delete).'); return }
      const xf: M6 = e0.cp.find(c => c.id === (h.alvo as any).id)!.xf
      const i0 = ob.s0
      cor = m.segCol[i0] ? m.palette[m.segCol[i0]] : m.layers[m.segLayer[i0]].color
      for (let i = ob.s0; i < ob.s1; i++) {
        let a: [number, number] = [m.segs[i * 4], m.segs[i * 4 + 1]], b: [number, number] = [m.segs[i * 4 + 2], m.segs[i * 4 + 3]]
        a = ap6(xf, a[0], a[1]); b = ap6(xf, b[0], b[1])
        dono.push([a[0], a[1], b[0], b[1]])
      }
    }
    const em = (t: number) => [q[0] + (q[2] - q[0]) * t, q[1] + (q[3] - q[1]) * t]
    const pedacos: Seg4[] = []
    if (lo > 1e-9) pedacos.push([q[0], q[1], ...em(lo)] as Seg4)
    if (hi < 1 - 1e-9) pedacos.push([...em(hi), q[2], q[3]] as Seg4)
    const resto = [...dono.slice(0, h.k), ...pedacos, ...dono.slice(h.k + 1)]
    // junta de novo em polilinhas onde as pontas se encostam
    const eps = 1e-6 * (Math.sqrt(L2) || 1)
    const cadeias: number[][] = []
    for (const r of resto) {
      const c = cadeias[cadeias.length - 1]
      if (c && Math.abs(c[c.length - 2] - r[0]) < eps && Math.abs(c[c.length - 1] - r[1]) < eps) c.push(r[2], r[3]); else cadeias.push([...r])
    }
    let next = e0.next
    const novas: Shape[] = cadeias.map(pts => ({ ...(base && base.kind === 'line' ? base : { stroke: cor, fill: null, dash: base?.dash }), id: next++, kind: 'line' as const, pts, fill: null }))
    const shapes = e0.shapes.filter(x => !(h.alvo.t === 's' && x.id === (h.alvo as any).id))
    let cp = e0.cp
    if (h.alvo.t === 'c') cp = cp.filter(c => c.id !== (h.alvo as any).id)
    commit({ ...e0, cp, shapes: [...shapes, ...novas], next })
    setAviso(null)
  }
  const modelaveis = (keys: string[]) => keys.filter(k => k[0] === 'o' || k[0] === 'c')
  // ── PDF ──────────────────────────────────────────────────────────────────
  // caixas de tudo que aparece, pra aparar o vazio em volta da área marcada
  function* caixasDoDesenho(): Generator<[number, number, number, number]> {
    const m = modelRef.current; if (!m) return
    const e0 = edRef.current
    const apagados = new Set(e0.cut)
    for (let i = 0; i < m.segLayer.length; i++) {
      if (!layerVis[m.segLayer[i]] || m.segObj[i] in e0.ov || m.objs[m.segObj[i]].kind === 'LIB') continue
      if (apagados.has(i)) continue
      const x1 = m.segs[i * 4], y1 = m.segs[i * 4 + 1], x2 = m.segs[i * 4 + 2], y2 = m.segs[i * 4 + 3]
      yield [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]
    }
    const chaves = [...Object.keys(e0.ov).map(k => 'o' + k), ...e0.cp.map(c => 'c' + c.id), ...dimsNaTela(e0).map(d => 'd' + d.id),
      ...e0.shapes.filter(x => !(x.kind === 'legenda' && plotRef.current.legenda)).map(x => 's' + x.id)]
    for (const k of chaves) { const bb = bboxOf(e0, k); if (bb) yield bb }
  }
  /** Legenda de uma folha: com "só o recorte", conta apenas o que está dentro da área; sem fontes, tira as fontes. */
  function itensDaFolha(fo: Folha): Item[] {
    const m = modelRef.current; if (!m) return []
    const lista = fo.legendaCorte ? collectItems(m, recortarEdits(edRef.current, m, fo.area), m.unitToMeters) : items
    const l2 = fo.soFontes ? lista.filter(i => i.kind === 'fonte' || i.kind === 'perfil' || i.kind === 'fita') : fo.semFontes ? lista.filter(i => i.kind !== 'fonte') : lista
    return plotRef.current.semMetragem ? semMetragem(l2) : l2
  }
  async function montarPdf(opt: { areaReserva?: [number, number, number, number]; semResumo?: boolean } = {}): Promise<Uint8Array | null> {
    const m = modelRef.current, area = plotRef.current.area ?? opt.areaReserva
    if (!m || !area) return null
    const logo = await fetch('/cad/carimbo-logo.png').then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null)
    const fontes = await fontesPoppins()
    // desenha com uma vista própria e devolve a vista da tela em seguida (tudo síncrono)
    const comVista = (v: { cx: number; cy: number; scale: number }, fn: () => void) => { const tela = view.current; view.current = v; try { fn() } finally { view.current = tela } }
    return buildPlotPdf({
      info: opt.semResumo ? { ...plotRef.current, resumo: false } : plotRef.current, area, unitToMeters: m.unitToMeters, items: plotRef.current.semMetragem ? semMetragem(items) : items, logo, fontes, itensDaFolha, temCotas: edRef.current.dims.length > 0,
      // cada folha diz se leva fontes e cotas; a tela volta ao normal depois
      drawPlan: (ctx, v, w, h, giro, folha) => {
        const { soFontes, semFontes, semCotas, legenda = true, ambientes = true, luz: comLuz = false, rotulos = false, cores = 'ajustadas' } = folha
        plotOverride.current = { soFontes: !!soFontes, semFontes: !!semFontes, semCotas: !!semCotas, legenda, ambientes, luz: comLuz, rotulos, cores }
        try { comVista(v, () => paint({ ctx, w, h, giro })) } finally { plotOverride.current = null }
      },
      drawSymbol: (ctx, item, x, y, w, h) => comVista({ cx: 0, cy: 0, scale: 1 }, () => paint({ ctx, w: 0, h: 0, symbol: { item, x, y, w, h } })),
    })
  }
  // ── apresentação ao cliente: uma página por ambiente, com planta numerada e fotos ──
  // veredito do cálculo de cada ambiente (guardado por versão do desenho: o cálculo é pesado)
  const avaliacoes = useRef(new WeakMap<object, Map<number, AmbienteApres['avaliacao'] | null>>())
  function avaliacaoDoAmbiente(r: Shape, t0: number): AmbienteApres['avaliacao'] | undefined {
    const e0 = edRef.current
    let mp = avaliacoes.current.get(e0); if (!mp) { mp = new Map(); avaliacoes.current.set(e0, mp) }
    if (!mp.has(r.id)) {
      if (performance.now() - t0 > 3000) return undefined // limite: não trava a tela; os que faltam saem sem card e entram na próxima
      let v: AmbienteApres['avaliacao'] | null = null
      try {
        const par: CalcAmb = { ...CALC_PADRAO, ...(r.calc ?? {}) }, res0 = calcularAmbiente(r, par, false)
        // o mesmo número do laboratório: com a luz refletida (radiosidade), não só a estimativa rápida
        let res = res0
        if (res0 && res0.m.pecas) { try { res = { ...res0, m: resolver(res0.fontes.poly, res0.fontes.pontos, res0.fontes.lineares, par, { abertas: r.abertas }).m } } catch { res = res0 } }
        if (res && res.m.pecas) {
          const d = diagnostico(res.m, par)[0], i = d.texto.indexOf(':')
          const f1 = (n: number, c = 0) => n.toFixed(c).replace('.', ',')
          v = { nivel: d.nivel, titulo: i > 0 ? d.texto.slice(0, i) : 'Iluminação', texto: (i > 0 ? d.texto.slice(i + 1) : d.texto).trim(),
            metricas: [{ rotulo: 'Iluminância média', valor: `${f1(res.m.em)} lx` }, { rotulo: 'Meta', valor: `${f1(par.meta)} lx` }, { rotulo: 'Uniformidade (U0)', valor: f1(res.m.u0, 2) }, { rotulo: 'Potência por m²', valor: `${f1(res.m.wm2, 1)} W/m²` }] }
        }
      } catch { v = null }
      mp.set(r.id, v)
    }
    return mp.get(r.id) ?? undefined
  }
  function dadosApresentacao(a0?: { imgAmb?: Record<string, string>; imgProd?: Record<string, string>; marcasImg?: Record<string, { n: number; fx: number; fy: number }[]>; ocultos?: string[]; nomes?: Record<string, string>; semLuz?: string[]; luzSep?: string[]; semProdutos?: string[]; vistas?: Record<string, Vista[]>; semMetragem?: boolean; mostrarCard?: boolean; semAvaliacao?: boolean } | null): AmbienteApres[] {
    const m = modelRef.current; if (!m) return []
    const t0 = performance.now(), e0 = edRef.current, ocs: { key: string; x: number; y: number }[] = []
    const lista0 = collectItems(m, e0, m.unitToMeters, ocs), lista = a0?.semMetragem ? semMetragem(lista0) : lista0
    const inteiro = inteiroRef.current, regiao = inteiro && !e0.shapes.some(isRoom) ? computeRegions(m)[0] : null
    if (inteiro && regiao) { // vista ou corte sem ambiente marcado: o desenho todo numa página
      const todos = lista.filter(i => !a0?.ocultos?.includes(i.key)), num = new Map(todos.map((i, k) => [i.key, k + 1]))
      return [{
        nome: inteiro, areaM2: 0, caixa: [regiao.x0, regiao.y0, regiao.x1, regiao.y1] as [number, number, number, number], vistas: vistasSalvas(a0, inteiro),
        produtos: todos.map(i => ({ item: a0?.imgProd?.[i.key] ? { ...i, produto: { source: '', ref: '', nome: '', ...i.produto, foto: a0.imgProd[i.key] } } : i, qtd: i.qty, metros: i.meters, titulo: a0?.nomes?.[i.key] })),
        marcas: ocs.filter(o => num.has(o.key)).map(o => ({ n: num.get(o.key)!, x: o.x, y: o.y })),
        imagem: a0?.imgAmb?.[inteiro], marcasImagem: a0?.marcasImg?.[inteiro],
      }]
    }
    return e0.shapes.filter(isRoom).map(r => {
      const dentro = ocs.filter(o => pointInPoly(r.pts, o.x, o.y))
      const chaves = lista.filter(i => dentro.some(o => o.key === i.key) && !a0?.ocultos?.includes(i.key))
      const num = new Map(chaves.map((i, k) => [i.key, k + 1]))
      const xs = r.pts.filter((_, i) => i % 2 === 0), ys = r.pts.filter((_, i) => i % 2 === 1)
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mg = Math.max(x1 - x0, y1 - y0) * 0.1
      return {
        nome: r.text || 'Ambiente', areaM2: polyArea(r.pts) * m.unitToMeters ** 2, caixa: [x0 - mg, y0 - mg, x1 + mg, y1 + mg] as [number, number, number, number],
        vistas: vistasSalvas(a0, r.text || 'Ambiente'), avaliacao: chaves.length > 0 && !!a0?.mostrarCard && !a0?.semAvaliacao && vistasSalvas(a0, r.text || 'Ambiente').some(v => v.luz) ? avaliacaoDoAmbiente(r, t0) : undefined, imagem: a0?.imgAmb?.[r.text || 'Ambiente'] ?? null, marcasImagem: a0?.marcasImg?.[r.text || 'Ambiente'],
        produtos: chaves.map(i => ({ item: a0?.imgProd?.[i.key] ? { ...i, produto: { source: '', ref: '', nome: '', ...i.produto, foto: a0.imgProd[i.key] } } : i, qtd: i.porAmbiente[r.text ?? '']?.qty ?? dentro.filter(o => o.key === i.key).length, metros: i.porAmbiente[r.text ?? '']?.meters ?? 0, titulo: a0?.nomes?.[i.key] })),
        marcas: dentro.filter(o => num.has(o.key)).map(o => ({ n: num.get(o.key)!, x: o.x, y: o.y })),
      }
    }).filter(a => a.produtos.length)
  }
  const fotosCache = useRef(new Map<string, { bytes: Uint8Array; tipo: 'jpg' } | null>())
  async function fotoComoJpeg(url: string) {
    if (fotosCache.current.has(url)) return fotosCache.current.get(url)!
    const r = await fotoComoJpegSemCache(url); fotosCache.current.set(url, r); return r
  }
  async function fotoComoJpegSemCache(url: string) {
    try {
      // imagem escolhida pela pessoa já vem em JPEG no tamanho certo: usa sem reduzir
      if (url.startsWith('data:image/jpeg;base64,')) return { bytes: Uint8Array.from(atob(url.slice(23)), c => c.charCodeAt(0)), tipo: 'jpg' as const }
      const bmp = await createImageBitmap(await (await fetch(url)).blob())
      const k = Math.min(1, 520 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas')
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k)
      const c = cv.getContext('2d')!; c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(bmp, 0, 0, cv.width, cv.height)
      const b = await new Promise<Blob | null>(ok => cv.toBlob(ok, 'image/jpeg', 0.85))
      return b ? { bytes: new Uint8Array(await b.arrayBuffer()), tipo: 'jpg' as const } : null
    } catch { return null }
  }
  // ── apresentação salva no desenho: imagens vão pro Storage, o resto num JSON ──
  const apresAssets = useRef<Promise<{ logoAzul: ArrayBuffer | null; logoBranca: ArrayBuffer | null; fontes: { regular: ArrayBuffer; medium: ArrayBuffer; semibold: ArrayBuffer } | null; fontesSite: { thin: ArrayBuffer; thinItalic: ArrayBuffer; light: ArrayBuffer; medium: ArrayBuffer } | null; fotoFinal: ArrayBuffer | null }> | null>(null) // logos, fontes e fundo: montados uma vez só
  const imgsPlano = useRef(new WeakMap<object, Map<string, { bytes: Uint8Array; tipo: 'jpg' } | null>>()) // plantas já desenhadas, por versão do desenho
  const paginasApres = useRef(new WeakMap<object, Map<string, string>>()) // páginas da apresentação já desenhadas, por versão do desenho
  const apresCaminhos = useRef(new Map<string, string>()) // data URL → caminho no Storage
  async function abrirApresentacao() {
    setTool('select')
    setApres(await carregarApresentacao(drawing?.id, { titulo: drawing?.name ?? 'Projeto', cliente: plot.proprietario, endereco: plot.endereco }))
  }
  async function carregarApresentacao(id: string | null | undefined, base: ApresState): Promise<ApresState> {
    if (!id) return base
    try {
      const r = await getCadApresentacao(id)
      if (!r.config) return base
      const cfg = r.config, urls = r.urls ?? {}
      const baixa = async (path: string) => {
        const u = urls[path]; if (!u) return null
        try {
          const blob = await (await fetch(u)).blob()
          const d = await new Promise<string>((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result as string); fr.onerror = () => no(fr.error); fr.readAsDataURL(blob) })
          apresCaminhos.current.set(d, path); return d
        } catch { return null }
      }
      const abre = async (m: Record<string, string> | undefined) => { const o: Record<string, string> = {}; await Promise.all(Object.entries(m ?? {}).map(async ([k, p]) => { const d = await baixa(p); if (d) o[k] = d })); return o }
      const [imgAmb, imgProd] = await Promise.all([abre(cfg.imgAmb), abre(cfg.imgProd)])
      // imagem que não baixar continua com o caminho salvo, pra não se perder no próximo salvamento
      const paginas = await Promise.all((cfg.paginas ?? []).map(async p => ({ ...p, blocos: await Promise.all(p.blocos.map(async b => (b.tipo === 'imagem' ? { ...b, img: (await baixa(b.img)) ?? b.img } : b))) })))
      return ({ data: cfg.data, paginas, luzSep: cfg.luzSep ?? [], semProdutos: cfg.semProdutos ?? [], vistas: cfg.vistas, semMetragem: !!cfg.semMetragem, titulo: cfg.titulo || base.titulo, cliente: cfg.cliente ?? base.cliente, endereco: cfg.endereco ?? base.endereco, imgAmb, imgProd, marcasImg: cfg.marcasImg ?? {}, ocultos: cfg.ocultos ?? [], nomes: cfg.nomes ?? {}, semLuz: cfg.semLuz ?? [], mostrarCard: cfg.mostrarCard ?? false })
    } catch { return base }
  }
  async function salvarApresentacao(a: ApresState): Promise<boolean> {
    const did = drawing?.id
    if (!did) return false
    try {
      const sobe = async (m: Record<string, string> | undefined) => {
        const o: Record<string, string> = {}
        for (const [k, d] of Object.entries(m ?? {})) {
          if (!d.startsWith('data:')) { o[k] = d; continue }
          let p = apresCaminhos.current.get(d)
          if (!p) { const r = await uploadCadApresImagem(did, d); if (r.error || !r.path) throw new Error(r.error); p = r.path; apresCaminhos.current.set(d, p) }
          o[k] = p
        }
        return o
      }
      const [imgAmb, imgProd] = await Promise.all([sobe(a.imgAmb), sobe(a.imgProd)])
      const paginas = []
      for (const pg of a.paginas ?? []) {
        const blocos = []
        for (const b of pg.blocos) blocos.push(b.tipo === 'imagem' ? { ...b, img: (await sobe({ i: b.img })).i } : b)
        paginas.push({ ...pg, blocos })
      }
      const r = await saveCadApresentacao(did, { data: a.data, titulo: a.titulo, cliente: a.cliente, endereco: a.endereco, imgAmb, imgProd, marcasImg: a.marcasImg ?? {}, ocultos: a.ocultos ?? [], nomes: a.nomes ?? {}, semLuz: a.semLuz ?? [], mostrarCard: a.mostrarCard ?? false, luzSep: a.luzSep ?? [], semProdutos: a.semProdutos ?? [], vistas: a.vistas, semMetragem: !!a.semMetragem, paginas })
      return !r.error
    } catch { return false }
  }
  async function montarApresentacao(a: ApresState, ambs: AmbienteApres[], paginaInicial?: number): Promise<Uint8Array> {
    if (!modelRef.current) throw new Error('sem desenho')
    {
      const { logoAzul, logoBranca, fontes, fontesSite, fotoFinal } = await (apresAssets.current ??= (async () => {
      // logos em SVG (azul e dourada / branca e dourada) viram PNG transparente
      const svgParaPng = async (url: string) => {
        try {
          const img = new Image(); img.src = url; await img.decode()
          const cv = document.createElement('canvas'); cv.width = 1200; cv.height = Math.round((1200 * (img.naturalHeight || 218)) / (img.naturalWidth || 722))
          cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
          const b = await new Promise<Blob | null>(ok => cv.toBlob(ok, 'image/png'))
          return b ? await b.arrayBuffer() : null
        } catch { return null }
      }
      const buscaFonte = async (n: string) => { try { const r = await fetch(`/fonts/Poppins-${n}.ttf`); return r.ok ? await r.arrayBuffer() : null } catch { return null } }
      const [f4, f5, f6] = await Promise.all([buscaFonte('Regular'), buscaFonte('Regular'), buscaFonte('Bold')])
      const fontes = f4 && f5 && f6 ? { regular: f4, medium: f5, semibold: f6 } : null
      const [thin, thinItalic, light, medium] = await Promise.all(['Thin', 'ThinItalic', 'Light', 'Medium'].map(async n => { try { const r = await fetch(`/fonts/Montserrat-${n}.ttf`); return r.ok ? await r.arrayBuffer() : null } catch { return null } }))
      const fontesSite = thin && thinItalic && light && medium ? { thin, thinItalic, light, medium } : null
      // fundo da página final: foto do site + os mesmos degradês escuros do topo do site
      const fotoFinal = await (async () => {
        try {
          const bmp = await createImageBitmap(await (await fetch('/apresentacao-final.jpg')).blob())
          const cw = 1684, ch = 1190, cv = document.createElement('canvas'); cv.width = cw; cv.height = ch
          const c = cv.getContext('2d')!; c.fillStyle = '#000a19'; c.fillRect(0, 0, cw, ch)
          const k = Math.max(cw / bmp.width, ch / bmp.height)
          c.filter = 'brightness(0.72) contrast(1.2) saturate(0.85)'
          c.drawImage(bmp, (cw - bmp.width * k) / 2, (ch - bmp.height * k) * 0.35, bmp.width * k, bmp.height * k); c.filter = 'none'
          const g1 = c.createLinearGradient(0, 0, cw, ch * 0.18)
          g1.addColorStop(0, 'rgba(0,10,25,0.96)'); g1.addColorStop(0.28, 'rgba(0,10,25,0.75)'); g1.addColorStop(0.52, 'rgba(0,10,25,0.25)'); g1.addColorStop(1, 'rgba(0,10,25,0.55)')
          c.fillStyle = g1; c.fillRect(0, 0, cw, ch)
          const g2 = c.createLinearGradient(0, ch, 0, 0)
          g2.addColorStop(0, 'rgba(0,10,25,0.85)'); g2.addColorStop(0.3, 'rgba(0,10,25,0)'); g2.addColorStop(0.75, 'rgba(0,10,25,0)'); g2.addColorStop(1, 'rgba(0,10,25,0.5)')
          c.fillStyle = g2; c.fillRect(0, 0, cw, ch)
          const b = await new Promise<Blob | null>(ok => cv.toBlob(ok, 'image/jpeg', 0.88))
          return b ? await b.arrayBuffer() : null
        } catch { return null }
      })()
      const [logoAzul, logoBranca] = await Promise.all([svgParaPng('/logo-full.svg'), svgParaPng('/logo-white.svg')])
      return { logoAzul, logoBranca, fontes, fontesSite, fotoFinal }
      })())
      const comVista = (v: { cx: number; cy: number; scale: number }, fn: () => void) => { const tela = view.current; view.current = v; try { fn() } finally { view.current = tela } }
      plotOverride.current = { legenda: true, luz: false, rotulos: false, ambientes: true, cores: 'ajustadas' }
      let bytes: Uint8Array
      try {
        bytes = await buildApresentacao({
          fontesSite,
          paginaInicial,
          info: { ...plotRef.current, data: a.data ?? plotRef.current.data, proprietario: a.cliente, endereco: a.endereco, cores: 'ajustadas' }, titulo: a.titulo, ambientes: ambs, extras: a.paginas, logoAzul, logoBranca, fontes, fotoFinal, foto: fotoComoJpeg,
          imagemDoPlano: async (v, w, h, luz) => {
            let mp = imgsPlano.current.get(edRef.current); if (!mp) { mp = new Map(); imgsPlano.current.set(edRef.current, mp) }
            const ck = [v.cx, v.cy, v.scale, w, h, luz].join('|'); if (mp.has(ck)) return mp.get(ck)!
            const S = luz ? 3 : 3.5, cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * S)); cv.height = Math.max(1, Math.round(h * S))
            const real = cv.getContext('2d'); if (!real) return null
            real.fillStyle = '#fff'; real.fillRect(0, 0, cv.width, cv.height)
            plotOverride.current = { legenda: true, luz, rotulos: false, ambientes: true, cores: 'ajustadas' }
            comVista(v, () => paint({ ctx: ctxDePapel(real, S, 0.28, 'ajustadas'), w, h, giro: 0 }))
            const b = await new Promise<Blob | null>(ok => cv.toBlob(ok, 'image/jpeg', 0.88)); cv.width = cv.height = 0
            const res = b ? { bytes: new Uint8Array(await b.arrayBuffer()), tipo: 'jpg' as const } : null
            mp.set(ck, res); return res
          },
          drawPlan: (ctx, v, w, h, luz) => { plotOverride.current = { legenda: true, luz: !!luz, rotulos: false, ambientes: true, cores: 'ajustadas' }; comVista(v, () => paint({ ctx, w, h, giro: 0 })) },
        })
      } finally { plotOverride.current = null }
      return bytes
    }
  }
  const poppins = useRef<Promise<FontesPdf | null> | null>(null)
  /** A fonte do sistema, pro PDF (carrega uma vez só). */
  function fontesPoppins() {
    return (poppins.current ??= (async () => {
      try {
        const [fk, normal, bold] = await Promise.all([import('@pdf-lib/fontkit'), ...['Regular', 'Bold'].map(async n => { const r = await fetch(`/fonts/Poppins-${n}.ttf`); if (!r.ok) throw new Error(n); return r.arrayBuffer() })] as const)
        return { fontkit: (fk as any).default ?? fk, normal: normal as ArrayBuffer, bold: bold as ArrayBuffer }
      } catch { poppins.current = null; return null }
    })())
  }
  const nomeDoPdf = () => `${drawing?.name || 'planta'} - ${plot.pavimento || 'iluminacao'}`
  function baixarPdf(bytes: Uint8Array, manterAberto?: boolean, nome?: string) {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
    const a = document.createElement('a')
    a.href = url; a.download = `${nome || nomeDoPdf()}.pdf`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    if (!manterAberto) { setPlotUi(false); setAviso('PDF gerado — está nos seus downloads.') }
  }
  // ── projeto (pasta): abre cada desenho na prévia de sempre; ao confirmar, passa pro próximo e junta tudo ──
  const [projetoBusy, setProjetoBusy] = useState<string | null>(null)
  const [passoProj, setPassoProj] = useState<null | { tipo: 'pdf' | 'apresentacao'; i: number; total: number; nome: string; semResumo: boolean; paginaInicial: number; titulo: string }>(null)
  const confirmaProj = useRef<((b: Uint8Array | null) => void) | null>(null)
  const [nomePasta, setNomePasta] = useState<null | { sugestao: string; ok: (nome: string | null) => void }>(null)
  const inteiroRef = useRef<string | null>(null)
  const atuais = useRef({ carregarApresentacao, items })
  atuais.current = { carregarApresentacao, items }
  const espera = (ms: number) => new Promise(ok => setTimeout(ok, ms))
  async function abrirPraGerar(d: { id: string; nome: string }) {
    await flushSave() // o desenho anterior pode ter algo pendente
    await openSaved(d.id)
    for (let i = 0; i < 100 && !(drawingRef.current?.id === d.id && modelRef.current); i++) await espera(100)
    if (drawingRef.current?.id !== d.id || !modelRef.current) throw new Error(`não consegui abrir "${d.nome}"`)
    await espera(600) // a tela precisa assentar antes de desenhar as páginas
    return modelRef.current
  }
  async function esperaConfirmar() {
    const b = await new Promise<Uint8Array | null>(ok => { confirmaProj.current = ok })
    confirmaProj.current = null
    setPlotUi(false); setApres(null); setTool('select')
    if (!b) throw new Error('cancelado')
    return b
  }
  const conferirRef = useRef(conferirSemAmbiente); conferirRef.current = conferirSemAmbiente
  async function gerarProjeto(tipo: 'pdf' | 'apresentacao', pasta: string, lista: { id: string; nome: string; soma: boolean }[], resumo: boolean) {
    let erro: string | null = null
    try {
      let bytes: Uint8Array
      const passo = (i: number) => { setPassoProj(null); setProjetoBusy(`Abrindo ${i + 1} de ${lista.length}: ${lista[i].nome}`) }
      const conferir = (i: number, paginaInicial = 1) => { setPassoProj({ tipo, i, total: lista.length, nome: lista[i].nome, semResumo: resumo, paginaInicial, titulo: pasta }); setProjetoBusy(null) }
      if (tipo === 'pdf') {
        const partes: Uint8Array[] = [], somar: { nome: string; itens: typeof items }[] = []
        let cab = plotPadrao()
        for (let i = 0; i < lista.length; i++) {
          passo(i)
          const m = await abrirPraGerar(lista[i]), r = computeRegions(m)[0]
          await espera(100)
          if (!(await conferirRef.current())) throw new Error('cancelado')
          if (r) setPlot(p => (p.area ? p : { ...p, area: [r.x0, r.y0, r.x1, r.y1] }))
          await espera(100)
          marcarFolha.current = null; setPlotPag(1); setPlotUi(true); conferir(i)
          partes.push(await esperaConfirmar())
          if (!i) cab = plotRef.current
          if (lista[i].soma) somar.push({ nome: lista[i].nome, itens: plotRef.current.semMetragem ? semMetragem(atuais.current.items) : atuais.current.items })
        }
        setPassoProj(null); setProjetoBusy('Juntando as páginas…')
        bytes = await juntarPdfs(partes, resumo ? { info: { ...cab, pavimento: pasta }, itens: somarItens(somar) } : undefined, await fontesPoppins())
      } else {
        let cliente = '', endereco = ''
        bytes = await juntarApresentacoes(lista.length, async (i, paginaInicial) => {
          passo(i)
          const d = lista[i]
          inteiroRef.current = d.nome
          await abrirPraGerar(d)
          await espera(100)
          if (!(await conferirRef.current())) throw new Error('cancelado')
          if (!i) { cliente = plotRef.current.proprietario; endereco = plotRef.current.endereco }
          const salvo = await atuais.current.carregarApresentacao(d.id, { titulo: pasta, cliente, endereco })
          setApres({ ...salvo, titulo: pasta, cliente: salvo.cliente || cliente, endereco: salvo.endereco || endereco })
          conferir(i, paginaInicial)
          return esperaConfirmar()
        })
      }
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
      const sugestao = `${pasta} - ${tipo === 'pdf' ? 'projeto' : 'apresentacao'}`
      setPassoProj(null); setProjetoBusy(null); setPlotUi(false); setApres(null)
      const nome = await new Promise<string | null>(ok => setNomePasta({ sugestao, ok }))
      setNomePasta(null)
      if (nome === null) { URL.revokeObjectURL(url); throw new Error('cancelado') }
      const link = document.createElement('a'); link.href = url; link.download = `${nome}.pdf`; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e: any) {
      if (e?.message !== 'cancelado') erro = `Não gerei o arquivo da pasta: ${e?.message ?? 'falha'}`
    }
    inteiroRef.current = null; setPassoProj(null); setPlotUi(false); setApres(null)
    // volta pra lista (sem o closeDrawing, que perguntaria sobre desenho não salvo)
    await flushSave(); loadSeq.current++; resetEditor(); setLoading(false); setUrlDrawing(null); refreshDrawings()
    setProjetoBusy(null)
    if (erro) setError(erro)
  }

  // ── Ambientes ────────────────────────────────────────────────────────────
  const CORES_AMB = ['#34d399', '#60a5fa', '#f472b6', '#fbbf24', '#a78bfa', '#fb923c']
  function finishRoom(points: number[][] = draft) {
    const pts = points.filter((p, i) => i === 0 || Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 4 / view.current.scale)
    setDraft([])
    if (pts.length < 3) { if (points.length) setAviso('O ambiente precisa de pelo menos 3 cantos.'); return }
    setAviso(null)
    setRoomModal({ pts: pts.flat(), name: '', color: CORES_AMB[edRef.current.shapes.filter(isRoom).length % CORES_AMB.length] })
  }
  function confirmRoom() {
    const m = roomModal; if (!m) return
    const e0 = edRef.current
    const name = m.name.trim() || `Ambiente ${e0.shapes.filter(isRoom).length + (m.id ? 0 : 1)}`
    setRoomModal(null); setVerAmbientes(true)
    if (m.id !== undefined) commit({ ...e0, shapes: e0.shapes.map(x => (x.id === m.id ? { ...x, text: name, stroke: m.color } : x)) })
    else commit({ ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'ambiente', pts: m.pts!, text: name, stroke: m.color, fill: null }], next: e0.next + 1 })
  }
  // ── ambientes automáticos: pelas paredes visíveis ──
  const ambClique = useRef(false)
  function paredesVisiveis(): Float64Array {
    const m = modelRef.current!, e0 = edRef.current
    const out: number[] = []
    for (let i = 0; i < m.segLayer.length; i++) {
      if (!layerVis[m.segLayer[i]]) continue
      const o = m.segObj[i], v = e0.ov[o]
      if (v === null || m.objs[o]?.kind === 'LIB') continue
      let ax = m.segs[i * 4], ay = m.segs[i * 4 + 1], bx = m.segs[i * 4 + 2], by = m.segs[i * 4 + 3]
      if (v) { [ax, ay] = ap6(v, ax, ay); [bx, by] = ap6(v, bx, by) }
      out.push(ax, ay, bx, by)
    }
    return Float64Array.from(out)
  }
  const optsAmb = () => { const u = modelRef.current!.unitToMeters; return { cel: 0.05 / u, raio: 15 / u, fecharVaos: 0.06 / u } }
  const nomeDentro = (poly: number[]) => {
    const m = modelRef.current!, ring = [Float64Array.from(poly)]
    const t = m.texts.filter(t => layerVis[t.layer] && pareceNomeDeAmbiente(t.text) && inRings(ring, t.x, t.y)).sort((a, b) => b.h - a.h)[0]
    return t ? t.text.trim().replace(/\s+/g, ' ') : ''
  }
  function ambienteNoClique(x: number, y: number) {
    const poly = comodoEm(paredesVisiveis(), x, y, optsAmb())
    if (!poly) { setAviso('Não achei um cômodo fechado aí (vão aberto, ou o cômodo é grande demais). Desenhe o contorno clicando nos cantos.'); return }
    setAviso(null)
    setRoomModal({ pts: poly, name: nomeDentro(poly), color: CORES_AMB[edRef.current.shapes.filter(isRoom).length % CORES_AMB.length] })
  }
  function detectarAmbientes() {
    const m = modelRef.current; if (!m) return
    const cand = m.texts.filter(t => layerVis[t.layer] && pareceNomeDeAmbiente(t.text))
    const deAmb = cand.filter(t => /amb|room|comodo|cômodo|nome/i.test(m.layers[t.layer]?.name ?? ''))
    const sementes = deAmb.length ? deAmb : cand.filter(t => m.texts.some(o => o !== t && /m²|m2\b/i.test(o.text) && Math.hypot(o.x - t.x, o.y - t.y) < t.h * 5))
    if (!sementes.length) { setAviso('Não achei nomes de cômodos no desenho. Use "Clicar dentro de um cômodo".'); return }
    setAviso('Procurando os cômodos...')
    setTimeout(() => {
      const segs = paredesVisiveis(), o = optsAmb()
      let e0 = edRef.current
      const achados: number[][] = e0.shapes.filter(isRoom).map(r => r.pts)
      let novos = 0
      for (const t of sementes) {
        if (achados.some(p => inRings([Float64Array.from(p)], t.x, t.y))) continue
        const poly = comodoEm(segs, t.x, t.y, o)
        if (!poly) continue
        achados.push(poly)
        const nome = t.text.trim().replace(/\s+/g, ' ')
        e0 = { ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'ambiente', pts: poly, text: nome, stroke: CORES_AMB[e0.shapes.filter(isRoom).length % CORES_AMB.length], fill: null }], next: e0.next + 1 }
        novos++
      }
      if (novos) { commit(e0); setVerAmbientes(true) }
      setAviso(novos ? `${novos} ambiente(s) encontrados. Confira os nomes e corrija com "editar".` : 'Não consegui fechar nenhum cômodo. Tente esconder camadas de piso/hachura e cotas e detectar de novo, ou use "Clicar dentro de um cômodo".')
    }, 30)
  }
  const renameRoom = (r: Shape) => setRoomModal({ id: r.id, name: r.text ?? '', color: r.stroke })
  // ── identificar luminárias pelo símbolo (da legenda ou da planta) ──
  const SIMB = 'Símbolo: '
  function identificar(box: [number, number, number, number]) {
    const m0 = modelRef.current; if (!m0) return
    const e0 = edRef.current
    // procura no desenho como ele está na tela (objetos girados/movidos já no lugar)
    const segs = Float64Array.from(m0.segs)
    for (let i = 0; i < m0.segLayer.length; i++) {
      const xf = e0.ov[m0.segObj[i]]; if (!xf) continue
      const [x1, y1] = ap6(xf, segs[i * 4], segs[i * 4 + 1]), [x2, y2] = ap6(xf, segs[i * 4 + 2], segs[i * 4 + 3])
      segs[i * 4] = x1; segs[i * 4 + 1] = y1; segs[i * 4 + 2] = x2; segs[i * 4 + 3] = y2
    }
    const texts = m0.texts.map(t => { const xf = e0.ov[t.obj]; if (!xf) return t; const [x, y] = ap6(xf, t.x, t.y); return { ...t, x, y } })
    const m = { ...m0, segs, texts: texts.filter(t => e0.ov[t.obj] !== null) }
    const pular = (i: number) => !layerVis[m.segLayer[i]] || e0.ov[m.segObj[i]] === null || m.objs[m.segObj[i]].kind === 'LIB'
    const mod = modeloDaCaixa(m, box, pular)
    if (!mod) { setAviso('Não achei desenho dentro da caixa (ou é grande demais). Faça a caixa bem justa em volta de UM símbolo.'); return }
    const achados = acharIguais(m, mod, { ignorar: box, pular })
    const d = descricaoAoLado(m, [mod.cx - mod.size / 2, mod.cy - mod.size / 2, mod.cx + mod.size / 2, mod.cy + mod.size / 2])
    setIdent({ mod, achados, nome: d.nome, qtd: d.qtd }); setAviso(null)
  }
  function confirmarIdent() {
    const m = modelRef.current; if (!m || !ident || !ident.achados.length) return
    const { mod, achados } = ident
    const nome = ident.nome.trim() || 'Luminária'
    // o símbolo vira bloco no tamanho em que aparece na planta (escala mediana dos achados)
    const esc = achados.map(a => Math.hypot(a.xf[0], a.xf[1])).sort((a, b) => a - b)[Math.floor(achados.length / 2)]
    const cols: string[] = [], segC: number[] = [], segs: number[] = []
    for (let k = 0; k < mod.layers.length; k++) {
      const c = m.layers[mod.layers[k]].color; let ci = cols.indexOf(c); if (ci < 0) { cols.push(c); ci = cols.length - 1 }
      segs.push(...mod.segs.slice(k * 4, k * 4 + 4).map(v => v * esc)); segC.push(ci)
    }
    const h = (mod.size * esc) / 2
    let nomeBloco = SIMB + nome.slice(0, 50), n = 2
    while (libDefs.current.has(nomeBloco)) nomeBloco = `${SIMB}${nome.slice(0, 46)} (${n++})`
    const bloco: LibBlock = { name: nomeBloco, unitToMeters: m.unitToMeters, cols, segs, segC, texts: [], fills: [], bbox: [-h, -h, h, h] }
    const obj = ensureObj(bloco)
    const m2 = modelRef.current!
    const e0 = edRef.current
    const ov = { ...e0.ov }
    // apaga as linhas soltas de cada achado (só objetos que estão inteiros dentro dele)
    for (const a of achados) {
      const r = mod.size * Math.hypot(a.xf[0], a.xf[1]) * 0.6
      for (const o of Array.from(new Set(a.segs.map(i => m2.segObj[i])))) {
        const bb = m2.objs[o].bbox, xf = e0.ov[o]
        const cs = [[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [bb[0], bb[3]]].map(([x, y]) => (xf ? ap6(xf, x, y) : [x, y]))
        if (cs.every(([x, y]) => x >= a.cx - r && x <= a.cx + r && y >= a.cy - r && y <= a.cy + r)) ov[o] = null
      }
    }
    const spec: Spec = { ...guessSpec(nome), name: nome }
    let next = e0.next
    const cp = [...e0.cp]
    for (const a of achados) { const s = Math.hypot(a.xf[0], a.xf[1]) || 1; cp.push({ id: next++, src: obj, xf: [a.xf[0] / s, a.xf[1] / s, a.xf[2] / s, a.xf[3] / s, a.cx, a.cy], spec }) }
    commit({ ...e0, ov, cp, next })
    setAviso(`${achados.length} "${nome}" viraram luminárias na legenda. Dá pra conferir e trocar as especificações clicando nelas.`)
    setIdent(null)
  }

  // troca manual da unidade: blocos voltam ao tamanho real e as medidas acompanham
  function trocarUnidade(v: number, nome?: string) {
    const m = modelRef.current
    if (!m || !(v > 0) || v === m.unitToMeters) return
    const next = { ...m, unitToMeters: v, unitName: nome ?? unitName(v), unitKnown: true }
    // símbolos achados no desenho acompanham o desenho (não são peças de tamanho real)
    libDefs.current.forEach((d, k) => { if (k.startsWith(SIMB)) libDefs.current.set(k, { ...d, unitToMeters: v }) })
    modelRef.current = next; setModel(next); setPlacing(null); setTool('select'); setPlaceScale('1')
    commit(refitSizes(next, edRef.current, libDefs.current, m.unitToMeters))
  }
  // coloca mais um do mesmo item, com as especificações (e o tamanho/giro) já preenchidos
  function repetirItem(it: Item) {
    const e0 = edRef.current, m = modelRef.current; if (!m) return
    const id = Number(it.keys[0].slice(1))
    if (it.kind === 'bloco') {
      const c = e0.cp.find(c => c.id === id); if (!c) return
      const o = m.objs[c.src], [a, b, cc, d] = c.xf
      setPlaceScale('1'); setSel([])
      setPlacing({ name: o.name, obj: c.src, s: Math.hypot(a, b), lin: [a, b, cc, d], spec: { ...(c.spec ?? guessSpec(o.name)) } })
      setTool('inserir')
    } else if (it.kind === 'perfil' || it.kind === 'fita') {
      const s = e0.shapes.find(x => x.id === id); if (!s) return
      modeloTape.current = { kind: it.kind, spec: s.spec, wm: s.wm, volt: s.volt, nome: it.name }
      if (it.kind === 'perfil') { setPerfilCm(String(Number(((s.w ?? 0) * m.unitToMeters * 100).toFixed(2)))); setPerfilCor(s.stroke); setFitaCor(s.tapeColor ?? fitaCor); setPerfilM('') }
      else setFitaCor(s.stroke)
      setSel([]); setDraft([]); setTool(it.kind)
    } else if (it.kind === 'trilho' || it.kind === 'peca') { setSel([it.keys[0]]); setTool('select') }
  }
  function abrirTrazer() {
    setTrazer({ marcados: [] })
    if (drawings === null) refreshDrawings(); else listCadDrawings().then(r => { if (r.rows) setDrawings(r.rows) }).catch(() => {})
  }
  async function escolherOrigem(id: string) {
    if (!id) { setTrazer({ marcados: [] }); return }
    setTrazer({ origem: id, carregando: true, marcados: [] })
    const r = await openCadDrawing(id).catch(() => ({ error: 'Sem conexão', state: null }))
    const ja = new Set([...items.map(i => i.key), ...(edRef.current.modelos ?? []).map(m => m.key)])
    const itens = itensDoDesenho(await comBlocosAtuais(r.state)).filter(m => !ja.has(m.key))
    setTrazer(t => (t?.origem === id ? { origem: id, erro: r.error, itens, marcados: itens.map(m => m.key) } : t))
  }
  function confirmarTrazer() {
    const novos = (trazer?.itens ?? []).filter(m => trazer!.marcados.includes(m.key))
    setTrazer(null)
    if (!novos.length) return
    commit({ ...edRef.current, modelos: [...(edRef.current.modelos ?? []), ...novos] })
    setAviso(`${novos.length} ${novos.length === 1 ? 'item trazido' : 'itens trazidos'}. Clique no + de cada um pra colocar na planta.`)
  }
  function usarPronto(it: ItemModelo) {
    if (!modelRef.current) return
    if (it.kind === 'bloco') {
      if (!it.lib) return
      const obj = ensureObj(it.lib)
      const k = it.lib.unitToMeters / modelRef.current.unitToMeters
      const lin = (it.lin ?? [1, 0, 0, 1]).map(v => v * k) as [number, number, number, number]
      setPlaceScale('1'); setSel([])
      setPlacing({ name: it.lib.name, obj, s: Math.hypot(lin[0], lin[1]), lin, spec: { ...it.spec } })
      setTool('inserir')
    } else {
      modeloTape.current = { kind: it.kind, spec: it.spec, wm: it.wm, volt: it.volt, nome: it.nome }
      if (it.kind === 'perfil') { if (it.espessura) setPerfilCm(String(Number((it.espessura * 100).toFixed(2)))); setPerfilCor(it.stroke ?? perfilCor); setFitaCor(it.tapeColor ?? fitaCor); setPerfilM('') }
      else setFitaCor(it.stroke ?? fitaCor)
      setSel([]); setDraft([]); setTool(it.kind)
    }
  }
  const matrizDeColocacao = (p: number[]): M6 => {
    const k = parseFloat(placeScale.replace(',', '.')) || 1
    const l = placing!.lin ?? [placing!.s, 0, 0, placing!.s]
    return [l[0] * k, l[1] * k, l[2] * k, l[3] * k, p[0], p[1]]
  }
  function actMirror(h: boolean) {
    const b = unionBox(edRef.current, selRef.current); if (!b || !selRef.current.length) return
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2
    commit(applyXf(edRef.current, selRef.current, h ? [-1, 0, 0, 1, 2 * cx, 0] : [1, 0, 0, -1, 0, 2 * cy]))
  }
  // camadas: leva o que está selecionado pra frente ou pra trás dos outros (a ordem do desenho é a ordem da lista)
  function mudarOrdem(frente: boolean) {
    const e0 = edRef.current
    const sids = new Set(selRef.current.filter(k => k[0] === 's').map(k => Number(k.slice(1))))
    const cids = new Set(selRef.current.filter(k => k[0] === 'c').map(k => Number(k.slice(1))))
    if (!sids.size && !cids.size) return
    const ordena = <T extends { id: number }>(l: T[], ids: Set<number>) => { const a = l.filter(x => ids.has(x.id)), b = l.filter(x => !ids.has(x.id)); return frente ? [...b, ...a] : [...a, ...b] }
    commit({ ...e0, shapes: ordena(e0.shapes, sids), cp: ordena(e0.cp, cids) })
  }
  function actDelete() {
    const cortes = recorteRef.current ?? []
    if (!selRef.current.length && !cortes.length) return
    const e1 = deleteKeys(edRef.current, selRef.current)
    commit(cortes.length ? { ...e1, cut: [...(e1.cut ?? []), ...cortes] } : e1); setSel([]); setRecorte(null)
  }
  function actCopy() { if (selRef.current.length) clip.current = { ed: edRef.current, keys: [...selRef.current] } }
  function actPaste(at?: [number, number]) {
    const c = clip.current; if (!c) return
    const b = unionBox(c.ed, c.keys); if (!b) return
    const [tx, ty] = at ?? [(b[0] + b[2]) / 2 + 0.5 / u2m, (b[1] + b[3]) / 2 - 0.5 / u2m]
    const T: M6 = [1, 0, 0, 1, tx - (b[0] + b[2]) / 2, ty - (b[1] + b[3]) / 2]
    const r = cloneItems(c.ed, c.keys, T, edRef.current)
    commit(r.ed); setSel(r.keys)
  }
  function actDuplicate() { actCopy(); actPaste() }
  function actAgrupar() {
    const r = agrupar(edRef.current, selRef.current)
    if (!r) { setAviso('Selecione pelo menos dois itens desenhados pra agrupar.'); return }
    commit(r.ed); edRef.current = r.ed; setSel(r.keys)
    setAviso(selRef.current.some(k => k[0] === 'o') ? 'Agrupado (traços do arquivo original ficaram de fora).' : 'Agrupado: agora anda tudo junto.')
  }
  /** Os objetos escolhidos na planta, prontos pra virar vista. */
  function abrirVista() {
    const e0 = edRef.current, m = modelRef.current; if (!m) return
    const itens: ItemPlanta[] = [], grupos = new Map<string, string[]>()
    for (const k of selRef.current) {
      const id = Number(k.slice(1))
      if (k[0] === 'o') { const b = bboxOf(e0, k); if (b) itens.push({ nome: '', tipo: 'parede', caixa: b }) }
      else if (k[0] === 'c') {
        const c = e0.cp.find(x => x.id === id), o = c && m.objs[c.src], b = bboxOf(e0, k)
        if (!c || !o || !b) continue
        // cópia de traço do desenho original (parede colada ou duplicada): só dá a largura
        if (o.kind !== 'LIB') { itens.push({ nome: '', tipo: 'parede', caixa: b }); continue }
        const nome = o.name.startsWith(PREFIXO_MOVEL) ? o.name.slice(PREFIXO_MOVEL.length) : o.name
        const f = Math.hypot(c.xf[2], c.xf[3]) || 1
        itens.push({ nome, tipo: ehMovel(o.name) ? 'movel' : 'luminaria', caixa: b, frente: [-c.xf[2] / f, -c.xf[3] / f], chaves: [k], estante: lerEstante(o.name) ? { id: c.id, cfg: lerCfg(c.attrs), uni: 1 / m.unitToMeters } : undefined })
      } else if (k[0] === 's') {
        const s = e0.shapes.find(x => x.id === id)
        if (s && (s.kind === 'porta' || s.kind === 'janela')) { const b = bboxOf(e0, k); if (b) itens.push({ nome: '', tipo: 'parede', caixa: b }) }
        if (!s || !['rect', 'circle', 'area', 'line'].includes(s.kind)) continue
        const g = s.grupo !== undefined ? 'g' + s.grupo : k
        grupos.set(g, [...(grupos.get(g) ?? []), k])
      }
    }
    let n = 0
    for (const keys of Array.from(grupos.values())) {
      const b = unionBox(e0, keys); if (!b || !(b[2] > b[0]) || !(b[3] > b[1])) continue
      const formas = e0.shapes.filter(x => keys.includes('s' + x.id))
      // o acabamento ajuda a reconhecer; clicando no nome a forma acende na planta
      const padrao = formas.map(x => x.padrao ?? e0.shapes.find(a => a.kind === 'area' && a.fonte?.includes(x.id))?.padrao).find(Boolean)
      const oQue = padrao === 'madeira' ? 'Madeira' : padrao === 'marmore' ? 'Mármore' : padrao ? 'Cerâmica' : formas.every(x => x.kind === 'circle') ? 'Círculo' : formas.every(x => x.kind === 'line') ? 'Linhas' : 'Forma'
      itens.push({ nome: `${oQue} ${++n} (${((b[2] - b[0]) * m.unitToMeters).toFixed(2).replace('.', ',')} × ${((b[3] - b[1]) * m.unitToMeters).toFixed(2).replace('.', ',')} m)`, tipo: 'desenho', caixa: b, chaves: keys })
    }
    if (!itens.some(i => i.tipo !== 'parede')) { setAviso('Selecione na planta os móveis que vão aparecer na vista.'); return }
    vistaSel.current = selRef.current
    setVistaDe(itens)
  }
  /** Estante que este item é (a peça na planta ou o desenho dela na vista). */
  function estanteDe(k: string): number | null {
    const e0 = edRef.current, m = modelRef.current, id = Number(k.slice(1))
    if (k[0] === 's') return e0.shapes.find(x => x.id === id)?.estante ?? null
    const c = k[0] === 'c' ? e0.cp.find(x => x.id === id) : undefined
    return c && m && lerEstante(m.objs[c.src]?.name ?? '') ? c.id : null
  }
  /** Grava portas e luz na peça e redesenha as vistas dela no mesmo lugar. */
  function salvarEstante(id: number, cfg: CfgEstante) {
    const e0 = edRef.current, m = modelRef.current; setEstanteModal(null)
    const c = e0.cp.find(x => x.id === id), est = c && m && lerEstante(m.objs[c.src]?.name ?? '')
    if (!c || !m || !est) return
    let next = e0.next, shapes = e0.shapes
    const vistas = new Map<number, Shape[]>()
    for (const x of e0.shapes) if (x.estante === id) vistas.set(x.grupo ?? x.id, [...(vistas.get(x.grupo ?? x.id) ?? []), x])
    for (const velhas of Array.from(vistas.values())) {
      const q = velhas[0].pts, x0 = Math.min(q[0], q[4]), y0 = Math.min(q[1], q[5]), sai = new Set(velhas.map(x => x.id))
      const novas = desenharEstante(x0, y0, Math.abs(q[4] - q[0]), Math.abs(q[5] - q[1]), 1 / m.unitToMeters, est, cfg, velhas[0].stroke)
        .map(t => ({ id: next++, kind: t.kind, pts: t.pts, fill: t.fill, stroke: t.stroke, vista: true, grupo: velhas[0].grupo, estante: id }) as Shape)
      const onde = shapes.findIndex(x => sai.has(x.id)), resto = shapes.filter(x => !sai.has(x.id))
      shapes = [...resto.slice(0, onde), ...novas, ...resto.slice(onde)]
    }
    commit({ ...e0, next, shapes, cp: e0.cp.map(x => (x.id === id ? { ...x, attrs: gravarCfg(x.attrs, cfg) } : x)) })
    setSel([])
  }
  /** Desenha a vista à direita de tudo, com cada objeto agrupado. */
  function criarVista(olhando: Olhando, peDireito: number, medidas: Medida[]) {
    const e0 = edRef.current, m = modelRef.current; if (!m || !vistaDe) return
    const u = 1 / m.unitToMeters
    const tracos = montarVista(vistaDe, medidas.map(x => ({ altura: x.altura * u, piso: x.piso * u })), olhando, peDireito * u, stroke)
    const tudo = unionBox(e0, [...e0.shapes.map(s => 's' + s.id), ...e0.cp.map(c => 'c' + c.id)])
    const direita = Math.max(tudo?.[2] ?? 0, ...regioes.map(r => r.x1)), base = unionBox(e0, vistaSel.current)?.[1] ?? 0
    const x0 = direita + 1 * u
    let prox = e0.next
    const grupos = new Map<number, number>()
    for (const t of tracos) if (t.item >= 0 && !grupos.has(t.item)) grupos.set(t.item, prox++)
    const novas: Shape[] = tracos.map(t => ({
      id: prox++, kind: t.kind, stroke: t.stroke, fill: t.fill, vista: true, grupo: grupos.get(t.item), estante: t.estante,
      pts: t.kind === 'circle' ? [t.pts[0] + x0, t.pts[1] + base, t.pts[2]] : t.pts.map((v, i) => v + (i % 2 ? base : x0)),
    }) as Shape)
    commit({ ...e0, shapes: [...e0.shapes, ...novas], next: prox })
    setVistaDe(null); setSel([])
    const largura = Math.max(...novas[0].pts.filter((_, i) => i % 2 === 0)) - x0
    fitBox(x0 - 0.5 * u, base - 0.5 * u, x0 + largura + 0.5 * u, base + peDireito * u + 0.5 * u)
    setPrancha('vistas'); setVistaAberta(vistasDoDesenho([...e0.shapes, ...novas]).length - 1) // a nova fica à direita de todas
    setAviso('Vista criada. Clique num objeto e use Medidas pra mudar a altura (a base fica no lugar).')
  }
  /** Caixa de cada vista gerada no desenho, da esquerda pra direita. */
  const vistasDoDesenho = (shapes: Shape[]) => agruparVistas(shapes.filter(s => s.vista).map(caixaDe), 0.3 / (modelRef.current?.unitToMeters || 1))
  /** Na aba das vistas, tudo à esquerda disto é a planta (fica escondida). null = não esconder nada. */
  function limiteDasVistas() {
    const m = modelRef.current; if (!m || prancha !== 'vistas') return null
    const v = vistasDoDesenho(edRef.current.shapes); if (!v.length) return null
    const folga = 0.5 / m.unitToMeters, planta = Math.max(...regioes.map(r => r.x1), -Infinity)
    const x = v[0][0] - folga
    return planta <= x + folga * 0.5 ? x : null // vista arrastada pra cima da planta: não esconde
  }
  function abrirVistas(qual: number | null) {
    const m = modelRef.current, v = vistasDoDesenho(edRef.current.shapes); if (!m || !v.length) return
    const um = qual !== null ? v[qual] : undefined, c = um ?? [Math.min(...v.map(q => q[0])), Math.min(...v.map(q => q[1])), Math.max(...v.map(q => q[2])), Math.max(...v.map(q => q[3]))]
    const folga = 0.5 / m.unitToMeters
    setPrancha('vistas'); setVistaAberta(um ? qual : null); setSel([]); setDraft([])
    fitBox(c[0] - folga, c[1] - folga, c[2] + folga, c[3] + folga)
  }
  function abrirPlanta() {
    setPrancha('planta'); setVistaAberta(null); setSel([]); setDraft([])
    if (regioes.length) { fit(0); return }
    const e0 = edRef.current, c = unionBox(e0, [...e0.shapes.filter(s => !s.vista).map(s => 's' + s.id), ...e0.cp.map(x => 'c' + x.id)])
    if (c) fitBox(c[0], c[1], c[2], c[3])
  }
  /** Alças de um bloco escolhido sozinho: onde estão na planta (pequeno demais na tela = sem alças, aproxime). */
  function alcasDoBloco(e: Edits, keys: string[]): { c: Cp; alcas: { x: number; y: number; lados: Lados }[] } | null {
    const m = modelRef.current
    if (!m || keys.length !== 1 || keys[0][0] !== 'c') return null
    const c = e.cp.find(x => 'c' + x.id === keys[0]), o = c && m.objs[c.src]
    if (!c || !o) return null
    const s = view.current.scale, ui = 1
    const xf = xfNaPlanta(o.name, c.xf, s, 14 * ui, escalaReal, o.bbox[2] - o.bbox[0])
    const bb = o.bbox as BBox
    if (Math.max(Math.hypot(xf[0], xf[1]) * (bb[2] - bb[0]), Math.hypot(xf[2], xf[3]) * (bb[3] - bb[1])) * s < 24) return null
    return { c, alcas: ALCAS_DO_BLOCO.map(lados => { const [x, y] = ap6(xf, ...pontoDaAlca(bb, lados)); return { x, y, lados } }) }
  }
  function actDesagrupar() { const e2 = desagrupar(edRef.current, selRef.current); commit(e2); edRef.current = e2; setAviso('Grupo desfeito.') }
  /** Repetir cópia (COPY do AutoCAD): o 1º clique é o ponto base; cada clique seguinte coloca mais uma (ou N em linha). */
  function copiarEmSerie(p: number[]) {
    const keys = selRef.current
    if (!draft.length) { setDraft([p]); return }
    const dx = p[0] - draft[0][0], dy = p[1] - draft[0][1]
    if (!dx && !dy) return
    const n = Math.min(100, Math.max(1, Math.round(num(copias, 1)) || 1))
    const origem = edRef.current
    let acc = origem
    for (let i = 1; i <= n; i++) acc = cloneItems(origem, keys, [1, 0, 0, 1, dx * i, dy * i], acc).ed
    commit(acc) // a seleção continua no original, pra seguir copiando
    setAviso(`${n} cópia(s) colocada(s). Clique pra mais, Esc termina.`)
  }
  // drivers dentro de luminárias acompanham a peça (arrasto, desfazer, apagar...)
  useEffect(() => {
    if (!model) return
    let r = seguirLuminarias(ed, id => caixaDaPeca(ed, id), model.unitToMeters)
    const shapes = comQuinas(r.shapes) // perfis que se encontram fecham a quina
    if (shapes !== r.shapes) r = { ...r, shapes }
    if (r !== ed) setEd(r)
  }, [ed, model]) // eslint-disable-line react-hooks/exhaustive-deps
  // vista: bolinha no fim do facho do perfil selecionado, pra puxar o alcance
  const pontaFacho = useRef<null | { id: number; x: number; y: number; ox: number; oy: number; nx: number; ny: number }>(null)
  const alimentando = useRef<number | null>(null) // fonte esperando o clique na fita
  function novaAlimentacao(x: number, y: number) {
    const fonte = edRef.current.shapes.find(s => s.id === alimentando.current), al = fonte && alimentacaoDe(edRef.current.shapes, fonte)
    if (fonte && al) {
      const f = fracaoNoPercurso(al.caminho, x, y), p = pontoDoPercurso(al.caminho, f)
      if (Math.hypot(p[0] - x, p[1] - y) > 20 / view.current.scale) { setAviso('Clique em cima da fita deste driver.'); return }
      porAlimentacao(fonte.id, [...al.fracoes, f].sort((a, b) => a - b)); setSel(['s' + fonte.id])
    }
    alimentando.current = null; setAviso(null); setTool('select')
  }
  const alojando = useRef<number | null>(null) // fonte esperando o clique na luminária
  function alojarNaLuminaria(wx: number, wy: number) {
    const id = alojando.current, e0 = edRef.current, m = modelRef.current
    if (id === null || !m) { setTool('select'); return }
    const lum = [...e0.cp].reverse().find(c => {
      if (m.objs[c.src]?.kind !== 'LIB') return false
      const bb = bboxOf(e0, 'c' + c.id); return !!bb && wx >= bb[0] && wx <= bb[2] && wy >= bb[1] && wy <= bb[3]
    })
    if (!lum) { setAviso('Clique em cima de uma luminária.'); return }
    commit({ ...e0, shapes: e0.shapes.map(x => (x.id === id ? { ...x, dentro: lum.id } : x)) })
    alojando.current = null; setTool('select'); setSel(['s' + id])
    setAviso('Driver colocado dentro da luminária.')
  }
  function confirmarCota(cancel = false) {
    const c = cotaEdit; if (!c) return
    setCotaEdit(null)
    const m = modelRef.current
    if (cancel || !m) return
    const v = num(c.value.replace(/m\s*$/i, ''), NaN)
    const d = edRef.current.dims.find(x => x.id === c.id)
    if (!d || !(v > 0) || Math.abs(v - dimGeom(d).len * m.unitToMeters) < 0.005) return
    const r = redimensionarCota(edRef.current, c.id, v, m.unitToMeters)
    commit(r.ed)
    setAviso(r.perfil ? 'Cota e perfil redimensionados.' : 'Cota redimensionada.')
  }
  function setShapeStyle(patch: Partial<Pick<Shape, 'stroke' | 'fill' | 'estilo' | 'padrao'>>) {
    const ids = new Set(selRef.current.filter(k => k[0] === 's').map(k => Number(k.slice(1))))
    const m = modelRef.current
    // móvel (pia, mesa, bancada...) também aceita preenchimento
    const moveis = new Set(('fill' in patch || 'padrao' in patch) ? edRef.current.cp.filter(c => selRef.current.includes('c' + c.id) && ehMovel(m?.objs[c.src]?.name ?? '')).map(c => c.id) : [])
    const cids = new Set(patch.stroke ? selRef.current.filter(k => k[0] === 'c').map(k => Number(k.slice(1))) : [])
    if (!ids.size && !cids.size && !moveis.size) return
    const pintar = (c: Cp): Cp => {
      const attrs = { ...(c.attrs ?? {}) }
      if ('fill' in patch) { if (patch.fill) attrs._fill = patch.fill; else delete attrs._fill }
      if ('padrao' in patch) { if (patch.padrao) attrs._padrao = patch.padrao; else delete attrs._padrao }
      else if (patch.fill && !c.attrs?._fill && padraoFill) attrs._padrao = padraoFill
      return { ...c, attrs }
    }
    const e0 = moveis.size ? { ...edRef.current, cp: edRef.current.cp.map(c => (moveis.has(c.id) ? pintar(c) : c)) } : edRef.current
    // dois retângulos, um dentro do outro (ex.: o contorno e o offset): preencher pinta só a faixa entre eles, a parede
    if ('fill' in patch) {
      const rs = e0.shapes.filter(x => ids.has(x.id) && x.kind === 'rect' && x.pts.length === 8)
      const caixa = (x: Shape) => { const xs = x.pts.filter((_, i) => i % 2 === 0), ys = x.pts.filter((_, i) => i % 2 === 1); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
      if (rs.length === 2 && ids.size === 2) {
        const [a, b] = rs.map(caixa), aDentro = a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3], bDentro = b[0] >= a[0] && b[1] >= a[1] && b[2] <= a[2] && b[3] <= a[3]
        if (aDentro !== bDentro) {
          const fora = aDentro ? rs[1] : rs[0], dentro = aDentro ? rs[0] : rs[1]
          commit({ ...e0, shapes: e0.shapes.map(x => (x.id === fora.id ? { ...x, fill: patch.fill ?? null, anel: patch.fill ? dentro.id : undefined } : x.id === dentro.id ? { ...x, fill: null, anel: undefined } : x)) })
          return
        }
      }
    }
    // parede feita de linhas soltas (e offset): preenche a faixa fechada por elas, como uma área própria
    if ('fill' in patch) {
      const linhas = e0.shapes.filter(x => ids.has(x.id) && x.kind === 'line' && !x.facho45 && !x.soCota && x.pts.length >= 4)
      const tira = new Set(linhas.map(x => x.id))
      const velhas = e0.shapes.filter(x => x.kind === 'area' && x.fonte?.some(i => tira.has(i)))
      if (linhas.length >= 2 || (velhas.length && !patch.fill)) {
        const sem = e0.shapes.filter(x => !velhas.includes(x))
        if (!patch.fill) { if (velhas.length) { commit({ ...e0, shapes: sem }); return } }
        else {
          const poly = faixaDeLinhas(linhas.map(x => x.pts), 0.002 / (m?.unitToMeters ?? 1))
          if (!poly) { setAviso('Não consegui fechar a parede: as pontas das linhas precisam se tocar.'); return }
          commit({ ...e0, shapes: [{ id: e0.next, kind: 'area', pts: poly, stroke: patch.fill, fill: patch.fill, fonte: linhas.map(x => x.id), grupo: linhas.every(x => x.grupo === linhas[0].grupo) ? linhas[0].grupo : undefined, padrao: patch.padrao ?? padraoFill }, ...sem], next: e0.next + 1 })
          setAviso(null)
          return
        }
      }
    }
    commit({
      ...e0,
      shapes: e0.shapes.map(s => (ids.has(s.id) ? { ...s, ...patch, spec: s.spec && patch.stroke ? { ...s.spec, color: patch.stroke } : s.spec } : 'padrao' in patch && s.kind === 'area' && s.fonte?.some(i => ids.has(i)) ? { ...s, padrao: patch.padrao } : s)),
      cp: e0.cp.map(c => (cids.has(c.id) && m?.objs[c.src]?.kind === 'LIB' ? { ...c, spec: { ...(c.spec ?? guessSpec(m.objs[c.src].name)), color: patch.stroke! } } : c)),
    })
  }

  // ── Snap ─────────────────────────────────────────────────────────────────
  const snapIndex = useMemo(() => {
    if (!model) return null
    const pts: { x: number; y: number; kind: Snap['kind']; layer: number; obj: number }[] = []
    const s = model.segs
    for (let i = 0; i < model.segLayer.length; i++) {
      const x1 = s[i * 4], y1 = s[i * 4 + 1], x2 = s[i * 4 + 2], y2 = s[i * 4 + 3]
      const L = model.segLayer[i], o = model.segObj[i]
      pts.push({ x: x1, y: y1, kind: 'ponta', layer: L, obj: o }, { x: x2, y: y2, kind: 'ponta', layer: L, obj: o },
        { x: (x1 + x2) / 2, y: (y1 + y2) / 2, kind: 'meio', layer: L, obj: o })
    }
    for (const b of model.inserts) pts.push({ x: b.x, y: b.y, kind: 'bloco', layer: b.layer, obj: -1 })
    const cell = 0.5
    const grid = new Map<string, number[]>()
    pts.forEach((p, i) => {
      const k = `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)}`
      const arr = grid.get(k); if (arr) arr.push(i); else grid.set(k, [i])
    })
    return { pts, grid, cell }
  }, [model])

  // pontos de snap de coisas movidas/copiadas/desenhadas
  const dynPts = useMemo(() => {
    if (!model) return []
    const out: ({ x: number; y: number; kind: Snap['kind']; key: string } & SoCota)[] = []
    const inst = (src: number, xf: M6, key: string) => {
      const o = model.objs[src]
      for (let i = o.s0; i < o.s1; i++) {
        const [a, b] = ap6(xf, model.segs[i * 4], model.segs[i * 4 + 1]), [c, d] = ap6(xf, model.segs[i * 4 + 2], model.segs[i * 4 + 3])
        out.push({ x: a, y: b, kind: 'ponta', key }, { x: c, y: d, kind: 'ponta', key }, { x: (a + c) / 2, y: (b + d) / 2, kind: 'meio', key })
      }
    }
    for (const k of Object.keys(ed.ov)) { const v = ed.ov[Number(k)]; if (v) inst(Number(k), v, 'o' + k) }
    for (const c of ed.cp) {
      inst(c.src, c.xf, 'c' + c.id)
      const [x, y] = centroDoBloco(c.src, c.xf)
      out.push({ x, y, kind: 'centro', key: 'c' + c.id })
    }
    for (const d of dimsNaTela(ed)) { // pontos medidos e pontas da linha de cota
      const g = dimGeom(d), key = 'd' + d.id
      for (const [x, y] of [[d.ax, d.ay], [d.bx, d.by], g.p1, g.p2]) out.push({ x, y, kind: 'ponta', key })
    }
    for (const s of ed.shapes) {
      const key = 's' + s.id
      if (s.kind === 'area') continue
      if (s.kind === 'circle') out.push({ x: s.pts[0], y: s.pts[1], kind: 'bloco', key })
      else if (s.kind === 'perfil' && !s.vertical) { // o corpo da barra, até a quina
        const q = perfilPoly(s), eixo = eixoComQuinas(s)
        for (let i = 0; i < q.length; i += 2) out.push({ x: q[i], y: q[i + 1], kind: 'ponta', key, bico: true })
        for (const i of [0, eixo.length - 2]) out.push({ x: eixo[i], y: eixo[i + 1], kind: 'ponta', key, bico: true })
        for (let i = 0; i < s.pts.length; i += 2) out.push({ x: s.pts[i], y: s.pts[i + 1], kind: 'ponta', key, eixo: true })
      }
      else for (let i = 0; i < s.pts.length; i += 2) {
        out.push({ x: s.pts[i], y: s.pts[i + 1], kind: 'ponta', key })
        const j = (i + 2) % s.pts.length
        if (s.kind === 'rect' || i + 2 < s.pts.length) out.push({ x: (s.pts[i] + s.pts[j]) / 2, y: (s.pts[i + 1] + s.pts[j + 1]) / 2, kind: 'meio', key })
      }
    }
    return out
  }, [ed, model])

  /** Alças da caixa de texto selecionada: largura (meio da direita) e tamanho do texto (canto de baixo à direita). */
  function alcasDaCaixa(e: Edits, keys: string[]): { id: number; larg: [number, number]; tam: [number, number] } | null {
    if (keys.length !== 1 || keys[0][0] !== 's') return null
    const sh = e.shapes.find(x => 's' + x.id === keys[0])
    if (!sh || (sh.kind !== 'text' && sh.kind !== 'arrow') || !(sh.text ?? '').trim()) return null
    const p = textPoly(sh, sh.fill ? 0.25 * (sh.h ?? 0.1) : 0)
    return { id: sh.id, larg: [(p[2] + p[4]) / 2, (p[3] + p[5]) / 2], tam: [p[2], p[3]] }
  }
  /** Eixo central do que está selecionado (formas simples e blocos): o ponto que se agarra pra mover. */
  function eixoCentral(e: Edits, keys: string[]): [number, number] | null {
    const m = modelRef.current; if (!m || !keys.length) return null
    const pts: [number, number][] = []
    for (const k of keys) {
      const id = Number(k.slice(1))
      if (k[0] === 'c') { const c = e.cp.find(x => x.id === id); if (!c || m.objs[c.src]?.kind !== 'LIB') return null; pts.push(centroDoBloco(c.src, c.xf)) }
      else if (k[0] === 's') {
        const sh = e.shapes.find(x => x.id === id)
        if (!sh || !['circle', 'rect', 'area', 'porta', 'janela', 'line', 'text', 'arrow'].includes(sh.kind) || sh.facho45) return null
        if (sh.kind === 'circle') pts.push([sh.pts[0], sh.pts[1]])
        else { const xs = sh.pts.filter((_, i) => i % 2 === 0), ys = sh.pts.filter((_, i) => i % 2 === 1); pts.push([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]) }
      } else return null
    }
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
  }
  function centroDoBloco(src: number, xf: M6): [number, number] {
    const [x0, y0, x1, y1] = model!.objs[src].bbox
    return ap6(xf, (x0 + x1) / 2, (y0 + y1) / 2)
  }
  /**
   * Ímã do centro de um bloco: pontos (snap), eixos das cotas, linhas desenhadas
   * e do arquivo, e o alinhamento com o centro dos outros blocos.
   */
  function ima(wx: number, wy: number, fora: Set<string> = new Set()): { p: number[]; snap: Snap | null; guias: Guia[] } {
    const snap = findSnap(wx, wy, fora)
    if (snap) return { p: [snap.x, snap.y], snap, guias: [] }
    const m = modelRef.current!, e0 = edRef.current
    const pontos: [number, number][] = [...refs.current.pontos]
    for (const c of e0.cp) if (!fora.has('c' + c.id) && m.objs[c.src]?.kind === 'LIB') pontos.push(centroDoBloco(c.src, c.xf))
    const linhas: Seg[] = [...refs.current.linhas]
    for (const d of e0.dims) if (!fora.has('d' + d.id)) linhas.push(...retasDaCota(d))
    for (const s of e0.shapes) if (s.kind === 'line' && !s.soCota && !fora.has('s' + s.id)) linhas.push([s.pts[0], s.pts[1], s.pts[2], s.pts[3]])
    const doArquivo = pickSegment(wx, wy, fora)
    if (doArquivo) linhas.push(doArquivo)
    const r = alinhar({ cursor: [wx, wy], reto: false, pontos, linhas, tol: 9 / view.current.scale })
    return { p: r.p, snap: null, guias: r.guias }
  }
  const guiasDoMovimento = useRef<{ p: number[]; snap: Snap | null; guias: Guia[] } | null>(null)
  /** Ímã do perfil: outros perfis e as paredes (traços do arquivo e linhas desenhadas) perto do ponto. */
  /** Paredes (traços do arquivo e linhas desenhadas) que passam por esta área. */
  function paredesNaArea(x0: number, y0: number, x1: number, y1: number, minimo: number): TracoIma[] {
    const m = modelRef.current!, e0 = edRef.current, out: TracoIma[] = [], apagados = new Set(e0.cut)
    const junta = (ax: number, ay: number, bx: number, by: number) => {
      if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) return
      if (Math.hypot(bx - ax, by - ay) > minimo) out.push([ax, ay, bx, by])
    }
    for (let i = 0; i < m.segs.length / 4; i++) {
      const o = m.segObj[i], v = e0.ov[o]
      if (v === null || apagados.has(i) || !layerVisRef.current[m.segLayer[i]] || m.objs[o].kind === 'LIB') continue
      if (v) { const t = tracoNoLugar(m, i, v); junta(t[0], t[1], t[2], t[3]) } else junta(m.segs[i * 4], m.segs[i * 4 + 1], m.segs[i * 4 + 2], m.segs[i * 4 + 3])
    }
    for (const s of e0.shapes) if ((s.kind === 'line' && !s.soCota && !s.dash) || s.kind === 'rect' || s.kind === 'ambiente') {
      const q = s.kind === 'rect' || s.kind === 'ambiente' ? [...s.pts, s.pts[0], s.pts[1]] : s.pts
      for (let i = 0; i + 3 < q.length; i += 2) junta(q[i], q[i + 1], q[i + 2], q[i + 3])
    }
    return out
  }
  const cliquesDoPerfil = useRef<[number, number][]>([])
  /** Perfil marcado em cima das paredes: a lateral encosta e o corpo fica dentro do ambiente (Alt marca no eixo). */
  function porDentro(pts: number[]): number[] {
    const m = modelRef.current
    if (!m || !imaLigado || noEixo.current) return pts
    const meia = num(perfilCm, 3) / 100 / m.unitToMeters / 2, xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1)
    const paredes = paredesNaArea(Math.min(...xs) - meia * 2, Math.min(...ys) - meia * 2, Math.max(...xs) + meia * 2, Math.max(...ys) + meia * 2, meia * 2)
    const salas = edRef.current.shapes, longe = 0.15 / m.unitToMeters
    return encostarPorDentro(pts, paredes, meia, (x, y, nx, ny) => {
      const a = !!salaEm(salas, x + nx * longe, y + ny * longe), b = !!salaEm(salas, x - nx * longe, y - ny * longe)
      return a === b ? 0 : a ? 1 : -1
    }, cliquesDoPerfil.current)
  }
  const noEixo = useRef(false)
  function imaPerfil(x: number, y: number, fora?: number, largura?: number, lado?: [number, number]): [number, number] | null {
    const m = modelRef.current; if (!m || !imaLigado) return null
    const e0 = edRef.current, meia = (largura ?? num(perfilCm, 3) / 100 / m.unitToMeters) / 2
    const tol = 8 / view.current.scale, raio = tol + meia
    const perfis = e0.shapes.filter(s => s.kind === 'perfil' && !s.vertical && s.id !== fora).map(s => s.pts)
    const paredes: TracoIma[] = [], apagados = new Set(e0.cut)
    const junta = (ax: number, ay: number, bx: number, by: number) => {
      if (Math.max(ax, bx) < x - raio || Math.min(ax, bx) > x + raio || Math.max(ay, by) < y - raio || Math.min(ay, by) > y + raio) return
      if (Math.hypot(bx - ax, by - ay) > meia * 4) paredes.push([ax, ay, bx, by])
    }
    for (let i = 0; i < m.segs.length / 4; i++) {
      const o = m.segObj[i], v = e0.ov[o]
      if (v === null || apagados.has(i) || !layerVisRef.current[m.segLayer[i]] || m.objs[o].kind === 'LIB') continue
      if (v) { const t = tracoNoLugar(m, i, v); junta(t[0], t[1], t[2], t[3]) } else junta(m.segs[i * 4], m.segs[i * 4 + 1], m.segs[i * 4 + 2], m.segs[i * 4 + 3])
    }
    for (const s of e0.shapes) if ((s.kind === 'line' && !s.soCota && !s.dash) || s.kind === 'rect' || s.kind === 'ambiente') {
      const q = s.kind === 'rect' || s.kind === 'ambiente' ? [...s.pts, s.pts[0], s.pts[1]] : s.pts
      for (let i = 0; i + 3 < q.length; i += 2) junta(q[i], q[i + 1], q[i + 2], q[i + 3])
    }
    return imaDoPerfil(x, y, perfis, paredes, meia, tol, lado)
  }
  /** Esticar um perfil ou fita: livre, com um ímã leve nas linhas e nas pontas (ver esticarPonta). */
  /** Pontos de alimentação de um driver: os escolhidos à mão ou a parte dele na sugestão. */
  function alimentacaoDe(shapes: Shape[], fonte: Shape) {
    const fita = shapes.find(x => x.id === fonte.link), u = modelRef.current?.unitToMeters
    if (!fita || !u) return null
    const irmas = shapes.filter(x => x.kind === 'fonte' && x.link === fonte.link).sort((a, b) => a.id - b.id)
    const primeiro: [number, number] = [irmas[0].pts[0], irmas[0].pts[1]]
    const caminho = percurso(grupoDe(shapes, fita).map(t => ({ pts: t.pts, metros: tapeMeters(t, u) })), primeiro)
    const metros = metrosDoPercurso(caminho), todos = sugerirAlimentacao(metros, fonte.volt ?? 12)
    const vez = irmas.findIndex(x => x.id === fonte.id)
    return { caminho, metros, fracoes: fonte.alimenta ?? todos.filter((_, i) => Math.floor((i * irmas.length) / todos.length) === vez) }
  }
  const porAlimentacao = (id: number, alimenta: number[] | undefined) => commit({ ...edRef.current, shapes: edRef.current.shapes.map(x => (x.id === id ? { ...x, alimenta } : x)) })
  function medidaDosOutros(fixo: [number, number], cursorW: [number, number], fora?: number): [number, number] {
    const m = modelRef.current, e0 = edRef.current, tol = 9 / view.current.scale
    if (!m || !imaLigado) return cursorW
    const outros = e0.shapes.filter(s => (s.kind === 'perfil' || s.kind === 'fita') && !s.vertical && s.id !== fora).map(s => s.pts)
    const linhas: TracoIma[] = [], apagados = new Set(e0.cut), [x, y] = cursorW
    const junta = (ax: number, ay: number, bx: number, by: number) => {
      if (Math.max(ax, bx) < x - tol * 3 || Math.min(ax, bx) > x + tol * 3 || Math.max(ay, by) < y - tol * 3 || Math.min(ay, by) > y + tol * 3) return
      linhas.push([ax, ay, bx, by])
    }
    for (let i = 0; i < m.segs.length / 4; i++) {
      const o = m.segObj[i], v = e0.ov[o]
      if (v === null || apagados.has(i) || !layerVisRef.current[m.segLayer[i]] || m.objs[o].kind === 'LIB') continue
      if (v) { const t = tracoNoLugar(m, i, v); junta(t[0], t[1], t[2], t[3]) } else junta(m.segs[i * 4], m.segs[i * 4 + 1], m.segs[i * 4 + 2], m.segs[i * 4 + 3])
    }
    for (const s of e0.shapes) if ((s.kind === 'line' && !s.soCota && !s.dash) || s.kind === 'rect' || s.kind === 'ambiente') {
      const q = s.kind === 'rect' || s.kind === 'ambiente' ? [...s.pts, s.pts[0], s.pts[1]] : s.pts
      for (let i = 0; i + 3 < q.length; i += 2) junta(q[i], q[i + 1], q[i + 2], q[i + 3])
    }
    return esticarPonta(fixo, cursorW, outros, linhas, tol)
  }
  function findSnap(wx: number, wy: number, exclude?: Set<string>): Snap | null {
    if (!imaLigado || !snapIndex || !model) return null
    const rWorld = 12 / view.current.scale
    const { pts, grid, cell } = snapIndex
    const n = Math.ceil(rWorld / cell)
    let best: Snap | null = null, bestD = rWorld
    const e = edRef.current
    if (n <= 15) {
      const cx = Math.floor(wx / cell), cy = Math.floor(wy / cell)
      for (let gx = cx - n; gx <= cx + n; gx++) for (let gy = cy - n; gy <= cy + n; gy++) {
        const arr = grid.get(`${gx},${gy}`); if (!arr) continue
        for (const i of arr) {
          const p = pts[i]
          if (!layerVis[p.layer]) continue
          if (p.obj >= 0 && (p.obj in e.ov || exclude?.has('o' + p.obj) || model.objs[p.obj]?.kind === 'LIB')) continue
          const d = Math.hypot(p.x - wx, p.y - wy) + (p.kind === 'meio' ? rWorld * 0.05 : 0)
          if (d < bestD) { bestD = d; best = { x: p.x, y: p.y, kind: p.kind } }
        }
      }
    }
    for (const p of dynPts) {
      if (exclude?.has(p.key) || (tool === 'medir' ? p.eixo : p.bico)) continue
      const d = Math.hypot(p.x - wx, p.y - wy) + (p.kind === 'meio' ? rWorld * 0.05 : 0)
      if (d < bestD) { bestD = d; best = { x: p.x, y: p.y, kind: p.kind } }
    }
    return best
  }

  // ── Seleção por clique ───────────────────────────────────────────────────
  function hitObj(idx: number, xf: M6, wx: number, wy: number, tol: number): number | null {
    if (!model) return null
    const o = model.objs[idx]
    const inv = inv6(xf)
    const [lx, ly] = ap6(inv, wx, wy)
    const sc = Math.sqrt(Math.abs(xf[0] * xf[3] - xf[1] * xf[2])) || 1
    const tl = tol / sc
    const [x0, y0, x1, y1] = o.bbox
    if (lx < x0 - tl || lx > x1 + tl || ly < y0 - tl || ly > y1 + tl) return null
    let best = Infinity
    const apagados = new Set(edRef.current.cut)
    for (let i = o.s0; i < o.s1; i++) {
      if (!layerVis[model.segLayer[i]] || apagados.has(i)) continue
      const d = distSeg(lx, ly, model.segs[i * 4], model.segs[i * 4 + 1], model.segs[i * 4 + 2], model.segs[i * 4 + 3])
      if (d < best) best = d
    }
    if (best <= tl) return best * sc
    for (let i = o.t0; i < o.t1; i++) {
      const t = model.texts[i]
      if (!layerVis[t.layer]) continue
      if (Math.abs(lx - t.x) < Math.max(t.text.length * t.h * 0.6, tl) && ly > t.y - t.h * 0.4 && ly < t.y + t.h * 1.3) return tol * 0.9
    }
    for (let i = o.f0; i < o.f1; i++) {
      const f = model.fills[i]
      if (layerVis[f.layer] && inRings(f.rings, lx, ly)) return 1e6 + (x1 - x0) * (y1 - y0) * sc * sc
    }
    return null
  }
  const ehDriver = (c: Cp) => /^driver/i.test(model?.objs[c.src]?.name ?? '')
  function hitTest(wx: number, wy: number): string | null {
    if (!model) return null
    const lim = limiteDasVistas(); if (lim !== null && wx < lim) return null
    const e = edRef.current
    const tol = 8 / view.current.scale
    let best: string | null = null, bestS = Infinity
    const consider = (k: string, s: number | null) => { if (s !== null && s < bestS) { bestS = s; best = k } }
    for (const d of dimsNaTela(e)) {
      const g = dimGeom(d)
      let s = Math.min(distSeg(wx, wy, g.p1[0], g.p1[1], g.p2[0], g.p2[1]), distSeg(wx, wy, d.ax, d.ay, g.p1[0], g.p1[1]), distSeg(wx, wy, d.bx, d.by, g.p2[0], g.p2[1]))
      s = Math.min(s, Math.hypot(wx - (g.p1[0] + g.p2[0]) / 2, wy - (g.p1[1] + g.p2[1]) / 2) * 0.8)
      if (s <= tol) consider('d' + d.id, s * 0.5)
    }
    for (const s of e.shapes) {
      let d = Infinity
      const box = polyOf(s)
      if (s.kind === 'fonte' && !verDrivers) continue
      if (isRoom(s)) {
        // ambiente só é pego pela borda ou pelo nome, pra não atrapalhar o que está dentro
        if (!verAmbientes) continue
        const n = s.pts.length
        let dr = Infinity
        for (let i = 0; i < n; i += 2) dr = Math.min(dr, distSeg(wx, wy, s.pts[i], s.pts[i + 1], s.pts[(i + 2) % n], s.pts[(i + 3) % n]))
        const [lx, ly] = posNomes.current.get(s.id) ?? roomLabel(s)
        if (Math.abs(wx - lx) < tol * 5 && Math.abs(wy - ly) < tol * 2.2) dr = Math.min(dr, tol * 0.5)
        if (dr <= tol) consider('s' + s.id, tol * 0.6 + dr * 0.4)
        continue
      } else if (s.kind === 'legenda') {
        // prioridade baixa: o que estiver em cima da legenda é selecionado antes
        if (inRings([Float64Array.from(legendBox(s, e))], wx, wy)) consider('s' + s.id, tol * 0.95)
        continue
      } else if (box) {
        d = inRings([Float64Array.from(box)], wx, wy) ? 0 : Math.min(...box.flatMap((_, i) => (i % 2 ? [] : [distSeg(wx, wy, box[i], box[i + 1], box[(i + 2) % box.length], box[(i + 3) % box.length])])))
      } else if (s.kind === 'fita' || s.kind === 'trilho') {
        for (let i = 0; i + 3 < s.pts.length; i += 2) d = Math.min(d, distSeg(wx, wy, s.pts[i], s.pts[i + 1], s.pts[i + 2], s.pts[i + 3]))
      } else if (s.kind === 'text' || s.kind === 'arrow') {
        const poly = textPoly(s)
        d = inRings([Float64Array.from(poly)], wx, wy) ? 0 : Math.min(...[0, 2, 4, 6].map(i => distSeg(wx, wy, poly[i], poly[i + 1], poly[(i + 2) % 8], poly[(i + 3) % 8])))
        if (s.kind === 'arrow') for (let i = 0; i + 3 < s.pts.length; i += 2) d = Math.min(d, distSeg(wx, wy, s.pts[i], s.pts[i + 1], s.pts[i + 2], s.pts[i + 3]))
      } else if (s.kind === 'janela') {
        d = Math.max(0, distSeg(wx, wy, s.pts[0], s.pts[1], s.pts[2], s.pts[3]) - (s.w ?? 0) / 2)
      } else if (s.kind === 'porta') {
        const g = portaPontos(s)
        d = Math.min(distSeg(wx, wy, g.hx, g.hy, g.ex, g.ey), s.folhas ? Infinity : Math.min(distSeg(wx, wy, g.hx, g.hy, g.tx, g.ty), distSeg(wx, wy, g.ex, g.ey, g.tx, g.ty)))
      } else if (s.kind === 'area') { d = inRings([Float64Array.from(s.pts)], wx, wy) ? 0 : Infinity } // área: só pega por último, sem atrapalhar as linhas em cima
      else if (s.kind === 'line') for (const q of s.soCota ? [s.pts, paralelaPoly(s.pts, 0.18 / (modelRef.current?.unitToMeters ?? 1))] : [s.pts]) for (let i = 0; i + 3 < q.length; i += 2) d = Math.min(d, distSeg(wx, wy, q[i], q[i + 1], q[i + 2], q[i + 3]))
      else if (s.kind === 'circle') { const r = Math.hypot(wx - s.pts[0], wy - s.pts[1]); d = s.fill && r < s.pts[2] ? 0 : Math.abs(r - s.pts[2]) }
      else {
        for (let i = 0; i < 8; i += 2) d = Math.min(d, distSeg(wx, wy, s.pts[i], s.pts[i + 1], s.pts[(i + 2) % 8], s.pts[(i + 3) % 8]))
        const miolo = s.anel ? e.shapes.find(x => x.id === s.anel) : undefined
        if (s.fill && inRings([Float64Array.from(s.pts)], wx, wy) && !(miolo && inRings([Float64Array.from(miolo.pts)], wx, wy))) d = 0
      }
      if (d === 0 && s.fill && (s.kind === 'circle' || s.kind === 'rect' || s.kind === 'area')) consider('s' + s.id, tol * 1.01) // dentro de uma forma preenchida: só pega se não houver nada por cima (luminária, linha, borda)
      else if (d <= tol) consider('s' + s.id, d * 0.5)
    }
    for (const c of e.cp) if (verDrivers || !ehDriver(c)) consider('c' + c.id, hitObj(c.src, c.xf, wx, wy, tol))
    for (let i = 0; i < model.objs.length; i++) {
      const v = e.ov[i]
      if (v === null || model.objs[i].kind === 'LIB') continue
      consider('o' + i, hitObj(i, v ?? ID6, wx, wy, tol))
    }
    return best
  }

  // ── Carregar arquivo ─────────────────────────────────────────────────────
  // ── Abrir, enviar e salvar ───────────────────────────────────────────────
  const refreshDrawings = useCallback(() => {
    listCadDrawings().then(r => { if (r.rows) setDrawings(r.rows); else { setDrawings([]); setError(r.error ?? null) } }).catch(() => setDrawings([]))
    listCadFolders().then(r => { if (r.rows) setPastas(r.rows) }).catch(() => {})
    listCadEquipe().then(r => setEquipe(r.pessoas ?? null)).catch(() => {})
    listCadPedidos().then(r => setPedidos(r.rows ?? [])).catch(() => {})
  }, [])
  async function pedirAcesso(id: string) {
    const r = await pedirAcessoCad(id).catch(() => ({ error: 'Sem conexão' }))
    if (r.error) { setError(r.error); return }
    setAcessoAberto(a => ({ ...a, pedido: true })); setAviso('Pedido enviado.'); refreshDrawings()
  }
  async function alternarOculto(id: string) {
    const v = !acessoAberto.oculto
    const r = await setCadOculto(id, v).catch(() => ({ error: 'Sem conexão' }))
    if (r.error) { setError(r.error); return }
    setAcessoAberto(a => ({ ...a, oculto: v })); setAviso(v ? 'Desenho oculto da equipe (quem já tem acesso continua vendo).' : 'A equipe volta a ver este desenho.'); refreshDrawings()
  }
  // miniatura da galeria: foto do que está na tela agora (desenho todo, se acabou de abrir)
  const ultimaMini = useRef(0)
  function enviarMiniatura(id: string) {
    const cv = canvasRef.current; if (somenteVer.current || !cv || !cv.width || !cv.height) return
    const W = 360, H = 225, out = document.createElement('canvas'); out.width = W; out.height = H
    const c = out.getContext('2d'); if (!c) return
    c.fillStyle = BG; c.fillRect(0, 0, W, H)
    const k = Math.max(W / cv.width, H / cv.height)
    c.drawImage(cv, (W - cv.width * k) / 2, (H - cv.height * k) / 2, cv.width * k, cv.height * k)
    ultimaMini.current = Date.now()
    saveCadThumb(id, out.toDataURL('image/jpeg', 0.6)).catch(() => {})
  }
  // desenho aberto sem miniatura: tira uma depois de enquadrar
  useEffect(() => {
    const id = drawing?.id
    if (!id || !model || drawings === null) return
    if (drawings.find(d => d.id === id)?.thumb) return
    const t = setTimeout(() => { if (drawingRef.current?.id === id) enviarMiniatura(id) }, 3000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing?.id, model, drawings === null])

  function setUrlDrawing(id: string | null) {
    const u = new URL(window.location.href)
    if (id) u.searchParams.set('d', id); else u.searchParams.delete('d')
    window.history.replaceState(window.history.state, '', u.toString())
  }

  // grava agora o que estiver pendente (usado antes de trocar de desenho e pelo botão Salvar).
  // O estado só é montado aqui, não a cada movimento do mouse.
  async function flushSave() {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
    const m = modelRef.current, id = drawingRef.current?.id, vis = layerVisRef.current
    if (somenteVer.current || !dirty.current || !m || !id || vis.length !== m.layers.length) return true
    if (inflight.current) { saveTimer.current = setTimeout(() => { void flushSave() }, 700); return true }
    let state = serializeState(m, edRef.current, vis, libDefs.current, plotRef.current)
    let json = JSON.stringify(state)
    dirty.current = false
    const salvo = () => setSaveStatus({ kind: 'salvo', msg: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) })
    if (json === lastSaved.current) { salvo(); return true }
    setSaveStatus({ kind: 'salvando' })
    inflight.current++
    let err: string | undefined
    try {
      for (let vez = 0; ; vez++) {
        const r = await saveCadDrawingState(id, state, salvoEm.current)
        if (r.conflito && vez < 4 && drawingRef.current?.id === id) { // outra pessoa salvou antes: junta e tenta de novo
          juntarDoServidor(r.conflito.state, r.conflito.updatedAt)
          state = estadoDaTela(); json = JSON.stringify(state)
          continue
        }
        err = r.error ?? (r.conflito ? 'outra pessoa está salvando ao mesmo tempo' : undefined)
        if (r.updatedAt) salvoEm.current = r.updatedAt
        break
      }
    } catch { err = 'sem conexão ou desenho grande demais' }
    inflight.current--
    if (drawingRef.current?.id !== id) return !err
    if (err) { dirty.current = true; setSaveStatus({ kind: 'erro', msg: err }); return false }
    lastSaved.current = json
    if (Date.now() - ultimaMini.current > 60000) enviarMiniatura(id)
    if (!dirty.current) salvo()
    return true
  }

  function resetEditor() {
    somenteVer.current = false; setVendo(false); setDonoAberto(null); setAcessoAberto({ pedido: false, oculto: false, podeOcultar: true })
    setError(null); setModel(null); setSelBlock(null); setEd(EMPTY); setSel([]); setDraft([]); setPlacing(null); setPlot(plotPadrao()); setPlotUi(false)
    past.current = []; future.current = []; salvoEm.current = undefined; doOutro.current = null; setHistorico(false)
    libObj.current = new Map(); libDefs.current = new Map()
    dirty.current = false; asLoaded.current = null; lastSaved.current = ''; setSaveStatus(null); setDrawing(null); setPrancha('planta')
  }

  async function loadDrawing(buf: ArrayBuffer, saved: SavedState | null | undefined) {
    const t0 = performance.now()
    let m = await loadCadFile(buf)
    setTempo(Math.round(performance.now() - t0))
    let edits = EMPTY
    let vis = m.layers.map(l => l.visible)
    if (saved) {
      const r = restoreState(m, saved)
      m = r.model; edits = r.edits; vis = r.layerVis
      libObj.current = r.libObj; libDefs.current = r.libDefs
      if (r.lost) setError(`${r.lost} alteração(ões) não puderam ser reaplicadas neste arquivo.`)
    }
    const info = { ...plotPadrao(), ...(saved?.plot ?? {}) }
    if (saved?.plot && saved.plot.dataFixada === undefined) info.dataFixada = true // desenho antigo: a data dele já valia
    if (!info.dataFixada) info.data = new Date().toLocaleDateString('pt-BR') // ainda não saiu PDF: a data é a de hoje
    edits = { ...edits, next: edits.next + slotIds.current * 100000 }
    setPlaceScale('1')
    if (m.unitGuessed && m.unitToMeters !== m.declaredUnitToMeters) setAviso(`O arquivo informa ${unitName(m.declaredUnitToMeters ?? 1)}, mas foi desenhado em ${unitName(m.unitToMeters)}: usei ${unitName(m.unitToMeters)}. Dá pra trocar no alto da tela.`)
    setPlot(info)
    lastSaved.current = JSON.stringify(serializeState(m, edits, vis, libDefs.current, info))
    asLoaded.current = { ed: edits, vis, plot: info }
    needFit.current = true
    setEd(padronizarFontes(edits, m.unitToMeters)); setLayerVis(vis); setModel(m)
  }

  // PDF vetorial (plotado do AutoCAD/Revit) vira DXF aqui mesmo e abre como desenho normal
  async function abrirArquivo(file: File) {
    if (!/\.pdf$/i.test(file.name)) return handleFile(file)
    setError(null); setLoading(true); setFileName(file.name)
    try {
      let r = await pdfParaDxf(file, 1)
      if (r.paginas > 1) {
        const pg = Number(window.prompt(`O PDF tem ${r.paginas} páginas. Qual abrir?`, '1'))
        if (!(pg >= 1)) { setLoading(false); return }
        if (pg !== 1) r = await pdfParaDxf(file, pg)
      }
      await handleFile(r.dxf)
      setAviso(`PDF convertido: ${r.tracos.toLocaleString('pt-BR')} traços e ${r.textos} textos. A escala é aproximada — use "Escalar" (tecla K) numa medida conhecida pra acertar.`)
    } catch (e: any) {
      setError(e?.message ?? 'Não consegui ler o PDF.'); setLoading(false)
    }
  }

  async function handleFile(file: File) {
    if (!(await flushSave()) && !window.confirm('As últimas alterações do desenho atual não foram salvas. Continuar mesmo assim?')) return
    const seq = ++loadSeq.current
    resetEditor(); setLoading(true); setFileName(file.name)
    try {
      const buf = await file.arrayBuffer()
      await loadDrawing(buf.slice(0), null)
      setLoading(false)
      // guarda o arquivo original pra poder reabrir depois
      setDrawing({ id: null, name: file.name })
      setSaveStatus({ kind: 'salvando', msg: 'enviando o arquivo' })
      const prep = await createCadUpload(file.name, file.size)
      if (prep.error || !prep.path || !prep.token) throw new Error(prep.error ?? 'falha ao preparar o envio')
      const up = await createClient().storage.from('cad-drawings').uploadToSignedUrl(prep.path, prep.token, file, { contentType: 'application/octet-stream' })
      if (up.error) throw new Error(up.error.message)
      const fin = await finalizeCadDrawing({ path: prep.path, fileName: file.name, sizeBytes: file.size })
      if (fin.error || !fin.id) throw new Error(fin.error ?? 'falha ao registrar o desenho')
      if (seq !== loadSeq.current) { refreshDrawings(); return }
      lastSaved.current = '' // força salvar o que já foi feito durante o envio
      asLoaded.current = null
      setDrawing({ id: fin.id, name: file.name.replace(/\.(dwg|dxf)$/i, '') })
      setUrlDrawing(fin.id)
      refreshDrawings()
    } catch (e: any) {
      if (seq !== loadSeq.current) return
      if (modelRef.current) setSaveStatus({ kind: 'erro', msg: `este desenho NÃO está salvo (${e?.message ?? 'falha no envio'})` })
      setError(e?.message ?? 'Falha ao ler o arquivo.')
    } finally {
      if (seq === loadSeq.current) setLoading(false)
    }
  }

  // desenho do zero: um DXF vazio (em metros) passa pelo mesmo caminho de um arquivo aberto, e já fica salvo na conta
  async function novoDesenho() {
    const nome = window.prompt('Nome do desenho novo:', 'Desenho novo')?.trim()
    if (!nome) return
    const g = (...a: string[]) => a.join('\n')
    const dxf = g('0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '6', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LTYPE', '70', '1', '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0.0', '0', 'ENDTAB',
      '0', 'TABLE', '2', 'LAYER', '70', '1', '0', 'LAYER', '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS', '0', 'ENDTAB', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', '0', '10', '0.0', '20', '0.0', '30', '0.0', '11', '0.001', '21', '0.0', '31', '0.0', '0', 'ENDSEC', '0', 'EOF', '')
    await handleFile(new File([dxf], `${nome.replace(/\.(dwg|dxf)$/i, '')}.dxf`, { type: 'application/octet-stream' }))
  }

  // painéis e a luminária genérica foram redesenhados na biblioteca: o desenho aberto usa sempre a versão atual deles
  async function comBlocosAtuais(state: SavedState | null | undefined) {
    if (!state) return state
    try {
      const r = await listCadLibrary()
      const paineis = (r.rows ?? []).filter(x => x.family?.startsWith('Painel') || x.family?.startsWith('Vigo') || x.name === 'Luminária Genérica')
      // móveis de medida fixa também: desenho consertado aparece consertado onde já foi colocado
      return atualizarBlocos(state, new Map([...paineis.map(x => [x.name, normalizeLibBlock(x.data)] as const), ...blocosMoveis().map(b => [b.name, b] as const)]))
    } catch { return state }
  }
  async function openSaved(id: string) {
    const seq = ++loadSeq.current
    resetEditor(); setLoading(true)
    try {
      const r = await openCadDrawing(id)
      if (r.error || !r.url) throw new Error(r.error ?? 'Falha ao abrir')
      setFileName(r.fileName ?? '')
      const res = await fetch(r.url)
      if (!res.ok) throw new Error('Não foi possível baixar o arquivo salvo.')
      const buf = await res.arrayBuffer()
      if (seq !== loadSeq.current) return
      const state = await comBlocosAtuais(r.state)
      if (seq !== loadSeq.current) return
      somenteVer.current = !!r.somenteVer; setVendo(!!r.somenteVer)
      setDonoAberto(r.donoNome ? { id, nome: r.donoNome } : null)
      setAcessoAberto({ pedido: !!r.pedido, oculto: !!r.oculto, podeOcultar: !!r.podeOcultar })
      await loadDrawing(buf, state)
      salvoEm.current = r.updatedAt
      setDrawing({ id, name: r.name ?? '' }); setSaveStatus({ kind: 'salvo' }); setPrancha('planta')
      setUrlDrawing(id)
    } catch (e: any) {
      if (seq === loadSeq.current) { setError(e?.message ?? 'Falha ao abrir o desenho.'); setUrlDrawing(null) }
    } finally {
      if (seq === loadSeq.current) setLoading(false)
    }
  }

  async function closeDrawing() {
    if (!(await flushSave()) && !window.confirm('As últimas alterações não foram salvas. Fechar mesmo assim?')) return
    if (!drawing?.id && modelRef.current && !window.confirm('Este desenho não está salvo. Fechar mesmo assim?')) return
    loadSeq.current++
    resetEditor(); setLoading(false); setUrlDrawing(null); refreshDrawings()
  }
  async function renameDrawing(id: string, atual: string) {
    const v = window.prompt('Nome do desenho:', atual)
    if (!v?.trim()) return
    const r = await renameCadDrawing(id, v)
    if (r.error) { setError(r.error); return }
    setDrawing(d => (d?.id === id ? { id, name: v.trim() } : d)); refreshDrawings()
  }
  async function duplicateDrawing(id: string, atual: string) {
    // a cópia parte do que está salvo: grava antes o que estiver pendente
    if (drawingRef.current?.id === id && !(await flushSave())) { setError('Não consegui salvar as últimas alterações, então não dupliquei.'); return }
    const nome = window.prompt('Nome da cópia:', `${atual} (cópia)`)
    if (!nome?.trim()) return
    setError(null); setAviso('Duplicando o desenho...')
    const r = await duplicateCadDrawing(id, nome).catch(() => ({ error: 'Sem conexão' }) as { id?: string; error?: string })
    if (r.error || !r.id) { setAviso(null); setError(r.error ?? 'Não foi possível duplicar'); return }
    await openSaved(r.id)
    refreshDrawings()
    setAviso(`Você está na cópia "${nome.trim()}". O original ficou como estava.`)
  }
  async function removeDrawing(id: string, nome: string) {
    if (!window.confirm(`Apagar o desenho "${nome}" e todas as alterações dele? Não dá pra desfazer.`)) return
    const r = await deleteCadDrawing(id)
    if (r.error) setError(r.error); else refreshDrawings()
  }

  // ao entrar na tela: lista os desenhos e reabre o que estava aberto (?d=)
  useEffect(() => {
    refreshDrawings()
    const id = new URL(window.location.href).searchParams.get('d')
    if (id) openSaved(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // salvamento automático: 1,5 s depois da última alteração
  useEffect(() => {
    if (!model || !drawing?.id || somenteVer.current) return
    // recém-aberto e sem mudança: não há o que salvar
    if (asLoaded.current && asLoaded.current.ed === ed && asLoaded.current.vis === layerVis && asLoaded.current.plot === plot) return
    asLoaded.current = null
    if (ed === doOutro.current && !dirty.current) return // mudança de outra pessoa: quem fez é que salva (e assina no histórico)
    dirty.current = true
    setSaveStatus({ kind: 'pendente' })
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => { flushSave() }, 1500)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ed, layerVis, plot, drawing?.id])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current || inflight.current) { e.preventDefault(); e.returnValue = '' } }
    const hidden = () => { if (document.visibilityState === 'hidden') flushSave() }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('visibilitychange', hidden)
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('visibilitychange', hidden); flushSave() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const regioes = useMemo(() => (model ? computeRegions(model) : []), [model])

  function fitBox(x0: number, y0: number, x1: number, y1: number, maxScale = Infinity) {
    const el = wrapRef.current
    if (!el) return
    const w = el.clientWidth, h = el.clientHeight
    view.current = {
      cx: (x0 + x1) / 2, cy: (y0 + y1) / 2,
      scale: Math.min(maxScale, Math.min(w / Math.max(1e-6, x1 - x0), h / Math.max(1e-6, y1 - y0)) * 0.92),
    }
    redraw()
  }
  function fit(i = 0) {
    const r = regioes[i]
    if (r) fitBox(r.x0, r.y0, r.x1, r.y1)
  }
  const instIdx = useRef(0)
  function irParaBloco(nome: string, proximo = false) {
    if (!model) return
    const list = model.inserts.filter(b => b.name === nome)
    if (!list.length) return
    instIdx.current = proximo ? (instIdx.current + 1) % list.length : 0
    const b = list[instIdx.current]
    const half = 1.5 / model.unitToMeters
    fitBox(b.x - half, b.y - half, b.x + half, b.y + half)
  }
  useEffect(() => {
    if (!model || !needFit.current) return
    if (regioes.length) { needFit.current = false; fit(0) }
    else { needFit.current = false; const u = model.unitToMeters; fitBox(-1 / u, -1 / u, 14 / u, 10 / u) } // desenho em branco: uma área de 15 x 11 m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, regioes])

  // ── Desenho ──────────────────────────────────────────────────────────────
  // A mesma função pinta a tela e o PDF (`print`): no papel não há seleção,
  // guias nem barrinhas no lugar de texto pequeno.
  function paint(print?: { ctx: CanvasRenderingContext2D; w: number; h: number; giro?: number; symbol?: { item: Item; x: number; y: number; w: number; h: number } }) {
    const printing = !!print
    const plot = plotOverride.current ? { ...plotEstado, ...plotOverride.current } : plotEstado
    const el = wrapRef.current, canvas = canvasRef.current
    if (!print && (!el || !canvas)) return
    const dpr = print ? 1 : window.devicePixelRatio || 1
    const w = print ? print.w : el!.clientWidth, h = print ? print.h : el!.clientHeight
    if (!print && (canvas!.width !== w * dpr || canvas!.height !== h * dpr)) { canvas!.width = w * dpr; canvas!.height = h * dpr }
    const main = print ? print.ctx : canvas!.getContext('2d')!
    let ctx = main
    const bg = printing ? '#ffffff' : BG
    const ui = printing ? 0.4 : 1 // elementos de tamanho fixo ficam menores no papel
    const minLegivel = printing ? 0.3 : 4
    if (!printing) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = BG; ctx.fillRect(0, 0, w, h) }
    if (!model) return
    const { scale } = view.current
    const [wx0, wy1] = toWorld(0, 0, w, h), [wx1, wy0] = toWorld(w, h, w, h)
    // na tela, cores escuras clareiam pro fundo preto; no papel valem as originais
    const naFolha = (c: string) => (printing ? c : cor(c))
    const colorOf = (col: number, layer: number) => naFolha(col ? model.palette[col] : model.layers[layer].color)
    const inView = (b: number[]) => !(b[2] < wx0 || b[0] > wx1 || b[3] < wy0 || b[1] > wy1)
    // fora do desenho de base: o que foi movido e as definições dos blocos da biblioteca
    // (elas só aparecem onde foram colocadas, em `ed.cp`)
    const dirty = (o: number) => o in ed.ov || model.objs[o]?.kind === 'LIB'
    const cortados = new Set(ed.cut)
    const selSet = new Set(printing ? [] : sel)

    // pinta um objeto (original, movido ou cópia) com transformação opcional
    const drawInst = (idx: number, xf: M6, hl: boolean, tint?: string) => {
      const o = model.objs[idx]
      const P = (x: number, y: number) => { const [a, b] = ap6(xf, x, y); return toScreen(a, b, w, h) }
      for (let i = o.f0; i < o.f1; i++) {
        const f = model.fills[i]; if (!layerVis[f.layer]) continue
        ctx.beginPath()
        for (const r of f.rings) { for (let k = 0; k < r.length; k += 2) { const [x, y] = P(r[k], r[k + 1]); if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) } ctx.closePath() }
        // cor escolhida pinta o corpo do bloco; o preenchimento opaco da "luz" mantém a cor original
        let fc = colorOf(f.col, f.layer)
        if (tint) { let corpo = f.alpha < 1; for (let k = o.s0; !corpo && k < o.s1; k++) corpo = colorOf(model.segCol[k], model.segLayer[k]) === fc; if (corpo) fc = tint }
        ctx.globalAlpha = f.alpha; ctx.fillStyle = hl ? SEL : fc; ctx.fill('evenodd'); ctx.globalAlpha = 1
      }
      ctx.lineWidth = hl ? 2 : 1
      const groups = new Map<string, number[]>()
      for (let i = o.s0; i < o.s1; i++) {
        const l = model.segLayer[i]; if (!layerVis[l] || cortados.has(i)) continue
        const c = hl ? SEL : tint || colorOf(model.segCol[i], l)
        const g = groups.get(c); if (g) g.push(i); else groups.set(c, [i])
      }
      groups.forEach((idxs, c) => {
        ctx.strokeStyle = c; ctx.beginPath()
        for (const i of idxs) { const [a, b] = P(model.segs[i * 4], model.segs[i * 4 + 1]), [cc, d] = P(model.segs[i * 4 + 2], model.segs[i * 4 + 3]); ctx.moveTo(a, b); ctx.lineTo(cc, d) }
        ctx.stroke()
      })
      const rot = Math.atan2(xf[1], xf[0]), sc = Math.hypot(xf[0], xf[1])
      for (let i = o.t0; i < o.t1; i++) {
        const t = model.texts[i]; if (!layerVis[t.layer] || !t.text) continue
        drawText(t.text, ...P(t.x, t.y), t.h * sc * scale, t.rot + rot, hl ? SEL : tint || colorOf(t.col, t.layer))
      }
    }
    // escreve na origem atual; com a planta girada, vira o texto que ficaria de cabeça pra baixo
    const escrever = (text: string, px: number, angulo: number) => {
      if (print?.giro && deCabecaPraBaixo(angulo, print.giro)) {
        const largura = ctx.measureText(text).width
        const mx = ctx.textAlign === 'center' ? 0 : ctx.textAlign === 'right' ? -largura / 2 : largura / 2
        const my = ctx.textBaseline === 'middle' ? 0 : ctx.textBaseline === 'top' ? px * 0.4 : -px * 0.35
        ctx.translate(mx, my); ctx.rotate(Math.PI); ctx.translate(-mx, -my)
      }
      ctx.fillText(text, 0, 0)
    }
    const drawText = (text: string, x: number, y: number, px: number, rot: number, color: string) => {
      if (!print?.symbol && (px < (printing ? 0.2 : 0.4) || px > 600 || x < -300 || x > w + 300 || y < -100 || y > h + 100)) return
      ctx.save(); ctx.translate(x, y); ctx.rotate(-rot)
      if (px < minLegivel) { // texto minúsculo: vira barrinha, como no AutoCAD
        ctx.globalAlpha = 0.55; ctx.fillStyle = color
        ctx.fillRect(0, -Math.max(1, px * 0.8), Math.max(2, text.length * px * 0.55), Math.max(1, px * 0.8))
        ctx.globalAlpha = 1
      } else { ctx.fillStyle = color; ctx.font = `${px}px sans-serif`; escrever(text, px, -rot) }
      ctx.restore()
    }

    const paintBase = () => {
      // 1) preenchimentos originais
    for (const f of model.fills) {
      if (!layerVis[f.layer] || dirty(f.obj) || !inView(model.objs[f.obj].bbox)) continue
      ctx.beginPath()
      for (const r of f.rings) { for (let k = 0; k < r.length; k += 2) { const [x, y] = toScreen(r[k], r[k + 1], w, h); if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) } ctx.closePath() }
      ctx.globalAlpha = f.alpha; ctx.fillStyle = colorOf(f.col, f.layer); ctx.fill('evenodd'); ctx.globalAlpha = 1
    }
    // 2) traços originais agrupados por cor
    const byColor = new Map<string, number[]>()
    for (let i = 0; i < model.segLayer.length; i++) {
      const l = model.segLayer[i]
      if (!layerVis[l] || dirty(model.segObj[i]) || cortados.has(i)) continue
      const x1 = model.segs[i * 4], y1 = model.segs[i * 4 + 1], x2 = model.segs[i * 4 + 2], y2 = model.segs[i * 4 + 3]
      if (Math.max(x1, x2) < wx0 || Math.min(x1, x2) > wx1 || Math.max(y1, y2) < wy0 || Math.min(y1, y2) > wy1) continue
      const c = colorOf(model.segCol[i], l)
      const arr = byColor.get(c); if (arr) arr.push(i); else byColor.set(c, [i])
    }
    ctx.lineWidth = 1; ctx.lineCap = 'round'
    byColor.forEach((idx, c) => {
      ctx.strokeStyle = c; ctx.beginPath()
      for (const i of idx) {
        const [a, b] = toScreen(model.segs[i * 4], model.segs[i * 4 + 1], w, h)
        const [cc, d] = toScreen(model.segs[i * 4 + 2], model.segs[i * 4 + 3], w, h)
        ctx.moveTo(a, b); ctx.lineTo(cc, d)
      }
      ctx.stroke()
    })
    // 3) textos originais
    for (const t of model.texts) {
      if (!layerVis[t.layer] || !t.text || dirty(t.obj)) continue
      const [x, y] = toScreen(t.x, t.y, w, h)
      drawText(t.text, x, y, t.h * scale, t.rot, colorOf(t.col, t.layer))
    }
    }
    // símbolo avulso (legenda do PDF)
    const drawSymbol = (it: Item, mx: number, mid: number, sw: number, sh2: number) => {
      if (it.kind === 'bloco') {
        const idx = model.objs.findIndex(o => o.kind === 'LIB' && o.name === it.block)
        if (idx < 0) return
        const [p0, q0, p1, q1] = model.objs[idx].bbox
        const k = Math.min(sw / Math.max(1e-9, p1 - p0), sh2 / Math.max(1e-9, q1 - q0))
        drawInst(idx, [k, 0, 0, k, mx - (k * (p0 + p1)) / 2, mid - (k * (q0 + q1)) / 2], false, it.color || undefined)
        return
      }
      const [a, b] = toScreen(mx - sw / 2, mid, w, h), [c] = toScreen(mx + sw / 2, mid, w, h)
      const th = Math.max(4 * ui, sh2 * 0.6 * view.current.scale)
      if (it.kind === 'perfil' || it.kind === 'fita') { // igual à planta: faixa fina e a fita tracejada grossa no meio
        const f = Math.max(3, sh2 * 0.2 * view.current.scale)
        if (it.kind === 'perfil') { ctx.globalAlpha = 0.5; ctx.fillStyle = it.color; ctx.fillRect(a, b - f / 2, c - a, f); ctx.globalAlpha = 1; ctx.strokeStyle = it.color; ctx.lineWidth = f * 0.22; ctx.strokeRect(a, b - f / 2, c - a, f) }
        ctx.strokeStyle = it.kind === 'perfil' ? it.tapeColor ?? '#f43f5e' : it.color; ctx.lineWidth = f * 0.36; ctx.setLineDash([f * 1.1, f * 0.75]); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, b); ctx.stroke(); ctx.setLineDash([])
        return
      }
      if (it.kind === 'trilho') { ctx.strokeStyle = it.color || '#1f2937'; ctx.lineWidth = Math.max(3 * ui, th * 0.5); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, b); ctx.stroke(); return }
      if (it.kind === 'peca') {
        const xm = (a + c) / 2
        const yt = it.block === 'spot' ? b - th * 0.7 : b; ctx.strokeStyle = printing ? '#1f2937' : '#6b7280'; ctx.lineWidth = Math.max(2 * ui, th * 0.25); ctx.beginPath(); ctx.moveTo(a, yt); ctx.lineTo(c, yt); ctx.stroke()
        ctx.lineWidth = 1.2 * ui; ctx.strokeStyle = '#111827'
        if (it.block === 'spot') { const sc = (th * 1.5) / SPOT_COMP, y0 = b - th * 0.7; ctx.strokeStyle = printing ? '#111827' : '#e5e7eb'; ctx.lineWidth = 1 * ui; for (const pl of SPOT_FORMA) { ctx.beginPath(); for (let i = 0; i < pl.length; i += 2) { const X = xm + pl[i] * sc, Y = y0 + pl[i + 1] * sc; if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y) } ctx.stroke() } }
        else { const L = (c - a) * (it.block === 'difusa' ? 0.6 : 0.4); ctx.fillStyle = it.block === 'difusa' ? '#fde68a' : '#f59e0b'; ctx.fillRect(xm - L / 2, b - th * 0.4, L, th * 0.8); ctx.strokeRect(xm - L / 2, b - th * 0.4, L, th * 0.8) }
        return
      }
      ctx.strokeStyle = it.color; ctx.lineWidth = 1.5
      if (it.kind === 'fonte') { // o mesmo bloco da planta, em miniatura
        const lw = Math.min(c - a, th * 1.5), lh = Math.max(th, lw * 0.68), x0 = (a + c - lw) / 2, y0 = b - lh / 2
        ctx.lineWidth = 1.6; ctx.strokeRect(x0, y0, lw, lh); ctx.lineWidth = 0.6; ctx.strokeRect(x0 + lw * 0.14, y0 + lh * 0.2, lw * 0.72, lh * 0.6)
        // o nome dentro, como na planta, pra não parecer só um retângulo
        ctx.fillStyle = ctx.strokeStyle; ctx.font = `${lw * 0.23}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Driver', x0 + lw / 2, y0 + lh / 2); ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'
        return
      }
    }
    if (print?.symbol) {
      // coordenadas da folha: com vista neutra, o "mundo" (x, −y) cai no ponto (x, y)
      drawSymbol(print.symbol.item, print.symbol.x, -print.symbol.y, print.symbol.w, print.symbol.h)
      return
    }
    if (printing) paintBase()
    else {
      // Desenho base (originais não movidos) em cache: só refaz quando muda vista, camadas ou objetos mexidos
      const sig = [view.current.cx, view.current.cy, view.current.scale, w, h, dpr, Object.keys(ed.ov).join(','), ed.cut?.join(',') ?? ''].join('|')
      let cache = baseRef.current
      if (!cache || cache.sig !== sig || cache.layerVis !== layerVis || cache.model !== model) {
        const cv = cache?.cv ?? document.createElement('canvas')
        cv.width = canvas!.width; cv.height = canvas!.height
        const bc = cv.getContext('2d')!
        bc.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx = bc
        ctx.fillStyle = BG; ctx.fillRect(0, 0, w, h)
        paintBase()
        ctx = main
        cache = { sig, layerVis, model, cv }
        baseRef.current = cache
      }
      main.setTransform(1, 0, 0, 1, 0, 0); main.drawImage(cache.cv, 0, 0); main.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    // a luz não atravessa parede: recorta no ambiente (o menor) que contém o ponto; sem ambiente marcado, não recorta
    const clipSala = (x: number, y: number) => {
      const sala = salaEm(ed.shapes, x, y)
      if (sala) recortar(sala)
    }
    function recortar(sala: number[]) {
      ctx.beginPath()
      for (const p of [sala, ...vizinhosDe(ed.shapes, sala)]) {
        let giro = 0; for (let k = 0; k < p.length; k += 2) { const j = (k + 2) % p.length; giro += p[k] * p[j + 1] - p[j] * p[k + 1] }
        const n = p.length / 2
        for (let i = 0; i < n; i++) { const k = (giro < 0 ? n - 1 - i : i) * 2, [X, Y] = toScreen(p[k], p[k + 1], w, h); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y) } // mesmo sentido, pra somar as áreas
        ctx.closePath()
      }
      ctx.clip()
    }
    // facho inclinado: oval no chão, deslocado pra onde o spot aponta; se bater na parede, encosta nela
    const fachoInclinado = (l: Luz, f: ReturnType<typeof facho>, aim: { incl: number; azim: number }, x: number, y: number) => {
      const u = model.unitToMeters, h0 = Math.max(0.1, l.pd - (l.plano ?? 0))
      const sala = salaEm(ed.shapes, x, y)
      const a = alvo(aim, h0, sala ? distParede(sala, x, y, aim.azim, abertasDe(ed.shapes, sala)) * u : Infinity)
      const rad2 = (aim.azim * Math.PI) / 180, ax = Math.cos(rad2), ay = Math.sin(rad2)
      const cx = x + (ax * a.dist) / u, cy = y + (ay * a.dist) / u
      const t = (aim.incl * Math.PI) / 180
      const t50 = Math.atan(f.r50 / h0), t10 = Math.min(1.3, Math.atan((f.r10 * 1.15) / h0))
      const ovalEm = (ang: number) => {
        const atraves = a.percurso * Math.tan(ang)
        const aoLongo = a.naParede ? atraves * 0.45 : atraves / Math.max(0.4, Math.cos(t))
        ctx.beginPath()
        for (let i = 0; i <= 40; i++) {
          const v = (i / 40) * Math.PI * 2, p = Math.cos(v) * aoLongo, q = Math.sin(v) * atraves
          const [X, Y] = toScreen(cx + (ax * p - ay * q) / u, cy + (ay * p + ax * q) / u, w, h)
          if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y)
        }
        ctx.closePath()
      }
      const i0 = intensidadeEm(f.curva, 0) || 1
      const centro = a.naParede ? (Math.max(1, l.qtd || 1) * i0 * Math.sin(t)) / (a.percurso * a.percurso) : luxDirigido(l, aim, ax * a.dist, ay * a.dist, f.curva)
      ctx.save(); clipSala(x, y)
      { // o cone: sai do spot e abre até a mancha de luz
        const meia = a.percurso * Math.tan(t50)
        const [ox, oy] = toScreen(x, y, w, h), [mx, my] = toScreen(cx, cy, w, h)
        const [lx1, ly1] = toScreen(cx - (ay * meia) / u, cy + (ax * meia) / u, w, h), [lx2, ly2] = toScreen(cx + (ay * meia) / u, cy - (ax * meia) / u, w, h)
        if (Math.hypot(mx - ox, my - oy) > 1) {
          const forte = 0.15 + 0.4 * Math.min(1, centro / LUX_CHEIO)
          const g = ctx.createLinearGradient(ox, oy, mx, my)
          g.addColorStop(0, `rgba(250,204,21,${forte.toFixed(3)})`); g.addColorStop(1, `rgba(250,204,21,${(forte * 0.35).toFixed(3)})`)
          ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(lx1, ly1); ctx.lineTo(lx2, ly2); ctx.closePath(); ctx.fill()
          ctx.strokeStyle = printing ? '#ca8a04' : '#fde047'; ctx.lineWidth = ui * 0.7
          ctx.beginPath(); ctx.moveTo(lx1, ly1); ctx.lineTo(ox, oy); ctx.lineTo(lx2, ly2); ctx.stroke()
        }
      }
      let antes = 0
      for (let k = 12; k >= 1; k--) { // camadas de fora pra dentro formam o degradê
        const alfa = 0.5 * Math.min(1, (centro * intensidadeEm(f.curva, ((t10 * 180) / Math.PI) * ((k - 0.5) / 12))) / i0 / LUX_CHEIO)
        if (alfa <= antes) continue
        ctx.fillStyle = `rgba(250,204,21,${(1 - (1 - alfa) / (1 - antes)).toFixed(3)})`; antes = alfa
        ovalEm((t10 * k) / 12); ctx.fill()
      }
      ctx.strokeStyle = printing ? '#ca8a04' : '#fde047'; ctx.lineWidth = ui; ctx.setLineDash([4 * ui, 3 * ui])
      ovalEm(t50); ctx.stroke()
      const [sx, sy] = toScreen(x, y, w, h), [tx, ty] = toScreen(cx, cy, w, h)
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(tx, ty); ctx.stroke(); ctx.setLineDash([])
      ctx.fillStyle = printing ? '#a16207' : '#fde047'; ctx.beginPath(); ctx.arc(tx, ty, 2 * ui, 0, Math.PI * 2); ctx.fill()
      if (Math.hypot(tx - sx, ty - sy) > 18 * ui) { ctx.font = `${Math.round(10 * (printing ? 0.6 : 1))}px sans-serif`; ctx.fillText(`${Math.round(centro)} lx${a.naParede ? ' na parede' : ''}`, tx + 5 * ui, ty - 5 * ui) }
      ctx.restore()
    }
    // facho de luz das luminárias (por baixo dos blocos)
    if (printing ? plot.luz : verLuz) {
      for (const c of ed.cp) {
        const l = luzDoItem(c.spec?.luz, model.objs[c.src]?.name, c.spec?.name); if (!l || !(l.ies || l.fluxo) || !model.objs[c.src] || !layerVis[model.objs[c.src].layer]) continue
        const f = fachoDe(l); if (!(f.e0 > 0)) continue
        const cen = centroDoBloco(c.src, c.xf), [sx, sy] = toScreen(...cen, w, h)
        if (c.spec?.aim && c.spec.aim.incl > 0) { fachoInclinado(l, f, c.spec.aim, cen[0], cen[1]); continue }
        const R = ((f.r10 * 1.15) / model.unitToMeters) * scale
        if (R < 2 || sx < -R || sy < -R || sx > w + R || sy > h + R) continue
        ctx.save(); clipSala(cen[0], cen[1])
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R)
        for (let k = 0; k <= 10; k++) g.addColorStop(k / 10, `rgba(250,204,21,${(0.5 * Math.min(1, lux(l, (f.r10 * 1.15 * k) / 10, f.curva) / LUX_CHEIO)).toFixed(3)})`) // cor pela quantidade de luz (lux), não relativa
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, R, 0, Math.PI * 2); ctx.fill()
        const r50 = (f.r50 / model.unitToMeters) * scale
        ctx.setLineDash([4 * ui, 3 * ui]); ctx.strokeStyle = printing ? '#ca8a04' : '#fde047'; ctx.lineWidth = ui
        ctx.beginPath(); ctx.arc(sx, sy, r50, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([])
        if (r50 > 25 * ui) { ctx.fillStyle = printing ? '#a16207' : '#fde047'; ctx.font = `${Math.round(10 * (printing ? 0.6 : 1))}px sans-serif`; ctx.fillText(`${Math.round(f.e0)} lx`, sx + r50 * 0.72, sy - r50 * 0.72) }
        ctx.restore()
      }
    }
    if (!printing && calcRes && mapaLux && model && rad && verTeto) { // teto: luminância (a fonte visível da sanca)
      const u = model.unitToMeters, Lmax = Math.max(1, ...rad.teto.map(c => c.L))
      for (const c of rad.teto) {
        const t = Math.min(1, c.L / Lmax), [sx, sy] = toScreen(c.x / u - c.l / u / 2, c.y / u + c.l / u / 2, w, h)
        ctx.fillStyle = `rgb(${Math.round(60 + 195 * t)},${Math.round(50 + 170 * t)},${Math.round(40 + 40 * t)})`; ctx.globalAlpha = 0.7
        ctx.fillRect(sx, sy, (c.l / u) * scale + 0.6, (c.l / u) * scale + 0.6)
      }
      ctx.globalAlpha = 1
    } else if (!printing && calcRes && mapaLux && model) { // mapa de iluminância do ambiente (cores falsas pela meta)
      const u = model.unitToMeters, pv = (rad ? rad.passo : calcRes.passoVisual) / u
      for (const c of rad ? rad.piso : calcRes.visual) {
        const [sx, sy] = toScreen(c.x / u - pv / 2, c.y / u + pv / 2, w, h)
        ctx.fillStyle = corFalsa(c.e, calcPar.meta); ctx.globalAlpha = 0.6
        ctx.fillRect(sx, sy, pv * scale + 0.6, pv * scale + 0.6)
      }
      ctx.globalAlpha = 1
      ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'
      if (pv * scale > 2) for (const c of rad ? rad.piso.filter(q => Math.hypot(q.x - Math.round(q.x), q.y - Math.round(q.y)) < pv * u * 0.75) : calcRes.coarse) { const [sx, sy] = toScreen(c.x / u, c.y / u, w, h); ctx.fillStyle = '#fff'; ctx.fillText(String(Math.round(c.e)), sx, sy + 3) }
      if (rad) for (const q of rad.fitaVista) { const [sx, sy] = toScreen(q.x / u, q.y / u, w, h); ctx.fillStyle = q.z < 1.3 ? '#ef4444' : '#f97316'; ctx.beginPath(); ctx.arc(sx, sy, 2.5, 0, Math.PI * 2); ctx.fill() }
      const marca = (p: [number, number], txt: string, cor: string) => { const [sx, sy] = toScreen(p[0] / u, p[1] / u, w, h); ctx.strokeStyle = cor; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = cor; ctx.fillText(txt, sx, sy - 11) }
      const mm = rad ? rad.m : calcRes.m
      marca(mm.pMin, `mín ${Math.round(mm.emin)}`, '#60a5fa'); marca(mm.pMax, `máx ${Math.round(mm.emax)}`, '#f87171')
      ctx.textAlign = 'start'
    }
    if (printing ? plot.luz : verLuz) { // efeito de luz das fitas e perfis
      for (const s of ed.shapes) {
        const l0 = (s.kind === 'perfil' || s.kind === 'fita') && !s.vertical ? s.spec?.luzLin : undefined
        if (!l0 || !(l0.lmm > 0) || l0.vista) continue
        const l = efetiva(l0, s.kind === 'perfil')
        const ef = efeitoDe(l); if (!(ef.pico > 0)) continue
        const u = model.unitToMeters, ld = l.lado ?? 1
        const a0 = Math.min(ef.desde, 0), a1 = Math.max(ef.ate, 0)
        let maior = -1, rot: [number, number] = [0, 0]
        for (let i = 0; i + 3 < s.pts.length; i += 2) {
          const ax = s.pts[i], ay = s.pts[i + 1], bx = s.pts[i + 2], by = s.pts[i + 3], L = Math.hypot(bx - ax, by - ay)
          if (L < 1e-9) continue
          const nx = (-(by - ay) / L) * ld, ny = ((bx - ax) / L) * ld
          const P = (x: number, y: number, d: number) => toScreen(x + (nx * d) / u, y + (ny * d) / u, w, h)
          const [g0x, g0y] = P(ax, ay, a0), [g1x, g1y] = P(ax, ay, a1)
          if (Math.hypot(g1x - g0x, g1y - g0y) < 2) continue
          // a luz não atravessa parede: recorta no ambiente da fita, e o que passaria dele volta pra dentro (a parede rebate)
          const sala = salaDaFita(ed.shapes.filter(isRoom).map(r => r.pts), (ax + bx) / 2, (ay + by) / 2, nx, ny, 1 / u)
          const paredes = sala ? paredesDaLinha(sala.map((v: number) => v * u), [ax * u, ay * u], [bx * u, by * u], ld, abertasDe(ed.shapes, sala)) : null
          const g = ctx.createLinearGradient(g0x, g0y, g1x, g1y)
          for (let k = 0; k <= 24; k++) { const d = a0 + ((a1 - a0) * k) / 24; g.addColorStop(k / 24, `rgba(250,204,21,${(0.5 * Math.min(1, (paredes ? luxComParede(l, d, paredes.frente, paredes.tras, calcPar.rp) : luxLinear(l, d)) / LUX_CHEIO)).toFixed(3)})`) }
          ctx.save()
          if (sala) recortar(sala)
          ctx.fillStyle = g; ctx.beginPath()
          ;[P(ax, ay, a0), P(bx, by, a0), P(bx, by, a1), P(ax, ay, a1)].forEach(([X, Y], k) => (k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y)))
          ctx.closePath(); ctx.fill()
          // pontas: a luz também escapa além das extremidades (fonte de comprimento finito), com metade da intensidade no fim
          const [sAx, sAy] = P(ax, ay, 0), [sBx, sBy] = P(bx, by, 0)
          const sl = Math.hypot(sBx - sAx, sBy - sAy) || 1, tx = (sBx - sAx) / sl, ty = (sBy - sAy) / sl
          for (const [ex, ey, dir] of [[sAx, sAy, -1], [sBx, sBy, 1]] as const) for (const sg of [1, -1]) {
            const dmax = sg > 0 ? a1 : -a0; if (!(dmax > 0)) continue
            const R = (dmax / u) * scale, [qx, qy] = P(ax, ay, sg * 1), [oX, oY] = P(ax, ay, 0)
            const nl = Math.hypot(qx - oX, qy - oY) || 1, vx = (qx - oX) / nl, vy = (qy - oY) / nl
            const gx = tx * dir, gy = ty * dir
            ctx.save(); ctx.beginPath()
            ctx.moveTo(ex, ey); ctx.lineTo(ex + gx * R, ey + gy * R); ctx.lineTo(ex + gx * R + vx * R, ey + gy * R + vy * R); ctx.lineTo(ex + vx * R, ey + vy * R); ctx.closePath(); ctx.clip()
            const rg = ctx.createRadialGradient(ex, ey, 0, ex, ey, R)
            for (let k = 0; k <= 24; k++) rg.addColorStop(k / 24, `rgba(250,204,21,${(0.25 * Math.min(1, luxLinear(l, (sg * dmax * k) / 24) / LUX_CHEIO)).toFixed(3)})`)
            ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(ex, ey, R, 0, Math.PI * 2); ctx.fill(); ctx.restore()
          }
          ctx.restore()
          // o número de lux fica do lado de dentro
          const fora = sala && !pointInPoly(sala, (ax + bx) / 2 + (nx * ef.xPico) / u, (ay + by) / 2 + (ny * ef.xPico) / u)
          if (L > maior) { maior = L; rot = P((ax + bx) / 2, (ay + by) / 2, fora ? -ef.xPico : ef.xPico) }
        }
        if (maior > 0) { ctx.fillStyle = printing ? '#a16207' : '#fde047'; ctx.font = `${Math.round(10 * (printing ? 0.6 : 1))}px sans-serif`; ctx.fillText(`${Math.round(ef.pico)} lx`, rot[0] + 4 * ui, rot[1] - 4 * ui) }
      }
    }
    if (!printing) pontaFacho.current = null
    const luzDeCorte = () => { // vista/corte, perfil 45° e facho desenhado: a direção da luz
      const u = model.unitToMeters, comLuz = printing ? plot.luz : verLuz
      let linhas: Seg4[] | null = null
      const tracos = () => { if (!linhas) { const t: Seg4[] = []; cadaTraco(q => t.push(q)); linhas = t } return linhas }
      const seta = (x: number, y: number, nx: number, ny: number) => {
        const [a, b] = toScreen(x + (nx * 0.03) / u, y + (ny * 0.03) / u, w, h), [c, d] = toScreen(x + (nx * 0.14) / u, y + (ny * 0.14) / u, w, h)
        const L = Math.hypot(c - a, d - b); if (L < 4) return
        const tx = (c - a) / L, ty = (d - b) / L, p = L * 0.35
        ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.moveTo(c - tx * p - ty * p * 0.7, d - ty * p + tx * p * 0.7); ctx.lineTo(c, d); ctx.lineTo(c - tx * p + ty * p * 0.7, d - ty * p - tx * p * 0.7); ctx.stroke()
      }
      for (const s of ed.shapes) {
        if (s.kind === 'line' && s.facho45) { // perfil 45° visto de ponta: o símbolo e o leque de luz
          const [x, y, ex, ey] = s.pts, R = Math.hypot(ex - x, ey - y)
          const [cx, cy] = toScreen(x, y, w, h), [fx, fy] = toScreen(ex, ey, w, h), r = Math.hypot(fx - cx, fy - cy), a0 = Math.atan2(fy - cy, fx - cx)
          if (r < 2 || !R) continue
          if (comLuz) { // lava o nicho: cada raio vai até a parede ou prateleira que encontrar
            const leque = lequeNoNicho(x, y, Math.atan2(ey - y, ex - x), (Math.PI * 2) / 3, tracos(), 0.03 / u, 3 / u)
            const [mx, my] = toScreen(x + leque.maior, y, w, h), alc = Math.max(1, Math.abs(mx - cx))
            // fita mais forte: mais brilho e a luz chega mais longe antes de apagar
            const k = Math.max(0.25, Math.min(1.4, Math.sqrt((s.forca ?? 9.6) / 9.6))), cor = (a: number) => `rgba(250,204,21,${Math.min(0.95, a).toFixed(3)})`
            const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, alc); g.addColorStop(0, cor(0.7 * k)); g.addColorStop(0.5, cor(0.32 * k * k)); g.addColorStop(1, cor(0.1 * k * k))
            ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx, cy)
            for (const [px, py] of leque.pontas) { const [X, Y] = toScreen(px, py, w, h); ctx.lineTo(X, Y) }
            ctx.closePath(); ctx.fill()
          }
          if (!printing && sel.length === 1 && sel[0] === 's' + s.id) pontaFacho.current = { id: s.id, ox: x, oy: y, nx: 0, ny: 0, x: ex, y: ey }
          ctx.strokeStyle = printing ? '#ca8a04' : '#fde047'; ctx.lineWidth = ui
          for (const k of [-1, 0, 1]) { const a = a0 + (k * Math.PI) / 6; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * Math.min(r, (0.14 / u) * scale), cy + Math.sin(a) * Math.min(r, (0.14 / u) * scale)); ctx.stroke() }
          const q = Math.max(3, (0.035 / u) * scale)
          ctx.strokeStyle = sel.includes('s' + s.id) && !printing ? SEL : naFolha(s.stroke); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, q, a0 - Math.PI / 4, a0 + Math.PI / 4); ctx.moveTo(cx + Math.cos(a0 - Math.PI / 4) * q, cy + Math.sin(a0 - Math.PI / 4) * q); ctx.lineTo(cx, cy); ctx.lineTo(cx + Math.cos(a0 + Math.PI / 4) * q, cy + Math.sin(a0 + Math.PI / 4) * q); ctx.stroke()
          continue
        }
        const l = (s.kind === 'perfil' || s.kind === 'fita') && !s.vertical ? s.spec?.luzLin : undefined
        if (!l || (!l.vista && !l.inclinado)) continue
        for (let i = 0; i + 3 < s.pts.length; i += 2) {
          const ax = s.pts[i], ay = s.pts[i + 1], bx = s.pts[i + 2], by = s.pts[i + 3], L = Math.hypot(bx - ax, by - ay)
          if (L < 1e-9) continue
          let n: [number, number] | null
          if (l.vista) n = normalPara(ax, ay, bx, by, l.vista)
          else { const ld = l.lado ?? 1; n = [(-(by - ay) / L) * ld, ((bx - ax) / L) * ld] }
          if (!n) continue
          const [nx, ny] = n
          if (l.vista) { // o nicho é medido no próprio desenho: até a primeira linha no caminho da luz
            const N = 16, max = 3 / u, pos: [number, number][] = [], ds: number[] = []
            for (let k = 0; k <= N; k++) {
              const t = 0.005 + (k / N) * 0.99, x = ax + (bx - ax) * t, y = ay + (by - ay) * t
              pos.push([x, y]); ds.push(ateObstaculo(x, y, nx, ny, tracos(), 0.08 / u, max))
            }
            const m = medirNicho(ds, max)
            const manual = s.alcanceVista // puxado à mão vale mais que o medido
            const altura = manual ?? (m.altura !== null ? Math.round(m.altura * u * 100) / 100 : l.nicho ?? null)
            const alcance = manual ? manual / u : m.altura ?? (l.nicho ?? 1.2) / u
            const fim = pos.map(([x, y], k): [number, number] => { const d = manual ? alcance : Math.min(m.cortadas[k], alcance * 1.03); return [x + nx * d, y + ny * d] })
            if (!printing && i === 0 && sel.length === 1 && sel[0] === 's' + s.id) {
              const mx = (ax + bx) / 2, my = (ay + by) / 2
              pontaFacho.current = { id: s.id, ox: mx, oy: my, nx, ny, x: mx + nx * alcance, y: my + ny * alcance }
            }
            if (comLuz) {
              const [g0x, g0y] = toScreen(ax, ay, w, h), [g1x, g1y] = toScreen(ax + nx * alcance, ay + ny * alcance, w, h)
              const g = ctx.createLinearGradient(g0x, g0y, g1x, g1y); g.addColorStop(0, 'rgba(250,204,21,0.55)'); g.addColorStop(1, 'rgba(250,204,21,0.05)')
              ctx.fillStyle = g; ctx.beginPath()
              ;[[ax, ay] as [number, number], ...fim, [bx, by] as [number, number]].forEach(([x, y], k) => { const [X, Y] = toScreen(x, y, w, h); if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y) })
              ctx.closePath(); ctx.fill()
              const altoPx = Math.hypot(g1x - g0x, g1y - g0y), fonte = Math.round(10 * (printing ? 0.6 : 1))
              const e = altura && i === 0 ? efeitoLinear({ ...efetiva(l, s.kind === 'perfil'), nicho: altura }).pico : 0
              if (e > 0 && altoPx > fonte * 3) {
                const [tx, ty] = toScreen((ax + bx) / 2 + nx * alcance * 0.75, (ay + by) / 2 + ny * alcance * 0.75, w, h)
                ctx.fillStyle = printing ? '#a16207' : '#fde047'; ctx.font = `${fonte}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(`${Math.round(e)} lx · ${Math.round(altura! * 100)} cm`, tx, ty); ctx.textAlign = 'start'
              }
            }
          }
          ctx.strokeStyle = printing ? '#ca8a04' : '#fde047'; ctx.lineWidth = 1.2 * ui
          const qtd = Math.max(1, Math.round((L * u) / 0.5))
          for (let k = 0; k < qtd; k++) { const t = (k + 0.5) / qtd; seta(ax + (bx - ax) * t, ay + (by - ay) * t, nx, ny) }
          if (l.inclinado && i === 0) {
            const [tx, ty] = toScreen((ax + bx) / 2 + (nx * 0.22) / u, (ay + by) / 2 + (ny * 0.22) / u, w, h), px = (0.1 / u) * scale
            if (px >= minLegivel) { ctx.fillStyle = printing ? '#a16207' : '#fde047'; ctx.font = `${Math.min(px, 14)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('45°', tx, ty); ctx.textAlign = 'start' }
          }
        }
      }
    }
    if (printing ? plot.luz : verLuz) { // facho dos spots/lineares do trilho
      for (const s of ed.shapes) {
        if ((s.kind !== 'trilho' && s.kind !== 'perfil') || !s.itens?.length) continue
        for (const it of s.itens) {
          const sp = s.specs?.[it.t], l = it.t === 'spot' ? luzDoSpot(sp?.luz, sp?.name) : luzDoItem(sp?.luz, sp?.name); if (!l || !(l.ies || l.fluxo)) continue
          const f = fachoDe(l); if (!(f.e0 > 0)) continue
          const q = pontoEm(s.pts, it.f)
          const [sx, sy] = toScreen(q.x, q.y, w, h)
          const aim = aimDoItem(it, q)
          if (aim && aim.incl > 0) { fachoInclinado(l, f, aim, q.x, q.y); continue }
          const R = ((f.r10 * 1.15) / model.unitToMeters) * scale
          if (R < 2 || sx < -R || sy < -R || sx > w + R || sy > h + R) continue
          ctx.save(); clipSala(q.x, q.y)
          const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R)
          for (let k = 0; k <= 10; k++) g.addColorStop(k / 10, `rgba(250,204,21,${(0.5 * Math.min(1, lux(l, (f.r10 * 1.15 * k) / 10, f.curva) / LUX_CHEIO)).toFixed(3)})`)
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, R, 0, Math.PI * 2); ctx.fill()
          const r50 = (f.r50 / model.unitToMeters) * scale
          ctx.setLineDash([4 * ui, 3 * ui]); ctx.strokeStyle = printing ? '#ca8a04' : '#fde047'; ctx.lineWidth = ui
          ctx.beginPath(); ctx.arc(sx, sy, r50, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([])
          if (r50 > 25 * ui) { ctx.fillStyle = printing ? '#a16207' : '#fde047'; ctx.font = `${Math.round(10 * (printing ? 0.6 : 1))}px sans-serif`; ctx.fillText(`${Math.round(f.e0)} lx`, sx + r50 * 0.72, sy - r50 * 0.72) }
          ctx.restore()
        }
      }
    }
    // 4) movidos e cópias
    for (const k of Object.keys(ed.ov)) { const v = ed.ov[Number(k)]; if (v) drawInst(Number(k), v, selSet.has('o' + k)) }
    // seleção de objetos ainda no lugar
    for (const k of Array.from(selSet)) if (k[0] === 'o' && !dirty(Number(k.slice(1)))) drawInst(Number(k.slice(1)), ID6, true)

    // 5) formas desenhadas
    const shapePath = (s: Shape) => {
      ctx.beginPath()
      if (s.kind === 'circle') { const [x, y] = toScreen(s.pts[0], s.pts[1], w, h); ctx.arc(x, y, s.pts[2] * scale, 0, Math.PI * 2) }
      else {
        for (let i = 0; i < s.pts.length; i += 2) { const [x, y] = toScreen(s.pts[i], s.pts[i + 1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }
        if (s.kind === 'rect') ctx.closePath()
      }
    }
    // ambientes por baixo de tudo que foi desenhado
    // o que os nomes dos ambientes não devem cobrir: números das cotas, luminárias, spots e fontes (caixas na tela)
    let tapar: [number, number, number, number][] | null = null
    const fonteCota = 8.5 * ui
    const textoDaCota = (d: Dim) => fmtM(dimGeom(d).len * model.unitToMeters).replace(/\s*m$/, '') // na planta a cota sai sem o "m"
    const viraCota = (a: number) => (print?.giro ? deCabecaPraBaixo(a, print.giro) : a > Math.PI / 2 + 0.01 || a < -Math.PI / 2 + 0.01)
    let layout: { dims: Dim[]; rotulos: ReturnType<typeof posicionarRotulos> } | null = null
    /** Que cotas aparecem e onde vai o número de cada uma. */
    const cotasNaFolha = () => {
      if (layout) return layout
      if (printing && plotOverride.current?.semCotas) return (layout = { dims: [], rotulos: new Map() })
      const u = model.unitToMeters, todas = printing ? ed.dims : dimsNaTela(ed), salas = ed.shapes.filter(isRoom)
      const centros = luminariasDe(ed).map(c => centroDoBloco(c.src, c.xf))
      // só cota de luminária é escondida por repetição: a que você faz à mão sempre aparece
      const daLuz = todas.filter(d => centros.some(c => Math.hypot(d.ax - c[0], d.ay - c[1]) <= 0.05 / u))
      const fora = cotasRepetidas(daLuz.map(d => ({ id: d.id, a: [d.ax, d.ay], b: [d.bx, d.by], grupo: String(salas.find(r => pointInPoly(r.pts, (d.ax + d.bx) / 2, (d.ay + d.by) / 2))?.id ?? '') })), 0.025 / u, 4 / u)
      const dims = todas.filter(d => !fora.has(d.id) || selSet.has('d' + d.id))
      const luzes: Caixa[] = ed.cp.flatMap(c => {
        const o = model.objs[c.src]; if (o?.kind !== 'LIB' || ehMovel(o.name)) return []
        const [x0, y0, x1, y1] = o.bbox, xf = xfNaPlanta(o.name, c.xf, scale, 14 * ui, escalaReal, o.bbox[2] - o.bbox[0])
        const q = [ap6(xf, x0, y0), ap6(xf, x1, y1), ap6(xf, x0, y1), ap6(xf, x1, y0)].map(p => toScreen(p[0], p[1], w, h))
        return [[Math.min(...q.map(p => p[0])), Math.min(...q.map(p => p[1])), Math.max(...q.map(p => p[0])), Math.max(...q.map(p => p[1]))] as Caixa]
      })
      const linhas = dims.map(d => { const g = dimGeom(d); return { id: d.id, p1: toScreen(g.p1[0], g.p1[1], w, h) as [number, number], p2: toScreen(g.p2[0], g.p2[1], w, h) as [number, number], texto: textoDaCota(d) } })
      return (layout = { dims, rotulos: posicionarRotulos(linhas, fonteCota, luzes, viraCota) })
    }
    const obstaculosDosNomes = () => {
      if (tapar) return tapar
      const t: [number, number, number, number][] = [], u = model.unitToMeters
      const em = (x: number, y: number, r: number) => { const [a, b] = toScreen(x, y, w, h); t.push([a - r, b - r, a + r, b + r]) }
      for (const r of Array.from(cotasNaFolha().rotulos.values())) t.push(r.caixa)
      for (const c of ed.cp) {
        const o = model.objs[c.src]; if (o?.kind !== 'LIB' || ehMovel(o.name)) continue
        const [x0, y0, x1, y1] = o.bbox, q = [ap6(c.xf, x0, y0), ap6(c.xf, x1, y1), ap6(c.xf, x0, y1), ap6(c.xf, x1, y0)].map(p => toScreen(p[0], p[1], w, h))
        t.push([Math.min(...q.map(p => p[0])), Math.min(...q.map(p => p[1])), Math.max(...q.map(p => p[0])), Math.max(...q.map(p => p[1]))])
      }
      for (const s of ed.shapes) {
        if (s.kind === 'fonte') em(s.pts[0], s.pts[1], Math.max(6, (0.1 / u) * scale))
        for (const it of s.itens ?? []) { const q = pontoEm(s.pts, it.f); em(q.x, q.y, Math.max(5, (0.09 / u) * scale)) }
      }
      return (tapar = t)
    }
    for (const s of [...ed.shapes].sort((a, b) => Number(isRoom(b)) - Number(isRoom(a)))) {
      const on = selSet.has('s' + s.id)
      if (isRoom(s)) {
        if (printing ? !plot.ambientes : !verAmbientes && !on) continue
        const [lx, ly] = roomLabel(s)
        const [tx, ty] = toScreen(lx, ly, w, h)
        const m2 = `${(polyArea(s.pts) * model.unitToMeters ** 2).toFixed(2).replace('.', ',')} m²`
        const px = printing ? 5.5 : 12
        if (!printing) { // no papel sai só o nome e a área, como nas pranchas
          ctx.beginPath()
          for (let i = 0; i < s.pts.length; i += 2) { const [x, y] = toScreen(s.pts[i], s.pts[i + 1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }
          ctx.closePath()
          ctx.globalAlpha = on ? 0.22 : 0.1; ctx.fillStyle = s.stroke; ctx.fill(); ctx.globalAlpha = 1
          ctx.strokeStyle = on ? SEL : s.stroke; ctx.lineWidth = on ? 2 : 1; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([])
          const marcando = tool === 'abrir' && abrirId === s.id
          for (let i = 0; i < s.pts.length / 2; i++) {
            const aberta = s.abertas?.includes(i); if (!aberta && !marcando) continue
            const j = (i * 2 + 2) % s.pts.length, [x0, y0] = toScreen(s.pts[i * 2], s.pts[i * 2 + 1], w, h), [x1, y1] = toScreen(s.pts[j], s.pts[j + 1], w, h)
            ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1)
            ctx.strokeStyle = BG; ctx.lineWidth = marcando ? 7 : 4; ctx.stroke()
            ctx.strokeStyle = aberta ? '#38bdf8' : '#f59e0b'; ctx.lineWidth = marcando ? 5 : 2.5; ctx.setLineDash(aberta ? [3, 7] : []); ctx.stroke(); ctx.setLineDash([])
          }
        }
        ctx.textAlign = 'center'
        ctx.save(); ctx.translate(tx, ty)
        if (print?.giro) ctx.rotate((-print.giro * Math.PI) / 180) // com a planta girada, o nome do ambiente continua em pé
        // o nome quebra em linhas e diminui até caber dentro do próprio ambiente
        const peso = printing ? '' : 'bold ', gr = ((print?.giro ?? 0) * Math.PI) / 180, cg = Math.cos(gr), sg = Math.sin(gr)
        const local: number[] = [] // contorno do ambiente nas coordenadas do texto (que fica sempre em pé)
        for (let i = 0; i < s.pts.length; i += 2) { const [x, y] = toScreen(s.pts[i], s.pts[i + 1], w, h), dx = x - tx, dy = y - ty; local.push(dx * cg - dy * sg, dx * sg + dy * cg) }
        ctx.font = `${peso}100px sans-serif`
        const rot = rotuloNoAmbiente({ poly: local, nome: (s.text ?? '').toUpperCase(), area: m2, base: px, min: printing ? 2.2 : 6, medir: t => ctx.measureText(t).width / 100, fixo: !!s.rotulo, obstaculos: obstaculosDosNomes().map(([x0, y0, x1, y1]) => { // nas coordenadas do texto
          const q = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [(x - tx) * cg - (y - ty) * sg, (x - tx) * sg + (y - ty) * cg])
          return [Math.min(...q.map(p => p[0])), Math.min(...q.map(p => p[1])), Math.max(...q.map(p => p[0])), Math.max(...q.map(p => p[1]))] as [number, number, number, number]
        }) })
        if (!printing) posNomes.current.set(s.id, toWorld(tx + rot.x, ty + (rot.linhas[0].y + rot.linhas[rot.linhas.length - 1].y) / 2, w, h))
        if (rot.cabe || printing || on) { // na tela, ambiente pequeno demais no zoom atual fica sem nome (aparece ao aproximar)
          ctx.textBaseline = 'middle'
          for (const l of rot.linhas) {
            ctx.font = `${peso}${l.tamanho}px sans-serif`
            if (!printing) { ctx.lineWidth = 3; ctx.strokeStyle = BG; ctx.strokeText(l.texto, rot.x, l.y) }
            ctx.fillStyle = printing ? '#111111' : on ? SEL : s.stroke; ctx.fillText(l.texto, rot.x, l.y)
          }
          ctx.textBaseline = 'alphabetic'
        }
        ctx.restore()
        ctx.textAlign = 'start'
        continue
      }
      if (s.kind === 'legenda') {
        if (printing && plot.legenda) continue // a folha já tem a legenda
        const hh = s.h ?? 0.2
        const list = items
        const l = legendLayout(list, hh)
        const [x0, y0] = s.pts
        const S = (x: number, y: number) => toScreen(x, y, w, h)
        const [ax, ay] = S(x0, y0), [bx, by] = S(x0 + l.width, y0 - l.height)
        const color = on ? SEL : s.stroke
        ctx.fillStyle = bg; ctx.fillRect(ax, ay, bx - ax, by - ay)
        ctx.strokeStyle = color; ctx.lineWidth = on ? 2 : 1; ctx.strokeRect(ax, ay, bx - ax, by - ay)
        const linha = (x1: number, y1: number, x2: number, y2: number) => { const [a, b] = S(x1, y1), [c, d] = S(x2, y2); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke() }
        const texto = (t: string, x: number, y: number, size: number) => { const [a, b] = S(x, y); drawText(t, a, b, size * scale, 0, color) }
        texto('LEGENDA DE ILUMINAÇÃO', x0 + hh * 0.8, y0 - l.titleH * 0.68, hh * 1.25)
        ctx.lineWidth = 1
        linha(x0, y0 - l.titleH, x0 + l.width, y0 - l.titleH)
        linha(x0, y0 - l.titleH - l.headH, x0 + l.width, y0 - l.titleH - l.headH)
        let cx = x0
        l.widths.forEach((cw, i) => {
          texto(LEGEND_HEADERS[i], cx + hh * 0.5, y0 - l.titleH - l.headH * 0.68, hh * 0.85)
          if (i > 0) linha(cx, y0 - l.titleH, cx, y0 - l.height)
          cx += cw
        })
        if (!list.length) texto('Nenhum item adicionado ainda', x0 + l.widths[0] + hh * 0.5, y0 - l.titleH - l.headH - l.rowH * 0.6, hh)
        list.forEach((it, r) => {
          const top = y0 - l.titleH - l.headH - r * l.rowH, mid = top - l.rowH / 2
          ctx.strokeStyle = color; ctx.lineWidth = 0.5; linha(x0, top - l.rowH, x0 + l.width, top - l.rowH)
          let tx = x0 + l.widths[0]
          l.rows[r].forEach((cell, i) => { texto(cell, tx + hh * 0.5, mid - hh * 0.35, hh); tx += l.widths[i + 1] })
          ctx.lineWidth = 1
          drawSymbol(it, x0 + l.widths[0] / 2, mid, l.widths[0] * 0.8, l.rowH * 0.75)
        })
        continue
      }
      if (s.kind === 'trilho') {
        const u = model.unitToMeters
        const quad = (x: number, y: number, ux: number, uy: number, comp: number, larg: number) => {
          const a = comp / 2 / u, b = larg / 2 / u, nx = -uy, ny = ux
          ctx.beginPath()
          ;[[a, b], [a, -b], [-a, -b], [-a, b]].forEach(([p, q], i) => { const [sx, sy] = toScreen(x + ux * p + nx * q, y + uy * p + ny * q, w, h); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy) })
          ctx.closePath()
        }
        // o trilho: faixa escura da largura real (no mínimo 3 px)
        const [ax, ay] = toScreen(0, 0, w, h), [bx] = toScreen(TRILHO_LARG / u, 0, w, h)
        ctx.beginPath()
        for (let i = 0; i < s.pts.length; i += 2) { const [x, y] = toScreen(s.pts[i], s.pts[i + 1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }
        ctx.lineJoin = 'miter'; ctx.lineCap = 'butt'
        ctx.strokeStyle = on ? SEL : s.stroke; ctx.lineWidth = Math.max(3, Math.abs(bx - ax)); ctx.stroke()
        void ay
        ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 1; ctx.stroke()
        for (const it of s.itens ?? []) {
          const q = pontoEm(s.pts, it.f)
          if (it.t === 'spot') {
            // spot: adaptador, garfo, corpo e lente, saindo pro lado escolhido
            const ld = it.lado ?? 1, nx = -q.uy * ld, ny = q.ux * ld
            ctx.strokeStyle = on ? SEL : printing ? '#111827' : '#e5e7eb'; ctx.lineWidth = 1
            for (const pl of SPOT_FORMA) {
              ctx.beginPath()
              for (let i = 0; i < pl.length; i += 2) { const [sx, sy] = toScreen(q.x + (q.ux * pl[i] + nx * pl[i + 1]) / u, q.y + (q.uy * pl[i] + ny * pl[i + 1]) / u, w, h); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy) }
              ctx.stroke()
            }
          } else {
            quad(q.x, q.y, q.ux, q.uy, TRILHO_TAM[it.t], TRILHO_LARG * 1.5)
            ctx.fillStyle = it.t === 'difusa' ? '#fde68a' : '#f59e0b'; ctx.fill(); ctx.strokeStyle = '#111827'; ctx.lineWidth = 1.2; ctx.stroke()
            if (it.t === 'pontual') { // pontinhos dos LEDs
              for (const k of [-0.3, -0.1, 0.1, 0.3]) { const [px2, py2] = toScreen(q.x + q.ux * k * TRILHO_TAM.pontual / u * 1, q.y + q.uy * k * TRILHO_TAM.pontual / u, w, h); ctx.beginPath(); ctx.arc(px2, py2, 1.5, 0, Math.PI * 2); ctx.fillStyle = '#fff7d6'; ctx.fill() }
            }
          }
        }
        continue
      }
      if (isTape(s) && s.vertical) { // descida: quadrado (perfil) ou círculo (fita), seta pra baixo e a altura
        const [cx, cy] = toScreen(s.pts[0], s.pts[1], w, h), r = Math.max(6 * ui, ((s.w ?? 0) / 2) * scale)
        const corFita = s.kind === 'perfil' ? s.tapeColor ?? '#f43f5e' : s.stroke, tinta = on ? SEL : printing ? '#111827' : '#e5e7eb'
        ctx.beginPath()
        if (s.kind === 'perfil') { ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy - r); ctx.lineTo(cx + r, cy + r); ctx.lineTo(cx - r, cy + r); ctx.closePath() } else ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.globalAlpha = 0.35; ctx.fillStyle = corFita; ctx.fill(); ctx.globalAlpha = 1
        ctx.strokeStyle = on ? SEL : s.kind === 'perfil' ? s.stroke : corFita; ctx.lineWidth = (on ? 2.5 : 1.8) * ui; ctx.stroke()
        ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.6); ctx.lineTo(cx, cy + r * 0.6); ctx.moveTo(cx - r * 0.4, cy + r * 0.2); ctx.lineTo(cx, cy + r * 0.6); ctx.lineTo(cx + r * 0.4, cy + r * 0.2)
        ctx.strokeStyle = tinta; ctx.lineWidth = 1.5 * ui; ctx.stroke()
        if (!(printing && plot.semMetragem)) {
          const txt = `${tapeMeters(s, model.unitToMeters).toFixed(2).replace('.', ',')} m`
          ctx.save(); ctx.translate(cx, cy); if (print?.giro) ctx.rotate((-print.giro * Math.PI) / 180)
          ctx.font = `bold ${11 * ui}px sans-serif`; ctx.textAlign = 'start'; ctx.textBaseline = 'middle'
          if (!printing) { ctx.lineWidth = 3; ctx.strokeStyle = BG; ctx.strokeText(txt, r + 3 * ui, 0) }
          ctx.fillStyle = tinta; ctx.fillText(txt, r + 3 * ui, 0); ctx.textBaseline = 'alphabetic'; ctx.restore()
        }
        continue
      }
      if (isTape(s)) {
        const pt = (i: number) => toScreen(s.pts[i], s.pts[i + 1], w, h)
        if (s.kind === 'perfil') {
          const q = perfilPoly(s)
          ctx.beginPath()
          for (let i = 0; i < q.length; i += 2) { const [x, y] = toScreen(q[i], q[i + 1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }
          ctx.closePath()
          ctx.globalAlpha = 0.5; ctx.fillStyle = s.stroke; ctx.fill(); ctx.globalAlpha = 1
          ctx.strokeStyle = on ? SEL : s.stroke; ctx.lineWidth = on ? 2.5 : 1.5; ctx.stroke()
        }
        // fita: linha pontilhada (no perfil, no meio dele)
        ctx.beginPath()
        for (let i = 0; i < s.pts.length; i += 2) { const [x, y] = pt(i); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }
        ctx.strokeStyle = on && s.kind === 'fita' ? SEL : s.kind === 'perfil' ? s.tapeColor ?? '#f43f5e' : s.stroke
        ctx.lineWidth = 2; ctx.setLineDash([7, 5]); ctx.stroke(); ctx.setLineDash([])
        for (const it of (s.kind === 'perfil' && s.itens) || []) { // spots encaixados no perfil
          const u = model.unitToMeters, q = pontoEm(s.pts, it.f), ld = it.lado ?? 1, nx = -q.uy * ld, ny = q.ux * ld
          ctx.strokeStyle = on ? SEL : printing ? '#111827' : '#5eead4'; ctx.lineWidth = 1.2
          for (const pl of SPOT_PERFIL_FORMA) {
            ctx.beginPath()
            for (let i = 0; i < pl.length; i += 2) { const [sx, sy] = toScreen(q.x + (q.ux * pl[i] + nx * pl[i + 1]) / u, q.y + (q.uy * pl[i] + ny * pl[i + 1]) / u, w, h); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy) }
            ctx.stroke()
          }
        }
        // emenda: a fita segue até o próximo trecho unido
        if (s.uniao !== undefined && !printing) {
          const g = grupoDe(ed.shapes, s), i = g.findIndex(x => x.id === s.id)
          if (i >= 0 && i < g.length - 1 && g.some(x => selSet.has('s' + x.id))) {
            const [ax, ay, bx, by] = emenda(s, g[i + 1])
            const [a1, b1] = toScreen(ax, ay, w, h), [a2, b2] = toScreen(bx, by, w, h)
            ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.save(); ctx.globalAlpha = 0.45; ctx.lineWidth = 1; ctx.setLineDash([2, 4]); ctx.stroke(); ctx.restore()
          }
        }
        continue
      }
      if (s.soCota) continue // só a cota aparece, desenhada junto das outras cotas
      if (s.kind === 'line' && s.facho45) continue // desenhado junto da direção da luz
      if (s.kind === 'janela') { desenharJanela(ctx, s, (x, y) => toScreen(x, y, w, h), on ? SEL : naFolha(s.stroke), on ? 2.5 : 1.6); continue }
      if (s.kind === 'porta') {
        desenharPorta(ctx, s, (x, y) => toScreen(x, y, w, h), model.unitToMeters, on ? SEL : naFolha(s.stroke), on ? 2.5 : 1.6)
        continue
      }
      if (s.kind === 'area') { // parede preenchida: só a cor, por baixo das linhas
        ctx.beginPath()
        for (let i = 0; i < s.pts.length; i += 2) { const [x, y] = toScreen(s.pts[i], s.pts[i + 1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }
        ctx.closePath(); ctx.fillStyle = s.fill ?? '#888'
        if (s.padrao) {
          ctx.globalAlpha = opacidadeDoFundo(s.padrao); ctx.fill('evenodd'); ctx.globalAlpha = 1
          let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity
          for (let i = 0; i < s.pts.length; i += 2) { const [x, y] = toScreen(s.pts[i], s.pts[i + 1], w, h); a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y) }
          desenharPadrao(s.padrao, ctx, a0, b0, a1, b1, 0.04 * scale / model.unitToMeters, s.fill ?? '#888')
        } else ctx.fill('evenodd')
        if (on) { ctx.strokeStyle = SEL; ctx.lineWidth = 2; ctx.stroke() }
        continue
      }
      if (s.kind === 'fonte') {
        if (!printing && !verDrivers) continue
        if (printing && plotOverride.current?.semFontes) continue // folha do PDF sem fontes (nem o fio até a fita)
        const tape = ed.shapes.find(x => x.id === s.link)
        const color = on ? SEL : naFolha(coresDasFontes(ed.shapes).get(s.id)!)
        if (tape) { // um fio do driver até cada ponto de alimentação (acompanha quando qualquer um se move)
          const al = alimentacaoDe(ed.shapes, s)
          const pontos = al?.fracoes.map(f => ({ f, p: pontoDoPercurso(al.caminho, f) })) ?? []
          if (!pontos.length) pontos.push({ f: 0, p: nearestNoGrupo(ed.shapes, tape, s.pts[0], s.pts[1]) })
          const [a, b] = toScreen(s.pts[0], s.pts[1], w, h), medidas = on || (printing && !!plotOverride.current?.soFontes)
          for (const [vez, { f, p }] of Array.from(pontos.entries())) {
            const [c, d] = toScreen(p[0], p[1], w, h)
            // fio com jeito de fio: sai e chega em curva, alternando o lado pra um não cobrir o outro
            const L = Math.hypot(c - a, d - b) || 1, folga = Math.min(L * 0.22, 45 * ui) * (vez % 2 ? -1 : 1), nx = (-(d - b) / L) * folga, ny = ((c - a) / L) * folga
            ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.setLineDash([4 * ui, 3 * ui]); ctx.beginPath(); ctx.moveTo(a, b)
            ctx.bezierCurveTo(a + (c - a) * 0.3 + nx, b + (d - b) * 0.3 + ny, a + (c - a) * 0.7 - nx, b + (d - b) * 0.7 - ny, c, d); ctx.stroke(); ctx.setLineDash([])
            ctx.fillStyle = color; ctx.beginPath(); ctx.arc(c, d, 3 * ui, 0, Math.PI * 2); ctx.fill()
            if (medidas && al) {
              const txt = `${(f * al.metros).toFixed(1).replace('.', ',')} m`
              ctx.font = `bold ${9 * ui}px sans-serif`; ctx.lineWidth = 3 * ui; ctx.strokeStyle = bg; ctx.strokeText(txt, c + 5 * ui, d - 5 * ui); ctx.fillText(txt, c + 5 * ui, d - 5 * ui)
            }
          }
        }
        if (s.dentro !== undefined) { // dentro de uma luminária: anel em volta dela + etiqueta "Driver"
          const cor = naFolha(coresDasFontes(ed.shapes).get(s.id)!), bb = caixaDaPeca(ed, s.dentro)
          if (bb) {
            const [cx, cy] = toScreen((bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2, w, h)
            const r = raioDoAnel(bb) * scale
            ctx.strokeStyle = cor; ctx.lineWidth = 1.5; ctx.setLineDash([4 * ui, 2 * ui]); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([])
          }
          const q = fontePoly(s), [x0, y0] = toScreen(q[0], q[5], w, h), [x1, y1] = toScreen(q[2], q[1], w, h)
          ctx.fillStyle = bg; ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
          ctx.strokeStyle = on ? SEL : cor; ctx.lineWidth = on ? 2.5 : 1.5; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0)
          const px = (x1 - x0) * 0.24
          if (px >= minLegivel) { // nome e, miúdo embaixo, a referência (potência e tensão)
            const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2
            ctx.fillStyle = cor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `bold ${px}px sans-serif`; ctx.fillText('Driver', xm, ym - px * 0.36)
            ctx.font = `${px * 0.66}px sans-serif`; ctx.fillText(`${s.watts ?? 0}W ${s.volt ?? 12}V`, xm, ym + px * 0.55, (x1 - x0) * 0.9); ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'
          }
          continue
        }
        const q = fontePoly(s)
        const [x0, y0] = toScreen(q[0], q[5], w, h), [x1, y1] = toScreen(q[2], q[1], w, h)
        const cor = coresDasFontes(ed.shapes).get(s.id)!, lw = x1 - x0, lh = y1 - y0
        ctx.fillStyle = bg; ctx.fillRect(x0, y0, lw, lh)
        // bloco padrão: moldura grossa, filete por dentro e "Driver", tudo na cor do modelo
        const b = lw * 0.09, i = lw * 0.14
        ctx.fillStyle = naFolha(cor)
        ctx.fillRect(x0, y0, lw, b); ctx.fillRect(x0, y1 - b, lw, b); ctx.fillRect(x0, y0, b, lh); ctx.fillRect(x1 - b, y0, b, lh)
        ctx.strokeStyle = naFolha(cor); ctx.lineWidth = 1; ctx.strokeRect(x0 + i, y0 + i, lw - 2 * i, lh - 2 * i)
        if (on) { ctx.strokeStyle = SEL; ctx.lineWidth = 2; ctx.strokeRect(x0 - 2, y0 - 2, lw + 4, lh + 4) }
        const px = lw * 0.2
        if (px >= minLegivel) {
          const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2
          ctx.fillStyle = naFolha(cor); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${px}px sans-serif`; ctx.fillText('Driver', xm, ym - px * 0.36)
          ctx.font = `${px * 0.68}px sans-serif`; ctx.fillText(`${s.watts ?? 0}W ${s.volt ?? 12}V`, xm, ym + px * 0.6, lw - 2 * i - 2); ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'
        }
        continue
      }
      if (s.kind === 'text' || s.kind === 'arrow') {
        const color = on ? SEL : s.stroke
        const px = (s.h ?? 0.1) * scale
        const { linhas: lns, alto: altoTxt } = caixaDoTexto(s)
        if (s.fill && (s.text ?? '').trim()) { // balão: fundo com transparência e, se quiser, contorno
          const bp = textPoly(s, 0.25 * (s.h ?? 0.1))
          ctx.beginPath(); for (let i = 0; i < bp.length; i += 2) { const [x, y] = toScreen(bp[i], bp[i + 1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }
          ctx.closePath(); ctx.globalAlpha = s.opac ?? 0.35; ctx.fillStyle = s.fill; ctx.fill(); ctx.globalAlpha = 1
          if (s.borda) { ctx.strokeStyle = on ? SEL : naFolha(s.stroke); ctx.lineWidth = on ? 2 : 1; ctx.lineJoin = 'round'; ctx.stroke(); ctx.lineJoin = 'miter' }
        }
        if (s.kind === 'text') {
          const r = s.rot ?? 0, c = Math.cos(r), sn = Math.sin(r), hh = s.h ?? 0.1
          lns.forEach((ln, i) => { const [x, y] = toScreen(s.pts[0] + i * ESPACO_LINHA * hh * sn, s.pts[1] - i * ESPACO_LINHA * hh * c, w, h); drawText(ln, x, y, px, r, color) })
          continue
        }
        const [tx, ty] = toScreen(s.pts[0], s.pts[1], w, h), [ax, ay] = toScreen(s.pts[s.pts.length - 2], s.pts[s.pts.length - 1], w, h), [bx, by] = toScreen(s.pts[s.pts.length - 4], s.pts[s.pts.length - 3], w, h)
        ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = on ? 2.5 : 1.5
        ctx.beginPath(); for (let i = 0; i < s.pts.length; i += 2) { const [x, y] = toScreen(s.pts[i], s.pts[i + 1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) } ctx.stroke()
        const ang = Math.atan2(ay - by, ax - bx), L = Math.max(7 * ui, px * 0.9)
        ctx.beginPath(); ctx.moveTo(ax, ay)
        ctx.lineTo(ax - L * Math.cos(ang - 0.35), ay - L * Math.sin(ang - 0.35)); ctx.lineTo(ax - L * Math.cos(ang + 0.35), ay - L * Math.sin(ang + 0.35)); ctx.closePath(); ctx.fill()
        if (s.text) {
          const left = s.pts[0] < s.pts[2], gap = px * 0.3
          lns.forEach((ln, i) => {
            ctx.save(); ctx.translate(tx + (left ? -gap : gap), ty - altoTxt * scale / 2 + (i + 0.5) * ESPACO_LINHA * px)
            if (px < minLegivel) { ctx.globalAlpha = 0.55; const bw = Math.max(2, ln.length * px * 0.55); ctx.fillRect(left ? -bw : 0, -Math.max(1, px * 0.4), bw, Math.max(1, px * 0.8)); ctx.globalAlpha = 1 }
            else { ctx.font = `${px}px sans-serif`; ctx.textAlign = left ? 'right' : 'left'; ctx.textBaseline = 'middle'; escrever(ln, px, 0) }
            ctx.restore()
          })
        }
        continue
      }
      shapePath(s)
      if (s.fill && s.kind !== 'line') {
        ctx.fillStyle = s.fill
        const miolo = s.anel ? ed.shapes.find(x => x.id === s.anel && x.kind === 'rect' && x.pts.length === 8) : undefined
        if (miolo) { // parede: o retângulo de fora menos o de dentro
          for (let i = 0; i < 8; i += 2) { const [x, y] = toScreen(miolo.pts[i], miolo.pts[i + 1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }
          ctx.closePath(); ctx.fill('evenodd'); shapePath(s)
        } else if (s.padrao) {
          ctx.globalAlpha = opacidadeDoFundo(s.padrao); ctx.fill(); ctx.globalAlpha = 1
          let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity
          if (s.kind === 'circle') { const [cx, cy] = toScreen(s.pts[0], s.pts[1], w, h), r = s.pts[2] * scale; a0 = cx - r; a1 = cx + r; b0 = cy - r; b1 = cy + r }
          else for (let i = 0; i < s.pts.length; i += 2) { const [x, y] = toScreen(s.pts[i], s.pts[i + 1], w, h); a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y) }
          desenharPadrao(s.padrao, ctx, a0, b0, a1, b1, 0.04 * scale / model.unitToMeters, s.fill); shapePath(s)
        } else ctx.fill()
      }
      if (s.estilo === 'pontilhada') { ctx.lineCap = 'round'; ctx.setLineDash([0.1, 5]) } else if (s.estilo === 'tracejada') ctx.setLineDash([9, 5]); else if (s.dash) ctx.setLineDash([14, 4, 3, 4])
      ctx.strokeStyle = on ? SEL : naFolha(s.stroke); ctx.lineWidth = on ? 2.5 : 1.5; ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt'
    }

    // mouse de quem está com o desenho aberto junto
    if (!printing) aoVivo.cursores.current.forEach(c => {
      if (c.x === null || c.y === null || Date.now() - c.t > 60000) return
      const [x, y] = toScreen(c.x, c.y, w, h)
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 16); ctx.lineTo(x + 4.5, y + 12); ctx.lineTo(x + 11, y + 12); ctx.closePath()
      ctx.fillStyle = c.cor; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke()
      ctx.font = 'bold 11px sans-serif'; const tw = ctx.measureText(c.nome).width
      ctx.fillStyle = c.cor; ctx.fillRect(x + 10, y + 14, tw + 10, 17)
      ctx.fillStyle = '#fff'; ctx.fillText(c.nome, x + 15, y + 26)
    })
    // áreas medidas do ambiente que está em cálculo
    if (!printing && calcRoom?.areas?.length) calcRoom.areas.forEach((a, i) => {
      const on = a.id === areaSel
      ctx.beginPath()
      for (let k = 0; k < a.pts.length; k += 2) { const [x, y] = toScreen(a.pts[k], a.pts[k + 1], w, h); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y) }
      ctx.closePath()
      ctx.fillStyle = on ? 'rgba(56,189,248,0.18)' : 'rgba(56,189,248,0.07)'; ctx.fill()
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = on ? 2 : 1; ctx.setLineDash(on ? [] : [4, 3]); ctx.stroke(); ctx.setLineDash([])
      const [tx, ty] = toScreen(a.pts[0], a.pts[1], w, h), m = areasRes[i]
      const t = `${a.nome}${m ? ` · ${Math.round(m.em)} lx` : ''}`
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'start'; ctx.lineWidth = 3; ctx.strokeStyle = BG; ctx.strokeText(t, tx + 4, ty - 5); ctx.fillStyle = '#7dd3fc'; ctx.fillText(t, tx + 4, ty - 5)
    })
    if (!printing && tool === 'offset' && offsetAlvo) { // linha escolhida pro offset
      ctx.strokeStyle = SEL; ctx.lineWidth = 3; ctx.beginPath()
      const a = offsetAlvo
      if (a.circulo) { const [x, y] = toScreen(a.pts[0], a.pts[1], w, h); ctx.arc(x, y, a.pts[2] * view.current.scale, 0, Math.PI * 2) }
      else { for (let k = 0; k < a.pts.length; k += 2) { const [x, y] = toScreen(a.pts[k], a.pts[k + 1], w, h); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y) } if (a.fechada) ctx.closePath() }
      ctx.stroke()
    }
    // miras dos spots selecionados: arraste a bolinha pra onde a luz deve ir
    if (!printing && tool === 'select') for (const m of miras(ed.shapes, sel)) {
      const [x, y] = toScreen(m.x, m.y, w, h), [x0, y0] = toScreen(m.sx, m.sy, w, h)
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3])
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([])
      ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fillStyle = '#fbbf24'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke()
    }
    // alças das formas desenhadas (linha, retângulo, círculo, área, grupo)
    if (!printing && tool === 'select') {
      const grupo = formasEscolhidas(ed, sel)
      if (grupo) for (const a of alcasDe(grupo)) {
        const [x, y] = toScreen(a.x, a.y, w, h)
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.5
        ctx.fillRect(x - 4, y - 4, 8, 8); ctx.strokeRect(x - 4, y - 4, 8, 8)
      }
    }
    // alças do bloco escolhido: puxar muda o tamanho
    if (!printing && tool === 'select') for (const a of alcasDoBloco(ed, sel)?.alcas ?? []) {
      const [x, y] = toScreen(a.x, a.y, w, h)
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.5
      ctx.fillRect(x - 4, y - 4, 8, 8); ctx.strokeRect(x - 4, y - 4, 8, 8)
    }
    // alças de redimensionar e medida da fita/perfil selecionado
    if (!printing && tool === 'select' && sel.length === 1) {
      const s = ed.shapes.find(x => 's' + x.id === sel[0])
      if (s && (isTape(s) || isRoom(s) || s.kind === 'trilho')) {
        gripsOf(s).forEach(([gx, gy], i) => {
          const [x, y] = toScreen(gx, gy, w, h)
          ctx.fillStyle = s.kind === 'perfil' && i === 2 ? '#fbbf24' : '#2563eb'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1
          ctx.fillRect(x - 5, y - 5, 10, 10); ctx.strokeRect(x - 5, y - 5, 10, 10)
        })
        if (isTape(s)) {
        const [x, y] = toScreen(s.pts[0], s.pts[1], w, h)
        const label = fmtM(tapeMeters(s, model.unitToMeters)) + (s.kind === 'perfil' ? ` × ${((s.w ?? 0) * model.unitToMeters * 100).toFixed(1).replace('.', ',')} cm` : '')
        ctx.font = 'bold 12px sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = BG; ctx.strokeText(label, x + 8, y - 10); ctx.fillStyle = '#fbbf24'; ctx.fillText(label, x + 8, y - 10)
        }
      }
    }
    // centerline: linhas escolhidas em destaque
    if (!printing && (tool === 'centro' || tool === 'fillet')) {
      for (const [seg, color] of [[tool === 'centro' ? centroA : filletA?.q ?? null, '#fbbf24'], [segHover, '#4ade80']] as const) {
        if (!seg) continue
        const [a, b] = toScreen(seg[0], seg[1], w, h), [c, d] = toScreen(seg[2], seg[3], w, h)
        ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke()
      }
    }
    // distribuir luz: parede, fileira e posições antes de confirmar
    if (!printing && tool === 'distribuir' && dist.pts.length) {
      const P = (p: number[]) => toScreen(p[0], p[1], w, h)
      const p2 = dist.pts[1] ?? (cursor ? mirar(cursor.x, cursor.y, shift).p : dist.pts[0])
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2
      const [a, b] = P(dist.pts[0]), [c, d] = P(p2); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke()
      const plano = planoDistribuir()
      if (plano) {
        const [e1, f1] = P([plano.linha[0], plano.linha[1]]), [g1, h1] = P([plano.linha[2], plano.linha[3]])
        ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(e1, f1); ctx.lineTo(g1, h1); ctx.stroke(); ctx.setLineDash([])
        for (const centro of plano.centros) { const [x, y] = P(centro); ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.moveTo(x - 9, y); ctx.lineTo(x + 9, y); ctx.moveTo(x, y - 9); ctx.lineTo(x, y + 9); ctx.stroke() }
      }
    }
    // guias verdes de alinhamento e as referências marcadas
    function desenharGuias(mira: ReturnType<typeof mirar> | null) {
      const r = refs.current
      ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 1.5
      for (const [x0, y0, x1, y1] of r.linhas) { const [a, b] = toScreen(x0, y0, w, h), [c, d] = toScreen(x1, y1, w, h); ctx.globalAlpha = 0.8; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); ctx.globalAlpha = 1 }
      ctx.lineWidth = 1.5
      for (const [px, py] of r.pontos) { const [x, y] = toScreen(px, py, w, h); ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y); ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 6); ctx.stroke() }
      if (!mira?.guias.length) return
      const [mx, my] = toScreen(mira.p[0], mira.p[1], w, h)
      const longe = 2 * (w + h)
      ctx.lineWidth = 1; ctx.setLineDash([3, 4])
      for (const g of mira.guias) { const [x, y] = toScreen(g.x, g.y, w, h); ctx.beginPath(); ctx.moveTo(x - g.ux * longe, y + g.uy * longe); ctx.lineTo(x + g.ux * longe, y - g.uy * longe); ctx.stroke() }
      ctx.setLineDash([])
      ctx.beginPath(); ctx.moveTo(mx - 4, my - 4); ctx.lineTo(mx + 4, my + 4); ctx.moveTo(mx + 4, my - 4); ctx.lineTo(mx - 4, my + 4); ctx.stroke()
      const nomes = mira.guias.map(g => g.tipo).filter(t => t !== 'reto')
      if (nomes.length) { const texto = Array.from(new Set(nomes)).join(' + '); ctx.font = '11px sans-serif'; ctx.lineWidth = 3; ctx.strokeStyle = BG; ctx.strokeText(texto, mx + 10, my + 18); ctx.fillStyle = '#4ade80'; ctx.fillText(texto, mx + 10, my + 18) }
    }
    /** Tudo que é de sobrepor (pela instalação escolhida ou pelo nome do bloco) ganha um contorno pontilhado em volta. */
    /** Setinhas saindo da estante que tem luz: o detalhe (e a contagem) está na própria peça, vista na elevação. */
    function marcaDaEstante(c: Cp) {
      const o = model!.objs[c.src], est = o && lerEstante(o.name)
      if (!est || !layerVis[o.layer]) return
      const r = resumoLuz(est, lerCfg(c.attrs)); if (!r.fitas && !r.spots) return
      const [x0, y0, x1, y1] = o.bbox, passo = 0.22 / model!.unitToMeters
      const P = (x: number, y: number) => { const [a, b] = ap6(c.xf, x, y); return toScreen(a, b, w, h) }
      ctx.save(); ctx.strokeStyle = '#d97706'; ctx.fillStyle = '#d97706'; ctx.lineWidth = 1.5 * Math.max(0.6, ui)
      for (const k of [0.2, 0.5, 0.8]) {
        const x = x0 + (x1 - x0) * k, [a, b] = P(x, y0), [cc, d] = P(x, y0 - passo), ang = Math.atan2(d - b, cc - a), t = 6 * ui
        ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(cc, d); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(cc, d); ctx.lineTo(cc - t * Math.cos(ang - 0.5), d - t * Math.sin(ang - 0.5)); ctx.lineTo(cc - t * Math.cos(ang + 0.5), d - t * Math.sin(ang + 0.5)); ctx.closePath(); ctx.fill()
      }
      const [tx, ty] = P((x0 + x1) / 2, y0 - passo * 1.6)
      ctx.font = `bold ${Math.max(7, 11 * ui)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(`LED estante · ${r.fitas + r.spots} nichos`, tx, ty); ctx.restore()
    }
    const naPlanta = (c: Cp): M6 => xfNaPlanta(model!.objs[c.src]?.name ?? '', c.xf, scale, 14 * ui, escalaReal, (model!.objs[c.src]?.bbox[2] ?? 0) - (model!.objs[c.src]?.bbox[0] ?? 0))
    function contornoDeSobrepor(c: Cp) {
      const o = model!.objs[c.src]
      if (!o || o.kind !== 'LIB' || ehMovel(o.name) || !layerVis[o.layer] || !/sobrepor/i.test(`${c.spec?.mounting ?? ''} ${o.name}`)) return
      const [x0, y0, x1, y1] = o.bbox, folga = Math.min(x1 - x0, y1 - y0) * 0.16
      const xf = naPlanta(c), P = (x: number, y: number) => { const [a, b] = ap6(xf, x, y); return toScreen(a, b, w, h) }
      ctx.save(); ctx.beginPath()
      if (/redondo/i.test(o.name)) {
        const [cx, cy] = P((x0 + x1) / 2, (y0 + y1) / 2), [bx, by] = P(x1 + folga, (y0 + y1) / 2)
        ctx.arc(cx, cy, Math.hypot(bx - cx, by - cy), 0, Math.PI * 2)
      } else {
        [P(x0 - folga, y0 - folga), P(x1 + folga, y0 - folga), P(x1 + folga, y1 + folga), P(x0 - folga, y1 + folga)].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
        ctx.closePath()
      }
      // traço proporcional à peça na tela/papel: em peça pequena o pontilhado grosso escondia o desenho
      const [ax, ay] = P(x0, y0), [bx, by] = P(x1, y0), [cx2, cy2] = P(x0, y1)
      const lado = Math.min(Math.hypot(bx - ax, by - ay), Math.hypot(cx2 - ax, cy2 - ay))
      const esp = Math.max(0.6, Math.min(2.4, lado * 0.07))
      ctx.setLineDash([esp * 2.2, esp * 1.8]); ctx.lineWidth = esp
      ctx.strokeStyle = selSet.has('c' + c.id) ? SEL : corDoBloco(c) || colorOf(model!.segCol[o.s0], model!.segLayer[o.s0])
      ctx.stroke(); ctx.restore()
    }
    /** Cor escolhida; sem escolha, o que é de sobrepor sai na cor de sobrepor (painéis já têm cor própria por potência). */
    function corDoBloco(c: Cp): string | undefined {
      if (c.spec?.color) return c.spec.color
      const nome = model!.objs[c.src]?.name ?? ''
      return !ehMovel(nome) && !/painel/i.test(nome) && /sobrepor/i.test(`${c.spec?.mounting ?? ''} ${nome}`) ? COR_SOBREPOR : undefined
    }
    function pintarMovel(c: Cp) {
      const o = model!.objs[c.src], cor = c.attrs?._fill
      if (!cor || !o || !ehMovel(o.name) || !layerVis[o.layer]) return
      ctx.beginPath()
      let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity
      for (const r of contornosDoBloco(o.name, model!.segs.subarray(o.s0 * 4, o.s1 * 4))) {
        for (let k = 0; k < r.length; k += 2) { const [wx, wy] = ap6(c.xf, r[k], r[k + 1]), [x, y] = toScreen(wx, wy, w, h); a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }
        ctx.closePath()
      }
      const padrao = c.attrs?._padrao
      ctx.fillStyle = cor; ctx.globalAlpha = padrao ? opacidadeDoFundo(padrao) : 1; ctx.fill('evenodd'); ctx.globalAlpha = 1
      if (padrao) desenharPadrao(padrao, ctx, a0, b0, a1, b1, 0.04 * scale / model!.unitToMeters, cor)
    }
    function andar(c: Cp) { const n = model!.objs[c.src]?.name ?? ''; return !ehMovel(n) ? 2 : lerMovel(n)?.tipo.id === 'tapete' ? 0 : 1 }
    // blocos por cima das formas desenhadas (mesa, parede, madeira...); móveis primeiro, luminárias por último
    for (const c of [...ed.cp].sort((a, b) => andar(a) - andar(b))) if (!ehVigo(model.objs[c.src]?.name ?? '') && (printing || verDrivers || !ehDriver(c)) && !(printing && plotOverride.current?.soFontes && !ehDriver(c) && !ehMovel(model.objs[c.src]?.name ?? ''))) pintarMovel(c), contornoDeSobrepor(c), drawInst(c.src, naPlanta(c), selSet.has('c' + c.id), corDoBloco(c)), marcaDaEstante(c)
    // nome e potência ao lado de cada luminária (pra ler a planta sem ir na legenda)
    if (printing ? plot.rotulos : verRotulos) {
      // na tela o texto é pequeno e de tamanho fixo (não cresce com o zoom); só aparece quando o símbolo já está grande o bastante. No papel segue a escala.
      const px = printing ? (0.11 / model.unitToMeters) * scale : 11
      if (px >= (printing ? 0.8 : 5)) for (const c of ed.cp) {
        const o = model.objs[c.src]; if (!o || o.kind !== 'LIB' || !layerVis[o.layer]) continue
        const sp = c.spec; const linhas = [sp?.name, sp?.power].map(t => (t ?? '').trim()).filter(Boolean)
        if (!linhas.length) continue
        const [bx0, by0, bx1, by1] = o.bbox, m = c.xf
        if (!printing && Math.max(bx1 - bx0, by1 - by0) * Math.hypot(m[0], m[1]) * scale < 16) continue
        const xs = [ap6(m, bx0, by0), ap6(m, bx1, by0), ap6(m, bx1, by1), ap6(m, bx0, by1)]
        const gx = Math.max(...xs.map(q => q[0])), gy = (Math.max(...xs.map(q => q[1])) + Math.min(...xs.map(q => q[1]))) / 2
        const [sx, sy] = toScreen(gx, gy, w, h)
        const cor = printing ? '#1f2937' : selSet.has('c' + c.id) ? SEL : '#fde68a'
        linhas.forEach((t, i) => drawText(t.length > 28 ? t.slice(0, 27) + '…' : t, sx + px * 0.4, sy + px * (0.35 + i * 1.15) - (linhas.length - 1) * px * 0.55, px, 0, cor))
      }
    }
    // atributos dos blocos da biblioteca (texto de cada campo, no valor preenchido ou padrão)
    for (const c of ed.cp) {
      const defs = model.objs[c.src]?.attdefs
      if (!defs || !layerVis[model.objs[c.src].layer]) continue
      const sc = Math.hypot(c.xf[0], c.xf[1]), rot0 = Math.atan2(c.xf[1], c.xf[0])
      for (const d of defs) {
        const text = d.constant ? d.def : (c.attrs?.[d.tag] ?? d.def)
        if (d.hidden || !text) continue
        const [wx, wy] = ap6(c.xf, d.x, d.y)
        const [x, y] = toScreen(wx, wy, w, h)
        const px = d.h * sc * scale
        if (px < 0.4 || px > 600 || x < -300 || x > w + 300 || y < -100 || y > h + 100) continue
        ctx.save(); ctx.translate(x, y); ctx.rotate(-(d.rot + rot0))
        const color = selSet.has('c' + c.id) ? SEL : naFolha(d.col)
        ctx.fillStyle = color
        if (px < minLegivel) { ctx.globalAlpha = 0.55; const bw = Math.max(2, text.length * px * 0.55); ctx.fillRect(d.ha === 1 || d.ha === 4 ? -bw / 2 : d.ha === 2 ? -bw : 0, -Math.max(1, px * 0.8), bw, Math.max(1, px * 0.8)); ctx.globalAlpha = 1 }
        else {
          ctx.font = `${px}px sans-serif`
          ctx.textAlign = d.ha === 1 || d.ha === 4 ? 'center' : d.ha === 2 ? 'right' : 'left'
          ctx.textBaseline = d.ha === 4 || d.va === 2 ? 'middle' : d.va === 3 ? 'top' : d.va === 1 ? 'bottom' : 'alphabetic'
          escrever(text, px, -(d.rot + rot0))
        }
        ctx.restore()
      }
    }
    if (!printing && tool === 'select') { // alças da caixa de texto: quadrado = largura, losango = tamanho das letras
      const al = alcasDaCaixa(ed, Array.from(selSet))
      if (al) {
        const [lx, ly] = toScreen(al.larg[0], al.larg[1], w, h), [tx2, ty2] = toScreen(al.tam[0], al.tam[1], w, h)
        ctx.save(); ctx.fillStyle = '#fbbf24'; ctx.strokeStyle = '#111827'; ctx.lineWidth = 1.2
        ctx.fillRect(lx - 4, ly - 4, 8, 8); ctx.strokeRect(lx - 4, ly - 4, 8, 8)
        ctx.beginPath(); ctx.moveTo(tx2, ty2 - 6); ctx.lineTo(tx2 + 6, ty2); ctx.lineTo(tx2, ty2 + 6); ctx.lineTo(tx2 - 6, ty2); ctx.closePath(); ctx.fill(); ctx.stroke()
        ctx.restore()
      }
    }
    // eixo central do que está selecionado: a alça pra mover (arrasta por ele e o centro é que gruda nos pontos)
    if (!printing && tool === 'select') {
      const ce = eixoCentral(ed, Array.from(selSet))
      if (ce) {
        const [ex, ey] = toScreen(ce[0], ce[1], w, h)
        ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#111827'; ctx.fillStyle = '#fbbf24'
        ctx.beginPath(); ctx.arc(ex, ey, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(ex - 11, ey); ctx.lineTo(ex + 11, ey); ctx.moveTo(ex, ey - 11); ctx.lineTo(ex, ey + 11); ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.2; ctx.stroke()
        ctx.restore()
      }
    }
    luzDeCorte() // por cima das formas preenchidas (estante, parede da vista), senão o facho some atrás delas
    // 6) cotas
    const drawDim = (d: Dim, color: string, lw: number) => {
      const g = dimGeom(d)
      const A = toScreen(d.ax, d.ay, w, h), B = toScreen(d.bx, d.by, w, h)
      const P1 = toScreen(g.p1[0], g.p1[1], w, h), P2 = toScreen(g.p2[0], g.p2[1], w, h)
      const ang = Math.atan2(P2[1] - P1[1], P2[0] - P1[0])
      const ux = Math.cos(ang), uy = Math.sin(ang)
      const side = d.off >= 0 ? 1 : -1 // quão além do ponto a linha de extensão passa
      const nxs = g.nx, nys = -g.ny // normal em tela
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lw
      ctx.beginPath()
      for (const [P, Q] of [[A, P1], [B, P2]] as const) {
        const dx = Q[0] - P[0], dy = Q[1] - P[1], l = Math.hypot(dx, dy) || 1
        ctx.moveTo(P[0] + (dx / l) * 3 * ui, P[1] + (dy / l) * 3 * ui); ctx.lineTo(Q[0] + (dx / l) * 5 * ui * Math.sign(d.off || 1), Q[1] + (dy / l) * 5 * ui * Math.sign(d.off || 1))
      }
      ctx.moveTo(P1[0] - ux * 5 * ui, P1[1] - uy * 5 * ui); ctx.lineTo(P2[0] + ux * 5 * ui, P2[1] + uy * 5 * ui)
      for (const P of [P1, P2]) { ctx.moveTo(P[0] - 2.5 * ui, P[1] + 2.5 * ui); ctx.lineTo(P[0] + 2.5 * ui, P[1] - 2.5 * ui) } // tique oblíquo
      ctx.stroke()
      void side; void nxs; void nys
      const r = cotasNaFolha().rotulos.get(d.id)
      ctx.save()
      if (r) ctx.translate(r.x, r.y); else ctx.translate((P1[0] + P2[0]) / 2 + Math.sin(ang) * 6 * ui, (P1[1] + P2[1]) / 2 - Math.cos(ang) * 6 * ui)
      ctx.rotate(r ? r.ang : viraCota(ang) ? ang + Math.PI : ang)
      ctx.font = `500 ${fonteCota}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      const label = textoDaCota(d)
      ctx.lineWidth = 3 * ui; ctx.lineJoin = 'round'; ctx.strokeStyle = bg; ctx.strokeText(label, 0, 0)
      ctx.fillStyle = color; ctx.fillText(label, 0, 0)
      ctx.restore()
    }
    for (const d of cotasNaFolha().dims) drawDim(d, selSet.has('d' + d.id) ? SEL : printing ? '#4b5563' : '#f87171', selSet.has('d' + d.id) ? 2 : 0.8)
    for (const c of ed.cp) { // Vigo por cima das cotas, com fundo, pra linha não atravessar o símbolo
      const o = model.objs[c.src]; if (o?.kind !== 'LIB' || !ehVigo(o.name) || !layerVis[o.layer]) continue
      const xf = naPlanta(c), [x0, y0, x1, y1] = o.bbox
      ctx.save(); ctx.beginPath()
      ; [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => { const q = ap6(xf, x, y), [a2, b2] = toScreen(q[0], q[1], w, h); if (i) ctx.lineTo(a2, b2); else ctx.moveTo(a2, b2) })
      ctx.closePath(); ctx.fillStyle = bg; ctx.fill(); ctx.restore()
      contornoDeSobrepor(c); drawInst(c.src, xf, selSet.has('c' + c.id), corDoBloco(c))
    }
    if (!(printing && plotOverride.current?.semCotas)) for (const s of ed.shapes) { // comprimento de fita/perfil curvo
      if (!s.cotaC || !(isTape(s) || s.soCota)) continue
      const cor = s.soCota && selSet.has('s' + s.id) ? SEL : printing ? '#1f2937' : '#f87171', total = polyLength(s.pts)
      const q = paralelaPoly(s.pts, (s.w ?? 0) / 2 + 0.18 / model.unitToMeters)
      ctx.strokeStyle = cor; ctx.lineWidth = 1.25; ctx.beginPath()
      for (let i = 0; i < q.length; i += 2) { const [x, y] = toScreen(q[i], q[i + 1], w, h); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y) }
      for (const i of [0, q.length - 2]) { const [x, y] = toScreen(s.pts[i], s.pts[i + 1], w, h), [a, b] = toScreen(q[i], q[i + 1], w, h); ctx.moveTo(x, y); ctx.lineTo(a, b) }
      ctx.stroke()
      // número no meio do comprimento
      let resta = total / 2, i = 0
      while (i + 4 < q.length && resta > Math.hypot(s.pts[i + 2] - s.pts[i], s.pts[i + 3] - s.pts[i + 1])) { resta -= Math.hypot(s.pts[i + 2] - s.pts[i], s.pts[i + 3] - s.pts[i + 1]); i += 2 }
      const [x1, y1] = toScreen(q[i], q[i + 1], w, h), [x2, y2] = toScreen(q[i + 2], q[i + 3], w, h)
      let ang = Math.atan2(y2 - y1, x2 - x1)
      if (print?.giro ? deCabecaPraBaixo(ang, print.giro) : ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI
      ctx.save(); ctx.translate((x1 + x2) / 2, (y1 + y2) / 2); ctx.rotate(ang)
      ctx.font = `bold ${12 * ui}px sans-serif`; ctx.textAlign = 'center'
      const label = fmtM(tapeMeters(s, model.unitToMeters)).replace(/\s*m$/, '')
      ctx.lineWidth = 4; ctx.strokeStyle = bg; ctx.strokeText(label, 0, -4 * ui); ctx.fillStyle = cor; ctx.fillText(label, 0, -4 * ui)
      ctx.restore()
    }
    if (printing) return
    const pf = pontaFacho.current
    if (tool === 'select' && pf && sel.length === 1 && sel[0] === 's' + pf.id) {
      const [a, b] = toScreen(pf.x, pf.y, w, h)
      ctx.fillStyle = '#facc15'; ctx.strokeStyle = '#3b82f6'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(a, b, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    }
    if (tool === 'select' && sel.length === 1 && sel[0][0] === 'd') { // alças nas pontas da cota
      const d = ed.dims.find(x => 'd' + x.id === sel[0])
      if (d) for (const [x, y] of [[d.ax, d.ay], [d.bx, d.by]]) { const [a, b] = toScreen(x, y, w, h); ctx.fillStyle = '#3b82f6'; ctx.fillRect(a - 4, b - 4, 8, 8) }
    }
    if (tool === 'copiar' && draft.length && cursor && sel.length) { // onde as cópias vão cair
      const bb = unionBox(ed, sel)
      if (bb) {
        const p = mirar(cursor.x, cursor.y, shift).p, dx = p[0] - draft[0][0], dy = p[1] - draft[0][1]
        const n = Math.min(100, Math.max(1, Math.round(num(copias, 1)) || 1))
        ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 1; ctx.setLineDash([5, 4])
        for (let i = 1; i <= n; i++) { const [a, b] = toScreen(bb[0] + dx * i, bb[3] + dy * i, w, h), [c, d] = toScreen(bb[2] + dx * i, bb[1] + dy * i, w, h); ctx.strokeRect(a, b, c - a, d - b) }
        const [a, b] = toScreen(draft[0][0], draft[0][1], w, h), [c, d] = toScreen(p[0], p[1], w, h)
        ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); ctx.setLineDash([])
      }
    }
    if (plotUi && plot.area) { // área escolhida pra plotagem
      const [a, b] = toScreen(plot.area[0], plot.area[3], w, h), [c, d] = toScreen(plot.area[2], plot.area[1], w, h)
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2; ctx.setLineDash([8, 5]); ctx.strokeRect(a, b, c - a, d - b); ctx.setLineDash([])
    }

    // 7) rascunho da ferramenta atual
    const mira = cursor ? mirar(cursor.x, cursor.y, shift) : null
    const grudado = tool === 'perfil' && !shift && mira && !mira.snap ? imaPerfil(mira.p[0], mira.p[1], undefined, undefined, cursor ? [cursor.x, cursor.y] : undefined) : null
    const livre = grudado ?? (hover ? [hover.x, hover.y] : mira ? mira.p : null)
    if (grudado) { const [gx, gy] = toScreen(grudado[0], grudado[1], w, h); ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(gx, gy, 7, 0, Math.PI * 2); ctx.stroke() }
    if (tool === 'medir' && cotaCurva && curvaSel) { // a linha inteira apagada e o pedaço escolhido em verde
      const traco = (p: number[], cor: string, esp: number) => { ctx.strokeStyle = cor; ctx.lineWidth = esp; ctx.beginPath(); for (let i = 0; i < p.length; i += 2) { const [x, y] = toScreen(p[i], p[i + 1], w, h); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y) } ctx.stroke() }
      ctx.save(); traco(curvaSel.pts, 'rgba(251,191,36,0.55)', 3)
      if (cursor) {
        const p = trechoDaCurva(curvaSel.pts, curvaSel.s, posNaCurva(curvaSel.pts, cursor.x, cursor.y).s)
        if (p.length >= 4) {
          traco(p, '#22c55e', 4)
          const [mx, my] = toScreen(cursor.x, cursor.y, w, h), txt = `${(polyLength(p) * model.unitToMeters).toFixed(2).replace('.', ',')} m`
          ctx.font = 'bold 12px sans-serif'; ctx.lineWidth = 3; ctx.strokeStyle = BG; ctx.strokeText(txt, mx + 14, my - 10); ctx.fillStyle = '#22c55e'; ctx.fillText(txt, mx + 14, my - 10)
        }
      }
      ctx.restore()
    }
    if (tool === 'medir' && !draft.length && !cotaCurva && cursor) {
      const a = alvoDaCota(cursor.x, cursor.y)
      if (a) {
        const [x0, y0] = toScreen(a[0], a[1], w, h), [x1, y1] = toScreen(a[2], a[3], w, h)
        ctx.save(); ctx.strokeStyle = ctx.fillStyle = '#22c55e'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke()
        for (const [x, y] of [[x0, y0], [x1, y1]]) { ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill() }
        const txt = `${(Math.hypot(a[2] - a[0], a[3] - a[1]) * model.unitToMeters).toFixed(2).replace('.', ',')} m · Enter`
        ctx.font = 'bold 12px sans-serif'; const [mx, my] = toScreen(cursor.x, cursor.y, w, h)
        ctx.lineWidth = 3; ctx.strokeStyle = BG; ctx.strokeText(txt, mx + 14, my - 10); ctx.fillText(txt, mx + 14, my - 10); ctx.restore()
      }
    }
    const medido = livre && cursor && !mira?.snap && (tool === 'perfil' || tool === 'fita') && draft.length === 1 ? medidaDosOutros(draft[0] as [number, number], [cursor.x, cursor.y]) : livre
    const cur = medido ? comMedida(medido) : null
    if (COM_GUIAS.includes(tool)) desenharGuias(mira)
    else if (guiasDoMovimento.current) desenharGuias(guiasDoMovimento.current)
    const guide = (fn: () => void) => { ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); fn(); ctx.setLineDash([]) }
    if (cur && draft.length && tool === 'janela') {
      const [hx, hy] = draft[0], d = Math.hypot(cur[0] - hx, cur[1] - hy), L = janelaCfg.larg / u2m
      if (d > 1e-9) desenharJanela(ctx, { pts: [hx, hy, hx + (cur[0] - hx) / d * L, hy + (cur[1] - hy) / d * L], w: janelaCfg.esp / u2m }, (x, y) => toScreen(x, y, w, h), '#fbbf24', 1.6)
    }
    if (cur && draft.length && tool === 'porta') {
      const [hx, hy] = draft[0], d = Math.hypot(cur[0] - hx, cur[1] - hy)
      if (d > 1e-9) { const L = portaCfg.larg / u2m; desenharPorta(ctx, { pts: [hx, hy, hx + (cur[0] - hx) / d * L, hy + (cur[1] - hy) / d * L], lado: portaCfg.lado, folhas: portaCfg.tipo === 'vidro' ? portaCfg.folhas : undefined }, (x, y) => toScreen(x, y, w, h), u2m, '#fbbf24', 1.6) }
    }
    if (cur && draft.length) {
      if (tool === 'linha') guide(() => { const [x1, y1] = toScreen(draft[0][0], draft[0][1], w, h), [x2, y2] = toScreen(cur[0], cur[1], w, h); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke() })
      if (tool === 'trilho') guide(() => { ctx.beginPath(); [...draft, cur].forEach((p, i) => { const [x, y] = toScreen(p[0], p[1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }); ctx.stroke() })
      if (tool === 'fita') guide(() => { ctx.beginPath(); [...draft, cur].forEach((p, i) => { const [x, y] = toScreen(p[0], p[1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }); ctx.stroke() })
      if (tool === 'perfil' && (perfilModo === 'retangulo' || !(num(perfilM) > 0))) guide(() => {
        const [a, b] = draft[0]
        const pts = perfilModo === 'retangulo' ? [[a, b], [cur[0], b], cur, [a, cur[1]], [a, b]] : [...draft, cur]
        ctx.beginPath(); pts.forEach((q, i) => { const [x, y] = toScreen(q[0], q[1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }); ctx.stroke()
        const ult = draft[draft.length - 1], [tx, ty] = toScreen(cur[0], cur[1], w, h)
        if (perfilModo === 'linha') { ctx.fillStyle = '#fbbf24'; ctx.font = 'bold 12px sans-serif'; ctx.fillText(fmtM(Math.hypot(cur[0] - ult[0], cur[1] - ult[1]) * model.unitToMeters), tx + 8, ty - 8) }
      })
      if (tool === 'perfil' && perfilModo === 'linha' && num(perfilM) > 0) guide(() => {
        const L = num(perfilM) / model.unitToMeters
        const d = Math.hypot(cur[0] - draft[0][0], cur[1] - draft[0][1]) || 1
        const end = L > 0 ? [draft[0][0] + ((cur[0] - draft[0][0]) / d) * L, draft[0][1] + ((cur[1] - draft[0][1]) / d) * L] : cur
        const ghost: Shape = { id: 0, kind: 'perfil', pts: [draft[0][0], draft[0][1], end[0], end[1]], w: num(perfilCm, 3) / 100 / model.unitToMeters, stroke: '', fill: null }
        const q = perfilPoly(ghost)
        ctx.beginPath(); for (let i = 0; i < q.length; i += 2) { const [x, y] = toScreen(q[i], q[i + 1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) } ctx.closePath(); ctx.stroke()
        const [x, y] = toScreen(end[0], end[1], w, h); ctx.fillStyle = '#fbbf24'; ctx.font = 'bold 12px sans-serif'; ctx.fillText(fmtM(Math.hypot(end[0] - draft[0][0], end[1] - draft[0][1]) * model.unitToMeters), x + 8, y - 8)
      })
      if (tool === 'ambiente') guide(() => { ctx.beginPath(); [...draft, cur].forEach((p, i) => { const [x, y] = toScreen(p[0], p[1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }); if (draft.length > 1) ctx.closePath(); ctx.stroke(); const [fx, fy] = toScreen(draft[0][0], draft[0][1], w, h); ctx.strokeRect(fx - 6, fy - 6, 12, 12) })
      if (tool === 'guia') guide(() => {
        const [x1, y1] = toScreen(draft[0][0], draft[0][1], w, h), [x2, y2] = toScreen(cur[0], cur[1], w, h)
        const L = Math.hypot(x2 - x1, y2 - y1) || 1, k = 1e4 / L
        ctx.beginPath(); ctx.moveTo(x1 - (x2 - x1) * k, y1 - (y2 - y1) * k); ctx.lineTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k); ctx.stroke()
      })
      if (tool === 'seta') guide(() => { ctx.beginPath(); [...draft, cur].forEach((q, i) => { const [x, y] = toScreen(q[0], q[1], w, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) }); ctx.stroke() })
      if (tool === 'retangulo') guide(() => { const [x1, y1] = toScreen(draft[0][0], draft[0][1], w, h), [x2, y2] = toScreen(cur[0], cur[1], w, h); ctx.strokeRect(x1, y1, x2 - x1, y2 - y1) })
      if (tool === 'circulo') guide(() => { const [x1, y1] = toScreen(draft[0][0], draft[0][1], w, h); ctx.beginPath(); ctx.arc(x1, y1, Math.hypot(cur[0] - draft[0][0], cur[1] - draft[0][1]) * scale, 0, Math.PI * 2); ctx.stroke() })
      if (tool === 'escalar') drawDim({ id: 0, ax: draft[0][0], ay: draft[0][1], bx: cur[0], by: cur[1], off: 0 }, '#f97316', 1.25)
      if (tool === 'medir') {
        if (draft.length === 1) drawDim({ id: 0, ax: draft[0][0], ay: draft[0][1], bx: cur[0], by: cur[1], off: 0 }, '#fbbf24', 1.25)
        else {
          const dd: Dim = { id: 0, ax: draft[0][0], ay: draft[0][1], bx: draft[1][0], by: draft[1][1], off: 0 }
          const g = dimGeom(dd)
          dd.off = (cur[0] - dd.ax) * g.nx + (cur[1] - dd.ay) * g.ny
          drawDim(dd, '#fbbf24', 1.25)
        }
      }
    }
    if (tool === 'inserir' && placing && cur) {
      ctx.globalAlpha = 0.65
      drawInst(placing.obj, matrizDeColocacao(cur), false, placing.spec.color || undefined)
      ctx.globalAlpha = 1
    }
    if (ident && tool === 'identificar') {
      ctx.strokeStyle = '#f97316'; ctx.lineWidth = 2
      for (const a of ident.achados) {
        const [x, y] = toScreen(a.cx, a.cy, w, h)
        const r = Math.max(8, (ident.mod.size * Math.hypot(a.xf[0], a.xf[1]) * scale) * 0.75)
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke()
      }
      const [x0, y0] = toScreen(ident.mod.cx - ident.mod.size / 2, ident.mod.cy + ident.mod.size / 2, w, h)
      ctx.setLineDash([4, 3]); ctx.strokeRect(x0, y0, ident.mod.size * scale, ident.mod.size * scale); ctx.setLineDash([])
    }
    if (box) { ctx.strokeStyle = SEL; ctx.fillStyle = 'rgba(56,189,248,0.12)'; ctx.lineWidth = 1; ctx.setLineDash(box.x1 < box.x0 ? [5, 4] : []); ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); ctx.strokeRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); ctx.setLineDash([]) }
    if (selBlock) {
      ctx.strokeStyle = '#d946ef'; ctx.fillStyle = 'rgba(217,70,239,0.25)'; ctx.lineWidth = 2
      for (const b of model.inserts) {
        if (b.name !== selBlock) continue
        const [x, y] = toScreen(b.x, b.y, w, h)
        ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      }
    }
    if (hover) {
      const [x, y] = toScreen(hover.x, hover.y, w, h)
      ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 2
      if (hover.kind === 'meio') { ctx.beginPath(); ctx.moveTo(x - 6, y + 5); ctx.lineTo(x + 6, y + 5); ctx.lineTo(x, y - 6); ctx.closePath(); ctx.stroke() }
      else if (hover.kind === 'bloco') { ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke() }
      else ctx.strokeRect(x - 6, y - 6, 12, 12)
    }
    const lim = print ? null : limiteDasVistas() // aba das vistas: a planta fica de fora, como outra prancha
    if (lim !== null) { const [x] = toScreen(lim, 0, w, h); if (x > 0) { ctx.fillStyle = bg; ctx.fillRect(0, 0, x, h) } }
  }
  useEffect(() => { paint() })
  useEffect(() => {
    const medir = () => {
      const el = wrapRef.current; if (!el) return
      const rolagem = el.closest('main')?.scrollTop ?? 0
      const h = Math.max(360, Math.floor(window.innerHeight - el.getBoundingClientRect().top - rolagem - 52))
      setAlturaTela(a => (a !== null && Math.abs(a - h) < 2 ? a : h))
    }
    medir(); window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  })

  // segurar ou soltar o Shift atualiza a prévia mesmo com o mouse parado
  useEffect(() => {
    const k = (ev: KeyboardEvent) => { if (ev.key === 'Shift') setShift(ev.type === 'keydown') }
    window.addEventListener('keydown', k); window.addEventListener('keyup', k)
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('keyup', k); if (parada.current) clearTimeout(parada.current) }
  }, [])

  // zoom com a rodinha
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('[data-nozoom]')) return // rolar painéis sobre o desenho
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const px = e.clientX - r.left, py = e.clientY - r.top
      const [wx, wy] = toWorld(px, py, el.clientWidth, el.clientHeight)
      const f = e.deltaY < 0 ? 1.15 : 1 / 1.15
      view.current.scale = Math.min(1e6, Math.max(1e-4, view.current.scale * f))
      view.current.cx = wx - (px - el.clientWidth / 2) / view.current.scale
      view.current.cy = wy + (py - el.clientHeight / 2) / view.current.scale
      redraw()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model])

  // ── Mouse ────────────────────────────────────────────────────────────────
  function pos(e: React.MouseEvent) {
    const r = wrapRef.current!.getBoundingClientRect()
    return { px: e.clientX - r.left, py: e.clientY - r.top, w: r.width, h: r.height }
  }
  /** Ponto de onde o traço atual está saindo. */
  function origemDoTraco(): [number, number] | undefined {
    if (tool === 'distribuir') return dist.pts.length === 1 ? dist.pts[0] : undefined
    if (tool === 'retangulo' || tool === 'circulo' || tool === 'texto' || tool === 'inserir') return undefined
    return draft.length ? (draft[draft.length - 1] as [number, number]) : undefined
  }
  /** Onde o próximo ponto vai cair: captura (snap), traço reto e guias de referência. */
  function mirar(wx: number, wy: number, solto: boolean) {
    const snap = findSnap(wx, wy)
    // posicionamento da cota e do lado do distribuir luz são livres
    const livre = !COM_GUIAS.includes(tool) || (tool === 'medir' && draft.length >= 2) || (tool === 'distribuir' && dist.pts.length >= 2)
    if (tool === 'inserir' && !solto && imaLigado) return ima(wx, wy)
    if (snap) return { p: [snap.x, snap.y], snap, guias: [] as Guia[] }
    if (livre) return { p: [wx, wy], snap, guias: [] as Guia[] }
    const r = alinhar({ cursor: [wx, wy], de: origemDoTraco(), reto: !solto && RETAS.includes(tool), pontos: imaLigado ? refs.current.pontos : [], linhas: imaLigado ? refs.current.linhas : [], tol: 9 / view.current.scale })
    return { p: r.p as number[], snap, guias: r.guias }
  }
  // mouse parado em cima de um ponto ou de uma linha: vira referência
  function agendarReferencia(wx: number, wy: number) {
    if (parada.current) clearTimeout(parada.current)
    if (!imaLigado || tool === 'perfil' || tool === 'fita' || !COM_GUIAS.includes(tool)) return
    parada.current = setTimeout(() => {
      const r = refs.current, s = findSnap(wx, wy)
      if (s) {
        if (r.pontos.some(p => Math.hypot(p[0] - s.x, p[1] - s.y) < 1e-9)) return
        r.pontos = [...r.pontos, [s.x, s.y] as [number, number]].slice(-3)
      } else {
        const seg = pickSegment(wx, wy)
        if (!seg || r.linhas.some(l => l.every((v, i) => Math.abs(v - seg[i]) < 1e-9))) return
        r.linhas = [...r.linhas, seg].slice(-2)
      }
      redraw()
    }, 450)
  }
  function limparReferencias() {
    if (parada.current) clearTimeout(parada.current)
    refs.current = { pontos: [], linhas: [] }
  }
  const ortho = (p: number[], from: number[], shift: boolean) => {
    if (!shift) return p
    return Math.abs(p[0] - from[0]) > Math.abs(p[1] - from[1]) ? [p[0], from[1]] : [from[0], p[1]]
  }
  function point(e: React.MouseEvent, exclude?: Set<string>): { p: number[]; snap: Snap | null } {
    const { px, py, w, h } = pos(e)
    const [wx, wy] = toWorld(px, py, w, h)
    const s = findSnap(wx, wy, exclude)
    return { p: s ? [s.x, s.y] : [wx, wy], snap: s }
  }

  /** Posição da mira de cada spot do trilho/perfil selecionado (e dos perfis unidos a ele). */
  function miras(shapes: Shape[], selecao: string[]) {
    const s = selecao.length === 1 ? shapes.find(x => 's' + x.id === selecao[0]) : undefined
    if (!s || (s.kind !== 'trilho' && s.kind !== 'perfil') || !modelRef.current) return []
    const u = modelRef.current.unitToMeters, out: { id: number; k: number; x: number; y: number; sx: number; sy: number }[] = []
    for (const x of s.kind === 'perfil' ? perfisDoGrupo(shapes, s) : [s]) (x.itens ?? []).forEach((it, k) => {
      if (it.t !== 'spot') return
      const q = pontoEm(x.pts, it.f), aim = aimDoItem(it, q)!, l = luzDoSpot(x.specs?.spot?.luz, x.specs?.spot?.name)
      const sala = salaEm(shapes, q.x, q.y)
      const a = alvo(aim, Math.max(0.1, (l?.pd ?? 2.5) - (l?.plano ?? 0)), sala ? distParede(sala, q.x, q.y, aim.azim, abertasDe(ed.shapes, sala)) * u : Infinity)
      const d = Math.max(0.3, a.dist) / u, r = (aim.azim * Math.PI) / 180
      out.push({ id: x.id, k, x: q.x + Math.cos(r) * d, y: q.y + Math.sin(r) * d, sx: q.x, sy: q.y })
    })
    return out
  }
  /** Muda a direção de todos os spots do trilho/perfil (e dos unidos). */
  function mudarMiras(s: Shape, fn: (aim: { incl: number; azim: number }, lado: 1 | -1) => { aim?: { incl: number; azim: number }; lado: 1 | -1 }) {
    const e0 = edRef.current, ids = new Set((s.kind === 'perfil' ? perfisDoGrupo(e0.shapes, s) : [s]).map(x => x.id))
    commit({ ...e0, shapes: e0.shapes.map(x => (ids.has(x.id) ? { ...x, itens: (x.itens ?? []).map(it => (it.t === 'spot' ? { ...it, ...fn(aimDoItem(it, pontoEm(x.pts, it.f))!, it.lado ?? 1) } : it)) } : x)) })
  }
  const painelMira = (s: Shape) => {
    const b = 'text-[11px] px-2 py-0.5 rounded border border-gray-200 bg-white hover:bg-gray-50'
    return (
      <div className="border-t border-sky-100 pt-2 space-y-1.5">
        <p className="text-[11px] font-semibold text-gray-700 flex items-center gap-1">Direção do facho
          <Dica>Com o trilho ou perfil selecionado, cada spot mostra uma bolinha: arraste ela pra onde a luz deve ir. Em cima da parede, ilumina a parede. Os botões daqui mudam todos os spots de uma vez.</Dica></p>
        <div className="flex gap-1.5 flex-wrap items-center">
          <button className={b} onClick={() => mudarMiras(s, (a, lado) => ({ aim: { ...a, azim: a.azim + 180 }, lado: lado === 1 ? -1 : 1 }))}>Inverter lado</button>
          <button className={b} title="Girar 45° no sentido anti-horário" onClick={() => mudarMiras(s, (a, lado) => ({ aim: { ...a, azim: a.azim + 45 }, lado }))}>↺ 45°</button>
          <button className={b} title="Girar 45° no sentido horário" onClick={() => mudarMiras(s, (a, lado) => ({ aim: { ...a, azim: a.azim - 45 }, lado }))}>↻ 45°</button>
          <select value="" onChange={e => { const v = e.target.value; if (v === '') return; mudarMiras(s, (a, lado) => ({ aim: v === 'padrao' ? undefined : { ...a, incl: Number(v) }, lado })) }} className="text-[11px] border border-gray-200 rounded px-1 py-0.5 bg-white">
            <option value="">Inclinação…</option>
            <option value="0">Reto pra baixo</option>
            {[15, 30, 45, 60].map(v => <option key={v} value={v}>{v}°</option>)}
            <option value="padrao">Padrão ({INCL_PADRAO}°, pro lado do spot)</option>
          </select>
        </div>
      </div>
    )
  }
  /** Ambiente cujo nome (texto com a área) está sob o ponto. */
  function nomeDeAmbienteEm(wx: number, wy: number): Shape | null {
    if (!verAmbientes) return null
    const k = view.current.scale
    for (const s of [...edRef.current.shapes].reverse()) {
      if (!isRoom(s)) continue
      const [lx, ly] = posNomes.current.get(s.id) ?? roomLabel(s)
      const meia = Math.max(30, (s.text ?? '').length * 4.5) / k
      if (Math.abs(wx - lx) <= meia && wy - ly <= 14 / k && ly - wy <= 20 / k) return s
    }
    return null
  }
  function onDown(e: React.MouseEvent) {
    setRecorte(null)
    const { px, py, w, h } = pos(e)
    if (e.button === 1 || (e.button === 0 && tool === 'pan')) { gesture.current = { type: 'pan', x: px, y: py, cx: view.current.cx, cy: view.current.cy }; return }
    if (e.button === 0 && tool === 'perfil' && !seguir && !draft.length) { arrasto.current = { px, py, p: mirar(...toWorld(px, py, w, h), e.shiftKey).p }; return }
    if (e.button === 0 && tool === 'abrir') { // clicar numa parede liga/desliga "integrada"
      const [x, y] = toWorld(px, py, w, h), s = edRef.current.shapes.find(r => r.id === abrirId)
      if (!s) { setTool('select'); return }
      let melhor = -1, dist = 14 / view.current.scale
      for (let i = 0; i < s.pts.length / 2; i++) {
        const j = (i * 2 + 2) % s.pts.length, ax = s.pts[i * 2], ay = s.pts[i * 2 + 1], dx = s.pts[j] - ax, dy = s.pts[j + 1] - ay, d2 = dx * dx + dy * dy
        const t = d2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / d2)) : 0, d = Math.hypot(ax + dx * t - x, ay + dy * t - y)
        if (d < dist) { dist = d; melhor = i }
      }
      if (melhor >= 0 && model) { // vale pros dois lados: a mesma divisa abre (ou fecha) no vizinho
        const abrir = !s.abertas?.includes(melhor), e0 = edRef.current
        const mudar = (r: Shape, ks: number[]) => ({ ...r, abertas: abrir ? Array.from(new Set([...(r.abertas ?? []), ...ks])) : (r.abertas ?? []).filter(k => !ks.includes(k)) })
        commit({ ...e0, shapes: e0.shapes.map(r => (r.id === s.id ? mudar(r, [melhor]) : isRoom(r) ? (k => (k.length ? mudar(r, k) : r))(mesmaDivisa(s.pts, melhor, r.pts, 1 / model.unitToMeters)) : r)) })
      }
      return
    }
    if (e.button === 0 && (tool === 'plotar' || tool === 'identificar' || tool === 'areacalc')) { gesture.current = { type: 'box', x: px, y: py, cx: 0, cy: 0, bx: px, by: py }; return }
    if (e.button !== 0 || tool !== 'select') return
    const [wx, wy] = toWorld(px, py, w, h)
    { // mira do spot (bolinha onde o facho bate): arrasta pra apontar
      const tol = 9 / view.current.scale
      const m = miras(edRef.current.shapes, selRef.current).find(m => Math.hypot(m.x - wx, m.y - wy) <= tol)
      if (m) { gesture.current = { type: 'mira', x: px, y: py, cx: 0, cy: 0, base: edRef.current, dim: m.id, grip: m.k, moved: false }; return }
    }
    { // peça do trilho: arrasta correndo por dentro dele
      const tol = 8 / view.current.scale, u = modelRef.current!.unitToMeters
      for (const s of edRef.current.shapes) {
        if ((s.kind !== 'trilho' && s.kind !== 'perfil') || !s.itens?.length) continue
        const k = s.itens.findIndex(it => { const q = pontoEm(s.pts, it.f); if (it.t === 'spot') { const ld = it.lado ?? 1, c = SPOT_COMP / 2 / u; return Math.hypot(q.x - q.uy * ld * c - wx, q.y + q.ux * ld * c - wy) <= Math.max(tol, c) } return Math.hypot(q.x - wx, q.y - wy) <= Math.max(tol, TRILHO_TAM[it.t] / 2 / u) })
        if (k >= 0) { setSel(['s' + s.id]); gesture.current = { type: 'trilhoItem', x: px, y: py, cx: 0, cy: 0, base: edRef.current, dim: s.id, grip: k, moved: false }; return }
      }
    }
    const pf = pontaFacho.current
    if (pf && selRef.current.length === 1 && selRef.current[0] === 's' + pf.id && Math.hypot(pf.x - wx, pf.y - wy) <= 10 / view.current.scale) {
      gesture.current = { type: 'alcance', x: px, y: py, cx: 0, cy: 0, base: edRef.current, dim: pf.id, moved: false }; return
    }
    if (selRef.current.length === 1 && selRef.current[0][0] === 'd') { // pontas da cota selecionada
      const d = edRef.current.dims.find(x => 'd' + x.id === selRef.current[0]), tol = 8 / view.current.scale
      const k = d ? [[d.ax, d.ay], [d.bx, d.by]].findIndex(([x, y]) => Math.abs(x - wx) <= tol && Math.abs(y - wy) <= tol) : -1
      if (d && k >= 0) { gesture.current = { type: 'dimponta', x: px, y: py, cx: 0, cy: 0, base: edRef.current, dim: d.id, grip: k, moved: false }; return }
    }
    const escolhidas = formasEscolhidas(edRef.current, selRef.current)
    if (escolhidas && tool === 'select' && !e.shiftKey) {
      const tol = 7 / view.current.scale, gi = alcasDe(escolhidas).findIndex(a => Math.abs(a.x - wx) <= tol && Math.abs(a.y - wy) <= tol)
      if (gi >= 0) { gesture.current = { type: 'redim', x: px, y: py, cx: 0, cy: 0, base: edRef.current, grip: gi, moved: false }; return }
    }
    if (tool === 'select' && !e.shiftKey) {
      const ab = alcasDoBloco(edRef.current, selRef.current), tol = 7 / view.current.scale
      const gi = ab ? ab.alcas.findIndex(a => Math.abs(a.x - wx) <= tol && Math.abs(a.y - wy) <= tol) : -1
      if (gi >= 0) { gesture.current = { type: 'bloco', x: px, y: py, cx: 0, cy: 0, base: edRef.current, dim: ab!.c.id, grip: gi, moved: false }; return }
    }
    if (selRef.current.length === 1) { // alça do perfil/fita selecionado tem prioridade
      const s = edRef.current.shapes.find(x => 's' + x.id === selRef.current[0])
      if (s && (isTape(s) || isRoom(s) || s.kind === 'trilho')) {
        const tol = 8 / view.current.scale
        const gi = gripsOf(s).findIndex(([gx, gy]) => Math.abs(gx - wx) <= tol && Math.abs(gy - wy) <= tol)
        if (gi >= 0) { gesture.current = { type: 'grip', x: px, y: py, cx: 0, cy: 0, base: edRef.current, dim: s.id, grip: gi, moved: false }; return }
      }
    }
    { // alças da caixa de texto
      const al = alcasDaCaixa(edRef.current, selRef.current), tol = 9 / view.current.scale
      if (al) {
        const sh = edRef.current.shapes.find(x => x.id === al.id)!
        const hitL = Math.hypot(al.larg[0] - wx, al.larg[1] - wy) <= tol, hitT = Math.hypot(al.tam[0] - wx, al.tam[1] - wy) <= tol
        if (hitL || hitT) {
          gesture.current = { type: 'caixa', x: px, y: py, cx: Math.hypot(al.tam[0] - sh.pts[0], al.tam[1] - sh.pts[1]) || 1, cy: 0, base: edRef.current, dim: al.id, grip: hitT ? 1 : 0, moved: false }; return
        }
      }
    }
    { // eixo central da seleção: agarra e move com o centro grudando nos pontos
      const ce = eixoCentral(edRef.current, selRef.current)
      if (ce && Math.hypot(ce[0] - wx, ce[1] - wy) <= 10 / view.current.scale) {
        gesture.current = { type: 'move', x: px, y: py, cx: 0, cy: 0, base: edRef.current, keys: selRef.current, start: [wx, wy], moved: false, centro: ce }; return
      }
    }
    const nome = e.shiftKey ? null : nomeDeAmbienteEm(wx, wy)
    if (nome) { // o nome do ambiente se arrasta sozinho, sem mover a área
      setSel(['s' + nome.id])
      gesture.current = { type: 'rotulo', x: px, y: py, cx: 0, cy: 0, base: edRef.current, dim: nome.id, start: [wx, wy], moved: false }
      return
    }
    const hit = hitTest(wx, wy)
    if (hit) {
      let keys = selRef.current
      if (e.shiftKey) {
        keys = keys.includes(hit) ? keys.filter(k => k !== hit) : [...keys, hit]
        setSel(keys); return
      }
      if (!keys.includes(hit)) { keys = comGrupo(edRef.current, [hit]); setSel(keys) }
      if (hit[0] === 'd' && keys.length === 1) {
        gesture.current = { type: 'dimdrag', x: px, y: py, cx: 0, cy: 0, base: edRef.current, dim: Number(hit.slice(1)), moved: false }
      } else {
        // arrastando bloco, quem gruda é o centro dele; o resto continua pelo ponto clicado
        const chave = hit[0] === 'c' ? hit : keys.find(k => k[0] === 'c')
        const bloco = edRef.current.cp.find(c => 'c' + c.id === chave && model!.objs[c.src]?.kind === 'LIB')
        const s = bloco ? null : findSnap(wx, wy, new Set())
        gesture.current = { type: 'move', x: px, y: py, cx: 0, cy: 0, base: edRef.current, keys, start: s ? [s.x, s.y] : [wx, wy], moved: false, centro: bloco && centroDoBloco(bloco.src, bloco.xf) }
      }
    } else {
      if (!e.shiftKey) setSel([])
      gesture.current = { type: 'box', x: px, y: py, cx: 0, cy: 0, bx: px, by: py }
    }
  }
  function onMove(e: React.MouseEvent) {
    const { px, py, w, h } = pos(e)
    aoVivo.enviarCursor(...toWorld(px, py, w, h))
    const g = gesture.current
    if (g?.type === 'pan') {
      view.current.cx = g.cx - (px - g.x) / view.current.scale
      view.current.cy = g.cy + (py - g.y) / view.current.scale
      redraw(); return
    }
    const [wx, wy] = toWorld(px, py, w, h)
    if (g?.type === 'move' && g.base && g.keys) {
      if (!g.moved && Math.hypot(px - g.x, py - g.y) < 4) return
      g.moved = true
      let dx: number, dy: number
      if (g.centro) {
        const m = ima(g.centro[0] + wx - g.start![0], g.centro[1] + wy - g.start![1], new Set(g.keys))
        dx = m.p[0] - g.centro[0]; dy = m.p[1] - g.centro[1]
        guiasDoMovimento.current = m
        setHover(m.snap)
      } else {
        const s = findSnap(wx, wy, new Set(g.keys))
        dx = (s ? s.x : wx) - g.start![0]; dy = (s ? s.y : wy) - g.start![1]
        setHover(s)
      }
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; guiasDoMovimento.current = null }
      // arrastando um perfil: as pontas puxam pra lateral encostar na parede e nos outros perfis
      const um = g.keys.length === 1 && g.keys[0][0] === 's' && !e.altKey ? g.base.shapes.find(x => 's' + x.id === g.keys![0]) : undefined
      if (um?.kind === 'perfil' && !um.vertical) for (const i of [0, um.pts.length - 2]) {
        const px0 = um.pts[i] + dx, py0 = um.pts[i + 1] + dy, q = imaPerfil(px0, py0, um.id, um.w)
        if (q) { dx += q[0] - px0; dy += q[1] - py0; guiasDoMovimento.current = null }
      }
      setEd(applyXf(g.base, g.keys, [1, 0, 0, 1, dx, dy]))
      return
    }
    if (g?.type === 'mira' && g.base) {
      if (!g.moved && Math.hypot(px - g.x, py - g.y) < 3) return
      g.moved = true
      setEd({ ...g.base, shapes: g.base.shapes.map(x => (x.id !== g.dim ? x : { ...x, itens: (x.itens ?? []).map((it, i) => {
        if (i !== g.grip) return it
        const u = modelRef.current!.unitToMeters, q = pontoEm(x.pts, it.f), l = luzDoSpot(x.specs?.[it.t]?.luz, x.specs?.[it.t]?.name)
        const pd = l?.pd ?? 2.5, sala = salaEm(g.base!.shapes, q.x, q.y)
        return { ...it, aim: mirarEm((wx - q.x) * u, (wy - q.y) * u, Math.max(0.1, pd - (l?.plano ?? 0)), pd, az => (sala ? distParede(sala, q.x, q.y, az, abertasDe(g.base!.shapes, sala)) * u : Infinity)) }
      }) })) })
      return
    }
    if (g?.type === 'trilhoItem' && g.base) {
      if (!g.moved && Math.hypot(px - g.x, py - g.y) < 3) return
      g.moved = true
      if (g.base.shapes.find(x => x.id === g.dim)?.kind === 'perfil') { setEd({ ...g.base, shapes: moverSpot(g.base.shapes, g.dim!, g.grip!, wx, wy) }); return }
      setEd({ ...g.base, shapes: g.base.shapes.map(x => (x.id !== g.dim ? x : { ...x, itens: (x.itens ?? []).map((it, i) => { if (i !== g.grip) return it; const f = projetar(x.pts, wx, wy), q = pontoEm(x.pts, f), lado = (q.ux * (wy - q.y) - q.uy * (wx - q.x)) >= 0 ? 1 : -1; return { ...it, f, lado } }) })) })
      return
    }
    if (g?.type === 'redim' && g.base) {
      if (!g.moved && Math.hypot(px - g.x, py - g.y) < 3) return
      g.moved = true
      const grupo = formasEscolhidas(g.base, selRef.current); if (!grupo) return
      const snap = findSnap(wx, wy, new Set(grupo.map(x => 's' + x.id)))
      setHover(snap)
      const novas = new Map(arrastarAlca(grupo, g.grip!, snap ? snap.x : wx, snap ? snap.y : wy, 0.02 / u2m).map(x => [x.id, x]))
      setEd({ ...g.base, shapes: g.base.shapes.map(x => novas.get(x.id) ?? x) })
      return
    }
    if (g?.type === 'bloco' && g.base) {
      if (!g.moved && Math.hypot(px - g.x, py - g.y) < 3) return
      g.moved = true
      const c = g.base.cp.find(x => x.id === g.dim), o = c && modelRef.current!.objs[c.src]
      if (!c || !o) return
      const snap = findSnap(wx, wy, new Set(['c' + c.id])); setHover(snap)
      const bb = o.bbox as BBox, xf = xfNaPlanta(o.name, c.xf, view.current.scale, 14, escalaReal, bb[2] - bb[0])
      const lados = ALCAS_DO_BLOCO[g.grip!], local = noBloco(xf, snap ? snap.x : wx, snap ? snap.y : wy)
      // luminária não distorce; móvel estica cada lado separado (os de uma medida só, por igual)
      const uniforme = !ehMovel(o.name) || lerMovel(o.name)?.tipo.campos.length === 1
      g.escala = escalaDaAlca(bb, lados, local, uniforme)
      const { fx, fy, ax, ay } = g.escala
      setEd({ ...g.base, cp: g.base.cp.map(x => (x.id === c.id ? { ...x, xf: escalar(x.xf, fx, fy, ax, ay) } : x)) })
      return
    }
    if (g?.type === 'grip' && g.base) {
      if (!g.moved && Math.hypot(px - g.x, py - g.y) < 3) return
      g.moved = true
      const alvo = g.base.shapes.find(x => x.id === g.dim)
      // ponta de perfil ou fita reta: ímã próprio, que não recua nem prende
      const ponta = !!alvo && (alvo.kind === 'perfil' || alvo.kind === 'fita') && alvo.pts.length === 4 && !alvo.vertical && g.grip! < 2
      const achado = findSnap(wx, wy, new Set(['s' + g.dim]))
      const snap = ponta && achado?.kind !== 'ponta' ? null : achado
      const [tx, ty] = snap ? [snap.x, snap.y] : [wx, wy]
      setHover(snap)
      setEd({ ...g.base, shapes: g.base.shapes.map(x => {
        if (x.id !== g.dim) return x
        let p = [tx, ty]
        if (ponta && snap && x.kind === 'perfil' && !e.altKey) {
          const fixo: [number, number] = [x.pts[g.grip === 0 ? 2 : 0], x.pts[g.grip === 0 ? 3 : 1]]
          p = pontaNaQuina(fixo, [x.pts[g.grip === 0 ? 0 : 2], x.pts[g.grip === 0 ? 1 : 3]], [tx, ty], (x.w ?? 0) * 0.75)
        }
        if (x.kind === 'perfil' && !snap && !e.altKey && !ponta && !(g.grip === 2 && x.pts.length === 4)) p = imaPerfil(p[0], p[1], x.id, x.w, [wx, wy]) ?? p
        if (ponta && !snap && !e.altKey) p = medidaDosOutros([x.pts[g.grip === 0 ? 2 : 0], x.pts[g.grip === 0 ? 3 : 1]], [wx, wy], x.id)
        if ((x.kind === 'fita' || x.kind === 'ambiente' || x.kind === 'trilho') && !e.shiftKey && !snap) { const j = g.grip! > 0 ? g.grip! - 1 : 1; p = ortho(p, [x.pts[j * 2], x.pts[j * 2 + 1]], true) }
        // mexer no desenho volta a valer a medida desenhada
        return { ...dragGrip(x, g.grip!, p[0], p[1], 0.01 / u2m, e.altKey), metros: g.grip === 2 && x.kind === 'perfil' ? x.metros : undefined }
      }) })
      return
    }
    if (g?.type === 'rotulo' && g.base) {
      if (!g.moved && Math.hypot(px - g.x, py - g.y) < 4) return
      g.moved = true
      setEd({ ...g.base, shapes: g.base.shapes.map(x => {
        if (x.id !== g.dim) return x
        const [lx, ly] = x.rotulo ?? posNomes.current.get(x.id) ?? roomLabel(x)
        return { ...x, rotulo: [lx + wx - g.start![0], ly + wy - g.start![1]] }
      }) })
      return
    }
    if (g?.type === 'caixa' && g.base) {
      if (!g.moved && Math.hypot(px - g.x, py - g.y) < 3) return
      g.moved = true
      const sh0 = g.base.shapes.find(x => x.id === g.dim); if (!sh0) return
      const h0 = sh0.h ?? 0.1
      if (g.grip === 1) { // tamanho das letras (e da caixa junto): proporcional à distância do cursor ao ponto do texto
        const r = Math.max(0.2, Math.min(8, Math.hypot(wx - sh0.pts[0], wy - sh0.pts[1]) / g.cx))
        setEd({ ...g.base, shapes: g.base.shapes.map(x => (x.id === g.dim ? { ...x, h: h0 * r, caixaW: x.caixaW ? x.caixaW * r : undefined } : x)) })
      } else { // largura da caixa: o texto quebra em linhas
        const dir: [number, number] = sh0.kind === 'text' ? [Math.cos(sh0.rot ?? 0), Math.sin(sh0.rot ?? 0)] : [sh0.pts[0] < sh0.pts[2] ? -1 : 1, 0]
        const gap = sh0.kind === 'arrow' ? h0 * 0.3 : 0, pad = sh0.fill ? 0.25 * h0 : 0
        const larg = Math.max(h0 * 0.55 * 2, (wx - sh0.pts[0]) * dir[0] + (wy - sh0.pts[1]) * dir[1] - gap - pad)
        setEd({ ...g.base, shapes: g.base.shapes.map(x => (x.id === g.dim ? { ...x, caixaW: larg } : x)) })
      }
      return
    }
    if (g?.type === 'alcance' && g.base) {
      const pf = pontaFacho.current, m = modelRef.current
      if (!pf || !m || (!g.moved && Math.hypot(px - g.x, py - g.y) < 3)) return
      g.moved = true
      if (g.base.shapes.find(x => x.id === g.dim)?.facho45) { // facho em corte: a bolinha aponta pra onde a luz vai
        setEd({ ...g.base, shapes: g.base.shapes.map(x => (x.id === g.dim ? { ...x, pts: [x.pts[0], x.pts[1], wx, wy] } : x)) })
        return
      }
      const d = Math.round(Math.max(0.05, ((wx - pf.ox) * pf.nx + (wy - pf.oy) * pf.ny) * m.unitToMeters) * 100) / 100
      setEd({ ...g.base, shapes: g.base.shapes.map(x => (x.id === g.dim ? { ...x, alcanceVista: d } : x)) })
      return
    }
    if (g?.type === 'dimponta' && g.base) {
      if (!g.moved && Math.hypot(px - g.x, py - g.y) < 3) return
      g.moved = true
      const d = g.base.dims.find(x => x.id === g.dim)!, snap = findSnap(wx, wy, new Set(['d' + d.id]))
      let [tx, ty] = snap ? [snap.x, snap.y] : [wx, wy]
      if (!snap && !e.shiftKey) { // sem ímã, a ponta corre na direção da própria cota
        const [ox, oy] = g.grip === 0 ? [d.bx, d.by] : [d.ax, d.ay]
        const gm = dimGeom(d), ux = gm.ny, uy = -gm.nx, t = (tx - ox) * ux + (ty - oy) * uy
        tx = ox + ux * t; ty = oy + uy * t
      }
      setHover(snap)
      setEd({ ...g.base, dims: g.base.dims.map(x => (x.id !== d.id ? x : g.grip === 0 ? { ...x, ax: tx, ay: ty } : { ...x, bx: tx, by: ty })) })
      return
    }
    if (g?.type === 'dimdrag' && g.base) {
      g.moved = true
      const d = g.base.dims.find(d => d.id === g.dim)!
      const gm = dimGeom(d)
      const off = (wx - d.ax) * gm.nx + (wy - d.ay) * gm.ny
      setEd({ ...g.base, dims: g.base.dims.map(x => (x.id === d.id ? { ...x, off } : x)) })
      return
    }
    const ar = arrasto.current
    if (ar && e.buttons & 1 && !draft.length && Math.hypot(px - ar.px, py - ar.py) > 8) setDraft([ar.p])
    if (g?.type === 'box') { setBox({ x0: g.x, y0: g.y, x1: px, y1: py }); return }
    setSegHover(tool === 'centro' ? pickSegment(wx, wy) : tool === 'fillet' ? tracoEm(wx, wy)?.q ?? null : null)
    setCursor({ x: wx, y: wy })
    setShift(e.shiftKey)
    agendarReferencia(wx, wy)
    setHover(tool === 'pan' ? null : findSnap(wx, wy))
  }
  function onUp(e?: React.MouseEvent) {
    arrasto.current = null
    guiasDoMovimento.current = null
    const g = gesture.current
    gesture.current = null
    if (!g) return
    if (g.type === 'bloco' && g.base && g.moved && g.escala) { // móvel de medidas: vira um desenho novo com o tamanho puxado
      const c = g.base.cp.find(x => x.id === g.dim), o = c && modelRef.current!.objs[c.src], lido = o ? lerMovel(o.name) : null
      if (c && o && lido) {
        const { fx, fy, ax, ay } = g.escala
        const b = blocoMovel(lido.tipo, { ...lido.v, w: lido.v.w * fx, ...(lido.v.d !== undefined ? { d: lido.v.d * fy } : {}) })
        const src = ensureObj(b), xf = trocarDesenho(c.xf, o.bbox as BBox, b.bbox as BBox, ax, ay)
        setEd({ ...g.base, cp: g.base.cp.map(x => (x.id === c.id ? { ...x, src, xf } : x)) })
        setAviso(b.name.replace(PREFIXO_MOVEL, ''))
      }
    }
    if ((g.type === 'bloco' || g.type === 'move' || g.type === 'dimdrag' || g.type === 'grip' || g.type === 'redim' || g.type === 'rotulo' || g.type === 'trilhoItem' || g.type === 'mira' || g.type === 'dimponta' || g.type === 'alcance' || g.type === 'caixa') && g.base) {
      if (g.moved) { past.current.push(g.base); future.current = []; redraw() } else setEd(g.base)
    }
    const box = boxRef.current
    if (g.type === 'box' && tool === 'areacalc') {
      setBox(null)
      if (!box || !wrapRef.current || !calcRoom || Math.abs(box.x1 - box.x0) < 6 || Math.abs(box.y1 - box.y0) < 6) return
      const cw = wrapRef.current.clientWidth, ch = wrapRef.current.clientHeight
      const pts = ([[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]] as const).flatMap(([x, y]) => toWorld(x, y, cw, ch))
      const id = Date.now(), n = (calcRoom.areas?.length ?? 0) + 1
      patchShape(calcRoom.id, r => ({ ...r, areas: [...(r.areas ?? []), { id, nome: n === 1 ? 'Bancada' : `Área ${n}`, pts, meta: 300, plano: 0.9 }] }))
      setAreaSel(id); setTool('select')
      return
    }
    if (g.type === 'box' && tool === 'identificar') {
      setBox(null)
      if (!box || !wrapRef.current || Math.abs(box.x1 - box.x0) < 4 || Math.abs(box.y1 - box.y0) < 4) return
      const cw = wrapRef.current.clientWidth, ch = wrapRef.current.clientHeight
      const [ax, ay] = toWorld(Math.min(box.x0, box.x1), Math.max(box.y0, box.y1), cw, ch)
      const [bx, by] = toWorld(Math.max(box.x0, box.x1), Math.min(box.y0, box.y1), cw, ch)
      identificar([ax, ay, bx, by])
      return
    }
    if (g.type === 'box' && tool === 'plotar') {
      setBox(null)
      if (!box || !wrapRef.current || Math.abs(box.x1 - box.x0) < 8 || Math.abs(box.y1 - box.y0) < 8) return
      const cw = wrapRef.current.clientWidth, ch = wrapRef.current.clientHeight
      const [ax, ay] = toWorld(Math.min(box.x0, box.x1), Math.max(box.y0, box.y1), cw, ch)
      const [bx, by] = toWorld(Math.max(box.x0, box.x1), Math.min(box.y0, box.y1), cw, ch)
      const area = trimArea([ax, ay, bx, by], caixasDoDesenho())
      const alvo = marcarFolha.current; marcarFolha.current = null
      if (alvo === 'nova') { // mais uma folha no mesmo PDF
        const n = (plotRef.current.extras?.length ?? 0) + 1
        setPlot(p => ({ ...p, extras: [...(p.extras ?? []), { area, zoom: 1, desloc: [0, 0] }] })); setPlotPag(n + 1)
      } else if (typeof alvo === 'number' && alvo > 0) { // refaz o recorte de uma folha já criada
        setPlot(p => ({ ...p, extras: (p.extras ?? []).map((x, i) => (i === alvo - 1 ? { ...x, area, zoom: 1, desloc: [0, 0] } : x)) })); setPlotPag(alvo + 1)
      } else setPlot(p => ({ ...p, area, zoom: 1, desloc: [0, 0] }))
      setTool('select'); setPlotUi(true)
      return
    }
    if (g.type === 'box' && box && model && wrapRef.current) {
      const { w, h } = { w: wrapRef.current.clientWidth, h: wrapRef.current.clientHeight }
      const [ax, ay] = toWorld(Math.min(box.x0, box.x1), Math.max(box.y0, box.y1), w, h)
      const [bx, by] = toWorld(Math.max(box.x0, box.x1), Math.min(box.y0, box.y1), w, h)
      const crossing = box.x1 < box.x0
      const e0 = edRef.current
      const keys: string[] = []
      const test = (k: string) => {
        const bb = bboxOf(e0, k); if (!bb) return
        const inside = bb[0] >= ax && bb[2] <= bx && bb[1] >= ay && bb[3] <= by
        const touch = !(bb[2] < ax || bb[0] > bx || bb[3] < ay || bb[1] > by)
        if (crossing ? touch : inside) keys.push(k)
      }
      for (let i = 0; i < model.objs.length; i++) if (layerVis[model.objs[i].layer] && model.objs[i].kind !== 'LIB') test('o' + i)
      e0.cp.forEach(c => test('c' + c.id)); e0.shapes.forEach(s => { if (!(crossing && isRoom(s))) test('s' + s.id) }); e0.dims.forEach(d => test('d' + d.id))
      setSel(prev => (e?.shiftKey ? Array.from(new Set([...prev, ...keys])) : keys))
      // linhas dentro da caixa que fazem parte de um bloco maior (que não foi selecionado)
      const pegos = new Set(keys), apagados = new Set(e0.cut), dentro: number[] = []
      for (let i = 0; i < model.segLayer.length; i++) {
        const o = model.segObj[i], v = e0.ov[o]
        if (v === null || !layerVis[model.segLayer[i]] || model.objs[o].kind === 'LIB' || pegos.has('o' + o) || apagados.has(i)) continue
        const [x1, y1, x2, y2] = tracoNoLugar(model, i, v) // o objeto pode ter sido movido
        if (Math.min(x1, x2) < ax || Math.max(x1, x2) > bx || Math.min(y1, y2) < ay || Math.max(y1, y2) > by) continue
        dentro.push(i)
      }
      setRecorte(dentro.length && dentro.length <= 20000 ? dentro : null)
    }
    setBox(null)
  }
  const comForma = tool === 'linha' || tool === 'retangulo' || tool === 'circulo' || (tool === 'medir' && draft.length === 1) // cota: dá pra digitar a medida após o 1º ponto
  /** Aplica o que foi digitado ao ponto indicado pelo mouse. */
  function comMedida(p: number[]): number[] {
    if (!comForma || !draft.length) return p
    return comMedidas(tool === 'medir' ? 'linha' : tool as 'linha' | 'retangulo' | 'circulo', draft[0], p, num(medidas.a) / u2m, num(medidas.b) / u2m)
  }
  function criarForma(p: number[]) {
    const e0 = edRef.current, de = draft[0]
    if (!de) return
    if (tool === 'medir') { // fixa o 2º ponto; falta só clicar onde a cota fica
      if (Math.hypot(p[0] - de[0], p[1] - de[1]) < 1e-9) return
      setDraft([de, p]); setMedidas({ a: '', b: '' }); return
    }
    const [x0, y0] = de, [x1, y1] = p
    let nova: Omit<Shape, 'id'>
    if (tool === 'linha') {
      if (Math.hypot(x1 - x0, y1 - y0) < 1e-9) return
      nova = { kind: 'line', pts: [x0, y0, x1, y1], stroke, fill: null, estilo: estiloLinha }
    } else if (tool === 'retangulo') {
      if (Math.abs(x1 - x0) < 1e-9 || Math.abs(y1 - y0) < 1e-9) return
      nova = { kind: 'rect', pts: [x0, y0, x1, y0, x1, y1, x0, y1], stroke, fill: useFill ? fill : null, estilo: estiloLinha, padrao: padraoFill }
    } else {
      const r = Math.hypot(x1 - x0, y1 - y0)
      if (r < 1e-9) return
      nova = { kind: 'circle', pts: [x0, y0, r], stroke, fill: useFill ? fill : null, estilo: estiloLinha, padrao: padraoFill }
    }
    commit({ ...e0, shapes: [...e0.shapes, { ...nova, id: e0.next }], next: e0.next + 1 })
    setMedidas({ a: '', b: '' })
    setDraft(tool === 'linha' ? [p] : []) // a linha continua do último ponto; Esc / botão direito termina
  }
  function onClick(e: React.MouseEvent) {
    if (tool === 'select' || tool === 'pan' || tool === 'plotar' || tool === 'identificar' || tool === 'areacalc' || tool === 'abrir') return
    if (textEditRef.current) return // o campo de texto está aberto (o blur confirma)
    const { p: raw } = point(e)
    const { px: cx, py: cy, w: cw, h: ch } = pos(e)
    const { p: mirado, snap: capturado } = mirar(...toWorld(cx, cy, cw, ch), e.shiftKey)
    if (tool === 'perfil') { if (!draft.length) cliquesDoPerfil.current = []; cliquesDoPerfil.current.push(toWorld(cx, cy, cw, ch)); noEixo.current = e.altKey }
    // clicou em cima de uma quina ou ponto (quadrado verde): é ali, nenhum ímã mexe depois
    let p = (tool === 'perfil' && !capturado && !e.shiftKey && !e.altKey && imaPerfil(mirado[0], mirado[1], undefined, undefined, toWorld(cx, cy, cw, ch))) || mirado
    if ((tool === 'perfil' || tool === 'fita') && draft.length === 1 && !capturado && !e.altKey) p = medidaDosOutros(draft[0] as [number, number], e.shiftKey ? mirado as [number, number] : toWorld(cx, cy, cw, ch))
    const last = draft[draft.length - 1]
    limparReferencias() // cada ponto colocado começa sem referências, como no AutoCAD
    const e0 = edRef.current
    if (tool === 'centro') {
      const { px, py, w, h } = pos(e)
      const seg = pickSegment(...toWorld(px, py, w, h))
      if (!seg) { setAviso('Clique em cima de uma linha.'); return }
      if (!centroA) { setCentroA(seg); setAviso(null); return }
      const c0 = centerline(centroA, seg)
      setCentroA(null)
      // estica 3 m pra cada lado (a linha só do trecho das paredes ficava curta demais)
      let c = c0
      if (c0 && modelRef.current) {
        const L = Math.hypot(c0[2] - c0[0], c0[3] - c0[1]), ex = 3 / modelRef.current.unitToMeters
        const ux = (c0[2] - c0[0]) / L, uy = (c0[3] - c0[1]) / L
        c = [c0[0] - ux * ex, c0[1] - uy * ex, c0[2] + ux * ex, c0[3] + uy * ex]
      }
      if (!c) { setAviso('Não deu pra criar a linha central com essas duas linhas.'); return }
      commit({ ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'line', pts: [...c], stroke: '#f87171', fill: null, dash: true }], next: e0.next + 1 })
      setAviso(null); return
    }
    if (tool === 'facho') { // 1º clique: onde o perfil fica; 2º: pra onde e até onde a luz vai
      if (!last) { setDraft([p]); return }
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1e-9) return
      commit({ ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'line', pts: [...last, ...p], stroke: '#f97316', fill: null, facho45: true }], next: e0.next + 1 })
      setDraft([]); return
    }
    if (tool === 'alimentar') { novaAlimentacao(...toWorld(cx, cy, cw, ch)); return }
    if (tool === 'alojar') { alojarNaLuminaria(...toWorld(cx, cy, cw, ch)); return }
    if (tool === 'copiar') {
      if (!selRef.current.length) { const hit = hitTest(...toWorld(cx, cy, cw, ch)); if (hit) setSel([hit]); return }
      copiarEmSerie(p); return
    }
    if (tool === 'fillet') { const { px, py, w, h } = pos(e); filetar(...toWorld(px, py, w, h)); return }
    if (tool === 'aparar') { const { px, py, w, h } = pos(e); aparar(...toWorld(px, py, w, h), e.shiftKey); return }
    if (tool === 'offset') { const { px, py, w, h } = pos(e); offset(...toWorld(px, py, w, h)); return }
    if (tool === 'guia') {
      if (!draft.length) { setDraft([p]); return }
      const dx = p[0] - draft[0][0], dy = p[1] - draft[0][1], L = Math.hypot(dx, dy)
      if (L < 1e-9) return
      // "infinita": atravessa o desenho todo com folga pros dois lados
      const m = modelRef.current!
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (let i = 0; i < m.segs.length; i += 2) { const x = m.segs[i], y = m.segs[i + 1]; if (!Number.isFinite(x) || !Number.isFinite(y)) continue; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
      // um traço perdido bem longe (ou coordenada inválida) não pode esticar a guia a ponto de ela sumir
      const diag = Math.hypot(x1 - x0, y1 - y0), minExt = 50 / m.unitToMeters, maxExt = 500 / m.unitToMeters
      const ext = Number.isFinite(diag) ? Math.min(Math.max(diag, minExt), maxExt) : minExt
      const ux = dx / L, uy = dy / L, [ax, ay] = draft[0]
      commit({ ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'line', pts: [ax - ux * ext, ay - uy * ext, ax + ux * ext, ay + uy * ext], stroke: '#22d3ee', fill: null, dash: true }], next: e0.next + 1 })
      setDraft([]); return
    }
    if (tool === 'distribuir') {
      if (dist.escolhendo) {
        const { px, py, w, h } = pos(e)
        const hit = hitTest(...toWorld(px, py, w, h))
        if (!hit || !modelaveis([hit]).length) { setAviso('Clique numa luminária (bloco) pra usar como modelo.'); return }
        aplicarDistribuir([hit]); return
      }
      if (dist.pts.length >= 3) return
      const q = (dist.pts.length === 2 ? raw : p) as [number, number]
      if (dist.pts.length === 1 && Math.hypot(q[0] - dist.pts[0][0], q[1] - dist.pts[0][1]) < 1e-9) return
      setAviso(null); setDist({ pts: [...dist.pts, q], escolhendo: false }); return
    }
    if (tool === 'ambiente') {
      if (ambClique.current && !draft.length) { ambienteNoClique(raw[0], raw[1]); return }
      if (roomModal) return
      if (draft.length >= 3 && Math.hypot(raw[0] - draft[0][0], raw[1] - draft[0][1]) <= 10 / view.current.scale) { finishRoom(); return }
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 4 / view.current.scale) setDraft([...draft, p])
      return
    }
    if (tool === 'medir' && cotaCurva && !draft.length) { cotarCurva(raw[0], raw[1]); return }
    if ((tool === 'perfil' || tool === 'fita') && descida) {
      const alt = num(alturaDesc)
      if (!(alt > 0)) { setAviso('Digite a altura da descida, em metros.'); return }
      const base = { pts: [p[0], p[1], p[0], p[1]], vertical: true, metros: alt, w: 0.16 / u2m, fill: null }
      addTape(tool === 'fita' ? { ...base, kind: 'fita', stroke: fitaCor } : { ...base, kind: 'perfil', stroke: perfilCor, tapeColor: fitaCor })
      return
    }
    if ((tool === 'perfil' || tool === 'fita') && seguir && !draft.length) { seguirNoDesenho(raw[0], raw[1]); return }
    if (tool === 'perfil' && perfilModo === 'linha' && !(num(perfilM) > 0)) { if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-9) setDraft([...draft, p]); return }
    if (tool === 'perfil') {
      if (!draft.length) { setDraft([p]); return }
      const d = Math.hypot(p[0] - draft[0][0], p[1] - draft[0][1])
      if (d < 1e-9) return
      if (perfilModo === 'retangulo') {
        const [x0, y0] = draft[0], [x1, y1] = p
        if (Math.abs(x1 - x0) < 1e-9 || Math.abs(y1 - y0) < 1e-9) return
        addTape({ kind: 'perfil', pts: porDentro([x0, y0, x1, y0, x1, y1, x0, y1, x0, y0]), w: num(perfilCm, 3) / 100 / u2m, stroke: perfilCor, tapeColor: fitaCor, fill: null })
        return
      }
      const L = num(perfilM) / u2m
      const end = L > 0 ? [draft[0][0] + ((p[0] - draft[0][0]) / d) * L, draft[0][1] + ((p[1] - draft[0][1]) / d) * L] : p
      addTape({ kind: 'perfil', pts: porDentro([draft[0][0], draft[0][1], end[0], end[1]]), w: num(perfilCm, 3) / 100 / u2m, stroke: perfilCor, tapeColor: fitaCor, fill: null })
      return
    }
    if (tool === 'trilho') { if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-9) setDraft([...draft, p]); return }
    if (tool === 'fita') { if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-9) setDraft([...draft, p]); return }
    if (tool === 'texto') { setTextEdit({ kind: 'text', x: p[0], y: p[1], value: '' }); return }
    if (tool === 'janela') {
      if (!draft.length) { setDraft([p]); return }
      const [hx, hy] = draft[0], d = Math.hypot(p[0] - hx, p[1] - hy); if (d < 1e-9) return
      const L = janelaCfg.larg / u2m
      commit({ ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'janela', stroke, fill: null, w: janelaCfg.esp / u2m, pts: [hx, hy, hx + (p[0] - hx) / d * L, hy + (p[1] - hy) / d * L] }], next: e0.next + 1 })
      setSel(['s' + e0.next]); setDraft([]); return
    }
    if (tool === 'porta') {
      if (!draft.length) { setDraft([p]); return }
      const [hx, hy] = draft[0], d = Math.hypot(p[0] - hx, p[1] - hy); if (d < 1e-9) return
      const L = portaCfg.larg / u2m
      commit({ ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'porta', stroke, fill: null, pts: [hx, hy, hx + (p[0] - hx) / d * L, hy + (p[1] - hy) / d * L], lado: portaCfg.lado, folhas: portaCfg.tipo === 'vidro' ? portaCfg.folhas : undefined }], next: e0.next + 1 })
      setSel(['s' + e0.next]); setDraft([]); return
    }
    if (tool === 'seta') {
      if (!draft.length) { setDraft([p]); return }
      const ult = draft[draft.length - 1]
      if (Math.hypot(p[0] - ult[0], p[1] - ult[1]) < 4 / view.current.scale) return // mesmo ponto (ex.: os dois cliques de um duplo clique)
      if (setaDobras) { setDraft([...draft, p]); return } // com dobras: cada clique é uma dobra; duplo clique, Enter ou botão direito termina
      setTextEdit({ kind: 'arrow', x: p[0], y: p[1], tip: draft[0], value: '' }); setDraft([]); return
    }
    if (tool === 'inserir') {
      if (!placing) return
      commit({ ...e0, cp: [...e0.cp, { id: e0.next, src: placing.obj, xf: matrizDeColocacao(p), spec: placing.spec }], next: e0.next + 1 })
      setSel(['c' + e0.next]); return
    }
    if (tool === 'linha' || tool === 'retangulo' || tool === 'circulo') {
      if (!draft.length) { setMedidas({ a: '', b: '' }); setDraft([p]); return }
      criarForma(comMedida(p))
    } else if (tool === 'escalar') {
      if (!draft.length) { setDraft([p]); return }
      const d = Math.hypot(p[0] - draft[0][0], p[1] - draft[0][1]); if (d < 1e-9) return
      const m = modelRef.current; if (!m) return
      const atual = (d * m.unitToMeters).toFixed(3).replace('.', ',')
      const r = window.prompt(`Medida real entre os dois pontos, em metros (hoje mede ${atual} m):`, atual)
      setDraft([])
      const real = r ? Number(r.replace(',', '.')) : NaN
      if (!(real > 0)) return
      trocarUnidade((real / d), 'escala calibrada')
      setAviso(`Desenho escalado: os dois pontos agora medem ${real.toString().replace('.', ',')} m. Todas as medidas acompanharam.`)
      setTool('select')
    } else if (tool === 'medir') {
      if (draft.length === 1) { criarForma(comMedida(p)); return }
      if (!draft.length) { setMedidas({ a: '', b: '' }); setDraft([p]); return }
      const d: Dim = { id: e0.next, ax: draft[0][0], ay: draft[0][1], bx: draft[1][0], by: draft[1][1], off: 0 }
      const g = dimGeom(d)
      d.off = (raw[0] - d.ax) * g.nx + (raw[1] - d.ay) * g.ny
      commit({ ...e0, dims: [...e0.dims, d], next: e0.next + 1 })
      setDraft([]); setVerCotas(true)
    }
  }

  useEffect(() => { setStateMenu(false) }, [sel])
  useEffect(() => {
    setDraft([]); if (tool !== 'inserir') setPlacing(null)
    limparReferencias(); setMedidas({ a: '', b: '' })
    if (tool !== 'perfil' && tool !== 'fita') modeloTape.current = null
    if (tool !== 'ambiente') ambClique.current = false
    setCentroA(null); setSegHover(null); setIdent(null); setDist({ pts: [], escolhendo: false }); if (tool === 'centro' || tool === 'distribuir') setAviso(null)
    // texto novo nasce legível no zoom atual (~14 px de altura); dá pra ajustar no campo "Texto"
    if ((tool === 'texto' || tool === 'seta') && model) setTextH(String(Number(((14 / view.current.scale) * model.unitToMeters).toPrecision(2))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool])

  // seta com dobras: o último ponto clicado é onde fica o texto; os do meio viram as dobras do traço
  function finishSeta() {
    if (draft.length < 2) { setDraft([]); return }
    const ult = draft[draft.length - 1], meio = draft.slice(1, -1).reverse().flat()
    setTextEdit({ kind: 'arrow', x: ult[0], y: ult[1], tip: draft[0], via: meio, value: '' }); setDraft([])
  }
  function onDbl(e: React.MouseEvent) {
    if (tool === 'select') {
      const { px, py, w, h } = pos(e), k = hitTest(...toWorld(px, py, w, h)), est = k ? estanteDe(k) : null
      if (est !== null) { setEstanteModal(est); return }
    }
    if (tool === 'seta') { finishSeta(); return }
    if (tool === 'fita') { finishFita(); return }
    if (tool === 'perfil' && perfilModo === 'linha') { finishPerfil(); return }
    if (tool === 'trilho') { finishTrilho(); return }
    if (tool === 'ambiente') { finishRoom(); return }
    if (tool === 'copiar') return
    if (tool !== 'select') { setDraft([]); return }
    const { px, py, w, h } = pos(e)
    const pf = pontaFacho.current
    if (pf && selRef.current[0] === 's' + pf.id) { // duplo clique na bolinha: volta à medida automática
      const [wx, wy] = toWorld(px, py, w, h)
      if (Math.hypot(pf.x - wx, pf.y - wy) <= 10 / view.current.scale) { commit({ ...edRef.current, shapes: edRef.current.shapes.map(x => (x.id === pf.id ? { ...x, alcanceVista: undefined } : x)) }); setAviso('Alcance voltou ao medido no desenho.'); return }
    }
    const hit = hitTest(...toWorld(px, py, w, h))
    if (hit && hit[0] === 'c' && edRef.current.cp.some(c => c.id === Number(hit.slice(1)) && modelRef.current?.objs[c.src]?.attdefs?.some(d => !d.constant))) {
      setSel([hit]); setTimeout(() => document.getElementById('attr-0')?.focus(), 60); return
    }
    if (!hit) return
    if (hit[0] === 'd' && modelRef.current) { // duplo clique na cota: digitar o tamanho
      const d = edRef.current.dims.find(x => 'd' + x.id === hit)
      if (d) { setSel([hit]); setCotaEdit({ id: d.id, value: (dimGeom(d).len * modelRef.current.unitToMeters).toFixed(2).replace('.', ',') }) }
      return
    }
    const room = edRef.current.shapes.find(x => 's' + x.id === hit && isRoom(x))
    if (room) { setSel([hit]); renameRoom(room); return }
    if (hit[0] === 'c' || (hit[0] === 's' && edRef.current.shapes.some(x => 's' + x.id === hit && (isTape(x) || x.kind === 'fonte')))) { setSel([hit]); openSpecs([hit]); return }
    if (hit[0] !== 's') return
    const sh = edRef.current.shapes.find(x => x.id === Number(hit.slice(1)))
    if (!sh || (sh.kind !== 'text' && sh.kind !== 'arrow')) return
    setTextEdit({ kind: sh.kind, id: sh.id, x: sh.pts[0], y: sh.pts[1], value: sh.text ?? '' })
  }
  function commitText(cancel = false) {
    const te = textEditRef.current
    if (!te) return
    setTextEdit(null); textEditRef.current = null
    if (cancel) return
    const value = te.value.trim()
    const e0 = edRef.current
    const h = (parseFloat(textH.replace(',', '.')) || 0.15) / u2m
    if (te.id !== undefined) {
      if (!value && te.kind === 'text') { commit(deleteKeys(e0, ['s' + te.id])); setSel([]); return }
      commit({ ...e0, shapes: e0.shapes.map(x => (x.id === te.id ? { ...x, text: value } : x)) }); return
    }
    if (te.kind === 'text') {
      if (!value) return
      commit({ ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'text', pts: [te.x, te.y], text: value, h, rot: 0, stroke, fill: null }], next: e0.next + 1 })
    } else {
      commit({ ...e0, shapes: [...e0.shapes, { id: e0.next, kind: 'arrow', pts: [te.x, te.y, ...(te.via ?? []), te.tip![0], te.tip![1]], text: value, h, stroke, fill: null }], next: e0.next + 1 })
    }
  }

  // ── Biblioteca ───────────────────────────────────────────────────────────
  useEffect(() => {
    listCadLibrary().then(r => { if (r.rows) setLib(r.rows.map(x => ({ ...x, data: normalizeLibBlock(x.data) }))); else if (r.error) setLibMsg(r.error) }).catch(() => {})
  }, [])
  // coloca a definição do bloco no desenho aberto (uma vez por bloco) e devolve o índice do objeto
  function ensureObj(b: LibBlock): number {
    const m = modelRef.current!
    let obj = libObj.current.get(b.name)
    if (obj === undefined) {
      const r = appendLibBlock(m, b)
      modelRef.current = r.model; setModel(r.model)
      if (r.layerAdded) setLayerVis(v => [...v, true])
      obj = r.obj; libObj.current.set(b.name, obj); libDefs.current.set(b.name, b)
    }
    return obj
  }
  // ao escolher um bloco: primeiro as especificações, depois é só clicar na planta
  function startPlace(b: LibBlock) {
    if (!modelRef.current) return
    setSpecModal({ block: b, title: b.name, form: { ...(lastSpec.current.get(b.name) ?? guessSpec(b.name)) }, showPower: true })
  }
  // móvel: vai direto pra planta, sem a tela de especificação (não entra na legenda)
  function colocarMovel(b: LibBlock) {
    const m = modelRef.current; if (!m) return
    setPlacing({ name: b.name, obj: ensureObj(b), s: b.unitToMeters / m.unitToMeters, spec: guessSpec(b.name) }); setTool('inserir')
  }
  /** Novas medidas num móvel já colocado: troca o bloco e mantém lugar e giro. */
  function trocarMovel(ids: number[], b: LibBlock) {
    if (!modelRef.current) return
    const obj = ensureObj(b), alvo = new Set(ids)
    commit({ ...edRef.current, cp: edRef.current.cp.map(c => (alvo.has(c.id) ? { ...c, src: obj } : c)) })
  }
  const specOfShape = (sh: Shape): Spec => sh.spec ?? { name: sh.kind === 'perfil' ? 'Perfil + Fita' : sh.kind === 'fita' ? 'Fita LED' : 'Fonte', mounting: '', power: '', light: '', color: sh.stroke }
  // chaves selecionadas que aceitam especificação
  function specKeys(keys: string[]) {
    const e0 = edRef.current, m = modelRef.current
    return keys.filter(k => {
      const id = Number(k.slice(1))
      if (k[0] === 'c') { const c = e0.cp.find(c => c.id === id); return !!c && m?.objs[c.src]?.kind === 'LIB' }
      if (k[0] === 's') { const sh = e0.shapes.find(x => x.id === id); return !!sh && (isTape(sh) || sh.kind === 'fonte') }
      return false
    })
  }
  function openSpecs(all: string[]) {
    const keys = specKeys(all); if (!keys.length) return
    const e0 = edRef.current, first = keys[0], id = Number(first.slice(1))
    let form: Spec
    if (first[0] === 'c') { const c = e0.cp.find(c => c.id === id)!; form = { ...(c.spec ?? guessSpec(modelRef.current!.objs[c.src].name)) } }
    else form = { ...specOfShape(e0.shapes.find(x => x.id === id)!) }
    const fitas = keys.map(k => (k[0] === 's' ? e0.shapes.find(x => x.id === Number(k.slice(1))) : undefined))
    const fita = fitas.every(x => x && isTape(x)) ? { wm: fitas[0]!.wm ? String(fitas[0]!.wm).replace('.', ',') : '', volt: fitas[0]!.volt ?? voltPadrao } : undefined
    setSpecModal({ keys, title: keys.length > 1 ? `${keys.length} itens` : form.name, form, showPower: keys.some(k => k[0] === 'c'), fita })
  }
  function confirmSpec() {
    const sm = specModal; if (!sm) return
    const form = { ...sm.form, name: sm.form.name.trim() || sm.title }
    setSpecModal(null)
    if (sm.block) {
      const m = modelRef.current; if (!m) return
      lastSpec.current.set(sm.block.name, form)
      setPlacing({ name: sm.block.name, obj: ensureObj(sm.block), s: sm.block.unitToMeters / m.unitToMeters, spec: form }); setTool('inserir')
      return
    }
    const set = new Set(sm.keys), e0 = edRef.current
    let shapes = e0.shapes.map(x => (set.has('s' + x.id) ? { ...x, spec: form, stroke: form.color || x.stroke } : x))
    let next = e0.next
    if (sm.fita) {
      const wm = num(sm.fita.wm), volt = sm.fita.volt
      const marcadas = shapes.filter(x => set.has('s' + x.id) && isTape(x))
      // quem está unido a uma das marcadas é a mesma fita: muda junto
      const ids = new Set(marcadas.flatMap(x => grupoDe(shapes, x).map(g => g.id)))
      const mudou = marcadas.some(x => (wm > 0 && wm !== x.wm) || volt !== (x.volt ?? voltPadrao))
      shapes = shapes.map(x => (ids.has(x.id) ? { ...x, wm: wm > 0 ? wm : x.wm, volt } : x))
      // as fontes ligadas são redimensionadas pro novo consumo
      if (mudou) for (const cab of Array.from(new Set(marcadas.map(cabecaDe)))) {
        const tape = shapes.find(x => x.id === cab), antigas = shapes.filter(x => x.kind === 'fonte' && x.link === cab)
        if (!tape || !antigas.length || !tape.wm) continue
        if (volt === 220) { shapes = shapes.filter(x => !(x.kind === 'fonte' && x.link === cab)); continue }
        const r = dimensionarFonte(metrosDoGrupo(shapes, tape, u2m), tape.wm)
        shapes = shapes.filter(x => !(x.kind === 'fonte' && x.link === cab))
        const base = { watts: r.potencia, volt, text: `Fonte ${r.potencia}W ${volt}V`, link: cab }
        for (let i = 0; i < r.quantidade; i++) {
          const velha = antigas[i], m0 = antigas[0]
          shapes.push(velha ? { ...velha, ...base } : { ...m0, ...base, id: next++, pts: [m0.pts[0] + i * (m0.w ?? 0) * 1.2, m0.pts[1]] })
        }
      }
    }
    commit({ ...e0, next, cp: e0.cp.map(c => (set.has('c' + c.id) ? { ...c, spec: { ...form, power: form.power } } : c)), shapes })
  }

  // ── Famílias e estados ───────────────────────────────────────────────────
  // Família = campo "family" (manual) ou o nome sem o número final ("Vigo 10 focos" → "Vigo")
  const autoStem = (name: string) => name.replace(/[\s_-]*\d+([.,]\d+)?\s*[^\d\s]*\s*$/, '').trim()
  const groups = useMemo(() => {
    const stems = new Map<string, number>()
    for (const r of lib) { const k = r.family?.trim() || autoStem(r.name); if (k) stems.set(k, (stems.get(k) ?? 0) + 1) }
    const m = new Map<string, CadLibRow[]>()
    for (const r of lib) {
      const st = r.family?.trim() || autoStem(r.name)
      const k = st && (r.family?.trim() || (stems.get(st) ?? 0) > 1) ? st : r.name
      const arr = m.get(k); if (arr) arr.push(r); else m.set(k, [r])
    }
    m.forEach(arr => arr.sort((x, y) => x.name.localeCompare(y.name, 'pt-BR', { numeric: true })))
    return Array.from(m.entries()).sort((x, y) => x[0].localeCompare(y[0], 'pt-BR', { numeric: true }))
  }, [lib])
  const groupOfName = useMemo(() => {
    const m = new Map<string, { key: string; rows: CadLibRow[] }>()
    for (const [key, rows] of groups) for (const r of rows) m.set(r.name, { key, rows })
    return m
  }, [groups])
  // seleção atual: só blocos da biblioteca, todos da mesma família com 2+ estados → mostra o menu de estado
  const stateInfo = (() => {
    if (!model || tool !== 'select' || !sel.length || sel.some(k => k[0] !== 'c')) return null
    let fam: { key: string; rows: CadLibRow[] } | null = null
    const cur = new Set<string>()
    for (const k of sel) {
      const c = ed.cp.find(c => c.id === Number(k.slice(1))); const o = c ? model.objs[c.src] : null
      if (!o || o.kind !== 'LIB') return null
      const g = groupOfName.get(o.name); if (!g || g.rows.length < 2) return null
      if (fam && fam.key !== g.key) return null
      fam = g; cur.add(o.name)
    }
    if (!fam) return null
    const bb = unionBox(ed, sel)
    return bb ? { fam, cur, bb } : null
  })()
  function changeState(row: CadLibRow) {
    if (!stateInfo || !modelRef.current) return
    const obj = ensureObj(row.data)
    const ids = new Set(sel.map(k => Number(k.slice(1))))
    const nu = guessSpec(row.name)
    commit({ ...edRef.current, cp: edRef.current.cp.map(c => {
      if (!ids.has(c.id)) return c
      if (!c.spec) return { ...c, src: obj }
      // o que veio do nome do estado antigo acompanha o novo; o que foi digitado fica
      const old = guessSpec(modelRef.current!.objs[c.src].name)
      return { ...c, src: obj, spec: { ...c.spec,
        name: c.spec.name === old.name ? nu.name : c.spec.name,
        power: c.spec.power === old.power && nu.power ? nu.power : c.spec.power,
        mounting: c.spec.mounting === old.mounting && nu.mounting ? nu.mounting : c.spec.mounting } }
    }) })
    setStateMenu(false)
  }
  /** Troca todos os blocos do item por outro da biblioteca, mantendo posição (centro), giro e ambientes. */
  /** Passa os selecionados pro modelo de um item que já está no desenho (mesmo bloco/perfil e especificação). */
  function aplicarModelo(item: Item) {
    const keys = escolherModelo, m = modelRef.current; if (!keys || !m) return
    const e0 = edRef.current, alvo = new Set(keys), origem = item.keys[0], id = Number(origem.slice(1))
    if (origem[0] === 'c') {
      const src = e0.cp.find(c => c.id === id); if (!src) return
      const sNovo = Math.hypot(src.xf[0], src.xf[1])
      const [bx0, by0, bx1, by1] = m.objs[src.src].bbox, bcx = (bx0 + bx1) / 2, bcy = (by0 + by1) / 2
      commit({ ...e0, cp: e0.cp.map(c => {
        if (!alvo.has('c' + c.id)) return c
        const [cx, cy] = centroDoBloco(c.src, c.xf)
        const ang = Math.atan2(c.xf[1], c.xf[0]), co = Math.cos(ang) * sNovo, si = Math.sin(ang) * sNovo
        const xf: M6 = [co, si, -si, co, cx - (co * bcx - si * bcy), cy - (si * bcx + co * bcy)]
        return { ...c, src: src.src, xf, spec: src.spec ? { ...src.spec, rooms: c.spec?.rooms, aim: c.spec?.aim } : undefined }
      }) })
    } else {
      const src = e0.shapes.find(x => x.id === id); if (!src) return
      commit({ ...e0, shapes: e0.shapes.map(x => (!alvo.has('s' + x.id) ? x : {
        ...x, spec: src.spec ? { ...src.spec, rooms: x.spec?.rooms } : undefined, stroke: src.stroke, wm: src.wm, volt: src.volt,
        tapeColor: x.kind === 'perfil' ? src.tapeColor ?? x.tapeColor : x.tapeColor, w: x.kind === 'perfil' && src.kind === 'perfil' ? src.w : x.w,
      })) })
    }
    setEscolherModelo(null)
    setAviso(`${keys.length} item(ns) passaram pra "${describe(item)}".`)
  }
  function substituirItem(row: CadLibRow) {
    const m = modelRef.current; if (!trocar || !m) return
    const ids = new Set(trocar.keys.filter(k => k[0] === 'c').map(k => Number(k.slice(1))))
    const obj = ensureObj(row.data)
    const sNovo = row.data.unitToMeters / m.unitToMeters
    const [bx0, by0, bx1, by1] = m.objs[obj].bbox, bcx = (bx0 + bx1) / 2, bcy = (by0 + by1) / 2
    const base = guessSpec(row.name)
    const e0 = edRef.current
    commit({ ...e0, cp: e0.cp.map(c => {
      if (!ids.has(c.id)) return c
      const [cx, cy] = centroDoBloco(c.src, c.xf)
      const ang = Math.atan2(c.xf[1], c.xf[0]), co = Math.cos(ang) * sNovo, si = Math.sin(ang) * sNovo
      const xf: M6 = [co, si, -si, co, cx - (co * bcx - si * bcy), cy - (si * bcx + co * bcy)]
      return { ...c, src: obj, xf, spec: { ...base, rooms: c.spec?.rooms, aim: undefined } }
    }) })
    setTrocar(null); setTrocarBusca('')
    setAviso(`${ids.size} peça(s) trocada(s) por "${row.name}". Posição e giro foram mantidos.`)
  }
  async function renameFamily(r: CadLibRow) {
    const v = window.prompt(`Família do bloco "${r.name}" (vazio = automática pelo nome):`, r.family ?? autoStem(r.name))
    if (v === null) return
    const res = await setCadLibraryFamily(r.id, v)
    if (res.error) { setLibMsg(res.error); return }
    setLib(l => l.map(x => (x.id === r.id ? { ...x, family: v.trim() || null } : x)))
  }
  async function onLibFile(file: File) {
    if (file.size > 60e6) { setLibMsg(`Esse arquivo tem ${(file.size / 1e6).toFixed(0)} MB — pesado demais pro navegador. No AutoCAD: rode -PURGE (Tudo) e salve, ou use WBLOCK só com os blocos que quer e suba o arquivo menor (idealmente até uns 30 MB).`); return }
    setLibMsg('Lendo o arquivo de biblioteca...'); setCand(null)
    try {
      const blocks = await loadCadLibraryFile(await file.arrayBuffer())
      if (!blocks.length) { setLibMsg('Nenhum bloco encontrado nesse arquivo.'); return }
      setCand(blocks); setCandSel(new Set(blocks.map(b => b.name))); setLibMsg(null)
    } catch (err: any) { setLibMsg(/Aborted|memory|out of/i.test(String(err?.message)) ? `Esse arquivo é pesado demais pro navegador (${(file.size / 1e6).toFixed(0)} MB). No AutoCAD: abra o arquivo, rode -PURGE (Tudo) e salve; ou use WBLOCK só com os blocos que quer e suba o arquivo menor (idealmente até uns 30 MB).` : (err?.message ?? 'Falha ao ler o arquivo.')) }
  }
  async function saveCand() {
    if (!cand) return
    setLibBusy(true); let ok = 0; const fails: string[] = []
    for (const b of cand) {
      if (!candSel.has(b.name)) continue
      const r = await saveCadLibraryBlock(b)
      if (r.error) fails.push(`${b.name}: ${r.error}`); else ok++
    }
    const r = await listCadLibrary(); if (r.rows) setLib(r.rows.map(x => ({ ...x, data: normalizeLibBlock(x.data) })))
    setLibBusy(false)
    if (fails.length) setLibMsg(`${ok} salvo(s). Falhas: ${fails.slice(0, 3).join(' · ')}`); else { setLibMsg(`${ok} bloco(s) salvo(s) na biblioteca.`); setCand(null) }
  }
  async function removeLib(id: string, name: string) {
    if (!window.confirm(`Remover "${name}" da biblioteca?`)) return
    const r = await deleteCadLibraryBlock(id)
    if (r.error) { setLibMsg(r.error); return }
    setLib(l => l.filter(x => x.id !== id))
  }
  const toolRef = useRef(tool); toolRef.current = tool
  const setaDobrasRef = useRef(setaDobras); setaDobrasRef.current = setaDobras
  /** Enter no último passo da cota: fica onde o mouse está. */
  function fecharCota() {
    if (cotaCurva) { if (curvaSel) gravarCurva(curvaSel.pts); return }
    if (!draft.length) { // Enter com uma linha acesa: cota ela inteira, falta só posicionar
      const a = cursor && !cotaCurva ? alvoDaCota(cursor.x, cursor.y) : null
      if (a) { setMedidas({ a: '', b: '' }); setDraft([[a[0], a[1]], [a[2], a[3]]]) }
      return
    }
    if (draft.length !== 2) return
    const e0 = edRef.current, d: Dim = { id: e0.next, ax: draft[0][0], ay: draft[0][1], bx: draft[1][0], by: draft[1][1], off: 0 }
    const g = dimGeom(d)
    d.off = cursor ? (cursor.x - d.ax) * g.nx + (cursor.y - d.ay) * g.ny : 0.3 / (modelRef.current?.unitToMeters ?? 1)
    commit({ ...e0, dims: [...e0.dims, d], next: e0.next + 1 }); setDraft([]); setVerCotas(true)
  }
  const finishRef = useRef<() => void>(finishFita); finishRef.current = tool === 'medir' ? fecharCota : tool === 'ambiente' ? () => finishRoom() : tool === 'trilho' ? finishTrilho : tool === 'seta' ? finishSeta : tool === 'perfil' ? finishPerfil : finishFita
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return
      const mod = ev.metaKey || ev.ctrlKey
      const k = ev.key.toLowerCase()
      if (mod && k === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return }
      if (mod && k === 'y') { ev.preventDefault(); redo(); return }
      if (mod && k === 'c') { actCopy(); return }
      if (mod && k === 'v') { ev.preventDefault(); actPaste(); return }
      if (mod && k === 'd') { ev.preventDefault(); actDuplicate(); return }
      if (mod && k === 'g') { ev.preventDefault(); ev.shiftKey ? actDesagrupar() : actAgrupar(); return }
      if (mod) return
      if (k === 'enter' && (toolRef.current === 'medir' || toolRef.current === 'fita' || toolRef.current === 'perfil' || toolRef.current === 'ambiente' || toolRef.current === 'trilho' || (toolRef.current === 'seta' && setaDobrasRef.current))) { ev.preventDefault(); finishRef.current(); return }
      if (k === 'escape') { setRecorte(null); limparReferencias(); setRoomModal(null); setPlotUi(false); setSpecModal(null); setFonteModal(null); setDraft([]); setSel([]); setTool('select') }
      else if (k === 'delete' || k === 'backspace') { ev.preventDefault(); actDelete() }
      else if (k === 'v') setTool('select')
      else if (k === 'h') setTool('pan')
      else if (k === 's') alternarIma()
      else if (k === 'm') setTool('medir')
      else if (k === 'k') setTool('escalar')
      else if (k === 'g') setTool('guia')
      else if (k === 'x') setTool('aparar')
      else if (k === 'o') setTool('offset')
      else if (k === 'u') setTool('fillet')
      else if (k === 'y') setTool('copiar')
      else if (k === 'q') setTool('facho')
      else if (k === ']' && selRef.current.length) mudarOrdem(true)
      else if (k === '[' && selRef.current.length) mudarOrdem(false)
      else if (k === 'i') setTool('identificar')
      else if (k === 'l') setTool('linha')
      else if (k === 'r') setTool('retangulo')
      else if (k === 'c') setTool('circulo')
      else if (k === 'e') setTool('centro')
      else if (k === 'd') setTool('distribuir')
      else if (k === 'n') setTool('ambiente')
      else if (k === 'p') { modeloTape.current = null; setTool('perfil') }
      else if (k === 'f') { modeloTape.current = null; setTool('fita') }
      else if (k === 'j') setTool('trilho')
      else if (k === 't') setTool('texto')
      else if (k === 'a') setTool('seta')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model])

  const blocos = useMemo(() => {
    if (!model) return []
    const c = new Map<string, number>()
    for (const b of model.inserts) c.set(b.name, (c.get(b.name) ?? 0) + 1)
    return Array.from(c.entries()).filter(([n]) => !n.startsWith('*')).sort((a, b) => b[1] - a[1])
  }, [model])

  // bloco selecionado (um só) que tem atributos editáveis
  const attrCp = (() => {
    if (!model || sel.length !== 1 || sel[0][0] !== 'c') return null
    const c = ed.cp.find(c => c.id === Number(sel[0].slice(1)))
    return c && model.objs[c.src]?.attdefs?.some(d => !d.constant) ? c : null
  })()
  const trilhoSel = sel.length === 1 ? ed.shapes.find(x => 's' + x.id === sel[0] && x.kind === 'trilho') ?? null : null
  const tapeSel = sel.length === 1 ? ed.shapes.find(x => 's' + x.id === sel[0] && isTape(x)) ?? null : null
  const legendShape = ed.shapes.find(x => x.kind === 'legenda') ?? null
  const rooms = ed.shapes.filter(isRoom)
  // ── cálculo luminotécnico do ambiente escolhido ──
  const calcRoom = calcId !== null ? rooms.find(r => r.id === calcId) ?? null : null
  const calcPar: CalcAmb = { ...CALC_PADRAO, ...(calcRoom?.calc ?? {}) }
  function calcularAmbiente(calcRoom: Shape, calcPar: CalcAmb, comMapa = true) {
    if (!model) return null
    const u = model.unitToMeters, poly = calcRoom.pts.map(v => v * u)
    const par = (s?: string) => { const r = /(\d+(?:[.,]\d+)?)/.exec(s ?? ''); return r ? Number(r[1].replace(',', '.')) : 0 }
    const pontos: FontePonto[] = [], lineares: FonteLinear[] = []
    const viz = vizinhosDe(ed.shapes, calcRoom.pts, 1 / u) // ambientes integrados: a luz deles entra aqui
    const doVizinho = (x: number, y: number) => !pointInPoly(calcRoom.pts, x, y)
    const dentroP = (x: number, y: number) => pointInPoly(calcRoom.pts, x, y) || viz.some(p => pointInPoly(p, x, y))
    for (const c of ed.cp) {
      const o = model.objs[c.src]
      if (!o || o.kind !== 'LIB') continue
      const [x0, y0, x1, y1] = o.bbox, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, m6 = c.xf
      const cx = m6[0] * mx + m6[2] * my + m6[4], cy = m6[1] * mx + m6[3] * my + m6[5]
      if (!dentroP(cx, cy)) continue
      const l = luzDoItem(c.spec?.luz, model.objs[c.src]?.name, c.spec?.name)
      if (l && (l.ies || l.fluxo)) pontos.push({ x: cx * u, y: cy * u, luz: l, watts: par(c.spec?.power), aim: c.spec?.aim, ref: { tipo: 'cp', id: c.id }, vizinho: doVizinho(cx, cy) })
    }
    for (const s of ed.shapes) {
      if (s.kind === 'trilho' || s.kind === 'perfil') for (let k = 0; k < (s.itens ?? []).length; k++) {
        const it = s.itens![k]
        const sp = s.specs?.[it.t], l = it.t === 'spot' ? luzDoSpot(sp?.luz, sp?.name) : luzDoItem(sp?.luz, sp?.name); if (!l || !(l.ies || l.fluxo)) continue
        const q = pontoEm(s.pts, it.f)
        if (dentroP(q.x, q.y)) pontos.push({ x: q.x * u, y: q.y * u, luz: l, watts: par(sp?.power), aim: aimDoItem(it, q), ref: { tipo: 'trilho', id: s.id, k }, vizinho: doVizinho(q.x, q.y) })
      }
      if ((s.kind === 'perfil' || s.kind === 'fita') && !s.vertical && s.spec?.luzLin && !s.spec.luzLin.vista && !s.spec.luzLin.nicho && s.spec.luzLin.lmm > 0) {
        for (let i = 0; i + 3 < s.pts.length; i += 2) {
          const mxp = (s.pts[i] + s.pts[i + 2]) / 2, myp = (s.pts[i + 1] + s.pts[i + 3]) / 2
          const comp = Math.hypot(s.pts[i + 2] - s.pts[i], s.pts[i + 3] - s.pts[i + 1]) || 1
          const dona = salaDaFita(ed.shapes.filter(isRoom).map(r => r.pts), mxp, myp, (-(s.pts[i + 3] - s.pts[i + 1]) / comp) * (s.spec.luzLin.lado ?? 1), ((s.pts[i + 2] - s.pts[i]) / comp) * (s.spec.luzLin.lado ?? 1), 1 / u)
          if (!dona || (dona !== calcRoom.pts && !viz.includes(dona))) continue
          const L = Math.hypot(s.pts[i + 2] - s.pts[i], s.pts[i + 3] - s.pts[i + 1]) * u
          lineares.push({ a: [s.pts[i] * u, s.pts[i + 1] * u], b: [s.pts[i + 2] * u, s.pts[i + 3] * u], l: efetiva(s.spec.luzLin, s.kind === 'perfil'), watts: (s.wm ?? 0) * L, vizinho: dona !== calcRoom.pts })
        }
      }
    }
    const r = calcular(poly, pontos, lineares, calcPar, comMapa, { abertas: calcRoom.abertas })
    // valores pontuais a cada 1 m
    const coarse: { x: number; y: number; e: number }[] = [], visto = new Set<string>()
    for (const c of r.visual) { const k = Math.round(c.x) + ',' + Math.round(c.y); if (Math.hypot(c.x - Math.round(c.x), c.y - Math.round(c.y)) < r.passoVisual * 0.75 && !visto.has(k)) { visto.add(k); coarse.push(c) } }
    return { ...r, coarse, pontos: pontos.filter(p => !p.vizinho).length, lineares: lineares.filter(f => !f.vizinho).length, fontes: { pontos, lineares, poly } }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const calcRes = useMemo(() => (calcRoom ? calcularAmbiente(calcRoom, calcPar) : null), [model, calcRoom, ed.cp, ed.shapes, calcPar.meta, calcPar.u0, calcPar.pd, calcPar.plano, calcPar.fm, calcPar.rt, calcPar.rp, calcPar.rpiso, calcPar.borda])
  function rodarRad() {
    if (!calcRes || !calcRoom) return
    setRadBusy(true)
    setTimeout(() => {
      try {
        const t = Date.now()
        const r = resolver(calcRes.fontes.poly, calcRes.fontes.pontos, calcRes.fontes.lineares, calcPar, { abertas: calcRoom.abertas })
        setRadRes({ id: calcRoom.id, r, ms: Date.now() - t }); setMapaLux(true)
      } catch (err) { setAviso('Não consegui calcular a radiosidade: ' + (err instanceof Error ? err.message : 'erro')) }
      setRadBusy(false)
    }, 30)
  }
  function aplicarAim(alvos: { ref: NonNullable<FontePonto['ref']>; aim: { incl: number; azim: number } | null }[]) {
    const e0 = edRef.current
    commit({
      ...e0,
      cp: e0.cp.map(c => { const a = alvos.find(x => x.ref.tipo === 'cp' && x.ref.id === c.id); return a && c.spec ? { ...c, spec: { ...c.spec, aim: a.aim ?? undefined } } : c }),
      shapes: e0.shapes.map(s => {
        const as = alvos.filter(x => x.ref.tipo === 'trilho' && x.ref.id === s.id); if (!as.length || !s.itens) return s
        return { ...s, itens: s.itens.map((it, k) => { const a = as.find(x => x.ref.tipo === 'trilho' && x.ref.k === k); return a ? { ...it, aim: a.aim ?? (it.t === 'spot' ? { incl: 0, azim: 0 } : undefined) } : it }) }
      }),
    })
    setAviso('Inclinação aplicada. Clique em "Recalcular com radiosidade" pra ver o efeito.')
  }
  function guardarAlt() {
    if (!calcRes || !calcRoom) return
    const rotulo = window.prompt('Nome desta alternativa (ex.: "Spots 24°", "Com sanca"):', `Alternativa ${altSeq.current}`)
    if (!rotulo) return
    const r = rad
    const alt: Alternativa = {
      id: altSeq.current++, rotulo, roomId: calcRoom.id, ambiente: calcRoom.text ?? 'Ambiente', modo: r ? 'radiosidade' : 'rápido',
      m: r ? r.m : calcRes.m, cells: r ? r.piso : calcRes.visual, passo: r ? r.passo : calcRes.passoVisual, poly: calcRes.fontes.poly, par: { ...calcPar },
      indPct: r && r.m.em ? Math.round(((r.m.em - r.emDireta) / r.m.em) * 100) : null,
    }
    setAlts(a => [...a, alt]); setAviso(`Alternativa "${rotulo}" guardada. Mude as luminárias e guarde outra pra comparar.`)
  }
  const altsDaSala = calcRoom ? alts.filter(a => a.roomId === calcRoom.id) : []
  const rad = radRes && calcRoom && radRes.id === calcRoom.id ? radRes.r : null
  // resultado de cada área marcada (usa a radiosidade quando ela foi calculada)
  const areasRes = useMemo(() => (calcRoom && calcRes && model ? (calcRoom.areas ?? []).map(a => {
    const medir = a.pts.map(v => v * model.unitToMeters), par = { ...calcPar, plano: a.plano, meta: a.meta }
    const m = calcular(calcRes.fontes.poly, calcRes.fontes.pontos, calcRes.fontes.lineares, par, false, { abertas: calcRoom.abertas, medir }).m
    if (!rad) return m
    const xs = medir.filter((_, i) => i % 2 === 0), ys = medir.filter((_, i) => i % 2 === 1), vals: number[] = []
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const x = Math.min(...xs) + ((i + 0.5) / 6) * (Math.max(...xs) - Math.min(...xs)), y = Math.min(...ys) + ((j + 0.5) / 6) * (Math.max(...ys) - Math.min(...ys))
      if (pointInPoly(medir, x, y)) vals.push(rad.ponto(x, y, a.plano, 0, 0, 1))
    }
    if (!vals.length) return m
    const em = vals.reduce((s, v) => s + v, 0) / vals.length, emin = Math.min(...vals), emax = Math.max(...vals)
    return { ...m, em, emin, emax, u0: em ? emin / em : 0 }
  }) : []), [calcRes, rad]) // eslint-disable-line react-hooks/exhaustive-deps
  // em qual ambiente está cada item (pra listar o conteúdo de cada um)
  const roomOfKey = new Map<string, string>()
  if (model && rooms.length) for (const it of items) for (const k of it.keys) {
    const linha = k[0] === 's' ? ed.shapes.find(s => 's' + s.id === k && (s.kind === 'perfil' || s.kind === 'fita' || s.kind === 'trilho')) : undefined
    const b = bboxOf(ed, k); if (b) roomOfKey.set(k, linha ? roomOfPath(ed.shapes, linha.pts, (linha.w ?? 0) / 2 + 0.08 / model.unitToMeters).nome : roomAt(ed.shapes, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2))
  }
  const selShapes = ed.shapes.filter(s => sel.includes('s' + s.id))
  const selLuminaria = ed.cp.find(c => sel.includes('c' + c.id) && model?.objs[c.src]?.kind === 'LIB' && !ehMovel(model.objs[c.src].name))
  const selMovel = ed.cp.find(c => sel.includes('c' + c.id) && ehMovel(model?.objs[c.src]?.name ?? ''))
  const sobreNome = tool === 'select' && !!cursor && !!model && !!nomeDeAmbienteEm(cursor.x, cursor.y)
  const cursorCss = tool === 'pan' ? 'grab' : tool === 'select' ? (sobreNome ? 'move' : 'default') : 'crosshair'

  const TB = ({ id, icon, label, k, sempre }: { id: Tool; icon: React.ReactNode; label: string; k: string; sempre?: boolean }) => (
    <button onClick={() => { modeloTape.current = null; setTool(id) }} title={`${label} (${k})`}
      className={cn('flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium', tool === id ? 'bg-brand-600 text-white' : 'text-navy-muted hover:bg-surface-secondary')}>{icon}<span className={sempre ? '' : 'hidden 2xl:inline'}>{label}</span></button>
  )
  const AB = ({ onClick, icon, label, disabled }: { onClick: () => void; icon: React.ReactNode; label: string; disabled?: boolean }) => (
    <button onClick={onClick} disabled={disabled} title={label}
      className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs text-navy-muted hover:bg-surface-secondary disabled:opacity-35 disabled:hover:bg-transparent">{icon}<span className="hidden 2xl:inline">{label}</span></button>
  )

  return (
    <div className="space-y-3">
      <datalist id="cores-do-desenho">{coresUsadas.map(c => <option key={c} value={c} />)}</datalist>
      {!model && !drawing && (<div className="flex items-start gap-3"><div className="flex-1">
        <h1 className="text-2xl font-bold text-navy">Kotta</h1>
        <p className="text-sm text-navy-muted">Abre DWG ou DXF no navegador. O arquivo e as suas alterações ficam salvos na sua conta. Camadas, blocos, snap, cotas, e edição: selecionar, mover, copiar, girar, espelhar, apagar, desenhar linhas, retângulos e círculos.</p>
      </div><div className="flex items-center gap-3 whitespace-nowrap">{acesso}<a href="/dashboard/project-reading?antigo=1" className="text-xs text-navy-muted underline hover:text-navy">Plantas antigas em PDF</a></div></div>)}

      {!drawing && <button onClick={() => { void novoDesenho() }} disabled={loading} className="w-full flex items-center justify-center gap-2 border border-brand-400 text-brand-700 bg-white hover:bg-brand-50 rounded-card px-4 py-3 text-sm font-semibold disabled:opacity-50">+ Novo desenho em branco</button>}
      {!drawing && <label className="flex items-center gap-3 border-2 border-dashed border-surface-border hover:border-brand-400 rounded-card px-4 py-3 cursor-pointer bg-gradient-card shadow-card">
        <input type="file" accept=".dwg,.dxf,.pdf" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) abrirArquivo(f); e.target.value = '' }} />
        {loading ? <Loader2 className="w-5 h-5 text-brand-500 animate-spin" /> : <Upload className="w-5 h-5 text-navy-muted/60" />}
        <span className="text-sm font-medium text-navy-muted">
          {loading ? 'Lendo o desenho (arquivos grandes levam alguns segundos)...' : fileName ? `${fileName} — clique pra trocar o arquivo` : 'Clique pra escolher um arquivo .dwg, .dxf ou PDF (de AutoCAD)'}
        </span>
      </label>}
      {error && <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg">{error}</p>}

      {drawing && (() => {
        const barra = (
        <div className={cn('flex items-center gap-2 text-sm', slot ? 'w-full min-w-0 [&>*]:shrink-0 [&>span.truncate]:shrink [&>span.truncate]:min-w-[6rem]' : 'flex-wrap')}>
          <button onClick={closeDrawing} className="text-brand-600 font-medium hover:underline">← Meus desenhos</button>
          <span className="font-semibold text-navy truncate max-w-[40ch]">{drawing.name}</span>
          {aoVivo.presentes.length > 0 && (
            <span className="flex items-center gap-1 text-xs text-gray-500">
              {aoVivo.presentes.map(p => <span key={p.id} title={`${p.nome} está com este desenho aberto`} className="w-6 h-6 rounded-full text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white" style={{ background: p.cor }}>{p.nome.slice(0, 2).toUpperCase()}</span>)}
              <span>aqui agora</span>
            </span>
          )}
          {vendo && drawing.id && <><span className="text-xs text-amber-700 bg-amber-50 rounded-full px-2 py-0.5">de outra pessoa · só visualização, nada é salvo</span>
            {acessoAberto.pedido ? <span className="text-xs text-amber-700">Pedido de acesso enviado</span> : <button onClick={() => pedirAcesso(drawing.id!)} className="text-xs font-semibold bg-brand-600 text-white rounded-lg px-3 py-1.5">Solicitar acesso</button>}
            <button onClick={() => duplicateDrawing(drawing.id!, drawing.name)} className="text-xs font-medium border border-brand-400 text-brand-600 rounded-lg px-2.5 py-1">Copiar pra mim e editar</button></>}
          {alheio && <span className="text-xs text-sky-700 bg-sky-50 rounded-full px-2 py-0.5">de {alheio.ownerName}</span>}
          {model && (
            <div className="relative">
              <button onClick={() => setMenuGerar(v => !v)} className="flex items-center gap-1.5 text-xs font-semibold bg-brand-600 text-white rounded-lg px-3 py-1.5"><FileDown className="w-3.5 h-3.5" /> Gerar<ChevronDown className="w-3 h-3" /></button>
              {menuGerar && (
                <div className="absolute left-0 top-full mt-1 z-50 w-72 bg-white border border-surface-border rounded-xl shadow-xl py-1" onMouseLeave={() => setMenuGerar(false)}>
                  {([
                    [<FileDown key="p" className="w-4 h-4" />, 'PDF da planta', 'Plotagem com legenda e carimbo', () => { void conferirSemAmbiente().then(ok => { if (ok) { marcarFolha.current = null; setPlotPag(1); setTool('select'); setPlotUi(true) } }) }],
                    [<Shapes key="a" className="w-4 h-4" />, 'Apresentação', 'Pro cliente: uma página por ambiente, com fotos', () => { void conferirSemAmbiente().then(ok => { if (ok) void abrirApresentacao() }) }],
                    [<PanelTop key="v" className="w-4 h-4" />, 'Vista', 'Selecione os móveis e monte a vista de uma parede', abrirVista],
                  ] as const).map(([icone, nome, sobre, acao]) => (
                    <button key={nome} onClick={() => { setMenuGerar(false); acao() }} className="w-full flex items-start gap-2.5 px-3 py-2 text-left hover:bg-surface-secondary">
                      <span className="text-brand-600 mt-0.5">{icone}</span><span><span className="block text-xs font-semibold text-navy">{nome}</span><span className="block text-[11px] text-gray-500">{sobre}</span></span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {drawing.id && !alheio && <CadShareButton id={drawing.id} onChange={refreshDrawings} />}
          {saveStatus && (
            <span className={cn('ml-auto text-xs rounded-full px-2.5 py-1', saveStatus.kind === 'erro' ? 'bg-red-50 text-red-600' : saveStatus.kind === 'salvo' ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700')}>
              {saveStatus.kind === 'salvo' && `✓ Salvo${saveStatus.msg ? ` às ${saveStatus.msg}` : ''}`}
              {saveStatus.kind === 'salvando' && `Salvando${saveStatus.msg ? ` (${saveStatus.msg})` : ''}...`}
              {saveStatus.kind === 'pendente' && 'Alterações a salvar...'}
              {saveStatus.kind === 'erro' && `Não salvou: ${saveStatus.msg}`}
            </span>
          )}
          {saveStatus?.kind === 'erro' && drawing.id && <button onClick={() => flushSave()} className="text-xs font-medium bg-brand-600 text-white rounded-lg px-3 py-1">Tentar de novo</button>}
          <div className={cn('relative', !saveStatus && 'ml-auto')}>
            <button onClick={() => setMenuMais(v => !v)} className="flex items-center gap-1 text-xs font-medium border border-surface-border rounded-lg px-2.5 py-1 text-navy-muted hover:text-navy">{loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}Mais<ChevronDown className="w-3 h-3" /></button>
            {menuMais && (
              <div className="absolute right-0 top-full mt-1 z-50 w-56 bg-white border border-surface-border rounded-xl shadow-xl py-1 text-xs text-navy" onMouseLeave={() => setMenuMais(false)}>
                {([
                  drawing.id && !alheio ? ['Renomear', () => { void renameDrawing(drawing.id!, drawing.name) }] : null,
                  drawing.id && acessoAberto.podeOcultar ? [acessoAberto.oculto ? 'Mostrar para a equipe' : 'Ocultar da equipe', () => { void alternarOculto(drawing.id!) }] : null,
                  drawing.id ? ['Duplicar', () => { void duplicateDrawing(drawing.id!, drawing.name) }] : null,
                  drawing.id && !vendo ? ['Histórico de versões', () => { void flushSave(); setHistorico(true) }] : null,
                  ['Novo desenho em branco', () => { void novoDesenho() }],
                ] as ([string, () => void] | null)[]).map(item => item && (
                  <button key={item[0]} onClick={() => { setMenuMais(false); item[1]() }} className="w-full px-3 py-2 text-left hover:bg-surface-secondary">{item[0]}</button>
                ))}
                <label className="block px-3 py-2 cursor-pointer hover:bg-surface-secondary">Abrir outro arquivo
                  <input type="file" accept=".dwg,.dxf,.pdf" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; setMenuMais(false); if (f) abrirArquivo(f) }} />
                </label>
                <a href="/dashboard/project-reading?antigo=1" className="block px-3 py-2 border-t border-gray-100 text-navy-muted hover:bg-surface-secondary">Plantas antigas em PDF</a>
              </div>
            )}
          </div>
          {acesso}
        </div>
        )
        return slot ? createPortal(barra, slot) : barra
      })()}
      {historico && drawing?.id && <CadHistorico drawingId={drawing.id} onVoltar={voltarVersao} onClose={() => setHistorico(false)} />}

      {conferencia && <CadSemAmbiente itens={orfaos()} salas={Array.from(new Set(ed.shapes.filter(isRoom).map(r => r.text ?? '').filter(Boolean)))}
        onVer={k => verItens([k])} onPor={porNoAmbiente} onGerar={() => conferencia.responder(true)} onFechar={() => conferencia.responder(false)} />}
      {!model && !loading && (
        <section className="border border-surface-border rounded-card bg-white p-4">
          <CadPedidos pedidos={pedidos} onFeito={refreshDrawings} onError={setError} />
          <input value={busca} onChange={e => setBusca(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setBusca('') }} placeholder="Buscar projeto pelo nome, pessoa ou pasta..." className="w-full mb-3 text-sm border border-gray-200 rounded-xl px-3 py-2 text-gray-800" />
          {equipe && !busca.trim() && (
            <div className="flex gap-1 mb-3 border-b border-gray-100">
              {([['meus', 'Meus desenhos'], ['equipe', 'Equipe']] as const).map(([k, t]) => (
                <button key={k} onClick={() => setAbaLista(k)} className={cn('px-3 py-1.5 text-sm font-semibold border-b-2 -mb-px', abaLista === k ? 'border-brand-600 text-brand-600' : 'border-transparent text-gray-400 hover:text-gray-700')}>{t}</button>
              ))}
            </div>
          )}
          {busca.trim() ? <CadBusca termo={busca} meus={drawings ?? []} pastas={pastas} equipe={equipe ?? []} onOpen={openSaved} onPedir={pedirAcesso} /> : equipe && abaLista === 'equipe' ? <CadEquipe pessoas={equipe} onOpen={openSaved} onDuplicate={duplicateDrawing} onPedir={pedirAcesso} /> : drawings === null ? <p className="text-sm text-gray-400">Carregando...</p> : (
            <CadGaleria drawings={drawings} folders={pastas} onProjeto={gerarProjeto} onOpen={openSaved} onDuplicate={duplicateDrawing} onRename={renameDrawing} onRemove={removeDrawing}
              refresh={refreshDrawings} onError={setError} />
          )}
        </section>
      )}

      {model && apres && (
        <CadApresentacaoEditor dataPadrao={plot.data} apres={apres} setApres={fn => setApres(p => (p ? fn(p) : p))} dados={dadosApresentacao} gerar={(a, l) => montarApresentacao(a, l, passoProj?.paginaInicial)}
          salvar={a => salvarApresentacao(passoProj && a.titulo === passoProj.titulo ? { ...a, titulo: drawing?.name ?? a.titulo } : a)}
          rotuloBaixar={passoProj ? (passoProj.i + 1 < passoProj.total ? 'Confirmar e ir pro próximo desenho' : 'Confirmar e baixar o arquivo da pasta') : undefined} onConfirmar={passoProj ? b => confirmaProj.current?.(b) : undefined} semCapaFim={!!passoProj && passoProj.i > 0} cachePaginas={(() => { let m = paginasApres.current.get(edRef.current); if (!m) { m = new Map(); paginasApres.current.set(edRef.current, m) } return m })()}
          onClose={() => { setApres(null); confirmaProj.current?.(null) }} onBaixou={() => { setApres(null); setAviso('Apresentação gerada — está nos seus downloads.') }} />
      )}

      {passoProj && !projetoBusy && (
        <div className="fixed bottom-4 left-4 z-[90] bg-navy text-white rounded-xl shadow-xl px-4 py-2.5 text-xs flex items-center gap-3">
          <span><b>{passoProj.tipo === 'pdf' ? 'PDF' : 'Apresentação'} da pasta · {passoProj.i + 1} de {passoProj.total}</b><br />{passoProj.nome}</span>
          {passoProj.tipo === 'pdf' && !plotUi && <button onClick={() => { setTool('select'); setPlotUi(true) }} className="underline">voltar à prévia</button>}
          <button onClick={() => confirmaProj.current?.(null)} className="underline opacity-80">cancelar</button>
        </div>
      )}
      {projetoBusy && (
        <div className="fixed inset-0 z-[80] bg-white/95 flex flex-col items-center justify-center gap-2">
          <p className="text-sm font-semibold text-navy">{projetoBusy}</p>
          <p className="text-xs text-gray-500">Não feche esta aba.</p>
        </div>
      )}

      {estanteModal !== null && model && (() => {
        const c = ed.cp.find(x => x.id === estanteModal), est = c && lerEstante(model.objs[c.src]?.name ?? '')
        return c && est ? <CadEstanteModal estante={est} inicial={lerCfg(c.attrs)} onOk={cfg => salvarEstante(c.id, cfg)} onCancel={() => setEstanteModal(null)} /> : null
      })()}
      {vistaDe && model && <CadElevacaoModal itens={vistaDe} unitToMeters={model.unitToMeters} onVer={setSel} onOk={criarVista} onCancel={() => { setSel(vistaSel.current); setVistaDe(null) }} />}
      {medirMovel && <CadMovelModal tipo={medirMovel.tipo} inicial={medirMovel.v} confirmar={medirMovel.trocar ? 'Aplicar' : 'Colocar na planta'} onCancel={() => setMedirMovel(null)}
        onOk={v => { const b = blocoMovel(medirMovel.tipo, v); if (medirMovel.trocar) trocarMovel(medirMovel.trocar, b); else colocarMovel(b); setMedirMovel(null) }} />}
      {nomePasta && <CadNomeArquivo sugestao={nomePasta.sugestao} onOk={n => nomePasta.ok(n)} onCancel={() => nomePasta.ok(null)} />}
      {model && plotUi && (
        <CadPlotPreview plot={plot} setPlot={setPlot} unitToMeters={model.unitToMeters} nItens={items.length} temAmbientes={ed.shapes.some(isRoom)} temFontes={items.some(i => i.kind === 'fonte')}
          conteudo={ed} build={() => montarPdf({ semResumo: passoProj?.semResumo })} semResumo={passoProj?.semResumo}
          rotuloBaixar={passoProj ? (passoProj.i + 1 < passoProj.total ? 'Confirmar e ir pro próximo desenho' : 'Confirmar e baixar o arquivo da pasta') : undefined}
          onDownload={(b, manter, nome) => { if (passoProj) confirmaProj.current?.(b); else baixarPdf(b, manter, nome) }} nomeArquivo={nomeDoPdf()} onClose={() => { setPlotUi(false); confirmaProj.current?.(null) }}
          nItensFolhas={nItensFolhas} paginaInicial={plotPag}
          onMarcar={alvo => { marcarFolha.current = alvo ?? null; setPlotUi(false); setTool('plotar') }} />
      )}

      {model && (
        <div className="flex gap-3 items-start">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-0.5 gap-y-1 mb-2 px-1.5 py-1 border border-surface-border rounded-xl bg-white">
              <TB id="select" icon={<MousePointer className="w-3.5 h-3.5" />} label="Selecionar" k="V" />
              <TB id="pan" icon={<Hand className="w-3.5 h-3.5" />} label="Pan" k="H" />
              <TB id="ambiente" icon={<Shapes className="w-3.5 h-3.5" />} label="Ambiente" k="N" />
              <TB id="medir" icon={<Ruler className="w-3.5 h-3.5" />} label="Cota" k="M" />
              <TB id="escalar" icon={<Scaling className="w-3.5 h-3.5" />} label="Escalar" k="K" />
              <TB id="identificar" icon={<ScanSearch className="w-3.5 h-3.5" />} label="Achar luminárias" k="I" />
              <span className="w-px h-5 bg-gray-200 mx-1" />
              <TB id="linha" icon={<Minus className="w-3.5 h-3.5 -rotate-45" />} label="Linha" k="L" />
              <TB id="retangulo" icon={<Square className="w-3.5 h-3.5" />} label="Retângulo" k="R" />
              <TB id="circulo" icon={<CircleIcon className="w-3.5 h-3.5" />} label="Círculo" k="C" />
              <div className="relative">
                <button onClick={() => setMenuLinear(v => !v)} title="Perfil + fita (P), Fita (F) ou Trilho (J)"
                  className={cn('flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium', tool === 'perfil' || tool === 'fita' || tool === 'trilho' ? 'bg-brand-600 text-white' : 'text-navy-muted hover:bg-surface-secondary')}>
                  {tool === 'fita' ? <MoreHorizontal className="w-3.5 h-3.5" /> : tool === 'trilho' ? <Spline className="w-3.5 h-3.5" /> : <RectangleHorizontal className="w-3.5 h-3.5" />}
                  <span>{tool === 'fita' ? 'Fita' : tool === 'trilho' ? 'Trilho' : 'Perfil + Fita'}</span><ChevronDown className="w-3 h-3" />
                </button>
                {menuLinear && (
                  <div className="absolute z-30 top-full left-0 mt-1 w-44 bg-white border border-gray-200 rounded-lg shadow-lg py-1" onMouseLeave={() => setMenuLinear(false)}>
                    {([['perfil', 'Perfil + Fita', 'P', <RectangleHorizontal key="p" className="w-3.5 h-3.5" />], ['fita', 'Fita', 'F', <MoreHorizontal key="f" className="w-3.5 h-3.5" />], ['trilho', 'Trilho', 'J', <Spline key="t" className="w-3.5 h-3.5" />]] as const).map(([id, nome, k, ic]) => (
                      <button key={id} onClick={() => { modeloTape.current = null; setTool(id); setMenuLinear(false) }} className={cn('w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left hover:bg-gray-50', tool === id && 'text-brand-700 font-semibold')}>
                        {ic}<span className="flex-1">{nome}</span><span className="text-[10px] text-gray-400">{k}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="relative">
                <button onClick={() => setMenuPorta(v => !v)} title="Blocos: portas, janelas e móveis" className={cn('flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium', tool === 'porta' || tool === 'janela' ? 'bg-brand-600 text-white' : 'text-navy-muted hover:bg-surface-secondary')}>
                  <LayoutGrid className="w-3.5 h-3.5" /><span>Blocos</span><ChevronDown className="w-3 h-3" />
                </button>
                {menuPorta && (() => {
                  const fechar = () => { setMenuPorta(false); setGrupoBloco(null) }
                  const opcao = (nome: string, ativo: boolean, onClick: () => void) => <button key={nome} onClick={() => { onClick(); fechar() }} className={cn('w-full px-3 py-1.5 text-xs text-left hover:bg-gray-50 whitespace-nowrap', ativo && 'text-brand-700 font-semibold')}>{nome}</button>
                  const porta = (tipo: 'giro' | 'vidro', larg: number, nome: string) => opcao(nome, tool === 'porta' && portaCfg.tipo === tipo && (tipo === 'vidro' || portaCfg.larg === larg), () => { setPortaCfg(c => ({ ...c, tipo, larg: tipo === 'vidro' ? (c.tipo === 'vidro' ? c.larg : 1.6) : larg })); setDraft([]); setTool('porta') })
                  const moveis = blocosMoveis()
                  const doGrupo = (c: string) => [
                    ...TIPOS_MOVEL.filter(t => t.cat === c).map(t => opcao(`${t.rotulo}…`, false, () => setMedirMovel({ tipo: t }))),
                    ...moveis.filter(b => CATEGORIA_MOVEL[b.name.replace(PREFIXO_MOVEL, '')] === c).map(b => opcao(b.name.replace(PREFIXO_MOVEL, ''), false, () => colocarMovel(b))),
                  ]
                  const grupos: { nome: string; icone: React.ReactNode; opcoes: React.ReactNode[]; direto?: () => void }[] = [
                    { nome: 'Portas', icone: <DoorOpen className="w-4 h-4" />, opcoes: [porta('giro', 0.7, 'Giro 70 cm'), porta('giro', 0.8, 'Giro 80 cm'), porta('giro', 0.9, 'Giro 90 cm'), porta('vidro', 0, 'Vidro (folhas)')] },
                    { nome: 'Janelas', icone: <AppWindow className="w-4 h-4" />, opcoes: [], direto: () => { setDraft([]); setTool('janela') } },
                    { nome: 'Mesas', icone: <Table2 className="w-4 h-4" />, opcoes: doGrupo('Mesas') },
                    { nome: 'Assentos', icone: <Sofa className="w-4 h-4" />, opcoes: doGrupo('Assentos') },
                    { nome: 'Dormitório', icone: <BedDouble className="w-4 h-4" />, opcoes: doGrupo('Dormitório') },
                    { nome: 'Banheiro', icone: <Bath className="w-4 h-4" />, opcoes: doGrupo('Banheiro') },
                    { nome: 'Cozinha', icone: <CookingPot className="w-4 h-4" />, opcoes: doGrupo('Cozinha') },
                    { nome: 'Lavanderia', icone: <WashingMachine className="w-4 h-4" />, opcoes: doGrupo('Lavanderia') },
                    { nome: 'Estar', icone: <Tv className="w-4 h-4" />, opcoes: doGrupo('Estar') },
                    { nome: 'Decoração', icone: <Flower2 className="w-4 h-4" />, opcoes: doGrupo('Decoração') },
                    { nome: 'Vistas (de frente)', icone: <PanelTop className="w-4 h-4" />, opcoes: doGrupo('Vistas') },
                  ]
                  return (
                    <div className="absolute z-30 top-full left-0 mt-1 w-40 bg-white border border-gray-200 rounded-lg shadow-lg py-1" onMouseLeave={fechar}>
                      {grupos.map(g => (
                        <div key={g.nome} className="relative" onMouseEnter={() => setGrupoBloco(g.opcoes.length ? g.nome : null)}>
                          <button onClick={() => { if (g.direto) { g.direto(); fechar() } else setGrupoBloco(g.nome) }} className={cn('w-full flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-gray-50', grupoBloco === g.nome && 'bg-gray-50')}>
                            {g.icone}<span className="flex-1 text-left">{g.nome}</span>{g.opcoes.length > 0 && <ChevronRight className="w-3 h-3 text-gray-400" />}
                          </button>
                          {grupoBloco === g.nome && g.opcoes.length > 0 && (
                            <div className="absolute left-full top-0 ml-0.5 min-w-40 bg-white border border-gray-200 rounded-lg shadow-lg py-1">{g.opcoes}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )
                })()}
              </div>
              <TB id="aparar" icon={<Scissors className="w-3.5 h-3.5" />} label="Aparar" k="X" />
              <TB id="offset" icon={<ChevronsUpDown className="w-3.5 h-3.5 rotate-45" />} label="Offset (paralela)" k="O" />
              <TB id="facho" icon={<Lightbulb className="w-3.5 h-3.5" />} label="Perfil 45° em corte (facho)" k="Q" />
              <TB id="copiar" icon={<Files className="w-3.5 h-3.5" />} label="Repetir cópia" k="Y" />
              <TB id="fillet" icon={<CornerDownRight className="w-3.5 h-3.5" />} label="Fillet (arredondar ou completar canto)" k="U" />
              <TB id="guia" icon={<MoveDiagonal className="w-3.5 h-3.5" />} label="Linha guia" k="G" />
              <TB id="centro" icon={<SeparatorHorizontal className="w-3.5 h-3.5" />} label="Centerline" k="E" />
              <TB id="distribuir" icon={<GripHorizontal className="w-3.5 h-3.5" />} label="Distribuir luz" k="D" />
              <TB id="texto" icon={<TypeIcon className="w-3.5 h-3.5" />} label="Texto" k="T" />
              <TB id="seta" icon={<ArrowUpRight className="w-3.5 h-3.5" />} label="Seta" k="A" />
              <span className="w-px h-5 bg-gray-200 mx-1" />
              {(() => {
                const temPerfil = ed.shapes.some(x => x.kind === 'perfil')
                const ligado = !!model && todosCotados(ed, model.unitToMeters)
                return (
                  <button role="switch" aria-checked={ligado} disabled={!temPerfil}
                    title={ligado ? 'Tirar todas as cotas dos perfis' : 'Cotar todos os perfis que ainda não têm cota'}
                    onClick={() => {
                      const m = modelRef.current; if (!m) return
                      const e0 = edRef.current
                      if (todosCotados(e0, m.unitToMeters)) { const e1 = tirarCotasDosPerfis(e0, m.unitToMeters); commit(e1); setSel([]); setAviso(`${e0.dims.length - e1.dims.length} cota(s) de perfil retirada(s).`) }
                      else { const r = cotarPerfis(e0, m.unitToMeters); commit(r.ed); setAviso(`${r.novas} perfil(is) cotado(s).`) }
                    }}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40">
                    <span className={cn('relative inline-block w-7 h-4 rounded-full transition-colors', ligado ? 'bg-brand-600' : 'bg-gray-300')}>
                      <span className={cn('absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all', ligado ? 'left-3.5' : 'left-0.5')} />
                    </span>
                    Cotar perfis
                  </button>
                )
              })()}
              {(() => {
                const lumis = luminariasDe(ed), tolC = model ? 0.05 / model.unitToMeters : 0
                const marcadas = lumis.filter(c => sel.includes('c' + c.id))
                const semCota = model ? lumis.filter(c => !temCota(centroDoBloco(c.src, c.xf), ed.dims, tolC)) : []
                const item = (nome: string, desabilitado: boolean, modo: 'selecionadas' | 'sem' | 'tirar') => (
                  <button key={modo} disabled={desabilitado} onClick={() => { cotarLuminarias(modo); setMenuCotaLuz(false) }} className="w-full px-3 py-1.5 text-xs text-left hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-white">{nome}</button>
                )
                return (
                  <div className="relative flex items-center">
                    {(() => {
                      const ligado = verCotasLuz && semCota.length < lumis.length
                      return (
                        <button role="switch" aria-checked={ligado} disabled={!lumis.length} title={ligado ? 'Esconder as cotas das luminárias (não apaga)' : 'Mostrar as cotas das luminárias'}
                          onClick={() => {
                            if (ligado) { setVerCotasLuz(false); setSel([]); setAviso('Cotas das luminárias escondidas. Elas continuam saindo no PDF.'); return }
                            if (semCota.length === lumis.length) cotarLuminarias('sem'); else { setVerCotasLuz(true); setAviso(null) }
                          }}
                          className="pl-2 py-1.5 disabled:opacity-40">
                          <span className={cn('relative inline-block w-7 h-4 rounded-full transition-colors align-middle', ligado ? 'bg-brand-600' : 'bg-gray-300')}>
                            <span className={cn('absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all', ligado ? 'left-3.5' : 'left-0.5')} />
                          </span>
                        </button>
                      )
                    })()}
                    <button onClick={() => setMenuCotaLuz(v => !v)} disabled={!lumis.length} title="Cota cada luminária até a parede mais próxima, nas duas direções" className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40">
                      Cotar luminárias<ChevronDown className="w-3 h-3" />
                    </button>
                    {menuCotaLuz && (
                      <div className="absolute z-30 top-full left-0 mt-1 w-64 bg-white border border-gray-200 rounded-lg shadow-lg py-1" onMouseLeave={() => setMenuCotaLuz(false)}>
                        {item(`Cotar as selecionadas${marcadas.length ? ` (${marcadas.length})` : ''}`, !marcadas.length, 'selecionadas')}
                        {item(`Cotar todas que estão sem cota (${semCota.length})`, !semCota.length, 'sem')}
                        {item('Tirar as cotas das selecionadas', !marcadas.length, 'tirar')}
                      </div>
                    )}
                  </div>
                )
              })()}
              <button onClick={() => fit(0)} title="Ajustar a planta na tela" className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-navy-muted hover:bg-surface-secondary"><Maximize className="w-3.5 h-3.5" /><span className="hidden 2xl:inline">Ajustar</span></button>
              <span className="w-px h-5 bg-gray-200 mx-1" />
              <AB onClick={undo} icon={<Undo2 className="w-3.5 h-3.5" />} label="Desfazer" disabled={!past.current.length} />
              <AB onClick={redo} icon={<Redo2 className="w-3.5 h-3.5" />} label="Refazer" disabled={!future.current.length} />
              <span className="w-px h-5 bg-gray-200 mx-1" />
              <AB onClick={actCopy} icon={<Copy className="w-3.5 h-3.5" />} label="Copiar" disabled={!sel.length} />
              <AB onClick={() => actPaste()} icon={<ClipboardPaste className="w-3.5 h-3.5" />} label="Colar" disabled={!clip.current} />
              <AB onClick={actDuplicate} icon={<CopyPlus className="w-3.5 h-3.5" />} label="Duplicar" disabled={!sel.length} />
              <AB onClick={actAgrupar} icon={<Group className="w-3.5 h-3.5" />} label="Agrupar (Cmd+G)" disabled={sel.length < 2} />
              <AB onClick={actDesagrupar} icon={<Ungroup className="w-3.5 h-3.5" />} label="Desagrupar (Cmd+Shift+G)" disabled={!sel.some(k => grupoDaChave(ed, k) !== undefined)} />
              <span className="w-px h-5 bg-gray-200 mx-1" />
              <AB onClick={() => actRotate(90)} icon={<RotateCw className="w-3.5 h-3.5" />} label="Girar 90°" disabled={!sel.length} />
              <input value={angulo} onChange={e => setAngulo(e.target.value)} className="w-12 text-xs border border-gray-200 rounded px-1.5 py-1 text-center" title="Ângulo em graus (anti-horário)" />
              <AB onClick={() => { const a = parseFloat(angulo.replace(',', '.')); if (!isNaN(a)) actRotate(a) }} icon={<RotateCw className="w-3.5 h-3.5" />} label="Girar" disabled={!sel.length} />
              <AB onClick={() => actMirror(true)} icon={<FlipHorizontal className="w-3.5 h-3.5" />} label="Espelhar ↔" disabled={!sel.length} />
              <AB onClick={() => actMirror(false)} icon={<FlipVertical className="w-3.5 h-3.5" />} label="Espelhar ↕" disabled={!sel.length} />
              <AB onClick={() => mudarOrdem(true)} icon={<BringToFront className="w-3.5 h-3.5" />} label="Trazer pra frente (]) " disabled={!sel.length} />
              <AB onClick={() => mudarOrdem(false)} icon={<SendToBack className="w-3.5 h-3.5" />} label="Enviar pra trás ([)" disabled={!sel.length} />
              <AB onClick={actDelete} icon={<Trash2 className="w-3.5 h-3.5" />} label="Apagar" disabled={!sel.length} />
              <AB onClick={() => openSpecs(sel)} icon={<Tag className="w-3.5 h-3.5" />} label="Especificações" disabled={!specKeys(sel).length} />
              <span className="w-px h-5 bg-gray-200 mx-1" />
              <span className="text-[11px] text-navy-muted">Escala</span>
              <input value={scaleBy} onChange={e => setScaleBy(e.target.value)} className="w-12 text-xs border border-gray-200 rounded px-1.5 py-1 text-center" title="Fator: 2 = dobra o tamanho, 0.5 = metade" />
              <AB onClick={() => actScale(parseFloat(scaleBy.replace(',', '.')))} icon={<Maximize className="w-3.5 h-3.5" />} label="Escalar" disabled={!sel.length} />
              <span className="w-px h-5 bg-gray-200 mx-1" />
              <label className="flex items-center gap-1 text-[11px] text-navy-muted" title="Altura das letras em metros">Texto
                <input value={textH} onChange={e => { setTextH(e.target.value); const v = parseFloat(e.target.value.replace(',', '.')); if (v > 0) { const ids = new Set(selRef.current.filter(k => k[0] === 's').map(k => Number(k.slice(1)))); if (ids.size) commit({ ...edRef.current, shapes: edRef.current.shapes.map(x => (ids.has(x.id) && (x.kind === 'text' || x.kind === 'arrow') ? { ...x, h: v / u2m } : x)) }) } }}
                  className="w-12 text-xs border border-gray-200 rounded px-1.5 py-1 text-center" />m</label>
              {(() => {
                const cps = ed.cp.filter(c => sel.includes('c' + c.id)), nomes = cps.map(c => model?.objs[c.src]?.name ?? '')
                const lido = nomes[0] ? lerMovel(nomes[0]) : null
                if (!lido || cps.length !== sel.length || !nomes.every(n => lerMovel(n)?.tipo.id === lido.tipo.id)) return null
                return <button onClick={() => setMedirMovel({ tipo: lido.tipo, v: lido.v, trocar: cps.map(c => c.id) })} title="Mudar as medidas deste móvel" className="flex items-center gap-1 text-[11px] ml-1 px-2 py-1 rounded-lg bg-violet-50 border border-violet-200 text-violet-700 font-semibold"><Ruler className="w-3 h-3" /> Medidas</button>
              })()}
              {(() => {
                const grupo = formasEscolhidas(ed, sel)
                if (!grupo || !model || grupo.every(x => x.kind === 'arrow')) return null
                return <CadRedimensionar key={sel.join()} shapes={grupo} unitToMeters={model.unitToMeters}
                  onOk={novas => { const porId = new Map(novas.map(x => [x.id, x])); commit({ ...edRef.current, shapes: edRef.current.shapes.map(x => porId.get(x.id) ?? x) }) }} />
              })()}
              {selShapes.some(x => x.kind === 'text' || x.kind === 'arrow') && (() => {
                const st = selShapes.filter(x => x.kind === 'text' || x.kind === 'arrow'), t1 = st[0]
                const trocar = (patch: Partial<Shape>) => { const ids = new Set(st.map(x => x.id)); commit({ ...edRef.current, shapes: edRef.current.shapes.map(x => (ids.has(x.id) ? { ...x, ...patch } : x)) }) }
                return (
                  <span className="flex items-center gap-1.5 text-[11px] text-navy-muted ml-1 px-2 py-0.5 rounded-lg bg-violet-50 border border-violet-200">
                    <b className="text-violet-700">Texto</b>
                    <label className="flex items-center gap-1" title="Largura da caixa: o texto quebra em linhas. Vazio = automática. Também dá pra arrastar o quadradinho amarelo da caixa.">Caixa
                      <input key={'cx' + t1.id + (t1.caixaW ?? 0)} defaultValue={t1.caixaW ? String(Math.round(t1.caixaW * u2m * 100) / 100).replace('.', ',') : ''} placeholder="auto" onBlur={e => { const v = num(e.target.value, NaN); trocar({ caixaW: v > 0 ? v / u2m : undefined }) }} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} className="w-14 text-xs border border-gray-200 rounded px-1 py-0.5 text-center bg-white" />m</label>
                    <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={!!t1.fill} onChange={e => trocar({ fill: e.target.checked ? balaoCor : null })} />Balão</label>
                    {!!t1.fill && <>
                      <input type="color" list="cores-do-desenho" value={t1.fill} onChange={e => { setBalaoCor(e.target.value); trocar({ fill: e.target.value }) }} className="w-6 h-6 p-0 border border-gray-200 rounded cursor-pointer" />
                      <label className="flex items-center gap-1" title="Quanto o fundo do balão deixa ver o que está atrás">Opac.<input type="range" min={10} max={100} step={5} value={Math.round((t1.opac ?? 0.35) * 100)} onChange={e => trocar({ opac: Number(e.target.value) / 100 })} className="w-16" /></label>
                      <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={!!t1.borda} onChange={e => trocar({ borda: e.target.checked })} />Borda</label>
                    </>}
                  </span>
                )
              })()}
              {(tool === 'janela' || selShapes.some(x => x.kind === 'janela')) && (() => {
                const sj = selShapes.filter(x => x.kind === 'janela'), j1 = sj[0]
                const trocar = (patch: Partial<Shape>) => { const ids = new Set(sj.map(x => x.id)); if (ids.size) commit({ ...edRef.current, shapes: edRef.current.shapes.map(x => (ids.has(x.id) ? { ...x, ...patch } : x)) }) }
                const larg = j1 ? Math.hypot(j1.pts[2] - j1.pts[0], j1.pts[3] - j1.pts[1]) * u2m : janelaCfg.larg, esp = j1 ? (j1.w ?? 0) * u2m : janelaCfg.esp
                const fmt = (v: number) => String(Math.round(v * 1000) / 1000).replace('.', ',')
                return (
                  <span className="flex items-center gap-1.5 text-[11px] text-navy-muted ml-1 px-2 py-0.5 rounded-lg bg-sky-50 border border-sky-200">
                    <b className="text-sky-700">Janela</b>
                    <label className="flex items-center gap-1">Comprimento<input key={'c' + (j1?.id ?? 'novo') + larg} defaultValue={fmt(larg)} onBlur={e => { const v = num(e.target.value, NaN); if (!(v > 0)) return; if (j1) { trocar({ pts: [j1.pts[0], j1.pts[1], j1.pts[0] + (j1.pts[2] - j1.pts[0]) / (larg / u2m) * v / u2m, j1.pts[1] + (j1.pts[3] - j1.pts[1]) / (larg / u2m) * v / u2m] }) } else setJanelaCfg(c => ({ ...c, larg: v })) }} className="w-14 text-xs border border-gray-200 rounded px-1 py-0.5 text-center bg-white" />m</label>
                    <label className="flex items-center gap-1" title="Espessura da parede">Parede<input key={'e' + (j1?.id ?? 'novo') + esp} defaultValue={fmt(esp)} onBlur={e => { const v = num(e.target.value, NaN); if (!(v > 0)) return; if (j1) trocar({ w: v / u2m }); else setJanelaCfg(c => ({ ...c, esp: v })) }} className="w-14 text-xs border border-gray-200 rounded px-1 py-0.5 text-center bg-white" />m</label>
                  </span>
                )
              })()}
              {(tool === 'porta' || selShapes.some(x => x.kind === 'porta')) && (() => {
                const sp = selShapes.filter(x => x.kind === 'porta'), ed1 = sp[0]
                const vidro = ed1 ? !!ed1.folhas : portaCfg.tipo === 'vidro'
                const trocar = (patch: Partial<Shape>) => { const ids = new Set(sp.map(x => x.id)); if (ids.size) commit({ ...edRef.current, shapes: edRef.current.shapes.map(x => (ids.has(x.id) ? { ...x, ...patch } : x)) }) }
                const largAtual = ed1 ? Math.hypot(ed1.pts[2] - ed1.pts[0], ed1.pts[3] - ed1.pts[1]) * u2m : portaCfg.larg
                return (
                  <span className="flex items-center gap-1.5 text-[11px] text-navy-muted ml-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200">
                    <b className="text-amber-700">Porta</b>
                    {!ed1 && <select value={portaCfg.tipo} onChange={e => setPortaCfg(c => ({ ...c, tipo: e.target.value as 'giro' | 'vidro', larg: e.target.value === 'giro' ? 0.8 : 1.6 }))} className="text-xs border border-gray-200 rounded px-1 py-0.5 bg-white"><option value="giro">Giro</option><option value="vidro">Vidro</option></select>}
                    {!vidro && <select value={String(Math.round(largAtual * 100) / 100)} onChange={e => { const v = Number(e.target.value); if (ed1) { const g = portaPontos(ed1); trocar({ pts: [g.hx, g.hy, g.hx + g.ux * v / u2m, g.hy + g.uy * v / u2m] }) } else setPortaCfg(c => ({ ...c, larg: v })) }} className="text-xs border border-gray-200 rounded px-1 py-0.5 bg-white">
                      {[0.7, 0.8, 0.9].map(v => <option key={v} value={String(v)}>{Math.round(v * 100)} cm</option>)}
                    </select>}
                    {vidro && <>
                      <label className="flex items-center gap-1">Folhas<input type="number" min={1} max={8} value={ed1 ? ed1.folhas : portaCfg.folhas} onChange={e => { const v = Math.max(1, Math.min(8, Math.round(Number(e.target.value) || 1))); if (ed1) trocar({ folhas: v }); else setPortaCfg(c => ({ ...c, folhas: v })) }} className="w-12 text-xs border border-gray-200 rounded px-1 py-0.5 text-center bg-white" /></label>
                      <label className="flex items-center gap-1">Largura<input defaultValue={String(Math.round(largAtual * 100) / 100).replace('.', ',')} key={ed1 ? ed1.id : 'novo'} onBlur={e => { const v = num(e.target.value, NaN); if (!(v > 0)) return; if (ed1) { const g = portaPontos(ed1); trocar({ pts: [g.hx, g.hy, g.hx + g.ux * v / u2m, g.hy + g.uy * v / u2m] }) } else setPortaCfg(c => ({ ...c, larg: v })) }} className="w-14 text-xs border border-gray-200 rounded px-1 py-0.5 text-center bg-white" />m</label>
                    </>}
                    <button onClick={() => { if (ed1) trocar({ lado: ed1.lado === -1 ? 1 : -1 }); else setPortaCfg(c => ({ ...c, lado: c.lado === 1 ? -1 : 1 })) }} className="text-xs border border-gray-300 rounded px-1.5 py-0.5 bg-white hover:bg-gray-50">Inverter lado</button>
                  </span>
                )
              })()}
              <label className="flex items-center gap-1 text-[11px] text-navy-muted ml-1">Contorno
                <input type="color" list="cores-do-desenho" value={selShapes[0]?.stroke ?? (selLuminaria ? selLuminaria.spec?.color || '#000000' : stroke)} onChange={e => { setStroke(e.target.value); setShapeStyle({ stroke: e.target.value }) }} className="w-6 h-6 p-0 border border-gray-200 rounded cursor-pointer" /></label>
              <label className="flex items-center gap-1 text-[11px] text-navy-muted ml-1" title="Traço das linhas: contínuo, tracejado ou pontilhado (projeção)">Traço
                <select value={(selShapes.length ? selShapes[0].estilo : estiloLinha) ?? ''} onChange={e => { const v = (e.target.value || undefined) as Shape['estilo']; setEstiloLinha(v); setShapeStyle({ estilo: v }) }} className="text-xs border border-gray-200 rounded px-1 py-0.5 bg-white">
                  <option value="">Contínuo</option><option value="tracejada">Tracejado</option><option value="pontilhada">Pontilhado</option>
                </select></label>
              <label className="flex items-center gap-1 text-[11px] text-navy-muted ml-1">
                <input type="checkbox" checked={selMovel && !selShapes.length ? !!selMovel.attrs?._fill : selShapes.length ? selShapes.some(x => !!x.fill || ed.shapes.some(a => a.kind === 'area' && a.fonte?.includes(x.id))) : useFill} onChange={e => { setUseFill(e.target.checked); setShapeStyle({ fill: e.target.checked ? fill : null }) }} /> Preencher
                <input type="color" list="cores-do-desenho" value={selShapes[0]?.fill ?? selMovel?.attrs?._fill ?? fill} onChange={e => { setFill(e.target.value); setUseFill(true); setShapeStyle({ fill: e.target.value }) }} className="w-6 h-6 p-0 border border-gray-200 rounded cursor-pointer" /></label>
              <label className="flex items-center gap-1 text-[11px] text-navy-muted ml-1" title="Madeira pra marcenaria; mármore pra bancada; cerâmica pra parede e piso">Padrão
                <select value={((selMovel && !selShapes.length ? selMovel.attrs?._padrao : selShapes.length ? (selShapes[0].padrao ?? ed.shapes.find(a => a.kind === 'area' && a.fonte?.includes(selShapes[0].id))?.padrao) : padraoFill) ?? '').startsWith('ceramica') ? 'ceramica' : (selMovel && !selShapes.length ? selMovel.attrs?._padrao : selShapes.length ? (selShapes[0].padrao ?? ed.shapes.find(a => a.kind === 'area' && a.fonte?.includes(selShapes[0].id))?.padrao) : padraoFill) ?? ''} onChange={e => {
                  const v = (e.target.value === 'ceramica' ? 'ceramica-60x60' : e.target.value || undefined) as Shape['padrao']; setPadraoFill(v)
                  const corDoPadrao = v === 'madeira' ? '#b08968' : v === 'marmore' ? '#c9ccd4' : v ? '#9ca3af' : null
                  if (corDoPadrao && !selShapes.some(x => x.fill) && !selMovel?.attrs?._fill) { setFill(corDoPadrao); setUseFill(true) }
                  if (!selShapes.length && !selMovel) return
                  const jaTem = !!selMovel?.attrs?._fill || selShapes.some(x => x.fill || ed.shapes.some(a => a.kind === 'area' && a.fonte?.includes(x.id)))
                  setShapeStyle(jaTem ? { padrao: v } : { padrao: v, fill: corDoPadrao ?? fill })
                }} className="text-xs border border-gray-200 rounded px-1 py-0.5 bg-white"><option value="">Liso</option><option value="madeira">Madeira</option><option value="marmore">Mármore</option><option value="ceramica">Cerâmica</option></select></label>
              {(() => {
                const atual = (selMovel && !selShapes.length ? selMovel.attrs?._padrao : selShapes.length ? (selShapes[0].padrao ?? ed.shapes.find(a => a.kind === 'area' && a.fonte?.includes(selShapes[0].id))?.padrao) : padraoFill) ?? ''
                const m = /^ceramica-(\d+)x(\d+)$/.exec(atual); if (!m) return null
                const mudar = (t: string) => {
                  const n = /^\s*(\d+)\s*(?:[x×*]\s*(\d+))?\s*$/i.exec(t); if (!n) return
                  const lado = (v: string) => Math.max(5, Math.min(300, Number(v)))
                  const v = `ceramica-${lado(n[1])}x${lado(n[2] ?? n[1])}` as Shape['padrao']
                  setPadraoFill(v); if (selShapes.length || selMovel) setShapeStyle({ padrao: v })
                }
                return <label className="flex items-center gap-1 text-[11px] text-navy-muted ml-1" title="Largura x altura de cada peça, em cm (Enter aplica)">Peça
                  <input key={atual + sel.join()} defaultValue={`${m[1]}x${m[2]}`} onFocus={e => e.target.select()} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={e => mudar(e.target.value)} className="w-16 text-xs border border-gray-200 rounded px-1.5 py-1 text-center" />cm</label>
              })()}
            </div>
            <div ref={wrapRef} className="relative w-full border border-surface-border rounded-xl overflow-hidden" style={{ background: BG, height: alturaTela ?? 'max(360px, calc(100vh - 260px))', cursor: gesture.current?.type === 'pan' ? 'grabbing' : cursorCss }}
              onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={() => { onUp(); setHover(null); aoVivo.enviarCursor(null, null) }} onClick={onClick}
              onDoubleClick={onDbl} onContextMenu={e => { e.preventDefault(); if (tool === 'fita') finishFita(); else if (tool === 'perfil' && perfilModo === 'linha') finishPerfil(); else if (tool === 'trilho') finishTrilho(); else if (tool === 'ambiente') finishRoom(); else if (tool === 'seta' && setaDobras) finishSeta(); else setDraft([]) }}>
              <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" style={{ width: '100%', height: '100%' }} />
              {cotaEdit && (() => {
                const d = ed.dims.find(x => x.id === cotaEdit.id); if (!d) return null
                const el = wrapRef.current, g = dimGeom(d)
                const [sx, sy] = toScreen((g.p1[0] + g.p2[0]) / 2, (g.p1[1] + g.p2[1]) / 2, el?.clientWidth ?? 0, el?.clientHeight ?? 0)
                return (
                  <div style={{ position: 'absolute', left: sx - 50, top: sy - 14 }} className="z-10 flex items-center gap-1 bg-white rounded border border-amber-400 shadow-lg px-1.5 py-1" onMouseDown={e => e.stopPropagation()} onMouseUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                    <input autoFocus value={cotaEdit.value} onFocus={e => e.target.select()} onChange={e => setCotaEdit({ id: d.id, value: e.target.value })} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') confirmarCota(); else if (e.key === 'Escape') confirmarCota(true) }} onBlur={() => confirmarCota()} className="w-16 text-xs text-gray-800 outline-none" />
                    <span className="text-xs text-gray-500">m</span>
                  </div>
                )
              })()}
              {textEdit && (() => {
                const el = wrapRef.current
                const [sx, sy] = toScreen(textEdit.x, textEdit.y, el?.clientWidth ?? 0, el?.clientHeight ?? 0)
                return (
                  <input autoFocus value={textEdit.value} onChange={e => setTextEdit(t => (t ? { ...t, value: e.target.value } : t))}
                    onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') commitText(); else if (e.key === 'Escape') commitText(true) }}
                    onBlur={() => commitText()} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
                    placeholder={textEdit.kind === 'arrow' ? 'texto da seta (opcional)' : 'digite o texto'}
                    style={{ position: 'absolute', left: sx, top: sy - 12, minWidth: 140 }}
                    className="text-xs px-2 py-1 rounded border border-amber-400 bg-white text-gray-800 shadow-lg z-10" />
                )
              })()}
              {stateInfo && (() => {
                const el = wrapRef.current
                const [sx, sy] = toScreen((stateInfo.bb[0] + stateInfo.bb[2]) / 2, stateInfo.bb[1], el?.clientWidth ?? 0, el?.clientHeight ?? 0)
                return (
                  <div style={{ position: 'absolute', left: sx - 10, top: sy + 6 }} className="z-10" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                    <button onClick={() => setStateMenu(v => !v)} title="Trocar o estado do bloco" className="w-5 h-5 flex items-center justify-center bg-red-700/90 hover:bg-red-600 text-white text-[9px] rounded-sm" style={{ clipPath: 'polygon(0 0,100% 0,50% 100%)', paddingBottom: 2 }}>▼</button>
                    {stateMenu && (
                      <div style={{ position: 'absolute', left: 0, top: sy + 30 + (stateInfo.fam.rows.length * 26 + 28) > (el?.clientHeight ?? 0) ? -(stateInfo.fam.rows.length * 26 + 28) - 4 : 24 }} className="min-w-[150px] bg-white/95 backdrop-blur rounded-lg border border-gray-200 shadow-xl py-1">
                        <p className="px-3 py-0.5 text-[10px] text-gray-400 uppercase">{stateInfo.fam.key}</p>
                        {stateInfo.fam.rows.map(r => (
                          <button key={r.id} onClick={() => changeState(r)} className="w-full text-left px-3 py-1 text-xs hover:bg-brand-50 flex items-center gap-1.5 text-gray-800">
                            <span className="w-3 text-brand-600">{stateInfo.cur.size === 1 && stateInfo.cur.has(r.name) ? '✓' : ''}</span>{r.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })()}
              {recorte && (
                <div data-nozoom className="absolute left-1/2 -translate-x-1/2 bottom-3 z-20 flex items-center gap-2 bg-white border border-gray-200 rounded-xl shadow-lg px-3 py-2 text-xs text-gray-700 whitespace-nowrap" onMouseDown={e => e.stopPropagation()} onMouseUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                  Dentro da caixa:
                  <button onClick={() => usarRecorte(false)} className="font-medium border border-red-200 text-red-600 rounded-lg px-2.5 py-1 hover:bg-red-50">Apagar</button>
                  <button onClick={() => usarRecorte(true)} className="font-medium bg-brand-600 text-white rounded-lg px-2.5 py-1">Separar pra mover</button>
                  <button onClick={() => setRecorte(null)} className="text-gray-400 hover:text-gray-600">✕</button>
                </div>
              )}
              {(() => {
                const vistas = vistasDoDesenho(ed.shapes)
                if (!vistas.length) return null
                const aba = (ligada: boolean) => cn('px-3 py-1 text-[11px] font-semibold border-r border-gray-200 last:border-r-0', ligada ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-gray-50')
                return (
                  <div className="absolute left-1/2 -translate-x-1/2 bottom-2 z-10 flex max-w-[60%] overflow-x-auto rounded-lg border border-gray-200 bg-white/95 shadow-sm whitespace-nowrap" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                    <button type="button" onClick={abrirPlanta} className={aba(prancha === 'planta')}>Planta</button>
                    <button type="button" onClick={() => abrirVistas(null)} className={aba(prancha === 'vistas' && vistaAberta === null)}>Vistas ({vistas.length})</button>
                    {vistas.length > 1 && vistas.map((_, i) => <button type="button" key={i} onClick={() => abrirVistas(i)} className={aba(prancha === 'vistas' && vistaAberta === i)}>Vista {i + 1}</button>)}
                  </div>
                )
              })()}
              <div className="absolute left-2 bottom-2 z-10 flex items-center gap-2 text-[11px]" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                <button type="button" onClick={alternarIma} title="Liga ou desliga o ímã (tecla S). Desligado, o ponto fica exatamente onde você clicar." className={cn('flex items-center gap-1 rounded border px-2 py-0.5 font-semibold', imaLigado ? 'bg-white/95 border-gray-200 text-gray-600' : 'bg-amber-500 border-amber-600 text-white')}><Magnet className="w-3 h-3" />{imaLigado ? 'Ímã ligado' : 'Ímã desligado'} (S)</button>
                {hover && <span className="bg-white/90 border border-gray-200 rounded px-2 py-0.5 text-green-700 font-medium">snap: {hover.kind}</span>}
              </div>
              {tool !== 'select' && tool !== 'pan' && (
                <div className="absolute left-2 top-2 text-[11px] bg-amber-50 border border-amber-200 rounded px-2 py-0.5 text-amber-700">
                  {tool === 'linha' && (draft.length ? 'Próximo ponto (sai reto; segure Shift pra soltar. Esc ou botão direito termina)' : 'Clique no ponto inicial da linha')}
                  {tool === 'janela' && (draft.length ? 'Clique na direção da janela (ao longo da parede)' : 'Clique no início do vão da janela')}
                  {tool === 'porta' && (draft.length ? 'Clique na direção da porta (ao longo da parede). Use "Inverter lado" pra abrir pro outro lado' : 'Clique na dobradiça (ou no início do vão)')}
                  {tool === 'retangulo' && (draft.length ? 'Clique no canto oposto' : 'Clique no primeiro canto')}
                  {tool === 'circulo' && (draft.length ? 'Clique pra definir o raio' : 'Clique no centro')}
                  {(tool === 'perfil' || tool === 'fita') && descida && 'Vertical: clique no ponto da planta onde desce (a altura está no quadro da direita)'}
                  {(tool === 'perfil' || tool === 'fita') && !descida && seguir && !draft.length && `${tool === 'perfil' ? 'Perfil' : 'Fita'}: clique em cima da linha curva do desenho`}
                  {tool === 'perfil' && !descida && !(seguir && !draft.length) && (draft.length ? (perfilModo === 'retangulo' ? 'Clique no canto oposto' : num(perfilM) > 0 ? 'Clique pra dar a direção do perfil' : 'Clique os próximos pontos (L, U...). Enter, duplo clique ou botão direito termina') : (modeloTape.current ? `Mais um "${modeloTape.current.nome}": ` : 'Perfil + fita: ') + 'clique no início (ou segure e arraste até o fim)')}
                  {tool === 'trilho' && (draft.length ? 'Clique os próximos pontos (faz L, U...) — Enter, botão direito ou duplo clique termina' : <>Trilho: clique no ponto inicial{sel.length > 0 && <> — ou <button onClick={selecaoEmTrilho} className="underline font-semibold text-brand-600">transformar as {sel.length} linhas selecionadas em trilho</button></>}</>)}
                  {tool === 'fita' && !descida && !(seguir && !draft.length) && (draft.length ? 'Clique os próximos pontos — Enter, botão direito ou duplo clique termina' : (modeloTape.current ? `Mais uma "${modeloTape.current.nome}": ` : 'Fita: ') + 'clique no ponto inicial')}
                  {tool === 'centro' && (centroA ? 'Centerline: clique na SEGUNDA linha' : 'Centerline: clique na PRIMEIRA linha')}
                  {tool === 'distribuir' && (dist.escolhendo ? 'Clique na luminária modelo' : ['Distribuir luz: clique na 1ª extremidade da parede', 'Clique na 2ª extremidade da parede (Shift solta o reto)', 'Clique no LADO onde as luminárias devem ficar', 'Confira os valores na caixa à direita'][dist.pts.length])}
                  {tool === 'plotar' && 'Arraste um retângulo em volta da área que vai pro PDF (Esc cancela)'}
                  {tool === 'areacalc' && 'Arraste um retângulo sobre a área que você quer medir, ex.: a bancada (Esc cancela)'}
                  {tool === 'abrir' && 'Clique nas paredes integradas (azul pontilhado = aberta; clique de novo pra fechar). Esc termina.'}
                  {tool === 'ambiente' && (ambClique.current && !draft.length ? 'Clique dentro de um cômodo: o contorno sai pelas paredes (Esc termina)' : draft.length < 3 ? 'Ambiente: clique nos cantos (sai reto; Shift solta)' : 'Continue nos cantos — clique no 1º ponto, Enter ou duplo clique pra fechar')}
                  {tool === 'texto' && 'Clique onde o texto começa e digite (Enter confirma). Duplo clique num texto edita.'}
                  {tool === 'seta' && (<span className="flex items-center gap-2">
                    {setaDobras ? (draft.length ? 'Clique nas dobras; duplo clique (ou Enter) no ponto do texto' : 'Seta com dobras: clique na PONTA da seta') : (draft.length ? 'Clique onde o texto da seta vai ficar' : 'Seta com texto: clique na PONTA da seta')}
                    <label className="flex items-center gap-1 cursor-pointer text-gray-700" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}><input type="checkbox" checked={setaDobras} onChange={e => { setSetaDobras(e.target.checked); setDraft([]) }} />Com dobras</label></span>)}
                  {tool === 'inserir' && (placing ? `Inserindo "${placing.spec.name}" — clique pra colocar (Esc termina)` : '')}
                  {tool === 'identificar' && !ident && 'Identificar luminárias: faça uma caixa justa em volta de UM símbolo (na legenda ou na planta)'}
                  {tool === 'facho' && (draft.length ? 'Agora clique pra onde a luz aponta, ex.: o canto oposto do nicho' : 'Perfil 45° em corte: clique no canto onde ele fica (Esc termina)')}
                  {tool === 'alojar' && 'Clique na luminária onde o driver vai ficar (Esc cancela)'}
                  {tool === 'alimentar' && 'Clique no ponto da fita onde o fio do driver deve chegar (Esc cancela)'}
                  {tool === 'copiar' && (<span className="flex items-center gap-1.5">Repetir cópia:
                    {!sel.length ? 'clique no item que vai copiar' : draft.length ? 'clique onde a cópia vai (Esc termina)' : 'clique no ponto base'} · quantas por clique
                    <input value={copias} onChange={e => setCopias(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} className="w-10 text-[11px] border border-amber-300 rounded px-1 bg-white text-gray-800" /></span>)}
                  {tool === 'fillet' && (<span className="flex items-center gap-1.5">Fillet: raio
                    <input value={filletR} onChange={e => setFilletR(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} className="w-14 text-[11px] border border-amber-300 rounded px-1 bg-white text-gray-800" /> m ·
                    {filletA ? 'agora clique na SEGUNDA linha, no lado que fica' : 'clique num canto pra arredondar, ou em duas linhas (no lado que fica) pra juntar'}</span>)}
                  {tool === 'aparar' && 'Aparar: clique no pedaço de linha que deve sumir. Shift+clique apaga a linha inteira. Ctrl+Z desfaz.'}
                  {tool === 'offset' && (<span className="flex items-center gap-1.5">Offset: distância
                    <input value={offsetTxt} onChange={e => setOffsetTxt(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} className="w-14 text-[11px] border border-amber-300 rounded px-1 bg-white text-gray-800" /> m ·
                    {offsetAlvo ? 'agora clique no LADO da cópia' : 'clique na linha'}</span>)}
                  {tool === 'guia' && (draft.length ? 'Clique outro ponto pra dar a direção (Shift solta o reto) — a linha atravessa o desenho todo' : 'Linha guia: clique num ponto por onde ela passa')}
                  {tool === 'escalar' && (draft.length === 0 ? 'Escalar: clique na 1ª ponta de uma medida conhecida (ex.: uma cota ou parede)' : 'Clique na 2ª ponta — depois digite a medida real')}
                  {tool === 'medir' && (draft.length === 0 ? 'Cota: passe o mouse numa linha e aperte Enter, ou clique no 1º ponto' : draft.length === 1 ? 'Digite a medida + Enter (o mouse dá a direção) ou clique no 2º ponto' : 'Clique onde a cota deve ficar (distância da linha)')}
                </div>
              )}
              {roomModal && (
                <div data-nozoom className="fixed inset-0 z-[70] p-3 flex items-center justify-center bg-black/40" onMouseDown={e => e.stopPropagation()} onMouseUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                  <form className="w-80 bg-white rounded-xl shadow-2xl p-4 space-y-3 cursor-default" onSubmit={e => { e.preventDefault(); confirmRoom() }}>
                    <p className="text-sm font-bold text-navy flex items-center gap-1.5"><Shapes className="w-4 h-4 text-brand-500" /> {roomModal.id ? 'Editar ambiente' : 'Novo ambiente'}</p>
                    <label className="block text-[11px] text-gray-500">Nome
                      <input autoFocus list="cad-ambientes" value={roomModal.name} onChange={e => setRoomModal({ ...roomModal, name: e.target.value })} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setRoomModal(null) }} placeholder="ex. Sala de estar" className="w-full text-sm border border-gray-200 rounded px-2 py-1 text-gray-800" />
                      <datalist id="cad-ambientes">{['Sala de estar', 'Sala de jantar', 'Cozinha', 'Área gourmet', 'Suíte master', 'Suíte', 'Quarto', 'Closet', 'BWC', 'Lavabo', 'Circulação', 'Varanda', 'Área de serviço', 'Garagem', 'Escritório', 'Fachada', 'Jardim', 'Deck', 'Escada', 'Hall'].map(n => <option key={n} value={n} />)}</datalist></label>
                    <label className="flex items-center gap-1.5 text-[11px] text-gray-500">Cor na tela <input type="color" list="cores-do-desenho" value={roomModal.color} onChange={e => setRoomModal({ ...roomModal, color: e.target.value })} className="w-6 h-6 p-0 border-0" /></label>
                    <div className="flex gap-2">
                      <button type="submit" className="flex-1 text-xs font-medium bg-brand-600 text-white rounded-lg py-2">Salvar</button>
                      <button type="button" onClick={() => setRoomModal(null)} className="text-xs text-gray-500 px-3">Cancelar</button>
                    </div>
                    {ed.shapes.some(x => x.id === roomModal.id && x.rotulo) && (
                      <button type="button" onClick={() => { commit({ ...ed, shapes: ed.shapes.map(x => (x.id === roomModal.id ? { ...x, rotulo: undefined } : x)) }); setRoomModal(null) }} className="w-full text-[11px] text-brand-600 underline">Voltar o nome pro centro</button>
                    )}
                  </form>
                </div>
              )}
              {tool === 'identificar' && ident && (
                <div className="absolute right-2 top-2 z-10 w-72 space-y-2 text-xs bg-white border border-gray-200 rounded-xl shadow-xl p-3 text-gray-600 cursor-default" onMouseDown={e => e.stopPropagation()} onMouseUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                  <p className="font-bold text-navy">Achei {ident.achados.length} na planta{ident.qtd != null && <span className={cn('font-normal ml-1', ident.qtd === ident.achados.length ? 'text-green-600' : 'text-amber-600')}>(legenda diz {ident.qtd})</span>}</p>
                  <p className="text-[11px] text-gray-500">Marcados com círculo laranja. Confira antes de confirmar.</p>
                  <label className="block">Nome / descrição
                    <textarea value={ident.nome} onChange={e => setIdent({ ...ident, nome: e.target.value })} onKeyDown={e => e.stopPropagation()} rows={3} className="mt-0.5 w-full text-xs border border-gray-200 rounded px-1.5 py-1" />
                  </label>
                  <button onClick={confirmarIdent} disabled={!ident.achados.length} className="w-full font-medium bg-brand-600 text-white rounded-lg py-1.5 disabled:opacity-40">Transformar em luminárias</button>
                  <button onClick={() => setIdent(null)} className="w-full border border-gray-200 rounded-lg py-1 hover:bg-gray-50">Cancelar / outro símbolo</button>
                </div>
              )}
              {tool === 'distribuir' && dist.pts.length === 3 && !dist.escolhendo && (() => {
                const plano = planoDistribuir()
                const sel2 = modelaveis(sel)
                const campo = (label: string, v: string, set: (v: string) => void, un: string) => (
                  <label className="flex items-center gap-2"><span className="flex-1">{label}</span><input value={v} onChange={e => set(e.target.value)} onKeyDown={e => e.stopPropagation()} className="w-16 text-xs border border-gray-200 rounded px-1.5 py-0.5 text-right" /><span className="w-5">{un}</span></label>
                )
                return (
                  <div className="absolute right-2 top-2 z-10 w-64 space-y-1.5 text-xs bg-white border border-gray-200 rounded-xl shadow-xl p-3 text-gray-600 cursor-default" onMouseDown={e => e.stopPropagation()} onMouseUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                    <p className="font-bold text-navy">Distribuir luz</p>
                    {campo('Afastamento da parede', distAfast, setDistAfast, 'cm')}
                    {campo('Quantidade', distQtd, setDistQtd, '')}
                    <label className="flex items-center gap-2 cursor-pointer select-none"><span className="flex-1">Cotas</span>
                      <button type="button" role="switch" aria-checked={distComCota} onClick={() => setDistComCota(v => !v)} className={cn('relative w-9 h-5 rounded-full transition-colors', distComCota ? 'bg-brand-600' : 'bg-gray-300')}>
                        <span className={cn('absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform', distComCota && 'translate-x-4')} />
                      </button></label>
                    {distComCota && campo('Distância da cota', distCota, setDistCota, 'cm')}
                    {plano ? <p className="text-[11px] bg-gray-50 rounded px-2 py-1">Entre elas: <b>{fmtM(plano.passo * u2m)}</b> · nas pontas: <b>{fmtM((plano.passo * u2m) / 2)}</b></p> : <p className="text-[11px] text-amber-600">Informe a quantidade.</p>}
                    <button onClick={inverterLado} className="w-full border border-gray-200 rounded-lg py-1 hover:bg-gray-50">Inverter lado</button>
                    {sel2.length > 0 && <button onClick={() => aplicarDistribuir(sel2)} disabled={!plano} className="w-full font-medium bg-brand-600 text-white rounded-lg py-1.5 disabled:opacity-40">Usar a luminária selecionada</button>}
                    <button onClick={() => setDist(d => ({ ...d, escolhendo: true }))} disabled={!plano} className={cn('w-full font-medium rounded-lg py-1.5 disabled:opacity-40', sel2.length ? 'border border-brand-400 text-brand-600' : 'bg-brand-600 text-white')}>Clicar na luminária modelo</button>
                  </div>
                )
              })()}
              {aviso && (
                <div className="absolute left-1/2 -translate-x-1/2 bottom-2 z-10 flex items-center gap-2 text-[11px] bg-white border border-gray-200 rounded-lg shadow px-3 py-1.5 text-gray-700" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                  {aviso} <button onClick={() => setAviso(null)} className="text-gray-400">✕</button>
                </div>
              )}
              {comForma && draft.length > 0 && (() => {
                // o que está em branco mostra a medida que o mouse está desenhando
                const alvo = cursor ? comMedida(mirar(cursor.x, cursor.y, shift).p) : draft[0]
                const dx = alvo[0] - draft[0][0], dy = alvo[1] - draft[0][1]
                const m2 = (v: number) => (v * u2m).toFixed(2).replace('.', ',')
                const campos = tool === 'retangulo'
                  ? [['a', 'Largura ↔', m2(Math.abs(dx))], ['b', 'Comprimento ↕', m2(Math.abs(dy))]] as const
                  : tool === 'circulo'
                    ? [['a', 'Diâmetro', m2(Math.hypot(dx, dy) * 2)]] as const
                    : [['a', 'Comprimento', m2(Math.hypot(dx, dy))]] as const
                return (
                  <form key={`${tool}|${draft[0].join(',')}`} className="absolute right-2 top-2 z-10 w-60 space-y-1.5 text-xs bg-white border border-gray-200 rounded-xl shadow-xl p-3 text-gray-600 cursor-default"
                    onSubmit={e => { e.preventDefault(); criarForma(comMedida(cursor ? mirar(cursor.x, cursor.y, shift).p : draft[0])) }}
                    onMouseDown={e => e.stopPropagation()} onMouseUp={e => e.stopPropagation()} onMouseMove={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                    {campos.map(([k, nome, atual], i) => (
                      <label key={k} className="flex items-center gap-2"><span className="flex-1 whitespace-nowrap">{nome}</span>
                        <input autoFocus={i === 0} inputMode="decimal" value={medidas[k]} placeholder={atual} onChange={e => setMedidas(v => ({ ...v, [k]: e.target.value }))}
                          onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { setDraft([]); setMedidas({ a: '', b: '' }) } }}
                          className="w-20 text-xs border border-gray-200 rounded px-1.5 py-0.5 text-right text-gray-800" />
                        <span>m</span></label>
                    ))}
                    <button type="submit" className="w-full font-medium bg-brand-600 text-white rounded-lg py-1">{tool === 'medir' ? 'OK (Enter)' : 'Criar (Enter)'}</button>
                    <p className="text-[10px] text-gray-400">Digite a medida, aponte a direção com o mouse e clique, ou desenhe à mão livre.</p>
                  </form>
                )
              })()}
              {tool === 'medir' && (
                <div className={cn('absolute top-2 z-10 flex items-center gap-2 bg-white/95 border border-gray-200 rounded-lg px-2 py-1.5 text-xs text-gray-600 shadow', draft.length === 1 ? 'right-[16.5rem]' : 'right-2')} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                  <button type="button" onClick={() => { setCotaCurva(v => !v); setDraft([]) }} className={cn('rounded px-2 py-0.5 font-semibold border', cotaCurva ? 'bg-brand-600 text-white border-brand-600' : 'border-brand-400 text-brand-600')}>Cotar curva</button>
                  {cotaCurva && <span>{curvaSel ? 'clique onde o pedaço termina (Enter = inteira)' : 'clique onde o pedaço começa'}</span>}
                </div>
              )}
              {(tool === 'perfil' || tool === 'fita') && (
                <div className="absolute right-2 top-2 z-10 flex items-center gap-2 text-[11px] bg-white/95 border border-gray-200 rounded px-2 py-1 text-gray-600" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                  {tool === 'perfil' && (<>
                    <span className="flex rounded border border-gray-200 overflow-hidden">{([['linha', 'Linha / L / U'], ['retangulo', 'Retângulo']] as const).map(([m, n]) => <button type="button" key={m} onClick={() => { setPerfilModo(m); setDraft([]) }} className={cn('px-2 py-0.5', perfilModo === m ? 'bg-brand-600 text-white font-semibold' : 'text-gray-600')}>{n}</button>)}</span>
                    {perfilModo === 'linha' && !(num(perfilM) > 0) && <span className="text-brand-700">Enter, duplo clique ou botão direito termina</span>}
                    <label className="flex items-center gap-1">Espessura <input value={perfilCm} onChange={e => setPerfilCm(e.target.value)} className="w-11 text-xs border border-gray-200 rounded px-1 py-0.5 text-center" /> cm</label>
                    <label className="flex items-center gap-1">Comprimento <input value={perfilM} onChange={e => setPerfilM(e.target.value)} placeholder="livre" className="w-14 text-xs border border-gray-200 rounded px-1 py-0.5 text-center" /> m</label>
                    <label className="flex items-center gap-1">Perfil <input type="color" list="cores-do-desenho" value={perfilCor} onChange={e => setPerfilCor(e.target.value)} className="w-5 h-5 p-0 border-0" /></label>
                  </>)}
                  <span className="flex items-center gap-1">Fita {CORES_FITA.map(c => <button type="button" key={c} onClick={() => setFitaCor(c)} className={cn('w-4 h-4 rounded-full border-2', fitaCor === c ? 'border-gray-900' : 'border-white shadow')} style={{ background: c }} />)}</span>
                  <label className="flex items-center gap-1 cursor-pointer" title="Perfil ou fita descendo na parede: um clique marca o ponto"><input type="checkbox" checked={descida} onChange={e => { setDescida(e.target.checked); setDraft([]) }} />Vertical</label>
                  {descida && <label className="flex items-center gap-1">Altura <input value={alturaDesc} onChange={e => setAlturaDesc(e.target.value)} onKeyDown={e => e.stopPropagation()} className="w-12 text-xs border border-brand-400 rounded px-1 py-0.5 text-center" /> m</label>}
                  <button type="button" onClick={() => { setSeguir(v => !v); setDescida(false); setDraft([]) }} className={cn('rounded px-2 py-0.5 font-semibold border', seguir ? 'bg-brand-600 text-white border-brand-600' : 'border-brand-400 text-brand-600')}>Seguir curva</button>
                </div>
              )}
              {fonteModal && (() => {
                const tape = ed.shapes.find(x => x.id === fonteModal.id)
                if (!tape) return null
                const nUnidos = grupoDe(ed.shapes, tape).length
                const comp = nUnidos > 1 ? metrosDoGrupo(ed.shapes, tape, model.unitToMeters) : num(fonteModal.len) || tapeMeters(tape, model.unitToMeters)
                const wm = num(fonteModal.wm)
                const r = wm > 0 ? dimensionarFonte(comp, wm, fonteModal.watts || undefined) : null
                const jaTem = ed.shapes.some(x => x.kind === 'fonte' && x.link === tape.id)
                return (
                  <div data-nozoom className="fixed inset-0 z-[70] p-3 flex items-center justify-center bg-black/40" onMouseDown={e => e.stopPropagation()} onMouseUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                    <form className={cn('w-full max-h-full overflow-y-auto bg-white rounded-2xl shadow-2xl p-5 space-y-4 cursor-default', tape.kind === 'perfil' ? 'max-w-2xl' : 'max-w-md')} onSubmit={e => { e.preventDefault(); confirmFonte(true) }}>
                      <p className="text-lg font-bold text-navy flex items-center gap-2"><Zap className="w-5 h-5 text-amber-500" /> {tape.kind === 'perfil' ? 'Perfil + fita' : 'Fita'}{nUnidos > 1 ? ` (${nUnidos} unidos, 1 fita)` : ''} — {fmtM(comp)}</p>
                      <CadPerfilFitaFields colunas perfil={tape.kind === 'perfil'} value={{ spec: fonteModal.spec, wm: fonteModal.wm, volt: fonteModal.volt }} onChange={v => setFonteModal({ ...fonteModal, ...v })}  extra={<>
                      <div className="flex items-center gap-3 flex-wrap text-[11px] text-gray-500 pt-3 border-t border-gray-100">
                        {tape.kind === 'perfil' && <label className="flex items-center gap-1.5">Perfil na planta <input type="color" list="cores-do-desenho" value={fonteModal.corManual || fonteModal.spec.name === fonteModal.nomeAntes ? fonteModal.spec.color || '#e5e7eb' : corDoPerfil(ed.shapes, fonteModal.id, fonteModal.spec.name)} onChange={e => setFonteModal({ ...fonteModal, corManual: true, spec: { ...fonteModal.spec, color: e.target.value } })} className="w-6 h-6 p-0 border-0" /></label>}
                        <span className="flex items-center gap-1.5">Fita {CORES_FITA.map(c => <button type="button" key={c} onClick={() => setFonteModal(tape.kind === 'perfil' ? { ...fonteModal, tapeColor: c } : { ...fonteModal, spec: { ...fonteModal.spec, color: c } })} className={cn('w-5 h-5 rounded-full border-2', (tape.kind === 'perfil' ? fonteModal.tapeColor : fonteModal.spec.color) === c ? 'border-gray-900' : 'border-white shadow')} style={{ background: c }} />)}</span>
                        {nUnidos === 1 && <label className="ml-auto flex items-center gap-1"><input value={fonteModal.len} onChange={e => setFonteModal({ ...fonteModal, len: e.target.value })} onKeyDown={e => e.stopPropagation()} title={tape.pts.length === 4 ? 'Alterar muda também o comprimento no desenho' : 'Alterar vale pra legenda e pra fonte'} className="w-16 text-sm border border-gray-200 rounded-lg px-2 py-1 text-center text-gray-900" /> m</label>}
                      </div>
                      <details className="text-[11px] text-gray-500"><summary className="cursor-pointer text-xs">Foto do produto e ambientes</summary>
                        <div className="pt-2"><CadSpecFields soExtras value={fonteModal.spec} onChange={spec => setFonteModal({ ...fonteModal, spec })} /></div></details>
                      </>} />
                      {fonteModal.volt === 220 ? (
                        <p className="flex items-center gap-2 text-sm text-gray-600 border border-gray-200 rounded-xl p-4"><Plug className="w-5 h-5 text-brand-600" /> 220 V liga direto na rede: não leva fonte.</p>
                      ) : r ? (
                        <div className="border border-gray-200 rounded-xl p-3 space-y-2">
                          <p className="flex items-center gap-2 text-xs font-medium text-gray-500"><Plug className="w-4 h-4 text-brand-600" />Fonte</p>
                          <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1.6fr] gap-4 items-center">
                            <div><p className="flex items-center gap-1 text-[11px] text-gray-400"><Zap className="w-3.5 h-3.5" />Consumo</p><p className="text-base font-bold text-navy">{r.consumoW.toLocaleString('pt-BR')} W</p></div>
                            <div><p className="flex items-center gap-1 text-[11px] text-gray-400"><ShieldCheck className="w-3.5 h-3.5" />Mínimo (+20%)</p><p className="text-base font-bold text-navy">{r.minimaW.toLocaleString('pt-BR')} W</p></div>
                            <select value={fonteModal.watts} onChange={e => setFonteModal({ ...fonteModal, watts: Number(e.target.value) })} className="col-span-2 sm:col-span-1 text-sm font-semibold border border-gray-200 rounded-lg px-3 py-2.5 bg-white">
                              <option value={0}>{r.quantidadeSugerida > 1 ? `${r.quantidadeSugerida} × ` : ''}{r.sugerida} W {fonteModal.volt}V (sugerida)</option>
                              {CATALOGO_FONTES_12V.map(v => { const q = dimensionarFonte(comp, wm, v).quantidade; return <option key={v} value={v}>{q > 1 ? `${q} × ` : ''}{v} W {fonteModal.volt}V</option> })}
                            </select>
                          </div>
                          {r.quantidade > 1 && <p className="text-xs text-amber-600">Com esse modelo são {r.quantidade} fontes pra cobrir o mínimo.</p>}
                        </div>
                      ) : <p className="text-xs text-amber-600">Informe a potência.</p>}
                      <div className="flex gap-2">
                        <button type="submit" disabled={!r} className="flex-1 text-sm font-semibold bg-brand-600 text-white rounded-lg py-2.5 disabled:opacity-40">{jaTem ? 'Atualizar fonte na planta' : 'Incluir fonte na planta'}</button>
                        <button type="button" onClick={() => confirmFonte(false)} className="text-xs text-gray-500 px-3">Salvar sem fonte</button>
                      </div>
                    </form>
                  </div>
                )
              })()}
              {specModal && (() => {
                const familia = specModal.block ? groupOfName.get(specModal.block.name)?.key ?? specModal.block.name : null
                const jaTem = familia ? items.filter(i => i.kind === 'bloco' && i.block === specModal.block!.name) : []
                // fita/perfil tem o efeito de luz: o modal abre pros lados, em colunas, em vez de virar uma tira comprida
                const comLuz = !!specModal.keys?.length && specModal.keys.every(k => ed.shapes.some(x => 's' + x.id === k && (x.kind === 'perfil' || x.kind === 'fita')))
                return (
                  <div data-nozoom className="fixed inset-0 z-[70] p-3 flex items-center justify-center bg-black/40" onMouseDown={e => e.stopPropagation()} onMouseUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                    <form className={cn(comLuz ? 'w-full max-w-5xl' : 'w-96', 'max-h-full overflow-y-auto bg-white rounded-xl shadow-2xl p-4 space-y-3 cursor-default')} onSubmit={e => { e.preventDefault(); confirmSpec() }}>
                      <p className="text-sm font-bold text-navy flex items-center gap-1.5"><Tag className="w-4 h-4 text-brand-500" /> Especificações — {specModal.title}</p>
                      <div className={comLuz ? 'grid gap-4 items-start md:grid-cols-[26rem_minmax(0,1fr)]' : ''}>
                      <div className="space-y-3 min-w-0">
                      {jaTem.length > 0 && (
                        <div>
                          <p className="text-[11px] text-gray-500 mb-1">Já no projeto (clique pra continuar somando no mesmo item):</p>
                          <div className="flex flex-wrap gap-1">
                            {jaTem.map(i => (
                              <button type="button" key={i.key} onClick={() => setSpecModal({ ...specModal, form: { name: i.name, mounting: i.mounting, power: i.power, light: i.light, color: i.color, acabamento: i.acabamento as Spec['acabamento'] } })}
                                className="flex items-center gap-1 text-[11px] border border-gray-200 rounded-full px-2 py-0.5 hover:border-brand-400 text-gray-700">
                                <span className="w-2.5 h-2.5 rounded-sm border border-gray-300" style={{ background: i.color || 'transparent' }} />{i.name} {[i.mounting, i.power, i.light].filter(Boolean).join(' · ')} ({i.qty})
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {specModal.fita && <CadPerfilFitaFields perfil={specModal.keys!.every(k => ed.shapes.some(x => 's' + x.id === k && x.kind === 'perfil'))} value={{ spec: specModal.form, ...specModal.fita }} onChange={v => setSpecModal({ ...specModal, form: v.spec, fita: { wm: v.wm, volt: v.volt } })} />}
                      <CadSpecFields soExtras={!!specModal.fita} value={specModal.form} onChange={form => setSpecModal({ ...specModal, form })} showPower={specModal.showPower}
                        tapeField={!!specModal.keys?.length && specModal.keys.every(k => ed.shapes.some(x => 's' + x.id === k && x.kind === 'perfil'))} />
                      <div className="flex items-center gap-3 text-[11px] text-gray-500">
                        <label className="flex items-center gap-1.5">Cor no desenho <input type="color" list="cores-do-desenho" value={specModal.form.color || '#e5e7eb'} onChange={e => setSpecModal({ ...specModal, form: { ...specModal.form, color: e.target.value } })} className="w-6 h-6 p-0 border-0" /></label>
                        {specModal.showPower && <label className="flex items-center gap-1"><input type="checkbox" checked={!specModal.form.color} onChange={e => setSpecModal({ ...specModal, form: { ...specModal.form, color: e.target.checked ? '' : '#ff69b4' } })} /> cores originais do bloco</label>}
                      </div>
                      </div>
                      {!!specModal.keys?.length && specModal.keys.every(k => ed.shapes.some(x => 's' + x.id === k && (x.kind === 'perfil' || x.kind === 'fita'))) && (
                        <LuzLinearFields largo perfil={specModal.keys.every(k => ed.shapes.some(x => 's' + x.id === k && x.kind === 'perfil'))} id={specModal.keys.join(',')} ll={specModal.form.luzLin} onChange={luzLin => setSpecModal({ ...specModal, form: { ...specModal.form, luzLin } })} />
                      )}
                      </div>
                      <div className="flex gap-2">
                        <button type="submit" className="flex-1 text-xs font-medium bg-brand-600 text-white rounded-lg py-2">{specModal.block ? 'Colocar na planta' : 'Salvar'}</button>
                        <button type="button" onClick={() => setSpecModal(null)} className="text-xs text-gray-500 px-3">Cancelar</button>
                      </div>
                    </form>
                  </div>
                )
              })()}
              {tool === 'inserir' && placing && (
                <div className="absolute right-2 top-2 z-10 flex items-center gap-1 text-[11px] bg-white/95 border border-gray-200 rounded px-2 py-1 text-gray-600" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                  Tamanho ×
                  <input value={placeScale} onChange={e => setPlaceScale(e.target.value)} className="w-12 text-xs border border-gray-200 rounded px-1 py-0.5 text-center" title="1 = tamanho do arquivo da biblioteca; 5 = cinco vezes maior" />
                </div>
              )}
              {tool === 'select' && (() => {
                const id = sel.length ? estanteDe(sel[0]) : null
                return id === null ? null : <button type="button" onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); setEstanteModal(id) }} className="absolute left-1/2 -translate-x-1/2 bottom-3 z-10 flex items-center gap-1.5 text-xs font-semibold bg-brand-600 text-white rounded-full px-4 py-2 shadow-lg"><DoorOpen className="w-4 h-4" /> Portas e luz da estante</button>
              })()}
              {tool === 'select' && sel.length > 0 && <div className="absolute left-2 top-2 text-[11px] bg-sky-50 border border-sky-200 rounded px-2 py-0.5 text-sky-700">{sel.length} selecionado(s) — arraste pra mover, Shift pra somar, Delete apaga</div>}
            </div>
              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                <span className="flex items-center gap-1 text-xs font-semibold text-gray-600"><Eye className="w-4 h-4" /> Mostrar</span>
                {([['Nomes', <Tag key="n" className="w-3.5 h-3.5" />, verRotulos, setVerRotulos], ['Facho de luz', <Zap key="f" className="w-3.5 h-3.5" />, verLuz, setVerLuz], ['Ambientes', <Square key="a" className="w-3.5 h-3.5" />, verAmbientes, setVerAmbientes], ['Cotas', <Ruler key="c" className="w-3.5 h-3.5" />, verCotas, setVerCotas], ['Drivers', <Plug key="d" className="w-3.5 h-3.5" />, verDrivers, setVerDrivers]] as const).map(([nome, icone, on, set]) => (
                  <button key={nome} type="button" aria-pressed={on} onClick={() => set(!on)} className={cn('flex items-center gap-1.5 text-xs font-medium rounded-full border px-3 py-1.5', on ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-gray-200 text-gray-400 line-through')}>{icone}{nome}</button>
                ))}
                <button type="button" aria-pressed={escalaReal} onClick={() => setEscalaReal(v => !v)} title="Desenha as luminárias no tamanho real, na tela, no PDF e na apresentação" className={cn('flex items-center gap-1.5 text-xs font-medium rounded-full border px-3 py-1.5', escalaReal ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-gray-200 text-gray-600')}><Scaling className="w-3.5 h-3.5" />Luminárias em escala real</button>
              <div className="ml-auto text-[11px] text-gray-400 text-right">
                {tempo != null && `lido em ${(tempo / 1000).toFixed(1)}s · `}{(model.segLayer.length).toLocaleString('pt-BR')} traços · unidade:{' '}
                <select value={model.unitToMeters} onChange={e => trocarUnidade(Number(e.target.value))} title="Em que unidade o desenho foi feito" className="text-[11px] border border-gray-200 rounded px-1 py-0.5 text-gray-700 bg-white">
                  {UNIDADES.map(([n, v]) => <option key={n} value={v}>{n}</option>)}
                  {!UNIDADES.some(u => u[1] === model.unitToMeters) && <option value={model.unitToMeters}>{model.unitName}</option>}
                </select>
                {cursor && ` · x ${cursor.x.toFixed(2)} y ${cursor.y.toFixed(2)}`}
              </div>
              </div>
            {!model.unitKnown && <p className="text-[11px] text-amber-600 mt-1">O arquivo não informa a unidade — as medidas estão assumindo metros.</p>}
          </div>

          <div className="w-80 2xl:w-96 shrink-0 space-y-3 overflow-y-auto" style={{ maxHeight: 'max(420px, calc(100vh - 76px))' }}>
            {attrCp && (
              <section className="border border-sky-200 rounded-xl bg-sky-50/40 p-3">
                <p className="text-xs font-bold text-sky-800 uppercase mb-1">Atributos — {model.objs[attrCp.src].name}</p>
                <p className="text-[10px] text-gray-500 mb-2">Preencha os campos deste bloco. Enter ou sair do campo confirma.</p>
                <div className="space-y-1.5">
                  {(model.objs[attrCp.src].attdefs ?? []).filter(d => !d.constant).map((d, i) => {
                    const cur = attrCp.attrs?.[d.tag] ?? d.def
                    return (
                      <label key={`${attrCp.id}:${d.tag}:${i}:${cur}`} className="block">
                        <span className="text-[10px] text-gray-500">{d.prompt || d.tag}{d.hidden && ' (oculto)'}</span>
                        <input id={`attr-${i}`} defaultValue={cur}
                          onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                          onBlur={e => {
                            const v = e.target.value
                            if (v === cur) return
                            const e0 = edRef.current
                            commit({ ...e0, cp: e0.cp.map(c => (c.id === attrCp.id ? { ...c, attrs: { ...(c.attrs ?? {}), [d.tag]: v } } : c)) })
                          }}
                          className="w-full text-xs border border-gray-200 rounded px-1.5 py-1 bg-white" />
                      </label>
                    )
                  })}
                </div>
              </section>
            )}

            {(() => { // facho em corte selecionado: força da fita
              const fs = ed.shapes.filter(x => x.facho45 && sel.includes('s' + x.id))
              if (!fs.length) return null
              const atual = fs[0].forca ?? 9.6, todos = ed.shapes.filter(x => x.facho45)
              const por = (forca: number, ids = new Set(fs.map(x => x.id))) => commit({ ...edRef.current, shapes: edRef.current.shapes.map(x => (ids.has(x.id) ? { ...x, forca } : x)) })
              return (
                <section className="border border-amber-200 rounded-xl bg-amber-50/50 p-3 space-y-2">
                  <p className="text-xs font-bold text-amber-800 uppercase">{fs.length === 1 ? 'Facho 45°' : `${fs.length} fachos 45°`} · intensidade</p>
                  <div className="flex gap-1">
                    {([['Fraca', 4.8], ['Média', 9.6], ['Forte', 14.4]] as const).map(([n, v]) => (
                      <button key={n} onClick={() => por(v)} className={cn('flex-1 text-xs rounded-lg border py-1.5', atual === v ? 'bg-brand-600 text-white border-brand-600' : 'bg-white border-gray-300 text-gray-700')}>{n}<span className="block text-[10px] opacity-70">{String(v).replace('.', ',')} W/m</span></button>
                    ))}
                  </div>
                  <label className="block text-[11px] text-gray-600">Potência da fita: {String(atual).replace('.', ',')} W/m
                    <input key={fs[0].id + ':' + atual} type="range" min={2} max={20} step={0.4} defaultValue={atual} onPointerUp={e => por(Number((e.target as HTMLInputElement).value))} onKeyUp={e => por(Number((e.target as HTMLInputElement).value))} className="w-full" /></label>
                  {todos.length > fs.length && <button onClick={() => por(atual, new Set(todos.map(x => x.id)))} className="text-[11px] text-amber-800 underline">usar essa intensidade em todos os {todos.length} fachos</button>}
                </section>
              )
            })()}

            {(() => { // driver selecionado: guardar dentro de uma luminária
              const d = sel.length === 1 ? ed.shapes.find(x => 's' + x.id === sel[0] && x.kind === 'fonte') : undefined
              if (!d) return null
              return (
                <section className="border border-sky-200 rounded-xl bg-sky-50/40 p-3 space-y-1.5">
                  <p className="text-xs font-bold text-sky-800 uppercase">Driver {d.watts ?? 0}W {d.volt ?? 12}V</p>
                  {d.dentro !== undefined && <p className="text-[11px] text-gray-600">Está dentro de uma luminária (anel em volta dela).</p>}
                  {(() => {
                    const al = alimentacaoDe(ed.shapes, d)
                    if (!al) return null
                    return (
                      <div className="space-y-1 border-t border-sky-100 pt-1.5">
                        <p className="text-xs font-semibold text-navy">Alimentação · fita de {al.metros.toFixed(2).replace('.', ',')} m</p>
                        {al.fracoes.map((f, k) => (
                          <div key={k} className="flex items-center gap-2 text-xs text-gray-700">
                            <span className="flex-1">{f < 0.01 ? 'No começo' : f > 0.99 ? 'No final' : `Em ${(f * al.metros).toFixed(1).replace('.', ',')} m`}</span>
                            {al.fracoes.length > 1 && <button title="Apagar esta alimentação" onClick={() => porAlimentacao(d.id, al.fracoes.filter((_, j) => j !== k))} className="text-gray-300 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>}
                          </div>
                        ))}
                        <button onClick={() => { alimentando.current = d.id; setTool('alimentar'); setAviso('Clique na fita onde o fio deve chegar.') }} className="w-full text-xs font-medium border border-brand-500 bg-white text-brand-700 rounded-lg py-1.5 hover:bg-brand-50">+ Nova alimentação</button>
                        {d.alimenta && <button onClick={() => porAlimentacao(d.id, undefined)} className="w-full text-[11px] text-brand-600 underline">voltar à sugestão</button>}
                      </div>
                    )
                  })()}
                  <button onClick={() => { alojando.current = d.id; setTool('alojar') }} className="w-full text-xs font-medium border border-brand-500 bg-white text-brand-700 rounded-lg py-1.5 hover:bg-brand-50">{d.dentro === undefined ? 'Colocar dentro de uma luminária' : 'Passar pra outra luminária'}</button>
                  {d.dentro !== undefined && <button onClick={() => commit({ ...edRef.current, shapes: edRef.current.shapes.map(x => (x.id === d.id ? { ...x, dentro: undefined, w: DRIVER_LARGURA / u2m, pts: [x.pts[0] + 0.3 / u2m, x.pts[1] + 0.3 / u2m] } : x)) })} className="w-full text-xs border border-gray-300 bg-white text-gray-600 rounded-lg py-1.5 hover:bg-gray-50">Tirar de dentro da luminária</button>}
                </section>
              )
            })()}

            {model && (() => { // luminárias selecionadas: mudar especificação ou trocar o bloco só delas
              const keys = ed.cp.filter(c => sel.includes('c' + c.id) && model.objs[c.src]?.kind === 'LIB').map(c => 'c' + c.id)
              if (!keys.length) return null
              const um = keys.length === 1, quais = um ? 'desta' : `destas ${keys.length}`
              return (
                <section className="border border-sky-200 rounded-xl bg-sky-50/40 p-3 space-y-1.5">
                  <p className="text-xs font-bold text-sky-800 uppercase">{um ? '1 luminária selecionada' : `${keys.length} luminárias selecionadas`}</p>
                  <button onClick={() => setEscolherModelo(keys)} className="w-full text-xs font-medium border border-brand-500 bg-white text-brand-700 rounded-lg py-1.5 hover:bg-brand-50">Mudar modelo só {quais}</button>
                  <button onClick={() => { setTrocarBusca(''); setTrocar({ keys, titulo: um ? 'luminária selecionada' : 'luminárias selecionadas' }) }} className="w-full text-xs font-medium border border-brand-500 bg-white text-brand-700 rounded-lg py-1.5 hover:bg-brand-50">⇄ Trocar bloco só {quais}</button>
                  {um && <p className="text-[10px] text-gray-400">Shift+clique pra selecionar mais de uma.</p>}
                </section>
              )
            })()}
            {(() => {
              const ns = ed.shapes.filter(x => sel.includes('s' + x.id) && isTape(x))
              if (ns.length < 2) return null
              const jaUnidos = new Set(ns.map(cabecaDe)).size === 1 && ns[0].uniao !== undefined
              return (
                <section className="border border-sky-200 rounded-xl bg-sky-50/40 p-3 space-y-1.5">
                  <p className="text-xs font-bold text-sky-800 uppercase">{ns.length} trechos de perfil/fita</p>
                  <button onClick={() => setEscolherModelo(ns.map(x => 's' + x.id))} className="w-full text-xs font-medium border border-brand-500 bg-white text-brand-700 rounded-lg py-1.5 hover:bg-brand-50">Mudar modelo só destes {ns.length}</button>
                  {jaUnidos
                    ? <button onClick={() => separar(ns[0])} className="w-full text-xs font-medium border border-sky-600 text-sky-700 rounded-lg py-1.5">Separar</button>
                    : <button onClick={() => unir(sel)} className="w-full text-xs font-medium bg-brand-600 text-white rounded-lg py-1.5">Unir (uma fita e uma fonte pro total)</button>}
                  <p className="text-[10px] text-gray-400">Use pra cantos e emendas: a fita passa de um perfil pro outro e a fonte é calculada pela soma.</p>
                </section>
              )
            })()}
            {trilhoSel && model && (() => {
              const t = trilhoSel, metros = trilhoComp(t.pts) * model.unitToMeters, its = t.itens ?? []
              const bz = barras(metros)
              const add = (tipo: TrilhoTipo) => {
                const n = Math.max(1, Math.min(60, Math.round(num(trilhoQtd, 1))))
                patchTrilho(t.id, cur => distribuirIgual([...cur, ...Array.from({ length: n }, () => ({ t: tipo, f: 0 }))]))
              }
              const conta = (['spot', 'difusa', 'pontual'] as TrilhoTipo[]).map(k => [k, its.filter(i => i.t === k).length] as const).filter(([, n]) => n)
              return (
                <div id="painel-trilho" className="border border-sky-200 bg-sky-50/40 rounded-xl p-3 space-y-2">
                  <p className="text-xs font-bold text-sky-800 uppercase">Trilho — {fmtM(metros)}</p>
                  {t.pts.length >= 4 && (
                    <div className="space-y-1">
                      {Array.from({ length: t.pts.length / 2 - 1 }, (_, i) => {
                        const v = (Math.hypot(t.pts[i * 2 + 2] - t.pts[i * 2], t.pts[i * 2 + 3] - t.pts[i * 2 + 1]) * model.unitToMeters).toFixed(2)
                        return (
                          <label key={`${t.id}:${i}:${v}`} className="flex items-center gap-1.5 text-xs text-gray-600">
                            <span className="flex-1">{t.pts.length > 4 ? `Trecho ${i + 1}` : 'Comprimento'}</span>
                            <input defaultValue={v.replace('.', ',')} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                              onBlur={e => { const n = num(e.target.value); if (n > 0 && Math.abs(n - Number(v)) > 1e-4) patchShape(t.id, x => ({ ...x, pts: mudarTrecho(x.pts, i, n / model.unitToMeters) })) }}
                              className="w-20 text-xs border border-gray-200 rounded px-1.5 py-0.5 text-right bg-white" />
                            <span className="w-4">m</span>
                          </label>
                        )
                      })}
                    </div>
                  )}
                  <p className="text-[11px] text-gray-600">Barras: {bz.barras.length ? bz.barras.map(b => b + ' m').join(' + ') : '—'}{bz.corte ? ` + corte de ${fmtM(bz.corte)}` : ''}</p>
                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    <label className="flex items-center gap-1">Qtd <input value={trilhoQtd} onChange={e => setTrilhoQtd(e.target.value)} className="w-10 border border-gray-200 rounded px-1 py-0.5 text-center" /></label>
                    {(['spot', 'difusa', 'pontual'] as TrilhoTipo[]).map(k => (
                      <button key={k} onClick={() => add(k)} className="px-2 py-1 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100">+ {k === 'spot' ? 'Spot' : k === 'difusa' ? 'Difusa 30' : 'Pontual 20'}</button>
                    ))}
                  </div>
                  {its.length > 0 && (<>
                    <p className="text-[11px] text-gray-600">{conta.map(([k, n]) => `${n}× ${TRILHO_NOME[k]}`).join(' · ')}</p>
                    <div className="flex gap-1.5 flex-wrap">
                      <button onClick={() => patchTrilho(t.id, distribuirIgual)} className="text-[11px] px-2 py-0.5 rounded border border-gray-200 hover:bg-gray-50">Distribuir igual</button>
                      <button onClick={() => patchTrilho(t.id, cur => cur.slice(0, -1))} className="text-[11px] px-2 py-0.5 rounded border border-gray-200 hover:bg-gray-50">Tirar o último</button>
                      <button onClick={() => patchTrilho(t.id, () => [])} className="text-[11px] px-2 py-0.5 rounded border border-red-200 text-red-600 hover:bg-red-50">Tirar todos</button>
                    </div>
                    {its.some(i => i.t === 'spot') && painelMira(t)}
                  </>)}
                  <div className="flex gap-1.5 flex-wrap items-center text-[11px]">
                    <span className="text-gray-500">Especificar:</span>
                    {(['trilho', ...conta.map(([k]) => k)] as (TrilhoTipo | 'trilho')[]).map(k => (
                      <button key={k} onClick={() => setTrilhoEsp(trilhoEsp === k ? null : k)} className={`px-2 py-0.5 rounded border ${trilhoEsp === k ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-gray-200 hover:bg-gray-50'}`}>
                        {k === 'trilho' ? 'Trilho' : k === 'spot' ? 'Spot' : k === 'difusa' ? 'Difusa' : 'Pontual'}{(k === 'trilho' ? t.spec : t.specs?.[k])?.luz ? ' 💡' : ''}
                      </button>
                    ))}
                  </div>
                  {trilhoEsp && (trilhoEsp === 'trilho' || its.some(i => i.t === trilhoEsp)) && (
                    <div className="border-t border-gray-100 pt-2">
                      <p className="text-[10px] text-gray-500 mb-1">{trilhoEsp === 'trilho' ? 'O trilho (vai na legenda em metros)' : `Vale pra todos os ${TRILHO_NOME[trilhoEsp].toLowerCase()} deste trilho — o facho aparece em cada um`}</p>
                      <CadSpecFields key={t.id + trilhoEsp} showPower={trilhoEsp !== 'trilho'}
                        value={(trilhoEsp === 'trilho' ? t.spec : t.specs?.[trilhoEsp]) ?? { name: trilhoEsp === 'trilho' ? 'Trilho eletrificado' : TRILHO_NOME[trilhoEsp], mounting: trilhoEsp === 'trilho' ? 'Sobrepor' : 'Trilho', power: '', light: '', color: '' }}
                        onChange={v => patchShape(t.id, x => (trilhoEsp === 'trilho' ? { ...x, spec: v } : { ...x, specs: { ...x.specs, [trilhoEsp]: v } }))} />
                    </div>
                  )}
                  <p className="text-[10px] text-gray-400">No desenho: arraste cada spot/luminária — ela corre por dentro do trilho, virando as esquinas. Os quadrados azuis mudam o formato do trilho.</p>
                </div>
              )
            })()}
            {tapeSel && (() => {
              const grupo = grupoDe(ed.shapes, tapeSel)
              const comp = metrosDoGrupo(ed.shapes, tapeSel, model.unitToMeters)
              const fontes = ed.shapes.filter(x => x.kind === 'fonte' && x.link === cabecaDe(tapeSel))
              const r = tapeSel.wm ? dimensionarFonte(comp, tapeSel.wm) : null
              const instalada = fontes.reduce((a, f) => a + (f.watts ?? 0), 0)
              const campo = (label: string, valor: string, aplicar: (v: number) => void, unidade: string, chave: string) => (
                <label key={`${tapeSel.id}:${chave}:${valor}`} className="flex items-center gap-1.5 text-xs text-gray-600">
                  <span className="flex-1">{label}</span>
                  <input defaultValue={valor} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                    onBlur={e => { const v = num(e.target.value); if (v > 0 && e.target.value !== valor) aplicar(v) }}
                    className="w-20 text-xs border border-gray-200 rounded px-1.5 py-0.5 text-right bg-white" />
                  <span className="w-6">{unidade}</span>
                </label>
              )
              return (
                <section className="border border-sky-200 rounded-xl bg-sky-50/40 p-3 space-y-1.5">
                  <p className="text-xs font-bold text-sky-800 uppercase">{tapeSel.kind === 'perfil' ? 'Perfil + fita' : 'Fita'}</p>
                  {tapeSel.pts.length > 4 && <label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={!!tapeSel.cotaC} onChange={e => patchShape(tapeSel.id, x => ({ ...x, cotaC: e.target.checked || undefined }))} /> Mostrar a cota na curva</label>}
                  {grupo.length > 1 && <p className="text-[11px] text-sky-800">Unido a mais {grupo.length - 1} — uma fita só, {fmtM(comp)} no total. <button onClick={() => separar(tapeSel)} className="underline">Separar</button></p>}
                  {campo(tapeSel.vertical ? 'Altura (descida)' : grupo.length > 1 ? 'Este trecho' : 'Metragem', tapeMeters(tapeSel, model.unitToMeters).toFixed(2), v => patchShape(tapeSel.id, x => (x.pts.length === 4 && !x.vertical ? { ...setLength(x, v / model.unitToMeters), metros: undefined } : { ...x, metros: v })), 'm', 'len')}
                  {tapeSel.kind === 'perfil' && campo('Espessura', ((tapeSel.w ?? 0) * model.unitToMeters * 100).toFixed(1), v => patchShape(tapeSel.id, x => ({ ...x, w: v / 100 / model.unitToMeters })), 'cm', 'esp')}
                  <div className="flex items-center gap-3 text-xs text-gray-600">
                    {tapeSel.kind === 'perfil' && <label className="flex items-center gap-1">Cor do perfil <input type="color" list="cores-do-desenho" value={tapeSel.stroke} onChange={e => patchShape(tapeSel.id, x => ({ ...x, stroke: e.target.value }))} className="w-6 h-6 p-0 border-0" /></label>}
                    <label className="flex items-center gap-1">Cor da fita <input type="color" list="cores-do-desenho" value={tapeSel.kind === 'perfil' ? tapeSel.tapeColor ?? '#f43f5e' : tapeSel.stroke} onChange={e => patchShape(tapeSel.id, x => (x.kind === 'perfil' ? { ...x, tapeColor: e.target.value } : { ...x, stroke: e.target.value }))} className="w-6 h-6 p-0 border-0" /></label>
                  </div>
                  <p className="text-xs text-gray-600">{tapeSel.wm ? `${String(tapeSel.wm).replace('.', ',')} W/m · ${tapeSel.volt ?? 12} V` : 'Potência da fita não informada'}{fontes.length > 0 && ` · fonte: ${fontes.length > 1 ? `${fontes.length} × ` : ''}${fontes[0].watts} W`}</p>
                  {r && fontes.length > 0 && instalada < r.minimaW && <p className="text-[11px] text-red-600 bg-red-50 rounded px-2 py-1">A fonte ficou pequena: precisa de {r.minimaW.toLocaleString('pt-BR')} W. Recalcule.</p>}
                  <LuzLinearFields perfil={tapeSel.kind === 'perfil'} id={tapeSel.id} ll={tapeSel.spec?.luzLin} wm={tapeSel.wm} onChange={v => { const ids = new Set(grupo.map(x => x.id)); const e0 = edRef.current; commit({ ...e0, shapes: e0.shapes.map(x => (ids.has(x.id) ? { ...x, spec: { ...specOfShape(x), luzLin: v } } : x)) }) }} />
                  {tapeSel.kind === 'perfil' && (() => {
                    const spots = spotsDoGrupo(ed.shapes, tapeSel), perfis = perfisDoGrupo(ed.shapes, tapeSel)
                    const spec = perfis.map(x => x.specs?.spot).find(Boolean)
                    const aplicar = (itens: typeof spots) => { const e0 = edRef.current; commit({ ...e0, shapes: distribuirNoGrupo(e0.shapes, tapeSel, itens) }) }
                    const botao = 'text-[11px] px-2 py-0.5 rounded border border-gray-200 bg-white hover:bg-gray-50'
                    return (
                      <div id="painel-trilho" className="border-t border-sky-100 pt-2 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs">
                          <label className="flex items-center gap-1">Qtd <input value={trilhoQtd} onKeyDown={e => e.stopPropagation()} onChange={e => setTrilhoQtd(e.target.value)} className="w-10 border border-gray-200 rounded px-1 py-0.5 text-center bg-white" /></label>
                          <button onClick={() => { const n = Math.max(1, Math.min(60, Math.round(num(trilhoQtd, 1)))); aplicar([...spots, ...Array.from({ length: n }, () => ({ t: 'spot' as const, f: 0 }))]); setTrilhoEsp('spot') }}
                            className="px-2 py-1 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100">+ Spot</button>
                        </div>
                        {spots.length > 0 && (<>
                          <p className="text-[11px] text-gray-600">{spots.length}× {spec?.name || 'Spot de perfil'}{perfis.length > 1 ? ` no conjunto de ${perfis.length} perfis` : ''}</p>
                          <div className="flex gap-1.5 flex-wrap">
                            <button onClick={() => setTrilhoEsp(trilhoEsp === 'spot' ? null : 'spot')} className={botao}>Modelo e lâmpada{spec?.luz ? ' 💡' : ''}</button>
                            <button onClick={() => aplicar(spots)} className={botao}>Distribuir igual</button>
                            <button onClick={() => aplicar(spots.slice(0, -1))} className={botao}>Tirar o último</button>
                            <button onClick={() => aplicar([])} className="text-[11px] px-2 py-0.5 rounded border border-red-200 text-red-600 hover:bg-red-50">Tirar todos</button>
                          </div>
                          {trilhoEsp === 'spot' && (
                            <div className="border-t border-gray-100 pt-2">
                              <p className="text-[10px] text-gray-500 mb-1">Vale pra todos os spots {perfis.length > 1 ? 'deste conjunto' : 'deste perfil'}. Sem fluxo ou IES preenchido, o cálculo usa uma dicroica 7 W (525 lm).</p>
                              <CadSpecFields key={tapeSel.id + 'spot'} showPower value={spec ?? { name: 'Spot de perfil', mounting: 'Perfil', power: '', light: '', color: '' }}
                                onChange={v => { const ids = new Set(perfisDoGrupo(edRef.current.shapes, tapeSel).map(x => x.id)); const e0 = edRef.current; commit({ ...e0, shapes: e0.shapes.map(x => (ids.has(x.id) ? { ...x, specs: { ...x.specs, spot: v } } : x)) }) }} />
                            </div>
                          )}
                          {painelMira(tapeSel)}
                          <p className="text-[10px] text-gray-400">No desenho: arraste o spot ao longo do perfil{perfis.length > 1 ? ' — ele passa pelos perfis unidos' : ''}. Puxe pro outro lado pra virar.</p>
                        </>)}
                      </div>
                    )
                  })()}
                  <button onClick={() => openFonte(tapeSel.id)} className="w-full text-xs font-medium bg-brand-600 text-white rounded-lg py-1.5">{fontes.length ? 'Recalcular fonte' : 'Calcular e incluir fonte'}</button>
                  <p className="text-[10px] text-gray-400">{tapeSel.kind === 'perfil' ? 'No desenho: quadrados azuis esticam o comprimento (Alt gira), o amarelo muda a espessura.' : 'No desenho: arraste os quadrados azuis pra ajustar os pontos da fita.'}</p>
                </section>
              )
            })()}

            {escolherModelo && model && (() => {
              const keys = escolherModelo, blocos = keys[0][0] === 'c'
              const tipos = new Set<string>(blocos ? ['bloco'] : ed.shapes.filter(x => keys.includes('s' + x.id)).map(x => x.kind))
              const usados = items.filter(i => tipos.has(i.kind))
              return (
                <div data-nozoom className="fixed inset-0 z-[70] p-6 flex items-center justify-center bg-black/40" onClick={() => setEscolherModelo(null)}>
                  <div className="w-full max-w-md max-h-full flex flex-col bg-white rounded-xl shadow-2xl p-4" onClick={e => e.stopPropagation()} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setEscolherModelo(null) }}>
                    <div className="flex items-center gap-3 mb-1">
                      <p className="text-sm font-bold text-navy">Mudar {keys.length} selecionado(s) para…</p>
                      <button onClick={() => setEscolherModelo(null)} className="ml-auto text-xs text-gray-500">cancelar</button>
                    </div>
                    <p className="text-[11px] text-gray-500 mb-2">Já usados neste desenho:</p>
                    <div className="overflow-y-auto divide-y divide-gray-100 border border-gray-100 rounded-lg">
                      {usados.map(i => {
                        const atual = keys.every(k => i.keys.includes(k))
                        return (
                          <button key={i.key} disabled={atual} onClick={() => aplicarModelo(i)} className="w-full flex items-center gap-2 px-2 py-1.5 text-left hover:bg-brand-50 disabled:opacity-50 disabled:hover:bg-transparent">
                            <ItemThumb it={i} lib={i.kind === 'bloco' ? libDefs.current.get(i.block ?? '') : undefined} />
                            <span className="flex-1 min-w-0">
                              <span className="block text-xs font-medium text-gray-800 truncate">{describe(i)}</span>
                              <span className="block text-[10px] text-gray-400 truncate">{[i.mounting, i.power, i.light].filter(Boolean).join(' · ')}</span>
                            </span>
                            <span className="text-[10px] text-gray-400 shrink-0">{atual ? 'atual' : qtyLabel(i)}</span>
                          </button>
                        )
                      })}
                    </div>
                    <p className="text-[11px] text-gray-500 mt-3 mb-1">Ou um novo:</p>
                    <div className="space-y-1.5">
                      <button onClick={() => { setEscolherModelo(null); openSpecs(keys) }} className="w-full text-xs font-semibold bg-brand-600 text-white rounded-lg py-2">+ Novo modelo (preencher especificação)</button>
                      {blocos && <button onClick={() => { setEscolherModelo(null); setTrocarBusca(''); setTrocar({ keys, titulo: 'selecionada(s)' }) }} className="w-full text-xs font-semibold border border-brand-500 text-brand-700 rounded-lg py-2">+ Outro bloco da biblioteca</button>}
                    </div>
                  </div>
                </div>
              )
            })()}
            {trocar && (
              <div data-nozoom className="fixed inset-0 z-[70] p-6 flex items-center justify-center bg-black/40" onClick={() => setTrocar(null)}>
                <div className="w-full max-w-4xl max-h-full flex flex-col bg-white rounded-xl shadow-2xl p-4" onClick={e => e.stopPropagation()} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setTrocar(null) }}>
                  <div className="flex items-center gap-3 mb-1">
                    <p className="text-sm font-bold text-navy">Trocar {trocar.keys.length} × {trocar.titulo}</p>
                    <button onClick={() => setTrocar(null)} className="ml-auto text-xs text-gray-500">cancelar</button>
                  </div>
                  <p className="text-[11px] text-gray-500 mb-2">Escolha o bloco novo: todas as peças ficam no mesmo lugar e giro, com a especificação do bloco novo. Dá pra desfazer com Cmd+Z.</p>
                  <input autoFocus value={trocarBusca} onChange={e => setTrocarBusca(e.target.value)} placeholder="buscar bloco..." className="text-sm border border-gray-200 rounded-lg px-2 py-1 mb-2" />
                  <div className="overflow-y-auto grid grid-cols-4 md:grid-cols-6 gap-2">
                    {lib.filter(r => r.name.toLowerCase().includes(trocarBusca.toLowerCase())).map(r => (
                      <button key={r.id} onClick={() => substituirItem(r)} className="border border-gray-200 rounded-lg p-1.5 hover:border-brand-400 hover:bg-brand-50 text-center">
                        <div className="flex justify-center"><BlockThumb b={r.data} size={72} /></div>
                        <p className="text-[10px] text-gray-700 mt-1 line-clamp-2 leading-tight">{r.name}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {libModal && (
              <div data-nozoom className="fixed inset-0 z-[70] p-6 flex items-center justify-center bg-black/40" onClick={() => setLibModal(false)}>
                <div className="w-full max-w-5xl max-h-full flex flex-col bg-white rounded-xl shadow-2xl p-4" onClick={e => e.stopPropagation()} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setLibModal(false) }}>
                  <div className="flex items-center gap-3 mb-3">
                    <p className="text-sm font-bold text-navy">Biblioteca Luknos ({lib.length})</p>
                    <input autoFocus value={libModalBusca} onChange={e => setLibModalBusca(e.target.value)} placeholder="buscar bloco..." className="flex-1 text-sm border border-gray-200 rounded-lg px-2 py-1" />
                    <button onClick={() => setLibModal(false)} className="text-xs text-gray-500">fechar</button>
                  </div>
                  <div className="overflow-y-auto space-y-3">
                    {groups.filter(([k, rows]) => (k + rows.map(r => r.name).join(' ')).toLowerCase().includes(libModalBusca.toLowerCase())).map(([key, rows]) => (
                      <div key={key}>
                        {rows.length > 1 && <p className="text-[11px] font-semibold text-gray-500 mb-1">{key} — {rows.length} estados</p>}
                        <div className="grid grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
                          {rows.map(r => (
                            <button key={r.id} onClick={() => { startPlace(r.data); setLibModal(false) }} title="Colocar no desenho" className="border border-gray-200 rounded-lg p-1.5 hover:border-brand-400 hover:bg-brand-50 text-center">
                              <div className="flex justify-center"><BlockThumb b={r.data} size={84} /></div>
                              <p className="text-[10px] text-gray-700 mt-1 line-clamp-2 leading-tight">{r.name}</p>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
            <div className="sticky top-0 z-10 bg-white/95 backdrop-blur flex gap-1 p-1 rounded-xl border border-gray-200">
              {([['projeto', 'Projeto'], ['ambientes', `Ambientes (${rooms.length})`], ['original', 'Desenho original']] as const).map(([k, t]) => (
                <button key={k} onClick={() => setAba(k)} className={cn('flex-1 text-[11px] font-semibold rounded-lg py-1.5', aba === k ? 'bg-brand-600 text-white' : 'text-gray-500 hover:bg-gray-50')}>{t}</button>
              ))}
            </div>
            {aba === 'projeto' && (<>
            <section className="border border-gray-200 rounded-xl bg-white p-3">
              <p className="text-xs font-bold text-gray-500 uppercase mb-1 flex items-center gap-1"><Tag className="w-3.5 h-3.5" /> Itens do projeto ({items.reduce((a, i) => a + i.qty, 0)})</p>
              {items.length === 0 && <p className="text-xs text-gray-400">Blocos da biblioteca, perfis, fitas e fontes que você colocar aparecem aqui, somados por especificação.</p>}
              {items.length > 0 && (
                <div className="flex gap-1 mb-1.5">
                  {([[false, 'Somados'], [true, 'Por ambiente']] as const).map(([v, t]) => <button key={t} type="button" onClick={() => setPorSala(v)} className={cn('text-[11px] rounded-full border px-2.5 py-0.5', porSala === v ? 'bg-brand-600 border-brand-600 text-white' : 'border-gray-200 text-gray-500')}>{t}</button>)}
                </div>
              )}
              {porSala && <CadItensPorAmbiente items={items} miniatura={i => <ItemThumb it={i} lib={i.kind === 'bloco' ? libDefs.current.get(i.block ?? '') : undefined} />} onVer={verItens} onEditar={editarItens} onTirar={tirarDoAmbiente} />}
              <div className={cn('max-h-60 overflow-y-auto divide-y divide-gray-100', porSala && 'hidden')}>
                {items.map(i => (
                  <div key={i.key} className="flex items-center gap-2 py-1">
                    <ItemThumb it={i} lib={i.kind === 'bloco' ? libDefs.current.get(i.block ?? '') : undefined} />
                    <button onClick={() => setSel(i.keys)} title="Selecionar no desenho" className="flex-1 min-w-0 text-left">
                      <span className="block text-xs font-medium text-gray-800 truncate">{describe(i)}</span>
                      <span className="block text-[10px] text-gray-400 truncate">{[i.mounting, i.power, i.light].filter(Boolean).join(' · ') || 'sem especificações'}</span>
                    </button>
                    <b className="text-xs text-gray-800 whitespace-nowrap">{qtyLabel(i)}</b>
                    {i.kind !== 'fonte' && !(i.keys[0][0] === 'c' && estanteDe(i.keys[0]) !== null) && <button onClick={() => repetirItem(i)} title="Colocar mais um, com as mesmas especificações" className="shrink-0 w-6 h-6 flex items-center justify-center rounded-md bg-brand-600 text-white hover:bg-brand-700"><Plus className="w-3.5 h-3.5" /></button>}
                    {i.kind === 'bloco' && <button onClick={() => { setTrocarBusca(''); setTrocar({ keys: i.keys, titulo: describe(i) }) }} title="Trocar todos por outro bloco da biblioteca" className="shrink-0 w-6 h-6 flex items-center justify-center rounded-md border border-brand-300 text-brand-700 text-xs hover:bg-brand-50">⇄</button>}
                    <button onClick={() => { const est = i.keys[0][0] === 'c' ? estanteDe(i.keys[0]) : null; if (est !== null) setEstanteModal(est); else if (i.kind === 'trilho' || i.kind === 'peca') { setTool('select'); setSel([i.keys[0]]); setTrilhoEsp(i.kind === 'peca' ? (i.block as TrilhoTipo) : 'trilho'); setTimeout(() => document.getElementById('painel-trilho')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60) } else openSpecs(i.keys) }} className="text-[10px] text-brand-600 underline">editar</button>
                  </div>
                ))}
              </div>
              {prontos.length > 0 && (
                <div className="mt-2 border-t border-gray-100 pt-1">
                  <p className="text-[10px] font-semibold text-gray-500">Prontos pra colocar (trazidos de outro desenho)</p>
                  <div className="max-h-60 overflow-y-auto divide-y divide-gray-100">
                    {prontos.map(m => (
                      <div key={m.key} className="flex items-center gap-2 py-1">
                        <span className="w-3 h-3 rounded-sm border border-gray-300 shrink-0" style={{ background: m.spec.color || m.stroke || 'transparent' }} />
                        <span className="flex-1 min-w-0">
                          <span className="block text-xs font-medium text-gray-800 truncate" title={m.nome}>{m.nome}</span>
                          <span className="block text-[10px] text-gray-400 truncate">{[m.spec.mounting, m.kind === 'bloco' ? m.spec.power : m.wm ? `${String(m.wm).replace('.', ',')} W/m` : '', m.spec.light].filter(Boolean).join(' · ') || 'sem especificações'}</span>
                        </span>
                        <button onClick={() => usarPronto(m)} title="Colocar na planta" className="shrink-0 w-6 h-6 flex items-center justify-center rounded-md bg-brand-600 text-white hover:bg-brand-700"><Plus className="w-3.5 h-3.5" /></button>
                        <button onClick={() => commit({ ...ed, modelos: (ed.modelos ?? []).filter(x => x.key !== m.key) })} title="Tirar da lista" className="text-gray-300 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <button onClick={abrirTrazer} className="w-full mt-2 text-xs font-medium border border-brand-400 text-brand-600 rounded-lg py-1.5 hover:bg-brand-50">Trazer itens de outro desenho</button>
              {trazer && (
                <div data-nozoom className="fixed inset-0 z-[70] p-3 flex items-center justify-center bg-black/40" onClick={() => setTrazer(null)}>
                  <div className="w-96 max-h-full overflow-y-auto bg-white rounded-xl shadow-2xl p-4 space-y-3" onClick={e => e.stopPropagation()} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setTrazer(null) }}>
                    <p className="text-sm font-bold text-navy">Trazer itens de outro desenho</p>
                    <p className="text-[11px] text-gray-500">Vêm os modelos com nome, instalação, potência, cor, tamanho e giro. As posições na planta não vêm.</p>
                    <select autoFocus value={trazer.origem ?? ''} onChange={e => escolherOrigem(e.target.value)} className="w-full text-sm border border-gray-200 rounded px-2 py-1 bg-white text-gray-800">
                      <option value="">{drawings === null ? 'Carregando desenhos...' : 'Escolha o desenho de origem'}</option>
                      {(drawings ?? []).filter(d => d.id !== drawing?.id).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                    {trazer.carregando && <p className="text-xs text-gray-400 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Lendo os itens...</p>}
                    {trazer.erro && <p className="text-xs text-red-600">{trazer.erro}</p>}
                    {trazer.itens && !trazer.erro && trazer.itens.length === 0 && <p className="text-xs text-gray-400">Nada novo: esse desenho não tem itens que já não estejam aqui.</p>}
                    {!!trazer.itens?.length && (
                      <div className="max-h-64 overflow-y-auto border border-gray-100 rounded-lg divide-y divide-gray-100">
                        {trazer.itens.map(m => (
                          <label key={m.key} className="flex items-center gap-2 px-2 py-1.5 cursor-pointer hover:bg-gray-50">
                            <input type="checkbox" checked={trazer.marcados.includes(m.key)} onChange={e => setTrazer({ ...trazer, marcados: e.target.checked ? [...trazer.marcados, m.key] : trazer.marcados.filter(k => k !== m.key) })} />
                            <span className="w-3 h-3 rounded-sm border border-gray-300 shrink-0" style={{ background: m.spec.color || m.stroke || 'transparent' }} />
                            <span className="flex-1 min-w-0">
                              <span className="block text-xs font-medium text-gray-800 truncate">{m.nome}</span>
                              <span className="block text-[10px] text-gray-400 truncate">{[m.spec.mounting, m.kind === 'bloco' ? m.spec.power : m.wm ? `${String(m.wm).replace('.', ',')} W/m` : '', m.spec.light, m.spec.tapeModel].filter(Boolean).join(' · ') || 'sem especificações'}</span>
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button onClick={confirmarTrazer} disabled={!trazer.marcados.length} className="flex-1 text-xs font-medium bg-brand-600 text-white rounded-lg py-2 disabled:opacity-40">Trazer {trazer.marcados.length || ''} {trazer.marcados.length === 1 ? 'item' : 'itens'}</button>
                      <button onClick={() => setTrazer(null)} className="text-xs text-gray-500 px-3">Cancelar</button>
                    </div>
                  </div>
                </div>
              )}
              {legendShape ? (
                <div className="flex items-center gap-2 mt-2 text-[11px] text-gray-600">
                  <span className="flex-1">Legenda na planta</span>
                  <button onClick={() => patchShape(legendShape.id, x => ({ ...x, h: (x.h ?? 0.2) / 1.25 }))} className="border border-gray-200 rounded px-2" title="Diminuir">A−</button>
                  <button onClick={() => patchShape(legendShape.id, x => ({ ...x, h: (x.h ?? 0.2) * 1.25 }))} className="border border-gray-200 rounded px-2" title="Aumentar">A+</button>
                  <button onClick={() => setSel(['s' + legendShape.id])} className="text-brand-600 underline">selecionar</button>
                  <button onClick={() => { commit(deleteKeys(ed, ['s' + legendShape.id])); setSel([]) }} className="text-gray-400 hover:text-red-500 underline">remover</button>
                </div>
              ) : (
                <button onClick={insertLegend} disabled={!items.length} className="w-full mt-2 flex items-center justify-center gap-1.5 text-xs font-medium bg-brand-600 text-white rounded-lg py-1.5 disabled:opacity-40"><Table className="w-3.5 h-3.5" /> Inserir legenda na planta</button>
              )}
            </section>

            <section className="border border-gray-200 rounded-xl bg-white p-3">
              <div className="flex items-center gap-1 mb-1">
                <p className="text-xs font-bold text-gray-500 uppercase flex items-center gap-1"><Boxes className="w-3.5 h-3.5" /> Biblioteca Luknos ({lib.length})</p>
                <button onClick={() => setLibModal(true)} className="ml-auto text-[10px] text-brand-600 underline">ver todos</button>
                <label className="ml-2 text-[10px] text-brand-600 underline cursor-pointer">
                  importar arquivo
                  <input type="file" accept=".dwg,.dxf" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) onLibFile(f); e.target.value = '' }} />
                </label>
              </div>
              <p className="text-[10px] text-gray-400 mb-1">Seus blocos padrão, em qualquer desenho que você abrir. Clique num bloco e depois no desenho pra colocar (Esc termina).</p>
              {libMsg && <p className="text-[11px] text-amber-700 bg-amber-50 rounded px-2 py-1 mb-1">{libMsg}</p>}
              {cand && (
                <div className="border border-sky-200 bg-sky-50/50 rounded-lg p-2 mb-2">
                  <p className="text-[11px] font-medium text-sky-800 mb-1">{cand.length} bloco(s) encontrados no arquivo — marque o que entra na biblioteca:</p>
                  <div className="flex gap-2 text-[10px] mb-1">
                    <button onClick={() => setCandSel(new Set(cand.map(b => b.name)))} className="text-brand-600 underline">todos</button>
                    <button onClick={() => setCandSel(new Set())} className="text-brand-600 underline">nenhum</button>
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-0.5">
                    {cand.map(b => (
                      <div key={b.name} className="flex items-center gap-1.5 text-xs">
                        <input type="checkbox" checked={candSel.has(b.name)} onChange={() => setCandSel(prev => { const n = new Set(prev); if (n.has(b.name)) n.delete(b.name); else n.add(b.name); return n })} />
                        <button onClick={() => startPlace(b)} title="Colocar no desenho (pra testar)" className="shrink-0"><BlockThumb b={b} /></button>
                        <span className="truncate flex-1">{b.name}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2 mt-2">
                    <button onClick={saveCand} disabled={libBusy || candSel.size === 0} className="flex-1 text-xs font-medium bg-brand-600 text-white rounded-lg py-1.5 disabled:opacity-40">{libBusy ? 'Salvando...' : `Salvar ${candSel.size} na biblioteca`}</button>
                    <button onClick={() => setCand(null)} className="text-xs text-gray-500 px-2">cancelar</button>
                  </div>
                </div>
              )}
              {lib.length > 6 && <input value={libFilter} onChange={e => setLibFilter(e.target.value)} placeholder="buscar bloco..." className="w-full text-[11px] border border-gray-200 rounded px-1.5 py-0.5 mb-1" />}
              {lib.length === 0 && !cand && <p className="text-xs text-gray-400">Ainda vazia. Use "importar arquivo" com o seu DWG/DXF de blocos padrão.</p>}
              <div className="max-h-72 overflow-y-auto grid grid-cols-3 gap-1.5">
                {groups.filter(([k, rows]) => (k + rows.map(r => r.name).join(' ')).toLowerCase().includes(libFilter.toLowerCase())).map(([key, rows]) => (
                  <div key={key} className={cn('relative group border rounded-lg p-1 text-center cursor-pointer hover:border-brand-400', rows.some(r => placing?.name === r.name) && tool === 'inserir' ? 'border-brand-500 bg-brand-50' : 'border-gray-200', openFam === key && 'col-span-3')}
                    onClick={() => (rows.length > 1 ? setOpenFam(openFam === key ? null : key) : startPlace(rows[0].data))} title={key}>
                    {openFam === key ? (
                      <div onClick={ev => ev.stopPropagation()} className="text-left">
                        <p className="text-[11px] font-semibold text-gray-700 mb-1">{key} — {rows.length} estados <button onClick={() => setOpenFam(null)} className="text-gray-400 font-normal ml-1">fechar</button></p>
                        {rows.map(r => (
                          <div key={r.id} className="flex items-center gap-1.5 text-xs py-0.5">
                            <button onClick={() => startPlace(r.data)} title="Colocar no desenho"><BlockThumb b={r.data} /></button>
                            <span className="flex-1 truncate">{r.name}</span>
                            <button onClick={() => renameFamily(r)} className="text-[10px] text-brand-600 underline">família</button>
                            <button onClick={() => removeLib(r.id, r.name)} className="text-gray-300 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-center"><BlockThumb b={rows[0].data} /></div>
                        <p className="text-[10px] text-gray-600 truncate mt-0.5">{key}</p>
                        {rows.length > 1 && <span className="absolute top-0.5 left-0.5 text-[9px] bg-brand-600 text-white rounded px-1">{rows.length} estados</span>}
                        {rows.length === 1 && (
                          <>
                            <button onClick={ev => { ev.stopPropagation(); removeLib(rows[0].id, rows[0].name) }} className="absolute top-0.5 right-0.5 hidden group-hover:block text-gray-300 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
                            <button onClick={ev => { ev.stopPropagation(); renameFamily(rows[0]) }} className="absolute top-0.5 left-0.5 hidden group-hover:block text-[9px] text-brand-600 underline bg-white/80 rounded px-0.5">família</button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                ))}
              </div>
            </section>
            </>)}
            {aba === 'ambientes' && calcRoom && model && (() => {
              const pr = calcPar, r = calcRes && { ...calcRes, m: rad ? rad.m : calcRes.m, eInd: rad ? rad.m.em - rad.emDireta : calcRes.eInd }, setP = (patch: Partial<CalcAmb>) => patchShape(calcRoom.id, x => ({ ...x, calc: { ...CALC_PADRAO, ...(x.calc ?? {}), ...patch } }))
              const camp = (rot: string, chave: keyof CalcAmb, un: string, passo?: string) => (
                <label key={`${chave}:${pr[chave]}`} className="flex flex-col text-[10px] text-gray-500">{rot}
                  <span className="flex items-center gap-1"><input defaultValue={String(pr[chave]).replace('.', ',')} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                    onBlur={e => { const n = num(e.target.value, NaN); if (!isNaN(n) && n >= 0 && n !== pr[chave]) setP({ [chave]: n }) }} className="w-full text-xs border border-gray-200 rounded px-1.5 py-0.5 bg-white text-gray-800" />{un && <span>{un}</span>}</span>
                </label>
              )
              const refl = (rot: string, chave: 'rt' | 'rp' | 'rpiso') => (
                <label key={chave} className="flex flex-col text-[10px] text-gray-500">{rot}
                  <select value={REFLETANCIAS.find(([, v]) => v === pr[chave])?.[1] ?? 'o'} onChange={e => { if (e.target.value !== 'o') setP({ [chave]: Number(e.target.value) }) }} className="text-xs border border-gray-200 rounded px-1 py-0.5 bg-white text-gray-800">
                    {REFLETANCIAS.map(([n, v]) => <option key={n} value={v}>{n} ({String(v).replace('.', ',')})</option>)}
                    {!REFLETANCIAS.some(([, v]) => v === pr[chave]) && <option value="o">ρ {String(pr[chave]).replace('.', ',')}</option>}
                  </select>
                </label>
              )
              const f1 = (n: number, d = 0) => n.toFixed(d).replace('.', ',')
              const areaAtual = calcRoom.areas?.find(a => a.id === areaSel) ?? null
              return (
                <section className="border border-amber-300 bg-amber-50/40 rounded-xl p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-amber-800 uppercase flex-1">Cálculo de luz — {calcRoom.text}</p>
                    <label className="flex items-center gap-1 text-[10px] text-gray-600"><input type="checkbox" checked={mapaLux} onChange={e => setMapaLux(e.target.checked)} /> mapa</label>
                    <button onClick={() => setCalcId(null)} className="text-[11px] text-gray-500 underline">fechar</button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 border-b border-amber-200 pb-1.5">
                    {[{ id: null as number | null, nome: 'Geral' }, ...(calcRoom.areas ?? [])].map(a => (
                      <button key={a.id ?? 'geral'} onClick={() => setAreaSel(a.id)} className={cn('text-[11px] rounded-lg px-2.5 py-1 border', (areaAtual?.id ?? null) === a.id ? 'bg-amber-600 border-amber-600 text-white font-semibold' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50')}>{a.nome}</button>
                    ))}
                    <button onClick={() => { setTool('areacalc'); setAviso(null) }} title="Medir uma área específica" className="text-sm leading-none rounded-lg px-2 py-1 border border-dashed border-amber-500 text-amber-700 bg-white hover:bg-amber-50">+</button>
                    <Dica>Clique no + e arraste um retângulo sobre a bancada, a mesa ou o espelho. Cada área vira uma aba com a sua meta e a sua altura, e fica salva no ambiente.</Dica>
                  </div>
                  {areaAtual && (() => {
                    const i = (calcRoom.areas ?? []).findIndex(a => a.id === areaAtual.id), m = areasRes[i]
                    const mudar = (d: Partial<typeof areaAtual>) => patchShape(calcRoom.id, x => ({ ...x, areas: (x.areas ?? []).map(a => (a.id === areaAtual.id ? { ...a, ...d } : a)) }))
                    const campo = (rot: string, valor: string, un: string, gravar: (v: string) => void) => (
                      <label key={`${areaAtual.id}:${rot}:${valor}`} className="flex flex-col text-[10px] text-gray-500">{rot}
                        <span className="flex items-center gap-1"><input defaultValue={valor} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} onBlur={e => { if (e.target.value !== valor) gravar(e.target.value) }} className="w-full text-xs border border-gray-200 rounded px-1.5 py-0.5 bg-white text-gray-800" />{un && <span>{un}</span>}</span>
                      </label>
                    )
                    const nivel = !m ? null : m.em < areaAtual.meta * 0.9 ? 'falta' : m.em > areaAtual.meta * 1.5 ? 'sobra' : 'ok'
                    return (
                      <div className="space-y-2">
                        {campo('Nome da área', areaAtual.nome, '', v => { if (v.trim()) mudar({ nome: v.trim() }) })}
                        <div className="grid grid-cols-2 gap-1.5">
                          {campo('Meta', String(areaAtual.meta), 'lx', v => { const n = num(v, NaN); if (n > 0) mudar({ meta: n }) })}
                          {campo('Altura onde mede', String(areaAtual.plano).replace('.', ','), 'm', v => { const n = num(v, NaN); if (n >= 0) mudar({ plano: n }) })}
                        </div>
                        {m && (<>
                          <div className="grid grid-cols-2 gap-1 text-center">
                            {([['Média na área', f1(m.em) + ' lx'], ['Uniformidade (U0)', f1(m.u0, 2)], ['Mínimo', f1(m.emin) + ' lx'], ['Máximo', f1(m.emax) + ' lx']] as const).map(([k, v]) => (
                              <div key={k} className="bg-white border border-gray-200 rounded-lg py-1"><p className="text-[9px] text-gray-400">{k}</p><p className="text-xs font-bold text-gray-800">{v}</p></div>
                            ))}
                          </div>
                          <p className={cn('text-[11px] rounded px-2 py-1', nivel === 'falta' ? 'bg-red-50 text-red-700' : nivel === 'sobra' ? 'bg-amber-100 text-amber-900' : 'bg-green-50 text-green-700')}>
                            {nivel === 'falta' ? `Falta luz aqui: chegam ${Math.round(m.em)} lx e a meta é ${areaAtual.meta} lx.` : nivel === 'sobra' ? `Sobra luz aqui: chegam ${Math.round(m.em)} lx para uma meta de ${areaAtual.meta} lx.` : `Luz adequada: chegam ${Math.round(m.em)} lx (meta ${areaAtual.meta} lx).`}
                          </p>
                        </>)}
                        <button onClick={() => { patchShape(calcRoom.id, x => ({ ...x, areas: (x.areas ?? []).filter(a => a.id !== areaAtual.id) })); setAreaSel(null) }} className="text-[11px] text-red-600 hover:underline">Excluir esta área</button>
                      </div>
                    )
                  })()}
                  {!areaAtual && (<>
                  <button onClick={() => { setAbrirId(calcRoom.id); setTool('abrir') }} className="w-full text-[11px] font-medium border border-sky-300 text-sky-800 bg-white rounded-lg py-1 hover:bg-sky-50">Paredes integradas{calcRoom.abertas?.length ? ` (${calcRoom.abertas.length})` : ''}</button>
                  <div className="grid grid-cols-3 gap-1.5">
                    {camp('Meta', 'meta', 'lx')}{camp('U0 mínimo', 'u0', '')}{camp('Manutenção', 'fm', '')}
                    {camp('Pé-direito', 'pd', 'm')}{camp('Plano útil', 'plano', 'm')}{camp('Borda fora', 'borda', 'm')}
                    {refl('Teto', 'rt')}{refl('Paredes', 'rp')}{refl('Piso', 'rpiso')}
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={rodarRad} disabled={radBusy || !calcRes} className="flex-1 text-xs font-semibold bg-amber-600 text-white rounded-lg py-1.5 disabled:opacity-50">{radBusy ? 'Calculando...' : rad ? 'Recalcular com radiosidade' : 'Calcular com radiosidade (preciso)'}</button>
                    {rad && <label className="flex items-center gap-1 text-[10px] text-gray-600"><input type="checkbox" checked={verTeto} onChange={e => setVerTeto(e.target.checked)} /> ver teto</label>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {rad && <button onClick={() => setParedeModal(true)} className="text-[11px] font-medium border border-amber-400 text-amber-800 bg-white rounded-lg px-2 py-1 hover:bg-amber-50">Parede e facho</button>}
                    <button onClick={guardarAlt} disabled={!calcRes} className="text-[11px] font-medium border border-gray-300 bg-white rounded-lg px-2 py-1 hover:bg-gray-50 disabled:opacity-50">Guardar como alternativa</button>
                    {altsDaSala.length > 0 && <button onClick={() => setComparaModal(true)} className="text-[11px] font-medium border border-gray-300 bg-white rounded-lg px-2 py-1 hover:bg-gray-50">Comparar ({altsDaSala.length})</button>}
                    {calcRes && <button onClick={() => { const r = rad; baixarRelatorio({ id: 0, rotulo: 'Atual', roomId: calcRoom.id, ambiente: calcRoom.text ?? 'Ambiente', modo: r ? 'radiosidade' : 'rápido', m: r ? r.m : calcRes.m, cells: r ? r.piso : calcRes.visual, passo: r ? r.passo : calcRes.passoVisual, poly: calcRes.fontes.poly, par: { ...calcPar }, indPct: r && r.m.em ? Math.round(((r.m.em - r.emDireta) / r.m.em) * 100) : null }, null, fileName ?? 'desenho') }} className="text-[11px] font-medium border border-gray-300 bg-white rounded-lg px-2 py-1 hover:bg-gray-50">Relatório PDF</button>}
                  </div>
                  {paredeModal && rad && calcRes && <CadParedeModal rad={rad} par={calcPar} fontes={calcRes.fontes.pontos} parede={paredeIdx} onParede={setParedeIdx} onClose={() => setParedeModal(false)} onAim={aplicarAim} />}
                  {comparaModal && altsDaSala.length > 0 && <CadComparaModal alts={altsDaSala} onRemover={id => setAlts(a => a.filter(x => x.id !== id))} onClose={() => setComparaModal(false)} nomeArquivo={fileName ?? 'desenho'} />}
                  {!rad && <p className="text-[10px] text-gray-500">Agora: cálculo rápido (reflexão média). A radiosidade troca luz entre piso, paredes e teto e considera a aba da sanca.</p>}
                  {rad && (
                    <div className="bg-white border border-amber-200 rounded-lg p-2 space-y-0.5 text-[11px] text-gray-700">
                      <p className="font-semibold text-amber-800">Radiosidade — {rad.patches.length} trechos, {rad.iter} iterações, {radRes!.ms} ms{radRes && ed ? '' : ''}</p>
                      <p>Luz refletida/indireta no plano útil: <b>{rad.m.em ? Math.round(((rad.m.em - rad.emDireta) / rad.m.em) * 100) : 0}%</b> do Em (direta {Math.round(rad.emDireta)} lx).</p>
                      <p>Luminância média: teto <b>{rad.luminanciaTeto.toFixed(1).replace('.', ',')}</b> · paredes <b>{rad.luminanciaParedes.toFixed(1).replace('.', ',')}</b> cd/m²</p>
                      {rad.olhos > 0 && <p className={rad.fitaVista.length ? 'text-red-700' : 'text-green-700'}>Fita da sanca {rad.fitaVista.length ? `aparece de ${Math.round((rad.fitaVista.length / rad.olhos) * 100)}% dos pontos do olhar (pontos vermelhos = sentado, laranja = em pé)` : 'escondida de todos os pontos (sentado 1,10 m e em pé 1,60 m)'}.</p>}
                      <p className="text-[10px] text-gray-400">Se mudar luminárias ou o desenho, clique em recalcular.</p>
                    </div>
                  )}
                  {r && (<>
                    <div className="grid grid-cols-3 gap-1 text-center">
                      {([['Em', f1(r.m.em) + ' lx'], ['Emin', f1(r.m.emin) + ' lx'], ['Emax', f1(r.m.emax) + ' lx'], ['U0', f1(r.m.u0, 2)], ['g2', f1(r.m.g2, 2)], ['W/m²', f1(r.m.wm2, 1)]] as const).map(([k, v]) => (
                        <div key={k} className="bg-white border border-gray-200 rounded-lg py-1"><p className="text-[9px] text-gray-400">{k}</p><p className="text-xs font-bold text-gray-800">{v}</p></div>
                      ))}
                    </div>
                    <p className="text-[10px] text-gray-500">{r.pontos} luminária(s) e {r.lineares} trecho(s) de fita/perfil com facho preenchido · {f1(r.m.area, 1)} m² · luz refletida média: {f1(r.eInd)} lx{r.m.watts ? ` · eficácia ${f1(r.m.eficacia, 1)} lx·m²/W` : ''}</p>
                    {(() => {
                      const fitas = ed.shapes.filter(x => isTape(x) && sel.includes('s' + x.id))
                      const todas = ed.shapes.filter(x => isTape(x))
                      const sem = todas.filter(x => !x.spec?.luzLin).length
                      return (
                        <details className="border border-amber-200 rounded-lg bg-amber-50/60 p-2" open={r.lineares === 0 && todas.length > 0}>
                          <summary className="text-[11px] font-bold text-amber-800 cursor-pointer">Efeito de luz das fitas e perfis {sem > 0 ? `(${sem} de ${todas.length} sem efeito definido)` : ''}</summary>
                          {fitas.length === 0
                            ? <p className="text-[11px] text-gray-600 mt-1">Selecione no desenho as fitas e perfis (clique, ou Shift+clique em vários, ou arraste uma caixa) e os campos aparecem aqui. Vale para todos os selecionados.</p>
                            : <div className="mt-1.5"><p className="text-[10px] text-gray-500 mb-1">{fitas.length} selecionado(s)</p>
                              <LuzLinearFields perfil={fitas.every(x => x.kind === 'perfil')} id={fitas.map(x => x.id).join(',')} ll={fitas[0].spec?.luzLin} wm={fitas[0].wm}
                                onChange={v => { const ids = new Set(fitas.map(x => x.id)); const e0 = edRef.current; commit({ ...e0, shapes: e0.shapes.map(x => (ids.has(x.id) ? { ...x, spec: { ...specOfShape(x), luzLin: v } } : x)) }) }} /></div>}
                        </details>
                      )
                    })()}
                    <div className="space-y-1">
                      {diagnostico(r.m, pr).map((d, i) => (
                        <p key={i} className={cn('text-[11px] rounded px-2 py-1', d.nivel === 'erro' ? 'bg-red-50 text-red-700' : d.nivel === 'aviso' ? 'bg-amber-100 text-amber-900' : 'bg-green-50 text-green-700')}>{d.texto}</p>
                      ))}
                    </div>
                    <div className="flex items-center gap-1 text-[9px] text-gray-500"><span className="w-3 h-3 rounded-sm" style={{ background: corFalsa(pr.meta * 0.25, pr.meta) }} /> abaixo de 50% da meta <span className="w-3 h-3 rounded-sm ml-1" style={{ background: corFalsa(pr.meta, pr.meta) }} /> na faixa <span className="w-3 h-3 rounded-sm ml-1" style={{ background: corFalsa(pr.meta * 2.5, pr.meta) }} /> acima de 150%</div>
                  </>)}
                  <p className="text-[10px] text-gray-400">Luz direta pelo IES/fluxo + refletida média, vezes a manutenção. Sem móveis, luz natural nem reflexão entre superfícies (aproximada). Ferramenta de decisão; o laudo final continua no DIALux.</p>
                  </>)}
                </section>
              )
            })()}
            {aba === 'ambientes' && (
            <section className="border border-gray-200 rounded-xl bg-white p-3">
              <div className="flex items-center gap-1 mb-1">
                <p className="text-xs font-bold text-gray-500 uppercase flex items-center gap-1"><Shapes className="w-3.5 h-3.5" /> Ambientes ({rooms.length})</p>
                {rooms.length > 0 && <label className="ml-auto flex items-center gap-1 text-[10px] text-gray-500"><input type="checkbox" checked={verAmbientes} onChange={e => setVerAmbientes(e.target.checked)} /> mostrar</label>}
              </div>
              <div className="flex flex-col gap-1.5 mb-2">
                <button onClick={detectarAmbientes} className="w-full text-xs font-medium bg-brand-600 text-white rounded-lg py-1.5">Detectar ambientes automaticamente</button>
                <div className="flex gap-1.5">
                  <button onClick={() => { setTool('ambiente'); ambClique.current = true }} className={cn('flex-1 text-[11px] border rounded-lg py-1', tool === 'ambiente' && ambClique.current ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-200 hover:bg-gray-50')}>Clicar dentro de um cômodo</button>
                  <button onClick={() => { setTool('ambiente'); ambClique.current = false }} className={cn('flex-1 text-[11px] border rounded-lg py-1', tool === 'ambiente' && !ambClique.current ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-200 hover:bg-gray-50')}>Desenhar contorno</button>
                </div>
                <p className="text-[10px] text-gray-400">A detecção usa as paredes das camadas visíveis e os nomes escritos na planta. Se um cômodo não fechar, esconda hachuras de piso e cotas na aba "Desenho original".</p>
              </div>
              <div className="max-h-52 overflow-y-auto divide-y divide-gray-100">
                {rooms.map(r => {
                  const dentro = items.map(i => ({ i, n: i.keys.filter(k => roomOfKey.get(k) === r.text).length })).filter(x => x.n > 0)
                  return (
                    <div key={r.id} className={cn('py-1', sel.includes('s' + r.id) && 'bg-sky-50 rounded')}>
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: r.stroke }} />
                        <button onClick={() => setSel(['s' + r.id])} className="flex-1 min-w-0 truncate text-left font-medium text-gray-800">{r.text}</button>
                        <span className="text-[10px] text-gray-400 whitespace-nowrap">{(polyArea(r.pts) * model.unitToMeters ** 2).toFixed(2).replace('.', ',')} m²</span>
                        <button onClick={() => { setCalcId(calcId === r.id ? null : r.id); setMapaLux(true) }} className={cn('text-[10px] underline', calcId === r.id ? 'text-amber-700 font-semibold' : 'text-brand-600')}>calcular luz</button>
                        <button onClick={() => renameRoom(r)} className="text-[10px] text-brand-600 underline">editar</button>
                        <button onClick={() => { setAbrirId(r.id); setTool('abrir'); setSel(['s' + r.id]) }} title="Marcar paredes integradas com outro ambiente" className={cn('text-[10px] underline', tool === 'abrir' && abrirId === r.id ? 'text-sky-700 font-semibold' : 'text-brand-600')}>integrar</button>
                        <button onClick={() => { commit(deleteKeys(ed, ['s' + r.id])); setSel([]) }} title="Apagar ambiente" className="text-gray-300 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
                      </div>
                      {dentro.map(({ i, n }) => <p key={i.key} className="text-[10px] text-gray-500 pl-4.5 ml-3 truncate">{n} × {describe(i)}</p>)}
                    </div>
                  )
                })}
              </div>
            </section>
            )}
            {aba === 'original' && (<>
            <section className="border border-gray-200 rounded-xl bg-white p-3">
              <Dobra k="reg" titulo={`Regiões do desenho (${regioes.length})`} abertos={abertos} setAbertos={setAbertos}>
              <p className="text-[10px] text-gray-400 mb-1">Arquivos CAD guardam planta, cortes e detalhes no mesmo espaço. Clique pra ir até cada um.</p>
              <div className="space-y-0.5 max-h-32 overflow-y-auto">
                {regioes.slice(0, 12).map((r, i) => (
                  <button key={i} onClick={() => fit(i)} className="w-full flex justify-between text-xs rounded px-1.5 py-0.5 text-left hover:bg-gray-50 text-gray-700">
                    <span>Região {i + 1} · {((r.x1 - r.x0) * model.unitToMeters).toFixed(0)}×{((r.y1 - r.y0) * model.unitToMeters).toFixed(0)} m</span><b className="ml-2">{r.n.toLocaleString('pt-BR')}</b>
                  </button>
                ))}
              </div>
            </Dobra></section>

            <section className="border border-gray-200 rounded-xl bg-white p-3">
              <Dobra k="blo" titulo={`Blocos no desenho (${blocos.reduce((s, b) => s + b[1], 0)})`} abertos={abertos} setAbertos={setAbertos}>
              <p className="text-[10px] text-gray-400 mb-1">Cada bloco é um símbolo repetido (luminária, seta...). Clique pra ir até um; clique de novo pra ir pro próximo.</p>
              <div className="space-y-0.5 max-h-52 overflow-y-auto">
                {blocos.map(([nome, n]) => (
                  <button key={nome} onClick={() => { if (selBlock === nome) { irParaBloco(nome, true) } else { setSelBlock(nome); irParaBloco(nome) } }}
                    className={cn('w-full flex justify-between text-xs rounded px-1.5 py-0.5 text-left', selBlock === nome ? 'bg-fuchsia-100 text-fuchsia-800' : 'hover:bg-gray-50 text-gray-700')}>
                    <span className="truncate">{nome}</span><b className="ml-2">{n}</b>
                  </button>
                ))}
              </div>
            </Dobra></section>

            <section className="border border-gray-200 rounded-xl bg-white p-3">
              <Dobra k="cam" titulo={`Camadas (${model.layers.length})`} abertos={abertos} setAbertos={setAbertos}>
              <div className="flex gap-1 mb-1">
                <button onClick={() => setLayerVis(model.layers.map(() => true))} className="text-[10px] text-brand-600 underline">todas</button>
                <button onClick={() => setLayerVis(model.layers.map(() => false))} className="text-[10px] text-brand-600 underline">nenhuma</button>
                <input value={layerFilter} onChange={e => setLayerFilter(e.target.value)} placeholder="filtrar..." className="ml-auto w-24 text-[11px] border border-gray-200 rounded px-1.5 py-0.5" />
              </div>
              <div className="max-h-64 overflow-y-auto">
                {model.layers.map((l, i) => ({ l, i })).filter(({ l }) => l.segs + l.texts > 0 && l.name.toLowerCase().includes(layerFilter.toLowerCase())).map(({ l, i }) => (
                  <label key={i} className="flex items-center gap-1.5 text-xs py-0.5 cursor-pointer hover:bg-gray-50 rounded px-1">
                    <input type="checkbox" checked={!!layerVis[i]} onChange={() => setLayerVis(v => v.map((x, k) => k === i ? !x : x))} />
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: cor(l.color) }} />
                    <span className={cn('truncate flex-1', !layerVis[i] && 'text-gray-400')}>{l.name}</span>
                    <span className="text-[10px] text-gray-400">{l.segs + l.texts}</span>
                  </label>
                ))}
              </div>
            </Dobra></section>
            </>)}
          </div>
        </div>
      )}
    </div>
  )
}

// Miniatura de um bloco da biblioteca (fundo escuro, igual ao desenho)
function BlockThumb({ b, size = 48, tint }: { b: LibBlock; size?: number; tint?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current; if (!cv) return
    const dpr = window.devicePixelRatio || 1, S = size
    cv.width = S * dpr; cv.height = S * dpr
    const ctx = cv.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = BG; ctx.fillRect(0, 0, S, S)
    const [x0, y0, x1, y1] = b.bbox
    const w = Math.max(1e-6, x1 - x0), h = Math.max(1e-6, y1 - y0)
    const k = (S - 8) / Math.max(w, h)
    const P = (x: number, y: number): [number, number] => [(x - x0) * k + (S - w * k) / 2, S - ((y - y0) * k + (S - h * k) / 2)]
    for (const f of b.fills) {
      ctx.beginPath()
      for (const r of f.rings) { for (let i = 0; i < r.length; i += 2) { const [x, y] = P(r[i], r[i + 1]); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) } ctx.closePath() }
      // mesma regra da planta: a cor escolhida pinta o corpo; o preenchimento opaco da "luz" fica original
      let fc = cor(b.cols[f.c] ?? '#e5e7eb')
      if (tint && (f.a < 1 || b.segC.some(c => cor(b.cols[c] ?? '#e5e7eb') === fc))) fc = tint
      ctx.globalAlpha = f.a; ctx.fillStyle = fc; ctx.fill('evenodd'); ctx.globalAlpha = 1
    }
    const by = new Map<number, number[]>()
    for (let i = 0; i < b.segC.length; i++) { const a = by.get(b.segC[i]); if (a) a.push(i); else by.set(b.segC[i], [i]) }
    ctx.lineWidth = 1
    by.forEach((idx, c) => {
      ctx.strokeStyle = tint || cor(b.cols[c] ?? '#e5e7eb'); ctx.beginPath()
      for (const i of idx) { const [a, bb] = P(b.segs[i * 4], b.segs[i * 4 + 1]), [c2, d] = P(b.segs[i * 4 + 2], b.segs[i * 4 + 3]); ctx.moveTo(a, bb); ctx.lineTo(c2, d) }
      ctx.stroke()
    })
  }, [b, size, tint])
  return <canvas ref={ref} style={{ width: size, height: size }} className="rounded border border-gray-700" />
}

// Cabeçalho que abre/fecha uma seção (começa fechado)
function Dobra({ k, titulo, abertos, setAbertos, children }: { k: string; titulo: string; abertos: Record<string, boolean>; setAbertos: React.Dispatch<React.SetStateAction<Record<string, boolean>>>; children: React.ReactNode }) {
  const on = !!abertos[k]
  return (
    <>
      <button onClick={() => setAbertos(a => ({ ...a, [k]: !a[k] }))} className="w-full flex items-center justify-between text-xs font-bold text-gray-500 uppercase">
        {titulo}<ChevronDown className={cn('w-3.5 h-3.5 transition-transform', on && 'rotate-180')} />
      </button>
      {on && <div className="mt-1">{children}</div>}
    </>
  )
}

// Símbolo do item na lista (o mesmo desenho da planta, em miniatura)
function ItemThumb({ it, lib }: { it: Item; lib?: LibBlock }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current; if (!cv || lib) return
    const dpr = window.devicePixelRatio || 1, S = 30
    cv.width = S * dpr; cv.height = S * dpr
    const ctx = cv.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = BG; ctx.fillRect(0, 0, S, S)
    const m = S / 2
    if (it.kind === 'perfil') { ctx.globalAlpha = 0.6; ctx.fillStyle = it.color || '#e5e7eb'; ctx.fillRect(3, m - 3, S - 6, 6); ctx.globalAlpha = 1; ctx.strokeStyle = it.color || '#e5e7eb'; ctx.lineWidth = 1.2; ctx.strokeRect(3, m - 3, S - 6, 6) }
    if (it.kind === 'perfil' || it.kind === 'fita') { ctx.strokeStyle = it.kind === 'perfil' ? it.tapeColor ?? '#f43f5e' : it.color || '#f43f5e'; ctx.lineWidth = 2; ctx.setLineDash([7, 5]); ctx.beginPath(); ctx.moveTo(3, m); ctx.lineTo(S - 3, m); ctx.stroke(); ctx.setLineDash([]) }
    if (it.kind === 'fonte') { ctx.strokeStyle = it.color || '#22d3ee'; ctx.lineWidth = 1.5; ctx.lineWidth = 3; ctx.strokeRect(5, m - 8, S - 10, 16); ctx.lineWidth = 0.8; ctx.strokeRect(9, m - 4.5, S - 18, 9); ctx.fillStyle = it.color || '#22d3ee'; ctx.font = `${Math.min(8, (S - 18) * 0.32)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Driver', S / 2, m) }
    if (it.kind === 'trilho' || it.kind === 'peca') { const ty = it.kind === 'peca' && it.block === 'spot' ? 4 : m; ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(3, ty); ctx.lineTo(S - 3, ty); ctx.stroke(); ctx.lineWidth = 1 }
    if (it.kind === 'peca') {
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 1
      if (it.block === 'spot') { const sc = 22 / SPOT_COMP; ctx.strokeStyle = '#e5e7eb'; for (const pl of SPOT_FORMA) { ctx.beginPath(); for (let i = 0; i < pl.length; i += 2) { const X = m + pl[i] * sc, Y = 4 + pl[i + 1] * sc; if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y) } ctx.stroke() } }
      else { const L = it.block === 'difusa' ? 18 : 12; ctx.fillStyle = it.block === 'difusa' ? '#fde68a' : '#f59e0b'; ctx.fillRect(m - L / 2, m - 4, L, 8); ctx.strokeRect(m - L / 2, m - 4, L, 8) }
    }
    if (it.kind === 'bloco') { ctx.strokeStyle = it.color || '#e5e7eb'; ctx.beginPath(); ctx.arc(m, m, 7, 0, Math.PI * 2); ctx.stroke() }
  }, [it, lib])
  if (lib) return <span className="shrink-0"><BlockThumb b={lib} size={30} tint={it.color || undefined} /></span>
  return <canvas ref={ref} style={{ width: 30, height: 30 }} className="shrink-0 rounded border border-gray-700" />
}
