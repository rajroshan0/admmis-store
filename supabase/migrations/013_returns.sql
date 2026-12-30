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
