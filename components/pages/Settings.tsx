'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Copy,
  Download,
  History,
  KeyRound,
  Languages,
  LogOut,
  Play,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  User,
} from 'lucide-react';
import { Badge, Button, Card, Field, Input, PageHeader, SectionTitle, Select, Spinner, cn } from '../ui';
import { useApp } from '../../lib/app-context';
import { useI18n, LANG_SHORT } from '../../lib/i18n';
import { backupAll, listActivity, regenerateInviteCode, resetDemoData, signOut, updateShop } from '../../lib/db';
import { downloadFile, fmtDateTime, todayISO } from '../../lib/format';
import { getAutoPrint, setAutoPrint } from '../../lib/receipt-print';
import type { ActivityLog, Lang } from '../../lib/types';

export default function SettingsPage() {
  const { t, lang, setLang } = useI18n();
  const { shop, profile, role, can, toast, refresh, patchShop, replayIntro } = useApp();

  const canEditShop = can('shop_settings');

  const [form, setForm] = useState({
    name: shop.name,
    owner_name: shop.owner_name || '',
    phone: shop.phone || '',
    address: shop.address || '',
    gstin: shop.gstin || '',
    invoice_prefix: shop.invoice_prefix || 'INV',
    invoice_footer: shop.invoice_footer || '',
    upi_id: shop.upi_id || '',
    low_stock_threshold: String(shop.low_stock_threshold ?? 5),
    receipt_paper: shop.receipt_paper || '80mm',
  });
  const [saving, setSaving] = useState(false);

  const [autoPrint, setAutoPrintState] = useState(false);

  useEffect(() => {
    setAutoPrintState(getAutoPrint());
  }, []);

  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [actLoading, setActLoading] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    setForm({
      name: shop.name,
      owner_name: shop.owner_name || '',
      phone: shop.phone || '',
      address: shop.address || '',
      gstin: shop.gstin || '',
      invoice_prefix: shop.invoice_prefix || 'INV',
      invoice_footer: shop.invoice_footer || '',
      upi_id: shop.upi_id || '',
      low_stock_threshold: String(shop.low_stock_threshold ?? 5),
      receipt_paper: shop.receipt_paper || '80mm',
    });
  }, [shop]);

  const loadActivity = useCallback(async () => {
    if (!can('reports')) return;
    setActLoading(true);
    try {
      setActivity(await listActivity(shop.id, 40));
    } catch {
      /* ignore */
    } finally {
      setActLoading(false);
    }
  }, [shop.id, can]);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  const saveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const patch = {
        name: form.name.trim() || shop.name,
        owner_name: form.owner_name.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        gstin: form.gstin.trim() || null,
        invoice_prefix: form.invoice_prefix.trim() || 'INV',
        invoice_footer: form.invoice_footer.trim() || '',
        upi_id: form.upi_id.trim() || null,
        low_stock_threshold: Number(form.low_stock_threshold) || 5,
        receipt_paper: form.receipt_paper,
      };
      await updateShop(shop.id, patch);
      patchShop(patch);
      toast(t('set.shopSaved'));
      await refresh();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const downloadBackup = async () => {
    try {
      toast(t('common.loading'), 'info');
      const data = await backupAll(shop.id);
      downloadFile(`kalamkosh-backup-${todayISO()}.json`, JSON.stringify(data, null, 2), 'application/json');
      toast(t('set.backupDone'));
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const doResetDemo = async () => {
    if (!window.confirm(t('set.resetDemoConfirm'))) return;
    setResetting(true);
    try {
      await resetDemoData();
      toast(t('set.resetDemoDone'));
      await refresh();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setResetting(false);
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(shop.invite_code);
      toast(t('team.codeCopied'));
    } catch {
      toast(shop.invite_code, 'info');
    }
  };

  const regen = async () => {
    if (!window.confirm(`${t('team.regenerate')}?`)) return;
    try {
      const code = await regenerateInviteCode();
      patchShop({ invite_code: code });
      toast(`${t('team.regenerate')}: ${code}`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title={t('set.title')} sub={t('set.subtitle')} />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* shop profile */}
        <Card className="p-5">
          <SectionTitle
            title={
              <span className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-indigo-600" />
                {t('set.shopProfile')}
              </span>
            }
            action={<Badge tone={canEditShop ? 'emerald' : 'slate'}>{t(`role.${role}`)}</Badge>}
          />
          {!canEditShop && (
            <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{t('set.ownerOnly')}</p>
          )}
          <form onSubmit={saveShop} className="grid gap-3 sm:grid-cols-2">
            <Field label={t('set.shopName')} className="sm:col-span-2">
              <Input value={form.name} disabled={!canEditShop} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label={t('set.ownerName')}>
              <Input value={form.owner_name} disabled={!canEditShop} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} />
            </Field>
            <Field label={t('set.shopPhone')}>
              <Input value={form.phone} disabled={!canEditShop} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label={t('set.shopAddress')} className="sm:col-span-2">
              <Input value={form.address} disabled={!canEditShop} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </Field>
            <Field label={t('set.gstin')}>
              <Input value={form.gstin} disabled={!canEditShop} onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
            </Field>
            <Field label={t('set.lowStockThreshold')}>
              <Input type="number" min={0} value={form.low_stock_threshold} disabled={!canEditShop} onChange={(e) => setForm({ ...form, low_stock_threshold: e.target.value })} />
            </Field>
            <Field label={t('set.invoicePrefix')}>
              <Input value={form.invoice_prefix} disabled={!canEditShop} onChange={(e) => setForm({ ...form, invoice_prefix: e.target.value.toUpperCase() })} />
            </Field>
            <Field label={t('set.receiptPaper')}>
              <Select
                value={form.receipt_paper}
                disabled={!canEditShop}
                onChange={(e) => setForm({ ...form, receipt_paper: e.target.value as '58mm' | '80mm' | 'a4' })}
              >
                <option value="58mm">58 mm</option>
                <option value="80mm">80 mm</option>
                <option value="a4">A4</option>
              </Select>
            </Field>
            <Field label={t('set.invoiceFooter')}>
              <Input value={form.invoice_footer} disabled={!canEditShop} onChange={(e) => setForm({ ...form, invoice_footer: e.target.value })} />
            </Field>
            <Field label={t('set.upiId')} hint="8859985492@fam" className="sm:col-span-2">
              <Input value={form.upi_id} disabled={!canEditShop} onChange={(e) => setForm({ ...form, upi_id: e.target.value })} placeholder="yourname@upi" />
            </Field>
            {canEditShop && (
              <div className="sm:col-span-2">
                <Button type="submit" loading={saving}>
                  <Save className="h-4 w-4" />
                  {t('set.saveShop')}
                </Button>
              </div>
            )}
          </form>
        </Card>

        <div className="space-y-4">
          {/* language */}
          <Card className="p-5">
            <SectionTitle
              title={
                <span className="flex items-center gap-2">
                  <Languages className="h-4 w-4 text-indigo-600" />
                  {t('set.language')}
                </span>
              }
              sub={t('set.langDesc')}
            />
            <div className="grid grid-cols-3 gap-2">
              {(['en', 'hi', 'hinglish'] as Lang[]).map((l) => (
                <button
                  key={l}
                  onClick={() => setLang(l)}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-2xl border px-3 py-3.5 transition',
                    lang === l
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 shadow-sm'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                  )}
                >
                  <span className="text-2xl font-black">{LANG_SHORT[l]}</span>
                  <span className="text-xs font-bold">{t(`set.lang.${l}`)}</span>
                </button>
              ))}
            </div>
          </Card>

          {/* invite code (owner) */}
          {role === 'owner' && (
            <Card className="p-5">
              <SectionTitle
                title={
                  <span className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-indigo-600" />
                    {t('team.inviteTitle')}
                  </span>
                }
              />
              <div className="flex items-center gap-2">
                <span className="flex-1 rounded-xl bg-slate-900 px-4 py-3 text-center text-xl font-black tracking-[0.3em] text-white">
                  {shop.invite_code}
                </span>
                <Button variant="secondary" onClick={copyCode}>
                  <Copy className="h-4 w-4" />
                </Button>
                <Button variant="secondary" onClick={regen}>
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">{t('team.inviteDesc')}</p>
            </Card>
          )}

          {/* print */}
          <Card className="p-5">
            <SectionTitle
              title={
                <span className="flex items-center gap-2">
                  <Printer className="h-4 w-4 text-indigo-600" />
                  {t('set.autoPrint')}
                </span>
              }
            />
            <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <input
                type="checkbox"
                checked={autoPrint}
                onChange={(e) => {
                  setAutoPrintState(e.target.checked);
                  setAutoPrint(e.target.checked);
                  toast(e.target.checked ? t('set.autoPrintOn') : t('set.autoPrintOff'), 'info');
                }}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <span className="text-xs leading-relaxed text-slate-600">{t('set.autoPrintHint')}</span>
            </label>
          </Card>

          {/* account */}
          <Card className="p-5">
            <SectionTitle
              title={
                <span className="flex items-center gap-2">
                  <User className="h-4 w-4 text-indigo-600" />
                  {t('set.account')}
                </span>
              }
            />
            <div className="space-y-1.5 text-sm">
              <p className="font-bold text-slate-800">{profile.full_name}</p>
              <p className="text-slate-500">{t('set.signedInAs', { email: profile.email || '' })}</p>
              <p className="text-xs text-slate-400">{t('set.memberSince', { date: fmtDateTime(profile.created_at, lang) })}</p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={replayIntro}>
                <Play className="h-3.5 w-3.5" />
                Replay logo animation
              </Button>
              <a
                href="/yug@admin"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {t('set.adminLink')}
              </a>
              <Button
                variant="danger"
                size="sm"
                onClick={async () => {
                  await signOut();
                }}
              >
                <LogOut className="h-3.5 w-3.5" />
                {t('common.signOut')}
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* backup + activity */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <SectionTitle
            title={
              <span className="flex items-center gap-2">
                <Download className="h-4 w-4 text-indigo-600" />
                {t('set.backup')}
              </span>
            }
            sub={t('set.backupDesc')}
          />
          <Button variant="secondary" onClick={downloadBackup}>
            <Download className="h-4 w-4" />
            {t('set.exportBackup')}
          </Button>
          <div className="mt-5 rounded-xl bg-slate-50 p-3.5">
            <p className="text-xs font-bold text-slate-700">{t('set.about')}</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">{t('set.aboutDesc')}</p>
          </div>
        </Card>

        <Card className="p-5">
          <SectionTitle
            title={
              <span className="flex items-center gap-2">
                <History className="h-4 w-4 text-indigo-600" />
                {t('set.activity')}
              </span>
            }
            action={
              <Button size="sm" variant="ghost" onClick={loadActivity}>
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            }
          />
          {!can('reports') ? (
            <p className="text-xs text-slate-400">{t('set.ownerOnly')}</p>
          ) : actLoading ? (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          ) : activity.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">{t('set.noActivity')}</p>
          ) : (
            <div className="thin-scroll max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {activity.map((a) => (
                <div key={a.id} className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-700">
                      {a.action.replace(/_/g, ' ')}
                      {a.details && typeof a.details === 'object' && 'invoice' in (a.details as Record<string, unknown>) && (
                        <span className="ml-1 font-normal text-slate-400">· {String((a.details as Record<string, unknown>).invoice)}</span>
                      )}
                    </p>
                    <p className="text-[10px] text-slate-400">{a.user_name || '—'}</p>
                  </div>
                  <span className="shrink-0 text-[10px] whitespace-nowrap text-slate-400">{fmtDateTime(a.created_at, lang)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* reset demo data */}
        <Card className="p-5">
          <SectionTitle
            title={
              <span className="flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-rose-500" />
                {t('set.resetDemo')}
              </span>
            }
            sub={t('set.resetDemoDesc')}
          />
          {role === 'owner' ? (
            <Button variant="danger" onClick={doResetDemo} loading={resetting}>
              <RotateCcw className="h-4 w-4" />
              {resetting ? t('set.resetDemoBusy') : t('set.resetDemoBtn')}
            </Button>
          ) : (
            <p className="text-xs text-slate-400">{t('set.ownerOnly')}</p>
          )}
        </Card>
      </div>
    </div>
  );
}