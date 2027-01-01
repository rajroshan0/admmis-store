-- ============================================================================
-- Admmis Store — database schema for Supabase (Postgres)
-- Run this whole file once in: Supabase Dashboard → SQL Editor → New query.
-- It is safe to read top to bottom; every table has Row Level Security (RLS).
-- ============================================================================

-- ─── Profiles (one row per signed-up user) ──────────────────────────────────
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  phone       text,
  role        text not null default 'customer' check (role in ('customer', 'admin')),
  created_at  timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', '')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ─── Catalogue ──────────────────────────────────────────────────────────────
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name_en     text not null,
  name_ne     text not null,
  sort_order  int  not null default 0
);

create table if not exists public.products (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique,
  name_en         text not null,
  name_ne         text,
  description_en  text,
  description_ne  text,
  price           int  not null check (price >= 0),          -- NPR, whole rupees
  compare_at_price int check (compare_at_price is null or compare_at_price >= 0),
  category_id     uuid references public.categories(id) on delete set null,
  images          text[] not null default '{}',
  is_active       boolean not null default true,
  is_featured     boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists products_category_idx on public.products (category_id);
create index if not exists products_active_idx on public.products (is_active, created_at desc);

drop trigger if exists products_updated_at on public.products;
create trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

create table if not exists public.product_variants (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products(id) on delete cascade,
  size        text,
  color       text,
  stock       int  not null default 0 check (stock >= 0)
);
create unique index if not exists product_variants_unique_idx
  on public.product_variants (product_id, coalesce(size, ''), coalesce(color, ''));

-- ─── Store settings (single row) ────────────────────────────────────────────
create table if not exists public.store_settings (
  id                  int primary key default 1 check (id = 1),
  shipping_fee        int not null default 150,       -- NPR
  free_shipping_over  int not null default 5000,      -- NPR subtotal
  cod_enabled         boolean not null default true,
  esewa_enabled       boolean not null default true
);
insert into public.store_settings (id) values (1) on conflict (id) do nothing;

-- ─── Orders ─────────────────────────────────────────────────────────────────
create table if not exists public.orders (
  id                      uuid primary key default gen_random_uuid(),
  order_number            bigint generated always as identity (start with 1001),
  user_id                 uuid not null references auth.users(id) on delete restrict,
  status                  text not null default 'pending'
                          check (status in ('pending','confirmed','processing','shipped','delivered','cancelled')),
  payment_method          text not null check (payment_method in ('cod','esewa')),
  payment_status          text not null default 'unpaid'
                          check (payment_status in ('unpaid','paid','failed','refunded')),
  subtotal                int not null default 0,
  shipping_fee            int not null default 0,
  total                   int not null default 0,
  shipping_name           text not null,
  shipping_phone          text not null,
  shipping_address        text not null,
  shipping_city           text not null,
  shipping_district       text,
  notes                   text,
  esewa_transaction_uuid  text unique,
  esewa_ref_id            text,
  paid_at                 timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index if not exists orders_user_idx on public.orders (user_id, created_at desc);
create index if not exists orders_status_idx on public.orders (status, created_at desc);

drop trigger if exists orders_updated_at on public.orders;
create trigger orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

create table if not exists public.order_items (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders(id) on delete cascade,
  product_id  uuid references public.products(id) on delete set null,
  variant_id  uuid references public.product_variants(id) on delete set null,
  name        text not null,
  size        text,
  color       text,
  unit_price  int not null,
  quantity    int not null check (quantity > 0),
  image       text
);
create index if not exists order_items_order_idx on public.order_items (order_id);

-- ─── Row Level Security ─────────────────────────────────────────────────────
alter table public.profiles         enable row level security;
alter table public.categories       enable row level security;
alter table public.products         enable row level security;
alter table public.product_variants enable row level security;
alter table public.store_settings   enable row level security;
alter table public.orders           enable row level security;
alter table public.order_items      enable row level security;

-- profiles: users read/update themselves (name + phone only), admins read all
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select
  using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());
-- A customer must never be able to promote themselves to admin:
revoke update on public.profiles from authenticated, anon;
grant update (full_name, phone) on public.profiles to authenticated;

-- categories: public read, admin write
drop policy if exists "categories read" on public.categories;
create policy "categories read" on public.categories for select using (true);
drop policy if exists "categories admin write" on public.categories;
create policy "categories admin write" on public.categories for all
  using (public.is_admin()) with check (public.is_admin());

-- products: public sees active ones, admin sees and writes everything
drop policy if exists "products read" on public.products;
create policy "products read" on public.products for select
  using (is_active or public.is_admin());
drop policy if exists "products admin write" on public.products;
create policy "products admin write" on public.products for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "variants read" on public.product_variants;
create policy "variants read" on public.product_variants for select
  using (
    public.is_admin()
    or exists (select 1 from public.products p where p.id = product_id and p.is_active)
  );
drop policy if exists "variants admin write" on public.product_variants;
create policy "variants admin write" on public.product_variants for all
  using (public.is_admin()) with check (public.is_admin());

-- settings: public read, admin update
drop policy if exists "settings read" on public.store_settings;
create policy "settings read" on public.store_settings for select using (true);
drop policy if exists "settings admin update" on public.store_settings;
create policy "settings admin update" on public.store_settings for update
  using (public.is_admin()) with check (public.is_admin());

-- orders: customers read their own, admins read and update all.
-- Customers cannot insert/update directly: orders are created by place_order()
-- below so prices and stock are always calculated on the server.
drop policy if exists "orders read" on public.orders;
create policy "orders read" on public.orders for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "orders admin update" on public.orders;
create policy "orders admin update" on public.orders for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "order items read" on public.order_items;
create policy "order items read" on public.order_items for select
  using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

-- ─── Promo codes, order placement and cancel logic (also available as migrations/002_promo_codes.sql) ──
-- ─── Orders remember the discount ───────────────────────────────────────────
alter table public.orders add column if not exists discount   int  not null default 0;
alter table public.orders add column if not exists promo_code text;

-- ─── Promo codes ────────────────────────────────────────────────────────────
create table if not exists public.promo_codes (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,30}$'),
  kind          text not null check (kind in ('percent', 'fixed')),
  value         int  not null check (value > 0),
  min_subtotal  int  not null default 0 check (min_subtotal >= 0),
  max_uses      int  check (max_uses is null or max_uses > 0),
  uses          int  not null default 0,
  once_per_user boolean not null default true,
  starts_at     timestamptz,
  expires_at    timestamptz,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  check (kind <> 'percent' or value <= 90)
);

alter table public.promo_codes enable row level security;
-- Customers cannot list codes (that would leak them). They test a code through preview_promo() below.
drop policy if exists "promo admin all" on public.promo_codes;
create policy "promo admin all" on public.promo_codes for all
  using (public.is_admin()) with check (public.is_admin());

-- Internal: decides whether a code applies to a subtotal for a user. Returns the discount or an error name.
create or replace function public.promo_check(p_code text, p_subtotal int, p_uid uuid)
returns table (discount int, code text, error text, min_subtotal int)
language plpgsql security definer set search_path = public as $$
declare
  v public.promo_codes;
  d int;
begin
  select * into v from public.promo_codes where promo_codes.code = upper(trim(coalesce(p_code, '')));
  if not found or not v.is_active then
    return query select 0, null::text, 'promo_invalid', 0; return;
  end if;
  if (v.starts_at is not null and v.starts_at > now()) or (v.expires_at is not null and v.expires_at <= now()) then
    return query select 0, v.code, 'promo_expired', 0; return;
  end if;
  if v.max_uses is not null and v.uses >= v.max_uses then
    return query select 0, v.code, 'promo_used_up', 0; return;
  end if;
  if v.once_per_user and p_uid is not null and exists (
    select 1 from public.orders o
     where o.user_id = p_uid and o.promo_code = v.code and o.status <> 'cancelled'
  ) then
    return query select 0, v.code, 'promo_already_used', 0; return;
  end if;
  if p_subtotal < v.min_subtotal then
    return query select 0, v.code, 'promo_min', v.min_subtotal; return;
  end if;

  if v.kind = 'percent' then
    d := floor(p_subtotal * v.value / 100.0)::int;
  else
    d := v.value;
  end if;
  d := least(d, p_subtotal);
  return query select d, v.code, null::text, 0;
end;
$$;
revoke all on function public.promo_check(text, int, uuid) from public, anon, authenticated;

