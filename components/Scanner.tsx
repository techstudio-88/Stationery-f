'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImageUp, ScanLine } from 'lucide-react';
import { Button, Input, Modal } from './ui';
import { useI18n, type TKey } from '../lib/i18n';

type QrInstance = {
  start: (
    cam: { facingMode: string },
    cfg: Record<string, unknown>,
    ok: (text: string) => void,
    bad: () => void
  ) => Promise<void>;
  stop: () => Promise<void>;
  scanFile?: (file: File, showImage?: boolean) => Promise<string>;
};
type QrCtor = new (id: string, opts?: Record<string, unknown>) => QrInstance;

/** every symbology a shop barcode can be — EAN/UPC from the supplier, Code-128 on our own labels */
const FORMATS = [
  'QR_CODE',
  'EAN_13',
  'EAN_8',
  'UPC_A',
  'UPC_E',
  'CODE_128',
  'CODE_39',
  'CODE_93',
  'ITF',
  'CODABAR',
  'DATA_MATRIX',
];

/** turn the browser's camera error into something a shopkeeper can act on */
function scanErrorKey(err: unknown): TKey {
  const name = (err as { name?: string } | null)?.name || '';
  const msg = String((err as { message?: string } | null)?.message || err || '').toLowerCase();
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || msg.includes('permission') || msg.includes('denied') || msg.includes('notallowed')) {
    return 'pos.scanDenied';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || msg.includes('no camera') || msg.includes('requested device not found')) {
    return 'pos.noCamera';
  }
  if (name === 'NotReadableError' || msg.includes('in use') || msg.includes('busy')) return 'pos.scanBusy';
  if (msg.includes('insecure') || msg.includes('https')) return 'pos.scanDenied';
  return 'pos.scanFailed';
}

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
  const [manual, setManual] = useState('');
  const scannerRef = useRef<QrInstance | null>(null);
  const lastRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    setStarting(true);
    setLast(null);
    setCount(0);
    setManual('');
    lastRef.current = { code: '', at: 0 };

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
        // a previous session leaves its own DOM in the region — clear it or the
        // library refuses to attach again ("element already has a child")
        el.replaceChildren();
        const scanner = new Qr('kk-scanner-region');
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 15,
            // a big, responsive scan box: 80% of the camera width so a 1D
            // barcode fills the frame instead of a tiny corner
            qrbox: (vw: number, vh: number) => {
              const width = Math.floor(Math.min(vw * 0.82, vh * 1.5, 420));
              const height = Math.floor(Math.min(vh * 0.6, Math.max(120, width * 0.45)));
              return { width: Math.max(160, width), height: Math.max(110, height) };
            },
            aspectRatio: 1.6,
            formatsToSupport: FORMATS,
            experimentalFeatures: { useBarCodeDetectorIfSupported: true },
          },
          (text: string) => {
            const now = Date.now();
            // same barcode twice inside ~1.2s = one scan (longer and a deliberate re-scan of
            // the same item gets swallowed)
            if (lastRef.current.code === text && now - lastRef.current.at < 1200) return;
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
      } catch (err) {
        if (!cancelled) {
          setError(t(scanErrorKey(err)));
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

  /** type the code (or let a USB scanner type it) and press Enter */
  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const code = manual.trim();
    if (!code) return;
    onDetected(code);
    setManual('');
    if (!continuous) onClose();
  };

  /** decode a barcode out of a photo — works even when the live camera is blocked */
  const scanPhoto = async (file: File) => {
    const s = scannerRef.current;
    if (!s?.scanFile) {
      setError(t('pos.scanFailed'));
      return;
    }
    try {
      const text = await s.scanFile(file, false);
      if (text) {
        onDetected(text);
        if (!continuous) onClose();
      } else {
        setError(t('pos.scanFailed'));
      }
    } catch {
      setError(t('pos.scanFailed'));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('pos.scan')}
      sub={t('pos.scanHint')}
      size="md"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="truncate text-[11px] font-semibold text-slate-400">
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
        <div id="kk-scanner-region" className="min-h-[300px] w-full" />
        {starting && !error && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-slate-900/70 text-white">
            <div className="flex flex-col items-center gap-2">
              <ScanLine className="h-7 w-7 animate-pulse" />
              <span className="text-xs font-semibold">{t('pos.scanHint')}</span>
            </div>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 grid place-items-center bg-slate-900/90 px-5 text-center text-white">
            <div>
              <Camera className="mx-auto mb-2 h-7 w-7 text-rose-300" />
              <p className="text-xs leading-relaxed font-semibold">{error}</p>
            </div>
          </div>
        )}
      </div>

      {/* fallbacks: type the code, or decode it from a photo */}
      <form onSubmit={submitManual} className="mt-3 flex gap-2">
        <Input
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          inputMode="numeric"
          placeholder={t('pos.scanManualPlaceholder')}
          aria-label={t('pos.scanManual')}
        />
        <Button type="submit" variant="secondary" size="sm" className="shrink-0">
          {t('common.add')}
        </Button>
      </form>
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="text-[11px] leading-snug text-slate-400">{t('pos.noCamera')}</p>
        <Button type="button" variant="ghost" size="sm" onClick={() => fileRef.current?.click()} className="shrink-0">
          <ImageUp className="h-3.5 w-3.5" />
          {t('pos.scanPhoto')}
        </Button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void scanPhoto(f);
          e.target.value = '';
        }}
      />
    </Modal>
  );
}