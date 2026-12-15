'use client'

import { useState, useEffect, useLayoutEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, FileText, Settings, ChevronLeft, Users2, TrendingUp, CheckSquare, Package, Wallet, UserCog, ShoppingBag, Megaphone, GraduationCap, Inbox, Award, Bot, ScanSearch, BarChart3, Sparkles, FileBox, Calculator, FileCheck2, Receipt, ClipboardList, MessagesSquare, Smartphone, Globe, FileSpreadsheet, Activity, BookOpen, Tag, Home, Kanban, ListTodo, Bell, HelpCircle, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useCrmAwaiting } from '@/lib/use-crm-awaiting'
import type { User } from '@/types'

type NavItem = { href: string; label: string; icon: LucideIcon; perm?: string; adminOnly?: boolean; open?: boolean; section?: string }
type Area = { id: string; label: string; icon: LucideIcon; items: NavItem[]; bottom?: boolean }

// Menu em dois níveis: a barra estreita mostra as áreas e a sub navbar, as páginas da área.
// `perm`: permissão exigida quando difere da própria rota. `open`: liberado a todo logado.
// 'Projetos' (/design-projects) e 'Contatos do Site' (/site-leads) seguem fora do menu.
const AREAS: Area[] = [
  { id: 'inicio', label: 'Início', icon: Home, items: [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/dashboard/tasks', label: 'Tarefas e Agenda', icon: CheckSquare },
  ] },
  { id: 'atendimento', label: 'Atender', icon: MessagesSquare, items: [
    { href: '/crm/conversas', label: 'Conversas', icon: MessagesSquare, perm: '/crm' },
    { href: '/crm', label: 'Quadro', icon: Kanban },
    { href: '/crm/pauta', label: 'Minha pauta', icon: ListTodo, perm: '/crm' },
    { href: '/crm/metricas-trafego', label: 'Métricas do tráfego', icon: TrendingUp, adminOnly: true },
    { href: '/crm/conexoes', label: 'Conexões', icon: Activity, adminOnly: true },
    { href: '/crm-instances', label: 'Números do CRM', icon: Smartphone, section: 'Ajustes' },
    { href: '/bot-config', label: 'Robô WhatsApp', icon: Bot, section: 'Robô' },
    { href: '/bot-collaborators', label: 'Colaboradores', icon: Users2, perm: '/bot-config', section: 'Robô' },
    { href: '/bot-conversations', label: 'Conversas do robô', icon: Inbox, perm: '/bot-config', section: 'Robô' },
    { href: '/bot-dashboard', label: 'Painel', icon: BarChart3, perm: '/bot-config', section: 'Robô' },
    { href: '/bot-notifications', label: 'Notificações', icon: Bell, perm: '/bot-config', section: 'Robô' },
  ] },
  { id: 'vendas', label: 'Vendas', icon: TrendingUp, items: [
    { href: '/solicitacoes', label: 'Solicitações', icon: ClipboardList },
    { href: '/propostas', label: 'Orçamento de Produtos', icon: FileSpreadsheet },
    { href: '/pricing', label: 'Cotação e Preços', icon: Calculator },
    { href: '/black-friday', label: 'Black Oferta', icon: Tag },
    { href: '/partners', label: 'Parceiros', icon: Users2, section: 'Parceiros' },
    { href: '/partners/commissions', label: 'Comissões', icon: Wallet, adminOnly: true, section: 'Parceiros' },
    { href: '/metropolitano', label: 'Metropolitano', icon: Award, section: 'Parceiros' },
  ] },
  { id: 'projetos', label: 'Projetos', icon: ScanSearch, items: [
    { href: '/dashboard/project-reading', label: 'Leitura de Projeto', icon: ScanSearch },
    { href: '/dashboard/project-reading/cad-lab', label: 'Laboratório CAD', icon: FileBox, perm: '/dashboard/project-reading' },
  ] },
  { id: 'operacao', label: 'Operação', icon: Package, items: [
    { href: '/shipping', label: 'Expedição', icon: Package },
    { href: '/purchases', label: 'Notas de Entrada', icon: ShoppingBag },
  ] },
  { id: 'marketing', label: 'Marketing', icon: Megaphone, items: [
    { href: '/marketing', label: 'Marketing', icon: Megaphone },
    { href: '/marketing/editorial', label: 'Editorial', icon: FileText, perm: '/marketing' },
    { href: '/site-admin', label: 'Site', icon: Globe },
  ] },
  { id: 'financeiro', label: 'Financeiro', icon: Wallet, items: [
    { href: '/finance', label: 'Financeiro', icon: Wallet },
    { href: '/finance/suppliers', label: 'Fornecedores', icon: Users2, perm: '/finance' },
    { href: '/finance/categories', label: 'Categorias', icon: Tag, perm: '/finance' },
    { href: '/fiscal', label: 'Fiscal (NF-e/NFC-e)', icon: Receipt },
    { href: '/reports', label: 'Relatórios', icon: BarChart3 },
  ] },
  { id: 'equipe', label: 'Equipe', icon: GraduationCap, items: [
    { href: '/treinamento', label: 'Treinamento', icon: GraduationCap, open: true },
    { href: '/politicas', label: 'Políticas', icon: FileCheck2, open: true },
    { href: '/documentos', label: 'Documentos', icon: BookOpen },
    { href: '/hr', label: 'RH', icon: UserCog },
    { href: '/admin/atividade', label: 'Atividade da equipe', icon: Activity },
  ] },
  { id: 'config', label: 'Ajustes', icon: Settings, bottom: true, items: [
    { href: '/admin', label: 'Administração', icon: Settings },
    { href: '/admin/users', label: 'Usuários e Papéis', icon: UserCog, perm: '/admin' },
    { href: '/theme-admin', label: 'Tema Viver de IA', icon: Sparkles },
  ] },
]

