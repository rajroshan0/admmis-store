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
