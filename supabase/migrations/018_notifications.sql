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
