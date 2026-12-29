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
