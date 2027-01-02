'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, Share2 } from 'lucide-react';
import { Button, Modal } from './ui';
import { useI18n, type TKey } from '../lib/i18n';
import { fmtDate, fmtDateTime, inr, num } from '../lib/format';
import {
  downloadReceiptHtml,
  printReceiptHtml,
  receiptHtml,
  receiptLabels,
  receiptText,
  shareReceipt,
} from '../lib/receipt-print';
import type { Sale, SaleItem, Shop } from '../lib/types';

export function Receipt({
  shop,
  sale,
  items,
}: {
  shop: Shop;
  sale: Sale;
  items: SaleItem[];
}) {
  const { t, tp, lang } = useI18n();
  const modeKey = `sales.mode.${sale.payment_mode}` as Parameters<ReturnType<typeof useI18n>['t']>[0];

  return (
    <div className="mx-auto w-full max-w-sm rounded-xl bg-white p-4 text-slate-800">
      {/* header */}
      <div className="border-b border-dashed border-slate-300 pb-3 text-center">
        <p className="text-lg font-black tracking-tight text-slate-900">{shop.name}</p>
        {shop.address && <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{shop.address}</p>}
        <p className="mt-0.5 text-[11px] text-slate-500">
          {shop.phone && <span>Ph: {shop.phone}</span>}
          {shop.phone && shop.gstin && <span> · </span>}
          {shop.gstin && <span>GSTIN: {shop.gstin}</span>}
        </p>
        <p className="mt-2 inline-block rounded-md bg-slate-900 px-2.5 py-0.5 text-[10px] font-bold tracking-[0.2em] text-white uppercase">
          {t('receipt.title')}
        </p>
      </div>

      {/* meta */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-b border-dashed border-slate-300 py-2.5 text-[11px]">
        <div>
          <span className="text-slate-400">{t('common.invoice')}: </span>
          <span className="font-bold text-slate-800">{sale.invoice_no}</span>
        </div>
        <div className="text-right">
          <span className="text-slate-400">{t('common.date')}: </span>
          <span className="font-semibold">{fmtDateTime(sale.created_at, lang)}</span>
        </div>
        <div className="col-span-2">
          <span className="text-slate-400">{t('receipt.billTo')}: </span>
          <span className="font-semibold">{sale.customer_name || t('common.walkIn')}</span>
        </div>
        {sale.cashier?.full_name && (
          <div className="col-span-2">
            <span className="text-slate-400">{t('receipt.cashier')}: </span>
            <span className="font-semibold">{sale.cashier.full_name}</span>
          </div>
        )}
        {sale.price_tier && sale.price_tier !== 'normal' && (
          <div className="col-span-2">
            <span className="text-slate-400">{t('tier.label')}: </span>
            <span className="font-semibold text-indigo-600">{t(`tier.${sale.price_tier}` as TKey)}</span>
          </div>
        )}
      </div>

      {/* items */}
      <table className="w-full border-b border-dashed border-slate-300 text-[11px]">
        <thead>
          <tr className="text-left text-[10px] tracking-wide text-slate-400 uppercase">
            <th className="py-1.5 font-bold">{t('receipt.item')}</th>
            <th className="py-1.5 text-right font-bold">{t('receipt.qty')}</th>
            <th className="py-1.5 text-right font-bold">{t('receipt.rate')}</th>
            <th className="py-1.5 text-right font-bold">{t('receipt.amount')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id} className="align-top">
              <td className="py-1.5 pr-2">
                <span className="font-semibold text-slate-800">{tp(it)}</span>
                {Number(it.gst_percent) > 0 && (
                  <span className="ml-1 text-[9px] text-slate-400">GST {num(it.gst_percent)}%</span>
                )}
                {it.price_tier && it.price_tier !== 'normal' && (
                  <span className="ml-1 rounded bg-indigo-50 px-1 text-[9px] font-bold text-indigo-600">
                    {t(`tier.${it.price_tier}` as TKey)}
                  </span>
                )}
              </td>
              <td className="py-1.5 text-right whitespace-nowrap">{num(it.qty)}</td>
              <td className="py-1.5 text-right whitespace-nowrap">{inr(it.unit_price)}</td>
              <td className="py-1.5 text-right font-semibold whitespace-nowrap">{inr(it.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* totals */}
      <div className="space-y-1 py-2.5 text-[11px]">
        <Row label={t('receipt.subtotal')} value={inr(sale.subtotal)} />
        {Number(sale.discount) > 0 && (
          <Row label={t('receipt.discount')} value={`− ${inr(sale.discount)}`} tone="text-emerald-600" />
        )}
        <Row label={t('receipt.tax')} value={inr(sale.tax_total)} muted />
        <div className="flex items-center justify-between border-t border-slate-200 pt-1.5 text-sm font-black text-slate-900">
          <span>{t('receipt.grandTotal')}</span>
          <span>{inr(sale.grand_total)}</span>
        </div>
        {sale.payments && sale.payments.length > 1 ? (
          <>
            {sale.payments.map((pm, i) => (
              <Row key={i} label={`${t('receipt.paidVia')} · ${pm.mode.toUpperCase()}`} value={inr(pm.amount)} />
            ))}
          </>
        ) : (
          <Row label={`${t('receipt.paid')} (${t(modeKey)})`} value={inr(sale.paid_amount)} />
        )}
        {Number(sale.change_amount) > 0 && (
          <Row label={t('receipt.change')} value={inr(sale.change_amount)} tone="text-emerald-600" />
        )}
        {Number(sale.due_amount) > 0 && (
          <Row label={t('receipt.due')} value={inr(sale.due_amount)} tone="text-rose-600 font-bold" />
        )}
      </div>

      {/* footer */}
      <div className="border-t border-dashed border-slate-300 pt-2.5 text-center">
        <p className="text-[11px] font-semibold text-slate-600">{shop.invoice_footer || t('receipt.thankYou')}</p>
        <p className="mt-0.5 text-[9px] text-slate-400">
          {shop.name} · {fmtDate(sale.created_at, lang)}
        </p>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  tone,
  muted,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  tone?: string;
  muted?: boolean;
}) {
  return (
    <div className={`flex items-center justify-between ${muted ? 'text-slate-400' : 'text-slate-600'}`}>
      <span>{label}</span>
      <span className={`font-semibold ${tone || ''}`}>{value}</span>
    </div>
  );
}

export function ReceiptModal({
  open,
  onClose,
  shop,
  sale,
  items,
}: {
  open: boolean;
  onClose: () => void;
  shop: Shop;
  sale: Sale | null;
  items: SaleItem[];
}) {
  const { t, lang } = useI18n();
  if (!sale) return null;

  const labels = receiptLabels(t as unknown as (k: string) => string);
  const html = receiptHtml(shop, sale, items, labels, lang);
  const text = receiptText(shop, sale, items, labels, lang);

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={t('receipt.title')}
        sub={`${sale.invoice_no} · ${inr(sale.grand_total)}`}
        size="sm"
        footer={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t('receipt.close')}
            </Button>
            <Button variant="secondary" onClick={() => downloadReceiptHtml(sale.invoice_no, html)}>
              <Download className="h-4 w-4" />
              {t('receipt.download')}
            </Button>
            <Button variant="secondary" onClick={() => shareReceipt(text, `${shop.name} · ${sale.invoice_no}`)}>
              <Share2 className="h-4 w-4" />
              {t('receipt.share')}
            </Button>
            <Button
              onClick={() => {
                // opens a standalone print tab (works on mobile); falls back to window.print()
                if (!printReceiptHtml(html)) window.print();
              }}
            >
              <Printer className="h-4 w-4" />
              {t('receipt.printPdf')}
            </Button>
          </div>
        }
      >
        <div className="print:hidden rounded-2xl bg-slate-100 p-3">
          <div className="overflow-hidden rounded-xl shadow-sm">
            <Receipt shop={shop} sale={sale} items={items} />
          </div>
        </div>
      </Modal>
      {/* body-level print copy so modal overflow/clipping never cuts the receipt */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div id="print-root" className="hidden print:block">
            <Receipt shop={shop} sale={sale} items={items} />
          </div>,
          document.body
        )}
    </>
  );
}