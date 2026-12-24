'use client'

import { useState, useTransition } from 'react'
import { Loader2, Save } from 'lucide-react'
import { saveAutoflow, type AutoflowConfig, type AutoflowSession } from '@/lib/crm-autoflow-actions'
import { useToast } from '@/components/ui/Toast'
import { cn } from '@/lib/utils'

interface Data { enabled: boolean; instanceId: string | null; config: AutoflowConfig; instances: { id: string; label: string }[]; recent: AutoflowSession[] }

const dateFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Maceio', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const STEP: Record<string, string> = { region: 'Esperando a região', type: 'Esperando o tipo de obra', files: 'Esperando os arquivos', done: 'Concluído' }

const field = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/20'

export function CrmAutoflow({ initial }: { initial: Data }) {
  const toast = useToast()
  const [enabled, setEnabled] = useState(initial.enabled)
  const [instanceId, setInstanceId] = useState(initial.instanceId ?? '')
  const [cfg, setCfg] = useState<AutoflowConfig>(initial.config)
  const [pending, start] = useTransition()

  const setRegion = (patch: Partial<AutoflowConfig['region']>) => setCfg((c) => ({ ...c, region: { ...c.region, ...patch } }))
  const optionsText = (o: string[]) => o.join('\n')
  const parseOptions = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean)

  const save = () => start(async () => {
    const res = await saveAutoflow({ enabled, instanceId: instanceId || null, config: cfg })
    if ('error' in res && res.error) toast.error('NÃO SALVOU', res.error)
    else toast.success('SALVO', enabled ? 'Atendimento automático ligado' : 'Atendimento automático desligado')
  })

  return (
    <div className="max-w-3xl space-y-5 pb-10">
      <div>
        <h1 className="text-lg font-semibold text-gray-900">Atendimento automático (tráfego pago)</h1>
        <p className="text-sm text-gray-500 mt-1">
          Quando alguém chega por um anúncio, o CRM manda enquetes (região, tipo de obra e arquivos do projeto) e responde conforme os votos.
          Funciona uma vez por conversa, a qualquer hora.
        </p>
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <label className="flex items-center gap-3 cursor-pointer">
          <button
            type="button" role="switch" aria-checked={enabled} onClick={() => setEnabled(!enabled)}
            className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', enabled ? 'bg-emerald-500' : 'bg-gray-300')}
          >
            <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', enabled ? 'left-[22px]' : 'left-0.5')} />
          </button>
          <span className="text-sm font-medium text-gray-900">{enabled ? 'Ligado' : 'Desligado'}</span>
        </label>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Número que envia as mensagens</label>
          <select value={instanceId} onChange={(e) => setInstanceId(e.target.value)} className={field}>
            <option value="">Escolha…</option>
            {initial.instances.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
          </select>
        </div>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <h2 className="text-sm font-semibold text-gray-900">1. Região</h2>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Pergunta (primeira mensagem)</label>
          <textarea rows={3} value={cfg.region.question} onChange={(e) => setRegion({ question: e.target.value })} className={field} />
        </div>
        {cfg.region.options.map((o) => (
          <div key={o}>
            <label className="block text-xs font-medium text-gray-600 mb-1">Resposta para “{o}”</label>
            <textarea rows={3} value={cfg.region.replies[o] ?? ''} onChange={(e) => setRegion({ replies: { ...cfg.region.replies, [o]: e.target.value } })} className={field} />
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <h2 className="text-sm font-semibold text-gray-900">2. Tipo de obra</h2>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Pergunta</label>
          <textarea rows={2} value={cfg.type.question} onChange={(e) => setCfg({ ...cfg, type: { ...cfg.type, question: e.target.value } })} className={field} />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Opções (uma por linha)</label>
          <textarea rows={4} defaultValue={optionsText(cfg.type.options)} onBlur={(e) => setCfg({ ...cfg, type: { ...cfg.type, options: parseOptions(e.target.value) } })} className={field} />
        </div>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <h2 className="text-sm font-semibold text-gray-900">3. Arquivos do projeto (pode marcar mais de uma)</h2>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Pergunta</label>
          <textarea rows={2} value={cfg.files.question} onChange={(e) => setCfg({ ...cfg, files: { ...cfg.files, question: e.target.value } })} className={field} />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Opções (uma por linha)</label>
          <textarea rows={6} defaultValue={optionsText(cfg.files.options)} onBlur={(e) => setCfg({ ...cfg, files: { ...cfg.files, options: parseOptions(e.target.value) } })} className={field} />
        </div>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <h2 className="text-sm font-semibold text-gray-900">Mensagem final</h2>
        <textarea rows={4} value={cfg.final} onChange={(e) => setCfg({ ...cfg, final: e.target.value })} className={field} />
      </section>

      <button
        type="button" onClick={save} disabled={pending}
        className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salvar
      </button>

      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-gray-900 mb-2">Últimos atendimentos automáticos</h2>
        {initial.recent.length === 0 ? (
          <p className="text-sm text-gray-500">Nenhum ainda.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {initial.recent.map((r) => (
              <li key={r.id} className="py-2 text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <a href={`/crm/conversas?c=${r.conversation_id}`} className="font-medium text-gray-900 hover:underline">{r.contact}</a>
                  <span className="text-xs text-gray-400">{dateFmt.format(new Date(r.created_at))}</span>
                </div>
                <p className="text-xs text-gray-500">
                  {STEP[r.step] ?? r.step}
                  {r.answers.region ? ` · ${r.answers.region}` : ''}
                  {r.answers.type ? ` · ${r.answers.type}` : ''}
                  {r.answers.files?.length ? ` · ${r.answers.files.join(', ')}` : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
