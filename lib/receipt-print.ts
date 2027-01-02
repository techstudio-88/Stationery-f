import type { Lang, Sale, SaleItem, Shop } from './types';
import { fmtDate, fmtDateTime, inr, num } from './format';
import { downloadFile } from './format';

export interface ReceiptLabels {
  title: string;
  invoice: string;
  date: string;
  billTo: string;
  cashier: string;
  item: string;
  qty: string;
  rate: string;
  amount: string;
  subtotal: string;
  discount: string;
  tax: string;
  grandTotal: string;
  paid: string;
  change: string;
  due: string;
  thankYou: string;
  walkIn: string;
  mode: string;
  tier: string;
  print: string;
  printHint: string;
}

/** Build the label bag from the i18n `t` function (kept in one place so every call site matches). */
export function receiptLabels(t: (k: string) => string): ReceiptLabels {
  return {
    title: t('receipt.title'),
    invoice: t('common.invoice'),
    date: t('common.date'),
    billTo: t('receipt.billTo'),
    cashier: t('receipt.cashier'),
    item: t('receipt.item'),
    qty: t('receipt.qty'),
    rate: t('receipt.rate'),
    amount: t('receipt.amount'),
    subtotal: t('receipt.subtotal'),
    discount: t('receipt.discount'),
    tax: t('receipt.tax'),
    grandTotal: t('receipt.grandTotal'),
    paid: t('receipt.paid'),
    change: t('receipt.change'),
    due: t('receipt.due'),
    thankYou: t('receipt.thankYou'),
    walkIn: t('common.walkIn'),
    mode: t('receipt.mode'),
    tier: t('tier.label'),
    print: t('receipt.printPdf'),
    printHint: t('receipt.printHint'),
  };
}

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/** Thermal paper width → CSS for the printable bill. */
function paperCss(shop: Shop): string {
  const p = shop.receipt_paper || '80mm';
  const width = p === '58mm' ? '196px' : p === 'a4' ? '720px' : '302px';
  const scale = p === '58mm' ? '9px' : p === 'a4' ? '12.5px' : '10.5px';
  return `.bill { max-width: ${width}; } .bar, .hint { max-width: ${width}; } body { padding: ${p === 'a4' ? '22px' : '10px'}; } table, .meta, .tot { font-size: ${scale}; } .hd h1 { font-size: ${p === '58mm' ? '15px' : '17px'}; }`;
}

function modeLabel(mode: string): string {
  return mode === 'cash' ? 'Cash' : mode === 'upi' ? 'UPI' : mode === 'card' ? 'Card' : 'Credit';
}

