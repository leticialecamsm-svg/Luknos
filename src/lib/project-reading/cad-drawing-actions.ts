'use server'
import type { PaginaExtra } from './cad-apresentacao'

// Desenhos salvos do laboratório CAD: o arquivo original fica no Storage
// (bucket privado) e as alterações num JSON na tabela. Cada pessoa vê os seus
// e os que foram compartilhados com ela (shared_with: abre e edita; só a dona
// renomeia, apaga e escolhe com quem compartilhar).

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { SavedState } from './cad-state'

const BUCKET = 'cad-drawings'
const MAX_BYTES = 50 * 1024 * 1024

async function requireUserId(): Promise<string | null> {
  const { data: { user } } = await createClient().auth.getUser()
  return user?.id ?? null
}

export interface CadDrawingRow { id: string; name: string; file_name: string; size_bytes: number; updated_at: string; mine: boolean; ownerName?: string; shared: number; folder_id: string | null; thumb: string | null }

const meuOuComigo = (userId: string) => `owner.eq.${userId},shared_with.cs.{${userId}}`

// admin vê (sem alterar) os desenhos e pastas de toda a equipe
async function ehAdmin(userId: string): Promise<boolean> {
  const { data } = await createAdminClient().from('users').select('role').eq('id', userId).single()
  return data?.role === 'admin'
}

export interface CadEquipePessoa { id: string; nome: string; rows: CadDrawingRow[]; folders: CadFolderRow[] }

export async function listCadEquipe(): Promise<{ admin: boolean; pessoas?: CadEquipePessoa[]; error?: string }> {
  const userId = await requireUserId()
  if (!userId || !(await ehAdmin(userId))) return { admin: false }
  const admin = createAdminClient()
  const [d, f] = await Promise.all([
    admin.from('cad_drawings').select('id, name, file_name, size_bytes, updated_at, owner, shared_with, folder_id, thumb').neq('owner', userId).order('updated_at', { ascending: false }),
    admin.from('cad_folders').select('id, name, parent, owner').neq('owner', userId).order('name'),
  ])
  if (d.error || f.error) return { admin: true, error: (d.error ?? f.error)!.message }
  const ids = Array.from(new Set([...(d.data ?? []).map(x => x.owner as string), ...(f.data ?? []).map(x => x.owner as string)]))
  const { data: us } = ids.length ? await admin.from('users').select('id, name, email').in('id', ids) : { data: [] }
  const pessoas = ids.map(id => {
    const u = (us ?? []).find(x => x.id === id)
    return {
      id, nome: u?.name ?? u?.email ?? 'Sem nome',
      folders: (f.data ?? []).filter(x => x.owner === id).map(x => ({ id: x.id, name: x.name, parent: x.parent })),
      rows: (d.data ?? []).filter(x => x.owner === id).map(x => ({ id: x.id, name: x.name, file_name: x.file_name, size_bytes: x.size_bytes, updated_at: x.updated_at,
        folder_id: x.folder_id, thumb: x.thumb, mine: false, shared: (x.shared_with ?? []).length })),
    }
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  return { admin: true, pessoas }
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

export async function openCadDrawing(id: string): Promise<{ name?: string; fileName?: string; url?: string; state?: SavedState | null; somenteVer?: boolean; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const admin = createAdminClient()
  const { data, error } = await admin.from('cad_drawings').select('*').eq('id', id).single()
  if (error || !data) return { error: 'Desenho não encontrado' }
  const posso = data.owner === userId || (data.shared_with ?? []).includes(userId)
  if (!posso && !(await ehAdmin(userId))) return { error: 'Desenho não encontrado' }
  const signed = await admin.storage.from(BUCKET).createSignedUrl(data.storage_path, 600)
  if (signed.error || !signed.data) return { error: signed.error?.message ?? 'Arquivo não encontrado' }
  return { name: data.name, fileName: data.file_name, url: signed.data.signedUrl, state: data.state, somenteVer: !posso }
}

export async function saveCadDrawingState(id: string, state: SavedState): Promise<{ error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const { data, error } = await createAdminClient().from('cad_drawings')
    .update({ state, updated_at: new Date().toISOString() }).eq('id', id).or(meuOuComigo(userId)).select('id')
  if (error) return { error: error.message }
  return data?.length ? {} : { error: 'Desenho não encontrado' }
}

/** Cópia independente (arquivo e alterações), pra versões ou pra separar plantas. */
export async function duplicateCadDrawing(id: string, name: string): Promise<{ id?: string; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  if (!name.trim()) return { error: 'Nome vazio' }
  const admin = createAdminClient()
  const busca = admin.from('cad_drawings').select('file_name, storage_path, size_bytes, state').eq('id', id)
  const { data } = await ((await ehAdmin(userId)) ? busca : busca.or(meuOuComigo(userId))).single()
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
  const { error } = await createAdminClient().from('cad_drawings').update({ thumb: dataUrl }).eq('id', id).or(meuOuComigo(userId))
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
  const busca = admin.from('cad_drawings').select('apresentacao').eq('id', id)
  const { data, error } = await ((await ehAdmin(userId)) ? busca : busca.or(meuOuComigo(userId))).single()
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
  const { data, error } = await createAdminClient().from('cad_drawings').update({ apresentacao: config }).eq('id', id).or(meuOuComigo(userId)).select('id')
  if (error) return { error: error.message }
  return data?.length ? {} : { error: 'Desenho não encontrado' }
}

export async function uploadCadApresImagem(id: string, dataUrl: string): Promise<{ path?: string; error?: string }> {
  const userId = await requireUserId()
  if (!userId) return { error: 'Não autenticado' }
  const m = /^data:image\/jpeg;base64,(.+)$/.exec(dataUrl)
  if (!m) return { error: 'Imagem inválida' }
  const admin = createAdminClient()
  const { data } = await admin.from('cad_drawings').select('id').eq('id', id).or(meuOuComigo(userId)).single()
  if (!data) return { error: 'Desenho não encontrado' }
  const path = `${userId}/apres/${id}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`
  const { error } = await admin.storage.from(BUCKET).upload(path, Buffer.from(m[1], 'base64'), { contentType: 'image/jpeg' })
  return error ? { error: error.message } : { path }
}
