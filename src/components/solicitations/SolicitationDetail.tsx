'use client'

// Tela de detalhe da Solicitação. Layout único em todas as abas: hero no topo,
// coluna fixa à esquerda (Detalhes + Histórico) e, à direita, as abas de etapa.
// - Orçamento: QuoteDetail de sempre (showNegotiation=false; os anexos do
//   orçamento já vivem na coluna direita dele).
// - Negociação: NegotiationSection de sempre.
// - Demais etapas: painel "Planejado / Concluído + Arquivos" (StagePanel),
//   reaproveitando todas as server actions de criar/editar/excluir/status.

import { AudioPlayer } from '@/components/crm/AudioPlayer'
import { useState, useTransition, useRef, useEffect } from 'react'
import { ChevronLeft, ChevronDown, Truck, Calendar, CalendarDays, Ruler, ShoppingCart, Wrench, HeartHandshake, Star, Plus, MapPin, FileText, HandCoins, Package, HeartPulse, Crosshair, LayoutDashboard, Check, Clock, MessageSquare, Image as ImageIcon, FileAudio, FileVideo, File as FileIcon, ArrowRight, CheckSquare, CalendarClock, BookOpen } from 'lucide-react'
import Link from 'next/link'
import { Tabs, type TabItem } from '@/components/ui/Tabs'
import { NegotiationSection } from '@/components/quotes/NegotiationSection'
import { QuoteTab } from '@/components/solicitations/QuoteTab'
import { formatDate, cn } from '@/lib/utils'
import {
  SHIPMENT_STATUS_LABEL, SHIPMENT_PRIORITY_LABEL, SHIPMENT_DELIVERY_TYPE_LABEL,
  SHIPMENT_STATUS_COLOR, SHIPMENT_PRIORITY_COLOR,
} from '@/types'
import type { SolicitationView } from '@/lib/solicitations/actions'
import { PROJECT_TITLE, stageOfKind, type ProjectKind } from '@/lib/solicitations/project-kinds'
import {
  savePurchaseChecklistItem, deletePurchaseChecklistItem, updatePurchaseChecklistItemStatus,
  saveInstallationTracking, deleteInstallationTracking,
  savePostSaleFollowup, deletePostSaleFollowup,
  createVisitForSolicitation, createDesignProjectForSolicitation,
  updateShipmentForSolicitation, updateVisitForSolicitation,
  updateDesignProjectDeliveryDateForSolicitation, updateDesignProjectDescriptionForSolicitation,
  updateDesignProjectStatusForSolicitation, deleteVisitForSolicitation, deleteDesignProjectForSolicitation,
  deleteShipmentForSolicitation, createShipmentForSolicitation, updateShipmentAddressDate,
} from '@/lib/solicitations/actions'
import { RichTextEditor, RichTextView } from '@/components/solicitations/RichTextEditor'
import { SolicitationTasksTab } from '@/components/solicitations/SolicitationTasksTab'
import { SolicitationSchedules } from '@/components/solicitations/SolicitationSchedules'
import { SolicitationDocumentsTab } from '@/components/solicitations/SolicitationDocumentsTab'
import { useConfirm } from '@/components/ui/useConfirm'
import { isStageDone, splitPlannedDone } from '@/lib/solicitations/stages'
import { SolicitationHero, StagePipeline, SolicitationSidebar } from '@/components/solicitations/SolicitationOverview'
import { avatarColor } from '@/lib/avatar-color'
import { RecordRow, StagePanel, StatusSelect } from '@/components/solicitations/StageRecords'
import { StageResponsibles } from '@/components/solicitations/StageResponsibles'
import { StageLinks } from '@/components/solicitations/StageLinks'
import { ReceiptButton } from '@/components/solicitations/ReceiptButton'
import { Select } from '@/components/ui/Select'
import { SupplierLogo } from '@/components/pricing/SupplierLogo'

type Team = SolicitationView['team']
type CrmMsg = SolicitationView['crmMessages'][string][number]

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="text-sm text-gray-400 italic py-6 text-center">{children}</div>
}

const FIELD_LABEL: Record<string, string> = {
  file: 'Arquivo', observation: 'Observação', location: 'Localização', contact: 'Contato',
}
const FIELD_COLOR: Record<string, string> = {
  file: 'bg-blue-50 text-blue-700 border-blue-200',
  observation: 'bg-gray-50 text-gray-600 border-gray-200',
  location: 'bg-green-50 text-green-700 border-green-200',
  contact: 'bg-purple-50 text-purple-700 border-purple-200',
}

// Transforma URLs do texto em links clicáveis (abre em nova aba).
function LinkifiedText({ text }: { text: string }) {
  const parts = text.split(/((?:https?:\/\/|www\.)[^\s<>"]+)/gi)
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return part
        const m = /[.,;:!?)\]]+$/.exec(part)
        const url = m ? part.slice(0, part.length - m[0].length) : part
        const tail = m ? m[0] : ''
        const href = /^www\./i.test(url) ? `https://${url}` : url
        return (
          <span key={i}>
            <a href={href} target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline hover:text-indigo-800 break-all">{url}</a>
            {tail}
          </span>
        )
      })}
    </>
  )
}

