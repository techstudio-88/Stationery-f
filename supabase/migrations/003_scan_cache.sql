-- ============================================================================
-- KalamKosh migration 003 · "scan any barcode, get the product" cache
-- Applied to Supabase project pxcwyyrigbxqbakqqnkz on 2026-12-31.
--
-- Every code a shop scans is remembered: the first time a code is unknown the
-- shopkeeper names it once, and from then on the app answers instantly —
-- offline, no API, no internet. Codes that were resolved from a public
-- product database (Open Food Facts / Open Products Facts) are cached the same
-- way, so the next scan of that item is instant too.
-- ============================================================================

create table if not exists public.scan_cache (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  code text not null,                       -- barcode / QR as scanned
  payload jsonb not null default '{}'::jsonb, -- what we resolved for that code
  product_id uuid references public.products(id) on delete set null,
  hits integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, code)
);
create index if not exists scan_cache_shop_idx on public.scan_cache(shop_id, updated_at desc);

alter table public.scan_cache enable row level security;

drop policy if exists scan_cache_select on public.scan_cache;
create policy scan_cache_select on public.scan_cache
  for select using (shop_id = public.my_shop_id());

drop policy if exists scan_cache_insert on public.scan_cache;
create policy scan_cache_insert on public.scan_cache
  for insert with check (shop_id = public.my_shop_id());

drop policy if exists scan_cache_update on public.scan_cache;
create policy scan_cache_update on public.scan_cache
  for update using (shop_id = public.my_shop_id());

drop policy if exists scan_cache_delete on public.scan_cache;
create policy scan_cache_delete on public.scan_cache
  for delete using (shop_id = public.my_shop_id());