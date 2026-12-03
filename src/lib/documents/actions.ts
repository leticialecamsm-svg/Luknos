'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'

export type DocumentSummary = {
  id: string
  title: string
  solicitation_id: string | null
  solicitation_number: number | null
  solicitation_title: string | null
  stage: string | null
  created_by: string | null
  creator_name: string | null
  updated_by: string | null
  updater_name: string | null
  created_at: string
  updated_at: string
  folder_id: string | null
  icon: string | null
  deleted_at: string | null
}

export type DocumentFolder = {
  id: string
  name: string
  icon: string | null
  parent_id: string | null
  position: number
  created_at: string
}

export type DocumentFull = DocumentSummary & {
  content: any
}

export type SolicitationOption = {
  id: string
  number: number
  title: string | null
  client_name: string | null
}

export async function getSolicitationsList(): Promise<SolicitationOption[]> {
  const auth = await guard()
  if ('error' in auth) return []
  const db = createAdminClient()
  const { data } = await db
    .from('solicitations')
    .select('id, number, title, client_name')
    .order('number', { ascending: false })
    .limit(300)
  return (data ?? []).map((s: any) => ({
    id: s.id,
    number: s.number,
    title: s.title ?? null,
    client_name: s.client_name ?? null,
  }))
}

async function guard(): Promise<{ user: NonNullable<Awaited<ReturnType<ReturnType<typeof createClient>['auth']['getUser']>>['data']['user']> } | { error: string }> {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  return { user }
}

export async function getDocuments(solicitationId?: string, opts: { includeTrash?: boolean } = {}): Promise<DocumentSummary[]> {
  const auth = await guard()
  if ('error' in auth) return []
  const db = createAdminClient()

  let query = db
    .from('documents')
    .select('id, title, solicitation_id, stage, created_by, updated_by, created_at, updated_at, folder_id, icon, deleted_at')
    .order('updated_at', { ascending: false })
    .limit(1000)

  if (solicitationId) query = query.eq('solicitation_id', solicitationId)
  if (!opts.includeTrash) query = query.is('deleted_at', null)

  const { data } = await query
  if (!data || data.length === 0) return []

  const userIds = Array.from(new Set([
    ...data.map((d: any) => d.created_by),
    ...data.map((d: any) => d.updated_by),
  ].filter(Boolean)))

  const solIds = Array.from(new Set(data.map((d: any) => d.solicitation_id).filter(Boolean)))

  const [usersRes, solsRes] = await Promise.all([
    userIds.length ? db.from('users').select('id, name').in('id', userIds) : Promise.resolve({ data: [] }),
    solIds.length ? db.from('solicitations').select('id, number, title').in('id', solIds) : Promise.resolve({ data: [] }),
  ])

  const usersMap = Object.fromEntries((usersRes.data ?? []).map((u: any) => [u.id, u.name]))
  const solsMap = Object.fromEntries((solsRes.data ?? []).map((s: any) => [s.id, s]))

  return data.map((d: any) => ({
    id: d.id,
    title: d.title,
    solicitation_id: d.solicitation_id ?? null,
    solicitation_number: d.solicitation_id ? (solsMap[d.solicitation_id]?.number ?? null) : null,
    solicitation_title: d.solicitation_id ? (solsMap[d.solicitation_id]?.title ?? null) : null,
    stage: d.stage ?? null,
    created_by: d.created_by ?? null,
    creator_name: d.created_by ? (usersMap[d.created_by] ?? null) : null,
    updated_by: d.updated_by ?? null,
    updater_name: d.updated_by ? (usersMap[d.updated_by] ?? null) : null,
    created_at: d.created_at,
    updated_at: d.updated_at,
    folder_id: d.folder_id ?? null,
    icon: d.icon ?? null,
    deleted_at: d.deleted_at ?? null,
  }))
}

export async function getDocument(id: string): Promise<DocumentFull | null> {
  const auth = await guard()
  if ('error' in auth) return null
  const db = createAdminClient()

  const { data } = await db.from('documents').select('*').eq('id', id).maybeSingle()
  if (!data) return null

  const userIds = [data.created_by, data.updated_by].filter(Boolean)
  let usersMap: Record<string, string> = {}
  if (userIds.length) {
    const { data: users } = await db.from('users').select('id, name').in('id', userIds)
    for (const u of (users ?? []) as any[]) usersMap[u.id] = u.name
  }

  let solicitation_number: number | null = null
  let solicitation_title: string | null = null
  if (data.solicitation_id) {
    const { data: sol } = await db.from('solicitations').select('number, title').eq('id', data.solicitation_id).maybeSingle()
    solicitation_number = sol?.number ?? null
    solicitation_title = sol?.title ?? null
  }

  return {
    id: data.id,
    title: data.title,
    content: data.content,
    solicitation_id: data.solicitation_id ?? null,
    solicitation_number,
    solicitation_title,
    stage: data.stage ?? null,
    created_by: data.created_by ?? null,
    creator_name: data.created_by ? (usersMap[data.created_by] ?? null) : null,
    updated_by: data.updated_by ?? null,
    updater_name: data.updated_by ? (usersMap[data.updated_by] ?? null) : null,
    created_at: data.created_at,
    updated_at: data.updated_at,
    folder_id: data.folder_id ?? null,
    icon: data.icon ?? null,
    deleted_at: data.deleted_at ?? null,
  }
}

