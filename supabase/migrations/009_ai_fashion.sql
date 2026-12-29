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
