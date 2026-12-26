import { redirect } from 'next/navigation'

// endereço antigo do laboratório: os links salvos continuam abrindo o mesmo desenho
export default function CadLabPage({ searchParams }: { searchParams: { d?: string } }) {
  redirect(searchParams.d ? `/dashboard/kotta?d=${encodeURIComponent(searchParams.d)}` : '/dashboard/kotta')
}
