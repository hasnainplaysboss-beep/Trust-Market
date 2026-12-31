-- Trust Market additive application schema. Run only after reviewing the target branch.
create extension if not exists pgcrypto;
alter table conversations alter column order_id drop not null;
alter table conversations add column if not exists listing_id uuid references listings(id);
alter table offers add column if not exists message text;
create unique index if not exists conversations_listing_buyer_key on conversations(listing_id,buyer_id);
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