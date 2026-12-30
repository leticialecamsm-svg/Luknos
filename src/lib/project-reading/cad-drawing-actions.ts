'use server'
import { igual, resumoMudancas } from './cad-colab'
import type { PaginaExtra } from './cad-apresentacao'

// Desenhos salvos do laboratório CAD: o arquivo original fica no Storage
// (bucket privado) e as alterações num JSON na tabela. Cada pessoa vê os seus
// e os que foram compartilhados com ela (shared_with: abre e edita; só a dona
// renomeia, apaga e escolhe com quem compartilhar).

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { SavedState } from './cad-state'
import { cadLabAccess } from './cad-access'
import { sendAvisoPush } from '@/lib/crm-push'

const BUCKET = 'cad-drawings'
const MAX_BYTES = 50 * 1024 * 1024

async function requireUserId(): Promise<string | null> {
  const { data: { user } } = await createClient().auth.getUser()
  return user?.id ?? null
}

export interface CadDrawingRow { oculto?: boolean; acesso?: boolean /* posso editar */; pedido?: boolean /* já pedi */; id: string; name: string; file_name: string; size_bytes: number; updated_at: string; mine: boolean; ownerName?: string; shared: number; folder_id: string | null; thumb: string | null }

const meuOuComigo = (userId: string) => `owner.eq.${userId},shared_with.cs.{${userId}}`

// admin vê e edita os desenhos de toda a equipe (renomear, mover e apagar continuam só da dona)
async function ehAdmin(userId: string): Promise<boolean> {
  const { data } = await createAdminClient().from('users').select('role').eq('id', userId).single()
  return data?.role === 'admin'
}
/** Filtro de "posso editar": os meus, os compartilhados comigo e, pra admin, todos. */
const possoEditar = async (userId: string) => ((await ehAdmin(userId)) ? 'id.not.is.null' : meuOuComigo(userId))

export interface CadEquipePessoa { id: string; nome: string; rows: CadDrawingRow[]; folders: CadFolderRow[] }

