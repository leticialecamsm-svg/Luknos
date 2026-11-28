// Lista de páginas que podem ser liberadas por papel em /admin/users.
// Mantida em sincronia manualmente com o NAV/ADMIN_NAV do Sidebar.
export const PAGE_CATALOG: { href: string; label: string }[] = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/dashboard/tasks', label: 'Tarefas' },
  { href: '/schedules', label: 'Agenda' },
  { href: '/solicitacoes', label: 'Solicitações' },
  { href: '/crm', label: 'CRM WhatsApp' },
  { href: '/site-leads', label: 'Contatos do Site' },
  { href: '/shipping', label: 'Expedição' },
  { href: '/partners', label: 'Parceiros' },
  { href: '/metropolitano', label: 'Metropolitano (pontuação)' },
  { href: '/black-friday', label: 'Black Oferta' },
  { href: '/marketing', label: 'Marketing' },
  { href: '/site-admin', label: 'Site (especificadores)' },
  { href: '/finance', label: 'Financeiro' },
  { href: '/hr', label: 'RH' },
  { href: '/purchases', label: 'Notas de Entrada' },
  { href: '/pricing', label: 'Cotação e Preços' },
  { href: '/pricing-comercial', label: 'Cotação e Preços (comercial — sem margens)' },
  { href: '/fiscal', label: 'Fiscal (NF-e/NFC-e)' },
]
