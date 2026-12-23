-- Enquetes enviadas/recebidas pelo CRM: guarda a chave da enquete (messageSecret) para decifrar
-- os votos, que o WhatsApp manda criptografados.
create table if not exists public.crm_polls (
  id uuid primary key default gen_random_uuid(),
  instance_id uuid not null references public.crm_instances(id) on delete cascade,
  conversation_id uuid references public.crm_conversations(id) on delete set null,
  provider_message_id text not null,
  from_me boolean not null default false,
  name text,
  options text[] not null default '{}',
  secret_b64 text not null,
  created_at timestamptz not null default now(),
  unique (instance_id, provider_message_id)
);
alter table public.crm_polls enable row level security;
-- sem policies: só as Edge Functions (service role) leem e gravam.
