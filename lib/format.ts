import type { Lang } from './types';

const inrFmt = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

const inrFmt0 = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const numFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** ₹1,23,456 (Indian numbering) — paise shown only when the amount has a fractional part. */
export function inr(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  if (!isFinite(v)) return '₹0';
  const hasFrac = Math.abs(v % 1) > 0.0001;
  return hasFrac ? inrFmt.format(v) : inrFmt0.format(v);
}

export function num(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  if (!isFinite(v)) return '0';
  return numFmt.format(v);
}

export function pct(n: number | null | undefined): string {
  return `${num(n)}%`;
}

const DATE_LOCALE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', hinglish: 'en-IN' };

export function fmtDate(d: string | Date | null | undefined, lang: Lang = 'en'): string {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(date.getTime())) return String(d);
  return date.toLocaleDateString(DATE_LOCALE[lang] || 'en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function fmtDateTime(d: string | Date | null | undefined, lang: Lang = 'en'): string {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(date.getTime())) return String(d);
  return date.toLocaleString(DATE_LOCALE[lang] || 'en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function fmtTime(d: string | Date | null | undefined, lang: Lang = 'en'): string {
  if (!d) return '';
  const date = typeof d === 'string' ? new Date(d) : d;
  return date.toLocaleTimeString(DATE_LOCALE[lang] || 'en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function isoDaysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function monthKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function startOfMonthISO(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export function startOfWeekISO(d: Date = new Date()): string {
  const day = d.getDay(); // 0 Sun
  const diff = day === 0 ? 6 : day - 1; // week starts Monday
  const copy = new Date(d);
  copy.setDate(copy.getDate() - diff);
  return `${copy.getFullYear()}-${String(copy.getMonth() + 1).padStart(2, '0')}-${String(
    copy.getDate()
  ).padStart(2, '0')}`;
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function downloadFile(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toCSV(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
}