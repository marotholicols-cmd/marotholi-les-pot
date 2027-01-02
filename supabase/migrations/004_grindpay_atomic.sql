create or replace function public.grindpay_unlock_order(
  p_order_id uuid,
  p_tx_id text,
  p_raw_sms text
)
returns table(status text, order_ref text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_artist_id uuid;
  v_gross numeric(10,2);
  v_artist_share numeric(10,2);
  v_platform_share numeric(10,2);
  v_fees_share numeric(10,2);
begin
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    return query select 'not_found'::text, null::text;
    return;
  end if;
  if v_order.status <> 'pending' then
    return query select 'already_processed'::text, v_order.order_ref;
    return;
  end if;
  if exists (
    select 1 from public.orders
    where tx_id = p_tx_id and id <> p_order_id
  ) then
    return query select 'duplicate_tx'::text, v_order.order_ref;
    return;
  end if;

  update public.orders
  set status = 'paid', tx_id = p_tx_id, raw_sms = p_raw_sms, paid_at = now()
  where id = p_order_id;

  insert into public.user_library (user_id, song_id, order_id)
  values (v_order.user_id, v_order.song_id, v_order.id)
  on conflict (user_id, song_id)
  do update set order_id = excluded.order_id;

  v_gross := v_order.amount_lsl;
  v_artist_share := round(v_gross * 0.63, 2);
  v_platform_share := round(v_gross * 0.23, 2);
  v_fees_share := round(v_gross - v_artist_share - v_platform_share, 2);

  select artist_id into v_artist_id
  from public.songs
  where id = v_order.song_id;

  if v_artist_id is not null then
    insert into public.artist_earnings (
      artist_id, song_id, order_id, gross_lsl,
      artist_share, platform_share, fees_share, status
    )
    values (
      v_artist_id, v_order.song_id, v_order.id, v_gross,
      v_artist_share, v_platform_share, v_fees_share, 'available'
    )
    on conflict (order_id) do nothing;
  end if;

  return query select 'unlocked'::text, v_order.order_ref;
end;
$$;

create or replace function public.grindpay_request_withdrawal(
  p_artist_id uuid,
  p_phone_econet text
)
returns table(
  status text,
  id uuid,
  amount_lsl numeric,
  available numeric,
  phone_econet text,
  requested_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_available numeric(12,2);
  v_pending uuid;
  v_withdrawal public.withdrawal_requests%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext(p_artist_id::text));

  select id into v_pending
  from public.withdrawal_requests
  where artist_id = p_artist_id
    and status in ('requested', 'approved', 'processing')
  limit 1;
  if v_pending is not null then
    return query select 'pending_exists'::text, null::uuid, null::numeric, null::numeric, null::text, null::timestamptz;
    return;
  end if;

  select coalesce(round(sum(artist_share), 2), 0)
  into v_available
  from public.artist_earnings
  where artist_id = p_artist_id
    and status = 'available';
  if v_available < 35 then
    return query select 'minimum_not_met'::text, null::uuid, null::numeric, v_available, null::text, null::timestamptz;
    return;
  end if;

  insert into public.withdrawal_requests (artist_id, amount_lsl, phone_econet, status)
  values (p_artist_id, v_available, p_phone_econet, 'requested')
  returning * into v_withdrawal;

  update public.artist_earnings
  set status = 'pending_payout'
  where artist_id = p_artist_id
    and status = 'available';

  return query select
    'requested'::text,
    v_withdrawal.id,
    v_withdrawal.amount_lsl,
    v_available,
    v_withdrawal.phone_econet,
    v_withdrawal.requested_at;
end;
$$;

revoke all on function public.grindpay_unlock_order(uuid, text, text) from public;
revoke all on function public.grindpay_request_withdrawal(uuid, text) from public;
grant execute on function public.grindpay_unlock_order(uuid, text, text) to service_role;
grant execute on function public.grindpay_request_withdrawal(uuid, text) to service_role;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_song_id_fkey'
  ) then
    alter table public.orders
      add constraint orders_song_id_fkey
      foreign key (song_id) references public.songs(id) on delete restrict;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'artist_earnings_song_id_fkey'
  ) then
    alter table public.artist_earnings
      add constraint artist_earnings_song_id_fkey
      foreign key (song_id) references public.songs(id) on delete restrict;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'user_library_song_id_fkey'
  ) then
    alter table public.user_library
      add constraint user_library_song_id_fkey
      foreign key (song_id) references public.songs(id) on delete cascade;
  end if;
end;
$$;
