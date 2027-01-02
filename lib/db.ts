import { ADMIN_EMAIL, adminSupabase, supabase } from './supabase';
import type { Payment } from './types';
import type {
  ActivityLog,
  AdminShop,
  HeldBillRow,
  Attendance,
  Category,
  Collection,
  Customer,
  DailySale,
  Employee,
  Expense,
  Kit,
  Product,
  Rack,
  SaleReturn,
  Profile,
  PaymentReminder,
  Purchase,
  PurchaseItem,
  Role,
  Sale,
  SaleItem,
  SalaryPayment,
  Shop,
  ShopSubscription,
  StockMovement,
  Supplier,
  TopProduct,
} from './types';

function ok<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message || 'Request failed');
  return res.data as T;
}

function okVoid(res: { error: { message: string } | null }) {
  if (res.error) throw new Error(res.error.message || 'Request failed');
}

/* ----------------------------- auth ----------------------------- */

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(mapAuthError(error.message));
  return data;
}

export async function signUp(email: string, password: string, fullName: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });
  if (error) throw new Error(mapAuthError(error.message));
  return data;
}

export async function signOut() {
  await supabase.auth.signOut();
}

function mapAuthError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('invalid login')) return 'auth.wrongCredentials';
  if (m.includes('already registered') || m.includes('already been registered')) return 'auth.emailExists';
  if (m.includes('password')) return 'auth.needPassword';
  if (m.includes('email')) return 'auth.needEmail';
  return msg;
}

export async function getProfile(uid: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Profile | null;
}

export async function getShop(shopId: string): Promise<Shop | null> {
  const { data, error } = await supabase.from('shops').select('*').eq('id', shopId).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Shop | null;
}

export async function createShop(name: string, ownerName: string, phone: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_shop', {
    p_name: name,
    p_owner_name: ownerName,
    p_phone: phone || null,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function joinShop(code: string, name: string, phone: string) {
  const { data, error } = await supabase.rpc('join_shop', {
    p_code: code,
    p_name: name,
    p_phone: phone || null,
  });
  if (error) throw new Error(error.message);
  return data as { shop_id: string; role: Role };
}

export async function updateShop(shopId: string, patch: Partial<Shop>) {
  const { error } = await supabase.from('shops').update(patch).eq('id', shopId);
  okVoid({ error });
}

/* --------------------------- categories -------------------------- */

export async function listCategories(shopId: string): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('shop_id', shopId)
    .order('sort_order', { ascending: true })
    .order('name');
  if (error) throw new Error(error.message);
  return (data || []) as Category[];
}

export async function saveCategory(shopId: string, cat: Partial<Category> & { name: string }) {
  const payload = {
    shop_id: shopId,
    name: cat.name,
    name_hi: cat.name_hi || null,
    name_hinglish: cat.name_hinglish || null,
    color: cat.color || '#6366f1',
    sort_order: cat.sort_order ?? 0,
  };
  if (cat.id) {
    const { error } = await supabase.from('categories').update(payload).eq('id', cat.id);
    okVoid({ error });
  } else {
    const { error } = await supabase.from('categories').insert(payload);
    okVoid({ error });
  }
}

export async function deleteCategory(id: string) {
  const { error } = await supabase.from('categories').delete().eq('id', id);
  okVoid({ error });
}

/* ---------------------------- products --------------------------- */

/** PostgREST caps a single response at 1000 rows — page through everything. */
async function fetchAllRows<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const pageSize = 1000;
  const all: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const rows = (data || []) as T[];
    all.push(...rows);
    if (rows.length < pageSize) break;
  }
  return all;
}

export async function listProducts(shopId: string): Promise<Product[]> {
  return fetchAllRows<Product>((from, to) =>
    supabase.from('products').select('*').eq('shop_id', shopId).order('name').range(from, to)
  );
}

export async function listCustomers(shopId: string): Promise<Customer[]> {
  return fetchAllRows<Customer>((from, to) =>
    supabase.from('customers').select('*').eq('shop_id', shopId).order('name').range(from, to)
  );
}

