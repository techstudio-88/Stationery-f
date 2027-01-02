'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Banknote,
  Boxes,
  Camera,
  ChevronDown,
  CreditCard,
  FileText,
  HandCoins,
  LayoutGrid,
  List as ListIcon,
  Minus,
  PackagePlus,
  PauseCircle,
  PlayCircle,
  Plus,
  QrCode,
  Search,
  Scissors,
  ShoppingCart,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, cn } from '../ui';
import { ReceiptModal } from '../Receipt';
import dynamic from 'next/dynamic';

/** camera scanner + "what is this code?" — loaded on demand, never blocks the counter */
const Scanner = dynamic(() => import('../Scanner'), { ssr: false });
const ScanDetect = dynamic(() => import('../ScanDetect'), { ssr: false });
import { ImageUpload } from '../ImageUpload';
import { useApp } from '../../lib/app-context';
import { useI18n, type TKey } from '../../lib/i18n';
import {
  createSale,
  deleteHeldBill,
  getSaleItems,
  listCategories,
  listCustomers,
  listHeldBills,
  listKits,
  listProducts,
  listRacks,
  saveHeldBill,
  saveProduct,
} from '../../lib/db';
import { inr, num } from '../../lib/format';
import { upiUri } from '../UpiPay';
import { lookupCode } from '../../lib/lookup';
import { namesFromLatin } from '../../lib/translit';
import { getAutoPrint, printReceiptHtml, quotationHtml, receiptLabels } from '../../lib/receipt-print';
import type { Category, Customer, HeldBillRow, Kit, Payment, PriceTier, Product, Rack, Sale, SaleItem } from '../../lib/types';

/* offline sale queue: bills are kept on the phone and replayed when the net returns */
const QUEUE_KEY = 'kk_sale_queue';
type QueuedSale = { payload: unknown; at: string };
function readQueue(): QueuedSale[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]') as QueuedSale[];
  } catch {
    return [];
  }
}
function pushQueue(payload: unknown) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify([...readQueue(), { payload, at: new Date().toISOString() }]));
  } catch {
    /* storage full / blocked */
  }
}

interface CartLine {
  product: Product;
  qty: number;
  /** rate actually charged for this line (defaults to the active price list) */
  unit_price: number;
  /** which list the rate came from */
  tier: PriceTier;
}

type PayMode = 'cash' | 'upi' | 'card' | 'credit';

