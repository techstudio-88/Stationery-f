'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BarChart3,
  BellRing,
  CalendarClock,
  Check,
  Copy,
  Download,
  IndianRupee,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Spinner, StatCard, cn } from '../ui';
import { useI18n } from '../../lib/i18n';
import {
  adminArchiveGet,
  adminArchiveList,
  adminGeneratePassword,
  adminListShops,
  adminPurge,
  adminSendReminder,
  adminSession,
  adminSetSubscription,
  adminSignIn,
  adminSignOut,
  listReminders,
} from '../../lib/db';
import { downloadFile, fmtDate, inr } from '../../lib/format';
import type { AdminShop, ArchiveRow, PaymentReminder } from '../../lib/types';
import { LogoMark } from '../Logo';

const PLAN_CHOICES = [1, 3, 6, 12];
/** The plan price is fixed — every activation / deactivation records Rs 200. */
const PLAN_PRICE = 200;

function randomPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let s = 'Kk@';
  for (let i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

function waLink(phone: string, msg: string) {
  const digits = (phone || '').replace(/\D/g, '');
  const to = digits.length >= 10 ? digits : '';
  return `https://wa.me/${to}?text=${encodeURIComponent(msg)}`;
}

export default function Admin() {
  const { t, lang } = useI18n();

  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [password, setPassword] = useState('');
  const [loginErr, setLoginErr] = useState(false);
  const [busy, setBusy] = useState(false);

  const [shops, setShops] = useState<AdminShop[]>([]);
  const [reminders, setReminders] = useState<PaymentReminder[]>([]);
  const [archive, setArchive] = useState<ArchiveRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'expired'>('all');
  const [flash, setFlash] = useState<string | null>(null);

  // plan modal
  const [planFor, setPlanFor] = useState<AdminShop | null>(null);
  const [months, setMonths] = useState(1);

  // password modal
  const [pwFor, setPwFor] = useState<AdminShop | null>(null);
  const [pwValue, setPwValue] = useState('');
  const [copied, setCopied] = useState(false);

  // reminder modal
  const [remFor, setRemFor] = useState<AdminShop | null>(null);
  const [remMsg, setRemMsg] = useState('');

  const say = (m: string) => {
    setFlash(m);
    setTimeout(() => setFlash(null), 3200);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, r, a] = await Promise.all([adminListShops(), listReminders(40), adminArchiveList().catch(() => [] as ArchiveRow[])]);
      setShops(s);
      setReminders(r);
      setArchive(a);
    } catch (err) {
      say((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  // boot: reuse an existing admin session if there is one
  useEffect(() => {
    (async () => {
      try {
        const session = await adminSession();
        setAuthed(!!session);
      } catch {
        setAuthed(false);
      } finally {
        setChecking(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!authed) return;
    void (async () => {
      await load();
      // quietly run the 90-day auto-delete sweep
      try {
        const n = await adminPurge();
        if (n > 0) {
          say(t('admin.purged', { n }));
          await load();
        }
      } catch {
        /* ignore */
      }
    })();
  }, [authed, load, t]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr(false);
    setBusy(true);
    try {
      await adminSignIn(password.trim());
      setPassword('');
      setAuthed(true);
    } catch {
      setLoginErr(true);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    await adminSignOut();
    setAuthed(false);
    setShops([]);
    setReminders([]);
  };

  const activate = async () => {
    if (!planFor) return;
    setBusy(true);
    try {
      await adminSetSubscription(planFor.shop_id, months, PLAN_PRICE, 'active');
      say(`${planFor.shop_name}: ${months} ${t('admin.months')} ✓`);
      setPlanFor(null);
      await load();
    } catch (err) {
      say((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async (s: AdminShop) => {
    if (!window.confirm(`${t('admin.deactivate')} — ${s.shop_name}?`)) return;
    setBusy(true);
    try {
      await adminSetSubscription(s.shop_id, 0, PLAN_PRICE, 'suspended');
      say(`${s.shop_name}: ${t('admin.deactivate')} ✓`);
      await load();
    } catch (err) {
      say((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const generatePassword = async () => {
    if (!pwFor) return;
    const pw = randomPassword();
    setBusy(true);
    try {
      const res = await adminGeneratePassword(pwFor.shop_id, pw);
      if (!res.ok) return say(res.error || 'failed');
      setPwValue(pw);
      await load();
    } catch (err) {
      say((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const openReminder = (s: AdminShop) => {
    setRemFor(s);
    setRemMsg(
      t('admin.reminderMsg', {
        owner: s.owner_name || s.shop_name,
        shop: s.shop_name,
        date: fmtDate(s.ends_at, lang),
        upi: s.upi_id || '8859985492@fam',
      })
    );
  };

  const sendReminder = async () => {
    if (!remFor || !remMsg.trim()) return;
    setBusy(true);
    try {
      await adminSendReminder(remFor.shop_id, 'whatsapp', remMsg.trim());
      say(t('admin.reminderSent'));
      setRemFor(null);
      await load();
    } catch (err) {
      say((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  const purge = async () => {
    if (!window.confirm(`${t('admin.purgeBtn')}?`)) return;
    setBusy(true);
    try {
      const n = await adminPurge();
      say(t('admin.purged', { n }));
      await load();
    } catch (err) {
      say((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /** Shops that will be auto-deleted on the next sweep — warn before it happens. */
  const willPurge = useMemo(() => {
    const dying = shops.filter((s) => s.status !== 'active' && s.grace_days_left <= 30);
    const days = dying.length ? Math.max(0, Math.min(...dying.map((s) => s.grace_days_left))) : 0;
    return { count: dying.length, days };
  }, [shops]);

  const downloadArchive = async (a: ArchiveRow) => {
    try {
      const data = await adminArchiveGet(a.shop_id);
      downloadFile(`shop-archive-${a.shop_name.replace(/\s+/g, '-')}.json`, JSON.stringify(data ?? {}, null, 2), 'application/json');
      say(t('admin.archived'));
    } catch (err) {
      say((err as Error).message);
    }
  };

  const stats = useMemo(() => {
    const active = shops.filter((s) => s.status === 'active');
    const expired = shops.filter((s) => s.status !== 'active');
    const expiring = active.filter((s) => s.days_left <= 7);
    return {
      total: shops.length,
      active: active.length,
      expired: expired.length,
      expiring: expiring.length,
      revenue: shops.reduce((a, s) => a + Number(s.revenue || 0), 0),
      bills: shops.reduce((a, s) => a + Number(s.sales_count || 0), 0),
      planValue: shops.reduce((a, s) => a + Number(s.amount || 0), 0),
    };
  }, [shops]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter((s) => {
      if (filter === 'active' && s.status !== 'active') return false;
      if (filter === 'expired' && s.status === 'active') return false;
      if (!q) return true;
      return (
        s.shop_name.toLowerCase().includes(q) ||
        (s.owner_name || '').toLowerCase().includes(q) ||
        (s.owner_email || '').toLowerCase().includes(q) ||
        (s.owner_phone || '').toLowerCase().includes(q)
      );
    });
  }, [shops, search, filter]);

  /* ------------------------------ login ------------------------------ */
  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
        <div className="kk-pop w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-7 shadow-xl">
          <div className="mb-4 flex items-center justify-center gap-2">
            <LogoMark size={34} />
            <span className="text-sm font-extrabold tracking-tight text-slate-900">KalamKosh</span>
          </div>
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-center text-xl font-extrabold tracking-tight text-slate-900">{t('admin.loginTitle')}</h1>
          <p className="mt-1 text-center text-xs text-slate-500">{t('admin.loginSub')}</p>

          <form onSubmit={login} className="mt-5 space-y-3">
            <Field label={t('admin.password')}>
              <Input
                type="password"
                autoFocus
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setLoginErr(false);
                }}
                placeholder="••••••••"
                className="text-center text-base font-bold tracking-widest"
              />
            </Field>
            {loginErr && (
              <p className="kk-fade rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-center text-xs font-bold text-rose-700">
                {t('admin.wrong')}
              </p>
            )}
            <Button type="submit" block size="lg" loading={busy}>
              <Lock className="h-4 w-4" />
              {t('admin.loginBtn')}
            </Button>
          </form>
        </div>
      </div>
    );
  }

  /* ---------------------------- dashboard ---------------------------- */
  return (
    <div className="min-h-screen bg-slate-100">
      {flash && (
        <div className="kk-fade-up fixed inset-x-0 bottom-5 z-[90] flex justify-center px-4">
          <div className="rounded-2xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-xl">{flash}</div>
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <LogoMark size={30} />
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">{t('admin.title')}</h1>
              <p className="hidden text-[11px] text-slate-500 sm:block">{t('admin.subtitle')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={load} loading={loading}>
              <RefreshCw className="h-3.5 w-3.5" />
              {t('admin.refresh')}
            </Button>
            <Button size="sm" variant="dark" onClick={logout}>
              <Lock className="h-3.5 w-3.5" />
              {t('admin.logout')}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-4 py-5 sm:px-6">
        {/* stats */}
        <div className="kk-stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <StatCard label={t('admin.totalShops')} value={stats.total} icon={<Store className="h-5 w-5" />} tone="indigo" />
          <StatCard label={t('admin.activeShops')} value={stats.active} icon={<Check className="h-5 w-5" />} tone="emerald" />
          <StatCard label={t('admin.expiring')} value={stats.expiring} icon={<CalendarClock className="h-5 w-5" />} tone="amber" />
          <StatCard label={t('admin.expired')} value={stats.expired} icon={<Lock className="h-5 w-5" />} tone="rose" />
          <StatCard label={t('admin.totalRevenue')} value={inr(stats.revenue)} sub={`${stats.bills} ${t('admin.bills')}`} icon={<BarChart3 className="h-5 w-5" />} tone="violet" />
          <StatCard label={t('admin.planValue')} value={inr(stats.planValue)} icon={<IndianRupee className="h-5 w-5" />} tone="sky" />
        </div>

        {/* notes */}
        <div className="grid gap-3 lg:grid-cols-3">
          <Card className="kk-fade-up p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <CalendarClock className="h-4 w-4 text-indigo-500" />
              {t('admin.plan')}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{t('admin.subNote')}</p>
          </Card>
          <Card className="kk-fade-up p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <Wallet className="h-4 w-4 text-emerald-500" />
              {t('admin.upiId')}
            </p>
            <code className="mt-1.5 block rounded-lg bg-slate-900 px-3 py-2 text-center text-sm font-black text-white">8859985492@fam</code>
          </Card>
          <Card className="kk-fade-up p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <Trash2 className="h-4 w-4 text-rose-500" />
              {t('admin.purge')}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{t('admin.purgeDesc')}</p>
            {willPurge.count > 0 && (
              <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200">
                {t('admin.purgeWarn', { n: willPurge.count, d: willPurge.days })}
              </p>
            )}
            <Button size="sm" variant="danger" className="mt-2.5" onClick={purge} loading={busy}>
              <Trash2 className="h-3.5 w-3.5" />
              {t('admin.purgeBtn')}
            </Button>
          </Card>
        </div>

        {/* filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('admin.search')} className="pl-9" />
          </div>
          <div className="flex gap-1 rounded-xl bg-white p-1 ring-1 ring-slate-200">
            {(['all', 'active', 'expired'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-bold transition',
                  filter === f ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100'
                )}
              >
                {t(`admin.filter${f[0].toUpperCase()}${f.slice(1)}` as Parameters<ReturnType<typeof useI18n>['t']>[0])}
              </button>
            ))}
          </div>
        </div>

        {/* shops */}
        {loading && shops.length === 0 ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-8 w-8" />
          </div>
        ) : visible.length === 0 ? (
          <Card>
            <EmptyState icon={<Store className="h-8 w-8" />} title={t('admin.noShops')} />
          </Card>
        ) : (
          <div className="kk-stagger grid gap-3 lg:grid-cols-2">
            {visible.map((s) => {
              const active = s.status === 'active';
              const soon = active && s.days_left <= 7;
              return (
                <Card key={s.shop_id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-base font-extrabold text-slate-900">{s.shop_name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {s.owner_name || '—'} · {s.owner_email || '—'}
                        {s.owner_phone ? ` · ${s.owner_phone}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge tone="indigo">{inr(PLAN_PRICE)}</Badge>
                      <Badge tone={active ? (soon ? 'amber' : 'emerald') : 'rose'}>
                        {t(`admin.${active ? (soon ? 'expiring' : 'activeShops') : 'expired'}` as Parameters<ReturnType<typeof useI18n>['t']>[0])}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      <p className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">{t('admin.plan')}</p>
                      <p className="text-sm font-extrabold text-slate-800">
                        {s.plan_months} {t('admin.months')}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      <p className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">{t('admin.period')}</p>
                      <p className="truncate text-xs font-bold text-slate-700">
                        {fmtDate(s.starts_at, lang)} → {fmtDate(s.ends_at, lang)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      <p className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">{t('admin.daysLeft')}</p>
                      <p className={cn('text-sm font-extrabold', active ? (soon ? 'text-amber-600' : 'text-emerald-600') : 'text-rose-600')}>
                        {s.days_left}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      <p className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">{t('admin.grace')}</p>
                      <p className="text-sm font-extrabold text-slate-700">
                        {s.grace_days_left > 0 ? `${s.grace_days_left} d` : '—'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                    <span>
                      {t('admin.revenue')}: <b className="text-slate-700">{inr(s.revenue)}</b>
                    </span>
                    <span>
                      {t('admin.bills')}: <b className="text-slate-700">{s.sales_count}</b>
                    </span>
                    <span>
                      {t('admin.products')}: <b className="text-slate-700">{s.products_count}</b>
                    </span>
                    <span>
                      {t('admin.staff')}: <b className="text-slate-700">{s.staff_count}</b>
                    </span>
                    <span>
                      {t('admin.amount')}: <b className="text-slate-700">{inr(PLAN_PRICE)}</b>
                    </span>
                    <span>
                      {t('admin.lastReminder')}: <b className="text-slate-700">{s.last_reminder_at ? fmtDate(s.last_reminder_at, lang) : t('admin.never')}</b>
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        setPlanFor(s);
                        setMonths(Math.max(s.plan_months || 1, 1));
                      }}
                    >
                      <CalendarClock className="h-3.5 w-3.5" />
                      {t('admin.extend')}
                    </Button>
                    {active ? (
                      <Button size="sm" variant="secondary" onClick={() => deactivate(s)} loading={busy}>
                        <Lock className="h-3.5 w-3.5" />
                        {t('admin.deactivate')}
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setPwFor(s);
                        setPwValue('');
                      }}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {t('admin.passwordGen')}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => openReminder(s)}>
                      <BellRing className="h-3.5 w-3.5" />
                      {t('admin.reminder')}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* deleted-shop archive: data stays downloadable after the 90-day sweep */}
        {archive.length > 0 && (
          <Card className="p-4">
            <p className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800">
              <Archive className="h-4 w-4 text-slate-500" />
              {t('admin.archive')}
            </p>
            <div className="thin-scroll max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {archive.map((a) => (
                <div key={a.shop_id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-700">{a.shop_name}</p>
                    <p className="text-[10px] text-slate-400">
                      {fmtDate(a.archived_at, lang)} · {a.sales} {t('admin.bills')} · {a.products} {t('admin.products')}
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => downloadArchive(a)}>
                    <Download className="h-3.5 w-3.5" />
                    {t('admin.archive')}
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* reminders log */}
        <Card className="p-4">
          <p className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800">
            <BellRing className="h-4 w-4 text-indigo-500" />
            {t('admin.reminders')}
          </p>
          {reminders.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">{t('admin.noReminders')}</p>
          ) : (
            <div className="thin-scroll max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {reminders.map((r) => (
                <div key={r.id} className="rounded-xl bg-slate-50 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-bold text-slate-700">{r.shop?.name || r.shop_id.slice(0, 8)}</p>
                    <span className="shrink-0 text-[10px] text-slate-400">{fmtDate(r.sent_at, lang)}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">{r.message}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </main>

      {/* plan / duration modal */}
      <Modal
        open={!!planFor}
        onClose={() => setPlanFor(null)}
        title={`${t('admin.extend')} — ${planFor?.shop_name || ''}`}
        sub={t('admin.durationHint')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPlanFor(null)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={activate} loading={busy}>
              {t('admin.extend')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label={t('admin.duration')}>
            <div className="grid grid-cols-4 gap-2">
              {PLAN_CHOICES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMonths(m)}
                  className={cn(
                    'rounded-xl px-2 py-2.5 text-sm font-extrabold transition',
                    months === m ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t('admin.amount')} hint={t('admin.priceFixed')}>
            <Input type="number" value={PLAN_PRICE} readOnly className="bg-slate-50 font-extrabold text-slate-700" />
          </Field>
          {planFor && (
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
              {t('admin.period')}: <b className="text-slate-700">{fmtDate(planFor.starts_at, lang)} → {fmtDate(planFor.ends_at, lang)}</b>
              <br />
              {t('admin.daysLeft')}: <b className="text-slate-700">{planFor.days_left}</b>
            </div>
          )}
        </div>
      </Modal>

      {/* password modal */}
      <Modal
        open={!!pwFor}
        onClose={() => setPwFor(null)}
        title={`${t('admin.passwordGen')} — ${pwFor?.shop_name || ''}`}
        sub={t('admin.passwordGenDesc')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPwFor(null)}>
              {t('common.close')}
            </Button>
            {!pwValue ? (
              <Button onClick={generatePassword} loading={busy}>
                <KeyRound className="h-4 w-4" />
                {t('admin.generate')}
              </Button>
            ) : (
              <Button onClick={() => copy(pwValue)}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {t('upi.copyId')}
              </Button>
            )}
          </>
        }
      >
        {pwValue ? (
          <div className="kk-pop rounded-2xl bg-slate-900 p-4 text-center">
            <p className="text-[11px] font-bold tracking-wide text-white/50 uppercase">{t('admin.generated')}</p>
            <code className="mt-1.5 block text-xl font-black tracking-wider text-white">{pwValue}</code>
            <p className="mt-2 text-[11px] text-white/50">{pwFor?.owner_email}</p>
          </div>
        ) : (
          <p className="py-4 text-center text-xs text-slate-500">{t('admin.passwordGenDesc')}</p>
        )}
      </Modal>

      {/* reminder modal */}
      <Modal
        open={!!remFor}
        onClose={() => setRemFor(null)}
        title={`${t('admin.reminder')} — ${remFor?.shop_name || ''}`}
        sub={t('admin.reminderDesc')}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => copy(remMsg)}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {t('admin.copyMsg')}
            </Button>
            <a
              href={waLink(remFor?.owner_phone || '', remMsg)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-500"
            >
              {t('admin.whatsapp')}
            </a>
            <Button onClick={sendReminder} loading={busy}>
              {t('admin.sendReminder')}
            </Button>
          </>
        }
      >
        <Field label={t('admin.reminderMsg').split('{')[0].trim()}>
          <textarea
            value={remMsg}
            onChange={(e) => setRemMsg(e.target.value)}
            rows={5}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
          />
        </Field>
        <p className="mt-2 text-[11px] text-slate-400">
          {t('admin.upiId')}: <b className="text-slate-600">{remFor?.upi_id || '8859985492@fam'}</b>
        </p>
      </Modal>
    </div>
  );
}