function CrmMessagesSection({ msgs }: { msgs: CrmMsg[]; solicitationId: string; stage: string }) {
  const [showAll, setShowAll] = useState(false)
  if (!msgs?.length) return null

  const title = (m: CrmMsg) => {
    if (m.messageType === 'text' || m.messageType === 'extended_text') return m.body?.slice(0, 400) ?? '…'
    if (m.messageType === 'image') return m.fileName ?? 'Imagem'
    if (m.messageType === 'video') return m.fileName ?? 'Vídeo'
    if (m.messageType === 'audio' || m.messageType === 'ptt') return m.fileName ?? 'Áudio'
    if (m.messageType === 'document') return m.fileName ?? 'Documento'
    if (m.messageType === 'location') return 'Localização compartilhada'
    if (m.messageType === 'contact') return m.body ?? 'Cartão de contato'
    return m.fileName ?? m.messageType
  }

  const fmt = (iso: string) => new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo',
  })

  const convIds = Array.from(new Set(msgs.map((m) => m.conversationId).filter((x): x is string => !!x)))

  return (
    <div className="mt-4 mb-1">
      <div className="flex items-center gap-2 mb-2">
        <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
          Registros do WhatsApp ({msgs.length})
        </span>
        {convIds.length > 0 && (
          <div className="ml-auto flex gap-2">
            {convIds.map((cid) => (
              <Link key={cid} href={`/crm/conversas?c=${cid}`} className="text-[11px] text-indigo-500 hover:text-indigo-700 flex items-center gap-0.5">
                Abrir no CRM <ArrowRight className="w-3 h-3" />
              </Link>
            ))}
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        {msgs.slice(0, showAll ? msgs.length : 5).map((m) => (
          <div key={m.id} className={cn(
            'rounded-lg border px-2.5 py-2 text-xs',
            m.direction === 'outbound' ? 'bg-green-50 border-green-100' : 'bg-white border-gray-200'
          )}>
            <div className="flex items-center gap-1.5 mb-1">
              <span className={cn('inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded border', FIELD_COLOR[m.field] ?? FIELD_COLOR.observation)}>
                {FIELD_LABEL[m.field] ?? m.field}
              </span>
              <span className="text-gray-400 text-[10px] ml-auto whitespace-nowrap">
                {m.direction === 'outbound' ? 'Enviado' : 'Recebido'} · {fmt(m.createdAt)}
              </span>
            </div>
            {m.mediaUrl && m.messageType === 'image' && (
              <a href={m.mediaUrl} target="_blank" rel="noopener noreferrer">
                <img
                  src={m.mediaUrl}
                  alt={m.fileName ?? 'Imagem'}
                  loading="lazy"
                  onError={(e) => { e.currentTarget.style.display = 'none' }}
                  className="mt-1 mb-1 rounded max-h-[120px] w-auto object-contain"
                />
              </a>
            )}
            {m.mediaUrl && (m.messageType === 'audio' || m.messageType === 'ptt') ? (
              <div className="max-w-md py-0.5"><AudioPlayer src={m.mediaUrl} mimeType={m.mimeType} fileName={m.fileName} /></div>
            ) : m.mediaUrl && m.messageType === 'video' ? (
              <video src={m.mediaUrl} controls playsInline preload="metadata" className="rounded max-h-[220px] max-w-full" />
            ) : m.mediaUrl && m.messageType !== 'image' ? (
              <a href={m.mediaUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline line-clamp-2 break-words leading-snug">{title(m)}</a>
            ) : (m.messageType === 'text' || m.messageType === 'extended_text') ? (
              <p className="text-gray-700 line-clamp-4 break-words whitespace-pre-line leading-snug"><LinkifiedText text={title(m)} /></p>
            ) : (
              <p className="text-gray-700 line-clamp-2 break-words leading-snug">{title(m)}</p>
            )}
            <p className="text-gray-400 text-[10px] mt-1">Vinculado em {fmt(m.linkedAt)}</p>
          </div>
        ))}
        {msgs.length > 5 && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="w-full text-[11px] font-medium text-indigo-600 hover:text-indigo-800 text-center pt-1">
            {showAll ? 'Mostrar menos' : `Ver mais ${msgs.length - 5} registro(s)`}
          </button>
        )}
      </div>
    </div>
  )
}

function Card({ children, className, style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return <div className={cn('card p-4', className)} style={style}>{children}</div>
}

function FormHeading({ icon: Icon, children }: { icon: any; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-3 text-brand-700">
      <Icon className="w-4 h-4" />
      <h3 className="eyebrow !text-brand-700">{children}</h3>
    </div>
  )
}

function InlineEdit({ children }: { children: React.ReactNode }) {
  return <div className="space-y-2 bg-surface-secondary/60 rounded-card p-3 mt-2">{children}</div>
}

// "Responsável • etapa" — autor resolvido pela lista de equipe da Solicitação.
function metaLine(team: Team, createdBy: string | null | undefined, stage: string) {
  const who = team.find(u => u.id === createdBy)?.name
  return `${who ?? 'Sem responsável'} • ${stage}`
}

// ── Cores/labels de status (inalterados) ──────────────────────────────────

const VISIT_STATUS_LABEL: Record<string, string> = {
  to_schedule: 'A agendar', scheduled: 'Agendada', done: 'Realizada', not_needed: 'Não necessária',
}
const VISIT_STATUS_COLOR: Record<string, { bg: string; text: string; accent: string }> = {
  to_schedule: { bg: 'bg-gray-100', text: 'text-gray-600', accent: '#9ca3af' },
  scheduled: { bg: 'bg-blue-50', text: 'text-blue-700', accent: '#3b82f6' },
  done: { bg: 'bg-green-50', text: 'text-green-700', accent: '#22c55e' },
  not_needed: { bg: 'bg-gray-100', text: 'text-gray-500', accent: '#9ca3af' },
}
const PROJECT_STATUS_LABEL: Record<string, string> = { fila: 'Na fila', em_andamento: 'Em andamento', concluido: 'Concluído' }
const PROJECT_STATUS_COLOR: Record<string, { bg: string; text: string; accent: string }> = {
  fila: { bg: 'bg-gray-100', text: 'text-gray-600', accent: '#9ca3af' },
  em_andamento: { bg: 'bg-amber-50', text: 'text-amber-700', accent: '#f59e0b' },
  concluido: { bg: 'bg-green-50', text: 'text-green-700', accent: '#22c55e' },
}
const PURCHASE_STATUS_LABEL: Record<string, string> = { a_pedir: 'A pedir', pedido: 'Pedido', recebido: 'Recebido' }
const PURCHASE_STATUS_COLOR: Record<string, { bg: string; text: string; accent: string }> = {
  a_pedir: { bg: 'bg-gray-100', text: 'text-gray-600', accent: '#9ca3af' },
  pedido: { bg: 'bg-amber-50', text: 'text-amber-700', accent: '#f59e0b' },
  recebido: { bg: 'bg-green-50', text: 'text-green-700', accent: '#22c55e' },
}
const SHIPMENT_STATUS_ACCENT: Record<string, string> = {
  queued: '#9ca3af', in_progress: '#f59e0b', awaiting_material: '#f59e0b', completed: '#22c55e', delivered: '#22c55e',
}
const INSTALLATION_STATUS_LABEL: Record<string, string> = {
  agendada: 'Agendada', em_andamento: 'Em andamento', concluida: 'Concluída', com_pendencia: 'Com pendência',
}
const INSTALLATION_STATUS_COLOR: Record<string, { bg: string; text: string; accent: string }> = {
  agendada: { bg: 'bg-blue-50', text: 'text-blue-700', accent: '#3b82f6' },
  em_andamento: { bg: 'bg-amber-50', text: 'text-amber-700', accent: '#f59e0b' },
  concluida: { bg: 'bg-green-50', text: 'text-green-700', accent: '#22c55e' },
  com_pendencia: { bg: 'bg-red-50', text: 'text-red-700', accent: '#ef4444' },
}

export function SolicitationDetail({
  solicitation,
  primaryQuote,
  primaryQuoteActivities,
  initialTab,
}: {
  initialTab?: string
  solicitation: SolicitationView
  primaryQuote: any | null
  primaryQuoteActivities: any[]
}) {
  const headBg = '#ffffff'
  const STAGE_IDS = ['visita', 'projeto', 'orcamento', 'negociacao', 'alocacao', 'compra', 'expedicao', 'instalacao', 'posVenda']
  const doneMap = Object.fromEntries(STAGE_IDS.map(id => [id, isStageDone(id, solicitation)]))
  const doneCount = Object.values(doneMap).filter(Boolean).length
  // Denominador = só etapas com pelo menos um registro (solicitation.tabs).
  const startedCount = STAGE_IDS.filter(id => solicitation.tabs[id as keyof typeof solicitation.tabs]).length

  function label(id: string, text: string) {
    return doneMap[id] ? `✓ ${text}` : text
  }

  const ALL_TAB_IDS = ['visao-geral', ...STAGE_IDS]
  const [activeTab, setActiveTab] = useState(
    initialTab && ALL_TAB_IDS.includes(initialTab) ? initialTab : 'visao-geral'
  )
  const team = solicitation.team
  const sid = solicitation.id

  const visits = splitPlannedDone('visita', solicitation.visits)
  const budgetProjects = solicitation.designProjects.filter((p: any) => stageOfKind(p.kind) === 'projeto')
  const allocationProjects = solicitation.designProjects.filter((p: any) => stageOfKind(p.kind) === 'alocacao')
  const projects = splitPlannedDone('projeto', budgetProjects)
  const allocations = splitPlannedDone('alocacao', allocationProjects)
  const purchases = splitPlannedDone('compra', solicitation.purchaseChecklistItems)
  const shipments = splitPlannedDone('expedicao', solicitation.shipments)
  const installs = splitPlannedDone('instalacao', solicitation.installationTrackings)
  const postSales = splitPlannedDone('posVenda', solicitation.postSaleFollowups)

  // ── Conteúdo da Visão Geral ─────────────────────────────────────────────
  const overviewStages = STAGE_IDS.map(id => {
    const label = { visita: 'Visita', projeto: 'Projeto para orçamento', orcamento: 'Orçamento', negociacao: 'Negociação', alocacao: 'Alocação de pontos', compra: 'Compra', expedicao: 'Separação e entrega', instalacao: 'Instalação', posVenda: 'Pós-venda' }[id] ?? id
    const icons: Record<string, any> = { visita: MapPin, projeto: Ruler, orcamento: FileText, negociacao: HandCoins, alocacao: Crosshair, compra: ShoppingCart, expedicao: Package, instalacao: Wrench, posVenda: HeartPulse }
    const hasRecords = !!solicitation.tabs[id as keyof typeof solicitation.tabs] || (solicitation.crmMessages?.[id]?.length ?? 0) > 0
    const isDone = doneMap[id]
    return { id, label, icon: icons[id], hasRecords, isDone }
  })

  const overviewContent = (
    <div className="space-y-4">
      <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold">Etapas desta solicitação</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {overviewStages.map(st => {
          const Icon = st.icon
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => setActiveTab(st.id)}
              disabled={!st.hasRecords}
              className={cn(
                'flex flex-col items-start gap-1.5 rounded-xl p-3 text-left transition-shadow',
                st.hasRecords ? 'hover:shadow-sm cursor-pointer' : 'opacity-40 cursor-default',
                st.isDone ? 'bg-green-50 border border-green-200' : st.hasRecords ? 'bg-amber-50 border border-amber-200' : 'bg-gray-50 border border-gray-200'
              )}
            >
              <div className="flex items-center gap-1.5 w-full">
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: st.isDone ? '#16a34a' : st.hasRecords ? '#d97706' : '#9ca3af' }} />}
                <span className="text-[11.5px] font-semibold truncate" style={{ color: st.isDone ? '#15803d' : st.hasRecords ? '#92400e' : '#9ca3af' }}>
                  {st.label}
                </span>
                {st.isDone && <Check className="ml-auto w-3 h-3 text-green-600 shrink-0" />}
                {!st.isDone && st.hasRecords && <Clock className="ml-auto w-3 h-3 text-amber-600 shrink-0" />}
              </div>
              <span className="text-[10px]" style={{ color: st.isDone ? '#15803d' : st.hasRecords ? '#78350f' : '#9ca3af' }}>
                {st.isDone ? 'Concluído' : st.hasRecords ? 'Em andamento' : 'Sem registro'}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )

  // Wrapper que injeta o widget de Responsáveis no topo direito de cada aba de etapa.
  function withResponsibles(stage: string, stageLabel: string, content: React.ReactNode) {
    const crmMsgs = solicitation.crmMessages?.[stage] ?? []
    return (
      <>
        <div className="flex items-start justify-between gap-x-4 gap-y-2 mb-3 -mt-1 flex-wrap">
          <StageLinks
            solicitationId={sid}
            stage={stage}
            stageLabel={stageLabel}
            clientId={solicitation.clientId}
            links={solicitation.stageLinks[stage] ?? []}
          />
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">Responsáveis</span>
            <StageResponsibles
              solicitationId={sid}
              stage={stage}
              stageLabel={stageLabel}
              responsibles={solicitation.stageResponsibles[stage] ?? []}
            />
          </div>
        </div>
        {content}
        {crmMsgs.length > 0 && (
          <CrmMessagesSection msgs={crmMsgs} solicitationId={sid} stage={stage} />
        )}
      </>
    )
  }

  const items: TabItem[] = [
    {
      id: 'visao-geral',
      label: 'Visão geral',
      icon: LayoutDashboard,
      content: overviewContent,
    },
    {
      id: 'visita',
      label: label('visita', 'Visita'),
      icon: MapPin,
      badge: solicitation.visits.length,
      content: withResponsibles('visita', 'Visita', (
        <StagePanel
          stage="visita" solicitationId={sid}
          planned={visits.planned.map(v => <VisitRow key={v.id} visit={v} solicitationId={sid} team={team} />)}
          done={visits.done.map(v => <VisitRow key={v.id} visit={v} solicitationId={sid} team={team} />)}
          emptyPlanned="Nenhuma visita planejada." emptyDone="Nenhuma visita concluída ainda."
          addLabel="Adicionar visita"
          renderAddForm={close => <AddVisitForm solicitation={solicitation} onClose={close} />}
        />
      )),
    },
    {
      id: 'projeto',
      label: label('projeto', 'Projeto para orçamento'),
      icon: Ruler,
      badge: budgetProjects.length,
      content: withResponsibles('projeto', 'Projeto para orçamento', (
        <StagePanel
          stage="projeto" solicitationId={sid}
          planned={projects.planned.map(p => <ProjectRow key={p.id} project={p} solicitationId={sid} team={team} />)}
          done={projects.done.map(p => <ProjectRow key={p.id} project={p} solicitationId={sid} team={team} />)}
          emptyPlanned="Nenhum projeto em andamento." emptyDone="Nenhum projeto concluído ainda."
          addLabel="Adicionar projeto para orçamento"
          renderAddForm={close => <AddProjectForm solicitation={solicitation} kind="elaboracao" onClose={close} />}
        />
      )),
    },
    {
      id: 'orcamento',
      label: label('orcamento', 'Orçamento'),
      icon: FileText,
      badge: solicitation.quotes.length,
      content: withResponsibles('orcamento', 'Orçamento', (
        <QuoteTab solicitation={solicitation} quote={primaryQuote} />
      )),
    },
    {
      id: 'negociacao',
      label: label('negociacao', 'Negociação'),
      icon: HandCoins,
      badge: solicitation.negotiations.length,
      content: withResponsibles('negociacao', 'Negociação', (
        <>
          <div className="flex justify-end mb-3">
            <ReceiptButton
              clientName={solicitation.clientName}
              value={primaryQuote?.final_value ?? null}
              solicitationNumber={solicitation.number}
            />
          </div>
          {primaryQuote ? (
            <NegotiationSection
              quote={primaryQuote}
              negociacaoResponsibles={solicitation.stageResponsibles['negociacao'] ?? []}
            />
          ) : (
            <Empty>Nenhuma negociação vinculada a esta solicitação.</Empty>
          )}
        </>
      )),
    },
    {
      id: 'alocacao',
      label: label('alocacao', 'Alocação de pontos'),
      icon: Crosshair,
      badge: allocationProjects.length,
      content: withResponsibles('alocacao', 'Alocação de pontos', (
        <StagePanel
          stage="alocacao" solicitationId={sid}
          planned={allocations.planned.map(p => <ProjectRow key={p.id} project={p} solicitationId={sid} team={team} />)}
          done={allocations.done.map(p => <ProjectRow key={p.id} project={p} solicitationId={sid} team={team} />)}
          emptyPlanned="Nenhum projeto de alocação em andamento." emptyDone="Nenhum projeto de alocação concluído ainda."
          addLabel="Adicionar alocação de pontos"
          renderAddForm={close => <AddProjectForm solicitation={solicitation} kind="alocacao_pontos" onClose={close} />}
        />
      )),
    },
    {
      id: 'compra',
      label: label('compra', 'Compra de material'),
      icon: ShoppingCart,
      badge: solicitation.purchaseChecklistItems.length,
      content: withResponsibles('compra', 'Compra de material', (
        <StagePanel
          stage="compra" solicitationId={sid}
          planned={purchases.planned.map(i => <PurchaseRow key={i.id} item={i} solicitationId={sid} team={team} suppliers={solicitation.suppliers} />)}
          done={purchases.done.map(i => <PurchaseRow key={i.id} item={i} solicitationId={sid} team={team} suppliers={solicitation.suppliers} />)}
          emptyPlanned="Nenhum item a comprar." emptyDone="Nenhum item recebido ainda."
          addLabel="Adicionar item"
          renderAddForm={close => <AddPurchaseForm solicitationId={sid} suppliers={solicitation.suppliers} onClose={close} />}
        />
      )),
    },
    {
      id: 'expedicao',
      label: label('expedicao', 'Separação e entrega'),
      icon: Package,
      badge: solicitation.shipments.length,
      content: withResponsibles('expedicao', 'Separação e entrega', (
        <StagePanel
          stage="expedicao" solicitationId={sid}
          planned={shipments.planned.map(s => <ShipmentRow key={s.id} shipment={s} team={team} />)}
          done={shipments.done.map(s => <ShipmentRow key={s.id} shipment={s} team={team} />)}
          emptyPlanned="Nenhuma separação/entrega pendente." emptyDone="Nenhuma entrega concluída ainda."
          addLabel="Nova separação/entrega"
          renderAddForm={close => <AddShipmentForm solicitationId={sid} clientAddress={null} onClose={close} />}
        />
      )),
    },
    {
      id: 'instalacao',
      label: label('instalacao', 'Instalação'),
      icon: Wrench,
      badge: solicitation.installationTrackings.length,
      content: withResponsibles('instalacao', 'Instalação', (
        <StagePanel
          stage="instalacao" solicitationId={sid}
          planned={installs.planned.map(i => <InstallationRow key={i.id} item={i} solicitationId={sid} team={team} />)}
          done={installs.done.map(i => <InstallationRow key={i.id} item={i} solicitationId={sid} team={team} />)}
          emptyPlanned="Nenhuma instalação planejada." emptyDone="Nenhuma instalação concluída ainda."
          addLabel="Agendar instalação"
          renderAddForm={close => <AddInstallationForm solicitationId={sid} onClose={close} />}
        />
      )),
    },
    {
      id: 'posVenda',
      label: label('posVenda', 'Pós-venda'),
      icon: HeartPulse,
      badge: solicitation.postSaleFollowups.length,
      content: withResponsibles('posVenda', 'Pós-venda', (
        <StagePanel
          stage="posVenda" solicitationId={sid}
          planned={postSales.planned.map(i => <PostSaleRow key={i.id} item={i} solicitationId={sid} team={team} />)}
          done={postSales.done.map(i => <PostSaleRow key={i.id} item={i} solicitationId={sid} team={team} />)}
          emptyPlanned="Nenhum contato em aberto." emptyDone="Nenhum contato resolvido ainda."
          addLabel="Registrar contato"
          renderAddForm={close => <AddPostSaleForm solicitationId={sid} onClose={close} />}
        />
      )),
    },
    {
      id: 'tarefas',
      label: 'Tarefas',
      icon: CheckSquare,
      content: (
        <SolicitationTasksTab solicitationId={sid} />
      ),
    },
    {
      id: 'agenda',
      label: 'Agenda',
      icon: CalendarClock,
      content: (
        <SolicitationSchedules
          solicitationId={sid}
          solicitationLabel={solicitation.title ?? `Solicitação #${solicitation.number}`}
        />
      ),
    },
    {
      id: 'documentos',
      label: 'Documentos',
      icon: BookOpen,
      content: (
        <SolicitationDocumentsTab solicitationId={sid} />
      ),
    },
  ]

  return (
    <div>
      <div className="rounded-2xl px-6 pt-5 pb-4 mb-5" style={{ background: headBg, border: '1px solid rgba(10,31,59,.08)', boxShadow: 'rgba(255,255,255,.98) 0 1.5px 0 0 inset, rgba(255,255,255,.45) 0 0 0 1px inset, rgba(10,31,59,.03) 0 -1px 0 0 inset, rgba(10,31,59,.06) 0 2px 8px 0, rgba(10,31,59,.16) 0 22px 44px -20px' }}>
        <SolicitationHero s={solicitation} primaryQuote={primaryQuote} doneCount={doneCount} startedCount={startedCount} onSelect={setActiveTab} />
        <div className="flex items-end justify-between gap-3 mt-3">
          <div className="flex-1 min-w-0">
            <StagePipeline s={solicitation} primaryQuote={primaryQuote} onSelect={setActiveTab} />
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('visao-geral')}
            className={cn(
              'shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-semibold border transition-colors',
              activeTab === 'visao-geral'
                ? 'bg-navy text-white border-navy'
                : 'bg-white/80 text-navy border-black/10 hover:border-navy'
            )}
          >
            <LayoutDashboard className="w-3.5 h-3.5" /> Visão geral
          </button>
        </div>
      </div>
      {/* Coluna esquerda fixa em todas as abas; abaixo de 1024px empilha. */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">
        <SolicitationSidebar s={solicitation} primaryQuote={primaryQuote} activities={primaryQuoteActivities} />
        <div className="flex-1 min-w-0 w-full">
          <Tabs items={items} active={activeTab} onChange={setActiveTab} hideTabBar />
        </div>
      </div>
    </div>
  )
}

