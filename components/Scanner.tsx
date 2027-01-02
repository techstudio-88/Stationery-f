'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, ScanLine } from 'lucide-react';
import { Button, Modal } from './ui';
import { useI18n } from '../lib/i18n';

type QrInstance = {
  start: (
    cam: { facingMode: string },
    cfg: Record<string, unknown>,
    ok: (text: string) => void,
    bad: () => void
  ) => Promise<void>;
  stop: () => Promise<void>;
};
type QrCtor = new (id: string) => QrInstance;

/**
 * Camera barcode / QR scanner (html5-qrcode, loaded lazily so it never runs on
 * the server). Works on Android Chrome, iOS Safari and desktop.
 *
 * `continuous` keeps the camera open after a hit so a whole basket can be
 * scanned without reopening the scanner — a cooldown stops duplicate reads of
 * the same barcode.
 */
export default function Scanner({
  open,
  onClose,
  onDetected,
  continuous = true,
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  continuous?: boolean;
}) {
  const { t } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const scannerRef = useRef<QrInstance | null>(null);
  const lastRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    setStarting(true);
    setLast(null);
    setCount(0);

    (async () => {
      try {
        const mod = (await import('html5-qrcode')) as unknown as {
          Html5Qrcode?: QrCtor;
          default?: { Html5Qrcode?: QrCtor };
        };
        if (cancelled) return;
        const Qr = mod.Html5Qrcode ?? mod.default?.Html5Qrcode;
        if (!Qr) throw new Error('no scanner export');
        const el = document.getElementById('kk-scanner-region');
        if (!el) return;
        const scanner = new Qr('kk-scanner-region');
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 12, qrbox: { width: 250, height: 170 }, aspectRatio: 1.6 },
          (text: string) => {
            const now = Date.now();
            // same barcode twice inside 1.5s = one scan
            if (lastRef.current.code === text && now - lastRef.current.at < 1500) return;
            lastRef.current = { code: text, at: now };
            setLast(text);
            setCount((c) => c + 1);
            onDetected(text);
            if (!continuous) {
              void scannerRef.current?.stop().catch(() => undefined);
            }
          },
          () => {
            /* per-frame miss, ignore */
          }
        );
        if (!cancelled) setStarting(false);
      } catch {
        if (!cancelled) {
          setError(t('pos.scanDenied'));
          setStarting(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      const s = scannerRef.current;
      scannerRef.current = null;
      if (s) {
        try {
          void s.stop().catch(() => undefined);
        } catch {
          /* ignore */
        }
      }
    };
  }, [open, onDetected, t, continuous]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('pos.scan')}
      sub={t('pos.scanHint')}
      size="sm"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-400">
            {last ? t('pos.lastScanned', { code: last }) : ''}
          </span>
          <Button variant="secondary" onClick={onClose}>
            {t('pos.stopScan')}
            {count > 0 ? ` (${count})` : ''}
          </Button>
        </div>
      }
    >
      <div className="relative overflow-hidden rounded-2xl bg-slate-900">
        <div id="kk-scanner-region" className="min-h-[260px] w-full" />
        {starting && !error && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-slate-900/70 text-white">
            <div className="flex flex-col items-center gap-2">
              <ScanLine className="h-7 w-7 animate-pulse" />
              <span className="text-xs font-semibold">{t('pos.scanHint')}</span>
            </div>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 grid place-items-center bg-slate-900/85 px-5 text-center text-white">
            <div>
              <Camera className="mx-auto mb-2 h-7 w-7 text-rose-300" />
              <p className="text-xs leading-relaxed font-semibold">{error}</p>
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-[11px] text-slate-400">{t('pos.noCamera')}</p>
    </Modal>
  );
}