-- What the checkout page calls to show "You save Rs. X" before the customer pays.
-- Prices come from the database, never from the browser.
create or replace function public.preview_promo(p_code text, p_items jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_subtotal int := 0;
  c          record;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('ok', false, 'error', 'empty_cart');
  end if;

  select coalesce(sum(p.price * least(greatest(q.qty, 1), 20)), 0)::int into v_subtotal
    from (
      select (e ->> 'variant_id')::uuid as variant_id, sum((e ->> 'quantity')::int)::int as qty
        from jsonb_array_elements(p_items) e group by 1
    ) q
    join public.product_variants v on v.id = q.variant_id
    join public.products p on p.id = v.product_id and p.is_active;

  select * into c from public.promo_check(p_code, v_subtotal, v_uid);
  if c.error is not null then
    return jsonb_build_object('ok', false, 'error', c.error, 'min', c.min_subtotal);
  end if;
  return jsonb_build_object('ok', true, 'code', c.code, 'discount', c.discount);
end;
$$;
revoke all on function public.preview_promo(text, jsonb) from public, anon;
grant execute on function public.preview_promo(text, jsonb) to authenticated;

-- ─── Place an order (server-side pricing + atomic stock decrement + optional promo) ──
drop function if exists public.place_order(jsonb, text, text, text, text, text, text, text);

create or replace function public.place_order(
  p_items          jsonb,
  p_name           text,
  p_phone          text,
  p_address        text,
  p_city           text,
  p_district       text,
  p_notes          text,
  p_payment_method text,
  p_promo          text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid        uuid := auth.uid();
  v_settings   public.store_settings;
  v_order_id   uuid;
  v_order_no   bigint;
  v_subtotal   int := 0;
  v_discount   int := 0;
  v_promo      text := null;
  v_shipping   int := 0;
  v_total      int;
  r            record;
  v_var        record;
  c            record;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_payment_method not in ('cod', 'esewa') then
    raise exception 'invalid_payment_method';
  end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_phone), '') = ''
     or coalesce(trim(p_address), '') = '' or coalesce(trim(p_city), '') = '' then
    raise exception 'invalid_shipping';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_cart';
  end if;

  select * into v_settings from public.store_settings where id = 1;
  if (p_payment_method = 'cod' and not v_settings.cod_enabled)
     or (p_payment_method = 'esewa' and not v_settings.esewa_enabled) then
    raise exception 'payment_method_disabled';
  end if;

  insert into public.orders (
    user_id, payment_method, shipping_name, shipping_phone, shipping_address,
    shipping_city, shipping_district, notes
  ) values (
    v_uid, p_payment_method, trim(p_name), trim(p_phone), trim(p_address),
    trim(p_city), nullif(trim(coalesce(p_district, '')), ''), nullif(trim(coalesce(p_notes, '')), '')
  ) returning id, order_number into v_order_id, v_order_no;

  for r in
    select (e ->> 'variant_id')::uuid as variant_id,
           sum((e ->> 'quantity')::int)::int as qty
    from jsonb_array_elements(p_items) e
    group by 1
    order by 1
  loop
    if r.qty < 1 or r.qty > 20 then
      raise exception 'invalid_quantity';
    end if;

    select v.id, v.size, v.color, v.stock,
           p.id as product_id, p.name_en, p.price, p.images
      into v_var
      from public.product_variants v
      join public.products p on p.id = v.product_id
     where v.id = r.variant_id and p.is_active
       for update of v;

    if not found then
      raise exception 'item_unavailable';
    end if;
    if v_var.stock < r.qty then
      raise exception 'out_of_stock:%', v_var.name_en;
    end if;

    update public.product_variants set stock = stock - r.qty where id = v_var.id;

    insert into public.order_items (
      order_id, product_id, variant_id, name, size, color, unit_price, quantity, image
    ) values (
      v_order_id, v_var.product_id, v_var.id, v_var.name_en, v_var.size, v_var.color,
      v_var.price, r.qty, v_var.images[1]
    );

    v_subtotal := v_subtotal + v_var.price * r.qty;
  end loop;

  -- Promo code: lock the row so two simultaneous orders cannot both use the last redemption.
  if coalesce(trim(p_promo), '') <> '' then
    perform 1 from public.promo_codes where promo_codes.code = upper(trim(p_promo)) for update;
    select * into c from public.promo_check(p_promo, v_subtotal, v_uid);
    if c.error is not null then
      raise exception '%', c.error;
    end if;
    v_discount := c.discount;
    v_promo := c.code;
    update public.promo_codes set uses = uses + 1 where promo_codes.code = v_promo;
  end if;

  -- Free delivery is judged on the basket value before the discount.
  if v_subtotal >= v_settings.free_shipping_over then
    v_shipping := 0;
  else
    v_shipping := v_settings.shipping_fee;
  end if;
  v_total := v_subtotal - v_discount + v_shipping;

  update public.orders
     set subtotal = v_subtotal, discount = v_discount, promo_code = v_promo,
         shipping_fee = v_shipping, total = v_total
   where id = v_order_id;

  return jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_no,
    'total', v_total,
    'payment_method', p_payment_method
  );
end;
$$;

revoke all on function public.place_order(jsonb, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text, text, text, text, text, text, text) to authenticated;

-- ─── Cancelling an order returns its stock and its promo redemption ─────────
create or replace function public.restore_stock_on_cancel()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'cancelled_order_cannot_reopen';
  end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.product_variants v
       set stock = v.stock + oi.quantity
      from public.order_items oi
     where oi.order_id = new.id and oi.variant_id = v.id;
    if new.promo_code is not null then
      update public.promo_codes set uses = greatest(uses - 1, 0) where promo_codes.code = new.promo_code;
    end if;
  end if;
  return new;
end;
$$;

-- ─── Customer self-cancel (only unpaid, still-pending orders) ───────────────
create or replace function public.cancel_my_order(p_order_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.orders
     set status = 'cancelled'
   where id = p_order_id
     and user_id = auth.uid()
     and status = 'pending'
     and payment_status <> 'paid';
  if not found then
    raise exception 'cannot_cancel';
  end if;
end;
$$;

revoke all on function public.cancel_my_order(uuid) from public, anon;
grant execute on function public.cancel_my_order(uuid) to authenticated;

-- ─── Put stock back whenever an order becomes cancelled ─────────────────────
-- A cancelled order can't be re-opened (its stock has already been released);
-- if the customer still wants the items, they place a new order.
-- (restore_stock_on_cancel() is defined with the promo-code block above.)
drop trigger if exists orders_restore_stock on public.orders;
create trigger orders_restore_stock after update of status on public.orders
  for each row execute function public.restore_stock_on_cancel();

-- ─── Storage bucket for product photos ──────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "product images public read" on storage.objects;
create policy "product images public read" on storage.objects for select
  using (bucket_id = 'product-images');
drop policy if exists "product images admin insert" on storage.objects;
create policy "product images admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "product images admin update" on storage.objects;
create policy "product images admin update" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "product images admin delete" on storage.objects;
create policy "product images admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());

-- ─── AI try-on (also available as migrations/004_personal_tryon.sql) ─────────
-- AI try-on: private customer photos, a record of each generation, and the daily limits.
-- Adds new tables only; no existing table, order or product is changed. Safe to run more than once.
-- To undo: drop the three personal_tryon_* tables and the two *_personal_tryon functions.
begin;

-- Stops here, changing nothing, if this is not the shop's Supabase project.
do $$
begin
  if to_regclass('public.order_items') is null or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'full_name'
  ) then
    raise exception 'WRONG PROJECT: this is not the Admmis.fashion shop database. Nothing was changed.';
  end if;
end $$;

-- Where each customer's own photos are kept. The pictures themselves are files in the private
-- "personal-tryon" bucket below; this table holds one row per photo with the file's path.
create table if not exists public.personal_tryon_photos (
  user_id uuid not null references auth.users(id) on delete cascade,
  slot text not null check (slot in ('me', 'couple_1', 'couple_2')),
  photo_path text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, slot)
);

create table if not exists public.personal_tryon_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null check (subject in ('woman', 'man', 'couple')),
  own_photo boolean not null,
  -- What was tried on, as it was that day: [{"productId", "slug", "name", "color", "wearer"}]. A couple can have two.
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 2),
  consent_version text not null,
  status text not null default 'reserved'
    check (status in ('reserved', 'dispatching', 'succeeded', 'failed')),
  idempotency_key uuid not null,
  quota_day date not null,
  result_path text,
  failure_code text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  dispatched_at timestamptz,
  completed_at timestamptz,
  unique (user_id, idempotency_key),
  check (status <> 'succeeded' or result_path is not null or deleted_at is not null)
);
create index if not exists personal_tryon_jobs_user_day_idx
  on public.personal_tryon_jobs(user_id, quota_day, status);
create index if not exists personal_tryon_jobs_user_created_idx
  on public.personal_tryon_jobs(user_id, created_at desc);

create table if not exists public.personal_tryon_global_usage (
  quota_day date primary key,
  dispatched_count integer not null default 0 check (dispatched_count >= 0),
  updated_at timestamptz not null default now()
);

alter table public.personal_tryon_photos enable row level security;
alter table public.personal_tryon_jobs enable row level security;
alter table public.personal_tryon_global_usage enable row level security;
revoke all on public.personal_tryon_photos, public.personal_tryon_jobs,
  public.personal_tryon_global_usage from public, anon, authenticated;
grant all on public.personal_tryon_photos, public.personal_tryon_jobs,
  public.personal_tryon_global_usage to service_role;

-- Service-role-only RPCs; user identity is always supplied by an authenticated route.
create or replace function public.reserve_personal_tryon(
  p_user_id uuid, p_subject text, p_own_photo boolean, p_items jsonb, p_consent_version text, p_idempotency_key uuid, p_quota_day date,
  p_user_limit integer
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_existing public.personal_tryon_jobs%rowtype;
  v_count integer;
  v_failures integer;
  v_id uuid;
begin
  if p_user_limit < 1 or p_user_limit > 10 then
    raise exception 'invalid_user_limit';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_quota_day::text, 0));

  update public.personal_tryon_jobs set status = 'failed', failure_code = 'job_timeout',
    completed_at = now(), updated_at = now()
   where user_id = p_user_id and quota_day = p_quota_day
     and ((status = 'reserved' and created_at < now() - interval '10 minutes')
       or (status = 'dispatching' and dispatched_at < now() - interval '8 minutes'));

  select * into v_existing from public.personal_tryon_jobs
   where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('job_id', v_existing.id, 'status', v_existing.status, 'duplicate', true);
  end if;

  select count(*)::integer into v_count from public.personal_tryon_jobs
   where user_id = p_user_id and quota_day = p_quota_day
     and status in ('reserved', 'dispatching', 'succeeded');
  if v_count >= p_user_limit then raise exception 'personal_tryon_daily_limit'; end if;
  select count(*)::integer into v_failures from public.personal_tryon_jobs
   where user_id = p_user_id and quota_day = p_quota_day and status = 'failed';
  if v_failures >= 5 then raise exception 'personal_tryon_failure_throttle'; end if;

  insert into public.personal_tryon_jobs
    (user_id, subject, own_photo, items, consent_version, idempotency_key, quota_day)
  values (p_user_id, p_subject, p_own_photo, p_items, p_consent_version, p_idempotency_key, p_quota_day)
  returning id into v_id;
  return jsonb_build_object('job_id', v_id, 'status', 'reserved', 'duplicate', false);
end;
$$;

