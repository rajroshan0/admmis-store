-- Price labels: a short code (A1001, A1002, ...) for every size and colour.
-- Adds two columns to product_variants. No price, stock, order or customer is changed.
-- Safe to run more than once: codes that exist stay the same, so printed labels keep working.
-- To undo: alter table public.product_variants drop column code, drop column label_price;
--          drop sequence public.item_code_seq;
begin;

-- Stops here, changing nothing, if this is not the shop's Supabase project.
do $$
begin
  if to_regclass('public.product_variants') is null or to_regclass('public.order_items') is null then
    raise exception 'WRONG PROJECT. Nothing was changed.';
  end if;
end $$;

create sequence if not exists public.item_code_seq start 1001;
revoke all on sequence public.item_code_seq from public, anon, authenticated;
-- Signed-in people need this for the default below; only admins may add sizes and colours.
grant usage on sequence public.item_code_seq to authenticated, service_role;

-- New sizes and colours get the next code by themselves. A code is never used twice, even after a delete.
alter table public.product_variants
  add column if not exists code text not null default 'A' || nextval('public.item_code_seq')::text,
  -- The price on the last label that was printed. Empty until then.
  add column if not exists label_price int check (label_price >= 0);
create unique index if not exists product_variants_code_key on public.product_variants (code);

commit;

-- Tells Supabase about the new columns at once.
notify pgrst, 'reload schema';
