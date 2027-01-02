# KalamKosh · Stationery Business OS

A complete, production-style management app for a stationery shop — billing counter, live stock,
purchases, customer *udhaar* (credit) ledger, staff accounts with attendance & salary, expenses,
reports, and a trilingual interface (**English · हिन्दी · Hinglish**) with an animated logo intro.

Built with **Next.js 15 (App Router) + React 19 + Tailwind CSS 4 + Supabase** (Auth, Postgres, RLS).

---

## ✨ What's inside

| Area | What you can do |
| --- | --- |
| **Animated splash** | SVG logo stroke-draw + floating stationery + tagline cycling through all 3 languages, skippable, replayable from Settings |
| **Billing / POS** | Tap-to-add product grid, search by name/SKU/barcode, category chips, cart with qty steppers, bill discount, GST-inclusive totals, Cash / UPI / Card / Credit (udhaar), quick-cash buttons, change & due, hold/resume bills, printable tax invoice |
| **Stock & products** | Products with English + हिन्दी + Hinglish names, SKU/barcode, category, unit, purchase/sale/MRP, GST %, min-stock; stock-in / stock-out / set-exact adjustments with a full movement ledger; categories with colours; low-stock & out-of-stock filters |
| **Purchases & suppliers** | Supplier bills that automatically add stock and update latest purchase cost, partial/pending payments, supplier payables and "pay supplier" |
| **Customers & udhaar** | Credit limits, running balance, collect payments, per-customer ledger (bills + collections) |
| **Staff & team** | Owner/manager/cashier/worker accounts, 6-letter shop invite code for staff self-signup, role promotion & activation, employees, daily attendance (present/absent/half/leave), monthly salary payments |
| **Expenses** | Categorised expenses (rent, salary, electricity, transport, packaging, maintenance, other) with month filters |
| **Reports** | Week / month / 30-day / custom range: revenue, profit, margin, avg bill, discounts, expenses, net; daily sales chart, top products, payment-mode split, stock valuation; CSV exports (sales, products, stock) |
| **Settings** | Shop profile (name, GSTIN, invoice prefix/footer, low-stock level), language switch, invite code, JSON backup, activity log, replay intro |

## 🆕 Counter features (latest pass)

| Area | What you get |
| --- | --- |
| **Services** | Photocopy / print / lamination / binding as products flagged *service* — billable, GST-able, never touches stock |
| **Kits & book sets** | "Class 5 set" style bundles — one tap adds every product, kit price split across lines |
| **Returns & exchange** | Sales → *Return*: pick items + qty, refund in cash / adjust udhaar / exchange; stock goes back, over-return is blocked server-side |
| **Quotation** | POS prints a rate quotation (no invoice number, no stock movement) |
| **Scan → product** | Scan any barcode and the app identifies it (Open Food Facts / Open Products Facts / GS1 prefix via `/api/lookup`), pre-fills name (English + हिन्दी + Hinglish), brand, pack size, photo, HSN, GST and unit; one tap saves it as a product. Works in POS, Inventory and while entering a supplier's purchase. **Auto-filled boxes are highlighted amber with an `AUTO` chip and stay fully editable** (the highlight clears as soon as you type); prices are never auto-filled. Whatever you confirm is cached per shop (`scan_cache`), so the next scan is instant and works offline |
| **HSN & GST** | HSN per product, HSN-wise GST summary, GSTR-1 CSV export, "missing HSN" warning |
| **Offline billing** | PWA (manifest + service worker); bills queued in `localStorage` when the network drops and replayed automatically on reconnect |
| **Counter UX** | Continuous camera scanning, USB barcode + Enter in search, grid/list view, held bills persisted in Postgres, negative stock allowed, ₹100/200/500 note buttons, UPI QR on the bill, keyboard shortcuts (`F2` search, `Ctrl+Enter` complete) |
| **Customers** | WhatsApp udhaar reminder (pre-filled message), credit-limit over-limit warning at the counter |
| **Reports** | Season reorder list (30-day cover), dead stock (60+ days unsold), HSN/GST summary |
| **Settings** | UPI ID, receipt paper size (58 mm / 80 mm / A4), *sale ke baad bill auto-print* toggle |
| **Scanning & printing (hardened)** | Camera scanner: big responsive scan box, all symbologies (EAN-13/8, UPC-A/E, Code-128/39/93, ITF, Codabar, QR, DataMatrix), `BarcodeDetector` fast path, plain-language camera errors (permission / no camera / busy), **type-the-code fallback** and **scan-from-photo**; USB scanners now work even when the cursor isn't in the search box (a fast keystroke burst + Enter is treated as a scan); lookups time out after 6 s instead of spinning forever. Bills print through a hidden iframe in the page (no popups, works in in-app browsers), a new tab is only the fallback, and the app's print CSS now removes everything but the bill (`display:none`, not `visibility:hidden`) so Ctrl+P no longer prints a blank page |
| **Rack management** | New **Racks** page: racks/shelves with a code (A1, B2, Counter…), name and zone; tap products to **Assign** them to a rack or **Remove** them; scan a product's barcode to assign/remove instantly; rack chip shows how many products sit on it; *Print all rack labels* prints a Code-128 label per shelf; **Edit layout** renames/deletes racks (products just come off the shelf); **Export CSV / Import CSV** bulk-assign (`barcode,sku,name,rack_code` — export, edit in Excel, import back); rack code prefix (`[A1]`) on every POS product card and Inventory row so you know where to look |
| **Product photos** | *Fetch product photos* in Inventory looks up every product that has a barcode but no photo (4 at a time, progress on the button) and saves the image URL; POS quick-add and Inventory's scan dialog also auto-fill the photo, HSN, GST, category and all three names when a barcode is scanned |

