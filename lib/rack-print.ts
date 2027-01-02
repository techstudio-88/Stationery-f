import type { Rack, Shop } from './types';
import { receiptLabels } from './receipt-print';

/**
 * Rack labels: one sticker per shelf, with a real Code-128 barcode of the rack
 * code so a scanner at the counter can read the rack itself.
 */

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/** Code-128 SVG for a rack code (rendered by jsbarcode on a detached node). */
function barcodeSvg(code: string): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const JsBarcode = require('jsbarcode');
    const holder = document.createElement('div');
    JsBarcode(holder, code, {
      format: 'code128',
      width: 1.6,
      height: 46,
      displayValue: true,
      fontSize: 13,
      margin: 4,
      lineColor: '#0f172a',
    });
    const svg = holder.querySelector('svg');
    return svg ? svg.outerHTML : `<span style="font:700 14px monospace">${esc(code)}</span>`;
  } catch {
    return `<span style="font:700 14px monospace">${esc(code)}</span>`;
  }
}

/** Open the print dialog with one label per rack. */
export function printRackLabels(shop: Shop, racks: Rack[]): boolean {
  if (!racks.length) return false;
  const cards = racks
    .map(
      (r) => `<div class="lbl">
        <div class="code">${esc(r.code)}</div>
        ${r.name ? `<div class="nm">${esc(r.name)}</div>` : ''}
        ${r.zone ? `<div class="zn">${esc(r.zone)}</div>` : ''}
        <div class="bc">${barcodeSvg(r.code)}</div>
      </div>`
    )
    .join('');

  const html = `<!doctype html>
<html><head><meta charset="utf-8" /><title>${esc(shop.name)} · Rack labels</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 16px; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Devanagari", Arial, sans-serif; color: #0f172a; background: #f1f5f9; }
  .bar { max-width: 720px; margin: 0 auto 12px; display: flex; gap: 8px; }
  .bar button { flex: 1; border: 0; border-radius: 10px; padding: 10px 12px; font: 700 13px/1 inherit; cursor: pointer; background: #4f46e5; color: #fff; }
  .bar button.alt { background: #fff; color: #334155; border: 1px solid #cbd5e1; }
  .sheet { max-width: 720px; margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
  .lbl { background: #fff; border: 1px dashed #cbd5e1; border-radius: 10px; padding: 8px 6px 6px; text-align: center; page-break-inside: avoid; }
  .code { font-size: 22px; font-weight: 900; letter-spacing: .04em; }
  .nm { font-size: 11px; font-weight: 700; color: #334155; }
  .zn { font-size: 9px; color: #94a3b8; text-transform: uppercase; letter-spacing: .08em; }
  .bc svg { max-width: 100%; height: auto; }
  @media print {
    body { background: #fff; padding: 0; }
    .bar { display: none !important; }
    .sheet { max-width: 100%; }
    @page { margin: 8mm; }
  }
</style></head>
<body>
  <div class="bar">
    <button onclick="window.print()">Print</button>
    <button class="alt" onclick="window.close()">Close</button>
  </div>
  <div class="sheet">${cards}</div>
  <script>setTimeout(function () { try { window.print(); } catch (e) {} }, 600);</script>
</body></html>`;

  const w = window.open('', '_blank', 'width=860,height=900');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
}

/** tiny helper kept here so the label print can reuse the receipt label bag */
export function rackLabels(t: (k: string) => string) {
  return { ...receiptLabels(t), rack: t('rack.title') };
}