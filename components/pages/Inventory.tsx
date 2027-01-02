'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  FileSpreadsheet,
  History,
  ImagePlus,
  Layers,
  Package,
  Pencil,
  Plus,
  ScanLine,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Tabs,
  cn,
} from '../ui';
import { ImageUpload } from '../ImageUpload';
import dynamic from 'next/dynamic';

const Scanner = dynamic(() => import('../Scanner'), { ssr: false });
import { useApp } from '../../lib/app-context';
import { useI18n } from '../../lib/i18n';
import {
  adjustStock,
  deleteCategory,
  deleteProduct,
  listCategories,
  listMovements,
  listProducts,
  listRacks,
  listSuppliers,
  saveCategory,
  saveProduct,
} from '../../lib/db';
import { fmtDateTime, inr, num } from '../../lib/format';
import { lookupCode } from '../../lib/lookup';
import { setProductImage } from '../../lib/db';
import { hasDevanagari, namesFromLatin } from '../../lib/translit';
import type { Category, Product, Rack, StockMovement, Supplier } from '../../lib/types';

const UNITS = ['pcs', 'dozens', 'box', 'pack', 'set', 'ream', 'roll', 'kg'] as const;
const COLORS = ['#6366f1', '#2563eb', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#64748b'];

type TabId = 'products' | 'categories' | 'movements';

interface ProductForm {
  id: string;
  name: string;
  name_hi: string;
  name_hinglish: string;
  sku: string;
  barcode: string;
  image_url: string;
  category_id: string;
  supplier_id: string;
  unit: string;
  purchase_price: string;
  sale_price: string;
  sale_price_r: string;
  sale_price_w: string;
  mrp: string;
  gst_percent: string;
  stock: string;
  min_stock: string;
  hsn: string;
  is_service: boolean;
  rack_id: string;
  is_active: boolean;
}

const emptyProduct: ProductForm = {
  id: '',
  name: '',
  name_hi: '',
  name_hinglish: '',
  sku: '',
  barcode: '',
  image_url: '',
  category_id: '',
  supplier_id: '',
  unit: 'pcs',
  purchase_price: '',
  sale_price: '',
  sale_price_r: '',
  sale_price_w: '',
  mrp: '',
  gst_percent: '0',
  stock: '0',
  min_stock: '5',
  hsn: '',
  is_service: false,
  rack_id: '',
  is_active: true,
};

interface CategoryForm {
  id: string;
  name: string;
  name_hi: string;
  name_hinglish: string;
  color: string;
}

const emptyCategory: CategoryForm = { id: '', name: '', name_hi: '', name_hinglish: '', color: '#6366f1' };

export default function Inventory() {
  const { t, tp, lang } = useI18n();
  const { shop, can, toast } = useApp();

  const [tab, setTab] = useState<TabId>('products');
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [racks, setRacks] = useState<Rack[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoProg, setPhotoProg] = useState<{ d: number; t: number } | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);

  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [showInactive, setShowInactive] = useState(false);

  const [productModal, setProductModal] = useState(false);
  const [pForm, setPForm] = useState<ProductForm>(emptyProduct);
  const [saving, setSaving] = useState(false);

  const [adjustFor, setAdjustFor] = useState<Product | null>(null);
  const [adjType, setAdjType] = useState<'in' | 'out' | 'set'>('in');
  const [adjQty, setAdjQty] = useState('1');
  const [adjNote, setAdjNote] = useState('');

  const [catModal, setCatModal] = useState(false);

  /* scan a barcode and let the product database fill the form */
  const [scanOpen, setScanOpen] = useState(false);
  /** which fields were filled by a scan — they stay editable, just highlighted */
  const [auto, setAuto] = useState<Record<string, boolean>>({});

  const AUTO_CLS = 'bg-amber-50 ring-2 ring-amber-300 focus:ring-amber-400';
  const autoCls = (f: string) => (auto[f] ? AUTO_CLS : '');
  const clearAuto = (f: string) => setAuto((a) => (a[f] ? { ...a, [f]: false } : a));
  const chip = (f: string) =>
    auto[f] ? (
      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-black tracking-wide text-amber-700 uppercase">auto</span>
    ) : null;
  const anyAuto = Object.values(auto).some(Boolean);

  /* CSV / Excel bulk import */
  const [impOpen, setImpOpen] = useState(false);
  const [impText, setImpText] = useState('');
  const [impBusy, setImpBusy] = useState(false);
  const [cForm, setCForm] = useState<CategoryForm>(emptyCategory);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, c, s, r] = await Promise.all([listProducts(shop.id), listCategories(shop.id), listSuppliers(shop.id), listRacks(shop.id)]);
      setProducts(p);
      setCategories(c);
      setSuppliers(s);
      setRacks(r);
      if (tab === 'movements') setMovements(await listMovements(shop.id, 150));
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [shop.id, tab, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!showInactive && !p.is_active) return false;
      if (stockFilter === 'low' && !(Number(p.stock) <= Number(p.min_stock) && Number(p.stock) > 0)) return false;
      if (stockFilter === 'out' && Number(p.stock) > 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.name_hi || '').toLowerCase().includes(q) ||
        (p.name_hinglish || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, stockFilter, showInactive]);

  const stockValue = products.reduce((s, p) => s + Number(p.stock) * Number(p.purchase_price), 0);

  /* --------------------------- product ops -------------------------- */
  const openNewProduct = () => {
    setPForm({ ...emptyProduct, min_stock: String(shop.low_stock_threshold || 5) });
    setAuto({});
    setProductModal(true);
  };

  const openEditProduct = (p: Product) => {
    setAuto({});
    setPForm({
      id: p.id,
      name: p.name,
      name_hi: p.name_hi || '',
      name_hinglish: p.name_hinglish || '',
      sku: p.sku || '',
      barcode: p.barcode || '',
      image_url: p.image_url || '',
      category_id: p.category_id || '',
      supplier_id: p.supplier_id || '',
      unit: p.unit,
      purchase_price: String(p.purchase_price),
      sale_price: String(p.sale_price),
      sale_price_r: String(p.sale_price_r ?? p.sale_price),
      sale_price_w: String(p.sale_price_w ?? p.sale_price),
      mrp: p.mrp == null ? '' : String(p.mrp),
      gst_percent: String(p.gst_percent),
      stock: String(p.stock),
      min_stock: String(p.min_stock),
      hsn: p.hsn || '',
      is_service: !!p.is_service,
      rack_id: p.rack_id || '',
      is_active: p.is_active,
    });
    setProductModal(true);
  };

  /** a code was scanned in the product form — try to identify it and fill the blanks */
  const onScanFill = useCallback(
    async (code: string) => {
      const clean = code.trim();
      if (!clean) return;
      const out = await lookupCode(shop.id, clean);
      const filled: Record<string, boolean> = {};
      const patch: Partial<ProductForm> = { barcode: clean };
      filled.barcode = true;

      if (out.name) {
        const names = namesFromLatin(out.name, out.name_hi);
        const cur = pForm;
        if (!cur.name.trim()) {
          patch.name = names.name;
          filled.name = true;
        }
        if (!cur.name_hi.trim() && names.name_hi) {
          patch.name_hi = names.name_hi;
          filled.name_hi = true;
        }
        if (!cur.name_hinglish.trim() && names.name_hinglish) {
          patch.name_hinglish = names.name_hinglish;
          filled.name_hinglish = true;
        }
        if (!cur.image_url && out.image) {
          patch.image_url = out.image;
          filled.image_url = true;
        }
        if (!cur.hsn.trim() && out.hsn) {
          patch.hsn = out.hsn;
          filled.hsn = true;
        }
        if (out.gst_percent != null) {
          patch.gst_percent = String(out.gst_percent);
          filled.gst_percent = true;
        }
        if (!cur.category_id && out.category) {
          const hit = categories.find((c) => c.name.toLowerCase() === String(out.category).toLowerCase());
          if (hit) {
            patch.category_id = hit.id;
            filled.category_id = true;
          }
        }
      }
      setPForm((f) => ({ ...f, ...patch }));
      setAuto((a) => ({ ...a, ...filled }));
      if (out.found && out.name) toast(`${t('det.detected')} · ${out.name}`, 'info');
      else toast(t('det.notFound'), 'info');
    },
    [pForm, shop.id, categories, t, toast]
  );

  const saveProductForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pForm.name.trim()) return toast(t('inv.needName'), 'error');
    setSaving(true);
    try {
      await saveProduct(shop.id, {
        id: pForm.id || undefined,
        name: pForm.name.trim(),
        name_hi: pForm.name_hi.trim() || null,
        name_hinglish: pForm.name_hinglish.trim() || null,
        sku: pForm.sku.trim() || null,
        barcode: pForm.barcode.trim() || null,
        image_url: pForm.image_url || null,
        category_id: pForm.category_id || null,
        supplier_id: pForm.supplier_id || null,
        unit: pForm.unit,
        purchase_price: Number(pForm.purchase_price) || 0,
        sale_price: Number(pForm.sale_price) || 0,
        sale_price_r: Number(pForm.sale_price_r) || Number(pForm.sale_price) || 0,
        sale_price_w: Number(pForm.sale_price_w) || Number(pForm.sale_price) || 0,
        mrp: pForm.mrp === '' ? null : Number(pForm.mrp),
        gst_percent: Number(pForm.gst_percent) || 0,
        stock: Number(pForm.stock) || 0,
        min_stock: Number(pForm.min_stock) || 0,
        hsn: pForm.hsn.trim() || null,
        is_service: pForm.is_service,
        rack_id: pForm.rack_id || null,
        is_active: pForm.is_active,
      });
      toast(t('inv.productSaved'));
      setProductModal(false);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  /* --------------------- bulk import (CSV) --------------------- */
  const downloadSample = () => {
    const csv =
      'name,sku,barcode,category,unit,purchase_price,sale_price,sale_price_r,sale_price_w,gst_percent,stock,min_stock,hsn\n' +
      'Reynolds 045 Gel Pen,PEN-045B,8901234567890,Pens,pcs,8,12,12,10,18,50,10,9608\n' +
      'Classmate Notebook 180pg,NB-180,8901234567891,Notebooks,pcs,35,60,60,52,0,100,20,4820\n' +
      'Photocopy per page,,,Services,pcs,0,2,2,2,18,0,0,998391\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kk-products-sample.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const parseCsv = (text: string): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',' || ch === ';' || ch === '\t') {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\n') {
        row.push(cell.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        cell = '';
      } else if (ch !== '\r') cell += ch;
    }
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
    return rows;
  };

  const importCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    const rows = parseCsv(impText);
    if (rows.length < 2) {
      toast(t('imp.paste'), 'error');
      return;
    }
    const head = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, '_'));
    const col = (name: string) => head.indexOf(name);
    const idx = {
      name: col('name'),
      sku: col('sku'),
      barcode: col('barcode'),
      category: col('category'),
      unit: col('unit'),
      purchase: col('purchase_price'),
      sale: col('sale_price'),
      r: col('sale_price_r'),
      w: col('sale_price_w'),
      gst: col('gst_percent'),
      stock: col('stock'),
      min: col('min_stock'),
      hsn: col('hsn'),
    };
    if (idx.name === -1) {
      toast(t('imp.hint'), 'error');
      return;
    }
    setImpBusy(true);
    let done = 0;
    let skipped = 0;
    try {
      let catMapByName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
      for (const row of rows.slice(1)) {
        const get = (i: number) => (i >= 0 ? row[i] ?? '' : '');
        const name = get(idx.name).trim();
        if (!name) {
          skipped += 1;
          continue;
        }
        let categoryId: string | null = null;
        const catName = get(idx.category).trim();
        if (catName) {
          const key = catName.toLowerCase();
          const existing = catMapByName.get(key);
          if (existing) categoryId = existing;
          else {
            await saveCategory(shop.id, { name: catName, name_hi: null, name_hinglish: null, color: '#64748b' });
            catMapByName = new Map((await listCategories(shop.id)).map((c) => [c.name.toLowerCase(), c.id]));
            categoryId = catMapByName.get(key) || null;
          }
        }
        const sale = Number(get(idx.sale)) || 0;
        const isService = sale > 0 && (get(idx.stock) === '0' || get(idx.stock) === '') && /serv|seva|copy|print|lam/i.test(catName);
        await saveProduct(shop.id, {
          name,
          sku: get(idx.sku).trim() || null,
          barcode: get(idx.barcode).trim() || null,
          image_url: null,
          category_id: categoryId,
          supplier_id: null,
          unit: get(idx.unit).trim() || 'pcs',
          purchase_price: Number(get(idx.purchase)) || 0,
          sale_price: sale,
          sale_price_r: Number(get(idx.r)) || sale,
          sale_price_w: Number(get(idx.w)) || sale,
          mrp: null,
          gst_percent: Number(get(idx.gst)) || 0,
          stock: Number(get(idx.stock)) || 0,
          min_stock: Number(get(idx.min)) || 0,
          hsn: get(idx.hsn).trim() || null,
          is_service: isService,
          is_active: true,
        });
        done += 1;
      }
      toast(`${t('imp.done', { n: done })}` + (skipped ? ` · ${t('imp.errs', { n: skipped })}` : ''));
      setImpOpen(false);
      setImpText('');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setImpBusy(false);
    }
  };

  /** one tap: look up a photo for every product that has a barcode and no image yet */
  const fetchPhotos = async () => {
    const todo = products.filter((p) => p.is_active && !p.image_url && (p.barcode || '').trim() && !p.is_service);
    if (!todo.length) {
      toast(t('det.photosNeedBarcode'), 'info');
      return;
    }
    setPhotoBusy(true);
    setPhotoProg({ d: 0, t: todo.length });
    let done = 0;
    let hit = 0;
    try {
      const queue = [...todo];
      const worker = async () => {
        while (queue.length) {
          const p = queue.shift();
          if (!p) return;
          const out = await lookupCode(shop.id, p.barcode || '');
          done += 1;
          setPhotoProg({ d: done, t: todo.length });
          if (out.image) {
            await setProductImage(p.id, out.image);
            hit += 1;
            setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, image_url: out.image || null } : x)));
          }
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      toast(hit ? t('det.photosDone', { n: hit }) : t('det.photosNone'), hit ? 'success' : 'info');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setPhotoBusy(false);
      setPhotoProg(null);
    }
  };

  const removeProduct = async (p: Product) => {
    if (!window.confirm(`${t('inv.deleteConfirm')}\n\n${p.name}`)) return;
    try {
      await deleteProduct(p.id);
      toast(t('inv.productDeleted'), 'info');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const openAdjust = (p: Product) => {
    setAdjustFor(p);
    setAdjType('in');
    setAdjQty('1');
    setAdjNote('');
  };

  const adjPreview = useMemo(() => {
    if (!adjustFor) return 0;
    const cur = Number(adjustFor.stock);
    const q = Number(adjQty) || 0;
    if (adjType === 'in') return cur + q;
    if (adjType === 'out') return cur - q;
    return q;
  }, [adjustFor, adjType, adjQty]);

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustFor) return;
    if (adjType !== 'set' && (Number(adjQty) || 0) <= 0) return toast(t('inv.adjustQty'), 'error');
    setSaving(true);
    try {
      await adjustStock(adjustFor.id, adjType, Number(adjQty) || 0, adjNote.trim());
      toast(t('inv.stockAdjusted'));
      setAdjustFor(null);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  /* -------------------------- category ops -------------------------- */
  const saveCategoryForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cForm.name.trim()) return toast(t('inv.categoryName'), 'error');
    setSaving(true);
    try {
      await saveCategory(shop.id, {
        id: cForm.id || undefined,
        name: cForm.name.trim(),
        name_hi: cForm.name_hi.trim() || null,
        name_hinglish: cForm.name_hinglish.trim() || null,
        color: cForm.color,
      });
      toast(t('inv.categorySaved'));
      setCatModal(false);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeCategory = async (c: Category) => {
    if (!window.confirm(`${t('inv.categoryDeleteConfirm')}\n\n${tp(c)}`)) return;
    try {
      await deleteCategory(c.id);
      toast(t('inv.categoryDeleted'), 'info');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('inv.title')}
        sub={t('inv.subtitle', { n: products.length, value: inr(stockValue) })}
        actions={
          <>
            <Tabs
              tabs={[
                { id: 'products' as TabId, label: t('inv.tabProducts'), count: products.length },
                { id: 'categories' as TabId, label: t('inv.tabCategories'), count: categories.length },
                { id: 'movements' as TabId, label: t('inv.tabMovements') },
              ]}
              active={tab}
              onChange={setTab}
            />
            {tab === 'products' && can('inventory_write') && (
              <Button variant="secondary" onClick={fetchPhotos} loading={photoBusy}>
                <ImagePlus className="h-4 w-4" />
                {photoProg ? `${photoProg.d}/${photoProg.t}` : t('det.fetchPhotos')}
              </Button>
            )}
            {tab === 'products' && can('inventory_write') && (
              <Button variant="secondary" onClick={() => setImpOpen(true)}>
                <FileSpreadsheet className="h-4 w-4" />
                {t('imp.title')}
              </Button>
            )}
            {tab === 'products' && can('inventory_write') && (
              <Button onClick={openNewProduct}>
                <Plus className="h-4 w-4" />
                {t('inv.addProduct')}
              </Button>
            )}
            {tab === 'categories' && can('inventory_write') && (
              <Button
                onClick={() => {
                  setCForm(emptyCategory);
                  setCatModal(true);
                }}
              >
                <Plus className="h-4 w-4" />
                {t('inv.addCategory')}
              </Button>
            )}
          </>
        }
      />

      {/* ------------------------------ products ------------------------------ */}
      {tab === 'products' && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('inv.searchPlaceholder')}
                className="h-9 pl-9 text-sm"
              />
            </div>
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              {(
                [
                  ['all', t('common.all')],
                  ['low', t('inv.filterLow')],
                  ['out', t('inv.filterOut')],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setStockFilter(id)}
                  className={cn(
                    'rounded-lg px-2.5 py-1.5 text-xs font-bold transition',
                    stockFilter === id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            {(can('inventory_delete') || showInactive) && (
              <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-500">
                <input
                  type="checkbox"
                  checked={showInactive}
                  onChange={(e) => setShowInactive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                {t('inv.showInactive')}
              </label>
            )}
          </div>

          {filtered.length === 0 ? (
            <EmptyState icon={<Package className="h-8 w-8" />} title={t('inv.noProducts')} />
          ) : (
            <div className="thin-scroll overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-xs tracking-wide text-slate-500 uppercase">
                    <th className="px-4 py-2.5 font-bold">{t('inv.productName')}</th>
                    <th className="px-3 py-2.5 font-bold">{t('inv.category')}</th>
                    <th className="px-3 py-2.5 text-right font-bold">{t('inv.salePrice')}</th>
                    <th className="px-3 py-2.5 text-right font-bold">{t('inv.stock')}</th>
                    <th className="px-3 py-2.5 text-right font-bold">{t('inv.stockValue')}</th>
                    <th className="px-4 py-2.5 text-right font-bold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p) => {
                    const low = Number(p.stock) <= Number(p.min_stock);
                    const out = Number(p.stock) <= 0;
                    return (
                      <tr key={p.id} className="border-b border-slate-50 transition hover:bg-slate-50/60">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            {p.image_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={p.image_url} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-slate-200" />
                            ) : (
                              <span
                                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[10px] font-black text-white"
                                style={{ background: p.category_id ? catMap.get(p.category_id)?.color || '#94a3b8' : '#cbd5e1' }}
                              >
                                {tp(p).slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="max-w-[220px] truncate font-bold text-slate-800">{tp(p)}</p>
                              <p className="text-[11px] text-slate-400">
                                {p.rack_id ? `${racks.find((r) => r.id === p.rack_id)?.code || '—'} · ` : ''}
                                {p.sku || '—'}
                                {p.hsn ? ` · HSN ${p.hsn}` : ''}
                                {p.is_service ? ` · ${t('pos.service')}` : ''}
                                {p.is_active ? '' : ` · ${t('common.inactive')}`}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-500">
                          {p.category_id ? tp(catMap.get(p.category_id)) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <p className="font-bold text-slate-800">{inr(p.sale_price)}</p>
                          <p className="text-[11px] text-slate-400">
                            R {inr(p.sale_price_r)} · W {inr(p.sale_price_w)}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {p.is_service ? (
                            <Badge tone="violet">{t('pos.service')}</Badge>
                          ) : (
                            <Badge tone={out ? 'rose' : low ? 'amber' : 'emerald'}>
                              {num(p.stock)} {p.unit}
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-600">
                          {inr(Number(p.stock) * Number(p.purchase_price))}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => openAdjust(p)}
                              title={t('inv.adjustStock')}
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-indigo-50 hover:text-indigo-600"
                            >
                              <SlidersHorizontal className="h-4 w-4" />
                            </button>
                            {can('inventory_write') && (
                              <button
                                onClick={() => openEditProduct(p)}
                                title={t('common.edit')}
                                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                            )}
                            {can('inventory_delete') && (
                              <button
                                onClick={() => removeProduct(p)}
                                title={t('common.delete')}
                                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* ----------------------------- categories --------------------------- */}
      {tab === 'categories' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => {
            const count = products.filter((p) => p.category_id === c.id).length;
            return (
              <Card key={c.id} className="flex items-center justify-between gap-3 p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white" style={{ background: c.color }}>
                    <Layers className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-800">{tp(c)}</p>
                    <p className="text-xs text-slate-400">{t('inv.productsCount', { n: count })}</p>
                  </div>
                </div>
                {can('inventory_delete') && (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setCForm({ id: c.id, name: c.name, name_hi: c.name_hi || '', name_hinglish: c.name_hinglish || '', color: c.color });
                        setCatModal(true);
                      }}
                      className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => removeCategory(c)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </Card>
            );
          })}
          {categories.length === 0 && (
            <Card className="sm:col-span-2 lg:col-span-3">
              <EmptyState icon={<Layers className="h-8 w-8" />} title={t('inv.addCategory')} />
            </Card>
          )}
        </div>
      )}

      {/* ----------------------------- movements ---------------------------- */}
      {tab === 'movements' && (
        <Card className="overflow-hidden">
          {movements.length === 0 ? (
            <EmptyState icon={<History className="h-8 w-8" />} title={t('inv.movementsEmpty')} />
          ) : (
            <div className="thin-scroll overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] tracking-wide text-slate-400 uppercase">
                    <th className="px-4 py-2.5 font-bold">{t('common.date')}</th>
                    <th className="px-3 py-2.5 font-bold">{t('inv.productName')}</th>
                    <th className="px-3 py-2.5 font-bold">{t('common.status')}</th>
                    <th className="px-3 py-2.5 text-right font-bold">{t('common.qty')}</th>
                    <th className="px-3 py-2.5 text-right font-bold">{t('inv.newStock')}</th>
                    <th className="px-4 py-2.5 font-bold">{t('common.notes')}</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => {
                    const positive = Number(m.qty) >= 0;
                    const tone =
                      m.type === 'sale' || m.type === 'adjust_out' ? 'rose' : m.type === 'purchase' ? 'emerald' : 'indigo';
                    return (
                      <tr key={m.id} className="border-b border-slate-50 hover:bg-slate-50/60">
                        <td className="px-4 py-2.5 text-xs whitespace-nowrap text-slate-500">{fmtDateTime(m.created_at, lang)}</td>
                        <td className="px-3 py-2.5">
                          <p className="max-w-[200px] truncate font-bold text-slate-700">{tp(m.product)}</p>
                          <p className="text-[10px] text-slate-400">{m.product?.sku || ''}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge tone={tone}>{t(`inv.type.${m.type}`)}</Badge>
                        </td>
                        <td className={cn('px-3 py-2.5 text-right font-extrabold', positive ? 'text-emerald-600' : 'text-rose-600')}>
                          {positive ? '+' : ''}
                          {num(m.qty)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-600">{num(m.stock_after)}</td>
                        <td className="max-w-[160px] truncate px-4 py-2.5 text-xs text-slate-400">{m.note || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* ------------------------------ import ------------------------------ */}
      <Modal
        open={impOpen}
        onClose={() => setImpOpen(false)}
        title={t('imp.title')}
        sub={t('imp.hint')}
        size="md"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <Button variant="secondary" onClick={downloadSample} className="text-xs">
              {t('imp.sample')}
            </Button>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setImpOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button form="imp-form" type="submit" loading={impBusy}>
                {t('imp.upload')}
              </Button>
            </div>
          </div>
        }
      >
        <form id="imp-form" onSubmit={importCsv} className="space-y-3">
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setImpText(await f.text());
            }}
            className="block w-full cursor-pointer rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500 ring-1 ring-slate-200 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
          />
          <Field label={t('imp.paste')}>
            <textarea
              value={impText}
              onChange={(e) => setImpText(e.target.value)}
              rows={7}
              className="w-full rounded-xl border-0 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700 ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </Field>
        </form>
      </Modal>

      {/* --------------------------- product modal -------------------------- */}
      <Modal
        open={productModal}
        onClose={() => setProductModal(false)}
        title={pForm.id ? t('inv.editProduct') : t('inv.newProduct')}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setProductModal(false)}>
              {t('common.cancel')}
            </Button>
            <Button form="product-form" type="submit" loading={saving}>
              {t('common.save')}
            </Button>
          </>
        }
      >
        <form id="product-form" onSubmit={saveProductForm} className="grid gap-3.5 sm:grid-cols-2">
          {anyAuto && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 sm:col-span-2">
              {t('det.autoLegend')}
            </p>
          )}
          <Field
            label={
              <>
                {t('inv.productName')}
                {chip('name')}
              </>
            }
            required
            className="sm:col-span-2"
          >
            <Input
              value={pForm.name}
              onChange={(e) => {
                setPForm({ ...pForm, name: e.target.value });
                clearAuto('name');
              }}
              className={autoCls('name')}
              placeholder="Reynolds 045 Gel Pen (Blue)"
            />
          </Field>
          <Field
            label={
              <>
                {t('inv.productNameHi')}
                {chip('name_hi')}
              </>
            }
          >
            <Input
              value={pForm.name_hi}
              onChange={(e) => {
                setPForm({ ...pForm, name_hi: e.target.value });
                clearAuto('name_hi');
              }}
              className={autoCls('name_hi')}
              placeholder="रेनोल्ड्स 045 जेल पेन (नीला)"
            />
          </Field>
          <Field
            label={
              <>
                {t('inv.productNameHinglish')}
                {chip('name_hinglish')}
              </>
            }
          >
            <Input
              value={pForm.name_hinglish}
              onChange={(e) => {
                setPForm({ ...pForm, name_hinglish: e.target.value });
                clearAuto('name_hinglish');
              }}
              className={autoCls('name_hinglish')}
              placeholder="Reynolds 045 Gel Pen (Neela)"
            />
          </Field>
          <Field label={t('inv.sku')}>
            <Input value={pForm.sku} onChange={(e) => setPForm({ ...pForm, sku: e.target.value })} placeholder="PEN-045B" />
          </Field>
          <Field
            label={
              <>
                {t('inv.barcode')}
                {chip('barcode')}
              </>
            }
            hint={t('det.hint')}
          >
            <div className="flex gap-2">
              <Input
                value={pForm.barcode}
                onChange={(e) => {
                  setPForm({ ...pForm, barcode: e.target.value });
                  clearAuto('barcode');
                }}
                className={autoCls('barcode')}
                placeholder="8901234567890"
              />
              <Button type="button" variant="secondary" size="sm" onClick={() => setScanOpen(true)} className="shrink-0">
                <ScanLine className="h-4 w-4" />
                {t('det.scan')}
              </Button>
            </div>
          </Field>
          <Field
            label={
              <>
                {t('pos.productImage')}
                {chip('image_url')}
              </>
            }
            hint={t('pos.imageHint')}
            className="sm:col-span-2"
          >
            <ImageUpload
              value={pForm.image_url}
              onChange={(v) => {
                setPForm({ ...pForm, image_url: v });
                clearAuto('image_url');
              }}
            />
          </Field>
          <Field
            label={
              <>
                {t('inv.category')}
                {chip('category_id')}
              </>
            }
          >
            <Select
              value={pForm.category_id}
              onChange={(e) => {
                setPForm({ ...pForm, category_id: e.target.value });
                clearAuto('category_id');
              }}
              className={autoCls('category_id')}
            >
              <option value="">—</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {tp(c)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('inv.rack')}>
            <Select value={pForm.rack_id} onChange={(e) => setPForm({ ...pForm, rack_id: e.target.value })}>
              <option value="">—</option>
              {racks.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code}
                  {r.name ? ` · ${r.name}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('inv.supplier')}>
            <Select value={pForm.supplier_id} onChange={(e) => setPForm({ ...pForm, supplier_id: e.target.value })}>
              <option value="">—</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('inv.unit')}>
            <Select value={pForm.unit} onChange={(e) => setPForm({ ...pForm, unit: e.target.value })}>
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {t(`unit.${u}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={
              <>
                {t('inv.gst')}
                {chip('gst_percent')}
              </>
            }
          >
            <Input
              type="number"
              step="0.01"
              value={pForm.gst_percent}
              onChange={(e) => {
                setPForm({ ...pForm, gst_percent: e.target.value });
                clearAuto('gst_percent');
              }}
              className={autoCls('gst_percent')}
            />
          </Field>
          <Field
            label={
              <>
                {t('inv.hsn')}
                {chip('hsn')}
              </>
            }
            hint={t('rep.hsn')}
          >
            <Input
              value={pForm.hsn}
              onChange={(e) => {
                setPForm({ ...pForm, hsn: e.target.value });
                clearAuto('hsn');
              }}
              className={autoCls('hsn')}
              placeholder="9608"
            />
          </Field>
          <label className="flex items-start gap-2 pt-5 text-sm font-semibold text-slate-600 sm:col-span-2">
            <input
              type="checkbox"
              checked={pForm.is_service}
              onChange={(e) => setPForm({ ...pForm, is_service: e.target.checked, gst_percent: pForm.gst_percent || '18' })}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <span>
              {t('inv.isService')}
              <span className="block text-[11px] font-normal text-slate-400">{t('inv.serviceHint')}</span>
            </span>
          </label>
          <Field label={t('inv.purchasePrice')}>
            <Input type="number" step="0.01" value={pForm.purchase_price} onChange={(e) => setPForm({ ...pForm, purchase_price: e.target.value })} placeholder="0" />
          </Field>
          <Field label={t('inv.salePrice')} hint={t('tier.normal')}>
            <Input type="number" min={0} step="0.01" value={pForm.sale_price} onChange={(e) => setPForm({ ...pForm, sale_price: e.target.value })} placeholder="0" />
          </Field>
          <Field label={t('inv.priceRetail')}>
            <Input type="number" min={0} step="0.01" value={pForm.sale_price_r} onChange={(e) => setPForm({ ...pForm, sale_price_r: e.target.value })} placeholder={pForm.sale_price || '0'} />
          </Field>
          <Field label={t('inv.priceWholesale')}>
            <Input type="number" min={0} step="0.01" value={pForm.sale_price_w} onChange={(e) => setPForm({ ...pForm, sale_price_w: e.target.value })} placeholder={pForm.sale_price || '0'} />
          </Field>
          <p className="text-[11px] leading-relaxed text-slate-400 sm:col-span-2">{t('inv.priceHint')}</p>
          <Field label={t('inv.mrp')}>
            <Input type="number" step="0.01" value={pForm.mrp} onChange={(e) => setPForm({ ...pForm, mrp: e.target.value })} placeholder="0" />
          </Field>
          {!pForm.id && (
            <Field label={t('inv.stock')} hint={t('inv.adjustStock')}>
              <Input type="number" step="0.01" value={pForm.stock} onChange={(e) => setPForm({ ...pForm, stock: e.target.value })} />
            </Field>
          )}
          <Field label={t('inv.minStock')}>
            <Input type="number" step="0.01" value={pForm.min_stock} onChange={(e) => setPForm({ ...pForm, min_stock: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2 pt-5 text-sm font-semibold text-slate-600 sm:col-span-2">
            <input
              type="checkbox"
              checked={pForm.is_active}
              onChange={(e) => setPForm({ ...pForm, is_active: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            {t('common.active')}
          </label>
        </form>
      </Modal>

      <Scanner open={scanOpen} onClose={() => setScanOpen(false)} onDetected={onScanFill} continuous={false} />

      {/* --------------------------- adjust modal --------------------------- */}
      <Modal
        open={!!adjustFor}
        onClose={() => setAdjustFor(null)}
        title={t('inv.adjustTitle', { name: adjustFor ? tp(adjustFor) : '' })}
        sub={`${t('inv.currentStock')}: ${adjustFor ? `${num(adjustFor.stock)} ${adjustFor.unit}` : ''}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjustFor(null)}>
              {t('common.cancel')}
            </Button>
            <Button form="adjust-form" type="submit" loading={saving}>
              {t('common.save')}
            </Button>
          </>
        }
      >
        <form id="adjust-form" onSubmit={submitAdjust} className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['in', t('inv.adjustIn'), <ArrowUpCircle key="i" className="h-4 w-4" />],
                ['out', t('inv.adjustOut'), <ArrowDownCircle key="o" className="h-4 w-4" />],
                ['set', t('inv.adjustSet'), <Boxes key="s" className="h-4 w-4" />],
              ] as const
            ).map(([id, label, icon]) => (
              <button
                type="button"
                key={id}
                onClick={() => setAdjType(id)}
                className={cn(
                  'flex flex-col items-center gap-1 rounded-xl px-2 py-2.5 text-[11px] font-bold transition',
                  adjType === id ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                )}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
          <Field label={t('inv.adjustQty')}>
            <Input type="number" step="0.01" min={0} value={adjQty} onChange={(e) => setAdjQty(e.target.value)} className="text-lg font-extrabold" />
          </Field>
          <Field label={t('inv.adjustNote')}>
            <Input value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder="Damaged / found / counting…" />
          </Field>
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
            <span className="font-semibold text-slate-500">{t('inv.newStock')}</span>
            <span className={cn('text-lg font-black', adjPreview < 0 ? 'text-rose-600' : 'text-slate-900')}>
              {num(adjPreview)} {adjustFor?.unit}
            </span>
          </div>
        </form>
      </Modal>

      {/* -------------------------- category modal -------------------------- */}
      <Modal
        open={catModal}
        onClose={() => setCatModal(false)}
        title={cForm.id ? t('inv.editCategory') : t('inv.addCategory')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCatModal(false)}>
              {t('common.cancel')}
            </Button>
            <Button form="category-form" type="submit" loading={saving}>
              {t('common.save')}
            </Button>
          </>
        }
      >
        <form id="category-form" onSubmit={saveCategoryForm} className="space-y-3.5">
          <Field label={t('inv.categoryName')} required>
            <Input value={cForm.name} onChange={(e) => setCForm({ ...cForm, name: e.target.value })} placeholder="Pens & Pencils" />
          </Field>
          <Field label={t('inv.categoryNameHi')}>
            <Input value={cForm.name_hi} onChange={(e) => setCForm({ ...cForm, name_hi: e.target.value })} placeholder="पेन और पेंसिल" />
          </Field>
          <Field label={t('inv.categoryNameHinglish')}>
            <Input value={cForm.name_hinglish} onChange={(e) => setCForm({ ...cForm, name_hinglish: e.target.value })} placeholder="Pen aur Pencil" />
          </Field>
          <Field label={t('inv.color')}>
            <div className="flex flex-wrap items-center gap-2">
              {COLORS.map((col) => (
                <button
                  type="button"
                  key={col}
                  onClick={() => setCForm({ ...cForm, color: col })}
                  className={cn(
                    'h-7 w-7 rounded-full ring-offset-2 transition',
                    cForm.color === col ? 'ring-2 ring-slate-900' : 'hover:scale-110'
                  )}
                  style={{ background: col }}
                />
              ))}
              <input
                type="color"
                value={cForm.color}
                onChange={(e) => setCForm({ ...cForm, color: e.target.value })}
                className="h-8 w-10 cursor-pointer rounded-lg border border-slate-200 bg-white p-0.5"
              />
            </div>
          </Field>
        </form>
      </Modal>
    </div>
  );
}