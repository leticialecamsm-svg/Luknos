-- Mensagens agendadas do CRM: o atendente escreve agora e o sistema envia na hora marcada.
create table if not exists public.crm_scheduled_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.crm_conversations(id) on delete cascade,
  sender_user_id uuid not null references public.users(id) on delete cascade,
  acted_by_user_id uuid references public.users(id) on delete set null,
  body text not null,
  mentioned text[] not null default '{}',
  mention_all boolean not null default false,
  quoted_provider_id text,
  quoted_text text,
  send_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','canceled')),
  error text,
  claimed_at timestamptz,
  sent_at timestamptz,
  sent_message_id uuid references public.crm_messages(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists crm_scheduled_due_idx on public.crm_scheduled_messages (send_at) where status in ('pending','sending');
create index if not exists crm_scheduled_conv_idx on public.crm_scheduled_messages (conversation_id) where status in ('pending','sending','failed');
alter table public.crm_scheduled_messages enable row level security;
-- sem políticas: leitura e escrita só pelo servidor (service role)

insert into public.internal_cron_secrets (name, secret)
values ('crm-scheduled', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (name) do nothing;

-- a cada minuto, e só chama o sistema quando há algo vencido
select cron.schedule('crm-scheduled', '* * * * *', $job$
  select net.http_post(
    url := 'https://luknos.vercel.app/api/cron/crm-scheduled',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select secret from public.internal_cron_secrets where name = 'crm-scheduled')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
  where exists (select 1 from public.crm_scheduled_messages where status in ('pending','sending') and send_at <= now())
$job$);