export default function Pos() {
  const { t, tp, lang } = useI18n();
  const { shop, profile, toast } = useApp();

  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);

  const [search, setSearch] = useState('');
  const [catId, setCatId] = useState('all');

  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState('');
  /** the selected customer, resolved once so the credit-limit warning can use it */
  const selCustomer = customers.find((c) => c.id === customerId) || null;
  const [discount, setDiscount] = useState('0');
  const [paid, setPaid] = useState('');
  const [mode, setMode] = useState<PayMode>('cash');
  const [notes, setNotes] = useState('');
  const [tier, setTier] = useState<PriceTier>('normal');
  const [discType, setDiscType] = useState<'flat' | 'pct'>('flat');
  const [split, setSplit] = useState(false);
  const [splits, setSplits] = useState<{ mode: 'cash' | 'upi' | 'card'; amount: string }[]>([
    { mode: 'cash', amount: '' },
  ]);
  const [held, setHeld] = useState<HeldBillRow[]>([]);
  const [heldOpen, setHeldOpen] = useState(false);
  const [kits, setKits] = useState<Kit[]>([]);
  const [racks, setRacks] = useState<Rack[]>([]);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [upiQr, setUpiQr] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{ sale: Sale; items: SaleItem[] } | null>(null);

  /** a scanned code we don't know yet — resolve it, then save + add to the bill */
  const [detectCode, setDetectCode] = useState('');
  const [detectOpen, setDetectOpen] = useState(false);
  /** which quick-add boxes were filled by a scan (amber highlight, editable) */
  const [quickAuto, setQuickAuto] = useState<Record<string, boolean>>({});
  const quickAutoCls = (f: string) => (quickAuto[f] ? 'bg-amber-50 ring-2 ring-amber-300 focus:ring-amber-400' : '');
  const quickClear = (f: string) => setQuickAuto((a) => (a[f] ? { ...a, [f]: false } : a));
  const quickChip = (f: string) =>
    quickAuto[f] ? (
      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-black tracking-wide text-amber-700 uppercase">auto</span>
    ) : null;
  /** scan while the quick-add form is open: fill what we can, leave prices alone */
  const scanQuickAdd = async (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    const out = await lookupCode(shop.id, clean);
    const patch: Partial<typeof emptyQuick> = { barcode: clean };
    const flags: Record<string, boolean> = { barcode: true };
    if (out.name) {
      const names = namesFromLatin(out.name, out.name_hi);
      if (!quick.name.trim()) {
        patch.name = names.name;
        flags.name = true;
      }
      if (!quick.name_hi.trim() && names.name_hi) {
        patch.name_hi = names.name_hi;
        flags.name_hi = true;
      }
      if (!quick.name_hinglish.trim() && names.name_hinglish) {
        patch.name_hinglish = names.name_hinglish;
        flags.name_hinglish = true;
      }
      if (!quick.image_url && out.image) {
        patch.image_url = out.image;
        flags.image_url = true;
      }
      if (!quick.hsn.trim() && out.hsn) {
        patch.hsn = out.hsn;
        flags.hsn = true;
      }
      if (out.gst_percent != null) {
        patch.gst_percent = String(out.gst_percent);
        flags.gst_percent = true;
      }
      if (!quick.category_id && out.category) {
        const hit = categories.find((c) => c.name.toLowerCase() === String(out.category).toLowerCase());
        if (hit) {
          patch.category_id = hit.id;
          flags.category_id = true;
        }
      }
    }
    setQuick((q) => ({ ...q, ...patch }));
    setQuickAuto(flags);
    toast(out.found && out.name ? `${t('det.detected')} · ${out.name}` : t('det.notFound'), 'info');
  };

  // camera scanner + quick add product
  const [cartOpen, setCartOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quick, setQuick] = useState({
    name: '',
    name_hi: '',
    name_hinglish: '',
    sale_price: '',
    sale_price_r: '',
    sale_price_w: '',
    purchase_price: '',
    gst_percent: '18',
    hsn: '',
    is_service: false,
    stock: '1',
    unit: 'pcs',
    category_id: '',
    rack_id: '',
    barcode: '',
    image_url: '',
  });
  const emptyQuick = {
    name: '',
    name_hi: '',
    name_hinglish: '',
    sale_price: '',
    sale_price_r: '',
    sale_price_w: '',
    purchase_price: '',
    gst_percent: '18',
    hsn: '',
    is_service: false,
    stock: '1',
    unit: 'pcs',
    category_id: '',
    rack_id: '',
    barcode: '',
    image_url: '',
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, c, cu, k, hb, rk] = await Promise.all([
        listProducts(shop.id),
        listCategories(shop.id),
        listCustomers(shop.id),
        listKits(shop.id),
        listHeldBills(shop.id),
        listRacks(shop.id).catch(() => [] as Rack[]),
      ]);
      setProducts(p);
      setCategories(c);
      setCustomers(cu);
      setKits(k);
      setHeld(hb);
      setRacks(rk);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [shop.id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  /* keep the page behind the cart sheet from scrolling */
  useEffect(() => {
    if (!cartOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [cartOpen]);

  const services = useMemo(() => products.filter((p) => p.is_service), [products]);
  const rackMap = useMemo(() => new Map(racks.map((r) => [r.id, r.code])), [racks]);
  const rackCode = (p: Product) => (p.rack_id ? `[${rackMap.get(p.rack_id) || '—'}] ` : '');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.is_active) return false;
      if (catId !== 'all' && p.category_id !== catId) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.name_hi || '').toLowerCase().includes(q) ||
        (p.name_hinglish || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, catId]);

  /* --------------------- price lists (normal / retail / wholesale) --- */
  const priceOf = useCallback(
    (p: Product, tl: PriceTier) =>
      tl === 'wholesale' ? Number(p.sale_price_w) : tl === 'retail' ? Number(p.sale_price_r) : Number(p.sale_price),
    []
  );

  /* ----------------------------- totals ----------------------------- */
  const subtotal = cart.reduce((s, l) => s + l.qty * Number(l.unit_price), 0);
  const discInput = Math.max(Number(discount) || 0, 0);
  const disc =
    discType === 'pct'
      ? Math.min(Math.round((subtotal * Math.min(discInput, 100)) / 100), subtotal)
      : Math.min(discInput, subtotal);
  const grand = Math.max(subtotal - disc, 0);
  const taxIncluded = useMemo(() => {
    const raw = cart.reduce((s, l) => {
      const lt = l.qty * Number(l.unit_price);
      const g = Number(l.product.gst_percent);
      return s + (lt * g) / (100 + g);
    }, 0);
    return subtotal > 0 ? (raw * grand) / subtotal : 0;
  }, [cart, subtotal, grand]);

  const splitTotal = splits.reduce((s, x) => s + Math.max(Number(x.amount) || 0, 0), 0);
  const paidNum = mode === 'credit' ? 0 : split ? splitTotal : paid === '' ? grand : Math.max(Number(paid) || 0, 0);
  const change = Math.max(paidNum - grand, 0);
  const due = mode === 'credit' ? grand : Math.max(grand - paidNum, 0);
  const cartCount = cart.reduce((s, l) => s + l.qty, 0);

  /* counter QR when UPI is the payment mode */
  useEffect(() => {
    let alive = true;
    if (mode !== 'upi' || !shop.upi_id || grand <= 0) {
      setUpiQr('');
      return;
    }
    void import('qrcode')
      .then((m) => m.default.toDataURL(upiUri(shop.upi_id as string, shop.name, grand), { margin: 1, width: 240 }))
      .then((url) => {
        if (alive) setUpiQr(url);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [mode, shop.upi_id, shop.name, grand]);


  /* ----------------------------- cart ops --------------------------- */
  const addToCart = (p: Product) => {
    // stock 0 must never block a bill (shelf item not keyed yet) and services have no stock at all
    if (!p.is_service && Number(p.stock) <= 0) toast(t('pos.stockWarn', { n: num(p.stock) }), 'info');
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.product.id === p.id);
      if (idx === -1) return [...prev, { product: p, qty: 1, unit_price: priceOf(p, tier), tier }];
      const next = [...prev];
      next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
      return next;
    });
  };

  /** a kit / book-set is expanded into its products, the kit price split across them */
  const addKitToCart = useCallback(
    (k: Kit) => {
      const comps = (k.items || [])
        .map((it) => ({ p: products.find((x) => x.id === it.product_id), qty: Number(it.qty) || 1 }))
        .filter((c): c is { p: Product; qty: number } => !!c.p);
      if (!comps.length) return;
      const base = comps.reduce((sum, c) => sum + priceOf(c.p, tier) * c.qty, 0);
      let allocated = 0;
      setCart((prev) => {
        const next = [...prev];
        comps.forEach((c, i) => {
          const listPrice = priceOf(c.p, tier) * c.qty;
          const share = base > 0 ? Math.round(((Number(k.price) * listPrice) / base) * 100) / 100 : priceOf(c.p, tier);
          const isLast = i === comps.length - 1;
          const unit = isLast ? Math.max(Math.round((Number(k.price) - allocated) * 100) / 100, 0) : share;
          allocated += unit;
          const idx = next.findIndex((l) => l.product.id === c.p.id);
          if (idx === -1) next.push({ product: c.p, qty: c.qty, unit_price: unit, tier });
          else next[idx] = { ...next[idx], qty: next[idx].qty + c.qty };
        });
        return next;
      });
      toast(`${k.name} ✓`, 'info');
    },
    [products, tier, priceOf, t]
  );

  /** Resolve a code (typed or scanned) to a product and put it on the bill.
   *  Exact barcode / SKU wins; `firstHit` also accepts the top search result,
   *  which is what makes a USB scanner + Enter work from the search box. */
  const addCodeToCart = useCallback(
    (raw: string, firstHit = false) => {
      const q = raw.trim().toLowerCase();
      if (!q) return false;
      const exact = products.find(
        (p) => (p.barcode || '').trim().toLowerCase() === q || (p.sku || '').trim().toLowerCase() === q
      );
      const hit = exact || (firstHit ? filtered[0] : products.find((p) => p.name.toLowerCase().includes(q)));
      if (hit) {
        addToCart(hit);
        setSearch('');
        toast(`${tp(hit)} ✓`, 'info');
        searchRef.current?.focus();
        return true;
      }
      return false;
    },
    [products, filtered, addToCart, tp]
  );

  /** Enter in the search box adds the exact barcode/sku match, else the first hit. */
  const addFromSearch = useCallback(() => {
    addCodeToCart(search, true);
  }, [search, addCodeToCart]);

  /* --------------------- camera barcode scanning ------------------- */
  const handleDetected = useCallback(
    (code: string) => {
      const clean = code.trim();
      if (quickOpen) {
        // scanning while the quick-add form is open → fill the form instead of the cart
        setScanOpen(false);
        void scanQuickAdd(clean);
        return;
      }
      const found = products.find(
        (p) =>
          (p.barcode || '').trim().toLowerCase() === clean.toLowerCase() ||
          (p.sku || '').trim().toLowerCase() === clean.toLowerCase()
      );
      if (!found) {
        setScanOpen(false);
        setDetectCode(clean);
        setDetectOpen(true);
        return;
      }
      setCart((prev) => {
        const idx = prev.findIndex((l) => l.product.id === found.id);
        if (idx === -1) return [...prev, { product: found, qty: 1, unit_price: priceOf(found, tier), tier }];
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      });
      toast(t('pos.scanAdded', { name: found.name }));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, toast, t, tier, priceOf, quickOpen, quick]
  );

  /* A USB / Bluetooth barcode scanner types the code very fast and sends Enter.
     If focus happens to sit on a button or on the page itself those keystrokes
     would be lost, so catch a fast burst anywhere and treat it like a scan. */
  const usbRef = useRef({ buf: '', at: 0 });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const el = document.activeElement as HTMLElement | null;
      const typing =
        !!el &&
        (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      const now = Date.now();
      if (e.key === 'Enter') {
        const code = usbRef.current.buf;
        const fast = now - usbRef.current.at < 500;
        usbRef.current = { buf: '', at: 0 };
        if (typing || !fast || code.trim().length < 5) return;
        e.preventDefault();
        handleDetected(code);
        return;
      }
      if (e.key.length !== 1) return;
      if (typing) {
        usbRef.current = { buf: '', at: 0 };
        return;
      }
      const buf = now - usbRef.current.at > 500 ? '' : usbRef.current.buf;
      usbRef.current = { buf: buf + e.key, at: now };
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleDetected]);

  /* desktop / laptop: put the cursor in the search box so a USB scanner works
     the moment the page opens (skipped on touch screens — no popping keyboard) */
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const id = window.setTimeout(() => {
      if (!scanOpen && !quickOpen && !detectOpen) searchRef.current?.focus();
    }, 500);
    return () => window.clearTimeout(id);
  }, [scanOpen, quickOpen, detectOpen]);

  /* auto-print the bill when the shopkeeper switched it on in Settings */
  useEffect(() => {
    if (!receipt || !getAutoPrint()) return;
    const id = window.setTimeout(() => {
      try {
        window.print();
      } catch {
        /* ignore */
      }
    }, 900);
    return () => window.clearTimeout(id);
  }, [receipt]);

  /** the detect modal saved a brand-new product — pull it in and put it on the bill */
  const onDetectedSaved = async (productId: string, result: { name?: string | null; hsn?: string | null; gst_percent?: number | null }) => {
    try {
      await load();
      const fresh = (await listProducts(shop.id)).find((p) => p.id === productId);
      if (fresh) {
        setCart((prev) => [...prev, { product: fresh, qty: 1, unit_price: priceOf(fresh, tier), tier }]);
        toast(t('pos.scanAdded', { name: fresh.name }), 'info');
      } else {
        toast(t('det.saved', { name: result.name || '' }), 'info');
      }
    } catch {
      /* product exists — the next list refresh picks it up */
    }
  };

  const submitQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quick.name.trim() || !(Number(quick.sale_price) > 0)) return toast(t('pos.needNamePrice'), 'error');
    setBusy(true);
    try {
      await saveProduct(shop.id, {
        name: quick.name.trim(),
        name_hi: quick.name_hi.trim() || null,
        name_hinglish: quick.name_hinglish.trim() || null,
        sku: null,
        barcode: quick.barcode.trim() || null,
        image_url: quick.image_url || null,
        category_id: quick.category_id || null,
        rack_id: quick.rack_id || null,
        unit: quick.unit,
        purchase_price: Number(quick.purchase_price) || 0,
        sale_price: Number(quick.sale_price) || 0,
        sale_price_r: Number(quick.sale_price_r) || Number(quick.sale_price) || 0,
        sale_price_w: Number(quick.sale_price_w) || Number(quick.sale_price) || 0,
        gst_percent: Number(quick.gst_percent) || 0,
        hsn: quick.hsn.trim() || null,
        is_service: quick.is_service,
        stock: Number(quick.stock) || 0,
        min_stock: 5,
        is_active: true,
      });
      const fresh = await listProducts(shop.id);
      setProducts(fresh);
      const created = fresh.find(
        (p) => (quick.barcode.trim() && (p.barcode || '') === quick.barcode.trim()) || p.name === quick.name.trim()
      );
      if (created && Number(created.stock) > 0) {
        setCart((prev) =>
          prev.some((l) => l.product.id === created.id)
            ? prev
            : [...prev, { product: created, qty: 1, unit_price: priceOf(created, tier), tier }]
        );
      }
      toast(t('pos.quickSaved'));
      setQuickOpen(false);
      setQuick(emptyQuick);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const setQty = (id: string, qty: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.product.id === id ? { ...l, qty: Math.max(qty, 0) } : l))
        .filter((l) => l.qty > 0)
    );
  };

  const removeLine = (id: string) => setCart((prev) => prev.filter((l) => l.product.id !== id));
  /** negotiated rate for a line (tap the rate to change it) */
  const setLinePrice = (id: string, price: number) =>
    setCart((prev) => prev.map((l) => (l.product.id === id ? { ...l, unit_price: Math.max(price, 0) } : l)));
  const setSplitRow = (i: number, patch: Partial<{ mode: 'cash' | 'upi' | 'card'; amount: string }>) =>
    setSplits((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const addSplitRow = () => setSplits((prev) => [...prev, { mode: 'upi', amount: '' }]);
  const removeSplitRow = (i: number) => setSplits((prev) => prev.filter((_, idx) => idx !== i));

  const clearCart = () => {
    setCart([]);
    setDiscount('0');
    setPaid('');
    setNotes('');
    setMode('cash');
  };

  const removeHeld = async (id: string) => {
    try {
      await deleteHeldBill(id);
      setHeld((prev) => prev.filter((x) => x.id !== id));
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  /** parked bills live in Supabase, so a refresh or page change cannot lose them */
  const holdBill = async () => {
    if (!cart.length) return;
    const label = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    try {
      await saveHeldBill(shop.id, label, {
        cart: cart.map((l) => ({ product_id: l.product.id, qty: l.qty, unit_price: l.unit_price, tier: l.tier })),
        customer_id: customerId || null,
        discount,
        disc_type: discType,
        mode,
        tier,
        notes,
      });
      setHeld(await listHeldBills(shop.id));
      clearCart();
      toast(t('pos.hold') + ' ✓', 'info');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const resumeBill = (h: HeldBillRow) => {
    const p = h.payload;
    const lines = (p.cart || [])
      .map((c) => {
        const prod = products.find((x) => x.id === c.product_id);
        if (!prod) return null;
        return {
          product: prod,
          qty: c.qty,
          unit_price: Number(c.unit_price ?? prod.sale_price),
          tier: (c.tier as PriceTier) || 'normal',
        } as CartLine;
      })
      .filter(Boolean) as CartLine[];
    setCart(lines);
    setCustomerId(p.customer_id || '');
    setDiscount(p.discount || '0');
    setDiscType(p.disc_type || 'flat');
    setTier((p.tier as PriceTier) || 'normal');
    setMode((p.mode as PayMode) || 'cash');
    setNotes(p.notes || '');
    void removeHeld(h.id);
    setHeldOpen(false);
  };

  /* --------------------------- complete sale ------------------------ */
  const completeSale = async () => {
    if (!cart.length) {
      toast(t('pos.emptyCart'), 'error');
      return;
    }
    if (mode === 'credit' && !customerId) {
      toast(t('pos.creditNeedsCustomer'), 'error');
      return;
    }
    setBusy(true);
    const cust = customers.find((c) => c.id === customerId);
    const payload = {
      customer_id: customerId || null,
      customer_name: cust ? cust.name : t('common.walkIn'),
      discount: disc,
      payment_mode: mode,
      paid_amount: mode === 'credit' ? 0 : paidNum,
      price_tier: tier,
      payments:
        mode === 'credit' || !split
          ? null
          : splits.map((x) => ({ mode: x.mode, amount: Math.max(Number(x.amount) || 0, 0) })).filter((x) => x.amount > 0),
      notes: notes.trim() || null,
      items: cart.map((l) => ({
        product_id: l.product.id,
        qty: l.qty,
        unit_price: Number(l.unit_price),
        price_tier: l.tier,
      })),
    };
    try {
      let res;
      try {
        res = await createSale(payload);
      } catch (err) {
        // no internet: keep the bill on the phone and replay it later
        if (!navigator.onLine) {
          pushQueue(payload);
          setCartOpen(false);
          clearCart();
          toast(t('off.hint'), 'info');
          return;
        }
        throw err;
      }
      const items = await getSaleItems(res.id);
      const sale: Sale = {
        id: res.id,
        shop_id: shop.id,
        invoice_no: res.invoice_no,
        customer_id: customerId || null,
        customer_name: cust ? cust.name : t('common.walkIn'),
        subtotal: res.subtotal,
        discount: res.discount,
        tax_total: res.tax_total,
        grand_total: res.grand_total,
        paid_amount: res.paid_amount,
        due_amount: res.due_amount,
        payment_mode: mode,
        price_tier: tier,
        payments:
          mode === 'credit' || !split
            ? null
            : splits.map((x) => ({ mode: x.mode, amount: Math.max(Number(x.amount) || 0, 0) })).filter((x) => x.amount > 0),
        change_amount: res.change_amount,
        profit: res.profit,
        notes: notes.trim() || null,
        created_by: profile.id,
        created_at: new Date().toISOString(),
        cashier: { full_name: profile.full_name },
      };
      setReceipt({ sale, items });
      setCartOpen(false);
      setSplits([{ mode: 'cash', amount: '' }]);
      setSplit(false);
      setDiscType('flat');
      toast(t('pos.saleDone', { inv: res.invoice_no }));
      clearCart();
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  /** quotation: prints a rate offer without touching stock or creating an invoice */
  const printQuotation = () => {
    if (!cart.length) {
      toast(t('pos.emptyCart'), 'error');
      return;
    }
    const labels = receiptLabels(t as unknown as (k: string) => string);
    const html = quotationHtml(
      shop,
      cart.map((l) => ({
        name: l.product.name,
        name_hi: l.product.name_hi,
        name_hinglish: l.product.name_hinglish,
        qty: l.qty,
        unit_price: Number(l.unit_price),
      })),
      labels,
      lang,
      { subtotal, discount: disc, grand }
    );
    if (!printReceiptHtml(html)) toast(t('receipt.printHint'), 'info');
  };

  /* keyboard shortcuts: F2 or / focuses search, Ctrl/Cmd+Enter completes the sale */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
      if (e.key === 'F2' || (e.key === '/' && !typing)) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        void completeSale();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /* replay bills queued while the phone was offline */
  useEffect(() => {
    const flush = async () => {
      const q = readQueue();
      if (!q.length || !navigator.onLine) return;
      let done = 0;
      for (const item of q) {
        try {
          await createSale(item.payload as never);
          done += 1;
        } catch {
          break;
        }
      }
      if (done) {
        try {
          localStorage.setItem(QUEUE_KEY, JSON.stringify(readQueue().slice(done)));
        } catch {
          /* ignore */
        }
        toast(t('off.synced'), 'info');
        void load();
      }
    };
    void flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [load, t, toast]);

  const modes: { id: PayMode; icon: React.ReactNode; label: string }[] = [
    { id: 'cash', icon: <Banknote className="h-4 w-4" />, label: t('pos.cash') },
    { id: 'upi', icon: <Smartphone className="h-4 w-4" />, label: t('pos.upi') },
    { id: 'card', icon: <CreditCard className="h-4 w-4" />, label: t('pos.card') },
    { id: 'credit', icon: <HandCoins className="h-4 w-4" />, label: t('pos.credit') },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  /* the cart card renders once on desktop and inside a portalled bottom sheet on phones */
  const cartCard = (
  <Card className="h-fit p-4 lg:sticky lg:top-20">
    <div className="mb-2 flex items-center justify-between lg:hidden">
      <p className="text-[11px] font-bold text-slate-400">{t('pos.cart')}</p>
      <button
        onClick={() => setCartOpen(false)}
        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
        aria-label={t('receipt.close')}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
    <div className="mb-3 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <h3 className="text-base font-extrabold text-slate-900">{t('pos.cart')}</h3>
        {cartCount > 0 && <Badge tone="indigo">{t('pos.itemsInCart', { n: cartCount })}</Badge>}
      </div>
      {cart.length > 0 && (
        <button onClick={holdBill} className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-indigo-600">
          <PauseCircle className="h-3.5 w-3.5" /> {t('pos.hold')}
        </button>
      )}
    </div>

    {/* customer */}
    <Field label={t('pos.customer')} className="mb-3">
      <Select
        value={customerId}
        onChange={(e) => {
          const id = e.target.value;
          setCustomerId(id);
          const c = customers.find((x) => x.id === id);
          if (c?.price_tier) setTier(c.price_tier);
        }}
      >
        <option value="">{t('common.walkIn')}</option>
        {customers.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
            {c.price_tier && c.price_tier !== 'normal' ? ` (${t(`tier.${c.price_tier}` as TKey)})` : ''}
            {Number(c.balance) > 0 ? ` — ${t('cus.owes')} ${inr(c.balance)}` : ''}
          </option>
        ))}
      </Select>
    </Field>
    {selCustomer && Number(selCustomer.credit_limit) > 0 && Number(selCustomer.balance) + (mode === 'credit' ? grand - paidNum : 0) > Number(selCustomer.credit_limit) && (
      <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-600 ring-1 ring-rose-200">
        {t('cus.overLimit')} — {t('cus.balance')}: {inr(Number(selCustomer.balance))} / {inr(Number(selCustomer.credit_limit))}
      </p>
    )}

    {/* lines */}
    {cart.length === 0 ? (
      <EmptyState icon={<ShoppingCart className="h-8 w-8" />} title={t('pos.emptyCart')} />
    ) : (
      <div className="thin-scroll mb-3 space-y-1.5 lg:max-h-64 lg:overflow-y-auto lg:pr-1">
        {cart.map((l) => (
          <div key={l.product.id} className="rounded-xl bg-slate-50 p-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2">
                {l.product.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={l.product.image_url}
                    alt=""
                    className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-slate-200"
                  />
                ) : null}
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-800">{tp(l.product)}</p>
                  <p className="text-[11px] text-slate-400">
                    {inr(l.unit_price)} × {num(l.qty)}
                    {Number(l.product.gst_percent) > 0 && ` · GST ${num(l.product.gst_percent)}%`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold text-slate-800">{inr(l.qty * Number(l.unit_price))}</span>
                <button onClick={() => removeLine(l.product.id)} className="rounded-md p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex items-center rounded-lg bg-white ring-1 ring-slate-200">
                <button onClick={() => setQty(l.product.id, l.qty - 1)} className="p-1.5 text-slate-500 hover:text-indigo-600">
                  <Minus className="h-3 w-3" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={Number(l.product.stock)}
                  value={l.qty}
                  onChange={(e) => setQty(l.product.id, Number(e.target.value) || 1)}
                  className="w-12 border-x border-slate-200 py-1 text-center text-xs font-bold outline-none"
                />
                <button
                  onClick={() => setQty(l.product.id, l.qty + 1)}
                  disabled={l.qty >= Number(l.product.stock)}
                  className="p-1.5 text-slate-500 hover:text-indigo-600 disabled:opacity-30"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
              <span className="text-[10px] text-slate-400">
                {t('pos.inStock', { n: num(l.product.stock) })}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-400">{t('pos.lineRate')}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={l.unit_price}
                onChange={(e) => setLinePrice(l.product.id, Number(e.target.value) || 0)}
                className="h-7 w-20 rounded-lg border border-slate-200 bg-white px-2 text-right text-xs font-bold outline-none focus:border-indigo-400"
                aria-label={t('pos.lineRate')}
              />
              {l.tier !== 'normal' && (
                <Badge tone={l.tier === 'wholesale' ? 'indigo' : 'violet'}>{t(`tier.${l.tier}` as TKey)}</Badge>
              )}
            </div>
          </div>
        ))}
      </div>
    )}

    {/* discount */}
    <div className="mb-3 flex items-center gap-2">
      <span className="text-xs font-semibold text-slate-500">{t('pos.discount')}</span>
      <div className="flex shrink-0 rounded-lg bg-slate-100 p-0.5">
        {(['flat', 'pct'] as const).map((dt) => (
          <button
            key={dt}
            onClick={() => {
              setDiscType(dt);
              setDiscount('0');
            }}
            className={cn(
              'rounded-md px-2 py-1 text-[11px] font-black transition',
              discType === dt ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400'
            )}
          >
            {dt === 'flat' ? '₹' : '%'}
          </button>
        ))}
      </div>
      <div className="relative flex-1">
        <span className="absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-bold text-slate-400">
          {discType === 'flat' ? '₹' : '%'}
        </span>
        <Input
          type="number"
          min={0}
          max={discType === 'pct' ? 100 : subtotal}
          value={discount}
          onChange={(e) => setDiscount(e.target.value)}
          className="h-9 pl-6 text-right text-sm font-bold"
        />
      </div>
    </div>

    {/* totals */}
    <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-sm">
      <div className="flex justify-between text-slate-500">
        <span>{t('pos.subtotal')}</span>
        <span className="font-semibold">{inr(subtotal)}</span>
      </div>
      {disc > 0 && (
        <div className="flex justify-between text-emerald-600">
          <span>{t('pos.discount')}</span>
          <span className="font-semibold">− {inr(disc)}</span>
        </div>
      )}
      <div className="flex justify-between text-xs text-slate-400">
        <span>{t('pos.gstIncluded')}</span>
        <span>{inr(taxIncluded)}</span>
      </div>
      <div className="flex items-baseline justify-between border-t border-slate-200 pt-2">
        <span className="font-bold text-slate-700">{t('pos.grandTotal')}</span>
        <span className="text-2xl font-black tracking-tight text-slate-900">{inr(grand)}</span>
      </div>
    </div>

    {/* payment mode */}
    <div className="mt-3">
      <p className="mb-1.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase">{t('pos.paymentMode')}</p>
      <div className="grid grid-cols-4 gap-1.5">
        {modes.map((m) => (
          <button
            key={m.id}
            onClick={() => {
              setMode(m.id);
              setPaid('');
            }}
            className={cn(
              'flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[10px] font-bold transition',
              mode === m.id
                ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-500 hover:bg-slate-200/70'
            )}
          >
            {m.icon}
            <span className="truncate">{m.label}</span>
          </button>
        ))}
      </div>
    </div>

    {/* paid / change */}
    {mode === 'credit' ? (
      <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
        {t('pos.creditNeedsCustomer')} · {t('pos.due')}: {inr(grand)}
      </div>
    ) : (
      <div className="mt-3 space-y-2">
        {!split && (
          <>
        <Field label={t('pos.paid')}>
          <Input
            type="number"
            min={0}
            value={paid}
            placeholder={String(grand)}
            onChange={(e) => setPaid(e.target.value)}
            className="h-10 text-right text-base font-extrabold"
          />
        </Field>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setPaid(String(grand))}
            className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
          >
            {t('pos.exact')}
          </button>
          {[100, 200, 500].map((x) => (
            <button
              key={x}
              onClick={() => setPaid(String(x))}
              className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-200"
            >
              ₹{x}
            </button>
          ))}
        </div>

        {mode === 'upi' && (
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
            {upiQr ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={upiQr} alt="UPI QR" className="mx-auto h-40 w-40 rounded-lg" />
                <p className="mt-1.5 text-[11px] font-bold text-slate-600">
                  {t('upi.scanPay', { amount: inr(grand) })}
                </p>
                <p className="text-[10px] text-slate-400">{shop.upi_id}</p>
              </>
            ) : (
              <p className="text-[11px] font-semibold text-amber-700">{t('upi.missing')}</p>
            )}
          </div>
        )}
          </>
        )}

        <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
          <input
            type="checkbox"
            checked={split}
            onChange={(e) => {
              setSplit(e.target.checked);
              setPaid('');
            }}
            className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
          />
          {t('pos.split')}
          <span className="hidden text-slate-400 sm:inline">· {t('pos.splitHint')}</span>
        </label>

        {split && (
          <div className="space-y-1.5">
            {splits.map((sp, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <Select
                  value={sp.mode}
                  onChange={(e) => setSplitRow(i, { mode: e.target.value as 'cash' | 'upi' | 'card' })}
                  className="h-9 w-28 shrink-0 text-xs"
                >
                  <option value="cash">{t('pos.cash')}</option>
                  <option value="upi">{t('pos.upi')}</option>
                  <option value="card">{t('pos.card')}</option>
                </Select>
                <Input
                  type="number"
                  min={0}
                  value={sp.amount}
                  placeholder="0"
                  onChange={(e) => setSplitRow(i, { amount: e.target.value })}
                  className="h-9 flex-1 text-right text-sm font-bold"
                />
                {splits.length > 1 && (
                  <button
                    onClick={() => removeSplitRow(i)}
                    className="rounded-md p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500"
                    aria-label={t('common.delete')}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            <button
              onClick={addSplitRow}
              className="w-full rounded-lg border border-dashed border-slate-300 py-1.5 text-[11px] font-bold text-slate-500 hover:border-indigo-300 hover:text-indigo-600"
            >
              {t('pos.addPayment')}
            </button>
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold">
              <span className="text-slate-500">{t('pos.paid')}</span>
              <span className="text-slate-800">{inr(splitTotal)}</span>
            </div>
            {grand - splitTotal > 0 && (
              <p className="text-right text-[11px] font-bold text-rose-600">
                {t('pos.remaining')}: {inr(grand - splitTotal)}
              </p>
            )}
          </div>
        )}

        {(change > 0 || due > 0) && (
          <div className="flex gap-2">
            {change > 0 && (
              <div className="flex-1 rounded-xl bg-emerald-50 px-3 py-2 text-center">
                <p className="text-[10px] font-bold text-emerald-600 uppercase">{t('pos.change')}</p>
                <p className="text-base font-black text-emerald-700">{inr(change)}</p>
              </div>
            )}
            {due > 0 && (
              <div className="flex-1 rounded-xl bg-rose-50 px-3 py-2 text-center">
                <p className="text-[10px] font-bold text-rose-600 uppercase">{t('pos.due')}</p>
                <p className="text-base font-black text-rose-700">{inr(due)}</p>
              </div>
            )}
          </div>
        )}
      </div>
    )}

    <Input
      value={notes}
      onChange={(e) => setNotes(e.target.value)}
      placeholder={t('pos.notesPlaceholder')}
      className="mt-3 h-9 text-xs"
    />

    <Button size="lg" block className="mt-3" loading={busy} onClick={completeSale} disabled={!cart.length}>
      <ShoppingCart className="h-4 w-4" />
      {busy ? t('pos.completing') : `${t('pos.completeSale')} · ${inr(grand)}`}
    </Button>
  </Card>
  );

  return (
    <div className="space-y-4 pb-24 lg:pb-0">
      <PageHeader
        title={t('pos.title')}
        sub={t('pos.subtitle')}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setScanOpen(true)}>
              <Camera className="h-4 w-4" />
              {t('pos.scan')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setQuickOpen(true)}>
              <PackagePlus className="h-4 w-4" />
              {t('pos.addProduct')}
            </Button>
            <Button variant="secondary" size="sm" onClick={printQuotation} disabled={!cart.length}>
              <FileText className="h-4 w-4" />
              {t('pos.quotation')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setHeldOpen(true)}>
              <PauseCircle className="h-4 w-4" />
              {t('pos.heldBills')}
              {held.length > 0 && <Badge tone="amber">{held.length}</Badge>}
            </Button>
            {cart.length > 0 && (
              <Button variant="ghost" size="sm" onClick={clearCart}>
                <Trash2 className="h-4 w-4" />
                {t('pos.clearCart')}
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_390px]">
        {/* product browser */}
        <div className="min-w-0 space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addFromSearch();
                  }
                }}
                placeholder={t('pos.searchProducts')}
                className="h-11 pl-10"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <Button
              variant="dark"
              className="h-11 shrink-0 px-3"
              onClick={() => setScanOpen(true)}
              title={t('pos.scan')}
            >
              <Camera className="h-4 w-4" />
              <span className="hidden sm:inline">{t('pos.scan')}</span>
            </Button>
            <div className="flex shrink-0 rounded-xl bg-white p-1 ring-1 ring-slate-200">
              <button
                onClick={() => setView('grid')}
                className={cn('rounded-lg p-2 transition', view === 'grid' ? 'bg-slate-900 text-white' : 'text-slate-400 hover:bg-slate-50')}
                aria-label={t('pos.gridView')}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                onClick={() => setView('list')}
                className={cn('rounded-lg p-2 transition', view === 'list' ? 'bg-slate-900 text-white' : 'text-slate-400 hover:bg-slate-50')}
                aria-label={t('pos.listView')}
              >
                <ListIcon className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* kits / book sets */}
          {kits.length > 0 && (
            <div className="thin-scroll -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {kits.map((k) => (
                <button
                  key={k.id}
                  onClick={() => addKitToCart(k)}
                  className="flex shrink-0 items-center gap-2 rounded-xl bg-white px-3 py-2 text-left ring-1 ring-slate-200 transition hover:border-indigo-300 hover:shadow-sm active:scale-[0.98]"
                >
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                    <Boxes className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-xs font-bold text-slate-800">{k.name}</span>
                    <span className="block text-[10px] font-semibold text-slate-400">
                      {k.items?.length || 0} items · {inr(k.price)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {services.length > 0 && (
            <div className="thin-scroll -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {services.map((sv) => (
                <button
                  key={sv.id}
                  onClick={() => addToCart(sv)}
                  className="flex shrink-0 items-center gap-2 rounded-xl bg-violet-50/70 px-3 py-2 text-left ring-1 ring-violet-200/70 transition hover:bg-violet-100 active:scale-[0.98]"
                >
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-white text-violet-600">
                    <Scissors className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-xs font-bold text-slate-800">{tp(sv)}</span>
                    <span className="block text-[10px] font-semibold text-violet-500">{inr(sv.sale_price)}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* price list: normal / retail / wholesale */}
          <div className="flex items-center gap-1.5 rounded-xl bg-white p-1 ring-1 ring-slate-200">
            <span className="hidden pl-2 text-[10px] font-bold tracking-wide text-slate-400 uppercase sm:block">
              {t('tier.label')}
            </span>
            {(['normal', 'retail', 'wholesale'] as PriceTier[]).map((tl) => (
              <button
                key={tl}
                onClick={() => setTier(tl)}
                className={cn(
                  'flex-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition',
                  tier === tl ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50'
                )}
              >
                {t(`tier.${tl}` as TKey)}
              </button>
            ))}
          </div>

          {/* category chips */}
          <div className="thin-scroll -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            <button
              onClick={() => setCatId('all')}
              className={cn(
                'shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition',
                catId === 'all' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              )}
            >
              {t('common.all')}
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                onClick={() => setCatId(c.id)}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition',
                  catId === c.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                )}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                {tp(c)}
              </button>
            ))}
          </div>

          {/* products */}
          {filtered.length === 0 ? (
            <Card>
              <EmptyState
                icon={<ShoppingCart className="h-8 w-8" />}
                title={t('pos.noProducts')}
                hint={t('pos.addProductHint')}
                action={
                  <Button size="sm" onClick={() => setQuickOpen(true)}>
                    <PackagePlus className="h-3.5 w-3.5" />
                    {t('pos.addProduct')}
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className={cn(view === 'grid' ? 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4' : 'space-y-1.5')}>
              {filtered.map((p) => {
                const line = cart.find((l) => l.product.id === p.id);
                const out = Number(p.stock) <= 0;
                const low = !out && Number(p.stock) <= Number(p.min_stock);
                if (view === 'list') {
                  return (
                    <button
                      key={p.id}
                      onClick={() => addToCart(p)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl border bg-white p-2 text-left transition active:scale-[0.99]',
                        out ? 'border-slate-100 opacity-60' : 'border-slate-200/80 hover:border-indigo-300'
                      )}
                    >
                      {p.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.image_url} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-slate-100 text-xs font-black text-slate-400">
                          {tp(p).slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-bold text-slate-800">{tp(p)}</span>
                        <span className="block truncate text-[11px] text-slate-400">
                          {rackCode(p)}
                          {p.sku || p.unit}
                          {p.is_service ? ` · ${t('pos.service')}` : ''}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-sm font-extrabold text-indigo-700">{inr(priceOf(p, tier))}</span>
                        <span className={cn('block text-[11px] font-semibold', out ? 'text-rose-500' : 'text-slate-400')}>
                          {num(p.stock)} {p.unit}
                        </span>
                      </span>
                      {line && (
                        <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-indigo-600 px-1.5 text-[11px] font-black text-white">
                          {line.qty}
                        </span>
                      )}
                    </button>
                  );
                }
                return (
                  <button
                    key={p.id}
                    onClick={() => addToCart(p)}
                    className={cn(
                      'group relative flex flex-col justify-between rounded-2xl border bg-white p-3 text-left transition-all',
                      out
                        ? 'border-slate-100 opacity-70'
                        : 'border-slate-200/80 shadow-sm hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md active:scale-[0.98]'
                    )}
                  >
                    {line && (
                      <span className="absolute -top-2 -right-2 grid h-6 min-w-6 place-items-center rounded-full bg-indigo-600 px-1.5 text-[11px] font-black text-white shadow-md">
                        {line.qty}
                      </span>
                    )}
                    <div className="mb-2 aspect-square w-full overflow-hidden rounded-xl bg-slate-100">
                      {p.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <div className="grid h-full w-full place-items-center text-lg font-black text-slate-300">
                          {tp(p).slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div>
                      <p className="line-clamp-2 min-h-[2.4em] text-[13px] leading-snug font-bold text-slate-800">{tp(p)}</p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-400">
                        {rackCode(p)}
                        {p.sku || p.unit}
                      </p>
                    </div>
                    <div className="mt-2.5 flex items-end justify-between gap-1">
                      <span className="flex flex-col items-start">
                        <span className="text-base leading-none font-extrabold text-indigo-700">{inr(priceOf(p, tier))}</span>
                        <span className="mt-1 text-[10px] font-semibold text-slate-400">
                          R {inr(p.sale_price_r)} · W {inr(p.sale_price_w)}
                        </span>
                      </span>
                      {p.is_service ? (
                        <Badge tone="violet">{t('pos.service')}</Badge>
                      ) : out ? (
                        <Badge tone="rose">{t('pos.outOfStock')}</Badge>
                      ) : low ? (
                        <Badge tone="amber">{num(p.stock)}</Badge>
                      ) : (
                        <span className="text-[11px] font-semibold text-slate-400">{num(p.stock)} {p.unit}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* cart — desktop side panel (phones use the portalled bottom sheet) */}
        <div className="hidden min-w-0 lg:block">{cartCard}</div>
      </div>

      {/* phones: portalled cart bottom sheet + permanent taskbar */}
      {typeof document !== 'undefined' && cartOpen && cart.length > 0
        ? createPortal(
            <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 p-3 pt-4 pb-24 backdrop-blur-sm lg:hidden">
              {cartCard}
            </div>,
            document.body
          )
        : null}
      {typeof document !== 'undefined' && cart.length > 0
        ? createPortal(
            <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur lg:hidden">
              <div className="mx-auto flex max-w-lg items-center gap-3">
                <button
                  onClick={() => setCartOpen((v) => !v)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1 py-1 text-left"
                  aria-label={cartOpen ? t('pos.hideCart') : t('pos.viewCart')}
                >
                  <span className="flex shrink-0 -space-x-2">
                    {cart.slice(0, 4).map((l) =>
                      l.product.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={l.product.id}
                          src={l.product.image_url}
                          alt=""
                          className="h-9 w-9 rounded-lg border-2 border-white object-cover shadow-sm"
                        />
                      ) : (
                        <span
                          key={l.product.id}
                          className="grid h-9 w-9 place-items-center rounded-lg border-2 border-white bg-slate-800 text-[10px] font-black text-white shadow-sm"
                        >
                          {tp(l.product).slice(0, 2).toUpperCase()}
                        </span>
                      )
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11px] font-semibold text-slate-500">
                      {t('pos.itemsInCart', { n: cartCount })}
                    </span>
                    <span className="block text-base leading-tight font-black text-slate-900">{inr(grand)}</span>
                  </span>
                </button>
                <Button onClick={() => setCartOpen((v) => !v)} className="shrink-0" aria-expanded={cartOpen}>
                  {cartOpen ? t('pos.hideCart') : t('pos.viewCart')}
                  <ChevronDown className={cn('h-4 w-4 transition-transform', cartOpen && 'rotate-180')} />
                </Button>
              </div>
            </div>,
            document.body
          )
        : null}

      {/* held bills modal */}
      <Modal open={heldOpen} onClose={() => setHeldOpen(false)} title={t('pos.heldBills')} size="sm">
        {held.length === 0 ? (
          <EmptyState icon={<PauseCircle className="h-8 w-8" />} title={t('pos.emptyHold')} />
        ) : (
          <div className="space-y-2">
            {held.map((h) => (
              <div key={h.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3">
                <div>
                  <p className="text-sm font-bold text-slate-800">{h.label}</p>
                  <p className="text-xs text-slate-500">
                    {t('pos.itemsInCart', {
                      n: (h.payload?.cart || []).reduce((s, l) => s + Number(l.qty || 0), 0),
                    })}{' '}
                    · {inr((h.payload?.cart || []).reduce((s, l) => s + Number(l.qty || 0) * Number(l.unit_price || 0), 0))}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button size="sm" onClick={() => resumeBill(h)}>
                    <PlayCircle className="h-3.5 w-3.5" /> {t('pos.resume')}
                  </Button>
                  <button
                    onClick={() => void removeHeld(h.id)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* camera scanner */}
      <Scanner open={scanOpen} onClose={() => setScanOpen(false)} onDetected={handleDetected} />
      <ScanDetect
        open={detectOpen}
        code={detectCode}
        onClose={() => setDetectOpen(false)}
        onSaved={onDetectedSaved}
      />

      {/* quick add product */}
      <Modal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        title={t('pos.quickAdd')}
        sub={t('pos.quickAddDesc')}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setQuickOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button form="quick-product-form" type="submit" loading={busy}>
              <PackagePlus className="h-4 w-4" />
              {t('pos.addProduct')}
            </Button>
          </>
        }
      >
        <form id="quick-product-form" onSubmit={submitQuickAdd} className="grid gap-3.5 sm:grid-cols-2">
          <Field
            label={
              <>
                {t('inv.productName')}
                {quickChip('name')}
              </>
            }
            required
            className="sm:col-span-2"
          >
            <Input
              value={quick.name}
              onChange={(e) => {
                setQuick({ ...quick, name: e.target.value });
                quickClear('name');
              }}
              className={quickAutoCls('name')}
              placeholder="Reynolds 045 Gel Pen (Blue)"
            />
          </Field>
          <Field
            label={
              <>
                {t('inv.productNameHi')}
                {quickChip('name_hi')}
              </>
            }
          >
            <Input
              value={quick.name_hi}
              onChange={(e) => {
                setQuick({ ...quick, name_hi: e.target.value });
                quickClear('name_hi');
              }}
              className={quickAutoCls('name_hi')}
            />
          </Field>
          <Field
            label={
              <>
                {t('inv.productNameHinglish')}
                {quickChip('name_hinglish')}
              </>
            }
          >
            <Input
              value={quick.name_hinglish}
              onChange={(e) => {
                setQuick({ ...quick, name_hinglish: e.target.value });
                quickClear('name_hinglish');
              }}
              className={quickAutoCls('name_hinglish')}
            />
          </Field>
          <Field label={t('inv.salePrice')} required>
            <Input type="number" min={0} step="0.01" value={quick.sale_price} onChange={(e) => setQuick({ ...quick, sale_price: e.target.value })} placeholder="20" />
          </Field>
          <Field label={t('inv.priceRetail')}>
            <Input type="number" min={0} step="0.01" value={quick.sale_price_r} onChange={(e) => setQuick({ ...quick, sale_price_r: e.target.value })} placeholder={quick.sale_price || '0'} />
          </Field>
          <Field label={t('inv.priceWholesale')}>
            <Input type="number" min={0} step="0.01" value={quick.sale_price_w} onChange={(e) => setQuick({ ...quick, sale_price_w: e.target.value })} placeholder={quick.sale_price || '0'} />
          </Field>
          <Field label={t('inv.purchasePrice')}>
            <Input type="number" min={0} step="0.01" value={quick.purchase_price} onChange={(e) => setQuick({ ...quick, purchase_price: e.target.value })} placeholder="12" />
          </Field>
          <Field label={t('inv.stock')}>
            <Input type="number" min={0} step="0.01" value={quick.stock} onChange={(e) => setQuick({ ...quick, stock: e.target.value })} />
          </Field>
          <Field label={t('inv.unit')}>
            <Select value={quick.unit} onChange={(e) => setQuick({ ...quick, unit: e.target.value })}>
              {(['pcs', 'pack', 'box', 'dozen', 'set', 'roll', 'ream', 'kg', 'bottle'] as const).map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('inv.rack')}>
            <Select value={quick.rack_id} onChange={(e) => setQuick({ ...quick, rack_id: e.target.value })}>
              <option value="">—</option>
              {racks.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code}
                  {r.name ? ` · ${r.name}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('inv.category')}>
            <Select value={quick.category_id} onChange={(e) => setQuick({ ...quick, category_id: e.target.value })}>
              <option value="">—</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {tp(c)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={
              <>
                {t('inv.barcode')}
                {quickChip('barcode')}
              </>
            }
            hint={t('det.hint')}
          >
            <div className="flex gap-2">
              <Input
                value={quick.barcode}
                onChange={(e) => {
                  setQuick({ ...quick, barcode: e.target.value });
                  quickClear('barcode');
                }}
                className={quickAutoCls('barcode')}
                placeholder="8901234567890"
              />
              <Button type="button" variant="secondary" size="sm" onClick={() => setScanOpen(true)} className="shrink-0">
                <Camera className="h-4 w-4" />
                {t('det.scan')}
              </Button>
            </div>
          </Field>
          <Field
            label={
              <>
                {t('inv.gst')}
                {quickChip('gst_percent')}
              </>
            }
          >
            <Input
              type="number"
              min={0}
              step="0.01"
              value={quick.gst_percent}
              onChange={(e) => {
                setQuick({ ...quick, gst_percent: e.target.value });
                quickClear('gst_percent');
              }}
              className={quickAutoCls('gst_percent')}
            />
          </Field>
          <Field
            label={
              <>
                {t('inv.hsn')}
                {quickChip('hsn')}
              </>
            }
          >
            <Input
              value={quick.hsn}
              onChange={(e) => {
                setQuick({ ...quick, hsn: e.target.value });
                quickClear('hsn');
              }}
              className={quickAutoCls('hsn')}
              placeholder="9608"
            />
          </Field>
          <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-slate-600 sm:col-span-2">
            <input
              type="checkbox"
              checked={quick.is_service}
              onChange={(e) => setQuick({ ...quick, is_service: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            {t('inv.isService')}
            <span className="text-[10px] font-normal text-slate-400">· {t('inv.serviceHint')}</span>
          </label>
          <Field label={t('pos.productImage')} hint={t('pos.imageHint')} className="sm:col-span-2">
            <ImageUpload value={quick.image_url} onChange={(v) => setQuick({ ...quick, image_url: v })} />
          </Field>
        </form>
      </Modal>

      <ReceiptModal
        open={!!receipt}
        onClose={() => setReceipt(null)}
        shop={shop}
        sale={receipt?.sale ?? null}
        items={receipt?.items ?? []}
      />
    </div>
  );
}