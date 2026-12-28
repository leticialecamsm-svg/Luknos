import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAuditData } from '@/lib/crm-audit-actions'
import { Auditoria } from '@/components/crm/Auditoria'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Auditoria — CRM Luknos' }

export default async function Page() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') redirect('/crm')
  const { items, users } = await getAuditData()
  return <Auditoria items={items as any} users={users as any} />
}