/* --------------------------- held bills --------------------------- */
export async function listHeldBills(shopId: string): Promise<HeldBillRow[]> {
  return fetchAllRows<HeldBillRow>((from, to) =>
    supabase.from('held_bills').select('*').eq('shop_id', shopId).order('created_at', { ascending: false }).range(from, to)
  );
}
export async function saveHeldBill(shopId: string, label: string, payload: HeldBillRow['payload']) {
  const { error } = await supabase.from('held_bills').insert({ shop_id: shopId, label, payload });
  okVoid({ error });
}
export async function deleteHeldBill(id: string) {
  const { error } = await supabase.from('held_bills').delete().eq('id', id);
  okVoid({ error });
}

/* -------------------------- sales return -------------------------- */
export interface ReturnPayload {
  sale_id: string;
  refund_mode: 'cash' | 'credit' | 'exchange';
  note: string | null;
  items: { sale_item_id: string; qty: number }[];
}
export async function createReturn(payload: ReturnPayload) {
  const { data, error } = await supabase.rpc('create_return', { p_payload: payload });
  if (error) throw new Error(error.message);
  return data as { id: string; invoice_no: string; total: number; refund_mode: string };
}
export async function listReturns(shopId: string): Promise<SaleReturn[]> {
  return fetchAllRows<SaleReturn>((from, to) =>
    supabase.from('sale_returns').select('*').eq('shop_id', shopId).order('created_at', { ascending: false }).range(from, to)
  );
}

/* ------------------------------ racks ------------------------------ */

export async function listRacks(shopId: string): Promise<Rack[]> {
  const { data, error } = await supabase.from('racks').select('*').eq('shop_id', shopId).order('sort_order').order('code');
  if (error) throw new Error(error.message);
  return (data || []) as Rack[];
}

export async function saveRack(shopId: string, r: Partial<Rack> & { code: string }) {
  const payload = {
    shop_id: shopId,
    code: r.code.trim().toUpperCase(),
    name: r.name?.trim() || null,
    zone: r.zone?.trim() || null,
    sort_order: r.sort_order ?? 0,
    is_active: r.is_active ?? true,
  };
  if (r.id) {
    const { error } = await supabase.from('racks').update(payload).eq('id', r.id);
    okVoid({ error });
    return r.id;
  }
  const { data, error } = await supabase.from('racks').insert(payload).select('id').single();
  okVoid({ error });
  return (data as { id: string } | null)?.id ?? '';
}

export async function deleteRack(id: string) {
  const { error } = await supabase.from('racks').delete().eq('id', id);
  okVoid({ error });
}

/** put a product on a rack (null takes it off) */
export async function assignRack(productId: string, rackId: string | null) {
  const { error } = await supabase.from('products').update({ rack_id: rackId }).eq('id', productId);
  okVoid({ error });
}

/** one-tap photo backfill: only touches the image column */
export async function setProductImage(productId: string, url: string | null) {
  const { error } = await supabase.from('products').update({ image_url: url }).eq('id', productId);
  okVoid({ error });
}

/* ------------------------------ kits ------------------------------ */
export async function listKits(shopId: string): Promise<Kit[]> {
  const { data, error } = await supabase.from('kits').select('*').eq('shop_id', shopId).order('name');
  if (error) throw new Error(error.message);
  return (data || []) as Kit[];
}
export async function saveKit(shopId: string, k: Partial<Kit> & { name: string; price: number; items: { product_id: string; qty: number }[] }) {
  const payload = { shop_id: shopId, name: k.name, price: k.price, items: k.items, is_active: k.is_active ?? true };
  if (k.id) {
    const { error } = await supabase.from('kits').update(payload).eq('id', k.id);
    okVoid({ error });
  } else {
    const { error } = await supabase.from('kits').insert(payload);
    okVoid({ error });
  }
}
export async function deleteKit(id: string) {
  const { error } = await supabase.from('kits').delete().eq('id', id);
  okVoid({ error });
}