/** Desenhos das outras pessoas. A administradora vê tudo; os demais, o que não foi ocultado. */
export async function listCadEquipe(): Promise<{ admin: boolean; pessoas?: CadEquipePessoa[]; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { admin: false }
  const chefe = await ehAdmin(userId)
  if (!chefe && !(await cadLabAccess()).allowed) return { admin: false }
  const admin = createAdminClient()
  const busca = admin.from('cad_drawings').select('id, name, file_name, size_bytes, updated_at, owner, shared_with, folder_id, thumb, oculto, pedidos').neq('owner', userId)
  const [d, f] = await Promise.all([
    (chefe ? busca : busca.eq('oculto', false)).order('updated_at', { ascending: false }),
    admin.from('cad_folders').select('id, name, parent, owner').neq('owner', userId).order('name'),
  ])
  if (d.error || f.error) return { admin: chefe, error: (d.error ?? f.error)!.message }
  const ids = Array.from(new Set([...(d.data ?? []).map(x => x.owner as string), ...(chefe ? (f.data ?? []).map(x => x.owner as string) : [])]))
  const { data: us } = ids.length ? await admin.from('users').select('id, name, email').in('id', ids) : { data: [] }
  const pessoas = ids.map(id => {
    const u = (us ?? []).find(x => x.id === id)
    return {
      id, nome: u?.name ?? u?.email ?? 'Sem nome',
      folders: (f.data ?? []).filter(x => x.owner === id).map(x => ({ id: x.id, name: x.name, parent: x.parent })),
      rows: (d.data ?? []).filter(x => x.owner === id).map(x => ({ id: x.id, name: x.name, file_name: x.file_name, size_bytes: x.size_bytes, updated_at: x.updated_at,
        folder_id: x.folder_id, thumb: x.thumb, mine: false, shared: (x.shared_with ?? []).length, oculto: !!x.oculto,
        acesso: chefe || (x.shared_with ?? []).includes(userId), pedido: (x.pedidos ?? []).includes(userId) })),
    }
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  return { admin: chefe, pessoas }
}

export async function listCadDrawings(): Promise<{ rows?: CadDrawingRow[]; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const { data, error } = await admin.from('cad_drawings')
    .select('id, name, file_name, size_bytes, updated_at, owner, shared_with, folder_id, thumb').or(meuOuComigo(userId)).order('updated_at', { ascending: false })
  if (error) return { error: error.message }
  const donos = Array.from(new Set((data ?? []).filter(d => d.owner !== userId).map(d => d.owner as string)))
  const nomes = new Map<string, string>()
  if (donos.length) {
    const { data: us } = await admin.from('users').select('id, name, email').in('id', donos)
    for (const u of us ?? []) nomes.set(u.id, u.name ?? u.email)
  }
  return { rows: (data ?? []).map(d => ({ id: d.id, name: d.name, file_name: d.file_name, size_bytes: d.size_bytes, updated_at: d.updated_at,
    folder_id: d.owner === userId ? d.folder_id : null, thumb: d.thumb, mine: d.owner === userId, ownerName: d.owner === userId ? undefined : nomes.get(d.owner) ?? 'outra pessoa', shared: (d.shared_with ?? []).length })) }
}

export async function createCadUpload(fileName: string, sizeBytes: number): Promise<{ path?: string; token?: string; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  if (sizeBytes > MAX_BYTES) return { error: 'Arquivo acima de 50 MB' }
  const path = `${userId}/${Date.now()}_${fileName.replace(/[^\w.\-]/g, '_')}`
  const { data, error } = await createAdminClient().storage.from(BUCKET).createSignedUploadUrl(path)
  if (error || !data) return { error: error?.message ?? 'Não foi possível preparar o envio' }
  return { path: data.path, token: data.token }
}

export async function finalizeCadDrawing(input: { path: string; fileName: string; sizeBytes: number }): Promise<{ id?: string; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  if (!input.path.startsWith(`${userId}/`)) return { error: 'Caminho de arquivo inválido' }
  const { data, error } = await createAdminClient().from('cad_drawings').insert({
    owner: userId, name: input.fileName.replace(/\.(dwg|dxf)$/i, ''), file_name: input.fileName,
    storage_path: input.path, size_bytes: input.sizeBytes,
  }).select('id').single()
  return error ? { error: error.message } : { id: data.id }
}

export async function openCadDrawing(id: string): Promise<{ name?: string; fileName?: string; url?: string; state?: SavedState | null; updatedAt?: string; somenteVer?: boolean; pedido?: boolean; oculto?: boolean; podeOcultar?: boolean; donoNome?: string /* só quando o desenho é de outra pessoa */; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const { data, error } = await admin.from('cad_drawings').select('*').eq('id', id).single()
  if (error || !data) return { error: 'Desenho não encontrado' }
  const chefe = await ehAdmin(userId)
  const posso = data.owner === userId || (data.shared_with ?? []).includes(userId) || chefe
  if (!posso && (data.oculto || !(await cadLabAccess()).allowed)) return { error: 'Desenho não encontrado' }
  const dono = data.owner === userId ? null : (await admin.from('users').select('name, email').eq('id', data.owner).single()).data
  const signed = await admin.storage.from(BUCKET).createSignedUrl(data.storage_path, 600)
  if (signed.error || !signed.data) return { error: signed.error?.message ?? 'Arquivo não encontrado' }
  return { name: data.name, fileName: data.file_name, url: signed.data.signedUrl, state: data.state, updatedAt: data.updated_at, somenteVer: !posso, pedido: (data.pedidos ?? []).includes(userId), oculto: !!data.oculto, podeOcultar: chefe || data.owner === userId, donoNome: data.owner === userId ? undefined : dono?.name ?? dono?.email ?? 'outra pessoa' }
}

type Admin = ReturnType<typeof createAdminClient>
const JUNTA_MS = 5 * 60_000, GUARDAR = 150

/**
 * Guarda a versão: salvamentos seguidos da mesma pessoa (até 5 min) viram uma só.
 * `antes` é o que havia no desenho: vira a primeira versão de um desenho sem histórico.
 */
async function guardarVersao(admin: Admin, id: string, userId: string, antes: SavedState | null, state: SavedState, fixa?: string) {
  const { data, error } = await admin.from('cad_drawing_versions').select('id, user_id, fixed, created_at, state').eq('drawing_id', id).order('created_at', { ascending: false }).limit(2)
  if (error) return // sem a tabela ou sem conexão: o desenho em si já foi salvo
  let [ultima, anterior] = data ?? []
  if (!ultima && antes) {
    const r = await admin.from('cad_drawing_versions').insert({ drawing_id: id, user_id: null, state: antes, summary: 'Como estava antes do histórico', fixed: true, created_at: new Date(Date.now() - 1000).toISOString() }).select('id, user_id, fixed, created_at, state').single()
    if (r.data) ultima = r.data
  }
  if (ultima && igual(ultima.state, state) && !fixa) return
  const junta = !fixa && ultima && !ultima.fixed && ultima.user_id === userId && Date.now() - Date.parse(ultima.created_at) < JUNTA_MS
  if (junta) {
    await admin.from('cad_drawing_versions').update({ state, summary: resumoMudancas(anterior?.state, state), updated_at: new Date().toISOString() }).eq('id', ultima.id)
    return
  }
  await admin.from('cad_drawing_versions').insert({ drawing_id: id, user_id: userId, state, summary: fixa ?? resumoMudancas(ultima?.state, state), fixed: !!fixa })
  const velhas = await admin.from('cad_drawing_versions').select('id').eq('drawing_id', id).order('created_at', { ascending: false }).range(GUARDAR, GUARDAR + 50)
  if (velhas.data?.length) await admin.from('cad_drawing_versions').delete().in('id', velhas.data.map(v => v.id))
}

/**
 * Salva só se ninguém salvou desde `esperado`. Se salvou, devolve o que está lá
 * (conflito) pra tela juntar as duas coisas e tentar de novo.
 */
export async function saveCadDrawingState(id: string, state: SavedState, esperado?: string): Promise<{ error?: string; updatedAt?: string; conflito?: { state: SavedState; updatedAt: string } }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const atual = await admin.from('cad_drawings').select('state, updated_at').eq('id', id).or(await possoEditar(userId)).single()
  if (atual.error || !atual.data) return { error: 'Desenho não encontrado' }
  const conflito = (d: { state: SavedState | null; updated_at: string }) => ({ conflito: { state: d.state!, updatedAt: d.updated_at } })
  if (esperado && atual.data.state && atual.data.updated_at !== esperado) return conflito(atual.data)
  let q = admin.from('cad_drawings').update({ state, updated_at: new Date().toISOString() }).eq('id', id).or(await possoEditar(userId))
  if (esperado) q = q.eq('updated_at', atual.data.updated_at)
  const { data, error } = await q.select('updated_at')
  if (error) return { error: error.message }
  if (!data?.length) { // alguém salvou entre a leitura e a gravação
    const de = await admin.from('cad_drawings').select('state, updated_at').eq('id', id).single()
    return de.data ? conflito(de.data) : { error: 'Desenho não encontrado' }
  }
  await guardarVersao(admin, id, userId, atual.data.state, state)
  return { updatedAt: data[0].updated_at }
}

/** O que está salvo agora, se mudou desde `desde`. */
export async function getCadState(id: string, desde?: string): Promise<{ state?: SavedState; updatedAt?: string; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const m = await admin.from('cad_drawings').select('updated_at').eq('id', id).or(await possoEditar(userId)).single()
  if (!m.data) return { error: 'Desenho não encontrado' }
  if (m.data.updated_at === desde) return {}
  const d = await admin.from('cad_drawings').select('state, updated_at').eq('id', id).single()
  return d.data?.state ? { state: d.data.state, updatedAt: d.data.updated_at } : {}
}

export interface CadVersao { id: string; quem: string; quando: string; resumo: string }

export async function listCadVersions(id: string): Promise<{ rows?: CadVersao[]; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const d = await admin.from('cad_drawings').select('id').eq('id', id).or(await possoEditar(userId)).single()
  if (!d.data) return { error: 'Só quem pode editar o desenho vê o histórico' }
  const { data, error } = await admin.from('cad_drawing_versions').select('id, user_id, summary, updated_at, created_at').eq('drawing_id', id).order('created_at', { ascending: false }).limit(GUARDAR)
  if (error) return { error: /cad_drawing_versions/.test(error.message) ? 'O histórico ainda não foi ativado no banco de dados.' : error.message }
  const ids = Array.from(new Set((data ?? []).map(v => v.user_id).filter(Boolean))) as string[]
  const nomes = new Map<string, string>()
  if (ids.length) { const u = await admin.from('users').select('id, name').in('id', ids); (u.data ?? []).forEach(x => nomes.set(x.id, x.name)) }
  return { rows: (data ?? []).map(v => ({ id: v.id, quem: v.user_id ? nomes.get(v.user_id) ?? 'alguém' : '—', quando: v.updated_at, resumo: v.summary })) }
}

/** Volta o desenho pra uma versão. A volta também entra no histórico, então dá pra desfazer. */
export async function restoreCadVersion(id: string, versao: string): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const atual = await admin.from('cad_drawings').select('state').eq('id', id).or(await possoEditar(userId)).single()
  if (!atual.data) return { error: 'Desenho não encontrado' }
  const v = await admin.from('cad_drawing_versions').select('state, updated_at').eq('id', versao).eq('drawing_id', id).single()
  if (!v.data) return { error: 'Versão não encontrada' }
  const { error } = await admin.from('cad_drawings').update({ state: v.data.state, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) return { error: error.message }
  const quando = new Date(v.data.updated_at).toLocaleString('pt-BR', { timeZone: 'America/Maceio', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  await guardarVersao(admin, id, userId, atual.data.state, v.data.state, `Voltou para a versão de ${quando}`)
  return {}
}

/** Cópia independente (arquivo e alterações), pra versões ou pra separar plantas. */
export async function duplicateCadDrawing(id: string, name: string): Promise<{ id?: string; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  if (!name.trim()) return { error: 'Nome vazio' }
  const admin = createAdminClient()
  const { data } = await admin.from('cad_drawings').select('file_name, storage_path, size_bytes, state').eq('id', id)
    .or(`${await possoEditar(userId)}${(await cadLabAccess()).allowed ? ',oculto.eq.false' : ''}`).single()
  if (!data) return { error: 'Desenho não encontrado' }
  const path = `${userId}/${Date.now()}_${data.file_name.replace(/[^\w.\-]/g, '_')}`
  const copia = await admin.storage.from(BUCKET).copy(data.storage_path, path)
  if (copia.error) return { error: copia.error.message }
  const novo = await admin.from('cad_drawings')
    .insert({ owner: userId, name: name.trim(), file_name: data.file_name, storage_path: path, size_bytes: data.size_bytes, state: data.state })
    .select('id').single()
  if (novo.error) { await admin.storage.from(BUCKET).remove([path]); return { error: novo.error.message } }
  return { id: novo.data.id }
}

export async function renameCadDrawing(id: string, name: string): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  if (!name.trim()) return { error: 'Nome vazio' }
  const { error } = await createAdminClient().from('cad_drawings').update({ name: name.trim() }).eq('id', id).eq('owner', userId)
  return error ? { error: error.message } : {}
}

export async function deleteCadDrawing(id: string): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const { data } = await admin.from('cad_drawings').select('storage_path').eq('id', id).eq('owner', userId).single()
  if (!data) return { error: 'Desenho não encontrado' }
  const { error } = await admin.from('cad_drawings').delete().eq('id', id).eq('owner', userId)
  if (error) return { error: error.message }
  await admin.storage.from(BUCKET).remove([data.storage_path])
  return {}
}

export interface CadShareMember { id: string; name: string; email: string; marcado: boolean }

/** Pessoas que usam o laboratório, marcadas se já veem este desenho. Só a dona do desenho. */
export async function listCadDrawingShare(id: string): Promise<{ rows?: CadShareMember[]; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const { data: d } = await admin.from('cad_drawings').select('shared_with').eq('id', id).eq('owner', userId).single()
  if (!d) return { error: 'Só quem criou o desenho escolhe com quem compartilhar' }
  const [{ data: acc }, { data: users, error }] = await Promise.all([
    admin.from('cad_lab_access').select('user_id'),
    admin.from('users').select('id, name, email, active').eq('active', true).order('name'),
  ])
  if (error) return { error: error.message }
  const lab = new Set((acc ?? []).map(r => r.user_id as string)), ja = new Set<string>(d.shared_with ?? [])
  return { rows: (users ?? []).filter(u => u.id !== userId && (lab.has(u.id) || ja.has(u.id) || (u.email ?? '').toLowerCase() === 'leticialecamsm@gmail.com'))
    .map(u => ({ id: u.id, name: u.name ?? u.email, email: u.email, marcado: ja.has(u.id) })) }
}

export async function setCadDrawingShare(id: string, pessoa: string, compartilhar: boolean): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const { data: d } = await admin.from('cad_drawings').select('shared_with').eq('id', id).eq('owner', userId).single()
  if (!d) return { error: 'Só quem criou o desenho escolhe com quem compartilhar' }
  const atual: string[] = d.shared_with ?? []
  const novo = compartilhar ? Array.from(new Set([...atual, pessoa])) : atual.filter(x => x !== pessoa)
  const { error } = await admin.from('cad_drawings').update({ shared_with: novo }).eq('id', id).eq('owner', userId)
  return error ? { error: error.message } : {}
}