// ── Visita ────────────────────────────────────────────────────────────────

function AddVisitForm({ solicitation, onClose }: { solicitation: SolicitationView; onClose: () => void }) {
  const [title, setTitle] = useState('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [address, setAddress] = useState('')
  const [pending, startTransition] = useTransition()
  return (
    <Card>
      <FormHeading icon={CalendarDays}>Nova visita</FormHeading>
      <div className="space-y-2">
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Título da visita" className="input" />
        <div className="flex flex-wrap gap-2">
          <input type="date" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} className="input w-auto" />
          <input value={address} onChange={e => setAddress(e.target.value)} placeholder="Endereço (opcional)" className="input flex-1 min-w-[160px]" />
        </div>
        <div className="flex gap-2 pt-1">
          <button type="button" disabled={pending || !title.trim()} className="btn-primary px-4 py-1.5 text-sm"
            onClick={() => startTransition(async () => {
              await createVisitForSolicitation({
                solicitationId: solicitation.id, clientId: solicitation.clientId, architectId: solicitation.architectId,
                title, scheduledAt: scheduledAt || null, address: address || null,
              })
              onClose()
            })}
          >Salvar</button>
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-1.5 text-sm">Cancelar</button>
        </div>
      </div>
    </Card>
  )
}

function VisitRow({ visit: v, solicitationId, team }: { visit: any; solicitationId: string; team: Team }) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(v.title ?? '')
  const [scheduledAt, setScheduledAt] = useState(v.scheduled_at ? String(v.scheduled_at).slice(0, 10) : '')
  const [address, setAddress] = useState(v.address ?? '')
  const [pending, startTransition] = useTransition()
  const { confirm, ConfirmDialog } = useConfirm()
  const color = VISIT_STATUS_COLOR[v.status] ?? VISIT_STATUS_COLOR.to_schedule

  async function handleDelete() {
    const yes = await confirm(`Excluir a visita "${v.title || 'Visita'}"? Essa ação não pode ser desfeita.`, 'Excluir')
    if (!yes) return
    startTransition(async () => { await deleteVisitForSolicitation(v.id, solicitationId, v.title || 'Visita') })
  }
  function save() {
    startTransition(async () => {
      await updateVisitForSolicitation(v.id, solicitationId, { title, scheduledAt: scheduledAt || null, address: address || null })
      setEditing(false)
    })
  }
  function changeStatus(status: string) {
    startTransition(async () => { await updateVisitForSolicitation(v.id, solicitationId, { title: v.title ?? undefined, status: status as any }) })
  }

  return (
    <>
      <RecordRow
        accent={color.accent} icon={Calendar} title={v.title || 'Visita'} date={v.scheduled_at}
        finished={v.status === 'done' || v.status === 'not_needed'}
        meta={metaLine(team, v.created_by, 'Visita')}
        status={<StatusSelect value={v.status ?? 'to_schedule'} options={VISIT_STATUS_LABEL} colors={VISIT_STATUS_COLOR} onChange={changeStatus} disabled={pending} />}
        onEdit={() => setEditing(true)} onDelete={handleDelete} pending={pending}
      >
        {(v.address || v.scheduled_time) && (
          <div className="text-xs text-gray-500 mt-1">{v.scheduled_time ? `${v.scheduled_time}` : ''}{v.scheduled_time && v.address ? ' · ' : ''}{v.address ?? ''}</div>
        )}
        {v.notes && <div className="text-sm mt-1.5 text-gray-700">{v.notes}</div>}
        {editing && (
          <InlineEdit>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Título da visita" className="input" />
            <div className="flex flex-wrap gap-2">
              <input type="date" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} className="input w-auto" />
              <input value={address} onChange={e => setAddress(e.target.value)} placeholder="Endereço" className="input flex-1 min-w-[160px]" />
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={save} disabled={pending} className="btn-primary px-4 py-1.5 text-sm">Salvar</button>
              <button type="button" onClick={() => setEditing(false)} disabled={pending} className="btn-secondary px-4 py-1.5 text-sm">Cancelar</button>
            </div>
          </InlineEdit>
        )}
      </RecordRow>
      {ConfirmDialog}
    </>
  )
}

