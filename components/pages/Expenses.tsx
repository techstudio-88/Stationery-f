'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Receipt, Trash2, Wallet } from 'lucide-react';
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
  StatCard,
  cn,
} from '../ui';
import { useApp } from '../../lib/app-context';
import { useI18n, type TKey } from '../../lib/i18n';
import { addExpense, deleteExpense, listExpenses } from '../../lib/db';
import { fmtDate, inr, monthKey, startOfMonthISO, todayISO } from '../../lib/format';
import type { Expense } from '../../lib/types';

const CATS = ['rent', 'salary', 'electricity', 'transport', 'packaging', 'maintenance', 'other'] as const;
const catKey = (c: string) => `exp.cat.${c}` as TKey;
const CAT_TONE: Record<string, string> = {
  rent: 'violet',
  salary: 'emerald',
  electricity: 'amber',
  transport: 'sky',
  packaging: 'indigo',
  maintenance: 'rose',
  other: 'slate',
};

export default function Expenses() {
  const { t, lang } = useI18n();
  const { shop, toast } = useApp();

  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [monthFilter, setMonthFilter] = useState<string>('all');

  const [modal, setModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [category, setCategory] = useState('other');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('cash');
  const [date, setDate] = useState(todayISO());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setExpenses(await listExpenses(shop.id, 500));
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
    if (monthFilter === 'all') return expenses;
    return expenses.filter((e) => String(e.expense_date).slice(0, 7) === monthFilter);
  }, [expenses, monthFilter]);

  const monthTotal = useMemo(
    () => expenses.filter((e) => String(e.expense_date).slice(0, 7) === monthKey()).reduce((s, e) => s + Number(e.amount), 0),
    [expenses]
  );
  const allTotal = useMemo(() => expenses.reduce((s, e) => s + Number(e.amount), 0), [expenses]);
  const filteredTotal = useMemo(() => filtered.reduce((s, e) => s + Number(e.amount), 0), [filtered]);

  const months = useMemo(() => {
    const set = new Set<string>([monthKey()]);
    expenses.forEach((e) => set.add(String(e.expense_date).slice(0, 7)));
    return [...set].sort().reverse();
  }, [expenses]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount) || 0;
    if (!description.trim() || amt <= 0) return toast(t('exp.description'), 'error');
    setSaving(true);
    try {
      await addExpense(shop.id, {
        category,
        description: description.trim(),
        amount: amt,
        payment_mode: mode,
        expense_date: date || todayISO(),
      });
      toast(t('exp.expenseSaved'));
      setModal(false);
      setDescription('');
      setAmount('');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (x: Expense) => {
    if (!window.confirm(`${t('exp.deleteConfirm')}\n\n${x.description} · ${inr(x.amount)}`)) return;
    try {
      await deleteExpense(x.id);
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
      <PageHeader
        title={t('exp.title')}
        sub={t('exp.subtitle')}
        actions={
          <Button
            onClick={() => {
              setCategory('other');
              setDescription('');
              setAmount('');
              setMode('cash');
              setDate(todayISO());
              setModal(true);
            }}
          >
            <Plus className="h-4 w-4" />
            {t('exp.addExpense')}
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t('exp.thisMonthTotal')} value={inr(monthTotal)} sub={monthKey()} icon={<Wallet className="h-5 w-5" />} tone="rose" />
        <StatCard label={t('exp.allTotal')} value={inr(allTotal)} sub={t('exp.count', { n: expenses.length })} icon={<Receipt className="h-5 w-5" />} tone="slate" />
        <StatCard label={t('rep.period')} value={monthFilter === 'all' ? t('common.all') : monthFilter} sub={t('exp.count', { n: filtered.length })} icon={<Receipt className="h-5 w-5" />} tone="indigo" />
        <StatCard label={t('common.total')} value={inr(filteredTotal)} sub={t('rep.period')} icon={<Wallet className="h-5 w-5" />} tone="emerald" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setMonthFilter('all')}
          className={cn(
            'rounded-xl px-3 py-1.5 text-xs font-bold transition',
            monthFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
          )}
        >
          {t('common.all')}
        </button>
        {months.map((m) => (
          <button
            key={m}
            onClick={() => setMonthFilter(m)}
            className={cn(
              'rounded-xl px-3 py-1.5 text-xs font-bold transition',
              monthFilter === m ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            )}
          >
            {m}
          </button>
        ))}
      </div>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState icon={<Wallet className="h-8 w-8" />} title={t('exp.noExpenses')} />
        ) : (
          <div className="divide-y divide-slate-50">
            {filtered.map((x) => (
              <div key={x.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-800">{x.description}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
                    <span>{fmtDate(x.expense_date, lang)}</span>
                    <span>·</span>
                    <span className="uppercase">{x.payment_mode}</span>
                  </p>
                </div>
                <Badge tone={CAT_TONE[x.category] || 'slate'}>{t(catKey(x.category))}</Badge>
                <span className="w-24 text-right text-sm font-extrabold text-rose-600">{inr(x.amount)}</span>
                <button onClick={() => remove(x)} className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={t('exp.addExpense')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>{t('common.cancel')}</Button>
            <Button form="expense-form" type="submit" loading={saving}>{t('common.save')}</Button>
          </>
        }
      >
        <form id="expense-form" onSubmit={save} className="space-y-3.5">
          <Field label={t('exp.category')}>
            <div className="grid grid-cols-2 gap-1.5">
              {CATS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setCategory(c)}
                  className={cn(
                    'rounded-xl px-2 py-2 text-xs font-bold transition',
                    category === c ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  )}
                >
                  {t(catKey(c))}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t('exp.description')} required>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Electricity bill / delivery…" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('common.amount')} required>
              <Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-lg font-extrabold" placeholder="0" />
            </Field>
            <Field label={t('exp.expenseDate')}>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
          <Field label={t('pos.paymentMode')}>
            <Select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="cash">{t('pos.cash')}</option>
              <option value="upi">{t('pos.upi')}</option>
              <option value="card">{t('pos.card')}</option>
              <option value="credit">{t('pos.credit')}</option>
            </Select>
          </Field>
        </form>
      </Modal>
    </div>
  );
}