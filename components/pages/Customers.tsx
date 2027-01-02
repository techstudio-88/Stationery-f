'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  HandCoins,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Users,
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
  cn,
} from '../ui';
import { useApp } from '../../lib/app-context';
import { useI18n } from '../../lib/i18n';
import {
  deleteCustomer,
  listCollections,
  listCustomers,
  listSales,
  recordCollection,
  saveCustomer,
} from '../../lib/db';
import { fmtDate, inr } from '../../lib/format';
import type { Collection, Customer, PriceTier, Sale } from '../../lib/types';

interface CustomerForm {
  id: string;
  name: string;
  phone: string;
  address: string;
  gstin: string;
  credit_limit: string;
  price_tier: PriceTier;
  notes: string;
}

const emptyForm: CustomerForm = {
  id: '',
  name: '',
  phone: '',
  address: '',
  gstin: '',
  credit_limit: '0',
  price_tier: 'normal',
  notes: '',
};

interface LedgerEntry {
  id: string;
  date: string;
  kind: 'sale' | 'collection';
  label: string;
  amount: number;
}

export default function Customers() {
  const { t, lang } = useI18n();
  const { shop, can, toast } = useApp();

  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');

  const [modal, setModal] = useState(false);
  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const [saving, setSaving] = useState(false);

  const [collectFor, setCollectFor] = useState<Customer | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMode, setCollectMode] = useState('cash');
  const [collectNote, setCollectNote] = useState('');

  const [ledgerFor, setLedgerFor] = useState<Customer | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setCustomers(await listCustomers(shop.id));
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [shop.id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalDue = useMemo(() => customers.reduce((s, c) => s + Math.max(Number(c.balance), 0), 0), [customers]);

  /** WhatsApp udhaar reminder — opens chat with a ready message, no API key needed */
  const remind = (c: Customer) => {
    const digits = (c.phone || '').replace(/\D/g, '');
    const num = digits.length === 10 ? `91${digits}` : digits;
    if (!num) {
      toast(t('cus.remind'), 'error');
      return;
    }
    const msg = t('cus.remindText', { name: c.name, amt: inr(Math.max(Number(c.balance), 0)), shop: shop.name });
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.phone || '').toLowerCase().includes(q)
    );
  }, [customers, search]);

  /* ------------------------------ CRUD ------------------------------ */
  const saveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return toast(t('cus.needName'), 'error');
    setSaving(true);
    try {
      await saveCustomer(shop.id, {
        id: form.id || undefined,
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        gstin: form.gstin.trim() || null,
        credit_limit: Number(form.credit_limit) || 0,
        price_tier: form.price_tier,
        notes: form.notes.trim() || null,
      });
      toast(t('cus.customerSaved'));
      setModal(false);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (c: Customer) => {
    if (!window.confirm(`${t('cus.deleteConfirm')}\n\n${c.name}`)) return;
    try {
      await deleteCustomer(c.id);
      toast(t('common.deleted'), 'info');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  /* ---------------------------- collect ----------------------------- */
  const submitCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectFor) return;
    const amt = Number(collectAmount) || 0;
    if (amt <= 0) return toast(t('cus.collectAmount'), 'error');
    setSaving(true);
    try {
      await recordCollection('customer', collectFor.id, amt, collectMode, collectNote.trim());
      toast(t('cus.paymentSaved'));
      setCollectFor(null);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  /* ----------------------------- ledger ----------------------------- */
  const openLedger = async (c: Customer) => {
    setLedgerFor(c);
    setLedgerLoading(true);
    try {
      const [sales, cols] = await Promise.all([listSales(shop.id, 500), listCollections(shop.id, 500)]);
      const entries: LedgerEntry[] = [
        ...sales
          .filter((s) => s.customer_id === c.id)
          .map((s) => ({
            id: `s-${s.id}`,
            date: s.created_at,
            kind: 'sale' as const,
            label: t('cus.saleEntry', { inv: s.invoice_no }),
            amount: Number(s.due_amount) > 0 ? Number(s.due_amount) : 0,
          })),
        ...cols
          .filter((x) => x.party_type === 'customer' && x.party_id === c.id)
          .map((x) => ({
            id: `c-${x.id}`,
            date: x.created_at,
            kind: 'collection' as const,
            label: t('cus.collectionEntry'),
            amount: Number(x.amount),
          })),
      ]
        .filter((e) => e.amount > 0)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setLedger(entries);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLedgerLoading(false);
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
        title={t('cus.title')}
        sub={`${t('cus.subtitle')} · ${t('cus.customersCount', { n: customers.length })}`}
        actions={
          <>
            <div className="flex items-center gap-2 rounded-2xl bg-amber-50 px-3.5 py-2 text-sm font-bold text-amber-800 ring-1 ring-amber-200">
              <HandCoins className="h-4 w-4" />
              {t('cus.totalDue')}: {inr(totalDue)}
            </div>
            {can('customers_write') && (
              <Button
                onClick={() => {
                  setForm(emptyForm);
                  setModal(true);
                }}
              >
                <Plus className="h-4 w-4" />
                {t('cus.addCustomer')}
              </Button>
            )}
          </>
        }
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('cus.searchPlaceholder')} className="pl-10" />
      </div>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState icon={<Users className="h-8 w-8" />} title={t('cus.noCustomers')} />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((c) => {
            const bal = Number(c.balance);
            const limit = Number(c.credit_limit);
            const pct = limit > 0 ? Math.min(100, Math.round((Math.max(bal, 0) / limit) * 100)) : 0;
            return (
              <Card key={c.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-sm font-black text-white">
                      {c.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-800">{c.name}</p>
                      <p className="flex items-center gap-1 text-xs text-slate-400">
                        <Phone className="h-3 w-3" /> {c.phone || '—'}
                      </p>
                      {c.address && <p className="mt-0.5 truncate text-xs text-slate-400">{c.address}</p>}
                    </div>
                  </div>
                  <Badge tone={bal > 0 ? 'rose' : bal < 0 ? 'sky' : 'emerald'}>
                    {bal > 0 ? `${t('cus.owes')} ${inr(bal)}` : bal < 0 ? `${t('cus.advance')} ${inr(-bal)}` : '✓'}
                  </Badge>
                </div>

                {limit > 0 && (
                  <div className="mt-3">
                    <div className="flex justify-between text-[10px] font-semibold text-slate-400">
                      <span>{t('cus.creditLimit')}</span>
                      <span>
                        {inr(Math.max(bal, 0))} / {inr(limit)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cn('h-full rounded-full transition-all', pct >= 90 ? 'bg-rose-500' : pct >= 60 ? 'bg-amber-400' : 'bg-emerald-500')}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {bal > limit && (
                      <p className="mt-1.5 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-600">
                        {t('cus.overLimit')} — {inr(bal - limit)}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {bal > 0 && can('collections') && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setCollectFor(c);
                        setCollectAmount(String(bal));
                        setCollectMode('cash');
                        setCollectNote('');
                      }}
                    >
                      <HandCoins className="h-3.5 w-3.5" />
                      {t('cus.collect')}
                    </Button>
                  )}
                  {bal > 0 && (c.phone || '').trim() !== '' && (
                    <Button size="sm" variant="secondary" onClick={() => remind(c)}>
                      <MessageCircle className="h-3.5 w-3.5" />
                      {t('cus.remind')}
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => openLedger(c)}>
                    <BookOpen className="h-3.5 w-3.5" />
                    {t('cus.ledger')}
                  </Button>
                  {can('customers_write') && (
                    <button
                      onClick={() => {
                        setForm({
                          id: c.id,
                          name: c.name,
                          phone: c.phone || '',
                          address: c.address || '',
                          gstin: c.gstin || '',
                          credit_limit: String(c.credit_limit),
                          price_tier: c.price_tier || 'normal',
                          notes: c.notes || '',
                        });
                        setModal(true);
                      }}
                      className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                  {can('inventory_delete') && (
                    <button onClick={() => remove(c)} className="ml-auto rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* add / edit */}
      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={form.id ? t('cus.editCustomer') : t('cus.addCustomer')}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>{t('common.cancel')}</Button>
            <Button form="customer-form" type="submit" loading={saving}>{t('common.save')}</Button>
          </>
        }
      >
        <form id="customer-form" onSubmit={saveForm} className="grid gap-3.5 sm:grid-cols-2">
          <Field label={t('common.name')} required className="sm:col-span-2">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ramesh Classes" />
          </Field>
          <Field label={t('common.phone')}>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label={t('cus.creditLimit')}>
            <Input type="number" min={0} value={form.credit_limit} onChange={(e) => setForm({ ...form, credit_limit: e.target.value })} />
          </Field>
          <Field label={t('cus.priceTier')} hint={t('cus.priceTierHint')} className="sm:col-span-2">
            <Select value={form.price_tier} onChange={(e) => setForm({ ...form, price_tier: e.target.value as PriceTier })}>
              <option value="normal">{t('tier.normal')}</option>
              <option value="retail">{t('tier.retail')}</option>
              <option value="wholesale">{t('tier.wholesale')}</option>
            </Select>
          </Field>
          <Field label={t('common.address')} className="sm:col-span-2">
            <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <Field label={t('set.gstin')}>
            <Input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
          </Field>
          <Field label={t('common.notes')}>
            <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
        </form>
      </Modal>

      {/* collect */}
      <Modal
        open={!!collectFor}
        onClose={() => setCollectFor(null)}
        title={t('cus.collectTitle', { name: collectFor?.name || '' })}
        sub={collectFor ? `${t('cus.owes')}: ${inr(collectFor.balance)}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCollectFor(null)}>{t('common.cancel')}</Button>
            <Button form="collect-form" type="submit" loading={saving}>{t('common.save')}</Button>
          </>
        }
      >
        <form id="collect-form" onSubmit={submitCollect} className="space-y-3.5">
          <Field label={t('cus.collectAmount')} required>
            <Input type="number" min={0} step="0.01" value={collectAmount} onChange={(e) => setCollectAmount(e.target.value)} className="text-lg font-extrabold" />
          </Field>
          <Field label={t('cus.mode')}>
            <div className="grid grid-cols-4 gap-1.5">
              {(['cash', 'upi', 'card', 'credit'] as const).map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setCollectMode(m)}
                  className={cn(
                    'rounded-xl px-2 py-2 text-xs font-bold transition',
                    collectMode === m ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  )}
                >
                  {t(`sales.mode.${m}`)}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t('common.notes')}>
            <Input value={collectNote} onChange={(e) => setCollectNote(e.target.value)} placeholder="Cash / UPI…" />
          </Field>
        </form>
      </Modal>

      {/* ledger */}
      <Modal
        open={!!ledgerFor}
        onClose={() => setLedgerFor(null)}
        title={`${t('cus.ledger')} — ${ledgerFor?.name || ''}`}
        sub={ledgerFor ? `${t('cus.balance')}: ${inr(ledgerFor.balance)}` : ''}
        size="md"
      >
        {ledgerLoading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : ledger.length === 0 ? (
          <EmptyState icon={<BookOpen className="h-8 w-8" />} title={t('cus.ledgerEmpty')} />
        ) : (
          <div className="space-y-1.5">
            {ledger.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-700">{e.label}</p>
                  <p className="text-[11px] text-slate-400">{fmtDate(e.date, lang)}</p>
                </div>
                <span className={cn('text-sm font-extrabold whitespace-nowrap', e.kind === 'sale' ? 'text-rose-600' : 'text-emerald-600')}>
                  {e.kind === 'sale' ? '+' : '−'} {inr(e.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}