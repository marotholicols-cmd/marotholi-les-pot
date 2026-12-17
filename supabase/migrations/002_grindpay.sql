-- GrindPay v1 — orders, audit, earnings, library, withdrawals
create table if not exists public.orders (
  id uuid default gen_random_uuid() primary key,
  order_ref text unique not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  song_id uuid not null,
  payer_phone text not null,
  amount_lsl numeric(10,2) not null check (amount_lsl > 0),
  provider text not null default 'ecocash' check (provider in ('ecocash','mpesa','visa')),
  status text not null default 'pending' check (status in ('pending','paid','expired','failed','cancelled')),
  tx_id text unique,
  raw_sms text,
  created_at timestamptz default now() not null,
  expires_at timestamptz not null,
  paid_at timestamptz
);
create index if not exists idx_orders_user_status on public.orders(user_id, status);
create index if not exists idx_orders_ref on public.orders(order_ref);
create table if not exists public.sms_audit_logs (
  id uuid default gen_random_uuid() primary key,
  sender text, message text,
  matched_order_id uuid references public.orders(id) on delete set null,
  parse_status text not null default 'received',
  received_at timestamptz default now() not null
);
create table if not exists public.artist_earnings (
  id uuid default gen_random_uuid() primary key,
  artist_id uuid not null references auth.users(id) on delete cascade,
  song_id uuid not null, order_id uuid not null unique references public.orders(id) on delete cascade,
  gross_lsl numeric(10,2) not null, artist_share numeric(10,2) not null,
  platform_share numeric(10,2) not null, fees_share numeric(10,2) not null,
  status text not null default 'available' check (status in ('available','pending_payout','paid')),
  created_at timestamptz default now() not null
);
create table if not exists public.user_library (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  song_id uuid not null, order_id uuid references public.orders(id) on delete set null,
  purchased_at timestamptz default now() not null,
  unique(user_id, song_id)
);
create table if not exists public.withdrawal_requests (
  id uuid default gen_random_uuid() primary key,
  artist_id uuid not null references auth.users(id) on delete cascade,
  amount_lsl numeric(10,2) not null check (amount_lsl >= 35),
  phone_econet text not null,
  status text not null default 'requested' check (status in ('requested','approved','processing','paid','failed','rejected')),
  requested_at timestamptz default now() not null,
  processed_at timestamptz, admin_note text
);
alter table public.orders enable row level security;
alter table public.sms_audit_logs enable row level security;
alter table public.artist_earnings enable row level security;
alter table public.user_library enable row level security;
alter table public.withdrawal_requests enable row level security;
drop policy if exists "users see own orders" on public.orders;
create policy "users see own orders" on public.orders for select using (auth.uid() = user_id);
drop policy if exists "users see own library" on public.user_library;
create policy "users see own library" on public.user_library for select using (auth.uid() = user_id);
drop policy if exists "artists see own earnings" on public.artist_earnings;
create policy "artists see own earnings" on public.artist_earnings for select using (auth.uid() = artist_id);
drop policy if exists "artists see own withdrawals" on public.withdrawal_requests;
create policy "artists see own withdrawals" on public.withdrawal_requests for select using (auth.uid() = artist_id);
