import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CadLab } from '@/components/project-reading/CadLab'
import { CadAccessCard } from '@/components/project-reading/CadAccessCard'
import { cadLabAccess } from '@/lib/project-reading/cad-access'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Kotta — Luknos' }

// A dona sempre entra e escolhe no card quem mais usa; quem ainda não foi liberado segue no leitor de PDF.
export default async function KottaPage() {
  const a = await cadLabAccess()
  if (!a.userId) redirect('/auth/login')
  if (!a.allowed) redirect('/dashboard/project-reading')
  return <CadLab acesso={
    <div className="flex items-center gap-3 whitespace-nowrap">
      {a.owner && <CadAccessCard />}
      <Link href="/dashboard/project-reading?antigo=1" className="text-xs text-navy-muted underline hover:text-navy">Plantas antigas em PDF</Link>
    </div>
  } />
}
