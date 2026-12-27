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