// ── pastas e miniaturas ──
export interface CadFolderRow { id: string; name: string; parent: string | null }

export async function listCadFolders(): Promise<{ rows?: CadFolderRow[]; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const { data, error } = await createAdminClient().from('cad_folders').select('id, name, parent').eq('owner', userId).order('name')
  return error ? { error: error.message } : { rows: data as CadFolderRow[] }
}

export async function createCadFolder(name: string, parent: string | null): Promise<{ id?: string; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  if (!name.trim()) return { error: 'Nome vazio' }
  const { data, error } = await createAdminClient().from('cad_folders').insert({ owner: userId, name: name.trim(), parent }).select('id').single()
  return error ? { error: error.message } : { id: data.id }
}

export async function renameCadFolder(id: string, name: string): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  if (!name.trim()) return { error: 'Nome vazio' }
  const { error } = await createAdminClient().from('cad_folders').update({ name: name.trim() }).eq('id', id).eq('owner', userId)
  return error ? { error: error.message } : {}
}

/** Apaga a pasta; o que estava dentro (desenhos e subpastas) sobe pra pasta de cima. */
export async function deleteCadFolder(id: string): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const { data: f } = await admin.from('cad_folders').select('parent').eq('id', id).eq('owner', userId).single()
  if (!f) return { error: 'Pasta não encontrada' }
  await admin.from('cad_drawings').update({ folder_id: f.parent }).eq('folder_id', id).eq('owner', userId)
  await admin.from('cad_folders').update({ parent: f.parent }).eq('parent', id).eq('owner', userId)
  const { error } = await admin.from('cad_folders').delete().eq('id', id).eq('owner', userId)
  return error ? { error: error.message } : {}
}

