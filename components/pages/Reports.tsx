'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Boxes,
  Download,
  FileSpreadsheet,
  IndianRupee,
  PackageX,
  Percent,
  ReceiptText,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, SectionTitle, Spinner, StatCard, cn } from '../ui';
import { useApp } from '../../lib/app-context';
import { useI18n } from '../../lib/i18n';
import { dailySales, listExpenses, listProducts, listSaleItemsOfSales, listSales, topProducts } from '../../lib/db';
import { downloadFile, inr, isoDaysAgo, num, startOfMonthISO, startOfWeekISO, toCSV, todayISO } from '../../lib/format';
import type { DailySale, Expense, Product, Sale, SaleItem, TopProduct } from '../../lib/types';

type Preset = 'week' | 'month' | '30d' | 'custom';

function localDay(ts: string): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function Reports() {
  const { t, tp, lang } = useI18n();
  const { shop, toast } = useApp();

  const [preset, setPreset] = useState<Preset>('30d');
  const [from, setFrom] = useState(isoDaysAgo(29));
  const [to, setTo] = useState(todayISO());

  const [loading, setLoading] = useState(true);
  const [daily, setDaily] = useState<DailySale[]>([]);
  const [top, setTop] = useState<TopProduct[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<SaleItem[]>([]);
  const [sold60, setSold60] = useState<Set<string>>(new Set());

  const applyPreset = (p: Preset) => {
    setPreset(p);
    const today = todayISO();
    if (p === 'week') {
      setFrom(startOfWeekISO());
      setTo(today);
    } else if (p === 'month') {
      setFrom(startOfMonthISO());
      setTo(today);
    } else if (p === '30d') {
      setFrom(isoDaysAgo(29));
      setTo(today);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [d, tp8, sls, exps, prods, sold] = await Promise.all([
        dailySales(from, to),
        topProducts(from, to, 10),
        listSales(shop.id, 1000),
        listExpenses(shop.id, 1000),
        listProducts(shop.id),
        topProducts(isoDaysAgo(59), todayISO(), 500),
      ]);
      setDaily(d);
      setTop(tp8);
      setSales(sls);
      setExpenses(exps);
      setProducts(prods);
      setSold60(new Set(sold.map((x) => x.product_id).filter((x): x is string => !!x)));
      const ids = sls
        .filter((x) => localDay(x.created_at) >= from && localDay(x.created_at) <= to)
        .map((x) => x.id);
      setItems(await listSaleItemsOfSales(ids));
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [shop.id, from, to, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  /* --------------------------- aggregates --------------------------- */
  const salesInRange = useMemo(
    () => sales.filter((s) => localDay(s.created_at) >= from && localDay(s.created_at) <= to),
    [sales, from, to]
  );
  const expensesInRange = useMemo(
    () => expenses.filter((e) => String(e.expense_date).slice(0, 10) >= from && String(e.expense_date).slice(0, 10) <= to),
    [expenses, from, to]
  );

  const revenue = salesInRange.reduce((s, x) => s + Number(x.grand_total), 0);
  const profit = salesInRange.reduce((s, x) => s + Number(x.profit), 0);
  const discount = salesInRange.reduce((s, x) => s + Number(x.discount), 0);
  const expTotal = expensesInRange.reduce((s, x) => s + Number(x.amount), 0);
  const net = profit - expTotal;

  const paymentSplit = useMemo(() => {
    type PayMode = 'cash' | 'upi' | 'card' | 'credit';
    const map = new Map<PayMode, { count: number; sum: number }>();
    for (const s of salesInRange) {
      const mode = s.payment_mode as PayMode;
      const cur = map.get(mode) || { count: 0, sum: 0 };
      cur.count++;
      cur.sum += Number(s.grand_total);
      map.set(mode, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].sum - a[1].sum);
  }, [salesInRange]);

  // daily chart series
  const chart = useMemo(() => {
    const map = new Map(daily.map((d) => [String(d.day).slice(0, 10), Number(d.revenue)]));
    const days: { day: string; label: string; revenue: number }[] = [];
    const start = new Date(from + 'T00:00:00');
    const end = new Date(to + 'T00:00:00');
    let cursor = new Date(start);
    let guard = 0;
    while (cursor <= end && guard < 62) {
      const iso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      days.push({
        day: iso,
        label: cursor.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' }),
        revenue: map.get(iso) || 0,
      });
      cursor.setDate(cursor.getDate() + 1);
      guard++;
    }
    return days;
  }, [daily, from, to, lang]);
  const maxRev = Math.max(1, ...chart.map((c) => c.revenue));

  const stockValue = products.reduce((s, p) => s + Number(p.stock) * Number(p.purchase_price), 0);
  const lowStock = products.filter((p) => p.is_active && Number(p.stock) <= Number(p.min_stock));
  const lowStockValue = lowStock.reduce((s, p) => s + Number(p.stock) * Number(p.purchase_price), 0);

  /* --------------------- GST / HSN summary --------------------- */
  const hsnMap = useMemo(() => {
    const m = new Map<string, { hsn: string; taxable: number; tax: number; total: number; qty: number }>();
    for (const it of items) {
      const p = products.find((x) => x.id === it.product_id);
      const hsn = (p?.hsn || '').trim() || '—';
      const cur = m.get(hsn) || { hsn, taxable: 0, tax: 0, total: 0, qty: 0 };
      const total = Number(it.line_total);
      const tax = Number(it.tax_amount);
      cur.taxable += total - tax;
      cur.tax += tax;
      cur.total += total;
      cur.qty += Number(it.qty);
      m.set(hsn, cur);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [items, products]);

  const missingHsn = products.filter((p) => p.is_active && !(p.hsn || '').trim()).length;

  const exportGstr1 = () => {
    const saleMap = new Map(salesInRange.map((s) => [s.id, s]));
    const rows = items
      .filter((it) => saleMap.has(it.sale_id))
      .map((it) => {
        const sale = saleMap.get(it.sale_id)!;
        const p = products.find((x) => x.id === it.product_id);
        const total = Number(it.line_total);
        const tax = Number(it.tax_amount);
        return [
          sale.invoice_no,
          localDay(sale.created_at),
          sale.customer_name || '',
          it.name,
          (p?.hsn || '').trim(),
          it.gst_percent,
          Math.round((total - tax) * 100) / 100,
          Math.round(tax * 100) / 100,
          Math.round(total * 100) / 100,
        ];
      });
    downloadFile(
      `kalamkosh-gstr1-${from}-to-${to}.csv`,
      toCSV(['Invoice', 'Date', 'Customer', 'Item', 'HSN', 'GST%', 'Taxable', 'GST', 'Total'], rows),
      'text/csv'
    );
  };

  /* --------------------- reorder + dead stock --------------------- */
  const rangeDays = Math.max(1, Math.round((new Date(to + 'T00:00:00').getTime() - new Date(from + 'T00:00:00').getTime()) / 86400000) + 1);
  const reorder = useMemo(() => {
    const src = top.length ? top : [];
    return src
      .map((x) => {
        const p = products.find((y) => y.id === x.product_id);
        if (!p || p.is_service) return null;
        const perMonth = (Number(x.qty) * 30) / rangeDays;
        const stock = Number(p.stock);
        const suggest = Math.max(0, Math.ceil(perMonth) - stock);
        return { p, qty: Number(x.qty), perMonth, suggest, cover: perMonth > 0 ? stock / perMonth : 99 };
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
      .sort((a, b) => b.suggest - a.suggest)
      .slice(0, 12);
  }, [top, products, rangeDays]);

  const deadStock = useMemo(
    () =>
      products
        .filter((p) => p.is_active && !p.is_service && Number(p.stock) > 0 && !sold60.has(p.id))
        .map((p) => ({ p, value: Number(p.stock) * Number(p.purchase_price) }))
        .sort((a, b) => b.value - a.value),
    [products, sold60]
  );

  /* ----------------------------- exports ---------------------------- */
  const exportSales = () => {
    const rows = salesInRange.map((s) => [
      s.invoice_no,
      localDay(s.created_at),
      s.customer_name || '',
      s.payment_mode,
      s.subtotal,
      s.discount,
      s.tax_total,
      s.grand_total,
      s.paid_amount,
      s.due_amount,
      s.profit,
      s.cashier?.full_name || '',
    ]);
    downloadFile(
      `kalamkosh-sales-${from}-to-${to}.csv`,
      toCSV(['Invoice', 'Date', 'Customer', 'Mode', 'Subtotal', 'Discount', 'GST', 'Total', 'Paid', 'Due', 'Profit', 'Cashier'], rows),
      'text/csv'
    );
  };

  const exportProducts = () => {
    const catMap = new Map<string, string>();
    void catMap;
    const rows = products.map((p) => [
      p.name,
      p.name_hi || '',
      p.name_hinglish || '',
      p.sku || '',
      p.barcode || '',
      p.unit,
      p.purchase_price,
      p.sale_price,
      p.mrp ?? '',
      p.gst_percent,
      p.stock,
      p.min_stock,
    ]);
    downloadFile(
      `kalamkosh-products-${todayISO()}.csv`,
      toCSV(['Name', 'Name (Hindi)', 'Name (Hinglish)', 'SKU', 'Barcode', 'Unit', 'Purchase', 'Sale', 'MRP', 'GST%', 'Stock', 'Min stock'], rows),
      'text/csv'
    );
  };

  const exportStock = () => {
    const rows = products.map((p) => [
      p.name,
      p.sku || '',
      p.stock,
      p.unit,
      p.purchase_price,
      Number(p.stock) * Number(p.purchase_price),
      Number(p.stock) <= Number(p.min_stock) ? 'LOW' : 'OK',
    ]);
    downloadFile(
      `kalamkosh-stock-${todayISO()}.csv`,
      toCSV(['Product', 'SKU', 'Stock', 'Unit', 'Purchase price', 'Stock value', 'Status'], rows),
      'text/csv'
    );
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
        title={t('rep.title')}
        sub={t('rep.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
            {(
              [
                ['week', t('common.thisWeek')],
                ['month', t('common.thisMonth')],
                ['30d', t('common.last30')],
                ['custom', t('common.custom')],
              ] as [Preset, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => applyPreset(id)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-bold transition',
                  preset === id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {/* date range */}
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field label={t('common.from')} className="w-40">
          <Input
            type="date"
            value={from}
            max={to}
            onChange={(e) => {
              setPreset('custom');
              setFrom(e.target.value);
            }}
          />
        </Field>
        <Field label={t('common.to')} className="w-40">
          <Input
            type="date"
            value={to}
            min={from}
            onChange={(e) => {
              setPreset('custom');
              setTo(e.target.value);
            }}
          />
        </Field>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={exportSales}>
            <Download className="h-3.5 w-3.5" />
            {t('rep.exportSales')}
          </Button>
          <Button size="sm" variant="secondary" onClick={exportProducts}>
            <Download className="h-3.5 w-3.5" />
            {t('rep.exportProducts')}
          </Button>
          <Button size="sm" variant="secondary" onClick={exportStock}>
            <Download className="h-3.5 w-3.5" />
            {t('rep.exportStock')}
          </Button>
        </div>
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label={t('rep.revenue')} value={inr(revenue)} sub={t('sales.count', { n: salesInRange.length })} icon={<IndianRupee className="h-5 w-5" />} tone="indigo" />
        <StatCard label={t('rep.profit')} value={inr(profit)} sub={revenue > 0 ? `${num((profit / revenue) * 100)}% ${t('rep.margin')}` : '—'} icon={<TrendingUp className="h-5 w-5" />} tone="emerald" />
        <StatCard label={t('rep.avgBill')} value={inr(salesInRange.length ? revenue / salesInRange.length : 0)} icon={<ReceiptText className="h-5 w-5" />} tone="violet" />
        <StatCard label={t('rep.discountGiven')} value={inr(discount)} icon={<Percent className="h-5 w-5" />} tone="amber" />
        <StatCard label={t('rep.expenses')} value={inr(expTotal)} sub={t('exp.count', { n: expensesInRange.length })} icon={<Wallet className="h-5 w-5" />} tone="rose" />
        <StatCard label={t('rep.net')} value={inr(net)} sub={t('rep.profit') + ' − ' + t('rep.expenses')} icon={<BarChart3 className="h-5 w-5" />} tone={net >= 0 ? 'emerald' : 'rose'} />
      </div>

      {/* daily chart */}
      <Card className="p-4">
        <SectionTitle title={t('rep.salesTrend')} sub={`${from} → ${to}`} />
        {chart.length === 0 || chart.every((c) => c.revenue === 0) ? (
          <EmptyState icon={<BarChart3 className="h-8 w-8" />} title={t('rep.noSalesInRange')} />
        ) : (
          <div className="thin-scroll flex h-48 items-end gap-1.5 overflow-x-auto pb-1">
            {chart.map((c, i) => {
              const h = Math.max(3, Math.round((c.revenue / maxRev) * 100));
              return (
                <div key={c.day} className="group flex h-full min-w-[26px] flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-[9px] font-bold text-slate-400 opacity-0 transition group-hover:opacity-100">{inr(c.revenue)}</span>
                  <div className="flex w-full flex-1 items-end justify-center">
                    <div
                      className={cn(
                        'kk-bar-rise w-full rounded-t-md',
                        c.revenue > 0 ? 'bg-gradient-to-t from-indigo-600 to-violet-400 group-hover:from-indigo-500 group-hover:to-violet-300' : 'bg-slate-100'
                      )}
                      style={{ height: `${c.revenue > 0 ? h : 3}%`, animationDelay: `${Math.min(i * 30, 600)}ms` }}
                      title={`${c.label}: ${inr(c.revenue)}`}
                    />
                  </div>
                  <span className="text-[9px] font-semibold whitespace-nowrap text-slate-400">{c.label}</span>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* top products */}
        <Card className="p-4 lg:col-span-2">
          <SectionTitle title={t('rep.topProducts')} />
          {top.length === 0 ? (
            <EmptyState title={t('rep.noSalesInRange')} />
          ) : (
            <div className="thin-scroll overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-[11px] tracking-wide text-slate-400 uppercase">
                    <th className="pb-2 font-bold">#</th>
                    <th className="pb-2 font-bold">{t('receipt.item')}</th>
                    <th className="pb-2 text-right font-bold">{t('rep.qtySold')}</th>
                    <th className="pb-2 text-right font-bold">{t('rep.revenueShort')}</th>
                    <th className="pb-2 text-right font-bold">{t('rep.profitShort')}</th>
                  </tr>
                </thead>
                <tbody>
                  {top.map((p, i) => (
                    <tr key={`${p.product_id}-${i}`} className="border-b border-slate-50">
                      <td className="py-2.5 pr-2">
                        <span className="grid h-6 w-6 place-items-center rounded-lg bg-indigo-50 text-[11px] font-black text-indigo-600">{i + 1}</span>
                      </td>
                      <td className="max-w-[220px] truncate py-2.5 font-bold text-slate-700">{tp(p)}</td>
                      <td className="py-2.5 text-right text-slate-500">{num(p.qty)}</td>
                      <td className="py-2.5 text-right font-bold text-slate-800">{inr(p.revenue)}</td>
                      <td className="py-2.5 text-right font-semibold text-emerald-600">{inr(p.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* payment split + stock */}
        <div className="space-y-4">
          <Card className="p-4">
            <SectionTitle title={t('rep.paymentSplit')} />
            {paymentSplit.length === 0 ? (
              <EmptyState title={t('rep.noSalesInRange')} />
            ) : (
              <div className="space-y-3">
                {paymentSplit.map(([mode, v]) => {
                  const p = revenue > 0 ? Math.round((v.sum / revenue) * 100) : 0;
                  return (
                    <div key={mode}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-600">{t(`sales.mode.${mode}`)}</span>
                        <span className="font-semibold text-slate-400">
                          {inr(v.sum)} · {p}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={cn(
                            'h-full rounded-full',
                            mode === 'cash' ? 'bg-emerald-500' : mode === 'upi' ? 'bg-indigo-500' : mode === 'card' ? 'bg-violet-500' : 'bg-amber-500'
                          )}
                          style={{ width: `${p}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-4">
            <SectionTitle title={t('rep.stockValuation')} />
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-violet-50 text-violet-600">
                <Boxes className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xl font-black text-slate-900">{inr(stockValue)}</p>
                <p className="text-xs text-slate-400">{t('inv.subtitle', { n: products.length, value: inr(stockValue) })}</p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-rose-50 px-3 py-2 text-xs">
              <span className="font-semibold text-rose-700">
                {t('dash.lowStock')}: {lowStock.length}
              </span>
              <Badge tone="rose">{inr(lowStockValue)}</Badge>
            </div>
          </Card>
        </div>
      </div>

      {/* reorder + dead stock */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle title={t('rep.reorder')} sub={t('rep.cover')} />
          {reorder.length === 0 ? (
            <EmptyState title={t('rep.noSalesInRange')} />
          ) : (
            <div className="thin-scroll overflow-x-auto">
              <table className="w-full min-w-[420px] text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-[11px] tracking-wide text-slate-400 uppercase">
                    <th className="pb-2 font-bold">{t('receipt.item')}</th>
                    <th className="pb-2 text-right font-bold">{t('inv.stock')}</th>
                    <th className="pb-2 text-right font-bold">{t('rep.suggest')}</th>
                  </tr>
                </thead>
                <tbody>
                  {reorder.map((r) => (
                    <tr key={r.p.id} className="border-b border-slate-50">
                      <td className="max-w-[200px] truncate py-2.5 font-bold text-slate-700">{tp(r.p)}</td>
                      <td className="py-2.5 text-right text-slate-500">{num(r.p.stock)}</td>
                      <td className="py-2.5 text-right">
                        {r.suggest > 0 ? <Badge tone="amber">{num(r.suggest)}</Badge> : <span className="text-slate-300">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="p-4">
          <SectionTitle title={t('rep.deadStock')} sub={inr(deadStock.reduce((sum, d) => sum + d.value, 0))} />
          {deadStock.length === 0 ? (
            <EmptyState icon={<Boxes className="h-8 w-8" />} title={t('rep.noSalesInRange')} />
          ) : (
            <div className="thin-scroll max-h-64 space-y-2 overflow-y-auto pr-1">
              {deadStock.slice(0, 15).map(({ p, value }) => (
                <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-800">{tp(p)}</p>
                    <p className="text-[11px] text-slate-400">
                      {num(p.stock)} {p.unit} · {t('rep.days')}: {t('rep.never')}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-extrabold text-slate-700">{inr(value)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* GST / HSN summary */}
      <Card className="p-4">
        <SectionTitle
          title={t('rep.hsn')}
          sub={missingHsn > 0 ? t('rep.noHsn', { n: missingHsn }) : `${from} → ${to}`}
          action={
            <Button size="sm" variant="secondary" onClick={exportGstr1} disabled={!items.length}>
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {t('rep.gstr1')}
            </Button>
          }
        />
        {hsnMap.length === 0 ? (
          <EmptyState icon={<ReceiptText className="h-8 w-8" />} title={t('rep.noSalesInRange')} />
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] tracking-wide text-slate-400 uppercase">
                  <th className="pb-2 font-bold">{t('rep.hsnCode')}</th>
                  <th className="pb-2 text-right font-bold">{t('rep.taxable')}</th>
                  <th className="pb-2 text-right font-bold">{t('rep.taxRate')}</th>
                  <th className="pb-2 text-right font-bold">{t('inv.gst')}</th>
                  <th className="pb-2 text-right font-bold">{t('common.total')}</th>
                </tr>
              </thead>
              <tbody>
                {hsnMap.map((row) => (
                  <tr key={row.hsn} className="border-b border-slate-50">
                    <td className="py-2.5 font-bold text-slate-700">{row.hsn}</td>
                    <td className="py-2.5 text-right text-slate-600">{inr(row.taxable)}</td>
                    <td className="py-2.5 text-right text-slate-400">
                      {row.taxable > 0 ? `${num((row.tax / row.taxable) * 100)}%` : '—'}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-indigo-600">{inr(row.tax)}</td>
                    <td className="py-2.5 text-right font-extrabold text-slate-800">{inr(row.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}