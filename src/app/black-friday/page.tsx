import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { loadBlackFridayData } from './actions'
import { BlackFridayClient } from './BlackFridayClient'

export const dynamic = 'force-dynamic'

export default async function BlackFridayPage() {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) redirect('/login')

  const rows = await loadBlackFridayData()
  return <BlackFridayClient rows={rows} />
}
