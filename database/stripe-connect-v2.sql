-- Additive migration for Trust Market's Stripe Accounts v2 direct-charge integration.
-- Apply this migration to the Neon database before deploying the new application code.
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

create unique index if not exists orders_stripe_payment_intent_id_key
  on orders(stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;
create index if not exists orders_stripe_connected_account_idx
  on orders(stripe_connected_account_id, created_at desc)
  where stripe_connected_account_id is not null;

create table if not exists stripe_connect_events (
  event_id text primary key,
  event_type text not null,
  account_id text,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists stripe_connect_events_created_idx
  on stripe_connect_events(created_at desc);