// ── Projeto ───────────────────────────────────────────────────────────────

function AddProjectForm({ solicitation, kind, onClose }: { solicitation: SolicitationView; kind: ProjectKind; onClose: () => void }) {
  const [deliveryDate, setDeliveryDate] = useState('')
  const [status, setStatus] = useState<'fila' | 'em_andamento' | 'concluido'>('fila')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <Card>
      <FormHeading icon={kind === 'alocacao_pontos' ? Crosshair : Ruler}>{PROJECT_TITLE[kind]}</FormHeading>
      <div className="space-y-2">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-gray-500">Data de entrega
            <input type="date" value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} className="input mt-1 w-auto block" />
          </label>
          <div className="text-xs text-gray-500">Status
            <div className="mt-1">
              <Select value={status} onChange={v => setStatus(v as any)}
                options={Object.entries(PROJECT_STATUS_LABEL).map(([k, l]) => ({ value: k, label: l }))} />
            </div>
          </div>
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex gap-2 pt-1">
          <button type="button" disabled={pending} className="btn-primary px-4 py-1.5 text-sm"
            onClick={() => startTransition(async () => {
              const r = await createDesignProjectForSolicitation({
                solicitationId: solicitation.id, clientId: solicitation.clientId, architectId: solicitation.architectId,
                kind, deliveryDate: deliveryDate || null, status,
              })
              if (r.error) { setError(r.error); return }
              onClose()
            })}
          >Salvar</button>
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-1.5 text-sm">Cancelar</button>
        </div>
      </div>
    </Card>
  )
}

