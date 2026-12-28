import { getAuditData } from '@/lib/crm-audit-actions'
import { Auditoria } from '@/components/crm/Auditoria'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Auditoria — CRM Luknos' }

export default async function Page() {
  // o layout do CRM já garante o acesso; o recorte por pessoa é feito em getAuditData
  const { items, users, isAdmin } = await getAuditData()
  return <Auditoria items={items as any} users={users as any} isAdmin={isAdmin} />
}