export async function moveCadFolder(id: string, parent: string | null): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  if (id === parent) return { error: 'Não dá pra colocar a pasta dentro dela mesma' }
  const admin = createAdminClient()
  // não pode ir pra dentro de uma pasta que está dentro dela
  for (let atual = parent, n = 0; atual && n < 50; n++) {
    if (atual === id) return { error: 'Não dá pra colocar a pasta dentro de uma subpasta dela' }
    const { data } = await admin.from('cad_folders').select('parent').eq('id', atual).eq('owner', userId).single()
    atual = data?.parent ?? null
  }
  const { error } = await admin.from('cad_folders').update({ parent }).eq('id', id).eq('owner', userId)
  return error ? { error: error.message } : {}
}

export async function moveCadDrawing(id: string, folder: string | null): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  if (folder) { const { data } = await admin.from('cad_folders').select('id').eq('id', folder).eq('owner', userId).single(); if (!data) return { error: 'Pasta não encontrada' } }
  const { error } = await admin.from('cad_drawings').update({ folder_id: folder }).eq('id', id).eq('owner', userId)
  return error ? { error: error.message } : {}
}

export async function saveCadThumb(id: string, dataUrl: string): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  if (!/^data:image\/jpeg;base64,/.test(dataUrl) || dataUrl.length > 120_000) return { error: 'Miniatura inválida' }
  const { error } = await createAdminClient().from('cad_drawings').update({ thumb: dataUrl }).eq('id', id).or(await possoEditar(userId))
  return error ? { error: error.message } : {}
}