create or replace function public.dispatch_personal_tryon(
  p_job_id uuid, p_user_id uuid, p_quota_day date, p_global_limit integer
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_count integer;
  v_status text;
begin
  if p_global_limit < 1 or p_global_limit > 10000 then raise exception 'invalid_global_limit'; end if;
  perform pg_advisory_xact_lock(hashtextextended('personal-tryon-global:' || p_quota_day::text, 0));
  select status into v_status from public.personal_tryon_jobs
   where id = p_job_id and user_id = p_user_id and quota_day = p_quota_day for update;
  if not found then return 'not_found'; end if;
  if v_status <> 'reserved' then return v_status; end if;

  insert into public.personal_tryon_global_usage(quota_day, dispatched_count)
    values (p_quota_day, 0) on conflict (quota_day) do nothing;
  select dispatched_count into v_count from public.personal_tryon_global_usage
   where quota_day = p_quota_day for update;
  if v_count >= p_global_limit then return 'global_limit'; end if;

  update public.personal_tryon_global_usage set dispatched_count = dispatched_count + 1,
    updated_at = now() where quota_day = p_quota_day;
  update public.personal_tryon_jobs set status = 'dispatching', dispatched_at = now(), updated_at = now()
   where id = p_job_id;
  return 'dispatched';
end;
$$;

revoke all on function public.reserve_personal_tryon(uuid, text, boolean, jsonb, text, uuid, date, integer)
  from public, anon, authenticated;
revoke all on function public.dispatch_personal_tryon(uuid, uuid, date, integer)
  from public, anon, authenticated;
grant execute on function public.reserve_personal_tryon(uuid, text, boolean, jsonb, text, uuid, date, integer)
  to service_role;
grant execute on function public.dispatch_personal_tryon(uuid, uuid, date, integer) to service_role;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('personal-tryon', 'personal-tryon', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- No storage policies on purpose: browsers never reach this bucket directly. The server checks who is
-- asking, then hands out links that expire after ten minutes.

commit;

-- ─── Account page (also available as migrations/005_account_profile.sql) ─────
-- Account page: a private profile photo and a saved delivery address.
-- Only adds columns and one private image folder. Names, phones, orders and products are not changed.
-- Safe to run more than once.
-- To undo: drop the four columns below and the three "profile images" policies.
begin;

-- Stops here, changing nothing, if this is not the shop's Supabase project.
do $$
begin
  if to_regclass('public.order_items') is null or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'full_name'
  ) then
    raise exception 'WRONG PROJECT: this is not the Admmis.fashion shop database. Nothing was changed.';
  end if;
end $$;

alter table public.profiles
  add column if not exists avatar_path text,
  add column if not exists address     text,
  add column if not exists city        text,
  add column if not exists district    text;

-- A customer's photo path can only point inside their own folder, and addresses stay a sensible length.
alter table public.profiles drop constraint if exists profiles_account_check;
alter table public.profiles add constraint profiles_account_check check (
  (avatar_path is null or avatar_path like id::text || '/%')
  and char_length(coalesce(address, '')) <= 300
  and char_length(coalesce(city, '')) <= 100
  and char_length(coalesce(district, '')) <= 100
);

-- Customers may edit exactly these fields of their own row; never "role".
revoke update on public.profiles from authenticated, anon;
grant update (full_name, phone, avatar_path, address, city, district) on public.profiles to authenticated;

-- Private folder for profile photos: <user id>/<random name>. Product pictures stay in "product-images",
-- try-on pictures in "personal-tryon".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-images', 'profile-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "profile images owner read" on storage.objects;
create policy "profile images owner read" on storage.objects for select to authenticated
  using (bucket_id = 'profile-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "profile images owner insert" on storage.objects;
create policy "profile images owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "profile images owner delete" on storage.objects;
create policy "profile images owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'profile-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;

-- ─── Admin area (also available as migrations/006_admin_area.sql) ────────────
-- Admin area: tasks, approvals, notes, delivery tracking, cost prices and AI model photos.
-- Only adds new tables, and two empty columns on products. Orders, prices and stock are not changed.
-- Safe to run more than once.
-- To undo: drop the six tables below and the columns products.studio_worn and products.studio_rail.
begin;

-- Stops here, changing nothing, if this is not the shop's Supabase project.
do $$
begin
  if to_regclass('public.order_items') is null or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'full_name'
  ) then
    raise exception 'WRONG PROJECT: this is not the Admmis.fashion shop database. Nothing was changed.';
  end if;
end $$;

-- Landing-page pictures made in the admin area: the model wearing the product, and the product on the rail.
alter table public.products
  add column if not exists studio_worn text,
  add column if not exists studio_rail text;

-- What you pay for a product. Kept apart from products, because everyone can read that table.
create table if not exists public.product_costs (
  product_id uuid primary key references public.products(id) on delete cascade,
  cost       int not null check (cost >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_tracking (
  order_id      uuid primary key references public.orders(id) on delete cascade,
  courier       text check (char_length(courier) <= 100),
  tracking_code text check (char_length(tracking_code) <= 100),
  updated_at    timestamptz not null default now()
);

create table if not exists public.tasks (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 200),
  details     text check (char_length(details) <= 4000),
  status      text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  urgent      boolean not null default false,
  due_date    date,
  assignee    uuid references auth.users(id) on delete set null,
  order_id    uuid references public.orders(id) on delete set null,
  product_id  uuid references public.products(id) on delete set null,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  done_at     timestamptz
);
create index if not exists tasks_status_idx on public.tasks (status, due_date);

create table if not exists public.approvals (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('discount', 'refund', 'price', 'purchase', 'other')),
  title       text not null check (char_length(title) between 1 and 200),
  details     text check (char_length(details) <= 4000),
  amount      int check (amount >= 0),
  order_id    uuid references public.orders(id) on delete set null,
  product_id  uuid references public.products(id) on delete set null,
  status      text not null default 'waiting' check (status in ('waiting', 'approved', 'rejected')),
  answer      text check (char_length(answer) <= 1000),
  asked_by    uuid default auth.uid() references auth.users(id) on delete set null,
  decided_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
create index if not exists approvals_status_idx on public.approvals (status, created_at desc);

-- Private notes about an order or a customer. Customers never see them.
create table if not exists public.admin_notes (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid references public.orders(id) on delete cascade,
  customer_id uuid references auth.users(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  author      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  check (num_nonnulls(order_id, customer_id) = 1)
);
create index if not exists admin_notes_order_idx on public.admin_notes (order_id);
create index if not exists admin_notes_customer_idx on public.admin_notes (customer_id);

create table if not exists public.ai_photos (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products(id) on delete cascade,
  kind        text not null check (kind in ('card', 'worn', 'rail')),
  wearer      text check (wearer in ('woman', 'man')),
  color       text,
  status      text not null default 'working' check (status in ('working', 'ready', 'failed')),
  url         text,
  error       text,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  check (status <> 'ready' or url is not null)
);
create index if not exists ai_photos_product_idx on public.ai_photos (product_id, created_at desc);

-- Admins do everything; nobody else can read or change these tables.
do $$
declare t text;
begin
  foreach t in array array['product_costs', 'order_tracking', 'tasks', 'approvals', 'admin_notes', 'ai_photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists "admin all" on public.%I', t);
    execute format('create policy "admin all" on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
  end loop;
end $$;

-- One exception: customers can see the courier and tracking number of their own order.
drop policy if exists "own tracking" on public.order_tracking;
create policy "own tracking" on public.order_tracking for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));

-- Lets the shop's API see the new tables straight away.
notify pgrst, 'reload schema';

commit;

-- ─── Favourites and reviews (also available as migrations/007_favourites_reviews.sql) ───
-- Favourites, and reviews with photos, video, likes and comments.
-- Only adds new tables and one new storage folder. Products, orders and stock are not changed.
-- Safe to run more than once.
-- To undo: drop the five tables and five functions below, and delete the storage bucket "review-media".
begin;

-- Stops here, changing nothing, if this is not the shop's Supabase project.
do $$
begin
  if to_regclass('public.order_items') is null or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'full_name'
  ) then
    raise exception 'WRONG PROJECT: this is not the Admmis.fashion shop database. Nothing was changed.';
  end if;
end $$;

create table if not exists public.favourites (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
create index if not exists favourites_product_idx on public.favourites (product_id);

create table if not exists public.reviews (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references public.products(id) on delete cascade,
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_name   text not null default '',
  rating        smallint not null check (rating between 1 and 5),
  body          text check (char_length(body) <= 1500),
  -- Paths in the "review-media" storage folder.
  photos        text[] not null default '{}' check (cardinality(photos) <= 4),
  video         text,
  poster        text,
  -- New and changed reviews wait until the shop has looked at them.
  status        text not null default 'waiting' check (status in ('waiting', 'shown', 'hidden')),
  like_count    int not null default 0,
  comment_count int not null default 0,
  created_at    timestamptz not null default now(),
  unique (product_id, user_id)
);
create index if not exists reviews_status_idx on public.reviews (status, created_at desc);

create table if not exists public.review_likes (
  review_id  uuid not null references public.reviews(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (review_id, user_id)
);

create table if not exists public.review_comments (
  id          uuid primary key default gen_random_uuid(),
  review_id   uuid not null references public.reviews(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_name text not null default '',
  from_shop   boolean not null default false,
  body        text not null check (char_length(btrim(body)) between 1 and 500),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists review_comments_review_idx on public.review_comments (review_id, created_at);
create index if not exists review_comments_user_idx on public.review_comments (user_id, created_at desc);

create table if not exists public.review_reports (
  id         uuid primary key default gen_random_uuid(),
  review_id  uuid not null references public.reviews(id) on delete cascade,
  comment_id uuid references public.review_comments(id) on delete cascade,
  reporter   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index if not exists review_reports_once on public.review_reports
  (reporter, review_id, coalesce(comment_id, '00000000-0000-0000-0000-000000000000'));

-- True when the signed-in customer has received this product.
create or replace function public.has_bought(p_product uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.orders o join public.order_items i on i.order_id = o.id
    where o.user_id = (select auth.uid()) and o.status = 'delivered' and i.product_id = p_product
  );
$$;

-- Photos and videos can be uploaded by customers who have received an order, up to 40 files each.
create or replace function public.can_add_review_media()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders where user_id = (select auth.uid()) and status = 'delivered')
    and (select count(*) from storage.objects
         where bucket_id = 'review-media' and name like (select auth.uid())::text || '/%') < 40;
$$;

-- Fills in what the customer must not choose, and sends changed reviews back to waiting.
create or replace function public.guard_review()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  file text;
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from auth.uid() then
    -- The shop decides whether a review is shown. It can't change a customer's words, stars or pictures.
    new.rating := old.rating; new.body := old.body; new.photos := old.photos; new.video := old.video; new.poster := old.poster;
    return new;
  end if;
  if tg_op = 'INSERT' or (new.rating, new.body, new.photos, new.video, new.poster)
      is distinct from (old.rating, old.body, old.photos, old.video, old.poster) or not public.is_admin() then
    new.status := 'waiting';
  end if;
  select coalesce(nullif(split_part(btrim(full_name), ' ', 1), ''), 'Customer') into new.author_name
    from public.profiles where id = new.user_id;
  new.author_name := left(coalesce(new.author_name, 'Customer'), 40);
  new.body := nullif(btrim(new.body), '');
  foreach file in array array_remove(new.photos || new.video || new.poster, null) loop
    if file !~ ('^' || new.user_id || '/[0-9a-f-]{36}\.(webp|jpg|mp4|webm|mov)$') then
      raise exception 'This file does not belong to the review.' using errcode = '22023';
    end if;
  end loop;
  return new;
end;
$$;
drop trigger if exists reviews_guard on public.reviews;
create trigger reviews_guard before insert or update of rating, body, photos, video, poster, status on public.reviews
  for each row execute function public.guard_review();

create or replace function public.guard_review_comment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.review_comments
      where user_id = new.user_id and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'TOO_MANY_COMMENTS' using errcode = 'P0001';
  end if;
  new.from_shop := public.is_admin();
  select coalesce(nullif(split_part(btrim(full_name), ' ', 1), ''), 'Customer') into new.author_name
    from public.profiles where id = new.user_id;
  new.author_name := left(coalesce(new.author_name, 'Customer'), 40);
  new.body := btrim(new.body);
  return new;
end;
$$;
drop trigger if exists review_comments_guard on public.review_comments;
create trigger review_comments_guard before insert on public.review_comments
  for each row execute function public.guard_review_comment();

-- Keeps the numbers beside the heart and the speech bubble right.
create or replace function public.count_review_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target uuid := case when tg_op = 'DELETE' then old.review_id else new.review_id end;
begin
  if tg_table_name = 'review_likes' then
    update public.reviews set like_count = (select count(*) from public.review_likes where review_id = target) where id = target;
  else
    update public.reviews set comment_count = (select count(*) from public.review_comments where review_id = target and not hidden) where id = target;
  end if;
  return null;
end;
$$;
drop trigger if exists review_likes_count on public.review_likes;
create trigger review_likes_count after insert or delete on public.review_likes
  for each row execute function public.count_review_activity();
drop trigger if exists review_comments_count on public.review_comments;
create trigger review_comments_count after insert or delete or update of hidden on public.review_comments
  for each row execute function public.count_review_activity();

revoke execute on function public.has_bought(uuid), public.can_add_review_media(), public.guard_review(),
  public.guard_review_comment(), public.count_review_activity() from public, anon, authenticated;
grant execute on function public.has_bought(uuid), public.can_add_review_media() to authenticated;

-- Who may do what.
alter table public.favourites enable row level security;
alter table public.reviews enable row level security;
alter table public.review_likes enable row level security;
alter table public.review_comments enable row level security;
alter table public.review_reports enable row level security;
revoke all on public.favourites, public.reviews, public.review_likes, public.review_comments, public.review_reports from anon, authenticated;
grant all on public.favourites, public.reviews, public.review_likes, public.review_comments, public.review_reports to service_role;

grant select, delete on public.favourites, public.review_likes to authenticated;
grant insert (product_id) on public.favourites to authenticated;
grant insert (review_id) on public.review_likes to authenticated;
grant select on public.reviews, public.review_comments to anon, authenticated;
grant insert (product_id, rating, body, photos, video, poster) on public.reviews to authenticated;
grant update (rating, body, photos, video, poster, status) on public.reviews to authenticated;
grant insert (review_id, body) on public.review_comments to authenticated;
grant update (hidden) on public.review_comments to authenticated;
grant delete on public.reviews, public.review_comments to authenticated;
grant insert (review_id, comment_id) on public.review_reports to authenticated;
grant select, delete on public.review_reports to authenticated;

drop policy if exists "own favourites" on public.favourites;
create policy "own favourites" on public.favourites for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "read shown reviews" on public.reviews;
create policy "read shown reviews" on public.reviews for select
  using (status = 'shown' or user_id = (select auth.uid()) or (select public.is_admin()));
-- Admins need to have bought the product too, so nobody can write made-up reviews.
drop policy if exists "buyers review" on public.reviews;
create policy "buyers review" on public.reviews for insert to authenticated
  with check (user_id = (select auth.uid()) and public.has_bought(product_id));
drop policy if exists "change own or moderate" on public.reviews;
create policy "change own or moderate" on public.reviews for update to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()))
  with check (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "delete own or moderate" on public.reviews;
create policy "delete own or moderate" on public.reviews for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "own likes" on public.review_likes;
create policy "own likes" on public.review_likes for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.reviews r where r.id = review_id and r.status = 'shown'));

drop policy if exists "read comments" on public.review_comments;
create policy "read comments" on public.review_comments for select
  using (((not hidden or user_id = (select auth.uid())) and exists (select 1 from public.reviews r where r.id = review_id))
    or (select public.is_admin()));
drop policy if exists "write comments" on public.review_comments;
create policy "write comments" on public.review_comments for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.reviews r where r.id = review_id and r.status = 'shown'));
drop policy if exists "hide comments" on public.review_comments;
create policy "hide comments" on public.review_comments for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "delete comments" on public.review_comments;
create policy "delete comments" on public.review_comments for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "send reports" on public.review_reports;
create policy "send reports" on public.review_reports for insert to authenticated
  with check (reporter = (select auth.uid()) and exists (select 1 from public.reviews r where r.id = review_id));
