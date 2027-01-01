'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode, Smartphone, Upload } from 'lucide-react';
import { Button, cn } from './ui';
import { useI18n } from '../lib/i18n';
import { inr } from '../lib/format';

/** Build a UPI deep link that opens any UPI app on the phone. */
export function upiUri(upiId: string, name: string, amount: number): string {
  const params = new URLSearchParams();
  params.set('pa', upiId.trim());
  if (name) params.set('pn', name);
  if (amount > 0) params.set('am', String(Math.round(amount * 100) / 100));
  params.set('cu', 'INR');
  return `upi://pay?${params.toString()}`;
}

/**
 * Shows a payee's UPI QR (uploaded image, or a QR generated from their UPI ID)
 * plus a button that opens the phone's UPI app on that exact QR / UPI ID.
 */
export function UpiPay({
  upiId,
  upiQr,
  name,
  amount,
  className,
}: {
  upiId?: string | null;
  upiQr?: string | null;
  name: string;
  amount: number;
  className?: string;
}) {
  const { t } = useI18n();
  const [generated, setGenerated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const uri = useMemo(() => (upiId && upiId.trim() ? upiUri(upiId, name, amount) : ''), [upiId, name, amount]);

  useEffect(() => {
    let alive = true;
    if (!upiQr && uri) {
      QRCode.toDataURL(uri, { width: 260, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } })
        .then((d) => alive && setGenerated(d))
        .catch(() => alive && setGenerated(null));
    } else {
      setGenerated(null);
    }
    return () => {
      alive = false;
    };
  }, [upiQr, uri]);

  const src = upiQr || generated;

  const copyId = async () => {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  };

  if (!src && !upiId) {
    return (
      <div className={cn('rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center', className)}>
        <QrCode className="mx-auto mb-2 h-6 w-6 text-slate-300" />
        <p className="text-xs leading-relaxed text-slate-500">{t('upi.none')}</p>
      </div>
    );
  }

  return (
    <div className={cn('kk-fade-up rounded-2xl border border-slate-200 bg-white p-4', className)}>
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
        <div className="grid h-40 w-40 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={t('upi.qr')} className="h-full w-full object-contain p-1.5" />
          ) : (
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
          )}
        </div>

        <div className="min-w-0 flex-1 text-center sm:text-left">
          <p className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">{t('upi.title')}</p>
          {upiId ? (
            <div className="mt-1 flex items-center justify-center gap-2 sm:justify-start">
              <code className="truncate rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-700">{upiId}</code>
              <button
                type="button"
                onClick={copyId}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600"
                title={t('upi.copyId')}
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          ) : (
            <p className="mt-1 text-xs text-slate-500">{t('upi.scanHint')}</p>
          )}

          {amount > 0 && (
            <p className="mt-2 text-sm font-bold text-slate-700">
              {t('upi.scanPay', { amount: inr(amount) })}
            </p>
          )}

          {uri && (
            <a
              href={uri}
              className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 text-sm font-semibold text-white shadow-sm shadow-emerald-200 transition hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] sm:w-auto"
            >
              <Smartphone className="h-4 w-4" />
              {t('upi.payApp')}
            </a>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{t('upi.payAppHint')}</p>
        </div>
      </div>
    </div>
  );
}

/** Upload a QR photo (auto-resized to a small data URL so it stores cheaply). */
export function QrUpload({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 260;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        onChange(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex items-center gap-3">
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="QR" className="h-20 w-20 rounded-xl bg-white object-contain ring-1 ring-slate-200" />
      ) : (
        <div className="grid h-20 w-20 place-items-center rounded-xl bg-slate-50 text-slate-300 ring-1 ring-slate-200">
          <QrCode className="h-7 w-7" />
        </div>
      )}
      <div className="flex flex-col items-start gap-1.5">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
        <Button type="button" size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>
          <Upload className="h-3.5 w-3.5" />
          {t('upi.upload')}
        </Button>
        {value && (
          <button type="button" onClick={() => onChange('')} className="text-[11px] font-semibold text-rose-500 hover:underline">
            {t('upi.remove')}
          </button>
        )}
      </div>
    </div>
  );
}