## 👥 Roles (enforced by Postgres Row Level Security)

| Role | Can do |
| --- | --- |
| **Owner** | Everything, incl. shop settings, staff roles, invite code |
| **Manager** | Everything except owner-only settings / staff-role management |
| **Cashier** | Billing, customers, collections, add/edit products, read stock |
| **Worker** | View dashboard/stock/customers, adjust stock — cannot bill or see money reports |

Every table is protected by RLS keyed to `auth.uid()` → `profiles.shop_id` + `profiles.role`, so a user
can only ever touch their own shop, and only what their role allows. Role changes go through a
`SECURITY DEFINER` RPC guarded by a trigger that blocks self-escalation.

## 🗣 Languages

`English`, `हिन्दी` (Devanagari) and `Hinglish` (Roman Hindi) — every label, button, report and even
product/category names switch instantly. Choice is remembered in `localStorage`; default is Hinglish
(or Hindi if the browser language is Hindi). Switch from the top bar, the sign-in screen or Settings.

## 🚀 Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
```

The Supabase URL + anon key are baked in as defaults in `lib/supabase.ts` (override with
`NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`). The anon key is public by design —
all security lives in RLS.

### Demo accounts (shop: *Sharma Stationery*, invite code `KALAM1`)

Four role accounts — owner, manager, cashier, worker (`@kalamkosh.in`) — live in their own demo
shop with sample data. **Credentials are intentionally not written down in this repo**: the sign-in
screen has one-tap demo cards that fill and sign in for you, and the password lives only in Supabase
Auth. Never share a real password in code or docs — rotate it instead.

You can also create a brand-new shop
(*New shop* tab) — it is seeded with 8 categories and 35 realistic stationery products — or join an
existing shop as staff with the owner's 6-letter invite code (*Staff join* tab).

## 🗄 Database (Supabase project `pxcwyyrigbxqbakqqnkz`)

**Tables:** `shops`, `profiles`, `categories`, `products`, `suppliers`, `customers`, `stock_movements`,
`sales`, `sale_items`, `purchases`, `purchase_items`, `expenses`, `employees`, `attendance`,
`salary_payments`, `collections`, `activity_log` — all RLS-enabled, all scoped by `shop_id`.

**RPCs (all `SECURITY DEFINER`, role-checked):**

| RPC | Purpose |
| --- | --- |
| `create_shop(name, owner, phone)` | Owner signup → creates shop + invite code + seeds categories/products/suppliers/customers/employees |
| `join_shop(code, name, phone)` | Staff signup with invite code → joins as `worker`, creates employee row |
| `adjust_stock(product, type, qty, note)` | Stock in/out/set with movement ledger + activity log |
| `create_sale(payload jsonb)` | Atomic billing: writes sale + items, deducts stock (services skipped, stock may go negative), split payments, per-line tier, udhaar, profit/GST |
| `create_return(payload jsonb)` | Return/exchange: qty-vs-sold check, restock `return` movement, cash/credit/exchange refund |
| `create_purchase(payload jsonb)` | Atomic purchase: adds stock, updates latest cost, tracks supplier payable |
| `record_collection(party_type, party, amount, mode, note)` | Customer receipt / supplier payment, adjusts balance |
| `regenerate_invite_code()` | Owner-only invite code rotation |
| `set_staff_status(profile, role, active)` | Owner-only role/activation change, syncs employee row |
| `daily_sales(from, to)` / `top_products(from, to, limit)` | Report aggregates |

**Later tables:** `held_bills`, `sale_returns`, `kits`, `scan_cache`, `racks` (code/name/zone per shelf,
unique per shop), `shop_archive` (service-role only). `products.rack_id` points at `racks.id`
(`ON DELETE SET NULL`), so deleting a rack never deletes a product.

**Migrations live in `supabase/migrations/`** — `001_counter_upgrades.sql` (columns, tables, RLS)
and `002_rpc_rules.sql` (`create_sale`, `create_return`, `purge_expired_shops_internal`,
`admin_archive_*`), `003_scan_cache.sql` (the "remember what this code is" table) and
`004_racks.sql` (`racks` table + `products.rack_id` + 4 RLS policies). All are
idempotent and mirror exactly what is applied on the live project.

**Invoices** are numbered `<prefix>-YYMMDD-<seq>` from a shared sequence; prices are GST-inclusive
and tax is extracted per line (`line × gst / (100 + gst)`).

## ☁️ Deploy to Vercel

1. Import this repo in Vercel (framework preset: **Next.js**, build `next build`).
2. (Optional) set env vars `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` — the app
   already works with the defaults.
3. Deploy. Auth is password-based and client-side, so no redirect URLs are required.

## 📁 Project layout

```
app/
  api/lookup/        server route: barcode → product details (Open Food Facts,
                     Open Products Facts, GS1 country prefix, optional UPCitemdb)
                     cached at the edge for a day
  layout.tsx, globals.css, page, icon
