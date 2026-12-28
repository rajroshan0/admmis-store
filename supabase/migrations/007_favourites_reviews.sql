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