function ProjectRow({ project: p, solicitationId, team }: { project: any; solicitationId: string; team: Team }) {
  const [editingDescription, setEditingDescription] = useState(false)
  const [description, setDescription] = useState(p.description ?? '')
  const [pending, startTransition] = useTransition()
  const { confirm, ConfirmDialog } = useConfirm()
  const statusColor = PROJECT_STATUS_COLOR[p.status] ?? PROJECT_STATUS_COLOR.fila
  const stageName = stageOfKind(p.kind) === 'alocacao' ? 'Alocação de pontos' : 'Projeto para orçamento'

  function saveDescription() {
    startTransition(async () => {
      await updateDesignProjectDescriptionForSolicitation(p.id, solicitationId, description)
      setEditingDescription(false)
    })
  }
  async function handleDelete() {
    const yes = await confirm(`Excluir o projeto "${p.title}"? Essa ação não pode ser desfeita.`, 'Excluir')
    if (!yes) return
    startTransition(async () => { await deleteDesignProjectForSolicitation(p.id, solicitationId, p.title) })
  }

  return (
    <>
      <RecordRow
        accent={statusColor.accent} icon={Ruler} title={p.title} date={p.created_at}
        finished={p.status === 'concluido'}
        meta={metaLine(team, p.created_by, stageName)}
        status={<>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-500" onClick={e => e.stopPropagation()}>
            Entrega
            <input type="date" defaultValue={p.delivery_date ?? ''} disabled={pending}
              onChange={e => startTransition(async () => { await updateDesignProjectDeliveryDateForSolicitation(p.id, solicitationId, e.target.value || null) })}
              className="input !py-0.5 !px-2 w-auto text-xs" />
          </label>
          <StatusSelect value={p.status} options={PROJECT_STATUS_LABEL} colors={PROJECT_STATUS_COLOR} disabled={pending}
            onChange={st => startTransition(async () => { await updateDesignProjectStatusForSolicitation(p.id, solicitationId, st as any) })} />
        </>}
        onEdit={() => setEditingDescription(true)} onDelete={handleDelete} pending={pending}
      >
        <div className="bg-gray-50 rounded-card p-2.5 mt-2">
          {editingDescription ? (
            <div className="space-y-2">
              <RichTextEditor value={description} onChange={setDescription} placeholder="Notas do projeto…" />
              <div className="flex gap-2">
                <button type="button" onClick={saveDescription} disabled={pending} className="btn-primary px-4 py-1.5 text-sm">Salvar</button>
                <button type="button" onClick={() => { setEditingDescription(false); setDescription(p.description ?? '') }} disabled={pending} className="btn-secondary px-4 py-1.5 text-sm">Cancelar</button>
              </div>
            </div>
          ) : p.description ? (
            <RichTextView html={p.description} onCheckToggle={html => startTransition(async () => { await updateDesignProjectDescriptionForSolicitation(p.id, solicitationId, html) })} />
          ) : (
            <span className="text-sm text-gray-400 italic">Sem notas ainda.</span>
          )}
        </div>
      </RecordRow>
      {ConfirmDialog}
    </>
  )
}

// ── Compra de material ────────────────────────────────────────────────────

