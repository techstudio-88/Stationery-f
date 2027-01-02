'use client';

import React, { useRef } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Button } from './ui';
import { useI18n } from '../lib/i18n';

/** Read an image file and shrink it to a small PNG data URL (cheap to store in Postgres). */
export function fileToDataUrl(file: File, max = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode failed'));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('no canvas'));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ImageUpload({
  value,
  onChange,
  hint,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  className?: string;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className={className}>
      <div className="flex items-center gap-3">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="h-20 w-20 rounded-xl bg-white object-cover ring-1 ring-slate-200" />
        ) : (
          <div className="grid h-20 w-20 place-items-center rounded-xl bg-slate-50 text-slate-300 ring-1 ring-slate-200">
            <ImagePlus className="h-7 w-7" />
          </div>
        )}
        <div className="flex flex-col items-start gap-1.5">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                onChange(await fileToDataUrl(f));
              } catch {
                /* ignore */
              }
            }}
          />
          <Button type="button" size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>
            <ImagePlus className="h-3.5 w-3.5" />
            {t('pos.uploadImage')}
          </Button>
          {value && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-500 hover:underline"
            >
              <X className="h-3 w-3" />
              {t('pos.removeImage')}
            </button>
          )}
        </div>
      </div>
      {hint && <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{hint}</p>}
    </div>
  );
}