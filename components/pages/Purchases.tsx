'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Eye,
  HandCoins,
  Pencil,
  Plus,
  Smartphone,
  Trash2,
  Truck,
  X,
  ScanLine,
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
import { QrUpload, UpiPay } from '../UpiPay';
import dynamic from 'next/dynamic';

const Scanner = dynamic(() => import('../Scanner'), { ssr: false });
const ScanDetect = dynamic(() => import('../ScanDetect'), { ssr: false });
import { useApp } from '../../lib/app-context';
import { useI18n } from '../../lib/i18n';
import {
  createPurchase,
  deletePurchase,
  deleteSupplier,
  getPurchaseItems,
  listProducts,
  listPurchases,
  listSuppliers,
  recordCollection,
  saveSupplier,
} from '../../lib/db';
import { fmtDate, fmtDateTime, inr, num } from '../../lib/format';
import type { Product, Purchase, PurchaseItem, Supplier } from '../../lib/types';

type TabId = 'purchases' | 'suppliers';

interface PurLine {
  product_id: string;
  name: string;
  qty: string;
  unit_cost: string;
}

interface SupplierForm {
  id: string;
  name: string;
  phone: string;
  address: string;
  gstin: string;
  upi_id: string;
  upi_qr: string;
  notes: string;
}

const emptySupplier: SupplierForm = { id: '', name: '', phone: '', address: '', gstin: '', upi_id: '', upi_qr: '', notes: '' };

