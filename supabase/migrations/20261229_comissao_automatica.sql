-- 1) Especificador informado na solicitação passa para o orçamento.
-- 2) Venda fechada por qualquer caminho gera a comissão (não só pelo botão de fechar venda).

create or replace function public.gerar_comissoes(qid uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  insert into commissions (contact_id, quote_id, quote_value, rate, amount, due_date, status)
  select p.contact_id, qid, v.valor, p.rate, round(v.valor * p.rate / 100, 2), v.venc,
         case when v.venc < current_date then 'overdue' else 'scheduled' end
  from (
    select coalesce(n.final_value, q.quoted_value) as valor, n.closed_at + 30 as venc, q.architect_id
    from quotes q join negotiations n on n.quote_id = q.id
    where q.id = qid and n.temperature = 'closed' and n.closed_at is not null
  ) v
  cross join lateral (
    select contact_id, rate from quote_partners where quote_id = qid
    union all
    select c.id, c.commission_rate from contacts c
    where c.id = v.architect_id and c.type <> 'client'
      and not exists (select 1 from quote_partners where quote_id = qid)
  ) p
  where v.valor > 0 and p.rate > 0
  on conflict (quote_id, contact_id) do nothing;
end $$;
revoke all on function public.gerar_comissoes(uuid) from public, anon, authenticated;

create or replace function public.trg_comissao_venda() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  perform gerar_comissoes(new.quote_id);
  return null;
end $$;

drop trigger if exists comissao_venda on public.negotiations;
create trigger comissao_venda after insert or update of temperature, closed_at, final_value on public.negotiations
  for each row when (new.temperature = 'closed') execute function public.trg_comissao_venda();

create or replace function public.trg_comissao_especificador() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  perform gerar_comissoes(new.id);
  return null;
end $$;

-- só quando o orçamento não tinha especificador: trocar um por outro é decisão manual.
drop trigger if exists comissao_especificador on public.quotes;
create trigger comissao_especificador after update of architect_id on public.quotes
  for each row when (old.architect_id is null and new.architect_id is not null)
  execute function public.trg_comissao_especificador();

create or replace function public.trg_propaga_especificador() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  update quotes q set architect_id = new.architect_id
  where q.solicitation_id = new.id
    and q.architect_id is distinct from new.architect_id
    and (q.architect_id is null or (q.architect_id = old.architect_id
         and not exists (select 1 from negotiations n where n.quote_id = q.id and n.temperature = 'closed')));
  return null;
end $$;

drop trigger if exists propaga_especificador on public.solicitations;
create trigger propaga_especificador after update of architect_id on public.solicitations
  for each row when (old.architect_id is distinct from new.architect_id)
  execute function public.trg_propaga_especificador();
