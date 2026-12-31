-- Customers ask the shop about a product, for example for a real photo. The shop answers in Admin or Telegram.
-- Adds three new tables, one private photo folder and new functions only. Nothing that exists is changed.
-- Needs 014_telegram_staff.sql first. Safe to run more than once.
-- To undo: drop function public.ask_shop(uuid, text, uuid), public.chat_seen(), public.chat_done(uuid), public.answer_customer(uuid, uuid, text, text),
--            public.telegram_chat_of(bigint, bigint), public.telegram_answer(bigint, uuid, uuid, text, text);
--          drop table public.shop_chat_telegram, public.shop_chat_messages, public.shop_chats;
--          then delete the folder "shop-chat" under Storage.
begin;

do $$
begin
  if to_regclass('public.shop_telegram') is null then
    raise exception 'Run 014_telegram_staff.sql first. Nothing was changed.';
  end if;
end $$;

-- One chat per customer.
create table if not exists public.shop_chats (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  created_at        timestamptz not null default now(),
  last_at           timestamptz not null default now(),
  -- False: the customer waits for an answer.
  last_from_shop    boolean not null default false,
  customer_seen_at  timestamptz not null default now()
);
create index if not exists shop_chats_last_idx on public.shop_chats (last_from_shop, last_at desc);

create table if not exists public.shop_chat_messages (
  id          uuid primary key,
  user_id     uuid not null references public.shop_chats(user_id) on delete cascade,
  from_shop   boolean not null,
  body        text not null default '' check (char_length(body) <= 1000),
  photo       text check (photo like user_id::text || '/%'),
  product_id  uuid references public.products(id) on delete set null,
  created_at  timestamptz not null default clock_timestamp(),
  check (body <> '' or photo is not null)
);
create index if not exists shop_chat_messages_idx on public.shop_chat_messages (user_id, created_at desc);

-- Which question a message in the shop's Telegram stands for, so a reply finds its customer.
create table if not exists public.shop_chat_telegram (
  telegram_id  bigint not null,
  message_id   bigint not null,
  user_id      uuid not null references public.shop_chats(user_id) on delete cascade,
  primary key (telegram_id, message_id)
);

alter table public.shop_chats          enable row level security;
alter table public.shop_chat_messages  enable row level security;
alter table public.shop_chat_telegram  enable row level security;
revoke all on public.shop_chats, public.shop_chat_messages, public.shop_chat_telegram from anon, authenticated;
grant all on public.shop_chats, public.shop_chat_messages, public.shop_chat_telegram to service_role;
grant select on public.shop_chats, public.shop_chat_messages to authenticated;

-- A customer reads only their own chat. Writing goes only through the functions below.
drop policy if exists "shop chats read" on public.shop_chats;
create policy "shop chats read" on public.shop_chats for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "shop chat messages read" on public.shop_chat_messages;
create policy "shop chat messages read" on public.shop_chat_messages for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Private photos. No storage rules on purpose: the server checks who is asking, then gives a link that expires.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-chat', 'shop-chat', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- A question from the customer who is signed in. True when it is new, false when the same one was sent again.
create or replace function public.ask_shop(p_key uuid, p_body text, p_product uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_body  text := trim(coalesce(p_body, ''));
begin
  if v_uid is null then
    raise exception 'not_allowed';
  end if;
  if p_key is null or char_length(v_body) not between 1 and 1000 then
    raise exception 'invalid_message';
  end if;
  insert into public.shop_chats (user_id) values (v_uid) on conflict (user_id) do nothing;
  -- One message at a time, so the limits below can't be passed by sending many at once.
  perform 1 from public.shop_chats where user_id = v_uid for update;
  if exists (select 1 from public.shop_chat_messages where id = p_key) then
    if exists (select 1 from public.shop_chat_messages where id = p_key and user_id = v_uid and not from_shop) then
      return false;
    end if;
    raise exception 'invalid_message';
  end if;
  if (select count(*) from public.shop_chat_messages where user_id = v_uid and not from_shop and created_at > now() - interval '10 minutes') >= 15
     or (select count(*) from public.shop_chat_messages where user_id = v_uid and not from_shop and created_at > now() - interval '1 day') >= 60 then
    raise exception 'too_many';
  end if;
  insert into public.shop_chat_messages (id, user_id, from_shop, body, product_id)
  values (p_key, v_uid, false, v_body, (select id from public.products where id = p_product and is_active));
  update public.shop_chats set last_at = clock_timestamp(), last_from_shop = false, customer_seen_at = clock_timestamp() where user_id = v_uid;
  return true;
end;
$$;

create or replace function public.chat_seen()
returns void
language sql security definer set search_path = public as $$
  update public.shop_chats set customer_seen_at = clock_timestamp() where user_id = auth.uid();
$$;

-- An answer from an admin. "email" is true when the customer is away and was not told about an answer yet.
create or replace function public.answer_customer(p_customer uuid, p_key uuid, p_body text, p_photo text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_seen   timestamptz;
  v_email  boolean;
begin
  if not public.is_admin() then
    raise exception 'not_allowed';
  end if;
  select customer_seen_at into v_seen from public.shop_chats where user_id = p_customer for update;
  if not found then
    raise exception 'no_chat';
  end if;
  if exists (select 1 from public.shop_chat_messages where id = p_key and user_id = p_customer and from_shop) then
    return jsonb_build_object('new', false, 'email', false);
  end if;
  if p_key is null or char_length(trim(coalesce(p_body, ''))) > 1000 or (trim(coalesce(p_body, '')) = '' and p_photo is null) then
    raise exception 'invalid_message';
  end if;
  v_email := v_seen < now() - interval '30 seconds'
    and not exists (select 1 from public.shop_chat_messages where user_id = p_customer and from_shop and created_at > v_seen);
  insert into public.shop_chat_messages (id, user_id, from_shop, body, photo) values (p_key, p_customer, true, trim(coalesce(p_body, '')), p_photo);
  update public.shop_chats set last_at = clock_timestamp(), last_from_shop = true where user_id = p_customer;
  return jsonb_build_object('new', true, 'email', v_email);
end;
$$;

-- For "thank you" and the like: nothing more to answer.
create or replace function public.chat_done(p_customer uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not_allowed';
  end if;
  update public.shop_chats set last_from_shop = true where user_id = p_customer;
end;
$$;

-- The customer behind a message in the bot. Empty when the message is about something else.
create or replace function public.telegram_chat_of(p_telegram bigint, p_message bigint)
returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from public.shop_chat_telegram where telegram_id = p_telegram and message_id = p_message;
$$;

create or replace function public.telegram_answer(p_telegram bigint, p_customer uuid, p_key uuid, p_body text, p_photo text)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.telegram_person(p_telegram);
  return public.answer_customer(p_customer, p_key, p_body, p_photo);
end;
$$;

revoke all on function public.ask_shop(uuid, text, uuid), public.chat_seen(), public.chat_done(uuid), public.answer_customer(uuid, uuid, text, text),
  public.telegram_chat_of(bigint, bigint), public.telegram_answer(bigint, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.ask_shop(uuid, text, uuid), public.chat_seen(), public.chat_done(uuid), public.answer_customer(uuid, uuid, text, text) to authenticated;
grant execute on function public.telegram_chat_of(bigint, bigint), public.telegram_answer(bigint, uuid, uuid, text, text) to service_role;

commit;

notify pgrst, 'reload schema';