// ── apresentação ao cliente salva no desenho ──
export interface ApresConfig {
  titulo: string; cliente: string; endereco: string
  data?: string
  imgAmb: Record<string, string>; imgProd: Record<string, string> // caminhos no Storage
  marcasImg: Record<string, { n: number; fx: number; fy: number }[]>
  ocultos: string[]; nomes: Record<string, string>; semLuz?: string[]; mostrarCard?: boolean
  luzSep?: string[]
  semProdutos?: string[]
  semMetragem?: boolean
  vistas?: Record<string, { planta: boolean; produtos: boolean; luz: boolean }[]>
  paginas?: PaginaExtra[] // nas imagens, `img` guarda o caminho no Storage
}

export async function getCadApresentacao(id: string): Promise<{ config?: ApresConfig | null; urls?: Record<string, string>; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const { data, error } = await admin.from('cad_drawings').select('apresentacao').eq('id', id).or(await possoEditar(userId)).single()
  if (error || !data) return { error: error?.message ?? 'Desenho não encontrado' }
  const config = (data.apresentacao ?? null) as ApresConfig | null
  if (!config) return { config: null, urls: {} }
  const caminhos = Array.from(new Set([...Object.values(config.imgAmb ?? {}), ...Object.values(config.imgProd ?? {}), ...(config.paginas ?? []).flatMap(p => p.blocos.flatMap(b => (b.tipo === 'imagem' ? [b.img] : [])))]))
  const urls: Record<string, string> = {}
  if (caminhos.length) {
    const { data: s } = await admin.storage.from(BUCKET).createSignedUrls(caminhos, 3600)
    for (const x of s ?? []) if (x.path && x.signedUrl) urls[x.path] = x.signedUrl
  }
  return { config, urls }
}