drop policy if exists "read reports" on public.review_reports;
create policy "read reports" on public.review_reports for select to authenticated using ((select public.is_admin()));
drop policy if exists "close reports" on public.review_reports;
create policy "close reports" on public.review_reports for delete to authenticated using ((select public.is_admin()));

-- Storage folder for review photos and videos: <customer id>/<random name>. 50 MB is the most the free plan accepts.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-media', 'review-media', true, 52428800,
        array['image/webp', 'image/jpeg', 'video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "review media insert" on storage.objects;
create policy "review media insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'review-media' and (storage.foldername(name))[1] = (select auth.uid())::text and public.can_add_review_media());
drop policy if exists "review media read" on storage.objects;
create policy "review media read" on storage.objects for select to authenticated
  using (bucket_id = 'review-media' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
drop policy if exists "review media delete" on storage.objects;
create policy "review media delete" on storage.objects for delete to authenticated
  using (bucket_id = 'review-media' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));

-- Lets the shop's API see the new tables straight away.
notify pgrst, 'reload schema';

commit;

-- ─── eSewa payment attempts (also available as migrations/008_payment_attempts.sql) ─
-- Remembers every eSewa payment attempt, so a payment made in an older tab, or by a customer who
-- closed the page too early, is still found. Also lets the shop release unpaid orders safely.
-- Only adds one new table. Products, orders and stock are not changed. Safe to run more than once.
-- To undo: drop table public.payment_attempts;
begin;

-- Stops here, changing nothing, if this is not the shop's Supabase project.
do $$
begin
  if to_regclass('public.order_items') is null or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'full_name'
  ) then
    raise exception 'WRONG PROJECT: this is not the Admmis.fashion shop database. Nothing was changed.';
  end if;
end $$;

create table if not exists public.payment_attempts (
  transaction_uuid text primary key,
  order_id         uuid not null references public.orders(id) on delete cascade,
  created_at       timestamptz not null default now(),
  -- Filled in once eSewa confirms this attempt was paid. Two paid attempts on one order = refund one.
  paid_ref         text
);
create index if not exists payment_attempts_order_idx on public.payment_attempts (order_id);

-- Only the website's server writes here; the brothers can read it.
alter table public.payment_attempts enable row level security;
revoke all on public.payment_attempts from anon, authenticated;
grant all on public.payment_attempts to service_role;
grant select on public.payment_attempts to authenticated;
drop policy if exists "payment attempts admin read" on public.payment_attempts;
create policy "payment attempts admin read" on public.payment_attempts for select to authenticated
  using ((select public.is_admin()));

-- Lets the shop's API see the new table straight away.
notify pgrst, 'reload schema';

commit;

-- ─── AI Fashion (also available as migrations/009_ai_fashion.sql) ─────────
-- AI Fashion: chat messages with a daily limit, and its own picture limit.
-- Adds one table, two columns and two functions. No product, order or customer detail is changed.
-- reserve_personal_tryon is replaced by a version that works the same for try-on. Safe to run more than once.
-- Run 004_personal_tryon.sql first (already done on the live shop).
begin;

-- Stops here, changing nothing, if this is not the shop's Supabase project.
do $$
begin
  if to_regclass('public.order_items') is null or to_regclass('public.personal_tryon_jobs') is null then
    raise exception 'WRONG PROJECT, or 004_personal_tryon.sql is missing. Nothing was changed.';
  end if;
end $$;

-- One row per question. The answer holds product ids only: names, prices and stock are read fresh each time.
create table if not exists public.ai_fashion_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('chat', 'look')),
  question text check (char_length(question) <= 600),
  answer jsonb,
  status text not null default 'reserved' check (status in ('reserved', 'done', 'failed')),
  quota_day date not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_fashion_messages_user_idx on public.ai_fashion_messages(user_id, created_at desc);
create index if not exists ai_fashion_messages_day_idx on public.ai_fashion_messages(quota_day);

alter table public.ai_fashion_messages enable row level security;
revoke all on public.ai_fashion_messages from public, anon, authenticated;
grant all on public.ai_fashion_messages to service_role;

-- Takes one message from the customer's daily allowance, or says why not. One at a time per day,
-- so sending many at once can't pass the limit. Failed ones aren't counted, but there can't be endless failures.
create or replace function public.reserve_ai_fashion(
  p_user_id uuid, p_kind text, p_question text, p_quota_day date, p_user_limit integer, p_global_limit integer
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_used integer;
  v_tried integer;
  v_id uuid;
begin
  if p_user_limit < 1 or p_user_limit > 100 or p_global_limit < 1 then raise exception 'invalid_limit'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ai-fashion:' || p_quota_day::text, 0));

  -- An answer that never came back (for example, the server restarted) gives the message back.
  update public.ai_fashion_messages set status = 'failed'
   where user_id = p_user_id and quota_day = p_quota_day and status = 'reserved'
     and created_at < now() - interval '3 minutes';

  select count(*) filter (where status <> 'failed'), count(*) into v_used, v_tried
    from public.ai_fashion_messages
   where user_id = p_user_id and quota_day = p_quota_day and kind = p_kind;
  if v_used >= p_user_limit then return jsonb_build_object('error', 'daily_limit'); end if;
  if v_tried >= p_user_limit + 10 then return jsonb_build_object('error', 'too_many_failures'); end if;
  if (select count(*) from public.ai_fashion_messages where quota_day = p_quota_day) >= p_global_limit then
    return jsonb_build_object('error', 'shop_limit');
  end if;

  insert into public.ai_fashion_messages(user_id, kind, question, quota_day)
  values (p_user_id, p_kind, p_question, p_quota_day) returning id into v_id;
  return jsonb_build_object('id', v_id, 'remaining', p_user_limit - v_used - 1);
end;
$$;

-- Pictures: which page asked for it, and the customer's heart.
alter table public.personal_tryon_jobs
  add column if not exists source text not null default 'studio' check (source in ('studio', 'ai_fashion')),
  add column if not exists liked boolean not null default false;

-- The same checks as reserve_personal_tryon in 004, counted separately for each page.
create or replace function public.reserve_tryon_picture(
  p_user_id uuid, p_subject text, p_own_photo boolean, p_items jsonb, p_consent_version text, p_idempotency_key uuid, p_quota_day date,
  p_user_limit integer, p_source text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_existing public.personal_tryon_jobs%rowtype;
  v_count integer;
  v_failures integer;
  v_id uuid;
begin
  if p_user_limit < 1 or p_user_limit > 10 then
    raise exception 'invalid_user_limit';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_quota_day::text, 0));

  update public.personal_tryon_jobs set status = 'failed', failure_code = 'job_timeout',
    completed_at = now(), updated_at = now()
   where user_id = p_user_id and quota_day = p_quota_day
     and ((status = 'reserved' and created_at < now() - interval '10 minutes')
       or (status = 'dispatching' and dispatched_at < now() - interval '8 minutes'));

  select * into v_existing from public.personal_tryon_jobs
   where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('job_id', v_existing.id, 'status', v_existing.status, 'duplicate', true);
  end if;

  select count(*)::integer into v_count from public.personal_tryon_jobs
   where user_id = p_user_id and quota_day = p_quota_day and source = p_source
     and status in ('reserved', 'dispatching', 'succeeded');
  if v_count >= p_user_limit then raise exception 'personal_tryon_daily_limit'; end if;
  select count(*)::integer into v_failures from public.personal_tryon_jobs
   where user_id = p_user_id and quota_day = p_quota_day and source = p_source and status = 'failed';
  if v_failures >= 5 then raise exception 'personal_tryon_failure_throttle'; end if;

  insert into public.personal_tryon_jobs
    (user_id, subject, own_photo, items, consent_version, idempotency_key, quota_day, source)
  values (p_user_id, p_subject, p_own_photo, p_items, p_consent_version, p_idempotency_key, p_quota_day, p_source)
  returning id into v_id;
  return jsonb_build_object('job_id', v_id, 'status', 'reserved', 'duplicate', false);
