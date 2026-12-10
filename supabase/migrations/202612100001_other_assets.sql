begin;

alter table public.pulso_accounts
  drop constraint pulso_accounts_kind_check,
  add constraint pulso_accounts_kind_check
    check (kind in ('bank','card','debt','stock','crypto','yield','loan','asset')),
  add constraint pulso_asset_type_check
    check (kind <> 'asset' or (
      coalesce(payload->>'assetClass', '') in ('investment','property')
      and coalesce(length(btrim(payload->>'assetType')),0) between 1 and 80
    ));

commit;
