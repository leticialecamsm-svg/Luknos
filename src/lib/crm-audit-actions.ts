'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

const STATUSES = ['aberto', 'feito', 'descartado'] as const
export type AuditStatus = (typeof STATUSES)[number]

// A auditoria é só da administração.
async function adminId() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
  return profile?.role === 'admin' ? user.id : null
}

export async function getAuditData() {
  if (!(await adminId())) return { items: [], users: [] }
  const db = createAdminClient()
  const [{ data: items, error }, { data: users }] = await Promise.all([
    db
      .from('crm_audit_items')
      .select('id, section, client_name, detail, action_label, suggested_message, conversation_id, solicitation_id, responsible_user_id, status, created_at, crm_conversations(crm_instances(label)), solicitations(number)')
      .eq('status', 'aberto')
      .order('position', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(500),
    db.from('users').select('id, name').eq('active', true).order('name'),
  ])
  if (error) throw new Error(error.message)
  return { items: items ?? [], users: users ?? [] }
}

export async function setAuditStatus(id: string, status: AuditStatus) {
  const me = await adminId()
  if (!me) return { error: 'Só a administração acessa a auditoria' }
  if (!STATUSES.includes(status)) return { error: 'Situação inválida' }
  const closed = status !== 'aberto'
  const { data, error } = await createAdminClient()
    .from('crm_audit_items')
    .update({ status, closed_by: closed ? me : null, closed_at: closed ? new Date().toISOString() : null })
    .eq('id', id)
    .select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'Item não encontrado' }
  revalidatePath('/crm/auditoria')
  return { ok: true }
}

export async function setAuditResponsible(id: string, userId: string | null) {
  if (!(await adminId())) return { error: 'Só a administração define o responsável' }
  const { error } = await createAdminClient().from('crm_audit_items').update({ responsible_user_id: userId }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/crm/auditoria')
  return { ok: true }
}