export async function saveCadApresentacao(id: string, config: ApresConfig): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const { data, error } = await createAdminClient().from('cad_drawings').update({ apresentacao: config }).eq('id', id).or(await possoEditar(userId)).select('id')
  if (error) return { error: error.message }
  return data?.length ? {} : { error: 'Desenho não encontrado' }
}

export async function uploadCadApresImagem(id: string, dataUrl: string): Promise<{ path?: string; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const m = /^data:image\/jpeg;base64,(.+)$/.exec(dataUrl)
  if (!m) return { error: 'Imagem inválida' }
  const admin = createAdminClient()
  const { data } = await admin.from('cad_drawings').select('id').eq('id', id).or(await possoEditar(userId)).single()
  if (!data) return { error: 'Desenho não encontrado' }
  const path = `${userId}/apres/${id}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`
  const { error } = await admin.storage.from(BUCKET).upload(path, Buffer.from(m[1], 'base64'), { contentType: 'image/jpeg' })
  return error ? { error: error.message } : { path }
}

// ── ocultar da equipe e pedir acesso ──
export async function setCadOculto(id: string, oculto: boolean): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const q = createAdminClient().from('cad_drawings').update({ oculto }).eq('id', id)
  const { data, error } = await ((await ehAdmin(userId)) ? q : q.eq('owner', userId)).select('id')
  if (error) return { error: error.message }
  return data?.length ? {} : { error: 'Só quem criou o desenho pode ocultar' }
}