export async function saveProduct(shopId: string, p: Partial<Product> & { name: string }) {
  const payload = {
    shop_id: shopId,
    name: p.name,
    name_hi: p.name_hi || null,
    name_hinglish: p.name_hinglish || null,
    sku: p.sku || null,
    barcode: p.barcode || null,
    image_url: p.image_url || null,
    hsn: p.hsn || null,
    is_service: p.is_service ?? false,
    category_id: p.category_id || null,
    supplier_id: p.supplier_id || null,
    unit: p.unit || 'pcs',
    purchase_price: Number(p.purchase_price ?? 0),
    sale_price: Number(p.sale_price ?? 0),
    sale_price_r: Number(p.sale_price_r ?? p.sale_price ?? 0),
    sale_price_w: Number(p.sale_price_w ?? p.sale_price ?? 0),
    mrp: p.mrp == null || p.mrp === ('' as unknown) ? null : Number(p.mrp),
    gst_percent: Number(p.gst_percent ?? 0),
    min_stock: Number(p.min_stock ?? 5),
    is_active: p.is_active ?? true,
    ...(p.rack_id !== undefined ? { rack_id: p.rack_id } : {}),
  };
  if (p.id) {
    const { error } = await supabase.from('products').update(payload).eq('id', p.id);
    okVoid({ error });
    return p.id;
  }
  const { data, error } = await supabase
    .from('products')
    .insert({ ...payload, stock: Number(p.stock ?? 0) })
    .select('id')
    .single();
  okVoid({ error });
  return (data as { id: string } | null)?.id ?? '';
}

export async function deleteProduct(id: string) {
  const { error } = await supabase.from('products').delete().eq('id', id);
  okVoid({ error });
}

export async function adjustStock(productId: string, type: 'in' | 'out' | 'set', qty: number, note: string) {
  const { data, error } = await supabase.rpc('adjust_stock', {
    p_product: productId,
    p_type: type,
    p_qty: qty,
    p_note: note || null,
  });
  if (error) throw new Error(error.message);
  return Number(data);
}

export async function listMovements(shopId: string, limit = 200): Promise<StockMovement[]> {
  const { data, error } = await supabase
    .from('stock_movements')
    .select('*, product:products(name, name_hi, name_hinglish, sku)')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data || []) as unknown as StockMovement[];
}

/* --------------------------- suppliers --------------------------- */

export async function listSuppliers(shopId: string): Promise<Supplier[]> {
  const { data, error } = await supabase.from('suppliers').select('*').eq('shop_id', shopId).order('name');
  if (error) throw new Error(error.message);
  return (data || []) as Supplier[];
}

export async function saveSupplier(shopId: string, s: Partial<Supplier> & { name: string }) {
  const payload = {
    shop_id: shopId,
    name: s.name,
    phone: s.phone || null,
    address: s.address || null,
    gstin: s.gstin || null,
    upi_id: s.upi_id || null,
    upi_qr: s.upi_qr || null,
    notes: s.notes || null,
  };
  if (s.id) {
    const { error } = await supabase.from('suppliers').update(payload).eq('id', s.id);
    okVoid({ error });
  } else {
    const { error } = await supabase.from('suppliers').insert(payload);
    okVoid({ error });
  }
}

export async function deleteSupplier(id: string) {
  const { error } = await supabase.from('suppliers').delete().eq('id', id);
  okVoid({ error });
}

/* --------------------------- customers --------------------------- */


export async function saveCustomer(shopId: string, c: Partial<Customer> & { name: string }) {
  const payload = {
    shop_id: shopId,
    name: c.name,
    phone: c.phone || null,
    address: c.address || null,
    gstin: c.gstin || null,
    credit_limit: Number(c.credit_limit ?? 0),
    price_tier: c.price_tier || 'normal',
    notes: c.notes || null,
  };
  if (c.id) {
    const { error } = await supabase.from('customers').update(payload).eq('id', c.id);
    okVoid({ error });
  } else {
    const { error } = await supabase.from('customers').insert({ ...payload, balance: 0 });
    okVoid({ error });
  }
}

export async function deleteCustomer(id: string) {
  const { error } = await supabase.from('customers').delete().eq('id', id);
  okVoid({ error });
}

