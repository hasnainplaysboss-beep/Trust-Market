-- Manual seller-arranged postage and split seller balances.
-- Review this migration against the target Neon branch before applying.
alter table listings
  add column if not exists shipping_price_pence integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='listings'::regclass and conname='listings_shipping_price_pence_check'
  ) then
    alter table listings add constraint listings_shipping_price_pence_check
      check (shipping_price_pence is null or shipping_price_pence >= 0);
  end if;
end $$;

-- Existing orders keep their historical carrier metadata. New orders use 'manual'.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid='orders'::regclass and contype='c'
      and (pg_get_constraintdef(oid) ilike '%inpost%' or pg_get_constraintdef(oid) ilike '%royal_mail%' or pg_get_constraintdef(oid) ilike '%evri%' or pg_get_constraintdef(oid) ilike '%dpd%')
  loop
    execute format('alter table orders drop constraint %I', c.conname);
  end loop;
end $$;

alter table orders
  add column if not exists shipping_funds_status text not null default 'pending',
  add column if not exists shipping_stripe_transfer_id text,
  add column if not exists shipping_payout_reference text,
  add column if not exists manual_shipping_carrier text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='orders'::regclass and conname='orders_shipping_funds_status_check'
  ) then
    alter table orders add constraint orders_shipping_funds_status_check
      check (shipping_funds_status in ('pending','eligible','transferred','paused','refunded'));
  end if;
end $$;

create unique index if not exists orders_shipping_stripe_transfer_id_key
  on orders(shipping_stripe_transfer_id)
  where shipping_stripe_transfer_id is not null;

alter table seller_payouts
  add column if not exists components jsonb;

create index if not exists listings_shipping_price_idx
  on listings(shipping_price_pence) where status='active';
