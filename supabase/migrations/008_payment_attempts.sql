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
