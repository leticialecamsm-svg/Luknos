'use server'

// Quem pode usar o Laboratório CAD: a dona sempre; os demais pela tabela
// cad_lab_access, que só a dona altera (card na própria página).

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

const DONA = 'leticialecamsm@gmail.com'

export async function cadLabAccess(): Promise<{ userId: string | null; allowed: boolean; owner: boolean }> {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return { userId: null, allowed: false, owner: false }
  if ((user.email ?? '').toLowerCase() === DONA) return { userId: user.id, allowed: true, owner: true }
  const { data } = await createAdminClient().from('cad_lab_access').select('user_id').eq('user_id', user.id).maybeSingle()
  return { userId: user.id, allowed: !!data, owner: false }
}

export interface CadLabMember { id: string; name: string; email: string; liberado: boolean }

export async function listCadLabMembers(): Promise<{ rows?: CadLabMember[]; error?: string }> {
  const a = await cadLabAccess()
  if (!a.owner) return { error: 'Só a dona pode ver isso' }
  const admin = createAdminClient()
  const [{ data: users, error }, { data: acc }] = await Promise.all([
    admin.from('users').select('id, name, email, active').eq('active', true).order('name'),
    admin.from('cad_lab_access').select('user_id'),
  ])
  if (error) return { error: error.message }
  const lib = new Set((acc ?? []).map(r => r.user_id as string))
  return {
    rows: (users ?? []).filter(u => u.id !== a.userId)
      .map(u => ({ id: u.id, name: u.name ?? u.email, email: u.email, liberado: lib.has(u.id) })),
  }
}

export async function setCadLabAccess(userId: string, liberar: boolean): Promise<{ error?: string }> {
  const a = await cadLabAccess()
  if (!a.owner) return { error: 'Só a dona pode liberar' }
  const t = createAdminClient().from('cad_lab_access')
  const { error } = liberar ? await t.upsert({ user_id: userId }) : await t.delete().eq('user_id', userId)
  return error ? { error: error.message } : {}
}
