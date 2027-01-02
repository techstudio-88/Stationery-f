-- ============================================================================
-- KalamKosh migration 002 · RPCs: billing rules, returns, archive + purge
-- Applied to Supabase project pxcwyyrigbxqbakqqnkz on 2026-12-31.
-- Idempotent (CREATE OR REPLACE).
-- ============================================================================

/* ---------------------------------------------------------------------------
 * create_sale — the one write path for every bill.
 *
 * Rules that matter at the counter:
 *   · stock may go NEGATIVE: a shopkeeper must never be blocked from billing
 *     because the shelf item wasn't keyed in yet
 *   · services (photocopy / print / lamination / binding) never touch stock,
 *     never cost anything, and never write a stock movement
 *   · split payments: {cash, upi, card} entries summed into paid_amount
 *   · per-line price_tier so one product can be sold wholesale and retail in
 *     the same bill
 *   · credit mode: paid = 0, whole bill goes to the customer's udhaar
 * ------------------------------------------------------------------------- */
create or replace function public.create_sale(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_role text := public.my_role();
  v_shop uuid := public.my_shop_id();
  v_sale_id uuid;
  v_inv text;
  v_item jsonb;
  v_prod public.products%rowtype;
  v_qty numeric;
  v_price numeric;
  v_disc numeric;
  v_line numeric;
  v_tax numeric;
  v_stock_after numeric;
  v_subtotal numeric := 0;
  v_tax_total numeric := 0;
  v_cost_total numeric := 0;
  v_discount numeric := 0;
  v_grand numeric := 0;
  v_paid numeric := 0;
  v_due numeric := 0;
  v_change numeric := 0;
  v_profit numeric := 0;
  v_mode text := coalesce(nullif(p_payload->>'payment_mode',''), 'cash');
  v_cust uuid := nullif(p_payload->>'customer_id','')::uuid;
  v_cust_name text := nullif(trim(coalesce(p_payload->>'customer_name','')), '');
  v_prefix text;
  v_tier text := coalesce(nullif(p_payload->>'price_tier',''), 'normal');
  v_item_tier text;
  v_payments jsonb := coalesce(p_payload->'payments', '[]'::jsonb);
  v_pay jsonb;
  v_paid_sum numeric := 0;
begin
  if v_uid is null or v_shop is null then raise exception 'Not authorized'; end if;
  if v_role not in ('owner','manager','cashier') then raise exception 'Your role cannot create sales'; end if;
  if v_mode not in ('cash','upi','card','credit') then raise exception 'Invalid payment mode'; end if;
  if jsonb_typeof(v_payments) <> 'array' then raise exception 'Invalid payments payload'; end if;
  if jsonb_array_length(coalesce(p_payload->'items','[]'::jsonb)) = 0 then raise exception 'Cart is empty'; end if;

  select invoice_prefix into v_prefix from public.shops where id = v_shop;
  v_inv := coalesce(v_prefix,'INV') || '-' || to_char(now(), 'YYMMDD') || '-' || lpad(nextval('public.sale_seq')::text, 4, '0');

  insert into public.sales(shop_id, invoice_no, customer_id, customer_name, subtotal, discount, tax_total, grand_total, paid_amount, due_amount, payment_mode, change_amount, profit, notes, created_by, price_tier)
  values (v_shop, v_inv, v_cust, v_cust_name, 0, 0, 0, 0, 0, 0, v_mode, 0, 0, nullif(trim(coalesce(p_payload->>'notes','')), ''), v_uid, v_tier)
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_payload->'items') loop
    select * into v_prod from public.products where id = (v_item->>'product_id')::uuid and shop_id = v_shop and is_active for update;
    if not found then raise exception 'Product not found or inactive'; end if;
    v_qty := coalesce((v_item->>'qty')::numeric, 0);
    if v_qty <= 0 then raise exception 'Invalid quantity for %', v_prod.name; end if;
    -- services never touch stock; physical stock may go negative (shelf item not entered yet)
    v_price := coalesce(nullif(v_item->>'unit_price','')::numeric, v_prod.sale_price);
    v_disc := greatest(coalesce(nullif(v_item->>'discount','')::numeric, 0), 0);
    v_line := round(v_qty * v_price - v_disc, 2);
    if v_line < 0 then v_line := 0; end if;
    v_tax := round(v_line * v_prod.gst_percent / (100 + v_prod.gst_percent), 2);
    v_subtotal := v_subtotal + v_line;
    v_tax_total := v_tax_total + v_tax;
    v_cost_total := v_cost_total + v_qty * case when coalesce(v_prod.is_service,false) then 0 else v_prod.purchase_price end;
    v_item_tier := coalesce(nullif(v_item->>'price_tier',''), v_tier);

    insert into public.sale_items(sale_id, shop_id, product_id, name, name_hi, name_hinglish, qty, unit, unit_price, discount, gst_percent, tax_amount, cost_price, line_total, price_tier)
    values (v_sale_id, v_shop, v_prod.id, v_prod.name, v_prod.name_hi, v_prod.name_hinglish, v_qty, v_prod.unit, v_price, v_disc, v_prod.gst_percent, v_tax, case when coalesce(v_prod.is_service,false) then 0 else v_prod.purchase_price end, v_line, v_item_tier);

    if coalesce(v_prod.is_service, false) then
      v_stock_after := v_prod.stock;
    else
      update public.products set stock = stock - v_qty, updated_at = now() where id = v_prod.id returning stock into v_stock_after;
      insert into public.stock_movements(shop_id, product_id, type, qty, stock_after, note, reference_id, created_by)
      values (v_shop, v_prod.id, 'sale', -v_qty, v_stock_after, 'Sale ' || v_inv, v_sale_id, v_uid);
    end if;
  end loop;

  v_discount := least(greatest(coalesce(nullif(p_payload->>'discount','')::numeric, 0), 0), v_subtotal);
  v_grand := round(v_subtotal - v_discount, 2);
  v_profit := round(v_subtotal - v_discount - v_cost_total, 2);

  if v_mode = 'credit' then
    v_paid := 0;
    v_due := v_grand;
  elsif jsonb_array_length(v_payments) > 0 then
    for v_pay in select * from jsonb_array_elements(v_payments) loop
      if coalesce(v_pay->>'mode','') not in ('cash','upi','card') then raise exception 'Invalid payment mode in split'; end if;
      v_paid_sum := v_paid_sum + greatest(coalesce((v_pay->>'amount')::numeric, 0), 0);
    end loop;
    v_paid := v_paid_sum;
    v_due := round(greatest(v_grand - v_paid, 0), 2);
    v_change := round(greatest(v_paid - v_grand, 0), 2);
  else
    v_paid := coalesce(nullif(p_payload->>'paid_amount','')::numeric, v_grand);
    if v_paid < 0 then v_paid := 0; end if;
    v_due := round(greatest(v_grand - v_paid, 0), 2);
    v_change := round(greatest(v_paid - v_grand, 0), 2);
  end if;

  update public.sales set subtotal = round(v_subtotal, 2), discount = v_discount, tax_total = round(v_tax_total, 2), grand_total = v_grand,
    paid_amount = round(v_paid, 2), due_amount = v_due, change_amount = v_change, profit = v_profit,
    payments = case when jsonb_array_length(v_payments) > 0 then v_payments else null end
  where id = v_sale_id;

  if v_due > 0 and v_cust is not null then
    update public.customers set balance = balance + v_due where id = v_cust and shop_id = v_shop;
  end if;

  perform public.log_activity('sale', 'sale', v_sale_id::text, jsonb_build_object('invoice', v_inv, 'total', v_grand, 'mode', v_mode, 'due', v_due));
  return jsonb_build_object('id', v_sale_id, 'invoice_no', v_inv, 'grand_total', v_grand, 'due_amount', v_due, 'change_amount', v_change, 'profit', v_profit, 'subtotal', round(v_subtotal,2), 'discount', v_discount, 'tax_total', round(v_tax_total,2), 'paid_amount', round(v_paid,2));