/** A fully self-contained printable bill (inline CSS, no app styles needed). */
export function receiptHtml(shop: Shop, sale: Sale, items: SaleItem[], L: ReceiptLabels, lang: Lang): string {
  const rows = items
    .map(
      (it) => `<tr>
        <td class="it"><b>${esc(lang === 'hi' ? it.name_hi || it.name : lang === 'hinglish' ? it.name_hinglish || it.name : it.name)}</b>${
          Number(it.gst_percent) > 0 ? ` <span class="gst">GST ${num(it.gst_percent)}%</span>` : ''
        }${it.price_tier && it.price_tier !== 'normal' ? ` <span class="gst">[${esc(it.price_tier)}]</span>` : ''}</td>
        <td class="r">${num(it.qty)}</td>
        <td class="r">${inr(it.unit_price)}</td>
        <td class="r"><b>${inr(it.line_total)}</b></td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(sale.invoice_no)} · ${esc(shop.name)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 14px; background: #f1f5f9; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Devanagari", Arial, sans-serif; color: #0f172a; }
  .bar { max-width: 340px; margin: 0 auto 10px; display: flex; gap: 8px; }
  .bar button { flex: 1; border: 0; border-radius: 10px; padding: 10px 12px; font: 700 13px/1 inherit; cursor: pointer; background: #4f46e5; color: #fff; }
  .bar button.alt { background: #fff; color: #334155; border: 1px solid #cbd5e1; }
  .hint { max-width: 340px; margin: 0 auto 10px; font-size: 11px; color: #64748b; text-align: center; }
  .bill { max-width: 340px; margin: 0 auto; background: #fff; border-radius: 12px; padding: 14px; box-shadow: 0 1px 3px rgba(15,23,42,.12); }
  .hd { text-align: center; border-bottom: 1px dashed #94a3b8; padding-bottom: 8px; }
  .hd h1 { margin: 0; font-size: 17px; letter-spacing: -.02em; }
  .hd p { margin: 2px 0 0; font-size: 10.5px; color: #64748b; }
  .tag { display: inline-block; margin-top: 7px; background: #0f172a; color: #fff; border-radius: 5px; padding: 2px 8px; font-size: 9px; font-weight: 800; letter-spacing: .18em; text-transform: uppercase; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 10px; border-bottom: 1px dashed #94a3b8; padding: 8px 0; font-size: 10.5px; }
  .meta .l { color: #94a3b8; }
  .meta .full { grid-column: 1 / -1; }
  .meta .r { text-align: right; }
  table { width: 100%; border-collapse: collapse; border-bottom: 1px dashed #94a3b8; font-size: 10.5px; }
  th { text-align: left; font-size: 9px; letter-spacing: .06em; text-transform: uppercase; color: #94a3b8; padding: 6px 0; }
  th.r, td.r { text-align: right; }
  td { padding: 5px 0; vertical-align: top; }
  td.it { padding-right: 6px; }
  .gst { font-size: 8.5px; color: #94a3b8; }
  .tot { padding: 8px 0; font-size: 10.5px; }
  .tot .row { display: flex; justify-content: space-between; color: #475569; padding: 1px 0; }
  .tot .row b { color: #0f172a; }
  .tot .grand { display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; margin-top: 4px; padding-top: 5px; font-size: 14px; font-weight: 900; color: #0f172a; }
  .due { color: #e11d48; font-weight: 800; }
  .chg { color: #059669; }
  .ft { border-top: 1px dashed #94a3b8; padding-top: 8px; text-align: center; font-size: 10.5px; color: #475569; }
  .ft small { display: block; margin-top: 2px; font-size: 8.5px; color: #94a3b8; }
  ${paperCss(shop)}
  @media print {
    body { background: #fff; padding: 0; }
    .bar, .hint { display: none !important; }
    .bill { box-shadow: none; border-radius: 0; max-width: 100%; padding: 0; }
    @page { margin: 6mm; }
  }
</style>
</head>
<body>
  <div class="bar">
    <button onclick="window.print()">${esc(L.print)}</button>
    <button class="alt" onclick="window.close()">Close</button>
  </div>
  <p class="hint">${esc(L.printHint)}</p>
  <div class="bill">
    <div class="hd">
      <h1>${esc(shop.name)}</h1>
      ${shop.address ? `<p>${esc(shop.address)}</p>` : ''}
      <p>${shop.phone ? `Ph: ${esc(shop.phone)}` : ''}${shop.phone && shop.gstin ? ' · ' : ''}${shop.gstin ? `GSTIN: ${esc(shop.gstin)}` : ''}</p>
      <span class="tag">${esc(L.title)}</span>
    </div>
    <div class="meta">
      <div><span class="l">${esc(L.invoice)}: </span><b>${esc(sale.invoice_no)}</b></div>
      <div class="r"><span class="l">${esc(L.date)}: </span>${esc(fmtDateTime(sale.created_at, lang))}</div>
      <div class="full"><span class="l">${esc(L.billTo)}: </span>${esc(sale.customer_name || L.walkIn)}</div>
      ${sale.cashier?.full_name ? `<div class="full"><span class="l">${esc(L.cashier)}: </span>${esc(sale.cashier.full_name)}</div>` : ''}
      ${sale.price_tier && sale.price_tier !== 'normal' ? `<div class="full"><span class="l">${esc(L.tier)}: </span>${esc(sale.price_tier)}</div>` : ''}
    </div>
    <table>
      <thead><tr><th>${esc(L.item)}</th><th class="r">${esc(L.qty)}</th><th class="r">${esc(L.rate)}</th><th class="r">${esc(L.amount)}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="tot">
      <div class="row"><span>${esc(L.subtotal)}</span><b>${inr(sale.subtotal)}</b></div>
      ${Number(sale.discount) > 0 ? `<div class="row chg"><span>${esc(L.discount)}</span><b>− ${inr(sale.discount)}</b></div>` : ''}
      <div class="row"><span>${esc(L.tax)}</span><span>${inr(sale.tax_total)}</span></div>
      <div class="grand"><span>${esc(L.grandTotal)}</span><span>${inr(sale.grand_total)}</span></div>
      ${
        sale.payments && sale.payments.length > 1
          ? sale.payments
              .map((pm) => `<div class="row"><span>${esc(L.paid)} · ${esc(pm.mode.toUpperCase())}</span><b>${inr(pm.amount)}</b></div>`)
              .join('')
          : `<div class="row"><span>${esc(L.paid)} (${esc(modeLabel(sale.payment_mode))})</span><b>${inr(sale.paid_amount)}</b></div>`
      }
      ${Number(sale.change_amount) > 0 ? `<div class="row chg"><span>${esc(L.change)}</span><b>${inr(sale.change_amount)}</b></div>` : ''}
      ${Number(sale.due_amount) > 0 ? `<div class="row due"><span>${esc(L.due)}</span><b>${inr(sale.due_amount)}</b></div>` : ''}
    </div>
    <div class="ft">
      ${esc(shop.invoice_footer || L.thankYou)}
      <small>${esc(shop.name)} · ${esc(fmtDate(sale.created_at, lang))}</small>
    </div>
  </div>
</body>
</html>`;
}

/** Plain-text bill for WhatsApp / share sheets. */
export function receiptText(shop: Shop, sale: Sale, items: SaleItem[], L: ReceiptLabels, lang: Lang): string {
  const lines = [
    `*${shop.name}*`,
    `${L.invoice}: ${sale.invoice_no}`,
    `${L.date}: ${fmtDateTime(sale.created_at, lang)}`,
    `${L.billTo}: ${sale.customer_name || L.walkIn}`,
    '------------------------------',
    ...items.map(
      (it) =>
        `${lang === 'hi' ? it.name_hi || it.name : lang === 'hinglish' ? it.name_hinglish || it.name : it.name}  ${num(it.qty)} x ${inr(it.unit_price)} = ${inr(it.line_total)}`
    ),
    '------------------------------',
    `${L.subtotal}: ${inr(sale.subtotal)}`,
    Number(sale.discount) > 0 ? `${L.discount}: -${inr(sale.discount)}` : '',
    `${L.grandTotal}: *${inr(sale.grand_total)}*`,
    sale.payments && sale.payments.length > 1
      ? sale.payments.map((pm) => `${L.paid} · ${pm.mode.toUpperCase()}: ${inr(pm.amount)}`).join('\n')
      : `${L.paid} (${modeLabel(sale.payment_mode)}): ${inr(sale.paid_amount)}`,
    Number(sale.due_amount) > 0 ? `${L.due}: ${inr(sale.due_amount)}` : '',
    shop.invoice_footer || L.thankYou,
  ].filter(Boolean);
  return lines.join('\n');
}

/**
 * Print inside a hidden iframe that lives in this page.
 *
 * This is the reliable path on every browser we care about (Chrome desktop +
 * Android, Safari iOS, Edge, Firefox) and — unlike `window.open()` — it is not
 * blocked by popup blockers, so it also works inside WhatsApp / Instagram's
 * in-app browser. The iframe is sized off-screen so the print engine lays the
 * bill out at paper width instead of clipping it to 0×0.
 */
function printInIframe(html: string): boolean {
  try {
    document.getElementById('kk-print-frame')?.remove();
    const frame = document.createElement('iframe');
    frame.id = 'kk-print-frame';
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('tabindex', '-1');
    frame.style.cssText =
      'position:fixed;left:-9999px;top:0;width:420px;height:720px;border:0;pointer-events:none;';
    document.body.appendChild(frame);
    const win = frame.contentWindow;
    const doc = win?.document;
    if (!win || !doc) {
      frame.remove();
      return false;
    }
    doc.open();
    doc.write(html);
    doc.close();
    let fired = false;
    const go = () => {
      if (fired) return;
      fired = true;
      try {
        win.focus();
        win.print();
      } catch {
        /* the user can still use the print button inside the bill */
      }
    };
    // fonts / inline styles need a beat before the print engine snapshots them
    setTimeout(go, 500);
    frame.addEventListener('load', () => setTimeout(go, 300), { once: true });
    setTimeout(() => frame.remove(), 120000);
    return true;
  } catch {
    return false;
  }
}

/**
 * Print a self-contained HTML bill.
 *
 * Order: hidden iframe (best, no popups) → new tab (last resort, user presses
 * Print there) → false, so the caller can fall back to `window.print()` on the
 * page itself.
 */
export function printReceiptHtml(html: string): boolean {
  if (typeof document === 'undefined') return false;
  if (printInIframe(html)) return true;
  try {
    const w = window.open('', '_blank', 'width=420,height=680');
    if (!w) return false;
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => {
      try {
        w.print();
      } catch {
        /* ignore */
      }
    }, 600);
    return true;
  } catch {
    return false;
  }
}

