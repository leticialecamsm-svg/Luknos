import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { dispatchDueScheduled } from '@/lib/crm-scheduled'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Chamado pelo pg_cron a cada minuto quando há mensagem agendada vencida
// (cabeçalho x-cron-secret, tabela internal_cron_secrets 'crm-scheduled').
export async function POST(req: NextRequest) {
  const given = req.headers.get('x-cron-secret')
  const { data: sec } = await createAdminClient().from('internal_cron_secrets').select('secret').eq('name', 'crm-scheduled').maybeSingle()
  if (!given || !sec?.secret || given !== sec.secret) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  return NextResponse.json(await dispatchDueScheduled())
}
