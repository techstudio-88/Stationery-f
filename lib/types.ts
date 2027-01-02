export type Role = 'owner' | 'manager' | 'cashier' | 'worker';
export type Lang = 'en' | 'hi' | 'hinglish';

export interface Shop {
  id: string;
  name: string;
  owner_name: string | null;
  phone: string | null;
  address: string | null;
  gstin: string | null;
  invoice_prefix: string;
  invoice_footer: string;
  upi_id: string | null;
  low_stock_threshold: number;
  receipt_paper: '58mm' | '80mm' | 'a4';
  invite_code: string;
  created_at: string;
}

export interface Profile {
  id: string;
  shop_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: Role;
  is_active: boolean;
  created_at: string;
}

export interface Category {
  id: string;
  shop_id: string;
  name: string;
  name_hi: string | null;
  name_hinglish: string | null;
  color: string;
  sort_order: number;
}

export interface Supplier {
  id: string;
  shop_id: string;
  name: string;
  phone: string | null;
  address: string | null;
  gstin: string | null;
  balance: number;
  upi_id: string | null;
  upi_qr: string | null;
  notes: string | null;
  created_at: string;
}

export type PriceTier = 'normal' | 'retail' | 'wholesale';

export interface Payment {
  mode: 'cash' | 'upi' | 'card';
  amount: number;
}