export async function recordCollection(
  partyType: 'customer' | 'supplier',
  partyId: string,
  amount: number,
  mode: string,
  note: string
) {
  const { error } = await supabase.rpc('record_collection', {
    p_party_type: partyType,
    p_party_id: partyId,
    p_amount: amount,
    p_mode: mode,
    p_note: note || null,
  });
  okVoid({ error });
}

export async function listCollections(shopId: string, limit = 200): Promise<Collection[]> {
  const { data, error } = await supabase
    .from('collections')
    .select('*')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data || []) as Collection[];
}

/* ----------------------------- sales ----------------------------- */

export interface SalePayload {
  customer_id: string | null;
  customer_name: string | null;
  discount: number;
  payment_mode: 'cash' | 'upi' | 'card' | 'credit';
  paid_amount: number;
  notes: string | null;
  price_tier?: string;
  payments?: Payment[] | null;
  items: { product_id: string; qty: number; unit_price: number; discount?: number; price_tier?: string }[];
}

export interface SaleResult {
  id: string;
  invoice_no: string;
  grand_total: number;
  due_amount: number;
  change_amount: number;
  profit: number;
  subtotal: number;
  discount: number;
  tax_total: number;
  paid_amount: number;
}

export async function createSale(payload: SalePayload): Promise<SaleResult> {
  const { data, error } = await supabase.rpc('create_sale', { p_payload: payload });
  if (error) throw new Error(error.message);
  return data as SaleResult;
}

export async function listSales(shopId: string, limit = 300): Promise<Sale[]> {
  const { data, error } = await supabase
    .from('sales')
    .select('*, cashier:profiles(full_name)')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data || []) as unknown as Sale[];
}

/**
 * All line items of a set of sales (chunked — a month of counter sales can be
 * several thousand rows). Used for HSN/GST summary and returns reporting.
 */
export async function listSaleItemsOfSales(saleIds: string[]): Promise<SaleItem[]> {
  if (!saleIds.length) return [];
  const out: SaleItem[] = [];
  const CHUNK = 200;
  for (let i = 0; i < saleIds.length; i += CHUNK) {
    const ids = saleIds.slice(i, i + CHUNK);
    const rows = await fetchAllRows<SaleItem>((from, to) =>
      supabase.from('sale_items').select('*').in('sale_id', ids).range(from, to)
    );
    out.push(...rows);
  }
  return out;
}

export async function getSaleItems(saleId: string): Promise<SaleItem[]> {
  const { data, error } = await supabase.from('sale_items').select('*').eq('sale_id', saleId).order('id');
  if (error) throw new Error(error.message);
  return (data || []) as SaleItem[];
}

export async function deleteSale(id: string) {
  const { error } = await supabase.from('sales').delete().eq('id', id);
  okVoid({ error });
}

/* --------------------------- purchases --------------------------- */

export interface PurchasePayload {
  supplier_id: string | null;
  bill_no: string | null;
  discount: number;
  paid_amount: number;
  payment_mode: string;
  status: 'received' | 'partial' | 'pending';
  notes: string | null;
  items: { product_id: string; qty: number; unit_cost: number }[];
}

export async function createPurchase(payload: PurchasePayload) {
  const { data, error } = await supabase.rpc('create_purchase', { p_payload: payload });
  if (error) throw new Error(error.message);
  return data as { id: string; grand_total: number; due_amount: number; status: string };
}

export async function listPurchases(shopId: string, limit = 200): Promise<Purchase[]> {
  const { data, error } = await supabase
    .from('purchases')
    .select('*, supplier:suppliers(name)')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data || []) as unknown as Purchase[];
}

export async function getPurchaseItems(purchaseId: string): Promise<PurchaseItem[]> {
  const { data, error } = await supabase.from('purchase_items').select('*').eq('purchase_id', purchaseId);
  if (error) throw new Error(error.message);
  return (data || []) as PurchaseItem[];
}

export async function deletePurchase(id: string) {
  const { error } = await supabase.from('purchases').delete().eq('id', id);
  okVoid({ error });
}

/* ---------------------------- expenses --------------------------- */

export async function listExpenses(shopId: string, limit = 300): Promise<Expense[]> {
  const { data, error } = await supabase
    .from('expenses')
    .select('*')
    .eq('shop_id', shopId)
    .order('expense_date', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data || []) as Expense[];
}

