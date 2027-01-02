-- ============================================================================
-- KalamKosh migration 004 · rack / shelf management
-- Applied to Supabase project pxcwyyrigbxqbakqqnkz on 2027-01-02.
--
-- A rack is a physical shelf/bin in the shop ("A1", "B2", "Counter") and every
-- product can sit on one. That is what makes "konse shelf pe hai" answerable at
-- the counter, and what the rack labels are printed for.
-- ============================================================================

create table if not exists public.racks (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  code text not null,                 -- short label printed on the shelf: A1, B2 …
  name text,                          -- optional human name: "Pens wall"
  zone text,                          -- optional: "Front", "Godown"
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (shop_id, code)
);
create index if not exists racks_shop_idx on public.racks(shop_id, sort_order);

alter table public.products add column if not exists rack_id uuid references public.racks(id) on delete set null;
create index if not exists products_rack_idx on public.products(rack_id);

alter table public.racks enable row level security;

drop policy if exists racks_select on public.racks;
create policy racks_select on public.racks
  for select using (shop_id = public.my_shop_id());

drop policy if exists racks_insert on public.racks;
create policy racks_insert on public.racks
  for insert with check (shop_id = public.my_shop_id());

drop policy if exists racks_update on public.racks;
create policy racks_update on public.racks
  for update using (shop_id = public.my_shop_id());

drop policy if exists racks_delete on public.racks;
create policy racks_delete on public.racks
  for delete using (shop_id = public.my_shop_id());