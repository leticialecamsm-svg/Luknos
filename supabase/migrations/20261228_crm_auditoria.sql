-- Auditoria do CRM: pendências apontadas pela ronda, com conversa, solicitação e ação sugerida.
create table if not exists public.crm_audit_items (
  id uuid primary key default gen_random_uuid(),
  section text not null check (section in ('problema','responder','quente','promessa','cadastro','orcamento','solicitacao','negociacao')),
  position int not null default 0,
  client_name text not null,
  detail text not null,
  action_label text not null,
  suggested_message text,
  conversation_id uuid references public.crm_conversations(id) on delete set null,
  solicitation_id uuid references public.solicitations(id) on delete set null,
  responsible_user_id uuid references public.users(id) on delete set null,
  status text not null default 'aberto' check (status in ('aberto','feito','descartado')),
  closed_by uuid references public.users(id) on delete set null,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists crm_audit_items_open_idx on public.crm_audit_items (section, position) where status = 'aberto';
alter table public.crm_audit_items enable row level security;
-- sem políticas: leitura e escrita só pelo servidor (service role)
