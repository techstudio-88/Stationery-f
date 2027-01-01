'use client';

import React from 'react';
import { LogOut, ShieldAlert, Smartphone } from 'lucide-react';
import { LogoMark } from './Logo';
import { Button } from './ui';
import { useI18n } from '../lib/i18n';
import type { ShopSubscription } from '../lib/types';

export default function LockScreen({
  sub,
  shopName,
  onSignOut,
}: {
  sub: ShopSubscription | null;
  shopName: string;
  onSignOut: () => void;
}) {
  const { t } = useI18n();
  const upi = sub?.upi_id || '8859985492@fam';
  const grace = Math.max(sub?.grace_days_left ?? 0, 0);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <div className="kk-pop w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-xl">
        <div className="kk-glow mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-100">
          <ShieldAlert className="h-8 w-8" />
        </div>
        <div className="mb-3 flex items-center justify-center gap-2">
          <LogoMark size={30} />
          <span className="text-sm font-extrabold tracking-tight text-slate-900">KalamKosh</span>
        </div>

        <h1 className="text-xl font-extrabold tracking-tight text-slate-900">{t('lock.title')}</h1>
        <p className="mt-1 text-sm font-semibold text-slate-500">{shopName}</p>
        <p className="mt-3 text-sm leading-relaxed text-slate-500">{t('lock.desc')}</p>

        {grace > 0 && (
          <p className="mt-3 inline-block rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700 ring-1 ring-amber-200">
            {t('lock.dataSafe', { n: grace })}
          </p>
        )}

        <div className="mt-5 rounded-2xl bg-slate-900 p-4 text-left text-white">
          <p className="text-[11px] font-bold tracking-wide text-white/50 uppercase">{t('lock.recharge')}</p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <code className="truncate text-base font-black tracking-wide">{upi}</code>
            <a
              href={`upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent('KalamKosh')}&cu=INR`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-400"
            >
              <Smartphone className="h-3.5 w-3.5" />
              {t('upi.payApp')}
            </a>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-white/60">{t('lock.afterPay')}</p>
        </div>

        <Button variant="secondary" size="sm" className="mt-5" onClick={onSignOut}>
          <LogOut className="h-3.5 w-3.5" />
          {t('common.signOut')}
        </Button>
      </div>
    </div>
  );
}