// a rota mais específica do menu que contém o endereço atual
function activeHref(pathname: string) {
  return AREAS.flatMap(a => a.items.map(i => i.href))
    .filter(h => pathname === h || pathname.startsWith(h + '/') || (h === '/bot-conversations' && pathname.startsWith(h)))
    .sort((x, y) => y.length - x.length)[0]
}

// SVGs extraídos para não repetir código
const LogoIcon = () => (
  <svg className="w-9 h-9" viewBox="0 0 34 31" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M0 16.4349C3.35172 16.7964 7.20507 17.6365 9.50197 19.5692C11.7782 21.3354 13.4636 24.9182 14.6912 27.5277C15.525 29.3 16.1475 30.6234 16.6004 30.6234C17.2022 30.6234 17.3984 29.8949 17.715 28.7193C18.1612 27.063 18.8464 24.5193 21.2418 21.8759C23.7899 19.202 25.8377 17.9849 26.1562 17.9221C25.7577 16.5994 24.5174 17.1493 24.5174 17.1493C24.5174 17.1493 23.8972 17.3327 23.2894 17.7331C22.9062 17.9856 22.5629 18.2047 22.2415 18.4098C20.6032 19.4555 19.5295 20.1408 16.6004 23.0529C16.485 22.5345 16.5354 21.9641 16.5875 21.3744C16.8344 18.5811 17.1195 15.3539 0 15.1602V16.4349Z" fill="#0A1F3B"/>
    <path d="M33.9998 15.0053C31.2216 14.5437 28.1299 13.5568 25.9321 11.5103C23.9273 9.9546 21.9528 6.86412 20.2998 4.27693C18.8015 1.93167 17.5673 4.8373e-09 16.8143 4.8373e-09C15.9279 -7.70888e-05 15.6795 0.921353 15.2945 2.34881C14.8282 4.07802 14.1616 6.54979 11.9182 9.02555C9.37007 11.6996 8.27788 12.2268 7.77734 12.4621C7.77734 12.4621 10.0041 12.6984 10.5957 12.4621C12.6238 11.6522 14.0877 9.88276 15.3948 8.30283C15.7282 7.8997 16.0515 7.5089 16.3713 7.14958L16.8141 8.48813C16.8801 8.78473 16.9231 9.08477 16.9663 9.3862C17.3464 12.0389 17.7416 14.7974 33.9998 16.2171V15.0053Z" fill="#CBA455"/>
  </svg>
)

