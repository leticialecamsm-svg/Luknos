-- Atendimento automático de quem chega por anúncio (tráfego pago): o CRM manda enquetes
-- (região, tipo de obra, arquivos do projeto) e responde conforme os votos.
create table if not exists public.crm_autoflow_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  instance_id uuid references public.crm_instances(id) on delete set null,
  config jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table if not exists public.crm_autoflow_sessions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null unique references public.crm_conversations(id) on delete cascade,
  instance_id uuid not null references public.crm_instances(id) on delete cascade,
  step text not null default 'region' check (step in ('region','type','files','done')),
  answers jsonb not null default '{}'::jsonb,
  current_poll_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.crm_autoflow_settings enable row level security;
alter table public.crm_autoflow_sessions enable row level security;
-- sem policies: só o servidor (service role) lê e grava.

insert into public.crm_autoflow_settings (id, enabled, instance_id, config)
select 1, false, (select id from public.crm_instances where is_main limit 1), $json$
{
  "region": {
    "question": "Olá! 😊 Seja bem-vindo(a) à Luknos Iluminação. Para direcionar melhor o seu atendimento, em qual região está localizado o seu projeto?",
    "options": ["Maceió", "Outra cidade de Alagoas", "Outro estado"],
    "replies": {
      "Maceió": "Que bom ter você por aqui! Atendemos Maceió com todo o carinho. 💡 Já já uma das nossas consultoras continua a conversa com você.",
      "Outra cidade de Alagoas": "Que bom ter você por aqui! Também atendemos outras cidades de Alagoas. 💡 Já já uma das nossas consultoras continua a conversa com você.",
      "Outro estado": "Que bom ter você por aqui! Atendemos projetos de outros estados também. 💡 Já já uma das nossas consultoras continua a conversa com você."
    }
  },
  "type": {
    "question": "Para entendermos melhor: qual é o tipo da obra?",
    "options": ["Residencial", "Comercial", "Reforma de imóvel para investimento"]
  },
  "files": {
    "question": "O que você já tem do projeto? Pode marcar mais de uma opção.",
    "options": ["Planta / projeto arquitetônico", "Imagens 3D (renders)", "Projeto de marcenaria (móveis planejados)", "Pontos elétricos definidos", "Ainda não tenho nada"]
  },
  "final": "Obrigada pelas informações! 💛 Se você tiver arquivos do projeto (planta, imagens 3D, marcenaria ou pontos elétricos), pode enviar por aqui mesmo. Assim que possível, uma consultora da Luknos continua o seu atendimento."
}
$json$::jsonb
on conflict (id) do nothing;
