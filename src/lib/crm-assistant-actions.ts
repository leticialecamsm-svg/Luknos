'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

const STATUSES = ['aberto', 'feito', 'descartado'] as const
export type ActionItemStatus = (typeof STATUSES)[number]

// Marca um item da "Minha pauta" como feito/descartado ou reabre. A regra do banco (RLS)
// só deixa a dona do item mexer nele.
export async function setActionItemStatus(id: string, status: ActionItemStatus) {
  if (!STATUSES.includes(status)) return { error: 'Situação inválida' }
  const supabase = createClient()
  const now = new Date().toISOString()
  const patch = status === 'aberto'
    ? { status, closed_by: null, closed_note: null, closed_at: null, updated_at: now }
    : { status, closed_by: 'usuario', closed_at: now, updated_at: now }
  const { data, error } = await supabase.from('crm_action_items').update(patch).eq('id', id).select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'Item não encontrado ou sem permissão' }
  revalidatePath('/crm/pauta')
  return { ok: true }
}
