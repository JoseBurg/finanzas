begin;

-- La tasa es opcional. Los movimientos entre monedas conservan ambos importes.
create or replace function public.pulso_save(expected integer, snapshot jsonb)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  my_id uuid := auth.uid();
  current_version integer;
  section text;
  local_date date := (now() at time zone 'America/Santo_Domingo')::date;
begin
  if my_id is null then raise exception 'Inicia sesión para guardar.' using errcode = '42501'; end if;
  foreach section in array array['accounts','categories','journal','rules','occurrences','targets','quotes','rates'] loop
    if jsonb_typeof(snapshot->section) is distinct from 'array' then
      raise exception 'Colección de datos inválida.' using errcode = '22023';
    end if;
  end loop;
  insert into public.pulso_profiles(owner_id) values(my_id) on conflict do nothing;
  select version into current_version from public.pulso_profiles where owner_id = my_id for update;
  if current_version is distinct from expected then
    raise exception 'Actualiza la versión de tus datos antes de guardar.' using errcode = '40001';
  end if;

  -- La versión bloqueada y las claves foráneas protegen la sustitución atómica del estado del titular.
  delete from public.pulso_occurrences where owner_id = my_id;
  delete from public.pulso_budget_targets where owner_id = my_id;
  delete from public.pulso_quotes where owner_id = my_id;
  delete from public.pulso_fx_rates where owner_id = my_id;
  delete from public.pulso_recurring_rules where owner_id = my_id;
  delete from public.pulso_journal where owner_id = my_id;
  delete from public.pulso_categories where owner_id = my_id;
  delete from public.pulso_accounts where owner_id = my_id;

  insert into public.pulso_accounts
  select my_id,x->>'id',x->>'kind',x->>'currency',(x->>'opened')::date,x
  from jsonb_array_elements(snapshot->'accounts') x;
  insert into public.pulso_categories
  select my_id,x->>'id',x->>'kind',x
  from jsonb_array_elements(snapshot->'categories') x;

  insert into public.pulso_journal
  select my_id,x->>'id',(x->>'date')::date,x->>'kind',x->>'from',x->>'to',x->>'category',
    (x->>'amount')::bigint,(x->>'received')::bigint,(x->>'principal')::bigint,(x->>'interest')::bigint,(x->>'fees')::bigint,
    (x->>'fx')::numeric,x
  from jsonb_array_elements(snapshot->'journal') x;

  insert into public.pulso_recurring_rules
  select my_id,x->>'id',x->>'kind',x->>'from',x->>'to',x->>'category',x->>'start',x->>'end',
    (x->>'amount')::bigint,(x->>'day')::integer,x
  from jsonb_array_elements(snapshot->'rules') x;
  insert into public.pulso_occurrences
  select my_id,x->>'rule',x->>'month',x->>'movement',(x->>'amount')::bigint,coalesce((x->>'skipped')::boolean,false),x
  from jsonb_array_elements(snapshot->'occurrences') x;
  insert into public.pulso_budget_targets
  select my_id,x->>'month',x->>'category',(x->>'amount')::bigint,x
  from jsonb_array_elements(snapshot->'targets') x;
  insert into public.pulso_quotes
  select my_id,x->>'account',(x->>'date')::date,(x->>'price')::numeric,x
  from jsonb_array_elements(snapshot->'quotes') x;
  insert into public.pulso_fx_rates
  select my_id,(x->>'date')::date,(x->>'rate')::numeric,x
  from jsonb_array_elements(snapshot->'rates') x;

  if exists (
    select 1 from public.pulso_journal j
    left join public.pulso_accounts a on (a.owner_id,a.id) = (j.owner_id,j.source_id)
    left join public.pulso_accounts b on (b.owner_id,b.id) = (j.owner_id,j.destination_id)
    left join public.pulso_categories c on (c.owner_id,c.id) = (j.owner_id,j.category_id)
    where j.owner_id = my_id and (
      j.date > local_date or j.date < a.opened or j.date < b.opened
      or (j.received is not null and (j.kind not in ('transfer','card_payment') or a.currency is not distinct from b.currency))
      or (j.kind in ('transfer','card_payment') and a.currency <> b.currency and j.received is null)
      or coalesce(case j.kind
        when 'opening' then a.id is null and b.kind not in ('stock','crypto') and j.date = b.opened
          and j.category_id is null and (j.amount < 0) = (b.kind in ('card','debt'))
        when 'income' then a.id is null and b.kind in ('bank','yield') and c.kind = 'income'
        when 'expense' then b.id is null and a.kind in ('bank','yield','card') and c.kind = 'expense' and c.id <> 'expense-0'
        when 'transfer' then a.kind in ('bank','yield') and b.kind in ('bank','yield') and (c.id is null or c.id = 'expense-0')
        when 'card_payment' then a.kind in ('bank','yield') and b.kind = 'card' and c.id is null
        when 'debt_payment' then a.kind in ('bank','yield') and b.kind = 'debt' and a.currency = b.currency and c.kind = 'expense' and c.id <> 'expense-0'
        when 'loan_issue' then a.kind in ('bank','yield') and b.kind = 'loan' and a.currency = b.currency and c.id is null
        when 'loan_receipt' then a.kind = 'loan' and b.kind in ('bank','yield') and a.currency = b.currency and c.kind = 'income'
      end,false) = false)
  ) then raise exception 'Hay movimientos incompatibles con sus cuentas, monedas, fechas o categorías.' using errcode = '23514'; end if;

  if exists (
    select 1 from public.pulso_occurrences o
    join public.pulso_recurring_rules r on (r.owner_id,r.id) = (o.owner_id,o.rule_id)
    left join public.pulso_journal j on (j.owner_id,j.id) = (o.owner_id,o.movement_id)
    where o.owner_id = my_id and (o.month < r.starts or o.month > r.ends or
      (j.id is not null and (to_char(j.date,'YYYY-MM') <> o.month or j.kind <> r.kind)))
  ) then raise exception 'Una confirmación no corresponde a su regla y mes.' using errcode = '23514'; end if;

  if exists (
    with changes as (
      select destination_id as account_id,date,case kind when 'debt_payment' then principal
        when 'card_payment' then coalesce(received,amount) when 'transfer' then coalesce(received,amount) else amount end as delta
      from public.pulso_journal where owner_id = my_id and destination_id is not null
      union all
      select source_id,date,case kind when 'loan_receipt' then -principal else -amount end
      from public.pulso_journal where owner_id = my_id and source_id is not null
    ), daily as (
      select account_id,date,sum(delta) as delta from changes group by account_id,date
    ), running as (
      select account_id,sum(delta) over (partition by account_id order by date) as balance from daily
    )
    select 1 from running r join public.pulso_accounts a on a.owner_id = my_id and a.id = r.account_id
    where (a.kind in ('debt','card') and r.balance > 0) or (a.kind = 'loan' and r.balance < 0)
  ) then raise exception 'Un pago o una devolución excede el saldo de su cuenta.' using errcode = '23514'; end if;

  update public.pulso_profiles set version = current_version + 1 where owner_id = my_id;
  return current_version + 1;
end;
$$;

commit;
