-- Laboratório CAD: desenho compartilhado com outras pessoas (abrem e editam; só a dona renomeia/apaga).
alter table public.cad_drawings add column if not exists shared_with uuid[] not null default '{}';
create index if not exists cad_drawings_shared_idx on public.cad_drawings using gin (shared_with);
