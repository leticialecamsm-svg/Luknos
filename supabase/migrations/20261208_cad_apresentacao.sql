-- Apresentação ao cliente salva junto do desenho (textos, itens ocultos, marcas e caminhos das imagens).
alter table public.cad_drawings add column if not exists apresentacao jsonb;