end;
$$;

-- Try-on keeps calling this one.
create or replace function public.reserve_personal_tryon(
  p_user_id uuid, p_subject text, p_own_photo boolean, p_items jsonb, p_consent_version text, p_idempotency_key uuid, p_quota_day date,
  p_user_limit integer
) returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  select public.reserve_tryon_picture(p_user_id, p_subject, p_own_photo, p_items, p_consent_version,
    p_idempotency_key, p_quota_day, p_user_limit, 'studio');
$$;

revoke all on function public.reserve_ai_fashion(uuid, text, text, date, integer, integer) from public, anon, authenticated;
revoke all on function public.reserve_tryon_picture(uuid, text, boolean, jsonb, text, uuid, date, integer, text) from public, anon, authenticated;
revoke all on function public.reserve_personal_tryon(uuid, text, boolean, jsonb, text, uuid, date, integer) from public, anon, authenticated;
grant execute on function public.reserve_ai_fashion(uuid, text, text, date, integer, integer) to service_role;
grant execute on function public.reserve_tryon_picture(uuid, text, boolean, jsonb, text, uuid, date, integer, text) to service_role;
grant execute on function public.reserve_personal_tryon(uuid, text, boolean, jsonb, text, uuid, date, integer) to service_role;

commit;

-- ─── Profile page (also available as migrations/010_profile_page.sql) ─────────
-- Profile page: cover picture, username, about me, birthday and style choices.
-- Adds one new table. No existing table, customer, order or product is changed.
-- Safe to run more than once. To undo: drop table public.profile_details;
begin;

-- Stops here, changing nothing, if this is not the shop's Supabase project or step 005 is missing.
do $$
begin
  if to_regclass('public.order_items') is null
    or not exists (select 1 from storage.buckets where id = 'profile-images') then
    raise exception 'WRONG PROJECT, or 005_account_profile.sql has not been run. Nothing was changed.';
  end if;
end $$;

-- Kept apart from "profiles", which shop admins can read: these details are for the customer alone.
create table if not exists public.profile_details (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  cover_path   text check (cover_path like user_id::text || '/%'),
  username     text check (username ~ '^[a-z0-9][a-z0-9_.]{2,19}$'),
  about        text not null default '' check (char_length(about) <= 300),
  birth_date   date check (birth_date between date '1900-01-01' and current_date),
  styles       text[] not null default '{}'
    check (styles <@ array['streetwear', 'minimalist', 'casual', 'formal', 'designer', 'suit'] and cardinality(styles) <= 6),
  shopping_for text check (shopping_for in ('male', 'female', 'both')),
  -- The customer's choice: may AI Fashion use the two columns above?
  personalize  boolean not null default true,
  created_at   timestamptz not null default now()
);
create unique index if not exists profile_details_username_key on public.profile_details (username);

alter table public.profile_details enable row level security;
revoke all on public.profile_details from anon, authenticated;
grant select, insert, update, delete on public.profile_details to authenticated;
grant all on public.profile_details to service_role;

drop policy if exists "profile details owner only" on public.profile_details;
create policy "profile details owner only" on public.profile_details for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

commit;

-- Price labels: a short code (A1001, A1002, ...) for every size and colour.
-- Adds two columns to product_variants. No price, stock, order or customer is changed.
-- Safe to run more than once: codes that exist stay the same, so printed labels keep working.
-- To undo: alter table public.product_variants drop column code, drop column label_price;
--          drop sequence public.item_code_seq;
begin;

-- Stops here, changing nothing, if this is not the shop's Supabase project.
do $$
begin
  if to_regclass('public.product_variants') is null or to_regclass('public.order_items') is null then
    raise exception 'WRONG PROJECT. Nothing was changed.';
  end if;
end $$;

create sequence if not exists public.item_code_seq start 1001;
revoke all on sequence public.item_code_seq from public, anon, authenticated;
-- Signed-in people need this for the default below; only admins may add sizes and colours.
grant usage on sequence public.item_code_seq to authenticated, service_role;

-- New sizes and colours get the next code by themselves. A code is never used twice, even after a delete.
alter table public.product_variants
  add column if not exists code text not null default 'A' || nextval('public.item_code_seq')::text,
  -- The price on the last label that was printed. Empty until then.
  add column if not exists label_price int check (label_price >= 0);
create unique index if not exists product_variants_code_key on public.product_variants (code);

commit;

-- Tells Supabase about the new columns at once.
notify pgrst, 'reload schema';

-- Selling in the physical shop: staff, sales, discounts and receipts.
-- Adds new tables and functions only. Website orders, payments, prices and customers are not changed.
-- Shop sales take pieces from the same stock as the website. Needs 011_item_codes.sql first. Safe to run more than once.
-- To undo: drop function public.shop_sell(uuid, jsonb, int, text, int), public.shop_items(jsonb), public.shop_cancel_sale(uuid);
--          drop table public.shop_sale_items, public.shop_sales, public.shop_rules, public.shop_staff; drop function public.is_shop_staff();
begin;

do $$
begin
  if to_regclass('public.order_items') is null then
    raise exception 'WRONG PROJECT. Nothing was changed.';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'product_variants' and column_name = 'code') then
    raise exception 'Run 011_item_codes.sql first. Nothing was changed.';
  end if;
end $$;

-- People who may use the Sell page. They get nothing of the admin area.
create table if not exists public.shop_staff (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create or replace function public.is_shop_staff()
returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.shop_staff where user_id = auth.uid());
$$;
revoke all on function public.is_shop_staff() from public, anon;
grant execute on function public.is_shop_staff() to authenticated;

-- One row: the biggest discount staff may give, in percent. Admins have no limit.
create table if not exists public.shop_rules (
  id              int primary key default 1 check (id = 1),
  staff_discount  int not null default 10 check (staff_discount between 0 and 100)
);
insert into public.shop_rules (id) values (1) on conflict (id) do nothing;

create table if not exists public.shop_sales (
  id              uuid primary key default gen_random_uuid(),
  sale_number     bigint generated always as identity (start with 1001),
  -- Made by the seller's phone, so a repeated tap or a bad connection never saves a sale twice.
  request_key     uuid not null unique,
  -- The secret part of the receipt link.
  receipt_key     text not null unique default replace(gen_random_uuid()::text, '-', ''),
  sold_by         uuid references auth.users(id) on delete set null,
  seller_name     text not null,
  payment_method  text not null check (payment_method in ('cash', 'esewa', 'card', 'other')),
  subtotal        int not null default 0 check (subtotal >= 0),
  discount        int not null default 0 check (discount >= 0),
  total           int not null default 0 check (total >= 0),
  cancelled_at    timestamptz,
  cancelled_by    uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists shop_sales_day_idx on public.shop_sales (created_at desc);
create index if not exists shop_sales_seller_idx on public.shop_sales (sold_by, created_at desc);

create table if not exists public.shop_sale_items (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null references public.shop_sales(id) on delete cascade,
  product_id  uuid references public.products(id) on delete set null,
  variant_id  uuid references public.product_variants(id) on delete set null,
  code        text not null,
  name        text not null,
  size        text,
  color       text,
  unit_price  int not null check (unit_price >= 0),
  quantity    int not null check (quantity > 0)
);
create index if not exists shop_sale_items_sale_idx on public.shop_sale_items (sale_id);

alter table public.shop_staff      enable row level security;
alter table public.shop_rules      enable row level security;
alter table public.shop_sales      enable row level security;
alter table public.shop_sale_items enable row level security;
revoke all on public.shop_staff, public.shop_rules, public.shop_sales, public.shop_sale_items from anon, authenticated;
grant all on public.shop_staff, public.shop_rules, public.shop_sales, public.shop_sale_items to service_role;
grant select, insert, delete on public.shop_staff to authenticated;
grant select on public.shop_rules, public.shop_sales, public.shop_sale_items to authenticated;
grant update (staff_discount) on public.shop_rules to authenticated;

drop policy if exists "shop staff read" on public.shop_staff;
create policy "shop staff read" on public.shop_staff for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "shop staff admin add" on public.shop_staff;
create policy "shop staff admin add" on public.shop_staff for insert to authenticated with check ((select public.is_admin()));
drop policy if exists "shop staff admin remove" on public.shop_staff;
create policy "shop staff admin remove" on public.shop_staff for delete to authenticated using ((select public.is_admin()));

drop policy if exists "shop rules read" on public.shop_rules;
create policy "shop rules read" on public.shop_rules for select to authenticated using ((select public.is_shop_staff()));
drop policy if exists "shop rules admin update" on public.shop_rules;
create policy "shop rules admin update" on public.shop_rules for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Staff see the sales they made themselves; admins see all. Nobody can write here except through the functions below.
drop policy if exists "shop sales read" on public.shop_sales;
create policy "shop sales read" on public.shop_sales for select to authenticated
  using ((select public.is_admin()) or (sold_by = (select auth.uid()) and (select public.is_shop_staff())));
drop policy if exists "shop sale items read" on public.shop_sale_items;
create policy "shop sale items read" on public.shop_sale_items for select to authenticated
  using (exists (select 1 from public.shop_sales s where s.id = sale_id));

-- ─── What staff may know about an item, also when it is hidden on the website ───
create or replace function public.shop_items(p_codes jsonb)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_shop_staff() then
    raise exception 'not_allowed';
  end if;
  if jsonb_typeof(p_codes) is distinct from 'array' or jsonb_array_length(p_codes) > 100 then
    raise exception 'invalid_codes';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'code', v.code, 'name', p.name_en, 'size', v.size, 'color', v.color,
      'price', p.price, 'old_price', p.compare_at_price, 'stock', v.stock, 'image', p.images[1]
    )), '[]'::jsonb)
    from public.product_variants v
    join public.products p on p.id = v.product_id
    where v.code in (select jsonb_array_elements_text(p_codes))
  );
end;
$$;

