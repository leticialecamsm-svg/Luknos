'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

// Atendimento automático de quem chega por anúncio (enquetes + respostas). Só administrador.
// A lógica de envio fica na Edge Function crm-autoflow; aqui só se liga/desliga e edita os textos.

export interface AutoflowConfig {
  region: { question: string; options: string[]; replies: Record<string, string> }
  type: { question: string; options: string[] }
  files: { question: string; options: string[] }
  final: string
}

export interface AutoflowSession {
  id: string
  created_at: string
  step: string
  answers: { region?: string; type?: string; files?: string[] }
  conversation_id: string
  contact: string
}

async function ensureAdminUser() {
  const supabase = createClient()
  const { data: claims } = await supabase.auth.getClaims()
  const sub = claims?.claims?.sub as string | undefined
  if (!sub) return null
  const { data: p } = await supabase.from('users').select('role, active').eq('id', sub).single()
  if (!p || p.role !== 'admin' || p.active === false) return null
  return sub
}

export async function getAutoflow() {
  if (!(await ensureAdminUser())) return { error: 'Sem permissão' as const }
  const admin = createAdminClient()
  const [{ data: s }, { data: inst }, { data: sessions }] = await Promise.all([
    admin.from('crm_autoflow_settings').select('enabled, instance_id, config').eq('id', 1).maybeSingle(),
    admin.from('crm_instances').select('id, label').eq('is_active', true).order('label'),
    admin.from('crm_autoflow_sessions')
      .select('id, created_at, step, answers, conversation_id, crm_conversations(contact_name_cache, remote_jid, contacts(name))')
      .order('created_at', { ascending: false }).limit(15),
  ])
  if (!s) return { error: 'Configuração não encontrada' as const }
  const recent: AutoflowSession[] = (sessions ?? []).map((r: any) => ({
    id: r.id,
    created_at: r.created_at,
    step: r.step,
    answers: r.answers ?? {},
    conversation_id: r.conversation_id,
    contact: r.crm_conversations?.contacts?.name ?? r.crm_conversations?.contact_name_cache ?? String(r.crm_conversations?.remote_jid ?? '').split('@')[0],
  }))
  return {
    enabled: s.enabled as boolean,
    instanceId: s.instance_id as string | null,
    config: s.config as AutoflowConfig,
    instances: (inst ?? []) as { id: string; label: string }[],
    recent,
  }
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const cleanOpts = (v: unknown, max: number) => (Array.isArray(v) ? v.map((o) => clean(o, 100)).filter(Boolean).slice(0, max) : [])

export async function saveAutoflow(input: { enabled: boolean; instanceId: string | null; config: AutoflowConfig }) {
  const uid = await ensureAdminUser()
  if (!uid) return { error: 'Sem permissão' }
  const c = input.config
  // as opções da região são fixas: as respostas são ligadas ao nome de cada uma
  const regionOptions = ['Maceió', 'Outra cidade de Alagoas', 'Outro estado']
  const config: AutoflowConfig = {
    region: {
      question: clean(c.region?.question, 250),
      options: regionOptions,
      replies: Object.fromEntries(regionOptions.map((o) => [o, clean(c.region?.replies?.[o], 1500)])),
    },
    type: { question: clean(c.type?.question, 250), options: cleanOpts(c.type?.options, 12) },
    files: { question: clean(c.files?.question, 250), options: cleanOpts(c.files?.options, 12) },
    final: clean(c.final, 1500),
  }
  if (!config.region.question || !config.type.question || !config.files.question) return { error: 'Preencha as três perguntas.' }
  if (config.type.options.length < 2 || config.files.options.length < 2) return { error: 'Cada enquete precisa de pelo menos 2 opções.' }
  if (input.enabled && !input.instanceId) return { error: 'Escolha o número que vai enviar as mensagens.' }
  const { error } = await createAdminClient().from('crm_autoflow_settings').upsert({
    id: 1, enabled: input.enabled, instance_id: input.instanceId, config, updated_at: new Date().toISOString(), updated_by: uid,
  })
  if (error) return { error: error.message }
  revalidatePath('/crm/automacao')
  return { ok: true }
}