export async function addExpense(
  shopId: string,
  e: { category: string; description: string; amount: number; payment_mode: string; expense_date: string }
) {
  const { error } = await supabase.from('expenses').insert({ shop_id: shopId, ...e });
  okVoid({ error });
}

export async function deleteExpense(id: string) {
  const { error } = await supabase.from('expenses').delete().eq('id', id);
  okVoid({ error });
}

/* ----------------------------- team ------------------------------ */

export async function listProfiles(shopId: string): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('shop_id', shopId)
    .order('created_at');
  if (error) throw new Error(error.message);
  return (data || []) as Profile[];
}

export async function setStaffStatus(profileId: string, role: Role, active: boolean) {
  const { error } = await supabase.rpc('set_staff_status', {
    p_profile: profileId,
    p_role: role,
    p_active: active,
  });
  okVoid({ error });
}

export async function regenerateInviteCode(): Promise<string> {
  const { data, error } = await supabase.rpc('regenerate_invite_code');
  if (error) throw new Error(error.message);
  return data as string;
}

export async function listEmployees(shopId: string): Promise<Employee[]> {
  const { data, error } = await supabase.from('employees').select('*').eq('shop_id', shopId).order('name');
  if (error) throw new Error(error.message);
  return (data || []) as Employee[];
}

export async function saveEmployee(shopId: string, e: Partial<Employee> & { name: string }) {
  const payload = {
    shop_id: shopId,
    name: e.name,
    phone: e.phone || null,
    role: e.role || 'worker',
    designation: e.designation || null,
    salary: Number(e.salary ?? 0),
    join_date: e.join_date || new Date().toISOString().slice(0, 10),
    status: e.status || 'active',
    upi_id: e.upi_id || null,
    upi_qr: e.upi_qr || null,
    notes: e.notes || null,
  };
  if (e.id) {
    const { error } = await supabase.from('employees').update(payload).eq('id', e.id);
    okVoid({ error });
  } else {
    const { error } = await supabase.from('employees').insert(payload);
    okVoid({ error });
  }
}

export async function deleteEmployee(id: string) {
  const { error } = await supabase.from('employees').delete().eq('id', id);
  okVoid({ error });
}

export async function listAttendance(shopId: string, from: string, to: string): Promise<Attendance[]> {
  const { data, error } = await supabase
    .from('attendance')
    .select('*')
    .eq('shop_id', shopId)
    .gte('date', from)
    .lte('date', to);
  if (error) throw new Error(error.message);
  return (data || []) as Attendance[];
}

export async function markAttendance(
  shopId: string,
  employeeId: string,
  date: string,
  status: Attendance['status'],
  userId: string
) {
  const { error } = await supabase.from('attendance').upsert(
    { shop_id: shopId, employee_id: employeeId, date, status, marked_by: userId },
    { onConflict: 'employee_id,date' }
  );
  okVoid({ error });
}

export async function listSalaryPayments(shopId: string): Promise<SalaryPayment[]> {
  const { data, error } = await supabase
    .from('salary_payments')
    .select('*, employee:employees(name)')
    .eq('shop_id', shopId)
    .order('paid_date', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []) as unknown as SalaryPayment[];
}

export async function addSalaryPayment(
  shopId: string,
  p: { employee_id: string; month: string; amount: number; paid_date: string; mode: string; note?: string },
  userId: string
) {
  const { error } = await supabase
    .from('salary_payments')
    .insert({ shop_id: shopId, ...p, created_by: userId });
  okVoid({ error });
}

/* ---------------------------- reports ---------------------------- */