export default function Purchases() {
  const { t, tp, lang } = useI18n();
  const { shop, toast } = useApp();

  const [tab, setTab] = useState<TabId>('purchases');
  const [loading, setLoading] = useState(true);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  // new purchase modal
  const [purOpen, setPurOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [billNo, setBillNo] = useState('');
  const [payMode, setPayMode] = useState('cash');
  const [discount, setDiscount] = useState('0');
  const [paid, setPaid] = useState('');
  const [lines, setLines] = useState<PurLine[]>([]);
  // item draft
  const [draftProduct, setDraftProduct] = useState('');
  const [draftQty, setDraftQty] = useState('1');
  const [draftCost, setDraftCost] = useState('');

  /* scan a code while building a purchase: find it, or identify it and create the product */
  const [scanOpen, setScanOpen] = useState(false);
  const [detectCode, setDetectCode] = useState('');
  const [detectOpen, setDetectOpen] = useState(false);

  // view purchase
  const [viewPur, setViewPur] = useState<Purchase | null>(null);
  const [viewItems, setViewItems] = useState<PurchaseItem[]>([]);

  // supplier modal
  const [supModal, setSupModal] = useState(false);
  const [sForm, setSForm] = useState<SupplierForm>(emptySupplier);

  // pay supplier modal
  const [payFor, setPayFor] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode2, setPayMode2] = useState('cash');
  const [payNote, setPayNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, s, pr] = await Promise.all([listPurchases(shop.id), listSuppliers(shop.id), listProducts(shop.id)]);
      setPurchases(p);
      setSuppliers(s);
      setProducts(pr);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [shop.id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  /* ------------------------- purchase builder ----------------------- */
  const subtotal = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.unit_cost) || 0), 0);
  const disc = Math.min(Math.max(Number(discount) || 0, 0), subtotal);
  const grand = Math.max(subtotal - disc, 0);
  const paidNum = paid === '' ? 0 : Math.max(Number(paid) || 0, 0);
  const due = Math.max(grand - paidNum, 0);
  const status: 'received' | 'partial' | 'pending' = paid === '' ? 'pending' : due <= 0 ? 'received' : 'partial';

  /** scan handler inside the purchase bill */
  const onScanPurchase = useCallback(
    (code: string) => {
      const clean = code.trim();
      const hit = products.find(
        (p) => (p.barcode || '').trim().toLowerCase() === clean.toLowerCase() || (p.sku || '').trim().toLowerCase() === clean.toLowerCase()
      );
      if (hit) {
        setDraftProduct(hit.id);
        setDraftCost(String(hit.purchase_price));
        toast(t('det.matched', { name: hit.name }), 'info');
        return;
      }
      setDetectCode(clean);
      setDetectOpen(true);
    },
    [products, t, toast]
  );

  /** ScanDetect created the product — select it as the draft line */
  const onPurchaseDetected = async (productId: string) => {
    try {
      const fresh = (await listProducts(shop.id)).find((p) => p.id === productId);
      if (fresh) {
        setProducts((prev) => [...prev, fresh]);
        setDraftProduct(fresh.id);
        setDraftCost(String(fresh.purchase_price || ''));
        toast(t('det.saved', { name: fresh.name }), 'info');
      }
    } catch {
      /* next load picks it up */
    }
  };

  const addLine = () => {
    const p = products.find((x) => x.id === draftProduct);
    if (!p) return toast(t('common.selectProduct'), 'error');
    const qty = Number(draftQty) || 0;
    const cost = Number(draftCost) || 0;
    if (qty <= 0) return toast(t('pur.needItems'), 'error');
    setLines((prev) => [...prev, { product_id: p.id, name: p.name, qty: String(qty), unit_cost: String(cost) }]);
    setDraftProduct('');
    setDraftQty('1');
    setDraftCost('');
  };

  const openPurchase = () => {
    setSupplierId(suppliers[0]?.id || '');
    setBillNo('');
    setPayMode('cash');
    setDiscount('0');
    setPaid('');
    setLines([]);
    setDraftProduct('');
    setDraftQty('1');
    setDraftCost('');
    setPurOpen(true);
  };

  const submitPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lines.length) return toast(t('pur.needItems'), 'error');
    setSaving(true);
    try {
      await createPurchase({
        supplier_id: supplierId || null,
        bill_no: billNo.trim() || null,
        discount: disc,
        paid_amount: paidNum,
        payment_mode: payMode,
        status,
        notes: null,
        items: lines.map((l) => ({ product_id: l.product_id, qty: Number(l.qty), unit_cost: Number(l.unit_cost) })),
      });
      toast(t('pur.purchaseSaved'));
      setPurOpen(false);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const openView = async (p: Purchase) => {
    setViewPur(p);
    try {
      setViewItems(await getPurchaseItems(p.id));
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const removePurchase = async (p: Purchase) => {
    if (!window.confirm(`${t('pur.deleteConfirm')}\n\n${p.bill_no || p.id.slice(0, 8)}`)) return;
    try {
      await deletePurchase(p.id);
      toast(t('common.deleted'), 'info');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  /* --------------------------- supplier ops ------------------------- */
  const saveSupplierForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sForm.name.trim()) return toast(t('sup.needName'), 'error');
    setSaving(true);
    try {
      await saveSupplier(shop.id, {
        id: sForm.id || undefined,
        name: sForm.name.trim(),
        phone: sForm.phone.trim() || null,
        address: sForm.address.trim() || null,
        gstin: sForm.gstin.trim() || null,
        upi_id: sForm.upi_id.trim() || null,
        upi_qr: sForm.upi_qr || null,
        notes: sForm.notes.trim() || null,
      });
      toast(t('pur.supplierSaved'));
      setSupModal(false);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeSupplier = async (s: Supplier) => {
    if (!window.confirm(`${t('sup.deleteConfirm')}\n\n${s.name}`)) return;
    try {
      await deleteSupplier(s.id);
      toast(t('common.deleted'), 'info');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payFor) return;
    const amt = Number(payAmount) || 0;
    if (amt <= 0) return toast(t('pur.payAmount'), 'error');
    setSaving(true);
    try {
      await recordCollection('supplier', payFor.id, amt, payMode2, payNote.trim());
      toast(t('pur.paymentSaved'));
      setPayFor(null);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const totalPayable = useMemo(() => suppliers.reduce((s, x) => s + Math.max(Number(x.balance), 0), 0), [suppliers]);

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
        title={t('pur.title')}
        sub={t('pur.subtitle')}
        actions={
          <>
            <Tabs
              tabs={[
                { id: 'purchases' as TabId, label: t('pur.tabPurchases'), count: purchases.length },
                { id: 'suppliers' as TabId, label: t('pur.tabSuppliers'), count: suppliers.length },
              ]}
              active={tab}
              onChange={setTab}
            />
            {tab === 'purchases' ? (
              <Button onClick={openPurchase}>
                <Plus className="h-4 w-4" />
                {t('pur.newPurchase')}
              </Button>
            ) : (
              <Button
                onClick={() => {
                  setSForm(emptySupplier);
                  setSupModal(true);
                }}
              >
                <Plus className="h-4 w-4" />
                {t('pur.addSupplier')}
              </Button>
            )}
          </>
        }
      />

      {/* ----------------------------- purchases --------------------------- */}
      {tab === 'purchases' && (
        <Card className="overflow-hidden">
          {purchases.length === 0 ? (
            <EmptyState icon={<Truck className="h-8 w-8" />} title={t('pur.noPurchases')} />
          ) : (
            <div className="thin-scroll overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] tracking-wide text-slate-400 uppercase">
                    <th className="px-4 py-2.5 font-bold">{t('common.date')}</th>
                    <th className="px-3 py-2.5 font-bold">{t('pur.billNo')}</th>
                    <th className="px-3 py-2.5 font-bold">{t('pur.supplier')}</th>
                    <th className="px-3 py-2.5 text-right font-bold">{t('common.total')}</th>
                    <th className="px-3 py-2.5 text-right font-bold">{t('pur.paid')}</th>
                    <th className="px-3 py-2.5 text-right font-bold">{t('pur.due')}</th>
                    <th className="px-3 py-2.5 font-bold">{t('pur.status')}</th>
                    <th className="px-4 py-2.5 text-right font-bold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.map((p) => (
                    <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50/60">
                      <td className="px-4 py-3 text-xs whitespace-nowrap text-slate-500">{fmtDate(p.created_at, lang)}</td>
                      <td className="px-3 py-3 font-bold text-slate-700">{p.bill_no || '—'}</td>
                      <td className="max-w-[160px] truncate px-3 py-3 text-slate-600">{p.supplier?.name || '—'}</td>
                      <td className="px-3 py-3 text-right font-bold text-slate-800">{inr(p.grand_total)}</td>
                      <td className="px-3 py-3 text-right text-slate-500">{inr(p.paid_amount)}</td>
                      <td className="px-3 py-3 text-right font-semibold text-rose-600">{Number(p.due_amount) > 0 ? inr(p.due_amount) : '—'}</td>
                      <td className="px-3 py-3">
                        <Badge tone={p.status === 'received' ? 'emerald' : p.status === 'partial' ? 'amber' : 'rose'}>
                          {t(`pur.status.${p.status}`)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button onClick={() => openView(p)} className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600" title={t('common.view')}>
                            <Eye className="h-4 w-4" />
                          </button>
                          <button onClick={() => removePurchase(p)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title={t('common.delete')}>
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* ----------------------------- suppliers --------------------------- */}
      {tab === 'suppliers' && (
        <>
          <div className="flex items-center gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800 ring-1 ring-amber-200">
            <HandCoins className="h-4 w-4" />
            {t('pur.payable')}: <span className="font-black">{inr(totalPayable)}</span>
          </div>
          {suppliers.length === 0 ? (
            <Card>
              <EmptyState icon={<Building2 className="h-8 w-8" />} title={t('pur.noSuppliers')} />
            </Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {suppliers.map((s) => (
                <Card key={s.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600">
                        <Building2 className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-bold text-slate-800">{s.name}</p>
                        <p className="text-xs text-slate-400">{s.phone || '—'}</p>
                        {(s.upi_id || s.upi_qr) && (
                          <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-semibold text-emerald-600">
                            <Smartphone className="h-3 w-3 shrink-0" />
                            {s.upi_id || t('upi.qr')}
                          </p>
                        )}
                        {s.address && <p className="mt-0.5 truncate text-xs text-slate-400">{s.address}</p>}
                      </div>
                    </div>
                    <Badge tone={Number(s.balance) > 0 ? 'rose' : 'emerald'}>
                      {Number(s.balance) > 0 ? `${t('pur.payable')} ${inr(s.balance)}` : '✓'}
                    </Badge>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    {Number(s.balance) > 0 && (
                      <Button
                        size="sm"
                        onClick={() => {
                          setPayFor(s);
                          setPayAmount(String(Math.max(Number(s.balance), 0)));
                          setPayMode2('cash');
                          setPayNote('');
                        }}
                      >
                        <HandCoins className="h-3.5 w-3.5" />
                        {t('pur.paySupplier')}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setSForm({
                          id: s.id,
                          name: s.name,
                          phone: s.phone || '',
                          address: s.address || '',
                          gstin: s.gstin || '',
                          upi_id: s.upi_id || '',
                          upi_qr: s.upi_qr || '',
                          notes: s.notes || '',
                        });
                        setSupModal(true);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {t('common.edit')}
                    </Button>
                    <button onClick={() => removeSupplier(s)} className="ml-auto rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      {/* --------------------------- new purchase -------------------------- */}
      <Modal
        open={purOpen}
        onClose={() => setPurOpen(false)}
        title={t('pur.newPurchase')}
        sub={t('pur.stockIn')}
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPurOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button form="purchase-form" type="submit" loading={saving}>
              {t('pur.recordPurchase')}
            </Button>
          </>
        }
      >
        <form id="purchase-form" onSubmit={submitPurchase} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t('pur.supplier')}>
              <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">{t('pur.noSupplier')}</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('pur.billNo')}>
              <Input value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="SSW/2026-118" />
            </Field>
            <Field label={t('pos.paymentMode')}>
              <Select value={payMode} onChange={(e) => setPayMode(e.target.value)}>
                <option value="cash">{t('pos.cash')}</option>
                <option value="upi">{t('pos.upi')}</option>
                <option value="card">{t('pos.card')}</option>
                <option value="credit">{t('pos.credit')}</option>
              </Select>
            </Field>
          </div>

          {/* item builder */}
          <div className="rounded-2xl bg-slate-50 p-3">
            <p className="mb-2 text-xs font-bold tracking-wide text-slate-500 uppercase">{t('pur.items')}</p>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[11px] text-slate-400">{t('pur.scanHint')}</p>
              <Button type="button" variant="secondary" size="sm" onClick={() => setScanOpen(true)}>
                <ScanLine className="h-4 w-4" />
                {t('det.scan')}
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_90px_110px_auto]">
              <Select
                value={draftProduct}
                onChange={(e) => {
                  const id = e.target.value;
                  setDraftProduct(id);
                  const p = products.find((x) => x.id === id);
                  if (p) setDraftCost(String(p.purchase_price));
                }}
              >
                <option value="">{t('common.selectProduct')}</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {tp(p)} — {p.sku || ''}
                  </option>
                ))}
              </Select>
              <Input type="number" min={0} step="0.01" value={draftQty} onChange={(e) => setDraftQty(e.target.value)} placeholder={t('common.qty')} />
              <Input type="number" min={0} step="0.01" value={draftCost} onChange={(e) => setDraftCost(e.target.value)} placeholder={t('pur.unitCost')} />
              <Button type="button" variant="dark" onClick={addLine}>
                <Plus className="h-4 w-4" />
                {t('pur.addItem')}
              </Button>
            </div>

            {lines.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {lines.map((l, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-800">{tp(products.find((p) => p.id === l.product_id))}</p>
                      <p className="text-[10px] text-slate-400">
                        {num(Number(l.qty))} × {inr(Number(l.unit_cost))}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-800">{inr((Number(l.qty) || 0) * (Number(l.unit_cost) || 0))}</span>
                      <button type="button" onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))} className="rounded-md p-1 text-slate-300 hover:text-rose-500">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t('pos.discount')}>
              <Input type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </Field>
            <Field label={t('pur.paid')} hint={t('pur.status.pending')}>
              <Input type="number" min={0} value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0" />
            </Field>
            <div className="rounded-xl bg-slate-900 px-3 py-2 text-white">
              <div className="flex justify-between text-xs text-white/60">
                <span>{t('common.total')}</span>
                <span>{inr(subtotal)}</span>
              </div>
              <div className="mt-0.5 flex justify-between text-base font-black">
                <span>{t('pos.grandTotal')}</span>
                <span>{inr(grand)}</span>
              </div>
              <div className="mt-0.5 flex justify-between text-xs text-amber-300">
                <span>{t('pur.due')}</span>
                <span>{inr(due)}</span>
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-400">
            {t('pur.status')}:{' '}
            <span className="font-bold text-slate-600">{t(`pur.status.${status}`)}</span>
          </p>
        </form>
      </Modal>

      {/* --------------------------- view purchase ------------------------- */}
      <Modal open={!!viewPur} onClose={() => setViewPur(null)} title={viewPur?.bill_no || t('pur.tabPurchases')} sub={viewPur ? `${viewPur.supplier?.name || '—'} · ${fmtDateTime(viewPur.created_at, lang)}` : ''} size="md">
        {viewPur && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl ring-1 ring-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-[11px] text-slate-400 uppercase">
                  <tr>
                    <th className="px-3 py-2 text-left font-bold">{t('receipt.item')}</th>
                    <th className="px-3 py-2 text-right font-bold">{t('common.qty')}</th>
                    <th className="px-3 py-2 text-right font-bold">{t('pur.unitCost')}</th>
                    <th className="px-3 py-2 text-right font-bold">{t('pur.lineTotal')}</th>
                  </tr>
                </thead>
                <tbody>
                  {viewItems.map((it) => (
                    <tr key={it.id} className="border-t border-slate-100">
                      <td className="px-3 py-2 font-semibold text-slate-700">{it.name}</td>
                      <td className="px-3 py-2 text-right">{num(it.qty)}</td>
                      <td className="px-3 py-2 text-right">{inr(it.unit_cost)}</td>
                      <td className="px-3 py-2 text-right font-bold">{inr(it.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
              <div className="flex justify-between text-slate-500"><span>{t('receipt.subtotal')}</span><span>{inr(viewPur.subtotal)}</span></div>
              {Number(viewPur.discount) > 0 && <div className="flex justify-between text-emerald-600"><span>{t('receipt.discount')}</span><span>− {inr(viewPur.discount)}</span></div>}
              <div className="flex justify-between border-t border-slate-200 pt-1.5 text-base font-black text-slate-900"><span>{t('receipt.grandTotal')}</span><span>{inr(viewPur.grand_total)}</span></div>
              <div className="flex justify-between text-slate-500"><span>{t('pur.paid')}</span><span>{inr(viewPur.paid_amount)}</span></div>
              {Number(viewPur.due_amount) > 0 && <div className="flex justify-between font-bold text-rose-600"><span>{t('pur.due')}</span><span>{inr(viewPur.due_amount)}</span></div>}
            </div>
          </div>
        )}
      </Modal>

      <Scanner open={scanOpen} onClose={() => setScanOpen(false)} onDetected={onScanPurchase} />
      <ScanDetect open={detectOpen} code={detectCode} onClose={() => setDetectOpen(false)} onSaved={onPurchaseDetected} />

      {/* --------------------------- supplier modal ------------------------ */}
      <Modal
        open={supModal}
        onClose={() => setSupModal(false)}
        title={sForm.id ? t('pur.editSupplier') : t('pur.addSupplier')}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSupModal(false)}>{t('common.cancel')}</Button>
            <Button form="supplier-form" type="submit" loading={saving}>{t('common.save')}</Button>
          </>
        }
      >
        <form id="supplier-form" onSubmit={saveSupplierForm} className="grid gap-3.5 sm:grid-cols-2">
          <Field label={t('common.name')} required className="sm:col-span-2">
            <Input value={sForm.name} onChange={(e) => setSForm({ ...sForm, name: e.target.value })} placeholder="Sharma Stationery Wholesale" />
          </Field>
          <Field label={t('common.phone')}>
            <Input value={sForm.phone} onChange={(e) => setSForm({ ...sForm, phone: e.target.value })} />
          </Field>
          <Field label={t('set.gstin')}>
            <Input value={sForm.gstin} onChange={(e) => setSForm({ ...sForm, gstin: e.target.value })} />
          </Field>
          <Field label={t('common.address')} className="sm:col-span-2">
            <Input value={sForm.address} onChange={(e) => setSForm({ ...sForm, address: e.target.value })} />
          </Field>
          <Field label={t('upi.id')} hint={t('upi.idHint')} className="sm:col-span-2">
            <Input value={sForm.upi_id} onChange={(e) => setSForm({ ...sForm, upi_id: e.target.value })} placeholder="sharma@okaxis" />
          </Field>
          <Field label={t('upi.qr')} hint={t('upi.qrHint')} className="sm:col-span-2">
            <QrUpload value={sForm.upi_qr} onChange={(v) => setSForm({ ...sForm, upi_qr: v })} />
          </Field>
          <Field label={t('common.notes')} className="sm:col-span-2">
            <Input value={sForm.notes} onChange={(e) => setSForm({ ...sForm, notes: e.target.value })} />
          </Field>
        </form>
      </Modal>

      {/* ---------------------------- pay supplier ------------------------- */}
      <Modal
        open={!!payFor}
        onClose={() => setPayFor(null)}
        title={`${t('pur.paySupplier')} — ${payFor?.name || ''}`}
        sub={payFor ? `${t('pur.payable')}: ${inr(payFor.balance)}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayFor(null)}>{t('common.cancel')}</Button>
            <Button form="pay-form" type="submit" loading={saving}>{t('common.save')}</Button>
          </>
        }
      >
        <form id="pay-form" onSubmit={submitPayment} className="space-y-3.5">
          <Field label={t('pur.payAmount')} required>
            <Input type="number" min={0} step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="text-lg font-extrabold" />
          </Field>
          <Field label={t('pos.paymentMode')}>
            <div className="grid grid-cols-4 gap-1.5">
              {(['cash', 'upi', 'card', 'credit'] as const).map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setPayMode2(m)}
                  className={cn(
                    'rounded-xl px-2 py-2 text-xs font-bold transition',
                    payMode2 === m ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  )}
                >
                  {t(`sales.mode.${m}`)}
                </button>
              ))}
            </div>
          </Field>
          {payMode2 === 'upi' && payFor ? (
            <UpiPay upiId={payFor.upi_id} upiQr={payFor.upi_qr} name={payFor.name} amount={Number(payAmount) || 0} />
          ) : (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-400">{t('upi.onlyUpi')}</p>
          )}
          <Field label={t('common.notes')}>
            <Input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="UPI / cash…" />
          </Field>
        </form>
      </Modal>
    </div>
  );
}