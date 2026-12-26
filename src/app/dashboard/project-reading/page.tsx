import { listPlans } from '@/lib/project-reading/actions'
import { ProjectReadingListPage } from '@/components/project-reading/ProjectReadingListPage'
import { cadLabAccess } from '@/lib/project-reading/cad-access'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Leitura de Projeto — Luknos' }

export default async function ProjectReadingPage({ searchParams }: { searchParams: { antigo?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  // o módulo agora é o Kotta; esta tela fica guardada pras plantas antigas
  const cadLab = (await cadLabAccess()).allowed
  if (cadLab && !searchParams.antigo) redirect('/dashboard/kotta')
  const plans = await listPlans()
  return <ProjectReadingListPage plans={plans as any[]} cadLab={cadLab} />
}
