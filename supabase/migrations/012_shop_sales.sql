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
