'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CalendarCheck,
  IndianRupee,
  Package,
  Plus,
  ReceiptText,
  ShoppingCart,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, SectionTitle, Spinner, StatCard } from '../ui';
import { useApp } from '../../lib/app-context';
import { useI18n } from '../../lib/i18n';
import {
  dailySales,
  listAttendance,
  listCustomers,
  listExpenses,
  listProducts,
  listSales,
  listSuppliers,
  topProducts,
} from '../../lib/db';
import { fmtDate, fmtTime, inr, isoDaysAgo, num, todayISO } from '../../lib/format';
import type { Attendance, DailySale, Product, Sale, TopProduct } from '../../lib/types';
import type { PageId } from '../AppShell';

export default function Dashboard({ onNavigate }: { onNavigate: (p: PageId) => void }) {
  const { t, tp, lang } = useI18n();
  const { shop, profile, role, can } = useApp();

  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [daily, setDaily] = useState<DailySale[]>([]);
  const [top, setTop] = useState<TopProduct[]>([]);
  const [customerDue, setCustomerDue] = useState(0);
  const [supplierDue, setSupplierDue] = useState(0);
  const [todayExpenses, setTodayExpenses] = useState(0);
  const [attendance, setAttendance] = useState<Attendance[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const today = todayISO();
      const weekAgo = isoDaysAgo(6);
      const [prods, sls, dly, tp8, custs, sups] = await Promise.all([
        listProducts(shop.id),
        listSales(shop.id, 200),
        dailySales(weekAgo, today),
        topProducts(weekAgo, today, 5),
        listCustomers(shop.id),
        listSuppliers(shop.id),
      ]);
      setProducts(prods);
      setSales(sls);
      setDaily(dly);
      setTop(tp8);
      setCustomerDue(custs.reduce((s, c) => s + Math.max(Number(c.balance), 0), 0));
      setSupplierDue(sups.reduce((s, x) => s + Math.max(Number(x.balance), 0), 0));

      if (can('expenses')) {
        try {
          const exps = await listExpenses(shop.id, 100);
          setTodayExpenses(
            exps.filter((e) => String(e.expense_date).slice(0, 10) === today).reduce((s, e) => s + Number(e.amount), 0)
          );
        } catch {
          setTodayExpenses(0);
        }
        try {
          const att = await listAttendance(shop.id, today, today);
          setAttendance(att);
        } catch {
          setAttendance([]);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [shop.id, can]);

  useEffect(() => {
    void load();
  }, [load]);

  const today = todayISO();
  const todaySales = useMemo(
    () => sales.filter((s) => new Date(s.created_at).toISOString().slice(0, 10) === today || localDay(s.created_at) === today),
    [sales, today]
  );
  const todayRevenue = todaySales.reduce((s, x) => s + Number(x.grand_total), 0);
  const todayProfit = todaySales.reduce((s, x) => s + Number(x.profit), 0);
  const stockValue = products.reduce((s, p) => s + Number(p.stock) * Number(p.purchase_price), 0);
  const lowStock = useMemo(
    () =>
      products
        .filter((p) => p.is_active && Number(p.stock) <= Number(p.min_stock))
        .sort((a, b) => Number(a.stock) - Number(b.stock)),
    [products]
  );

  // 7-day chart data (fill missing days)
  const chart = useMemo(() => {
    const map = new Map(daily.map((d) => [String(d.day).slice(0, 10), d]));
    const days: { day: string; label: string; revenue: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const iso = isoDaysAgo(i);
      const d = map.get(iso);
      const dt = new Date();
      dt.setDate(dt.getDate() - i);
      days.push({
        day: iso,
        label: dt.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short' }),
        revenue: Number(d?.revenue ?? 0),
      });
    }
    return days;
  }, [daily, lang]);
  const maxRev = Math.max(1, ...chart.map((c) => c.revenue));

  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('dash.morning') : hour < 17 ? t('dash.afternoon') : t('dash.evening');

  const presentCount = attendance.filter((a) => a.status === 'present' || a.status === 'half_day').length;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* greeting */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            {greeting}, {profile.full_name.split(' ')[0]} <span className="inline-block origin-bottom-right animate-[kk-pop_0.6s_ease]">👋</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t('dash.subtitle', { shop: shop.name })} · {fmtDate(new Date(), lang)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('pos') && (
            <Button onClick={() => onNavigate('pos')}>
              <ShoppingCart className="h-4 w-4" />
              {t('dash.newSale')}
            </Button>
          )}
          {can('inventory_write') && (
            <Button variant="secondary" onClick={() => onNavigate('inventory')}>
              <Plus className="h-4 w-4" />
              {t('dash.addProduct')}
            </Button>
          )}
          {can('expenses') && (
            <Button variant="secondary" onClick={() => onNavigate('expenses')}>
              <Wallet className="h-4 w-4" />
              {t('dash.addExpense')}
            </Button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label={t('dash.todaySales')}
          value={inr(todayRevenue)}
          sub={t('dash.invoices', { n: todaySales.length })}
          icon={<IndianRupee className="h-5 w-5" />}
          tone="indigo"
        />
        <StatCard
          label={t('dash.todayProfit')}
          value={inr(todayProfit)}
          sub={todayRevenue > 0 ? `${num((todayProfit / todayRevenue) * 100)}% ${t('rep.margin')}` : '—'}
          icon={<TrendingUp className="h-5 w-5" />}
          tone="emerald"
        />
        <StatCard
          label={t('dash.stockValue')}
          value={inr(stockValue)}
          sub={`${products.length} ${t('common.items')}`}
          icon={<Boxes className="h-5 w-5" />}
          tone="violet"
        />
        <StatCard
          label={t('dash.lowStock')}
          value={lowStock.length}
          sub={lowStock.length ? lowStock[0] ? tp(lowStock[0]) : '' : t('dash.allStockOk')}
          icon={<AlertTriangle className="h-5 w-5" />}
          tone={lowStock.length ? 'rose' : 'emerald'}
        />
        <StatCard
          label={t('dash.customerDue')}
          value={inr(customerDue)}
          sub={t('cus.totalDue')}
          icon={<Users className="h-5 w-5" />}
          tone="amber"
        />
        <StatCard
          label={t('dash.supplierDue')}
          value={inr(supplierDue)}
          sub={t('pur.payable')}
          icon={<Wallet className="h-5 w-5" />}
          tone="sky"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* sales trend */}
        <Card className="p-4 lg:col-span-2">
          <SectionTitle
            title={t('dash.salesTrend')}
            action={
              <Badge tone="indigo">
                {inr(chart.reduce((s, c) => s + c.revenue, 0))} · 7d
              </Badge>
            }
          />
          <div className="flex h-44 items-end gap-2 sm:gap-3">
            {chart.map((c, i) => {
              const h = Math.max(4, Math.round((c.revenue / maxRev) * 100));
              const isToday = c.day === today;
              return (
                <div key={c.day} className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span className="text-[10px] font-bold text-slate-400 opacity-0 transition group-hover:opacity-100">
                    {c.revenue > 0 ? inr(c.revenue) : ''}
                  </span>
                  <div className="flex w-full flex-1 items-end justify-center">
                    <div
                      className={`kk-bar-rise w-full max-w-[42px] rounded-t-lg transition-all ${
                        isToday
                          ? 'bg-gradient-to-t from-indigo-600 to-violet-500 shadow-md shadow-indigo-200'
                          : c.revenue > 0
                          ? 'bg-gradient-to-t from-indigo-200 to-indigo-300 group-hover:from-indigo-300 group-hover:to-indigo-400'
                          : 'bg-slate-100'
                      }`}
                      style={{ height: `${c.revenue > 0 ? h : 4}%`, animationDelay: `${i * 60}ms` }}
                      title={`${c.label}: ${inr(c.revenue)}`}
                    />
                  </div>
                  <span className={`text-[10px] font-semibold ${isToday ? 'text-indigo-600' : 'text-slate-400'}`}>{c.label}</span>
                </div>
              );
            })}
          </div>
        </Card>

        {/* low stock */}
        <Card className="flex flex-col p-4">
          <SectionTitle
            title={t('dash.lowStockList')}
            action={
              <button onClick={() => onNavigate('inventory')} className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700">
                {t('dash.viewAll')} <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />
          {lowStock.length === 0 ? (
            <EmptyState icon={<Package className="h-8 w-8" />} title={t('dash.allStockOk')} />
          ) : (
            <div className="thin-scroll -mr-1 max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {lowStock.slice(0, 8).map((p) => (
                <button
                  key={p.id}
                  onClick={() => onNavigate('inventory')}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-700">{tp(p)}</p>
                    <p className="text-[10px] text-slate-400">
                      {t('inv.minStock')} {num(p.min_stock)} · {p.sku || '—'}
                    </p>
                  </div>
                  <Badge tone={Number(p.stock) <= 0 ? 'rose' : 'amber'}>
                    {Number(p.stock) <= 0 ? t('pos.outOfStock') : `${num(p.stock)} ${p.unit}`}
                  </Badge>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* recent sales */}
        <Card className="p-4 lg:col-span-2">
          <SectionTitle
            title={t('dash.recentSales')}
            action={
              <button onClick={() => onNavigate('sales')} className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700">
                {t('dash.viewAll')} <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />
          {sales.length === 0 ? (
            <EmptyState
              icon={<ReceiptText className="h-8 w-8" />}
              title={t('dash.noSalesToday')}
              action={can('pos') ? <Button size="sm" onClick={() => onNavigate('pos')}>{t('dash.newSale')}</Button> : undefined}
            />
          ) : (
            <div className="thin-scroll overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-[11px] tracking-wide text-slate-400 uppercase">
                    <th className="pb-2 font-bold">{t('common.invoice')}</th>
                    <th className="pb-2 font-bold">{t('pos.customer')}</th>
                    <th className="pb-2 text-right font-bold">{t('common.total')}</th>
                    <th className="pb-2 text-right font-bold">{t('common.time')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.slice(0, 6).map((s) => (
                    <tr key={s.id} className="border-b border-slate-50 last:border-0">
                      <td className="py-2.5 font-bold text-slate-700">{s.invoice_no}</td>
                      <td className="max-w-[140px] truncate py-2.5 text-slate-500">{s.customer_name || t('common.walkIn')}</td>
                      <td className="py-2.5 text-right font-bold text-slate-800">{inr(s.grand_total)}</td>
                      <td className="py-2.5 text-right text-xs whitespace-nowrap text-slate-400">{fmtTime(s.created_at, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* right column: top products + attendance */}
        <div className="space-y-4">
          {can('reports') && (
            <Card className="p-4">
              <SectionTitle title={t('dash.topProducts')} />
              {top.length === 0 ? (
                <EmptyState title={t('rep.noSalesInRange')} />
              ) : (
                <div className="space-y-2.5">
                  {top.map((p, i) => (
                    <div key={`${p.product_id}-${i}`} className="flex items-center gap-2.5">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-indigo-50 text-[11px] font-black text-indigo-600">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-700">{tp(p)}</p>
                        <p className="text-[10px] text-slate-400">
                          {num(p.qty)} {t('rep.qtySold').toLowerCase()} · {inr(p.revenue)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {can('team') && (
            <Card className="p-4">
              <SectionTitle
                title={t('dash.attendanceToday')}
                action={
                  <button onClick={() => onNavigate('team')} className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700">
                    {t('dash.markAttendance')} <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                }
              />
              <div className="flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <CalendarCheck className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-lg font-extrabold text-slate-900">{t('dash.present', { n: presentCount })}</p>
                  <p className="text-xs text-slate-400">{fmtDate(new Date(), lang)}</p>
                </div>
              </div>
              {can('expenses') && (
                <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  <span className="font-semibold text-slate-500">{t('dash.todayExpenses')}</span>
                  <span className="font-bold text-slate-800">{inr(todayExpenses)}</span>
                </div>
              )}
            </Card>
          )}

          {role === 'worker' && (
            <Card className="p-4">
              <div className="flex items-start gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600">
                  <UserPlus className="h-5 w-5" />
                </div>
                <p className="text-xs leading-relaxed text-slate-500">{t('team.workerNote')}</p>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/** local-time YYYY-MM-DD for a timestamp */
function localDay(ts: string): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}