export async function dailySales(from: string, to: string): Promise<DailySale[]> {
  const { data, error } = await supabase.rpc('daily_sales', { p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  return (data || []) as DailySale[];
}

export async function topProducts(from: string, to: string, limit = 8): Promise<TopProduct[]> {
  const { data, error } = await supabase.rpc('top_products', { p_from: from, p_to: to, p_limit: limit });
  if (error) throw new Error(error.message);
  return (data || []) as TopProduct[];
}

export async function listActivity(shopId: string, limit = 60): Promise<ActivityLog[]> {
  const { data, error } = await supabase
    .from('activity_log')
    .select('*')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data || []) as ActivityLog[];
}

/* ----------------------------- backup ---------------------------- */

export async function backupAll(shopId: string) {
  const [shop, products, categories, customers, suppliers, sales, purchases, expenses, employees, collections] =
    await Promise.all([
      getShop(shopId),
      listProducts(shopId),
      listCategories(shopId),
      listCustomers(shopId),
      listSuppliers(shopId),
      listSales(shopId, 2000),
      listPurchases(shopId, 1000),
      listExpenses(shopId, 2000),
      listEmployees(shopId),
      listCollections(shopId, 1000),
    ]);
  return {
    exported_at: new Date().toISOString(),
    app: 'KalamKosh Stationery Business OS',
    shop,
    categories,
    products,
    customers,
    suppliers,
    sales,
    purchases,
    expenses,
    employees,
    collections,
  };
}
/* ------------------------ subscription / lock ------------------------ */

export async function mySubscription(): Promise<ShopSubscription | null> {
  const { data, error } = await supabase.rpc('my_subscription');
  if (error) return null;
  return (data as ShopSubscription | null) ?? null;
}

export async function resetDemoData(): Promise<{ ok: boolean; products: number; sales: number }> {
  const { data, error } = await supabase.rpc('reset_demo_data');
  if (error) throw new Error(error.message);
  return data as { ok: boolean; products: number; sales: number };
}

/* ------------------------------ admin ------------------------------- */

export async function adminSignIn(password: string) {
  const { data, error } = await adminSupabase.auth.signInWithPassword({ email: ADMIN_EMAIL, password });
  if (error) throw new Error('auth.wrongCredentials');
  return data;
}

export async function adminSession() {
  const { data } = await adminSupabase.auth.getSession();
  return data.session;
}

export async function adminSignOut() {
  await adminSupabase.auth.signOut();
}

export async function adminListShops(): Promise<AdminShop[]> {
  const { data, error } = await adminSupabase.rpc('admin_list_shops');
  if (error) throw new Error(error.message);
  return (data || []) as AdminShop[];
}

export async function adminSetSubscription(shopId: string, months: number, amount: number, status: 'active' | 'suspended') {
  const { data, error } = await adminSupabase.rpc('admin_set_subscription', {
    p_shop: shopId,
    p_months: months,
    p_amount: amount,
    p_status: status,
  });
  if (error) throw new Error(error.message);
  return data as { ok: boolean };
}

export async function adminGeneratePassword(shopId: string, password: string) {
  const { data, error } = await adminSupabase.rpc('admin_generate_owner_password', {
    p_shop: shopId,
    p_password: password,
  });
  if (error) throw new Error(error.message);
  return data as { ok: boolean; error?: string };
}

export async function adminSendReminder(shopId: string, channel: string, message: string) {
  const { data, error } = await adminSupabase.rpc('admin_send_reminder', {
    p_shop: shopId,
    p_channel: channel,
    p_message: message,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function adminPurge(): Promise<number> {
  const { data, error } = await adminSupabase.rpc('admin_purge_expired');
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export interface ArchiveRow {
  shop_id: string;
  shop_name: string;
  archived_at: string;
  sales: number;
  products: number;
}

/** Shops already deleted after the 90-day grace — their data stays downloadable. */
export async function adminArchiveList(): Promise<ArchiveRow[]> {
  const { data, error } = await adminSupabase.rpc('admin_archive_list');
  if (error) throw new Error(error.message);
  return (data || []) as ArchiveRow[];
}

export async function adminArchiveGet(shopId: string): Promise<unknown> {
  const { data, error } = await adminSupabase.rpc('admin_archive_get', { p_shop: shopId });
  if (error) throw new Error(error.message);
  return data;
}

export async function listReminders(limit = 50): Promise<PaymentReminder[]> {
  const { data, error } = await adminSupabase
    .from('payment_reminders')
    .select('*, shop:shops(name)')
    .order('sent_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data || []) as unknown as PaymentReminder[];
}
