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