/* --------------------- auto-print preference (per device) --------------------- */

const AUTOPRINT_KEY = 'kk_autoprint';

/** "sale ke baad bill apne aap print ho" — stored on the device, not the shop. */
export function getAutoPrint(): boolean {
  try {
    return window.localStorage.getItem(AUTOPRINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAutoPrint(on: boolean): void {
  try {
    window.localStorage.setItem(AUTOPRINT_KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function downloadReceiptHtml(invoiceNo: string, html: string) {
  downloadFile(`${invoiceNo || 'bill'}.html`, html, 'text/html');
}

export function shareReceipt(text: string, title: string): 'shared' | 'whatsapp' {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: { title?: string; text?: string }) => Promise<void> }) : undefined;
  if (nav?.share) {
    void nav.share({ title, text }).catch(() => {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    });
    return 'shared';
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  return 'whatsapp';
}
/** Printable quotation (no stock change, no invoice number). */
export function quotationHtml(
  shop: Shop,
  lines: { name: string; name_hi?: string | null; name_hinglish?: string | null; qty: number; unit_price: number }[],
  L: ReceiptLabels,
  lang: Lang,
  totals: { subtotal: number; discount: number; grand: number }
): string {
  const rows = lines
    .map(
      (l) => `<tr>
        <td class="it"><b>${esc(
          lang === 'hi' ? l.name_hi || l.name : lang === 'hinglish' ? l.name_hinglish || l.name : l.name
        )}</b></td>
        <td class="r">${num(l.qty)}</td>
        <td class="r">${inr(l.unit_price)}</td>
        <td class="r"><b>${inr(l.qty * l.unit_price)}</b></td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(L.title)} · ${esc(shop.name)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 14px; background: #f1f5f9; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Devanagari", Arial, sans-serif; color: #0f172a; }
  .bar { max-width: 340px; margin: 0 auto 10px; display: flex; gap: 8px; }
  .bar button { flex: 1; border: 0; border-radius: 10px; padding: 10px 12px; font: 700 13px/1 inherit; cursor: pointer; background: #4f46e5; color: #fff; }
  .bar button.alt { background: #fff; color: #334155; border: 1px solid #cbd5e1; }
  .bill { max-width: 340px; margin: 0 auto; background: #fff; border-radius: 12px; padding: 14px; box-shadow: 0 1px 3px rgba(15,23,42,.12); }
  .hd { text-align: center; border-bottom: 1px dashed #94a3b8; padding-bottom: 8px; }
  .hd h1 { margin: 0; font-size: 17px; }
  .hd p { margin: 2px 0 0; font-size: 10.5px; color: #64748b; }
  .tag { display: inline-block; margin-top: 7px; background: #4f46e5; color: #fff; border-radius: 5px; padding: 2px 8px; font-size: 9px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; }
  .meta { display: flex; justify-content: space-between; gap: 8px; border-bottom: 1px dashed #94a3b8; padding: 8px 0; font-size: 10.5px; }
  .meta .l { color: #94a3b8; }
  table { width: 100%; border-collapse: collapse; border-bottom: 1px dashed #94a3b8; font-size: 10.5px; }
  th { text-align: left; font-size: 9px; letter-spacing: .06em; text-transform: uppercase; color: #94a3b8; padding: 6px 0; }
  th.r, td.r { text-align: right; }
  td { padding: 5px 0; vertical-align: top; }
  .tot { padding: 8px 0; font-size: 10.5px; }
  .tot .row { display: flex; justify-content: space-between; color: #475569; padding: 1px 0; }
  .tot .grand { display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; margin-top: 4px; padding-top: 5px; font-size: 14px; font-weight: 900; }
  .ft { border-top: 1px dashed #94a3b8; padding-top: 8px; text-align: center; font-size: 10px; color: #64748b; }
  ${paperCss(shop)}
  @media print { body { background: #fff; padding: 0; } .bar { display: none !important; } .bill { box-shadow: none; border-radius: 0; max-width: 100%; padding: 0; } @page { margin: 6mm; } }
</style>
</head>
<body>
  <div class="bar">
    <button onclick="window.print()">${esc(L.print)}</button>
    <button class="alt" onclick="window.close()">Close</button>
  </div>
  <div class="bill">
    <div class="hd">
      <h1>${esc(shop.name)}</h1>
      ${shop.address ? `<p>${esc(shop.address)}</p>` : ''}
      <p>${shop.phone ? `Ph: ${esc(shop.phone)}` : ''}${shop.phone && shop.gstin ? ' · ' : ''}${shop.gstin ? `GSTIN: ${esc(shop.gstin)}` : ''}</p>
      <span class="tag">${esc(L.title)}</span>
    </div>
    <div class="meta">
      <span><span class="l">${esc(L.date)}: </span>${esc(fmtDate(new Date().toISOString(), lang))}</span>
      <span class="l">${esc(L.printHint.split('?')[0])}</span>
    </div>
    <table>
      <thead><tr><th>${esc(L.item)}</th><th class="r">${esc(L.qty)}</th><th class="r">${esc(L.rate)}</th><th class="r">${esc(L.amount)}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="tot">
      <div class="row"><span>${esc(L.subtotal)}</span><span>${inr(totals.subtotal)}</span></div>
      ${totals.discount > 0 ? `<div class="row"><span>${esc(L.discount)}</span><span>− ${inr(totals.discount)}</span></div>` : ''}
      <div class="grand"><span>${esc(L.grandTotal)}</span><span>${inr(totals.grand)}</span></div>
    </div>
    <div class="ft">${esc(shop.invoice_footer || L.thankYou)}</div>
  </div>
</body>
</html>`;
}
