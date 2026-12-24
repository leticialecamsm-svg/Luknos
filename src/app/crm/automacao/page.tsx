import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAutoflow } from '@/lib/crm-autoflow-actions'
import { CrmAutoflow } from '@/components/crm/CrmAutoflow'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Atendimento automático — CRM Luknos' }

export default async function Page() {
  // só administradores
  const supabase = createClient()
  const { data: claims } = await supabase.auth.getClaims()
  const { data: profile } = await supabase.from('users').select('role').eq('id', claims!.claims.sub).single()
  if (profile?.role !== 'admin') redirect('/crm')

  const data = await getAutoflow()
  if ('error' in data) return <p role="alert" className="text-sm text-red-600">{data.error}</p>
  return <CrmAutoflow initial={data} />
}
