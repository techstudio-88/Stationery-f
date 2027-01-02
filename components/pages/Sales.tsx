'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Printer, ReceiptText, Search, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Spinner, StatCard, cn } from '../ui';
import { ReceiptModal } from '../Receipt';
import { printReceiptHtml, receiptHtml, receiptLabels } from '../../lib/receipt-print';
import { useApp } from '../../lib/app-context';
import { useI18n } from '../../lib/i18n';
import { deleteSale, getSaleItems, listSales } from '../../lib/db';
import { fmtDateTime, inr } from '../../lib/format';
import type { Sale, SaleItem } from '../../lib/types';

export default function Sales() {
  const { t, lang } = useI18n();
  const { shop, can, toast } = useApp();

  const [loading, setLoading] = useState(true);
  const [sales, setSales] = useState<Sale[]>([]);
  const [search, setSearch] = useState('');

  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [receiptItems, setReceiptItems] = useState<SaleItem[]>([]);
  const [receiptLoading, setReceiptLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSales(await listSales(shop.id, 500));
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [shop.id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sales;
    return sales.filter(
      (s) =>
        s.invoice_no.toLowerCase().includes(q) ||
        (s.customer_name || '').toLowerCase().includes(q) ||
        (s.cashier?.full_name || '').toLowerCase().includes(q)
    );
  }, [sales, search]);

  const totalSales = filtered.reduce((s, x) => s + Number(x.grand_total), 0);
  const totalDue = filtered.reduce((s, x) => s + Number(x.due_amount), 0);

  const printSale = async (s: Sale) => {
    try {
      const items = await getSaleItems(s.id);
      const labels = receiptLabels(t as unknown as (k: string) => string);
      const ok = printReceiptHtml(receiptHtml(shop, s, items, labels, lang));
      if (!ok) toast(t('receipt.printHint'), 'info');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const openReceipt = async (s: Sale) => {
    setReceiptSale(s);
    setReceiptLoading(true);
    try {
      setReceiptItems(await getSaleItems(s.id));
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setReceiptLoading(false);
    }
  };

  const remove = async (s: Sale) => {
    if (!window.confirm(`${t('sales.deleteConfirm')}\n\n${s.invoice_no} · ${inr(s.grand_total)}`)) return;
    try {
      await deleteSale(s.id);
      toast(t('common.deleted'), 'info');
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
      <PageHeader title={t('sales.title')} sub={t('sales.subtitle')} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t('sales.count', { n: filtered.length })} value={filtered.length} icon={<ReceiptText className="h-5 w-5" />} tone="indigo" />
        <StatCard label={t('sales.totalSales')} value={inr(totalSales)} icon={<ReceiptText className="h-5 w-5" />} tone="emerald" />
        <StatCard label={t('sales.dueTotal')} value={inr(totalDue)} icon={<ReceiptText className="h-5 w-5" />} tone="rose" />
        <StatCard
          label={t('rep.avgBill')}
          value={inr(filtered.length ? totalSales / filtered.length : 0)}
          icon={<ReceiptText className="h-5 w-5" />}
          tone="violet"
        />
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('sales.searchPlaceholder')} className="pl-10" />
      </div>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState icon={<ReceiptText className="h-8 w-8" />} title={t('sales.noSales')} />
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] tracking-wide text-slate-400 uppercase">
                  <th className="px-4 py-2.5 font-bold">{t('common.invoice')}</th>
                  <th className="px-3 py-2.5 font-bold">{t('common.date')}</th>
                  <th className="px-3 py-2.5 font-bold">{t('pos.customer')}</th>
                  <th className="px-3 py-2.5 font-bold">{t('receipt.mode')}</th>
                  <th className="px-3 py-2.5 text-right font-bold">{t('common.total')}</th>
                  <th className="px-3 py-2.5 text-right font-bold">{t('receipt.due')}</th>
                  <th className="px-4 py-2.5 text-right font-bold">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr key={s.id} className="border-b border-slate-50 transition hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-bold text-slate-800">{s.invoice_no}</td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap text-slate-500">{fmtDateTime(s.created_at, lang)}</td>
                    <td className="max-w-[160px] truncate px-3 py-3 text-slate-600">
                      {s.customer_name || t('common.walkIn')}
                      {s.cashier?.full_name && <span className="block text-[10px] text-slate-400">{t('sales.byCashier', { name: s.cashier.full_name })}</span>}
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={s.payment_mode === 'cash' ? 'emerald' : s.payment_mode === 'upi' ? 'indigo' : s.payment_mode === 'card' ? 'violet' : 'amber'}>
                        {t(`sales.mode.${s.payment_mode}`)}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-right font-extrabold text-slate-800">{inr(s.grand_total)}</td>
                    <td className={cn('px-3 py-3 text-right font-semibold', Number(s.due_amount) > 0 ? 'text-rose-600' : 'text-slate-300')}>
                      {Number(s.due_amount) > 0 ? inr(s.due_amount) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button onClick={() => printSale(s)} className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600" title={t('receipt.printPdf')}>
                          <Printer className="h-4 w-4" />
                        </button>
                        <button onClick={() => openReceipt(s)} className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600" title={t('sales.viewReceipt')}>
                          <Eye className="h-4 w-4" />
                        </button>
                        {can('reports') && (
                          <button onClick={() => remove(s)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title={t('common.delete')}>
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ReceiptModal
        open={!!receiptSale}
        onClose={() => setReceiptSale(null)}
        shop={shop}
        sale={receiptSale}
        items={receiptItems}
      />
      {receiptLoading && (
        <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center">
          <div className="rounded-2xl bg-white/95 px-5 py-4 shadow-xl">
            <Spinner />
          </div>
        </div>
      )}
    </div>
  );
}