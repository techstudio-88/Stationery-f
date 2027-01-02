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
 * Camera barcode / QR scanner for the POS (html5-qrcode, loaded lazily so it
 * never runs on the server). Works on Android Chrome, iOS Safari and desktop.
 */
export default function Scanner({
  open,
  onClose,
  onDetected,
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}) {
  const { t } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const scannerRef = useRef<QrInstance | null>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    doneRef.current = false;
    setError(null);
    setStarting(true);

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
            if (doneRef.current) return;
            doneRef.current = true;
            onDetected(text);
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
  }, [open, onDetected, t]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('pos.scan')}
      sub={t('pos.scanHint')}
      size="sm"
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t('pos.stopScan')}
        </Button>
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