components/
  App.tsx            boot → splash → auth → app state machine
  AppShell.tsx       sidebar / topbar / role-aware navigation
  Splash.tsx         animated logo intro
  AuthScreen.tsx     sign in · new shop · staff join (+ demo accounts)
  Receipt.tsx        printable tax invoice (body-level print portal)
  Scanner.tsx        continuous camera barcode/QR scanner (html5-qrcode)
  Pwa.tsx            install/offline banner (manifest + service worker)
  Logo.tsx           SVG brand mark + wordmark
  ui.tsx             buttons, cards, inputs, modal, tabs, badges…
  pages/             Dashboard, Pos, Inventory, Purchases, Customers,
                     Team, Expenses, Reports, Sales, Settings
lib/
  supabase.ts        client (env-overridable defaults)
  db.ts              typed data-access layer (every query + RPC)
  i18n.tsx           EN / हिन्दी / Hinglish dictionaries + provider
  app-context.tsx    roles → permissions, toasts, shop patch/refresh
  types.ts, format.ts
```
## 🔐 Admin panel (`/yug@admin`)

Platform-owner panel, password protected (separate Supabase session, so it never signs the shop user out).

- Every shop with owner, plan (months), period, days left, sales, bills, products, staff
- **Activate / extend** with a chosen duration (1 / 3 / 6 / 12 months) — an active shop's period extends from its current end date
- **Deactivate** a shop → its users see a "Subscription inactive" screen with the recharge UPI ID
- **Owner password** generator (fresh random password for that shop's owner)
- **Payment reminders** carrying our UPI ID (`8859985492@fam`) — one-click WhatsApp / copy, logged per shop
- **90-day data safety**: an expired shop's data is kept 90 days, then deleted automatically (a sweep runs on every admin page load, plus a manual *Purge now*). Before anything is deleted a JSON snapshot is written to `shop_archive`, and the panel warns you in advance how many shops are inside the last 30 days of grace
- **Archive download**: every deleted shop's full snapshot (products, customers, sales, purchases, expenses) stays downloadable from the panel — "deleted" never means "gone forever"
- The panel uses its own Supabase session, and the admin password is a strong one stored only in Supabase Auth (never in the repo)

New shops created from *Create my shop* start **empty** (no demo data) and get **1 month automatically**. The demo shop (`owner@kalamkosh.in`) keeps its sample data and stays active.

## 💳 UPI payments (suppliers & staff)

Suppliers and employees can store a **UPI ID** and/or a **UPI QR photo** in their form. When you pay a supplier or a salary and pick the **UPI** mode, the QR appears (uploaded image, or generated from the UPI ID) with a **Pay with UPI app** button that opens any UPI app on that exact QR / UPI ID.