// `focus`: telas que precisam de largura (o CRM) começam com o menu recolhido e guardam a escolha à parte.
export function Sidebar({ user, allowedPages, roleLabel, focus = false }: { user: User | null; allowedPages?: string[] | null; roleLabel?: string; focus?: boolean }) {
  const collapseKey = focus ? 'sidebar-collapsed-focus' : 'sidebar-collapsed'
  const pathname = usePathname()
  const [collapsedState, setCollapsed] = useState(false)
  const [mounted, setMounted] = useState(false)
  // celular: o menu vira uma gaveta (aberta pelo botão ☰ do cabeçalho) e nunca fica "recolhido"
  const [mobileOpen, setMobileOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const collapsed = collapsedState && !isMobile

  // Antes o menu inteiro ficava invisível (return null) até ler o localStorage,
  // e como cada seção tem o próprio layout, ele sumia e voltava a cada clique.
  // useLayoutEffect aplica o "recolhido" antes da tela ser pintada, sem esconder nada.
  useLayoutEffect(() => {
    const stored = localStorage.getItem(collapseKey)
    // sem preferência salva, telas estreitas (celular) — e as telas de foco — começam recolhidas
    const saved = stored === null ? focus || window.innerWidth < 768 : stored === 'true'
    setCollapsed(saved)
    setMounted(true)
  }, [])

  useLayoutEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const apply = () => setIsMobile(mq.matches)
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])
  useEffect(() => { setMobileOpen(false) }, [pathname])
  useEffect(() => {
    const toggle = () => setMobileOpen((v) => !v)
    window.addEventListener('luknos:toggle-menu', toggle)
    return () => window.removeEventListener('luknos:toggle-menu', toggle)
  }, [])

  function toggleCollapse() {
    const newState = !collapsedState
    setCollapsed(newState)
    localStorage.setItem(collapseKey, String(newState))
  }

  const isAdmin = user?.role === 'admin'
  const isMarketing = user?.role === 'marketing'

  // Botão "Tutorial" (aparece após concluir o onboarding do marketing) — só admin/marketing
  const [tutorialDone, setTutorialDone] = useState(false)
  useEffect(() => {
    const read = () => { try { setTutorialDone(localStorage.getItem('mkt_onboarding_done') === '1') } catch {} }
    read()
    window.addEventListener('mkt-onboarding-done', read)
    return () => window.removeEventListener('mkt-onboarding-done', read)
  }, [])

  const canAccess = (href: string) =>
    isAdmin || (allowedPages ?? []).some(p => href === p || href.startsWith(p + '/'))

  // Tarefas e Agenda são a mesma página agora — quem tinha permissão só da
  // antiga /schedules continua enxergando o item no menu. O acesso comercial
  // (/pricing-comercial) abre a mesma tela de Cotação e Preços, sem as margens.
  const canSee = (item: NavItem) => {
    if (isAdmin || item.open) return true
    if (item.adminOnly || item.href === '/propostas') return false
    const perm = item.perm ?? item.href
    return canAccess(perm)
      || (perm === '/dashboard/tasks' && canAccess('/schedules'))
      || (perm === '/pricing' && canAccess('/pricing-comercial'))
  }
  const areas = AREAS.map(a => ({ ...a, items: a.items.filter(canSee) })).filter(a => a.items.length > 0)

  // contador de conversas do CRM aguardando resposta (só quem tem o item no menu)
  const crmAwaiting = useCrmAwaiting(areas.some(a => a.items.some(i => i.href === '/crm')))
  const awaiting = crmAwaiting?.mine ?? 0
  const badgeColor = (crmAwaiting?.mine_urgent ?? 0) > 0 ? 'bg-red-500' : 'bg-amber-500'
  const awaitingTitle = `${awaiting} conversa(s) sua(s) aguardando resposta${crmAwaiting?.mine_urgent ? ` — ${crmAwaiting.mine_urgent} urgente(s), há mais de 3 h` : ''}`

  const current = activeHref(pathname)
  const currentArea = areas.find(a => a.items.some(i => i.href === current))
  // no celular, tocar numa área só troca a lista (a gaveta fecharia se navegasse)
  const [peek, setPeek] = useState<string | null>(null)
  useEffect(() => { setPeek(null) }, [pathname])
  const area = areas.find(a => a.id === peek) ?? currentArea ?? areas[0]

  const railItem = (a: Area) => {
    const selected = a.id === area?.id
    return (
      <Link key={a.id} href={a.items[0].href} title={a.label} aria-current={a.id === currentArea?.id ? 'true' : undefined}
        onClick={(e) => { if (isMobile) { e.preventDefault(); setPeek(a.id) } }}
        className={cn('relative flex flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium transition-colors',
          selected ? 'bg-gradient-navy text-white shadow-[0_8px_20px_-8px_rgba(10,31,59,0.45)]' : 'text-navy-muted hover:text-navy hover:bg-[rgba(10,31,59,0.04)]'
        )}
      >
        <a.icon className="w-[18px] h-[18px] shrink-0" />
        {a.label}
        {a.id === 'atendimento' && awaiting > 0 && (
          <span title={awaitingTitle} className={cn('absolute top-0 right-1 min-w-[16px] h-4 px-1 rounded-full text-white text-[9px] font-bold flex items-center justify-center', badgeColor)}>
            {awaiting > 99 ? '99+' : awaiting}
          </span>
        )}
      </Link>
    )
  }

  return (
    <>
    {mobileOpen && <div className="fixed inset-0 modal-backdrop z-40 md:hidden" onClick={() => setMobileOpen(false)} aria-hidden />}
    <div className={cn(
      'relative z-30 shrink-0 flex',
      'max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:transition-transform max-md:duration-300 max-md:bg-white',
      mobileOpen ? 'max-md:translate-x-0' : 'max-md:-translate-x-full',
    )}>
      {/* Barra de áreas */}
      <aside className="flex flex-col items-stretch w-[76px] h-full min-h-0 border-r border-surface-border bg-white">
        <div className="shrink-0 flex justify-center pt-4 pb-3"><LogoIcon /></div>
        <nav aria-label="Áreas" className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 px-1.5 pb-2">
          {areas.filter(a => !a.bottom).map(railItem)}
          <div className="mt-auto flex flex-col gap-1">
            {/* Tutorial (marketing) — após concluir o onboarding */}
            {(isAdmin || isMarketing) && tutorialDone && (
              <Link href="/marketing?tour=1" title="Tutorial" className="flex flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-navy-muted hover:text-navy hover:bg-[rgba(10,31,59,0.04)]">
                <HelpCircle className="w-[18px] h-[18px]" />
                Tutorial
              </Link>
            )}
            {areas.filter(a => a.bottom).map(railItem)}
          </div>
        </nav>
      </aside>

      {/* Sub navbar: páginas da área selecionada */}
      {!collapsed && area && (
        <aside className="flex flex-col w-52 h-full min-h-0 border-r border-surface-border bg-surface-bg max-md:bg-white">
          <p className="shrink-0 px-5 pt-6 pb-3 text-[11px] font-semibold uppercase tracking-widest text-navy-muted/70">{area.label}</p>
          <nav aria-label={area.label} className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-4 space-y-0.5">
            {area.items.map((item, i) => {
              const active = item.href === current
              const newSection = item.section && item.section !== area.items[i - 1]?.section
              return (
                <div key={item.href}>
                  {newSection && <p className="pt-4 pb-1 px-3 text-[10px] font-semibold uppercase tracking-widest text-navy-muted/70">{item.section}</p>}
                  <Link href={item.href} aria-current={active ? 'page' : undefined}
                    className={cn('flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors',
                      active ? 'bg-white text-navy font-semibold shadow-sm ring-1 ring-surface-border' : 'text-navy-muted hover:text-navy hover:bg-[rgba(10,31,59,0.04)]'
                    )}
                  >
                    <item.icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1 min-w-0">{item.label}</span>
                    {item.href === '/crm/conversas' && awaiting > 0 && (
                      <span title={awaitingTitle} className={cn('min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center text-white', badgeColor)}>
                        {awaiting > 99 ? '99+' : awaiting}
                      </span>
                    )}
                  </Link>
                </div>
              )
            })}
          </nav>
        </aside>
      )}

      {/* Botão flutuante de toggle — recolhe a sub navbar */}
      <button
        onClick={toggleCollapse}
        title={collapsed ? 'Abrir sub menu' : 'Recolher sub menu'}
        className="max-md:hidden absolute top-[13px] -right-3.5 z-40 w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all hover:scale-110"
        style={{ backgroundColor: 'var(--color-accent-gold)' }}
      >
        <ChevronLeft
          className="w-4 h-4 text-white transition-transform duration-300"
          style={{ transform: collapsed ? 'rotate(180deg)' : 'rotate(0deg)' }}
        />
      </button>
    </div>
    </>
  )
}
