'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

const STATUSES = ['aberto', 'feito', 'descartado'] as const
export type AuditStatus = (typeof STATUSES)[number]

// Administração vê e muda tudo; os demais, só o que está no nome deles.
async function viewer() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase.from('users').select('id, role').eq('id', user.id).single()
  return profile ? { id: profile.id as string, isAdmin: profile.role === 'admin' } : null
}

export async function getAuditData() {
  const me = await viewer()
  if (!me) return { items: [], users: [], isAdmin: false }
  const db = createAdminClient()
  let query = db
    .from('crm_audit_items')
    .select('id, section, client_name, detail, action_label, suggested_message, conversation_id, solicitation_id, responsible_user_id, status, created_at, crm_conversations(crm_instances(label)), solicitations(number)')
    .eq('status', 'aberto')
    .order('created_at', { ascending: true })
    .limit(500)
  if (!me.isAdmin) query = query.eq('responsible_user_id', me.id)
  const [{ data: items, error }, { data: users }] = await Promise.all([
    query,
    db.from('users').select('id, name').eq('active', true).order('name'),
  ])
  if (error) throw new Error(error.message)
  return { items: items ?? [], users: users ?? [], isAdmin: me.isAdmin }
}

export async function setAuditStatus(id: string, status: AuditStatus) {
  const me = await viewer()
  if (!me) return { error: 'Sessão expirada' }
  if (!STATUSES.includes(status)) return { error: 'Situação inválida' }
  const closed = status !== 'aberto'
  let query = createAdminClient()
    .from('crm_audit_items')
    .update({ status, closed_by: closed ? me.id : null, closed_at: closed ? new Date().toISOString() : null })
    .eq('id', id)
  if (!me.isAdmin) query = query.eq('responsible_user_id', me.id)
  const { data, error } = await query.select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'Item não encontrado ou sem permissão' }
  revalidatePath('/crm/auditoria')
  return { ok: true }
}

export async function setAuditResponsible(id: string, userId: string | null) {
  const me = await viewer()
  if (!me?.isAdmin) return { error: 'Só a administração define o responsável' }
  const { error } = await createAdminClient().from('crm_audit_items').update({ responsible_user_id: userId }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/crm/auditoria')
  return { ok: true }
}
