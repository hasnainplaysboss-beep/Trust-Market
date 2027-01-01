-- Trust Market additive application schema. Run only after reviewing the target branch.
create extension if not exists pgcrypto;
alter table conversations alter column order_id drop not null;
alter table conversations add column if not exists listing_id uuid references listings(id);
alter table offers add column if not exists message text;
create unique index if not exists conversations_listing_buyer_key on conversations(listing_id,buyer_id);
alter table users add column if not exists username text;
update users set username=lower(regexp_replace(split_part(email,'@',1),'[^a-z0-9_]+','_','g'))||'_'||substr(id::text,1,5) where username is null or username='';
create unique index if not exists users_username_key on users(username);
alter table messages drop constraint if exists messages_message_type_check;
alter table messages add constraint messages_message_type_check check(message_type in('text','image','shipping_qr','system'));
create table if not exists addresses(id uuid primary key default gen_random_uuid(),user_id uuid not null references users(id),line1 text not null,line2 text,city text not null,postcode text not null,country text not null default 'GB' check(country='GB'),created_at timestamptz not null default now());
alter table orders add column if not exists delivery_address_id uuid references addresses(id);
alter table orders add column if not exists manual_payout_reference text;
alter table orders add column if not exists manual_refund_reference text;
create table if not exists transfers(id uuid primary key default gen_random_uuid(),order_id uuid not null unique references orders(id),stripe_transfer_id text unique,amount_pence integer not null,status text not null default 'pending' check(status in('pending','sent','reversed','paused')),created_at timestamptz not null default now());
create table if not exists promotions(id uuid primary key default gen_random_uuid(),listing_id uuid not null references listings(id),seller_id uuid not null references users(id),amount_pence integer not null,status text not null default 'awaiting_manual_payment',stripe_payment_intent_id text,starts_at timestamptz,ends_at timestamptz,created_at timestamptz not null default now());
alter table promotions alter column status set default 'awaiting_manual_payment';
alter table users add column if not exists avatar_url text;
create index if not exists addresses_user_created_idx on addresses(user_id,created_at desc);
create index if not exists promotions_listing_idx on promotions(listing_id,status,ends_at);
create table if not exists seller_carriers(id uuid primary key default gen_random_uuid(),seller_id uuid not null references users(id),carrier text not null check(carrier in('inpost','royal_mail','evri','dpd')),enabled boolean not null default true,created_at timestamptz not null default now(),unique(seller_id,carrier));

-- Carrier quoting and label storage (additive; review before applying to the live Neon branch).
alter table listings add column if not exists weight_grams integer;
alter table listings add column if not exists length_cm integer;
alter table listings add column if not exists width_cm integer;
alter table listings add column if not exists height_cm integer;
alter table listings drop constraint if exists listings_weight_grams_check;
alter table listings add constraint listings_weight_grams_check check(weight_grams is null or weight_grams between 1 and 30000);
alter table listings drop constraint if exists listings_dimensions_check;
alter table listings add constraint listings_dimensions_check check(
  (length_cm is null and width_cm is null and height_cm is null)
  or (length_cm is not null and width_cm is not null and height_cm is not null
      and length_cm between 1 and 200 and width_cm between 1 and 200 and height_cm between 1 and 200)
);
alter table users add column if not exists shipping_address_id uuid references addresses(id);
alter table orders add column if not exists carrier_service_id integer;
alter table orders add column if not exists carrier_cost_pence integer;
alter table orders add column if not exists shipping_provider_reference text;
alter table orders add column if not exists carrier_label_base64 text;
alter table orders add column if not exists carrier_label_mime text;
alter table orders add column if not exists carrier_qr_code text;
alter table orders add column if not exists carrier_label_booked_at timestamptz;
create unique index if not exists orders_shipping_provider_reference_key on orders(shipping_provider_reference) where shipping_provider_reference is not null;
alter table orders drop constraint if exists orders_shipping_pence_check;
alter table orders add constraint orders_shipping_pence_check check(shipping_pence >= 0);
create table if not exists seller_payouts(
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references users(id),
  stripe_payout_id text unique,
  amount_pence integer not null check(amount_pence > 0),
  currency text not null default 'gbp' check(currency='gbp'),
  payout_method text not null check(payout_method in('instant','standard')),
  status text not null default 'pending' check(status in('pending','paid','failed','cancelled')),
  order_ids jsonb not null check(jsonb_typeof(order_ids)='array'),
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists seller_payouts_seller_created_idx on seller_payouts(seller_id,created_at desc);


-- Stripe Connect Accounts v2 direct-charge schema additions.
alter table users add column if not exists stripe_account_version text;
alter table users add column if not exists stripe_account_capability_status text;
alter table users add column if not exists stripe_account_requirements jsonb;
alter table users add column if not exists stripe_account_updated_at timestamptz;
alter table users add column if not exists stripe_last_payout_failure_at timestamptz;
alter table users add column if not exists stripe_last_payout_failure_code text;
alter table orders add column if not exists stripe_connected_account_id text;
alter table orders add column if not exists stripe_charge_id text;
alter table orders add column if not exists stripe_payment_status text;
alter table orders add column if not exists stripe_refunded_amount_pence integer not null default 0;
alter table orders add column if not exists stripe_refund_id text;
alter table orders add column if not exists stripe_dispute_id text;
create unique index if not exists orders_stripe_payment_intent_id_key on orders(stripe_payment_intent_id) where stripe_payment_intent_id is not null;
create index if not exists orders_stripe_connected_account_idx on orders(stripe_connected_account_id,created_at desc) where stripe_connected_account_id is not null;
create table if not exists stripe_connect_events(event_id text primary key,event_type text not null,account_id text,payload jsonb not null,created_at timestamptz not null default now(),processed_at timestamptz);
create index if not exists stripe_connect_events_created_idx on stripe_connect_events(created_at desc);
