-- Checking prices and selling in the shop's Telegram bot, for shop staff and admins.
-- Adds two new tables and five functions only. Products, prices, orders, sales and customers are not changed.
-- Needs 012_shop_sales.sql first. Safe to run more than once.
-- To undo: drop function public.telegram_code(), public.telegram_link(text, bigint), public.telegram_unlink(bigint),
--            public.telegram_items(bigint, jsonb), public.telegram_sell(bigint, uuid, jsonb, int, text, int), public.telegram_person(bigint);
--          drop table public.shop_telegram, public.shop_telegram_codes;
begin;

do $$
begin
  if to_regclass('public.shop_sales') is null then
    raise exception 'Run 012_shop_sales.sql first. Nothing was changed.';
  end if;
end $$;

-- Which Telegram account belongs to which seller. Only the functions below read or write these tables.
create table if not exists public.shop_telegram (
  telegram_id  bigint primary key,
  user_id      uuid not null unique references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now()
);
create table if not exists public.shop_telegram_codes (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  code        text not null unique,
  expires_at  timestamptz not null
);
alter table public.shop_telegram       enable row level security;
alter table public.shop_telegram_codes enable row level security;
revoke all on public.shop_telegram, public.shop_telegram_codes from anon, authenticated;
grant all on public.shop_telegram, public.shop_telegram_codes to service_role;

-- A code for the person who is signed in. It works once, for 30 minutes.
create or replace function public.telegram_code()
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_code text := 'T' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
begin
  if auth.uid() is null or not public.is_shop_staff() then
    raise exception 'not_allowed';
  end if;
  insert into public.shop_telegram_codes (user_id, code, expires_at) values (auth.uid(), v_code, now() + interval '30 minutes')
  on conflict (user_id) do update set code = excluded.code, expires_at = excluded.expires_at;
  return v_code;
end;
$$;

create or replace function public.telegram_link(p_code text, p_telegram bigint)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  delete from public.shop_telegram_codes where code = p_code and expires_at > now() returning user_id into v_user;
  if v_user is null then
    raise exception 'wrong_code';
  end if;
  delete from public.shop_telegram where telegram_id = p_telegram or user_id = v_user;
  insert into public.shop_telegram (telegram_id, user_id) values (p_telegram, v_user);
  return coalesce((select nullif(trim(full_name), '') from public.profiles where id = v_user), 'Staff');
end;
$$;

create or replace function public.telegram_unlink(p_telegram bigint)
returns void
language sql security definer set search_path = public as $$
  delete from public.shop_telegram where telegram_id = p_telegram;
$$;

-- From here to the end of the request the database treats this as the connected seller,
-- so exactly the same rules apply as on the Sell page. Somebody who may no longer sell is stopped at once.
create or replace function public.telegram_person(p_telegram bigint)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  select user_id into v_user from public.shop_telegram where telegram_id = p_telegram;
  if v_user is null then
    raise exception 'not_connected';
  end if;
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  if not public.is_shop_staff() then
    raise exception 'not_allowed';
  end if;
  return v_user;
end;
$$;

-- The items, and the most this seller may give off in percent (empty for admins).
create or replace function public.telegram_items(p_telegram bigint, p_codes jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.telegram_person(p_telegram);
  return jsonb_build_object(
    'items', public.shop_items(p_codes),
    'limit', case when public.is_admin() then null else coalesce((select staff_discount from public.shop_rules where id = 1), 0) end
  );
end;
$$;

create or replace function public.telegram_sell(p_telegram bigint, p_key uuid, p_items jsonb, p_discount int, p_payment text, p_total int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  perform public.telegram_person(p_telegram);
  v_id := (public.shop_sell(p_key, p_items, p_discount, p_payment, p_total) ->> 'id')::uuid;
  return (select jsonb_build_object('number', sale_number, 'key', receipt_key) from public.shop_sales where id = v_id);
end;
$$;

-- The website's server alone may speak for a Telegram account.
revoke all on function public.telegram_code(), public.telegram_link(text, bigint), public.telegram_unlink(bigint), public.telegram_person(bigint),
  public.telegram_items(bigint, jsonb), public.telegram_sell(bigint, uuid, jsonb, int, text, int) from public, anon, authenticated;
grant execute on function public.telegram_code() to authenticated;
grant execute on function public.telegram_link(text, bigint), public.telegram_unlink(bigint),
  public.telegram_items(bigint, jsonb), public.telegram_sell(bigint, uuid, jsonb, int, text, int) to service_role;

commit;

notify pgrst, 'reload schema';