export async function createDocument(input: {
  title?: string
  content?: any
  solicitation_id?: string | null
  stage?: string | null
  folder_id?: string | null
}): Promise<{ ok: true; id: string } | { error: string }> {
  const auth = await guard()
  if ('error' in auth) return { error: auth.error }
  const db = createAdminClient()

  const { data, error } = await db.from('documents').insert({
    title: input.title || 'Sem título',
    content: input.content ?? null,
    solicitation_id: input.solicitation_id ?? null,
    stage: input.stage ?? null,
    folder_id: input.folder_id ?? null,
    created_by: auth.user.id,
    updated_by: auth.user.id,
  }).select('id').single()

  if (error || !data?.id) return { error: error?.message ?? 'Erro ao criar documento' }
  revalidatePath('/documentos')
  return { ok: true, id: data.id as string }
}

export async function updateDocument(id: string, input: {
  title?: string
  content?: any
  solicitation_id?: string | null
  stage?: string | null
}): Promise<{ ok: true } | { error: string }> {
  const auth = await guard()
  if ('error' in auth) return { error: auth.error }
  const db = createAdminClient()

  const updates: Record<string, any> = { updated_by: auth.user.id, updated_at: new Date().toISOString() }
  if (input.title !== undefined) updates.title = input.title
  if (input.content !== undefined) updates.content = input.content
  if ('solicitation_id' in input) updates.solicitation_id = input.solicitation_id ?? null
  if ('stage' in input) updates.stage = input.stage ?? null

  const { error } = await db.from('documents').update(updates).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/documentos')
  revalidatePath(`/documentos/${id}`)
  return { ok: true }
}

export async function deleteDocument(id: string): Promise<{ ok: true } | { error: string }> {
  const auth = await guard()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient().from('documents').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/documentos')
  return { ok: true }
}

// ── Pastas e lixeira (tela de Anotações) ─────────────────────────────────────

export async function getFolders(): Promise<DocumentFolder[]> {
  const auth = await guard()
  if ('error' in auth) return []
  const { data } = await createAdminClient()
    .from('document_folders')
    .select('id, name, icon, parent_id, position, created_at')
    .order('position', { ascending: true })
    .order('created_at', { ascending: true })
  return (data ?? []) as DocumentFolder[]
}

export async function createFolder(input: { name?: string; parent_id?: string | null }): Promise<{ ok: true; folder: DocumentFolder } | { error: string }> {
  const auth = await guard()
  if ('error' in auth) return { error: auth.error }
  const { data, error } = await createAdminClient()
    .from('document_folders')
    .insert({ name: input.name?.trim() || 'Nova pasta', parent_id: input.parent_id ?? null, created_by: auth.user.id })
    .select('id, name, icon, parent_id, position, created_at')
    .single()
  if (error || !data) return { error: error?.message ?? 'Erro ao criar pasta' }
  return { ok: true, folder: data as DocumentFolder }
}

export async function updateFolder(id: string, input: { name?: string; icon?: string | null; parent_id?: string | null }): Promise<{ ok: true } | { error: string }> {
  const auth = await guard()
  if ('error' in auth) return { error: auth.error }
  const updates: Record<string, any> = {}
  if (input.name !== undefined) updates.name = input.name.trim() || 'Sem nome'
  if ('icon' in input) updates.icon = input.icon ?? null
  if ('parent_id' in input) {
    if (input.parent_id === id) return { error: 'Uma pasta não pode ficar dentro dela mesma' }
    updates.parent_id = input.parent_id ?? null
  }
  const { error } = await createAdminClient().from('document_folders').update(updates).eq('id', id)
  if (error) return { error: error.message }
  return { ok: true }
}

/** Exclui a pasta; as anotações dentro dela (e das subpastas) vão para a lixeira. */
export async function deleteFolder(id: string): Promise<{ ok: true } | { error: string }> {
  const auth = await guard()
  if ('error' in auth) return { error: auth.error }
  const db = createAdminClient()
  const { data: all } = await db.from('document_folders').select('id, parent_id')
  const ids = new Set<string>([id])
  let grew = true
  while (grew) {
    grew = false
    for (const f of (all ?? []) as { id: string; parent_id: string | null }[]) {
      if (f.parent_id && ids.has(f.parent_id) && !ids.has(f.id)) { ids.add(f.id); grew = true }
    }
  }
  const now = new Date().toISOString()
  await db.from('documents').update({ deleted_at: now, folder_id: null }).in('folder_id', Array.from(ids)).is('deleted_at', null)
  const { error } = await db.from('document_folders').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/documentos')
  return { ok: true }
}

export async function moveDocument(id: string, folderId: string | null): Promise<{ ok: true } | { error: string }> {
  const auth = await guard()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient().from('documents').update({ folder_id: folderId }).eq('id', id)
  if (error) return { error: error.message }
  return { ok: true }
}

export async function trashDocument(id: string): Promise<{ ok: true } | { error: string }> {
  const auth = await guard()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient().from('documents').update({ deleted_at: new Date().toISOString() }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/documentos')
  return { ok: true }
}

export async function restoreDocument(id: string): Promise<{ ok: true } | { error: string }> {
  const auth = await guard()
  if ('error' in auth) return { error: auth.error }
  const { error } = await createAdminClient().from('documents').update({ deleted_at: null }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/documentos')
  return { ok: true }
}
