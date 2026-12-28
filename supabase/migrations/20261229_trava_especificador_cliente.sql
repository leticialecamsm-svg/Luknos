-- Trava: cadastro do tipo "cliente" não pode ser especificador (não gera comissão
-- nem entra no Metropolitano). Só barra o que está sendo gravado agora; registros
-- antigos continuam editáveis enquanto o especificador não mudar.

create or replace function public.trava_especificador_cliente() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  alvo uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
  nome text;
begin
  if alvo is null then return new; end if;
  if tg_op = 'UPDATE' and alvo is not distinct from (to_jsonb(old) ->> tg_argv[0])::uuid then
    return new;
  end if;
  select name into nome from contacts where id = alvo and type = 'client';
  if found then
    raise exception '"%" está cadastrado como CLIENTE e não pode ser especificador (não geraria comissão nem pontos). Corrija o tipo em Parceiros (arquiteto, engenheiro, designer...) ou escolha outro especificador.', nome;
  end if;
  return new;
end $$;

drop trigger if exists trava_especificador on public.quotes;
create trigger trava_especificador before insert or update of architect_id on public.quotes
  for each row execute function public.trava_especificador_cliente('architect_id');

drop trigger if exists trava_especificador on public.solicitations;
create trigger trava_especificador before insert or update of architect_id on public.solicitations
  for each row execute function public.trava_especificador_cliente('architect_id');

drop trigger if exists trava_especificador on public.quote_partners;
create trigger trava_especificador before insert or update of contact_id on public.quote_partners
  for each row execute function public.trava_especificador_cliente('contact_id');

-- O caminho inverso: não deixa virar "cliente" quem já é especificador.
create or replace function public.trava_tipo_especificador() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.type = 'client' and old.type <> 'client' and (
       exists (select 1 from quotes where architect_id = new.id)
    or exists (select 1 from solicitations where architect_id = new.id and deleted_at is null)
    or exists (select 1 from quote_partners where contact_id = new.id)
  ) then
    raise exception '"%" é especificador em orçamentos ou solicitações e não pode virar CLIENTE.', new.name;
  end if;
  return new;
end $$;

drop trigger if exists trava_tipo_especificador on public.contacts;
create trigger trava_tipo_especificador before update of type on public.contacts
  for each row execute function public.trava_tipo_especificador();