-- ─── One sale: prices, stock and the discount limit are all decided here ────────
create or replace function public.shop_sell(p_key uuid, p_items jsonb, p_discount int, p_payment text, p_total int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid       uuid := auth.uid();
  v_id        uuid;
  v_subtotal  bigint := 0;
  v_limit     int;
  v_var       record;
  r           record;
begin
  if v_uid is null or not public.is_shop_staff() then
    raise exception 'not_allowed';
  end if;
  if p_key is null or p_payment is null or p_payment not in ('cash', 'esewa', 'card', 'other') then
    raise exception 'invalid_sale';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'invalid_sale';
  end if;
  if p_discount is null or p_discount < 0 then
    raise exception 'invalid_discount';
  end if;

  insert into public.shop_sales (request_key, sold_by, seller_name, payment_method)
  values (p_key, v_uid,
          coalesce((select nullif(trim(full_name), '') from public.profiles where id = v_uid), 'Staff'), p_payment)
  on conflict (request_key) do nothing
  returning id into v_id;

  -- The same sale sent again: answer with the one already saved.
  if v_id is null then
    select id into v_id from public.shop_sales where request_key = p_key and sold_by = v_uid;
    if v_id is null then
      raise exception 'invalid_sale';
    end if;
    return jsonb_build_object('id', v_id);
  end if;

  -- Rows are locked in the same order as in place_order(), so the shop and the website never block each other.
  for r in
    select v.id as variant_id, e.code, sum(e.quantity)::bigint as qty
    from (select x ->> 'code' as code, (x ->> 'quantity')::int as quantity from jsonb_array_elements(p_items) x) e
    left join public.product_variants v on v.code = e.code
    group by 1, 2
    order by 1
  loop
    if r.qty is null or r.qty < 1 or r.qty > 1000 then
      raise exception 'invalid_quantity';
    end if;
    select v.id, v.code, v.size, v.color, v.stock, p.id as product_id, p.name_en, p.price
      into v_var
      from public.product_variants v
      join public.products p on p.id = v.product_id
     where v.id = r.variant_id
       for update of v;
    if not found then
      raise exception 'item_unavailable:%', r.code;
    end if;
    if v_var.stock < r.qty then
      raise exception 'out_of_stock:%', v_var.code;
    end if;
    update public.product_variants set stock = stock - r.qty where id = v_var.id;
    insert into public.shop_sale_items (sale_id, product_id, variant_id, code, name, size, color, unit_price, quantity)
    values (v_id, v_var.product_id, v_var.id, v_var.code, v_var.name_en, v_var.size, v_var.color, v_var.price, r.qty);
    v_subtotal := v_subtotal + v_var.price::bigint * r.qty;
  end loop;

  if p_discount > v_subtotal then
    raise exception 'invalid_discount';
  end if;
  if not public.is_admin() then
    select staff_discount into v_limit from public.shop_rules where id = 1;
    if p_discount::bigint * 100 > coalesce(v_limit, 0) * v_subtotal then
      raise exception 'discount_limit';
    end if;
  end if;
  -- The customer was told p_total. If a price changed in between, the seller must see the new one first.
  if p_total is distinct from (v_subtotal - p_discount) then
    raise exception 'price_changed';
  end if;

  update public.shop_sales set subtotal = v_subtotal, discount = p_discount, total = v_subtotal - p_discount where id = v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

-- ─── A mistake or a full return: admins only. The pieces go back into stock ─────
create or replace function public.shop_cancel_sale(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not_allowed';
  end if;
  update public.shop_sales set cancelled_at = now(), cancelled_by = auth.uid() where id = p_id and cancelled_at is null;
  if not found then
    raise exception 'cannot_cancel';
  end if;
  perform 1 from public.product_variants v
    where v.id in (select variant_id from public.shop_sale_items where sale_id = p_id) order by v.id for update;
  update public.product_variants v set stock = v.stock + i.quantity
    from public.shop_sale_items i where i.sale_id = p_id and i.variant_id = v.id;
end;
$$;

revoke all on function public.shop_items(jsonb), public.shop_sell(uuid, jsonb, int, text, int), public.shop_cancel_sale(uuid) from public, anon;
grant execute on function public.shop_items(jsonb), public.shop_sell(uuid, jsonb, int, text, int), public.shop_cancel_sale(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';

-- ─── Returns and exchanges (also available as migrations/013_returns.sql) ─────
-- Returns and exchanges, for website orders and for sales in the shop.
-- Adds new tables and functions only. Orders, sales, prices and customers that exist already are not changed.
-- Needs 012_shop_sales.sql first. Safe to run more than once.
-- To undo: drop trigger orders_keep_returns on public.orders; drop trigger shop_sales_keep_returns on public.shop_sales;
--          drop function public.keep_returns(), public.undo_return(uuid),
--            public.make_return(uuid, uuid, uuid, jsonb, boolean, jsonb, boolean, text, int);
--          drop table public.goods_return_items, public.goods_returns;
begin;

do $$
begin
  if to_regclass('public.order_items') is null then
    raise exception 'WRONG PROJECT. Nothing was changed.';
  end if;
  if to_regclass('public.shop_sales') is null then
    raise exception 'Run 012_shop_sales.sql first. Nothing was changed.';
  end if;
end $$;

-- One visit or parcel: what came back, what was given instead, and the money.
create table if not exists public.goods_returns (
  id            uuid primary key default gen_random_uuid(),
  request_key   uuid not null unique,
  sale_id       uuid references public.shop_sales(id) on delete cascade,
  order_id      uuid references public.orders(id) on delete cascade,
  restocked     boolean not null,
  -- The delivery fee, when that was given back too.
  delivery      int not null default 0 check (delivery >= 0),
  -- More than 0: given back to the customer. Less than 0: the customer paid this much more.
  money         int not null default 0,
  money_method  text check (money_method in ('cash', 'esewa', 'card', 'other')),
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  undone_at     timestamptz,
  check (num_nonnulls(sale_id, order_id) = 1)
);
create index if not exists goods_returns_sale_idx on public.goods_returns (sale_id) where sale_id is not null;
create index if not exists goods_returns_order_idx on public.goods_returns (order_id) where order_id is not null;
create index if not exists goods_returns_day_idx on public.goods_returns (created_at desc);

create table if not exists public.goods_return_items (
  id          uuid primary key default gen_random_uuid(),
  return_id   uuid not null references public.goods_returns(id) on delete cascade,
  -- 'back' came from the customer, 'out' was given instead.
  direction   text not null check (direction in ('back', 'out')),
  -- The line of the sale or order it belonged to. Only for 'back'.
  line_id     uuid,
  product_id  uuid references public.products(id) on delete set null,
  variant_id  uuid references public.product_variants(id) on delete set null,
  name        text not null,
  size        text,
  color       text,
  quantity    int not null check (quantity > 0),
  -- For all pieces of this line together, after the discount of the sale.
  amount      int not null check (amount >= 0)
);
create index if not exists goods_return_items_return_idx on public.goods_return_items (return_id);

alter table public.goods_returns      enable row level security;
alter table public.goods_return_items enable row level security;
revoke all on public.goods_returns, public.goods_return_items from anon, authenticated;
grant all on public.goods_returns, public.goods_return_items to service_role;
-- Who wrote it down stays in the database only.
grant select (id, sale_id, order_id, restocked, delivery, money, money_method, created_at, undone_at) on public.goods_returns to authenticated;
grant select on public.goods_return_items to authenticated;

-- Whoever may read the sale or the order may read its returns. Writing goes only through the functions below.
drop policy if exists "returns read" on public.goods_returns;
create policy "returns read" on public.goods_returns for select to authenticated using (
  (sale_id is not null and exists (select 1 from public.shop_sales s where s.id = sale_id))
  or (order_id is not null and exists (select 1 from public.orders o where o.id = order_id))
);
drop policy if exists "return items read" on public.goods_return_items;
create policy "return items read" on public.goods_return_items for select to authenticated
  using (exists (select 1 from public.goods_returns r where r.id = return_id));

-- ─── One return or exchange. Without p_expected it only answers what the money would be ───
create or replace function public.make_return(
  p_key uuid, p_sale uuid, p_order uuid, p_back jsonb, p_restock boolean, p_out jsonb,
  p_delivery boolean, p_method text, p_expected int
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id        uuid;
  v_subtotal  bigint;
  v_paid      bigint;    -- for the clothes, after the discount
  v_fee       int := 0;
  v_total     int;
  v_gross     bigint;    -- full price of everything that came back so far
  v_amount    bigint;
  v_back      bigint := 0;
  v_out       bigint := 0;
  v_money     bigint;
  v_given     bigint;
  v_back_qty  bigint;
  v_back_sum  bigint;
  v_var       record;
  r           record;
begin
  if not public.is_admin() then
    raise exception 'not_allowed';
  end if;
  if p_key is null or num_nonnulls(p_sale, p_order) <> 1 or p_restock is null or p_delivery is null
     or jsonb_typeof(p_back) is distinct from 'array' or jsonb_array_length(p_back) not between 1 and 100
     or jsonb_typeof(p_out) is distinct from 'array' or jsonb_array_length(p_out) > 100 then
    raise exception 'invalid_return';
  end if;

  -- The sale or order is locked, so two returns of the same piece can't both be saved.
  if p_sale is not null then
    select subtotal, total, total into v_subtotal, v_paid, v_total
      from public.shop_sales where id = p_sale and cancelled_at is null for update;
  else
    select subtotal, subtotal - discount, shipping_fee, total into v_subtotal, v_paid, v_fee, v_total
      from public.orders where id = p_order and status = 'delivered' and payment_status in ('paid', 'refunded') for update;
  end if;
  if not found then
    raise exception 'cannot_return';
  end if;

  -- The same request sent again: answer with the one already saved.
  select id into v_id from public.goods_returns where request_key = p_key
    and sale_id is not distinct from p_sale and order_id is not distinct from p_order;
  if found then
    return jsonb_build_object('id', v_id);
  end if;

  insert into public.goods_returns (request_key, sale_id, order_id, restocked, created_by)
  values (p_key, p_sale, p_order, p_restock, auth.uid()) returning id into v_id;

  -- Rows are locked in the same order as in place_order() and shop_sell(), so nobody blocks each other.
  perform 1 from public.product_variants v
   where v.code in (select x ->> 'code' from jsonb_array_elements(p_out) x)
      or v.id in (select variant_id from public.order_items where order_id = p_order
                  union all select variant_id from public.shop_sale_items where sale_id = p_sale)
   order by v.id for update;

  select coalesce(sum(l.unit_price::bigint * i.quantity), 0) into v_gross
    from public.goods_return_items i
    join public.goods_returns g on g.id = i.return_id
    join (select id, unit_price from public.order_items where order_id = p_order
          union all select id, unit_price from public.shop_sale_items where sale_id = p_sale) l on l.id = i.line_id
   where g.undone_at is null and i.direction = 'back';

  -- What came back. The discount is shared over the pieces, and the last piece makes the sum exact.
  for r in
    select e.item, e.qty, l.product_id, l.variant_id, l.name, l.size, l.color, l.unit_price, l.quantity,
           (select coalesce(sum(i.quantity), 0) from public.goods_return_items i
              join public.goods_returns g on g.id = i.return_id
             where i.line_id = e.item and i.direction = 'back' and g.undone_at is null) as before
      from (select (x ->> 'item')::uuid as item, sum((x ->> 'quantity')::int) as qty
              from jsonb_array_elements(p_back) x group by 1) e
      left join (select id, product_id, variant_id, name, size, color, unit_price, quantity from public.order_items where order_id = p_order
                 union all
                 select id, product_id, variant_id, name, size, color, unit_price, quantity from public.shop_sale_items where sale_id = p_sale) l on l.id = e.item
     order by e.item
  loop
    if r.name is null or r.qty is null or r.qty < 1 or r.before + r.qty > r.quantity then
      raise exception 'invalid_quantity';
    end if;
    v_amount := case when v_subtotal > 0 then
      round(v_paid::numeric * (v_gross + r.unit_price::bigint * r.qty) / v_subtotal) - round(v_paid::numeric * v_gross / v_subtotal)
      else 0 end;
    v_gross := v_gross + r.unit_price::bigint * r.qty;
    v_back := v_back + v_amount;
    insert into public.goods_return_items (return_id, direction, line_id, product_id, variant_id, name, size, color, quantity, amount)
    values (v_id, 'back', r.item, r.product_id, r.variant_id, r.name, r.size, r.color, r.qty, v_amount);
    if p_restock then
      update public.product_variants set stock = stock + r.qty where id = r.variant_id;
    end if;
  end loop;

  -- What is given instead: another size or colour of the same product costs what was paid for it, anything else today's price.
  for r in
    select x ->> 'code' as code, sum((x ->> 'quantity')::int) as qty from jsonb_array_elements(p_out) x group by 1 order by 1
  loop
    if r.qty is null or r.qty < 1 or r.qty > 1000 then
      raise exception 'invalid_quantity';
    end if;
    select v.id, v.size, v.color, v.stock, p.id as product_id, p.name_en, p.price into v_var
      from public.product_variants v join public.products p on p.id = v.product_id where v.code = r.code;
    if not found then
      raise exception 'item_unavailable:%', r.code;
    end if;
    if v_var.stock < r.qty then
      raise exception 'out_of_stock:%', r.code;
    end if;
    update public.product_variants set stock = stock - r.qty where id = v_var.id;
    select coalesce(sum(quantity) filter (where direction = 'back'), 0), coalesce(sum(amount) filter (where direction = 'back'), 0),
           coalesce(sum(quantity) filter (where direction = 'out'), 0)
      into v_back_qty, v_back_sum, v_given
      from public.goods_return_items where return_id = v_id and product_id = v_var.product_id;
    v_amount := v_var.price::bigint * (greatest(v_given + r.qty - v_back_qty, 0) - greatest(v_given - v_back_qty, 0));
    if v_back_qty > 0 then
      v_amount := v_amount + round(v_back_sum::numeric * least(v_given + r.qty, v_back_qty) / v_back_qty)
                           - round(v_back_sum::numeric * least(v_given, v_back_qty) / v_back_qty);
    end if;
    v_out := v_out + v_amount;
    insert into public.goods_return_items (return_id, direction, product_id, variant_id, name, size, color, quantity, amount)
    values (v_id, 'out', v_var.product_id, v_var.id, v_var.name_en, v_var.size, v_var.color, r.qty, v_amount);
  end loop;

  if not p_delivery then
    v_fee := 0;
  elsif v_fee = 0 or exists (select 1 from public.goods_returns where order_id = p_order and undone_at is null and delivery > 0) then
    raise exception 'invalid_delivery';
  end if;
  v_money := v_back + v_fee - v_out;

  -- Only asked: everything above is taken back again, and the numbers are the answer.
  if p_expected is null then
    raise exception using errcode = 'RT001', message = jsonb_build_object('money', v_money, 'back', v_back, 'out', v_out, 'delivery', v_fee)::text;
  end if;
  if p_expected <> v_money then
    raise exception 'price_changed';
  end if;
  if v_money <> 0 and (p_method is null or p_method not in ('cash', 'esewa', 'card', 'other')) then
    raise exception 'invalid_method';
  end if;
  update public.goods_returns set delivery = v_fee, money = v_money, money_method = case when v_money <> 0 then p_method end where id = v_id;

  -- All the money of a website order went back: the order says so.
  if p_order is not null and v_total > 0
     and (select sum(money) from public.goods_returns where order_id = p_order and undone_at is null) >= v_total then
    update public.orders set payment_status = 'refunded' where id = p_order;
  end if;
  return jsonb_build_object('id', v_id);
exception
  when sqlstate 'RT001' then
    return sqlerrm::jsonb;
end;
$$;

-- ─── Written down by mistake: stock and money as before ─────────────────────────
create or replace function public.undo_return(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  g  public.goods_returns;
begin
  if not public.is_admin() then
    raise exception 'not_allowed';
  end if;
  -- First the sale or order, then the return: the same order as in make_return().
  select * into g from public.goods_returns where id = p_id;
  perform 1 from public.shop_sales where id = g.sale_id for update;
  perform 1 from public.orders where id = g.order_id for update;
  update public.goods_returns set undone_at = now() where id = p_id and undone_at is null;
  if not found then
    raise exception 'cannot_undo';
  end if;
  perform 1 from public.product_variants v
    where v.id in (select variant_id from public.goods_return_items where return_id = p_id) order by v.id for update;
  -- The pieces that came back may be sold already.
  if exists (
    select 1 from public.product_variants v join (
      select variant_id, sum(case when direction = 'out' then quantity when g.restocked then -quantity else 0 end) as change
        from public.goods_return_items where return_id = p_id group by 1) c on c.variant_id = v.id
     where v.stock + c.change < 0) then
    raise exception 'already_sold';
  end if;
  update public.product_variants v set stock = v.stock + c.change
    from (select variant_id, sum(case when direction = 'out' then quantity when g.restocked then -quantity else 0 end) as change
            from public.goods_return_items where return_id = p_id group by 1) c
   where c.variant_id = v.id;
  update public.orders set payment_status = 'paid' where id = g.order_id and payment_status = 'refunded';
end;
$$;

-- Cancelling puts every piece back into stock. With a return on it, some would be counted twice.
create or replace function public.keep_returns()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.goods_returns where undone_at is null and (sale_id = new.id or order_id = new.id)) then
    raise exception 'has_returns: undo the return first';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_keep_returns on public.orders;
create trigger orders_keep_returns before update of status on public.orders
  for each row when (new.status is distinct from old.status) execute function public.keep_returns();
drop trigger if exists shop_sales_keep_returns on public.shop_sales;
create trigger shop_sales_keep_returns before update of cancelled_at on public.shop_sales
  for each row when (new.cancelled_at is not null and old.cancelled_at is null) execute function public.keep_returns();

revoke all on function public.make_return(uuid, uuid, uuid, jsonb, boolean, jsonb, boolean, text, int), public.undo_return(uuid), public.keep_returns() from public, anon;
grant execute on function public.make_return(uuid, uuid, uuid, jsonb, boolean, jsonb, boolean, text, int), public.undo_return(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';

--
-- ─── Telegram for shop staff (also available as migrations/014_telegram_staff.sql) ─────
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

--
-- ─── Chat with the shop (also available as migrations/015_shop_chat.sql) ─────
-- Customers ask the shop about a product, for example for a real photo. The shop answers in Admin or Telegram.
-- Adds three new tables, one private photo folder and new functions only. Nothing that exists is changed.
-- Needs 014_telegram_staff.sql first. Safe to run more than once.
-- To undo: drop function public.ask_shop(uuid, text, uuid), public.chat_seen(), public.chat_done(uuid), public.answer_customer(uuid, uuid, text, text),
--            public.telegram_chat_of(bigint, bigint), public.telegram_answer(bigint, uuid, uuid, text, text);
--          drop table public.shop_chat_telegram, public.shop_chat_messages, public.shop_chats;
--          then delete the folder "shop-chat" under Storage.
begin;

do $$
begin
  if to_regclass('public.shop_telegram') is null then
    raise exception 'Run 014_telegram_staff.sql first. Nothing was changed.';
  end if;
end $$;

-- One chat per customer.
create table if not exists public.shop_chats (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  created_at        timestamptz not null default now(),
  last_at           timestamptz not null default now(),
  -- False: the customer waits for an answer.
  last_from_shop    boolean not null default false,
  customer_seen_at  timestamptz not null default now()
);
create index if not exists shop_chats_last_idx on public.shop_chats (last_from_shop, last_at desc);

create table if not exists public.shop_chat_messages (
  id          uuid primary key,
  user_id     uuid not null references public.shop_chats(user_id) on delete cascade,
  from_shop   boolean not null,
  body        text not null default '' check (char_length(body) <= 1000),
  photo       text check (photo like user_id::text || '/%'),
  product_id  uuid references public.products(id) on delete set null,
  created_at  timestamptz not null default clock_timestamp(),
  check (body <> '' or photo is not null)
);
create index if not exists shop_chat_messages_idx on public.shop_chat_messages (user_id, created_at desc);

-- Which question a message in the shop's Telegram stands for, so a reply finds its customer.
create table if not exists public.shop_chat_telegram (
  telegram_id  bigint not null,
  message_id   bigint not null,
  user_id      uuid not null references public.shop_chats(user_id) on delete cascade,
  primary key (telegram_id, message_id)
);

alter table public.shop_chats          enable row level security;
alter table public.shop_chat_messages  enable row level security;
alter table public.shop_chat_telegram  enable row level security;
revoke all on public.shop_chats, public.shop_chat_messages, public.shop_chat_telegram from anon, authenticated;
grant all on public.shop_chats, public.shop_chat_messages, public.shop_chat_telegram to service_role;
grant select on public.shop_chats, public.shop_chat_messages to authenticated;

-- A customer reads only their own chat. Writing goes only through the functions below.
drop policy if exists "shop chats read" on public.shop_chats;
create policy "shop chats read" on public.shop_chats for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "shop chat messages read" on public.shop_chat_messages;
create policy "shop chat messages read" on public.shop_chat_messages for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Private photos. No storage rules on purpose: the server checks who is asking, then gives a link that expires.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-chat', 'shop-chat', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- A question from the customer who is signed in. True when it is new, false when the same one was sent again.
create or replace function public.ask_shop(p_key uuid, p_body text, p_product uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_body  text := trim(coalesce(p_body, ''));
begin
  if v_uid is null then
    raise exception 'not_allowed';
  end if;
  if p_key is null or char_length(v_body) not between 1 and 1000 then
    raise exception 'invalid_message';
  end if;
  insert into public.shop_chats (user_id) values (v_uid) on conflict (user_id) do nothing;
  -- One message at a time, so the limits below can't be passed by sending many at once.
  perform 1 from public.shop_chats where user_id = v_uid for update;
  if exists (select 1 from public.shop_chat_messages where id = p_key) then
    if exists (select 1 from public.shop_chat_messages where id = p_key and user_id = v_uid and not from_shop) then
      return false;
    end if;
    raise exception 'invalid_message';
  end if;
  if (select count(*) from public.shop_chat_messages where user_id = v_uid and not from_shop and created_at > now() - interval '10 minutes') >= 15
     or (select count(*) from public.shop_chat_messages where user_id = v_uid and not from_shop and created_at > now() - interval '1 day') >= 60 then
    raise exception 'too_many';
  end if;
  insert into public.shop_chat_messages (id, user_id, from_shop, body, product_id)
  values (p_key, v_uid, false, v_body, (select id from public.products where id = p_product and is_active));
  update public.shop_chats set last_at = clock_timestamp(), last_from_shop = false, customer_seen_at = clock_timestamp() where user_id = v_uid;
  return true;
end;
$$;

create or replace function public.chat_seen()
returns void
language sql security definer set search_path = public as $$
  update public.shop_chats set customer_seen_at = clock_timestamp() where user_id = auth.uid();
$$;

-- An answer from an admin. "email" is true when the customer is away and was not told about an answer yet.
create or replace function public.answer_customer(p_customer uuid, p_key uuid, p_body text, p_photo text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_seen   timestamptz;
  v_email  boolean;
begin
  if not public.is_admin() then
    raise exception 'not_allowed';
  end if;
  select customer_seen_at into v_seen from public.shop_chats where user_id = p_customer for update;
  if not found then
    raise exception 'no_chat';
  end if;
  if exists (select 1 from public.shop_chat_messages where id = p_key and user_id = p_customer and from_shop) then
    return jsonb_build_object('new', false, 'email', false);
  end if;
  if p_key is null or char_length(trim(coalesce(p_body, ''))) > 1000 or (trim(coalesce(p_body, '')) = '' and p_photo is null) then
    raise exception 'invalid_message';
  end if;
  v_email := v_seen < now() - interval '30 seconds'
    and not exists (select 1 from public.shop_chat_messages where user_id = p_customer and from_shop and created_at > v_seen);
  insert into public.shop_chat_messages (id, user_id, from_shop, body, photo) values (p_key, p_customer, true, trim(coalesce(p_body, '')), p_photo);
  update public.shop_chats set last_at = clock_timestamp(), last_from_shop = true where user_id = p_customer;
  return jsonb_build_object('new', true, 'email', v_email);
end;
$$;

-- For "thank you" and the like: nothing more to answer.
create or replace function public.chat_done(p_customer uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not_allowed';
  end if;
  update public.shop_chats set last_from_shop = true where user_id = p_customer;
end;
$$;

-- The customer behind a message in the bot. Empty when the message is about something else.
create or replace function public.telegram_chat_of(p_telegram bigint, p_message bigint)
returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from public.shop_chat_telegram where telegram_id = p_telegram and message_id = p_message;
$$;

create or replace function public.telegram_answer(p_telegram bigint, p_customer uuid, p_key uuid, p_body text, p_photo text)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.telegram_person(p_telegram);
  return public.answer_customer(p_customer, p_key, p_body, p_photo);
end;
$$;

revoke all on function public.ask_shop(uuid, text, uuid), public.chat_seen(), public.chat_done(uuid), public.answer_customer(uuid, uuid, text, text),
  public.telegram_chat_of(bigint, bigint), public.telegram_answer(bigint, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.ask_shop(uuid, text, uuid), public.chat_seen(), public.chat_done(uuid), public.answer_customer(uuid, uuid, text, text) to authenticated;
grant execute on function public.telegram_chat_of(bigint, bigint), public.telegram_answer(bigint, uuid, uuid, text, text) to service_role;

commit;

notify pgrst, 'reload schema';

--
-- ─── Photos from customers (also available as migrations/016_chat_customer_photos.sql) ─────
-- Customers can send a photo in the chat with the shop.
-- Adds one function. No table and no message that exists is changed. Needs 015_shop_chat.sql first. Safe to run more than once.
-- To undo: drop function public.ask_shop(uuid, text, uuid, text);
begin;

do $$
begin
  if to_regclass('public.shop_chat_messages') is null then
    raise exception 'Run 015_shop_chat.sql first. Nothing was changed.';
  end if;
end $$;

-- A question with a photo. The website stores the photo first, under the customer's own folder and the key of this message.
create or replace function public.ask_shop(p_key uuid, p_body text, p_product uuid, p_photo text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_body  text := trim(coalesce(p_body, ''));
begin
  if v_uid is null then
    raise exception 'not_allowed';
  end if;
  if p_key is null or char_length(v_body) > 1000 or p_photo is null
     or p_photo not in (v_uid || '/' || p_key || '.jpg', v_uid || '/' || p_key || '.png', v_uid || '/' || p_key || '.webp') then
    raise exception 'invalid_message';
  end if;
  insert into public.shop_chats (user_id) values (v_uid) on conflict (user_id) do nothing;
  -- One message at a time, so the limits below can't be passed by sending many at once.
  perform 1 from public.shop_chats where user_id = v_uid for update;
  if exists (select 1 from public.shop_chat_messages where id = p_key) then
    if exists (select 1 from public.shop_chat_messages where id = p_key and user_id = v_uid and not from_shop) then
      return false;
    end if;
    raise exception 'invalid_message';
  end if;
  if (select count(*) from public.shop_chat_messages where user_id = v_uid and not from_shop and created_at > now() - interval '10 minutes') >= 15
     or (select count(*) from public.shop_chat_messages where user_id = v_uid and not from_shop and created_at > now() - interval '1 day') >= 60
     or (select count(*) from public.shop_chat_messages where user_id = v_uid and not from_shop and photo is not null and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too_many';
  end if;
  insert into public.shop_chat_messages (id, user_id, from_shop, body, photo, product_id)
  values (p_key, v_uid, false, v_body, p_photo, (select id from public.products where id = p_product and is_active));
  update public.shop_chats set last_at = clock_timestamp(), last_from_shop = false, customer_seen_at = clock_timestamp() where user_id = v_uid;
  return true;
end;
$$;

revoke all on function public.ask_shop(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.ask_shop(uuid, text, uuid, text) to authenticated;

commit;

notify pgrst, 'reload schema';

-- ─── Colour photos and front page (also available as migrations/017_colour_photos_front_page.sql) ─────
-- Which photo shows which colour, and which clothes the models on the front page wear first.
-- Adds two empty columns to products and one function. Nothing that exists is changed. Safe to run more than once.
-- To undo: drop function public.set_front_page(uuid[], uuid[]); alter table public.products drop column image_colors, drop column landing_order;
begin;

do $$
begin
  if to_regprocedure('public.is_admin()') is null or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'products' and column_name = 'studio_worn'
  ) then
    raise exception 'WRONG PROJECT, or 006_admin_area.sql was not run yet. Nothing was changed.';
  end if;
end $$;

alter table public.products
  -- {"address of the photo": "Black"}. A photo that isn't in here shows no particular colour.
  add column if not exists image_colors jsonb not null default '{}' check (jsonb_typeof(image_colors) = 'object'),
  -- 1 comes first. Empty: the website decides by itself.
  add column if not exists landing_order smallint check (landing_order between 1 and 6);

-- Saves both lists together, so the front page is never half changed. The products' own rules still apply.
create or replace function public.set_front_page(p_women uuid[], p_men uuid[])
returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not_allowed';
  end if;
  if cardinality(p_women) > 6 or cardinality(p_men) > 6 then
    raise exception 'too_many';
  end if;
  update public.products p
  set landing_order = coalesce(array_position(p_women, p.id), array_position(p_men, p.id))
  where p.landing_order is distinct from coalesce(array_position(p_women, p.id), array_position(p_men, p.id));
end;
$$;

revoke all on function public.set_front_page(uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.set_front_page(uuid[], uuid[]) to authenticated;

commit;

notify pgrst, 'reload schema';

-- ─── Notifications (also available as migrations/018_notifications.sql) ─────
-- Notifications on customers' phones: offers, order news and answers from the shop.
-- Adds three new tables. Nothing that exists is changed. Safe to run more than once.
-- To undo: drop table public.push_offers, public.push_devices, public.push_keys;
begin;

do $$
begin
  if to_regprocedure('public.is_admin()') is null or to_regclass('public.orders') is null then
    raise exception 'WRONG PROJECT. Nothing was changed.';
  end if;
end $$;

-- The website makes its own pair of keys here the first time somebody turns notifications on.
create table if not exists public.push_keys (
  id          smallint primary key default 1 check (id = 1),
  public_key  text not null,
  private_key text not null,
  created_at  timestamptz not null default now()
);

-- One row for each phone or computer that said yes. Without an account it gets offers only.
create table if not exists public.push_devices (
  id         uuid primary key default gen_random_uuid(),
  endpoint   text not null unique check (char_length(endpoint) between 20 and 1000),
  p256dh     text not null check (char_length(p256dh) between 80 and 100),
  auth       text not null check (char_length(auth) between 20 and 30),
  user_id    uuid references auth.users(id) on delete cascade,
  lang       text not null default 'en' check (lang in ('en', 'ne')),
  offers     boolean not null default true,
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
create index if not exists push_devices_user_idx on public.push_devices (user_id) where user_id is not null;

-- Offers the shop has sent.
create table if not exists public.push_offers (
  id         uuid primary key,
  title      text not null check (char_length(title) between 1 and 50),
  body       text not null check (char_length(body) between 1 and 150),
  link       text not null check (link ~ '^/([^/\\]|$)' and char_length(link) <= 300),
  image      text,
  sent_by    uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  devices    integer not null default 0,
  -- Empty while it is being sent.
  arrived    integer
);
create index if not exists push_offers_created_idx on public.push_offers (created_at desc);

-- Only the website's own server reads and writes these. Admins may read the offers that were sent.
alter table public.push_keys enable row level security;
alter table public.push_devices enable row level security;
alter table public.push_offers enable row level security;
revoke all on public.push_keys, public.push_devices, public.push_offers from public, anon, authenticated;
grant all on public.push_keys, public.push_devices, public.push_offers to service_role;
grant select on public.push_offers to authenticated;
drop policy if exists "Admins read sent offers" on public.push_offers;
create policy "Admins read sent offers" on public.push_offers for select to authenticated using (public.is_admin());

commit;

notify pgrst, 'reload schema';
