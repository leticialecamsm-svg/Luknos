-- Laboratório CAD: histórico de versões dos desenhos (quem mudou o quê, e voltar atrás).
-- Acesso só pelas server actions (cliente admin); RLS ligada, sem políticas.
create table if not exists public.cad_drawing_versions (
  id uuid primary key default gen_random_uuid(),
  drawing_id uuid not null references public.cad_drawings(id) on delete cascade,
  user_id uuid,
  state jsonb not null,
  summary text not null default '',
  fixed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cad_drawing_versions_idx on public.cad_drawing_versions (drawing_id, created_at desc);
alter table public.cad_drawing_versions enable row level security;