end $function$;

/* ---------------------------------------------------------------------------
 * create_return — return / exchange against an existing bill.
 *   · rejects qty larger than sold minus already-returned qty
 *   · puts the stock back (as a `return` movement)
 *   · refunds in cash, adjusts udhaar, or logs an exchange
 * ------------------------------------------------------------------------- */
create or replace function public.create_return(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_role text := public.my_role();
  v_shop uuid := public.my_shop_id();
  v_sale public.sales%rowtype;
  v_item jsonb;
  v_si public.sale_items%rowtype;
  v_prod public.products%rowtype;
  v_qty numeric;
  v_already numeric;
  v_amount numeric;
  v_total numeric := 0;
  v_refund text := coalesce(nullif(p_payload->>'refund_mode',''),'cash');
  v_note text := nullif(trim(coalesce(p_payload->>'note','')),'');
  v_id uuid;
  v_stock_after numeric;
begin
  if v_uid is null or v_shop is null then raise exception 'Not authorized'; end if;
  if v_role not in ('owner','manager') then raise exception 'Only owner/manager can process returns'; end if;
  select * into v_sale from public.sales where id = nullif(p_payload->>'sale_id','')::uuid and shop_id = v_shop for update;
  if not found then raise exception 'Sale not found'; end if;
  if v_refund not in ('cash','credit','exchange') then raise exception 'Invalid refund mode'; end if;
  if jsonb_array_length(coalesce(p_payload->'items','[]'::jsonb)) = 0 then raise exception 'No items selected for return'; end if;

  insert into public.sale_returns(shop_id, sale_id, invoice_no, total, refund_mode, note, items, created_by)
  values (v_shop, v_sale.id, v_sale.invoice_no, 0, v_refund, v_note, '[]'::jsonb, v_uid) returning id into v_id;

  for v_item in select * from jsonb_array_elements(p_payload->'items') loop
    select * into v_si from public.sale_items where id = (v_item->>'sale_item_id')::uuid and sale_id = v_sale.id and shop_id = v_shop;
    if not found then raise exception 'Sale item not found'; end if;
    v_qty := coalesce((v_item->>'qty')::numeric, 0);
    if v_qty <= 0 then raise exception 'Invalid return quantity'; end if;
    select coalesce(sum((e->>'qty')::numeric), 0) into v_already
      from public.sale_returns r, jsonb_array_elements(r.items) e
      where r.sale_id = v_sale.id and (e->>'sale_item_id') = v_si.id::text;
    if v_already + v_qty > v_si.qty then
      raise exception 'Return qty % exceeds sold qty %', v_qty, v_si.qty;
    end if;
    v_amount := round(v_si.line_total / v_si.qty * v_qty, 2);
    v_total := v_total + v_amount;

    if v_si.product_id is not null then
      select * into v_prod from public.products where id = v_si.product_id and shop_id = v_shop for update;
      if found and not coalesce(v_prod.is_service, false) then
        update public.products set stock = stock + v_qty, updated_at = now() where id = v_prod.id returning stock into v_stock_after;
        insert into public.stock_movements(shop_id, product_id, type, qty, stock_after, note, reference_id, created_by)
        values (v_shop, v_prod.id, 'return', v_qty, v_stock_after, 'Return ' || v_sale.invoice_no, v_id, v_uid);
      end if;
    end if;
  end loop;

  update public.sale_returns set total = round(v_total, 2), items = p_payload->'items' where id = v_id;

  if v_refund = 'credit' and v_sale.customer_id is not null then
    update public.customers set balance = greatest(balance - round(v_total, 2), 0) where id = v_sale.customer_id and shop_id = v_shop;
  end if;

  perform public.log_activity('return', 'sale', v_sale.id::text, jsonb_build_object('invoice', v_sale.invoice_no, 'total', round(v_total,2), 'mode', v_refund));
  return jsonb_build_object('id', v_id, 'invoice_no', v_sale.invoice_no, 'total', round(v_total,2), 'refund_mode', v_refund);
end $function$;

/* ---------------------------------------------------------------------------
 * purge_expired_shops_internal — 90-day sweep.
 * Every expired shop is first snapshotted into shop_archive, then deleted, so
 * "deleted" never means "unrecoverable": the admin panel can still download
 * the JSON.
 * ------------------------------------------------------------------------- */
create or replace function public.purge_expired_shops_internal()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_shop record; v_n int := 0; v_snap jsonb;
begin
  for v_shop in
    select s.id from public.shops s
    left join public.shop_subscriptions sub on sub.shop_id = s.id
    where coalesce(sub.status, 'active') <> 'active'
      and (coalesce(sub.ends_at, (s.created_at::date + 30)) + 90) < current_date
  loop
    select jsonb_build_object(
      'shop', (select to_jsonb(s) from public.shops s where s.id = v_shop.id),
      'products', coalesce((select jsonb_agg(to_jsonb(p)) from public.products p where p.shop_id = v_shop.id), '[]'::jsonb),
      'customers', coalesce((select jsonb_agg(to_jsonb(c)) from public.customers c where c.shop_id = v_shop.id), '[]'::jsonb),
      'suppliers', coalesce((select jsonb_agg(to_jsonb(c)) from public.suppliers c where c.shop_id = v_shop.id), '[]'::jsonb),
      'sales', coalesce((select jsonb_agg(to_jsonb(s)) from public.sales s where s.shop_id = v_shop.id), '[]'::jsonb),
      'sale_items', coalesce((select jsonb_agg(to_jsonb(si)) from public.sale_items si where si.shop_id = v_shop.id), '[]'::jsonb),
      'purchases', coalesce((select jsonb_agg(to_jsonb(p)) from public.purchases p where p.shop_id = v_shop.id), '[]'::jsonb),
      'expenses', coalesce((select jsonb_agg(to_jsonb(e)) from public.expenses e where e.shop_id = v_shop.id), '[]'::jsonb),
      'collections', coalesce((select jsonb_agg(to_jsonb(c)) from public.collections c where c.shop_id = v_shop.id), '[]'::jsonb),
      'archived_at', now()
    ) into v_snap;
    insert into public.shop_archive(shop_id, snapshot) values (v_shop.id, v_snap);

    delete from public.sale_items where shop_id = v_shop.id;
    delete from public.sales where shop_id = v_shop.id;
    delete from public.sale_returns where shop_id = v_shop.id;
    delete from public.purchase_items where shop_id = v_shop.id;
    delete from public.purchases where shop_id = v_shop.id;
    delete from public.kits where shop_id = v_shop.id;
    delete from public.held_bills where shop_id = v_shop.id;
    delete from public.stock_movements where shop_id = v_shop.id;
    delete from public.expenses where shop_id = v_shop.id;
    delete from public.collections where shop_id = v_shop.id;
    delete from public.salary_payments where shop_id = v_shop.id;
    delete from public.attendance where shop_id = v_shop.id;
    delete from public.employees where shop_id = v_shop.id;
    delete from public.customers where shop_id = v_shop.id;
    delete from public.suppliers where shop_id = v_shop.id;
    delete from public.products where shop_id = v_shop.id;
    delete from public.categories where shop_id = v_shop.id;
    delete from public.payment_reminders where shop_id = v_shop.id;
    delete from public.activity_log where shop_id = v_shop.id;
    delete from public.shop_subscriptions where shop_id = v_shop.id;
    delete from auth.identities where user_id in (select id from public.profiles where shop_id = v_shop.id);
    delete from auth.users where id in (select id from public.profiles where shop_id = v_shop.id);
    delete from public.profiles where shop_id = v_shop.id;
    delete from public.shops where id = v_shop.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $function$;

/* ---------------------------------------------------------------------------
 * admin_archive_* — admin-only (is_platform_admin()) readers over the archive
 * so the panel can list / download snapshots without exposing the table.
 * ------------------------------------------------------------------------- */
create or replace function public.admin_archive_list()
returns table(shop_id uuid, shop_name text, archived_at timestamptz, sales bigint, products bigint)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_platform_admin() then raise exception 'Admin only'; end if;
  return query
  select a.shop_id,
    coalesce(a.snapshot->'shop'->>'name', 'Shop'),
    a.created_at,
    coalesce((select jsonb_array_length(case when jsonb_typeof(a.snapshot->'sales')='array' then a.snapshot->'sales' else '[]'::jsonb end)), 0)::bigint,
    coalesce((select jsonb_array_length(case when jsonb_typeof(a.snapshot->'products')='array' then a.snapshot->'products' else '[]'::jsonb end)), 0)::bigint
  from public.shop_archive a
  order by a.created_at desc;
end $function$;

create or replace function public.admin_archive_get(p_shop uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare v_out jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Admin only'; end if;
  select a.snapshot into v_out from public.shop_archive a where a.shop_id = p_shop order by a.created_at desc limit 1;
  return v_out;
end $function$;

grant execute on function public.create_sale(jsonb) to authenticated;
grant execute on function public.create_return(jsonb) to authenticated;
grant execute on function public.admin_archive_list() to anon, authenticated;
grant execute on function public.admin_archive_get(uuid) to anon, authenticated;