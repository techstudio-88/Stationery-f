'use client';

import React, { useState } from 'react';
import { DEMO_PASSWORD } from '../lib/demo';
import {
  ArrowRight,
  BadgeCheck,
  BarChart3,
  CheckCircle2,
  Languages,
  LogIn,
  Package,
  ShieldCheck,
  Store,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { BrandLockup } from './Logo';
import { Button, Field, Input, cn } from './ui';
import { useI18n, LANG_SHORT, type TKey } from '../lib/i18n';
import type { Lang } from '../lib/types';
import { createShop, joinShop, signIn, signOut, signUp } from '../lib/db';

type Tab = 'signin' | 'create' | 'join';

interface Props {
  /** true when the user is signed in but has no shop profile yet */
  onboarding?: boolean;
  userEmail?: string | null;
  onAuthed: () => void;
  onSignedOut: () => void;
}

const DEMO_ACCOUNTS = [
  { email: 'owner@kalamkosh.in', labelKey: 'auth.fillOwner' as TKey, tone: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
  { email: 'manager@kalamkosh.in', labelKey: 'auth.fillManager' as TKey, tone: 'bg-violet-50 text-violet-700 ring-violet-200' },
  { email: 'cashier@kalamkosh.in', labelKey: 'auth.fillCashier' as TKey, tone: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  { email: 'worker@kalamkosh.in', labelKey: 'auth.fillWorker' as TKey, tone: 'bg-amber-50 text-amber-700 ring-amber-200' },
];

export default function AuthScreen({ onboarding, userEmail, onAuthed, onSignedOut }: Props) {
  const { t, lang, setLang } = useI18n();
  const [tab, setTab] = useState<Tab>(onboarding ? 'create' : 'signin');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // sign in
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // shared
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [shopName, setShopName] = useState('');
  const [shopCode, setShopCode] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const tabs: { id: Tab; label: string; icon: React.ReactNode; show: boolean }[] = [
    { id: 'signin', label: t('auth.signIn'), icon: <LogIn className="h-3.5 w-3.5" />, show: !onboarding },
    { id: 'create', label: t('auth.createShop'), icon: <Store className="h-3.5 w-3.5" />, show: true },
    { id: 'join', label: t('auth.joinShop'), icon: <UserPlus className="h-3.5 w-3.5" />, show: true },
  ];

  const errText = (msg: string): string => {
    const known = msg as TKey;
    if (known in { auth: 1 } as never) return msg;
    // db layer returns i18n keys for mapped auth errors
    if (msg.startsWith('auth.')) {
      try {
        return t(msg as TKey);
      } catch {
        return msg;
      }
    }
    return msg;
  };

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError(t(email.trim() ? 'auth.needPassword' : 'auth.needEmail'));
      return;
    }
    setBusy(true);
    try {
      await signIn(email.trim(), password);
      onAuthed();
    } catch (err) {
      setError(errText((err as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!fullName.trim()) return setError(t('auth.needName'));
    if (!shopName.trim()) return setError(t('auth.needShopName'));
    if (!/^\S+@\S+\.\S+$/.test(newEmail.trim())) return setError(t('auth.needEmail'));
    if (newPassword.length < 6) return setError(t('auth.needPassword'));
    setBusy(true);
    try {
      if (!onboarding) {
        const { data, error: signUpErr } = await signUpSafe(newEmail.trim(), newPassword, fullName.trim());
        if (signUpErr) throw new Error(signUpErr);
        if (!data || !data.session) {
          setInfo('Account created! Please sign in with your email and password.');
          setTab('signin');
          setEmail(newEmail.trim());
          setPassword(newPassword);
          return;
        }
      }
      await createShop(shopName.trim(), fullName.trim(), phone.trim());
      onAuthed();
    } catch (err) {
      setError(errText((err as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!fullName.trim()) return setError(t('auth.needName'));
    if (!shopCode.trim()) return setError(t('auth.needCode'));
    if (!/^\S+@\S+\.\S+$/.test(newEmail.trim())) return setError(t('auth.needEmail'));
    if (newPassword.length < 6) return setError(t('auth.needPassword'));
    setBusy(true);
    try {
      if (!onboarding) {
        const { data, error: signUpErr } = await signUpSafe(newEmail.trim(), newPassword, fullName.trim());
        if (signUpErr) throw new Error(signUpErr);
        if (!data || !data.session) {
          setInfo('Account created! Please sign in, then join with your shop code.');
          setTab('signin');
          setEmail(newEmail.trim());
          setPassword(newPassword);
          return;
        }
      }
      await joinShop(shopCode.trim().toUpperCase(), fullName.trim(), phone.trim());
      onAuthed();
    } catch (err) {
      setError(errText((err as Error).message));
    } finally {
      setBusy(false);
    }
  }

  const features: { icon: React.ReactNode; key: TKey }[] = [
    { icon: <BadgeCheck className="h-4 w-4" />, key: 'auth.feature1' },
    { icon: <Package className="h-4 w-4" />, key: 'auth.feature2' },
    { icon: <Wallet className="h-4 w-4" />, key: 'auth.feature3' },
    { icon: <Users className="h-4 w-4" />, key: 'auth.feature4' },
    { icon: <Languages className="h-4 w-4" />, key: 'auth.feature5' },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 lg:flex-row">
      {/* brand panel */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-[#0f0d33] px-6 py-8 text-white lg:w-[46%] lg:px-12 lg:py-12">
        <div className="absolute inset-0 bg-[radial-gradient(120%_100%_at_0%_0%,#4338ca_0%,#1e1b4b_50%,#0b0a2a_100%)]" />
        <div className="kk-glow absolute -right-24 -bottom-24 h-80 w-80 rounded-full bg-fuchsia-500/25 blur-3xl" />
        <div className="absolute inset-0 opacity-[0.06] [background-image:linear-gradient(rgba(255,255,255,0.7)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.7)_1px,transparent_1px)] [background-size:40px_40px]" />

        <div className="relative z-10 flex items-center justify-between">
          <BrandLockup light markSize={44} />
          <div className="flex items-center gap-1 rounded-xl bg-white/10 p-1 ring-1 ring-white/15 backdrop-blur">
            {(['en', 'hi', 'hinglish'] as Lang[]).map((l) => (
              <button
                key={l}
                onClick={() => setLang(l)}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-xs font-bold transition',
                  lang === l ? 'bg-white text-indigo-700 shadow-sm' : 'text-white/70 hover:text-white'
                )}
              >
                {LANG_SHORT[l]}
              </button>
            ))}
          </div>
        </div>

        <div className="relative z-10 my-8 lg:my-0">
          <h1 className="text-3xl leading-tight font-black tracking-tight sm:text-4xl">
            {t('splash.tagline')}
          </h1>
          <p className="mt-3 max-w-md text-sm text-indigo-100/70">{t('auth.subtitle')}</p>
          <ul className="mt-7 hidden space-y-3 lg:block">
            {features.map((f, i) => (
              <li key={i} className="flex items-center gap-3 text-sm text-indigo-50/90">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-white/10 text-amber-300 ring-1 ring-white/15">
                  {f.icon}
                </span>
                {t(f.key)}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 hidden items-center gap-2 text-xs text-white/40 lg:flex">
          <ShieldCheck className="h-4 w-4" />
          Role-based access · Supabase secured
        </div>
      </div>

      {/* form panel */}
      <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8">
        <div className="w-full max-w-md">
          {onboarding && (
            <div className="mb-4 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3 text-xs text-indigo-700">
              <p className="font-semibold">{t('auth.noProfile')}</p>
              <p className="mt-0.5 opacity-80">{userEmail}</p>
              <button onClick={onSignedOut} className="mt-2 font-bold underline">
                {t('common.signOut')}
              </button>
            </div>
          )}

          <div className="mb-5 text-center lg:text-left">
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">{t('auth.title')}</h2>
            <p className="mt-1 text-sm text-slate-500">{t('auth.subtitle')}</p>
          </div>

          {/* tabs */}
          <div className="mb-5 grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1">
            {tabs
              .filter((tb) => tb.show)
              .map((tb) => (
                <button
                  key={tb.id}
                  onClick={() => {
                    setTab(tb.id);
                    setError(null);
                    setInfo(null);
                  }}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition sm:text-sm',
                    tab === tb.id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  )}
                >
                  {tb.icon}
                  <span className="truncate">{tb.label}</span>
                </button>
              ))}
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-700">
              {info}
            </div>
          )}

          {tab === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-4">
              <Field label={t('common.email')}>
                <Input
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <Field label={t('common.password')}>
                <Input
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <Button type="submit" size="lg" block loading={busy}>
                {t('auth.signInBtn')}
                <ArrowRight className="h-4 w-4" />
              </Button>

              {!onboarding && (
                <div className="pt-2">
                  <p className="mb-2 flex items-center gap-2 text-[11px] font-bold tracking-wide text-slate-400 uppercase">
                    {t('auth.demoTitle')}
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-700">DEMO</span>
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {DEMO_ACCOUNTS.map((d) => (
                      <button
                        key={d.email}
                        type="button"
                        onClick={() => {
                          setEmail(d.email);
                          setPassword(DEMO_PASSWORD);
                          setError(null);
                        }}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-bold ring-1 ring-inset transition hover:brightness-95',
                          d.tone
                        )}
                      >
                        {t(d.labelKey)}
                        <CheckCircle2 className="h-3.5 w-3.5 opacity-60" />
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-center text-[11px] text-slate-400">{t('auth.demoHint')}</p>
                  <p className="mt-1 rounded-xl bg-amber-50 px-3 py-2 text-center text-[11px] leading-relaxed text-amber-800">
                    {t('auth.demoNote')}
                  </p>
                </div>
              )}
            </form>
          )}

          {tab === 'create' && (
            <form onSubmit={handleCreate} className="space-y-3.5">
              <p className="rounded-xl bg-indigo-50/70 px-3 py-2 text-xs font-medium text-indigo-700">
                {t('auth.createShopDesc')} · {t('auth.shopReady')}
              </p>
              <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">{t('auth.createEmptyNote')}</p>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label={t('auth.fullName')} required>
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Aarav Sharma" />
                </Field>
                <Field label={t('auth.shopPhone')}>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
                </Field>
              </div>
              <Field label={t('auth.shopName')} required>
                <Input value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder="Sharma Stationery" />
              </Field>
              {!onboarding && (
                <>
                  <Field label={t('common.email')} required>
                    <Input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="you@example.com" />
                  </Field>
                  <Field label={t('common.password')} required hint="Min 6 characters">
                    <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="••••••••" />
                  </Field>
                </>
              )}
              <Button type="submit" size="lg" block loading={busy}>
                <Store className="h-4 w-4" />
                {t('auth.createBtn')}
              </Button>
            </form>
          )}

          {tab === 'join' && (
            <form onSubmit={handleJoin} className="space-y-3.5">
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">{t('auth.joinShopDesc')}</p>
              <Field label={t('auth.shopCode')} required hint="6-letter code from the owner, e.g. KALAM1">
                <Input
                  value={shopCode}
                  onChange={(e) => setShopCode(e.target.value.toUpperCase())}
                  placeholder="KALAM1"
                  className="text-center text-lg font-black tracking-[0.3em] uppercase"
                  maxLength={8}
                />
              </Field>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label={t('auth.fullName')} required>
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Raju Kumar" />
                </Field>
                <Field label={t('auth.yourPhone')}>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
                </Field>
              </div>
              {!onboarding && (
                <>
                  <Field label={t('common.email')} required>
                    <Input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="staff@example.com" />
                  </Field>
                  <Field label={t('common.password')} required hint="Min 6 characters">
                    <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="••••••••" />
                  </Field>
                </>
              )}
              <Button type="submit" size="lg" block loading={busy}>
                <UserPlus className="h-4 w-4" />
                {t('auth.joinBtn')}
              </Button>
            </form>
          )}

          <div className="mt-6 flex items-center justify-center gap-4 text-[11px] text-slate-400 lg:hidden">
            <span className="inline-flex items-center gap-1"><BarChart3 className="h-3.5 w-3.5" /> Reports</span>
            <span className="inline-flex items-center gap-1"><Package className="h-3.5 w-3.5" /> Stock</span>
            <span className="inline-flex items-center gap-1"><Wallet className="h-3.5 w-3.5" /> Udhaar</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* thin wrapper so we can map supabase errors to i18n keys without throwing in the form handlers */
async function signUpSafe(email: string, password: string, name: string) {
  try {
    const data = await signUp(email, password, name);
    return { data, error: null as string | null };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}