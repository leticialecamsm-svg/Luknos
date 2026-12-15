-- Assistente do CRM: transcreve os áudios e monta a "Minha pauta" (o que precisa ser feito)
-- a partir das conversas dos números acompanhados.
--
-- - crm_assistant_watch: quais números o assistente acompanha e para quem é a pauta.
-- - crm_message_transcripts: transcrição dos áudios (tabela separada; NUNCA atualizar crm_messages em massa).
-- - crm_assistant_state: até onde cada conversa já foi analisada.
-- - crm_action_items: os itens da pauta.
-- A edge function crm-assistant roda por pg_cron (transcrever a cada 2 min; triagem a cada 20 min, 7h–20h).

create table if not exists public.crm_assistant_watch (
  instance_id uuid primary key references public.crm_instances(id) on delete cascade,
  owner_user_id uuid not null references public.users(id) on delete cascade,
  transcribe boolean not null default true,
  triage boolean not null default true,
  include_groups boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_message_transcripts (
  message_id uuid primary key references public.crm_messages(id) on delete cascade,
  conversation_id uuid not null references public.crm_conversations(id) on delete cascade,
  status text not null check (status in ('done', 'failed')),
  text text,
  error text,
  attempts int not null default 1,
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_message_transcripts_conv on public.crm_message_transcripts (conversation_id);

create table if not exists public.crm_assistant_state (
  conversation_id uuid primary key references public.crm_conversations(id) on delete cascade,
  analyzed_until timestamptz not null,
  analyzed_at timestamptz not null default now()
);

create table if not exists public.crm_action_items (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.users(id) on delete cascade,
  conversation_id uuid not null references public.crm_conversations(id) on delete cascade,
  category text not null check (category in ('responder', 'providenciar', 'resolver', 'acompanhar')),
  urgency text not null default 'media' check (urgency in ('alta', 'media', 'baixa')),
  title text not null,
  detail text,
  status text not null default 'aberto' check (status in ('aberto', 'feito', 'descartado')),
  closed_by text check (closed_by in ('usuario', 'assistente')),
  closed_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists crm_action_items_owner_open on public.crm_action_items (owner_user_id, status, created_at desc);
create index if not exists crm_action_items_conv on public.crm_action_items (conversation_id, status);

alter table public.crm_assistant_watch enable row level security;
alter table public.crm_message_transcripts enable row level security;
alter table public.crm_assistant_state enable row level security;
alter table public.crm_action_items enable row level security;
revoke all on public.crm_assistant_watch, public.crm_message_transcripts, public.crm_assistant_state, public.crm_action_items from anon;

grant select on public.crm_message_transcripts to authenticated;
drop policy if exists crm_message_transcripts_read on public.crm_message_transcripts;
create policy crm_message_transcripts_read on public.crm_message_transcripts
  for select to authenticated using (public.crm_can_see_conversation(conversation_id));

grant select, update on public.crm_action_items to authenticated;
drop policy if exists crm_action_items_read on public.crm_action_items;
create policy crm_action_items_read on public.crm_action_items
  for select to authenticated using (owner_user_id = auth.uid() or public.wa_is_admin());
drop policy if exists crm_action_items_update on public.crm_action_items;
create policy crm_action_items_update on public.crm_action_items
  for update to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());

grant select on public.crm_assistant_watch to authenticated;
drop policy if exists crm_assistant_watch_read on public.crm_assistant_watch;
create policy crm_assistant_watch_read on public.crm_assistant_watch
  for select to authenticated using (owner_user_id = auth.uid() or public.wa_is_admin());

-- Primeiro número acompanhado: Letícia Luknos (comercial). O pessoal fica de fora.
insert into public.crm_assistant_watch (instance_id, owner_user_id)
select id, default_user_id from public.crm_instances
where id = 'c02ef412-9ca4-4f36-8c09-67b249f83236' and default_user_id is not null
on conflict (instance_id) do nothing;

-- Ponto de partida: só conversa com movimento a partir de agora entra na triagem
-- (sem isso a primeira rodada leria o histórico inteiro dos 205 contatos).
insert into public.crm_assistant_state (conversation_id, analyzed_until)
select c.id, now() - interval '24 hours'
from public.crm_conversations c
join public.crm_assistant_watch w on w.instance_id = c.instance_id
on conflict (conversation_id) do nothing;

insert into public.internal_cron_secrets (name, secret)
values ('crm-assistant', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (name) do nothing;

select cron.schedule('crm-assistant-transcribe', '*/2 * * * *', $job$
  select net.http_post(
    url := 'https://dpobbflxgrjbfpxmtehg.supabase.co/functions/v1/crm-assistant',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select secret from public.internal_cron_secrets where name = 'crm-assistant')),
    body := '{"action":"transcribe"}'::jsonb,
    timeout_milliseconds := 120000
  )
$job$);

-- 7h–20h em Brasília = 10h–23h UTC
select cron.schedule('crm-assistant-triage', '5,25,45 10-23 * * *', $job$
  select net.http_post(
    url := 'https://dpobbflxgrjbfpxmtehg.supabase.co/functions/v1/crm-assistant',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select secret from public.internal_cron_secrets where name = 'crm-assistant')),
    body := '{"action":"triage"}'::jsonb,
    timeout_milliseconds := 300000
  )
$job$);