export async function pedirAcessoCad(id: string): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId || !(await cadLabAccess()).allowed) return { error: 'Sem acesso ao Kotta' }
  const admin = createAdminClient()
  const { data: d } = await admin.from('cad_drawings').select('name, owner, pedidos, oculto, shared_with').eq('id', id).single()
  if (!d || d.oculto) return { error: 'Desenho não encontrado' }
  if (d.owner === userId || (d.shared_with ?? []).includes(userId) || (d.pedidos ?? []).includes(userId)) return {}
  const { error } = await admin.from('cad_drawings').update({ pedidos: [...(d.pedidos ?? []), userId] }).eq('id', id)
  if (error) return { error: error.message }
  // avisa a dona do desenho e as administradoras
  const [{ data: eu }, { data: chefes }] = await Promise.all([
    admin.from('users').select('name, email').eq('id', userId).single(),
    admin.from('users').select('id').eq('role', 'admin').eq('active', true),
  ])
  const quem = Array.from(new Set([d.owner as string, ...(chefes ?? []).map(c => c.id as string)])).filter(x => x !== userId)
  await sendAvisoPush(quem, { title: 'Pedido de acesso · Kotta', body: `${eu?.name ?? eu?.email ?? 'Alguém'} quer editar "${d.name}"`, url: '/dashboard/kotta', tag: `kotta-${id}-${userId}` }).catch(() => {})
  return {}
}

export interface CadPedido { drawingId: string; drawingName: string; userId: string; userName: string; donoName?: string }

/** Pedidos esperando resposta: os dos meus desenhos; a administradora vê todos. */
export async function listCadPedidos(): Promise<{ rows?: CadPedido[]; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const busca = admin.from('cad_drawings').select('id, name, owner, pedidos').neq('pedidos', '{}')
  const { data, error } = await ((await ehAdmin(userId)) ? busca : busca.eq('owner', userId))
  if (error) return { error: error.message }
  const ids = Array.from(new Set((data ?? []).flatMap(d => [d.owner as string, ...(d.pedidos as string[])])))
  const { data: us } = ids.length ? await admin.from('users').select('id, name, email').in('id', ids) : { data: [] }
  const nome = (id: string) => { const u = (us ?? []).find(x => x.id === id); return u?.name ?? u?.email ?? 'Sem nome' }
  return { rows: (data ?? []).flatMap(d => (d.pedidos as string[]).map(p => ({ drawingId: d.id, drawingName: d.name, userId: p, userName: nome(p), donoName: d.owner === userId ? undefined : nome(d.owner) }))) }
}

export async function responderPedidoCad(id: string, pessoa: string, aprovar: boolean): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const { data: d } = await admin.from('cad_drawings').select('owner, pedidos, shared_with').eq('id', id).single()
  if (!d || (d.owner !== userId && !(await ehAdmin(userId)))) return { error: 'Só quem criou o desenho ou a administradora responde' }
  if (!(d.pedidos ?? []).includes(pessoa)) return {} // outra pessoa já respondeu
  const { error } = await admin.from('cad_drawings').update({
    pedidos: (d.pedidos as string[]).filter(x => x !== pessoa),
    shared_with: aprovar ? Array.from(new Set([...(d.shared_with ?? []), pessoa])) : d.shared_with,
  }).eq('id', id)
  if (error) return { error: error.message }
  if (aprovar) await sendAvisoPush([pessoa], { title: 'Acesso liberado · Kotta', body: 'Você já pode editar o desenho que pediu.', url: '/dashboard/kotta', tag: `kotta-ok-${id}` }).catch(() => {})
  return {}
}