export interface Rack {
  id: string;
  shop_id: string;
  code: string;
  name: string | null;
  zone: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface Product {
  id: string;
  shop_id: string;
  name: string;
  name_hi: string | null;
  name_hinglish: string | null;
  sku: string | null;
  barcode: string | null;
  image_url: string | null;
  hsn: string | null;
  is_service: boolean;
  rack_id: string | null;
  category_id: string | null;
  supplier_id: string | null;
  unit: string;
  purchase_price: number;
  /** normal / counter rate */
  sale_price: number;
  /** retail (small shop) rate */
  sale_price_r: number;
  /** wholesale (bulk) rate */
  sale_price_w: number;
  mrp: number | null;
  gst_percent: number;
  stock: number;
  min_stock: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  shop_id: string;
  name: string;
  phone: string | null;
  address: string | null;
  gstin: string | null;
  credit_limit: number;
  balance: number;
  price_tier: PriceTier;
  notes: string | null;
  created_at: string;
}

export interface StockMovement {
  id: string;
  shop_id: string;
  product_id: string;
  type: 'purchase' | 'sale' | 'adjust_in' | 'adjust_out' | 'opening' | 'return';
  qty: number;
  stock_after: number;
  note: string | null;
  reference_id: string | null;
  created_by: string | null;
  created_at: string;
  product?: { name: string; name_hi: string | null; name_hinglish: string | null; sku: string | null };
}

export interface Sale {
  id: string;
  shop_id: string;
  invoice_no: string;
  customer_id: string | null;
  customer_name: string | null;
  subtotal: number;
  discount: number;
  tax_total: number;
  grand_total: number;
  paid_amount: number;
  due_amount: number;
  payment_mode: 'cash' | 'upi' | 'card' | 'credit';
  change_amount: number;
  profit: number;
  price_tier?: string | null;
  payments?: Payment[] | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  items?: SaleItem[];
  cashier?: { full_name: string } | null;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  shop_id: string;
  product_id: string | null;
  name: string;
  name_hi: string | null;
  name_hinglish: string | null;
  qty: number;
  unit: string | null;
  unit_price: number;
  discount: number;
  gst_percent: number;
  tax_amount: number;
  cost_price: number;
  line_total: number;
  price_tier?: string | null;
}

export interface Purchase {
  id: string;
  shop_id: string;
  supplier_id: string | null;
  bill_no: string | null;
  subtotal: number;
  discount: number;
  grand_total: number;
  paid_amount: number;
  due_amount: number;
  payment_mode: string;
  status: 'received' | 'partial' | 'pending';
  notes: string | null;
  created_by: string | null;
  created_at: string;
  supplier?: { name: string } | null;
  items?: PurchaseItem[];
}

export interface PurchaseItem {
  id: string;
  purchase_id: string;
  shop_id: string;
  product_id: string | null;
  name: string;
  qty: number;
  unit: string | null;
  unit_cost: number;
  line_total: number;
}

export interface Expense {
  id: string;
  shop_id: string;
  category: string;
  description: string;
  amount: number;
  payment_mode: string;
  expense_date: string;
  created_by: string | null;
  created_at: string;
}

export interface Employee {
  id: string;
  shop_id: string;
  profile_id: string | null;
  name: string;
  phone: string | null;
  role: string;
  designation: string | null;
  salary: number;
  join_date: string;
  status: 'active' | 'inactive';
  upi_id: string | null;
  upi_qr: string | null;
  notes: string | null;
  created_at: string;
}

export interface Attendance {
  id: string;
  shop_id: string;
  employee_id: string;
  date: string;
  status: 'present' | 'absent' | 'half_day' | 'leave';
  note: string | null;
}

export interface SalaryPayment {
  id: string;
  shop_id: string;
  employee_id: string;
  month: string;
  amount: number;
  paid_date: string;
  mode: string;
  note: string | null;
  created_at: string;
  employee?: { name: string } | null;
}

export interface Collection {
  id: string;
  shop_id: string;
  party_type: 'customer' | 'supplier';
  party_id: string;
  party_name: string | null;
  amount: number;
  mode: string;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  shop_id: string;
  user_id: string | null;
  user_name: string | null;
  action: string;
  entity: string | null;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface DailySale {
  day: string;
  invoices: number;
  revenue: number;
  profit: number;
  discount: number;
}

export interface TopProduct {
  product_id: string | null;
  name: string;
  name_hi: string | null;
  name_hinglish: string | null;
  qty: number;
  revenue: number;
  profit: number;
}
/* ------------------------- platform / admin ------------------------- */

export interface HeldBillRow {
  id: string;
  label: string;
  payload: {
    cart: { product_id: string; qty: number; unit_price: number; tier: string }[];
    customer_id: string | null;
    discount: string;
    disc_type: 'flat' | 'pct';
    mode: string;
    tier: string;
    notes: string;
  };
  created_at: string;
}

export interface SaleReturn {
  id: string;
  sale_id: string;
  invoice_no: string;
  total: number;
  refund_mode: 'cash' | 'credit' | 'exchange';
  note: string | null;
  created_at: string;
}

export interface Kit {
  id: string;
  shop_id: string;
  name: string;
  price: number;
  items: { product_id: string; qty: number }[];
  is_active: boolean;
}

export interface ShopSubscription {
  shop_id: string;
  plan_months: number;
  starts_at: string | null;
  ends_at: string | null;
  status: 'active' | 'suspended' | 'expired';
  amount: number;
  upi_id: string;
  days_left: number | null;
  grace_days_left: number | null;
  last_reminder_at: string | null;
  missing?: boolean;
}

export interface AdminShop {
  shop_id: string;
  shop_name: string;
  owner_name: string;
  owner_email: string;
  owner_phone: string;
  plan_months: number;
  starts_at: string;
  ends_at: string;
  status: 'active' | 'suspended' | 'expired';
  amount: number;
  upi_id: string;
  days_left: number;
  grace_days_left: number;
  revenue: number;
  sales_count: number;
  products_count: number;
  staff_count: number;
  last_sale_at: string | null;
  created_at: string;
  last_reminder_at: string | null;
}

export interface ArchiveRow {
  shop_id: string;
  shop_name: string;
  archived_at: string;
  sales: number;
  products: number;
}

export interface PaymentReminder {
  id: string;
  shop_id: string;
  channel: string;
  message: string;
  sent_by: string | null;
  sent_at: string;
  shop?: { name: string } | null;
}
