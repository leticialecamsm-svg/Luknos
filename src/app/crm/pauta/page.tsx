import { createClient } from '@/lib/supabase/server'
import { MinhaPauta, type PautaItem } from '@/components/crm/MinhaPauta'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Minha pauta — CRM Luknos' }

export default async function Page() {
  // o layout do CRM já garante o acesso; cada pessoa só vê a própria pauta (RLS)
  const supabase = createClient()
  const { data: claims } = await supabase.auth.getClaims()
  const userId = claims!.claims.sub as string
  const since = new Date(Date.now() - 7 * 86400_000).toISOString()

  const [{ data: watch }, { data: open }, { data: closed }] = await Promise.all([
    supabase.from('crm_assistant_watch').select('instance_id, crm_instances(label)').eq('owner_user_id', userId),
    supabase
      .from('crm_action_items')
      .select('id, conversation_id, category, urgency, title, detail, status, closed_by, closed_note, created_at, updated_at, closed_at, crm_conversations(contact_name_cache, contact_photo_url, remote_jid)')
      .eq('owner_user_id', userId)
      .eq('status', 'aberto')
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('crm_action_items')
      .select('id, conversation_id, category, urgency, title, detail, status, closed_by, closed_note, created_at, updated_at, closed_at, crm_conversations(contact_name_cache, contact_photo_url, remote_jid)')
      .eq('owner_user_id', userId)
      .neq('status', 'aberto')
      .gte('closed_at', since)
      .order('closed_at', { ascending: false })
      .limit(100),
  ])

  const toItem = (r: any): PautaItem => ({
    id: r.id,
    conversationId: r.conversation_id,
    category: r.category,
    urgency: r.urgency,
    title: r.title,
    detail: r.detail,
    status: r.status,
    closedBy: r.closed_by,
    closedNote: r.closed_note,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    closedAt: r.closed_at,
    contactName: r.crm_conversations?.contact_name_cache || (r.crm_conversations?.remote_jid ?? '').split('@')[0] || 'Contato',
    contactPhoto: r.crm_conversations?.contact_photo_url ?? null,
  })

  return (
    <MinhaPauta
      numbers={(watch ?? []).map((w: any) => w.crm_instances?.label).filter(Boolean)}
      open={(open ?? []).map(toItem)}
      closed={(closed ?? []).map(toItem)}
    />
  )
}
