'use server'

import { createAdminClient } from '@/lib/supabase/admin'

export async function toggleBlackFriday(quoteId: string, value: boolean) {
  const { error } = await createAdminClient()
    .from('quotes')
    .update({ is_black_friday: value })
    .eq('id', quoteId)
  if (error) return { error: error.message }
  return { error: null }
}

export type BlackFridayRow = {
  id: string
  number: number
  quoted_value: number | null
  is_black_friday: boolean
  solicitation_id: string | null
  sol_number: number | null
  client_name: string | null
  architect_name: string | null
  temperature: string | null
  final_value: number | null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadBlackFridayData(): Promise<any[]> {
  const db = createAdminClient()

  const { data } = await db
    .from('quotes')
    .select(`
      id, number, quoted_value, is_black_friday, solicitation_id,
      solicitation:solicitation_id(
        number,
        client:client_id(name),
        architect:architect_id(name),
        deleted_at
      ),
      negotiation:negotiations(temperature, final_value),
      proposals:quote_proposals(value)
    `)
    .order('number', { ascending: false })

  return ((data ?? []) as any[])
    .map((q: any) => {
      const sol = q.solicitation
      if (sol?.deleted_at) return null
      const neg = Array.isArray(q.negotiation) ? q.negotiation[0] : q.negotiation
      const temp = neg?.temperature ?? null
      if (!temp || temp === 'lost' || temp === 'closed') return null
      // valor: final_value > quoted_value > maior proposta
      const proposals = (Array.isArray(q.proposals) ? q.proposals : []) as { value: string | number }[]
      const maxProposal = proposals.length
        ? Math.max(...proposals.map(p => Number(p.value)))
        : null
      const resolvedValue = neg?.final_value != null
        ? Number(neg.final_value)
        : q.quoted_value != null
          ? Number(q.quoted_value)
          : maxProposal
      return {
        id: q.id,
        number: q.number,
        quoted_value: resolvedValue,
        is_black_friday: q.is_black_friday ?? false,
        solicitation_id: q.solicitation_id,
        sol_number: sol?.number ?? null,
        client_name: sol?.client?.name ?? null,
        architect_name: sol?.architect?.name ?? null,
        temperature: temp,
        final_value: null,
      } satisfies BlackFridayRow
    })
    .filter((r: any) => r !== null)
    .sort((a: any, b: any) => (a.architect_name ?? 'ZZZZ').localeCompare(b.architect_name ?? 'ZZZZ', 'pt-BR'))
}
