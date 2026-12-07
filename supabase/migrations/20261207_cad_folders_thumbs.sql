-- Laboratório CAD: pastas (aninhadas) e miniatura dos desenhos.
create table if not exists public.cad_folders (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null,
  parent uuid references public.cad_folders(id) on delete set null,
  name text not null,
  created_at timestamptz not null default now()
);
create index if not exists cad_folders_owner_idx on public.cad_folders (owner);
alter table public.cad_folders enable row level security;
alter table public.cad_drawings add column if not exists folder_id uuid references public.cad_folders(id) on delete set null;
alter table public.cad_drawings add column if not exists thumb text;