function SupplierSelect({ value, onChange, suppliers }: {
  value: string; onChange: (v: string) => void; suppliers: { id: string; name: string }[]
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  return (
    <div className="relative min-w-[160px]" ref={ref}>
      <button type="button" onClick={() => setOpen(o => !o)}
        className="input w-full flex items-center gap-2 text-left">
        {value
          ? <><SupplierLogo name={value} size={18} /><span className="truncate text-sm">{value}</span></>
          : <span className="text-gray-400 text-sm">Fornecedor (opcional)</span>}
        <ChevronDown className="w-3.5 h-3.5 text-gray-400 ml-auto shrink-0" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg py-1 max-h-60 overflow-y-auto">
          <button type="button" onClick={() => { onChange(''); setOpen(false) }}
            className="w-full px-3 py-2 text-left text-sm text-gray-400 hover:bg-gray-50">Sem fornecedor</button>
          {suppliers.map(s => (
            <button key={s.id} type="button" onClick={() => { onChange(s.name); setOpen(false) }}
              className="w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-50 flex items-center gap-2">
              <SupplierLogo name={s.name} size={18} />
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function AddPurchaseForm({ solicitationId, suppliers, onClose }: { solicitationId: string; suppliers: { id: string; name: string }[]; onClose: () => void }) {
  const [description, setDescription] = useState('')
  const [quantity, setQuantity] = useState('')
  const [supplier, setSupplier] = useState('')
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('')
  const [pending, startTransition] = useTransition()
  function add() {
    if (!description.trim()) return
    startTransition(async () => {
      await savePurchaseChecklistItem({ solicitationId, description, quantity: quantity || null, supplier, expectedDeliveryDate: expectedDeliveryDate || null })
      onClose()
    })
  }
  return (
    <Card>
      <FormHeading icon={ShoppingCart}>Novo item de compra</FormHeading>
      <div className="flex flex-wrap gap-2">
        <input value={description} onChange={e => setDescription(e.target.value)} placeholder="Descrição do item" className="input flex-1 min-w-[180px]" />
        <input value={quantity} onChange={e => setQuantity(e.target.value)} placeholder="Qtd. (ex: 3, 2un, 5m)" className="input w-32" title="Quantidade" />
        <SupplierSelect value={supplier} onChange={setSupplier} suppliers={suppliers} />
        <input type="date" value={expectedDeliveryDate} onChange={e => setExpectedDeliveryDate(e.target.value)} title="Previsão de entrega informada ao cliente" className="input w-auto" />
        <button type="button" onClick={add} disabled={pending} className="btn-primary px-4 py-1.5 text-sm"><Plus className="w-4 h-4" /> Adicionar</button>
      </div>
    </Card>
  )
}

function PurchaseRow({ item, solicitationId, team, suppliers }: { item: any; solicitationId: string; team: Team; suppliers: { id: string; name: string }[] }) {
  const [editing, setEditing] = useState(false)
  const [description, setDescription] = useState(item.description ?? '')
  const [quantity, setQuantity] = useState(item.quantity ?? '')
  const [supplier, setSupplier] = useState(item.supplier ?? '')
  const [date, setDate] = useState(item.expected_delivery_date ? String(item.expected_delivery_date).slice(0, 10) : '')
  const [pending, startTransition] = useTransition()
  const { confirm, ConfirmDialog } = useConfirm()
  const color = PURCHASE_STATUS_COLOR[item.status] ?? PURCHASE_STATUS_COLOR.a_pedir

  async function handleDelete() {
    const yes = await confirm(`Remover o item "${item.description}"?`, 'Excluir')
    if (!yes) return
    startTransition(async () => { await deletePurchaseChecklistItem(item.id, solicitationId, item.description) })
  }
  function save() {
    startTransition(async () => {
      await savePurchaseChecklistItem({ id: item.id, solicitationId, description, quantity: quantity || null, supplier, status: item.status, expectedDeliveryDate: date || null })
      setEditing(false)
    })
  }

  return (
    <>
      <RecordRow
        accent={color.accent} icon={ShoppingCart} title={item.description} date={item.expected_delivery_date ?? item.created_at}
        finished={item.status === 'recebido'}
        meta={metaLine(team, item.created_by, 'Compra de material')}
        status={<StatusSelect value={item.status} options={PURCHASE_STATUS_LABEL} colors={PURCHASE_STATUS_COLOR} disabled={pending}
          onChange={st => startTransition(async () => { await updatePurchaseChecklistItemStatus(item.id, solicitationId, st as any, item.description) })} />}
        onEdit={() => setEditing(true)} onDelete={handleDelete} pending={pending}
      >
        {(item.quantity || item.supplier || item.expected_delivery_date) && (
          <div className="text-xs text-gray-500 mt-1 flex items-center gap-1.5 flex-wrap">
            {item.quantity && <span className="font-medium text-gray-700">Qtd: {item.quantity}</span>}
            {item.quantity && (item.supplier || item.expected_delivery_date) ? <span>·</span> : null}
            {item.supplier && <><SupplierLogo name={item.supplier} size={14} /><span>{item.supplier}</span></>}
            {item.supplier && item.expected_delivery_date ? <span>·</span> : null}
            {item.expected_delivery_date ? <span>Previsão ao cliente: {formatDate(item.expected_delivery_date)}</span> : null}
          </div>
        )}
        {editing && (
          <InlineEdit>
            <div className="flex gap-2">
              <input value={description} onChange={e => setDescription(e.target.value)} placeholder="Descrição do item" className="input flex-1" />
              <input value={quantity} onChange={e => setQuantity(e.target.value)} placeholder="Qtd." className="input w-24" title="Quantidade" />
            </div>
            <div className="flex flex-wrap gap-2">
              <SupplierSelect value={supplier} onChange={setSupplier}
                suppliers={[
                  ...(item.supplier && !suppliers.some((s: { name: string }) => s.name === item.supplier) ? [{ id: item.supplier as string, name: item.supplier as string }] : []),
                  ...suppliers,
                ]}
              />
              <input type="date" value={date} onChange={e => setDate(e.target.value)} className="input w-auto" />
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={save} disabled={pending} className="btn-primary px-4 py-1.5 text-sm">Salvar</button>
              <button type="button" onClick={() => setEditing(false)} disabled={pending} className="btn-secondary px-4 py-1.5 text-sm">Cancelar</button>
            </div>
          </InlineEdit>
        )}
      </RecordRow>
      {ConfirmDialog}
    </>
  )
}

// ── Separação e entrega (shipments) ───────────────────────────────────────

function AddShipmentForm({ solicitationId, clientAddress, onClose }: { solicitationId: string; clientAddress: string | null; onClose: () => void }) {
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>('delivery')
  const [deliveryDate, setDeliveryDate] = useState('')
  const [address, setAddress] = useState(clientAddress ?? '')
  const [priority, setPriority] = useState<'low' | 'mid' | 'high'>('mid')
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <Card>
      <FormHeading icon={Truck}>Nova separação/entrega</FormHeading>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Select value={deliveryType} onChange={v => setDeliveryType(v as any)} options={[{ value: 'delivery', label: 'Entrega' }, { value: 'pickup', label: 'Retirada' }]} />
          <input type="date" value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} className="input w-auto" title="Data prevista" />
          <Select
            value={priority}
            onChange={v => setPriority(v as any)}
            options={(['low', 'mid', 'high'] as const).map(k => ({
              value: k,
              label: SHIPMENT_PRIORITY_LABEL[k],
              tag: (SHIPMENT_PRIORITY_COLOR as Record<string, { bg: string; text: string }>)[k],
            }))}
          />
        </div>
        {deliveryType === 'delivery' && (
          <input value={address} onChange={e => setAddress(e.target.value)} placeholder="Endereço de entrega" className="input w-full" />
        )}
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex gap-2 pt-1">
          <button type="button" disabled={pending} className="btn-primary px-4 py-1.5 text-sm"
            onClick={() => startTransition(async () => {
              const res = await createShipmentForSolicitation({
                solicitationId, deliveryType, deliveryDate: deliveryDate || null,
                address: deliveryType === 'delivery' ? (address || null) : null,
                priority,
              })
              if (!res.ok) { setError(res.error ?? 'Erro ao criar'); return }
              onClose()
            })}
          ><Plus className="w-4 h-4" /> Criar</button>
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-1.5 text-sm">Cancelar</button>
        </div>
      </div>
    </Card>
  )
}

function ShipmentRow({ shipment: s, team }: { shipment: any; team: Team }) {
  const [editing, setEditing] = useState(false)
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>(s.delivery_type ?? 'delivery')
  const [deliveryDate, setDeliveryDate] = useState(s.delivery_date ?? '')
  const [address, setAddress] = useState<string>(s.address ?? '')
  const [status, setStatus] = useState<string>(s.separation_status ?? 'queued')
  const [priority, setPriority] = useState<string>(s.priority ?? 'mid')
  const [pending, startTransition] = useTransition()
  const { confirm, ConfirmDialog } = useConfirm()
  const accent = SHIPMENT_STATUS_ACCENT[s.separation_status as string] ?? SHIPMENT_STATUS_ACCENT.queued
  const priorityColor = SHIPMENT_PRIORITY_COLOR[s.priority as keyof typeof SHIPMENT_PRIORITY_COLOR]
  const finished = !!s.is_completed || s.separation_status === 'completed' || s.separation_status === 'delivered'
  const statusColors = SHIPMENT_STATUS_COLOR as Record<string, { bg: string; text: string }>
  const priorityColors = SHIPMENT_PRIORITY_COLOR as Record<string, { bg: string; text: string }>

  async function handleDelete() {
    const yes = await confirm('Excluir esta separação/entrega? O registro também será removido da fila de Expedição.', 'Excluir')
    if (!yes) return
    startTransition(async () => { await deleteShipmentForSolicitation(s.id, s.solicitation_id) })
  }

  function save() {
    startTransition(async () => {
      await updateShipmentForSolicitation(s.id, s.solicitation_id, {
        delivery_type: deliveryType, separation_status: status as any, priority: priority as any,
        ...(deliveryDate ? { delivery_date: deliveryDate } : {}),
      })
      // Endereço + data (campos não cobertos pela action principal)
      await updateShipmentAddressDate(s.id, s.solicitation_id, { address: address || null, deliveryDate: deliveryDate || null })
      setEditing(false)
    })
  }
  function cancel() {
    setDeliveryType(s.delivery_type ?? 'delivery'); setDeliveryDate(s.delivery_date ?? ''); setAddress(s.address ?? '')
    setStatus(s.separation_status ?? 'queued'); setPriority(s.priority ?? 'mid'); setEditing(false)
  }

  return (
    <>
    <RecordRow
      accent={accent} icon={Truck}
      title={s.delivery_type ? SHIPMENT_DELIVERY_TYPE_LABEL[s.delivery_type as keyof typeof SHIPMENT_DELIVERY_TYPE_LABEL] : 'Separação e entrega'}
      date={s.delivery_date ?? s.created_at} finished={finished}
      meta={metaLine(team, s.created_by, 'Separação e entrega')}
      status={<>
        <StatusSelect value={s.separation_status ?? 'queued'} options={SHIPMENT_STATUS_LABEL as Record<string, string>} colors={statusColors} disabled={pending}
          onChange={st => startTransition(async () => { await updateShipmentForSolicitation(s.id, s.solicitation_id, { separation_status: st as any }) })} />
        {priorityColor && <span className={cn('badge text-xs font-semibold', priorityColor.bg, priorityColor.text)}>{SHIPMENT_PRIORITY_LABEL[s.priority as keyof typeof SHIPMENT_PRIORITY_LABEL] ?? s.priority}</span>}
      </>}
      onEdit={() => setEditing(true)} onDelete={handleDelete} pending={pending}
    >
      {!editing && (
        <div className="text-xs text-gray-500 mt-1 space-y-0.5">
          {s.delivery_date && <div>Previsto para {formatDate(s.delivery_date)}</div>}
          {s.address && <div>Endereço: {s.address}</div>}
          {s.received_by && <div>Recebido por {s.received_by}{s.received_at ? ` em ${formatDate(s.received_at)}` : ''}</div>}
          {s.completed_at && <div>Entregue em {formatDate(s.completed_at)}</div>}
          <div className="flex gap-3 flex-wrap">
            {s.delivery_photo_url && <a href={s.delivery_photo_url} target="_blank" rel="noreferrer" className="text-brand-700 underline">Foto da entrega</a>}
            {s.drive_link && <a href={s.drive_link} target="_blank" rel="noreferrer" className="text-brand-600 hover:text-brand-700 font-medium">Pasta de separação</a>}
          </div>
        </div>
      )}
      {editing && (
        <InlineEdit>
          <div className="flex flex-wrap gap-2">
            <StatusSelect value={status} options={SHIPMENT_STATUS_LABEL as Record<string, string>} colors={statusColors} onChange={setStatus} />
            <StatusSelect value={priority} options={SHIPMENT_PRIORITY_LABEL as Record<string, string>} colors={priorityColors} onChange={setPriority} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={deliveryType} onChange={v => setDeliveryType(v as any)} options={[{ value: 'delivery', label: 'Entrega' }, { value: 'pickup', label: 'Retirada' }]} />
            <input type="date" value={deliveryDate ? String(deliveryDate).slice(0, 10) : ''} onChange={e => setDeliveryDate(e.target.value)} className="input w-auto" title="Data prevista" />
          </div>
          {deliveryType === 'delivery' && (
            <input value={address} onChange={e => setAddress(e.target.value)} placeholder="Endereço de entrega" className="input w-full" />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={pending} className="btn-primary px-4 py-1.5 text-sm">Salvar</button>
            <button type="button" onClick={cancel} disabled={pending} className="btn-secondary px-4 py-1.5 text-sm">Cancelar</button>
          </div>
        </InlineEdit>
      )}
    </RecordRow>
    {ConfirmDialog}
    </>
  )
}

// ── Instalação ────────────────────────────────────────────────────────────

function AddInstallationForm({ solicitationId, onClose }: { solicitationId: string; onClose: () => void }) {
  const [team, setTeam] = useState('')
  const [date, setDate] = useState('')
  const [status, setStatus] = useState<'agendada' | 'em_andamento' | 'concluida' | 'com_pendencia'>('agendada')
  const [notes, setNotes] = useState('')
  const [pending, startTransition] = useTransition()
  return (
    <Card>
      <FormHeading icon={Wrench}>Nova instalação</FormHeading>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input value={team} onChange={e => setTeam(e.target.value)} placeholder="Equipe" className="input flex-1 min-w-[160px]" />
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="input w-auto" />
          <Select
            value={status}
            onChange={v => setStatus(v as any)}
            options={Object.entries(INSTALLATION_STATUS_LABEL).map(([k, l]) => ({ value: k, label: l, tag: INSTALLATION_STATUS_COLOR[k] }))}
          />
        </div>
        <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notas (opcional)" className="input" />
        <div className="flex gap-2 pt-1">
          <button type="button" disabled={pending} className="btn-primary px-4 py-1.5 text-sm"
            onClick={() => startTransition(async () => {
              await saveInstallationTracking({ solicitationId, team, scheduledDate: date || null, status, notes: notes || null })
              onClose()
            })}
          ><Plus className="w-4 h-4" /> Agendar</button>
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-1.5 text-sm">Cancelar</button>
        </div>
      </div>
    </Card>
  )
}

function InstallationRow({ item, solicitationId, team }: { item: any; solicitationId: string; team: Team }) {
  const [editing, setEditing] = useState(false)
  const [crew, setCrew] = useState(item.team ?? '')
  const [date, setDate] = useState(item.scheduled_date ? String(item.scheduled_date).slice(0, 10) : '')
  const [notes, setNotes] = useState(item.notes ?? '')
  const [pending, startTransition] = useTransition()
  const { confirm, ConfirmDialog } = useConfirm()
  const color = INSTALLATION_STATUS_COLOR[item.status] ?? INSTALLATION_STATUS_COLOR.agendada

  async function handleDelete() {
    const yes = await confirm('Excluir esta instalação? Essa ação não pode ser desfeita.', 'Excluir')
    if (!yes) return
    startTransition(async () => { await deleteInstallationTracking(item.id, solicitationId, item.team || undefined) })
  }
  function save(next?: string) {
    startTransition(async () => {
      await saveInstallationTracking({
        id: item.id, solicitationId,
        team: next ? item.team : crew, scheduledDate: next ? item.scheduled_date : (date || null),
        status: (next ?? item.status) as any, notes: next ? item.notes : (notes || null),
      })
      setEditing(false)
    })
  }

  return (
    <>
      <RecordRow
        accent={color.accent} icon={Wrench} title={item.team || 'Equipe a definir'} date={item.scheduled_date ?? item.created_at}
        finished={item.status === 'concluida'}
        meta={metaLine(team, item.created_by, 'Instalação')}
        status={<StatusSelect value={item.status} options={INSTALLATION_STATUS_LABEL} colors={INSTALLATION_STATUS_COLOR} disabled={pending} onChange={st => save(st)} />}
        onEdit={() => setEditing(true)} onDelete={handleDelete} pending={pending}
      >
        {item.notes && !editing && <div className="text-sm mt-1.5 text-gray-700">{item.notes}</div>}
        {editing && (
          <InlineEdit>
            <div className="flex flex-wrap gap-2">
              <input value={crew} onChange={e => setCrew(e.target.value)} placeholder="Equipe" className="input flex-1 min-w-[160px]" />
              <input type="date" value={date} onChange={e => setDate(e.target.value)} className="input w-auto" />
            </div>
            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notas (opcional)" className="input" />
            <div className="flex gap-2">
              <button type="button" onClick={() => save()} disabled={pending} className="btn-primary px-4 py-1.5 text-sm">Salvar</button>
              <button type="button" onClick={() => setEditing(false)} disabled={pending} className="btn-secondary px-4 py-1.5 text-sm">Cancelar</button>
            </div>
          </InlineEdit>
        )}
      </RecordRow>
      {ConfirmDialog}
    </>
  )
}

// ── Pós-venda ─────────────────────────────────────────────────────────────

function StarRating({ value, onChange, readOnly }: { value: number; onChange?: (n: number) => void; readOnly?: boolean }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} type="button" disabled={readOnly} onClick={() => onChange?.(n)}
          className={cn(readOnly ? 'cursor-default' : 'cursor-pointer hover:scale-110 transition-transform')}
          aria-label={`${n} estrela${n > 1 ? 's' : ''}`}>
          <Star className={cn('w-4 h-4', n <= value ? 'fill-amber-400 text-amber-400' : 'text-gray-300')} />
        </button>
      ))}
    </div>
  )
}

function AddPostSaleForm({ solicitationId, onClose }: { solicitationId: string; onClose: () => void }) {
  const [satisfaction, setSatisfaction] = useState(0)
  const [issue, setIssue] = useState('')
  const [resolution, setResolution] = useState('')
  const [pending, startTransition] = useTransition()
  return (
    <Card>
      <FormHeading icon={HeartHandshake}>Novo contato de pós-venda</FormHeading>
      <div className="space-y-3">
        <div>
          <label className="label">Satisfação do cliente</label>
          <StarRating value={satisfaction} onChange={setSatisfaction} />
        </div>
        <input value={issue} onChange={e => setIssue(e.target.value)} placeholder="Problema relatado (opcional)" className="input" />
        <input value={resolution} onChange={e => setResolution(e.target.value)} placeholder="Encaminhamento / resolução (opcional)" className="input" />
        <div className="flex gap-2">
          <button type="button" disabled={pending} className="btn-primary px-4 py-1.5 text-sm"
            onClick={() => startTransition(async () => {
              await savePostSaleFollowup({
                solicitationId, satisfaction: satisfaction > 0 ? String(satisfaction) : null,
                issueReported: issue || null, resolution: resolution || null, contactedAt: new Date().toISOString(),
              })
              onClose()
            })}
          ><Plus className="w-4 h-4" /> Registrar contato</button>
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-1.5 text-sm">Cancelar</button>
        </div>
      </div>
    </Card>
  )
}

function PostSaleRow({ item, solicitationId, team }: { item: any; solicitationId: string; team: Team }) {
  const [editing, setEditing] = useState(false)
  const [stars, setStars] = useState(Number(item.satisfaction) > 0 ? Number(item.satisfaction) : 0)
  const [issue, setIssue] = useState(item.issue_reported ?? '')
  const [resolution, setResolution] = useState(item.resolution ?? '')
  const [pending, startTransition] = useTransition()
  const { confirm, ConfirmDialog } = useConfirm()
  const accent = item.resolution ? '#22c55e' : item.issue_reported ? '#f59e0b' : '#9ca3af'
  const shown = Number(item.satisfaction)

  async function handleDelete() {
    const yes = await confirm('Excluir este contato de pós-venda? Essa ação não pode ser desfeita.', 'Excluir')
    if (!yes) return
    startTransition(async () => { await deletePostSaleFollowup(item.id, solicitationId) })
  }
  function save() {
    startTransition(async () => {
      await savePostSaleFollowup({
        id: item.id, solicitationId, contactedAt: item.contacted_at,
        satisfaction: stars > 0 ? String(stars) : (item.satisfaction ?? null),
        issueReported: issue || null, resolution: resolution || null,
      })
      setEditing(false)
    })
  }

  return (
    <>
      <RecordRow
        accent={accent} icon={HeartHandshake} title={item.issue_reported || 'Contato de pós-venda'} date={item.contacted_at ?? item.created_at}
        finished={!!item.resolution}
        meta={metaLine(team, item.created_by, 'Pós-venda')}
        status={Number.isFinite(shown) && shown > 0 ? <StarRating value={shown} readOnly /> : item.satisfaction ? <span className="text-sm font-medium">{item.satisfaction}</span> : undefined}
        onEdit={() => setEditing(true)} onDelete={handleDelete} pending={pending}
      >
        {item.resolution && !editing && <div className="text-sm mt-1.5"><span className="text-gray-500">Encaminhamento:</span> {item.resolution}</div>}
        {editing && (
          <InlineEdit>
            <StarRating value={stars} onChange={setStars} />
            <input value={issue} onChange={e => setIssue(e.target.value)} placeholder="Problema relatado" className="input" />
            <input value={resolution} onChange={e => setResolution(e.target.value)} placeholder="Encaminhamento / resolução" className="input" />
            <div className="flex gap-2">
              <button type="button" onClick={save} disabled={pending} className="btn-primary px-4 py-1.5 text-sm">Salvar</button>
              <button type="button" onClick={() => setEditing(false)} disabled={pending} className="btn-secondary px-4 py-1.5 text-sm">Cancelar</button>
            </div>
          </InlineEdit>
        )}
      </RecordRow>
      {ConfirmDialog}
    </>
  )
}
