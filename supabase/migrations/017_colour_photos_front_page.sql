-- Which photo shows which colour, and which clothes the models on the front page wear first.
-- Adds two empty columns to products and one function. Nothing that exists is changed. Safe to run more than once.
-- To undo: drop function public.set_front_page(uuid[], uuid[]); alter table public.products drop column image_colors, drop column landing_order;
begin;

do $$
begin
  if to_regprocedure('public.is_admin()') is null or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'products' and column_name = 'studio_worn'
  ) then
    raise exception 'WRONG PROJECT, or 006_admin_area.sql was not run yet. Nothing was changed.';
  end if;
end $$;

alter table public.products
  -- {"address of the photo": "Black"}. A photo that isn't in here shows no particular colour.
  add column if not exists image_colors jsonb not null default '{}' check (jsonb_typeof(image_colors) = 'object'),
  -- 1 comes first. Empty: the website decides by itself.
  add column if not exists landing_order smallint check (landing_order between 1 and 6);

-- Saves both lists together, so the front page is never half changed. The products' own rules still apply.
create or replace function public.set_front_page(p_women uuid[], p_men uuid[])
returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not_allowed';
  end if;
  if cardinality(p_women) > 6 or cardinality(p_men) > 6 then
    raise exception 'too_many';
  end if;
  update public.products p
  set landing_order = coalesce(array_position(p_women, p.id), array_position(p_men, p.id))
  where p.landing_order is distinct from coalesce(array_position(p_women, p.id), array_position(p_men, p.id));
end;
$$;

revoke all on function public.set_front_page(uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.set_front_page(uuid[], uuid[]) to authenticated;

commit;

notify pgrst, 'reload schema';
