-- ============================================================================
-- KalamKosh migration 001 · counter upgrades + new tables
-- Applied to Supabase project pxcwyyrigbxqbakqqnkz on 2026-12-31.
-- Safe to re-run: every statement is idempotent (IF NOT EXISTS / OR REPLACE).
-- ============================================================================

/* ------------------------------ shops ------------------------------ */
alter table public.shops add column if not exists upi_id text;
alter table public.shops add column if not exists receipt_paper text not null default '80mm';

/* ----------------------------- products ---------------------------- */
alter table public.products add column if not exists is_service boolean not null default false;
alter table public.products add column if not exists hsn text;

-- ---------------------------------------------------------------------------
-- held_bills: a bill parked at the counter survives refresh / tab switch / logout
-- ---------------------------------------------------------------------------
create table if not exists public.held_bills (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  label text not null,
  payload jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists held_bills_shop_idx on public.held_bills(shop_id, created_at desc);
alter table public.held_bills enable row level security;

drop policy if exists held_bills_select on public.held_bills;
create policy held_bills_select on public.held_bills
  for select using (shop_id = public.my_shop_id());

drop policy if exists held_bills_insert on public.held_bills;
create policy held_bills_insert on public.held_bills
  for insert with check (shop_id = public.my_shop_id());

drop policy if exists held_bills_delete on public.held_bills;
create policy held_bills_delete on public.held_bills
  for delete using (shop_id = public.my_shop_id());

-- ---------------------------------------------------------------------------
-- sale_returns: sales return / exchange, qty is validated against sold qty
-- ---------------------------------------------------------------------------
create table if not exists public.sale_returns (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  invoice_no text not null,
  total numeric not null default 0,
  refund_mode text not null default 'cash' check (refund_mode in ('cash', 'credit', 'exchange')),
  note text,
  items jsonb not null default '[]'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists sale_returns_shop_idx on public.sale_returns(shop_id, created_at desc);
create index if not exists sale_returns_sale_idx on public.sale_returns(sale_id);
alter table public.sale_returns enable row level security;

drop policy if exists sale_returns_select on public.sale_returns;
create policy sale_returns_select on public.sale_returns
  for select using (shop_id = public.my_shop_id());

drop policy if exists sale_returns_insert on public.sale_returns;
create policy sale_returns_insert on public.sale_returns
  for insert with check (shop_id = public.my_shop_id());

drop policy if exists sale_returns_delete on public.sale_returns;
create policy sale_returns_delete on public.sale_returns
  for delete using (shop_id = public.my_shop_id() and public.my_role() in ('owner', 'manager'));

-- ---------------------------------------------------------------------------
-- kits: school book-sets / combo packs ("Class 5 set") sold in one tap
-- ---------------------------------------------------------------------------
create table if not exists public.kits (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  price numeric not null default 0,
  items jsonb not null default '[]'::jsonb,   -- [{ "product_id": uuid, "qty": n }]
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists kits_shop_idx on public.kits(shop_id, is_active);
alter table public.kits enable row level security;

drop policy if exists kits_select on public.kits;
create policy kits_select on public.kits
  for select using (shop_id = public.my_shop_id());

drop policy if exists kits_insert on public.kits;
create policy kits_insert on public.kits
  for insert with check (shop_id = public.my_shop_id());

drop policy if exists kits_update on public.kits;
create policy kits_update on public.kits
  for update using (shop_id = public.my_shop_id());

drop policy if exists kits_delete on public.kits;
create policy kits_delete on public.kits
  for delete using (shop_id = public.my_shop_id() and public.my_role() in ('owner', 'manager'));

-- ---------------------------------------------------------------------------
-- shop_archive: snapshot written before the 90-day sweep deletes a shop.
-- No RLS policies on purpose → only service_role / SECURITY DEFINER RPCs can
-- read it (admin panel downloads it via admin_archive_get).
-- ---------------------------------------------------------------------------
create table if not exists public.shop_archive (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists shop_archive_shop_idx on public.shop_archive(shop_id, created_at desc);
alter table public.shop_archive enable row level security;