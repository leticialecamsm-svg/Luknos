-- Kotta: desenho oculto da equipe e pedidos de acesso (só colunas novas, nada é alterado).
alter table public.cad_drawings add column if not exists oculto boolean not null default false;
alter table public.cad_drawings add column if not exists pedidos uuid[] not null default '{}';
