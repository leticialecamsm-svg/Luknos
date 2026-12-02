import { notFound, redirect } from 'next/navigation'
import { CadLab } from '@/components/project-reading/CadLab'
import { CadAccessCard } from '@/components/project-reading/CadAccessCard'
import { cadLabAccess } from '@/lib/project-reading/cad-access'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Laboratório CAD — Luknos' }

// Protótipo sem link no menu: a dona sempre entra e escolhe no card quem mais pode usar.
export default async function CadLabPage() {
  const a = await cadLabAccess()
  if (!a.userId) redirect('/auth/login')
  if (!a.allowed) notFound()
  return (
    <div className="space-y-3">
      {a.owner && <CadAccessCard />}
      <CadLab />
    </div>
  )
}
