begin;

create table public.pulso_profiles (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  version integer not null default 0 check (version >= 0)
);

create table public.pulso_accounts (
  owner_id uuid not null references public.pulso_profiles(owner_id) on delete cascade,
  id text not null,
  kind text not null check (kind in ('bank','card','debt','stock','crypto','yield','loan')),
  currency text not null check (currency in ('DOP','USD')),
  opened date not null,
  payload jsonb not null check (length(btrim(payload->>'name')) between 1 and 100),
  primary key (owner_id,id)
);

create table public.pulso_categories (
  owner_id uuid not null references public.pulso_profiles(owner_id) on delete cascade,
  id text not null,
  kind text not null check (kind in ('income','expense')),
  payload jsonb not null check (length(btrim(payload->>'name')) between 1 and 100),
  primary key (owner_id,id)
);
create unique index pulso_category_name on public.pulso_categories (owner_id,kind,lower(btrim(payload->>'name')));

create table public.pulso_journal (
  owner_id uuid not null references public.pulso_profiles(owner_id) on delete cascade,
  id text not null,
  date date not null,
  kind text not null check (kind in ('opening','income','expense','transfer','card_payment','debt_payment','loan_issue','loan_receipt')),
  source_id text,
  destination_id text,
  category_id text,
  amount bigint not null check (amount between -9007199254740991 and 9007199254740991),
  received bigint check (received between 1 and 9007199254740991),
  principal bigint check (principal between 0 and 9007199254740991),
  interest bigint check (interest between 0 and 9007199254740991),
  fees bigint check (fees between 0 and 9007199254740991),
  fx numeric check (fx > 0 and fx <= 100000),
  payload jsonb not null check (length(btrim(payload->>'name')) between 1 and 100),
  primary key (owner_id,id),
  foreign key (owner_id,source_id) references public.pulso_accounts(owner_id,id),
  foreign key (owner_id,destination_id) references public.pulso_accounts(owner_id,id),
  foreign key (owner_id,category_id) references public.pulso_categories(owner_id,id),
  check (source_id is distinct from destination_id),
  check (case when kind = 'opening' then amount <> 0 else amount > 0 end),
  check (case when kind in ('debt_payment','loan_receipt') then
    principal is not null and interest is not null and fees is not null and amount = principal + interest + fees
    else principal is null and interest is null and fees is null end),
  check (kind <> 'loan_receipt' or fees = 0)
);
create index pulso_journal_date on public.pulso_journal (owner_id,date);
create unique index pulso_one_opening on public.pulso_journal (owner_id,destination_id) where kind = 'opening';

create table public.pulso_recurring_rules (
  owner_id uuid not null references public.pulso_profiles(owner_id) on delete cascade,
  id text not null,
  kind text not null check (kind in ('income','expense','transfer','card_payment','debt_payment')),
  source_id text,
  destination_id text,
  category_id text,
  starts text not null check (starts ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  ends text check (ends ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and ends >= starts),
  amount bigint not null check (amount between 1 and 9007199254740991),
  day integer not null check (day between 1 and 31),
  payload jsonb not null check (length(btrim(payload->>'name')) between 1 and 100),
  primary key (owner_id,id),
  foreign key (owner_id,source_id) references public.pulso_accounts(owner_id,id),
  foreign key (owner_id,destination_id) references public.pulso_accounts(owner_id,id),
  foreign key (owner_id,category_id) references public.pulso_categories(owner_id,id),
  check (source_id is distinct from destination_id)
);

create table public.pulso_occurrences (
  owner_id uuid not null references public.pulso_profiles(owner_id) on delete cascade,
  rule_id text not null,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  movement_id text,
  amount bigint not null check (amount between 1 and 9007199254740991),
  skipped boolean not null default false,
  payload jsonb not null,
  primary key (owner_id,rule_id,month),
  unique(owner_id,movement_id),
  foreign key (owner_id,rule_id) references public.pulso_recurring_rules(owner_id,id),
  foreign key (owner_id,movement_id) references public.pulso_journal(owner_id,id),
  check (movement_id is null or not skipped)
);

create table public.pulso_budget_targets (
  owner_id uuid not null references public.pulso_profiles(owner_id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  category_id text not null,
  amount bigint not null check (amount between 0 and 9007199254740991),
  payload jsonb not null,
  primary key (owner_id,month,category_id),
  foreign key (owner_id,category_id) references public.pulso_categories(owner_id,id)
);

create table public.pulso_quotes (
  owner_id uuid not null references public.pulso_profiles(owner_id) on delete cascade,
  account_id text not null,
  date date not null,
  price numeric not null check (price >= 0 and price < 'Infinity'::numeric),
  payload jsonb not null,
  primary key (owner_id,account_id,date),
  foreign key (owner_id,account_id) references public.pulso_accounts(owner_id,id)
);

create table public.pulso_fx_rates (
  owner_id uuid not null references public.pulso_profiles(owner_id) on delete cascade,
  date date not null,
  rate numeric not null check (rate > 0 and rate <= 100000),
  payload jsonb not null,
  primary key (owner_id,date)
);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'pulso_profiles','pulso_accounts','pulso_categories','pulso_journal','pulso_recurring_rules',
    'pulso_occurrences','pulso_budget_targets','pulso_quotes','pulso_fx_rates'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('create policy pulso_read_own on public.%I for select to authenticated using ((select auth.uid()) = owner_id)', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to authenticated', table_name);
  end loop;
end $$;

create function public.pulso_load()
returns jsonb
language sql stable security invoker set search_path = ''
as $$
select jsonb_build_object(
  'version',coalesce((select version from public.pulso_profiles where owner_id = my_id),0),
  'data',jsonb_build_object(
    'accounts',coalesce((select jsonb_agg(payload order by opened,id) from public.pulso_accounts where owner_id = my_id),'[]'),
    'categories',coalesce((select jsonb_agg(payload order by kind,length(id),id) from public.pulso_categories where owner_id = my_id),'[]'),
    'journal',coalesce((select jsonb_agg(payload order by date,id) from public.pulso_journal where owner_id = my_id),'[]'),
    'rules',coalesce((select jsonb_agg(payload order by starts,day,id) from public.pulso_recurring_rules where owner_id = my_id),'[]'),
    'occurrences',coalesce((select jsonb_agg(payload order by month,rule_id) from public.pulso_occurrences where owner_id = my_id),'[]'),
    'targets',coalesce((select jsonb_agg(payload order by month,category_id) from public.pulso_budget_targets where owner_id = my_id),'[]'),
    'quotes',coalesce((select jsonb_agg(payload order by date,account_id) from public.pulso_quotes where owner_id = my_id),'[]'),
    'rates',coalesce((select jsonb_agg(payload order by date) from public.pulso_fx_rates where owner_id = my_id),'[]')
  )
)
from (select auth.uid() as my_id) subject;
$$;

create function public.pulso_save(expected integer, snapshot jsonb)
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
      or (j.kind <> 'opening' and j.fx is null and (a.currency = 'USD' or b.currency = 'USD'))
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

revoke all on function public.pulso_load() from public, anon;
revoke all on function public.pulso_save(integer,jsonb) from public, anon;
grant execute on function public.pulso_load() to authenticated;
grant execute on function public.pulso_save(integer,jsonb) to authenticated;

commit;
