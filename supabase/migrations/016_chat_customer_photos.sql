-- Customers can send a photo in the chat with the shop.
-- Adds one function. No table and no message that exists is changed. Needs 015_shop_chat.sql first. Safe to run more than once.
-- To undo: drop function public.ask_shop(uuid, text, uuid, text);
begin;

do $$
begin
  if to_regclass('public.shop_chat_messages') is null then
    raise exception 'Run 015_shop_chat.sql first. Nothing was changed.';
  end if;
end $$;

-- A question with a photo. The website stores the photo first, under the customer's own folder and the key of this message.
create or replace function public.ask_shop(p_key uuid, p_body text, p_product uuid, p_photo text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_body  text := trim(coalesce(p_body, ''));
begin
  if v_uid is null then
    raise exception 'not_allowed';
  end if;
  if p_key is null or char_length(v_body) > 1000 or p_photo is null
     or p_photo not in (v_uid || '/' || p_key || '.jpg', v_uid || '/' || p_key || '.png', v_uid || '/' || p_key || '.webp') then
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
     or (select count(*) from public.shop_chat_messages where user_id = v_uid and not from_shop and created_at > now() - interval '1 day') >= 60
     or (select count(*) from public.shop_chat_messages where user_id = v_uid and not from_shop and photo is not null and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too_many';
  end if;
  insert into public.shop_chat_messages (id, user_id, from_shop, body, photo, product_id)
  values (p_key, v_uid, false, v_body, p_photo, (select id from public.products where id = p_product and is_active));
  update public.shop_chats set last_at = clock_timestamp(), last_from_shop = false, customer_seen_at = clock_timestamp() where user_id = v_uid;
  return true;
end;
$$;

revoke all on function public.ask_shop(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.ask_shop(uuid, text, uuid, text) to authenticated;

commit;

notify pgrst, 'reload schema';
