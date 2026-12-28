// Desfaz uma solicitação recém-criada cuja etapa falhou. Fica fora dos arquivos
// 'use server' de propósito: não pode ser chamada direto pelo navegador.
import { createAdminClient } from '@/lib/supabase/admin'

export async function discardNewSolicitation(solicitationId: string): Promise<void> {
  const db = createAdminClient()
  await db.from('quotes').delete().eq('solicitation_id', solicitationId)
  const { error } = await db.from('solicitations').delete().eq('id', solicitationId)
  if (error) console.error('[discardNewSolicitation]', error.message)
}
