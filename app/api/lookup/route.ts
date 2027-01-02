import { NextRequest, NextResponse } from 'next/server';

/**
 * /api/lookup?code=8901234567890
 *
 * Answers "what is this barcode?" for a scanned code. Runs on the server (so
 * the browser never talks to a third party directly, and answers are cached at
 * the edge for a day).
 *
 * Providers, in order:
 *   1. Open Food Facts      — free, no key, best coverage of packaged goods
 *   2. Open Products Facts  — free, no key, general merchandise
 *   3. UPCitemdb            — only when UPCITEMDB_KEY is configured
 *   4. GS1 prefix           — always works offline: which country issued the code
 *
 * Nothing here writes to our database; the app caches whatever it learns in
 * `scan_cache` (per shop) so a second scan is instant and works without net.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Json = Record<string, any>;

const CODE_RE = /^[0-9A-Za-z\-._~:\/]{4,64}$/;

/** EAN/UPC prefix → issuing GS1 member (a partial but accurate table). */
const GS1_PREFIXES: [number, number, string][] = [
  [0, 19, 'USA / Canada'],
  [30, 39, 'France'],
  [40, 44, 'Germany'],
  [45, 49, 'Japan'],
  [50, 59, 'United Kingdom'],
  [64, 64, 'Finland'],
  [69, 69, 'China'],
  [70, 74, 'Norway'],
  [76, 76, 'Switzerland'],
  [80, 83, 'Italy'],
  [84, 84, 'Spain'],
  [87, 87, 'Netherlands'],
  [90, 91, 'Austria'],
  [93, 93, 'Australia'],
  [94, 94, 'New Zealand'],
  [955, 955, 'Malaysia'],
  [958, 958, 'Macau'],
  [471, 471, 'Taiwan'],
  [480, 480, 'Philippines'],
  [489, 489, 'Hong Kong'],
  [888, 888, 'Singapore'],
  [890, 890, 'India'],
  [893, 893, 'Vietnam'],
  [899, 899, 'Indonesia'],
  [880, 880, 'South Korea'],
];

function countryOf(code: string): string | null {
  const digits = code.replace(/\D/g, '');
  if (digits.length < 6) return null;
  for (let len = 3; len >= 2; len -= 1) {
    const head = Number(digits.slice(0, len));
    const hit = GS1_PREFIXES.find(([lo, hi]) => head >= lo && head <= hi);
    if (hit) return hit[2];
  }
  return null;
}

/**
 * HSN + GST guess from the words the databases return. Indian stationery and
 * packaged goods only; anything unknown falls back to the shop's default 18%.
 * The app always shows this as a *guess* the shopkeeper confirms.
 */
function guessTax(text: string): { hsn: string; gst_percent: number } | null {
  const t = text.toLowerCase();
  const rule = (re: RegExp, hsn: string, gst: number) => (re.test(t) ? { hsn, gst_percent: gst } : null);
  return (
    rule(/pen|refill|ink|gel|marker|highlighter|crayon|sketch/, '9608', 18) ||
    rule(/pencil|eraser|sharpener|scale|ruler|compass/, '9609', 18) ||
    rule(/notebook|register|file|folder|paper|ream|exam pad|drawing book|copy book|diary/, '4820', 12) ||
    rule(/stapler|staple|pin|clip|tape|glue|gum/, '8305', 18) ||
    rule(/calculator/, '8470', 18) ||
    rule(/backpack|bag|school bag/, '4202', 18) ||
    rule(/water|bottle|flask/, '7323', 18) ||
    rule(/chocolate|biscuit|snack|cookie|candy|namkeen|chips/, '1905', 18) ||
    rule(/soap|shampoo|cream|lotion|cosmetic|beauty/, '3304', 18) ||
    rule(/juice|drink|tea|coffee|beverage/, '2202', 18) ||
    rule(/rice|wheat|flour|atta|sugar|oil|ghee|dal/, '1006', 5)
  );
}

function num(v: unknown): string | undefined {
  const s = v == null ? '' : String(v).trim();
  return s || undefined;
}

function normalizeOff(raw: Json, source: string, code: string) {
  const name = num(raw.product_name) || num(raw.product_name_hi) || num(raw.product_name_en) || num(raw.generic_name);
  const categories: string[] = Array.isArray(raw.categories_tags_en)
    ? raw.categories_tags_en
    : Array.isArray(raw.categories_tags)
    ? raw.categories_tags
    : [];
  const tax = guessTax(`${name ?? ''} ${categories.join(' ')}`);
  return {
    found: !!name,
    code,
    name: name ?? null,
    name_hi: num(raw.product_name_hi) || num(raw.product_name_bn) || null,
    name_hinglish: null,
    brand: num(raw.brands),
    quantity: num(raw.quantity) || num(raw.serving_size),
    image: num(raw.image_front_url) || num(raw.image_url) || num(raw.image_front_small_url) || null,
    category: categories[0]?.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) ?? null,
    categories: categories.slice(0, 4),
    hsn: tax?.hsn ?? null,
    gst_percent: tax?.gst_percent ?? null,
    tax_guess: !!tax,
    country: countryOf(code),
    source,
    confidence: name ? 0.85 : 0.2,
  };
}

async function getJson(url: string, revalidate: number): Promise<Json | null> {
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': 'KalamKosh/1.0 (stationery POS product lookup)' },
      next: { revalidate },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as Json;
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

async function fromOpenFoodFacts(code: string) {
  const body = await getJson(
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=code,product_name,product_name_hi,product_name_en,generic_name,brands,quantity,serving_size,image_front_url,image_front_small_url,categories_tags_en,categories_tags`,
    60 * 60 * 24
  );
  if (!body || body.status === 0) return null;
  const p = body.product as Json | undefined;
  if (!p) return null;
  const out = normalizeOff(p, 'Open Food Facts', code);
  return out.found ? out : null;
}

async function fromOpenProductsFacts(code: string) {
  const body = await getJson(
    `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=code,product_name,brands,quantity,image_front_url,categories_tags_en`,
    60 * 60 * 24
  );
  if (!body || body.status === 0) return null;
  const p = body.product as Json | undefined;
  if (!p) return null;
  const out = normalizeOff(p, 'Open Products Facts', code);
  return out.found ? out : null;
}

async function fromUpcItemDb(code: string) {
  const key = process.env.UPCITEMDB_KEY;
  if (!key) return null;
  const body = await getJson(
    `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`,
    60 * 60 * 24
  );
  if (!body) return null;
  const items: Json[] = Array.isArray(body.items) ? body.items : [];
  const it = items[0];
  if (!it) return null;
  const name = num(it.title);
  if (!name) return null;
  const tax = guessTax(`${name} ${num(it.category) ?? ''}`);
  return {
    found: true,
    code,
    name,
    brand: num(it.brand),
    quantity: undefined,
    image: Array.isArray(it.images) && typeof it.images[0] === 'string' ? (it.images[0] as string) : null,
    category: num(it.category),
    categories: num(it.category) ? [String(it.category)] : [],
    hsn: tax?.hsn ?? null,
    gst_percent: tax?.gst_percent ?? null,
    tax_guess: !!tax,
    country: countryOf(code),
    source: 'UPCitemdb',
    confidence: 0.8,
  };
}

export async function GET(req: NextRequest) {
  const code = (req.nextUrl.searchParams.get('code') || '').trim();
  if (!CODE_RE.test(code)) {
    return NextResponse.json({ found: false, code, error: 'bad code' }, { status: 400 });
  }

  const country = countryOf(code);
  const base = { code, country, source: null as string | null, confidence: 0 };

  try {
    const hit = (await fromOpenFoodFacts(code)) || (await fromOpenProductsFacts(code)) || (await fromUpcItemDb(code));
    if (hit) {
      return NextResponse.json({ ...base, ...hit }, { headers: { 'cache-control': 'public, s-maxage=86400, stale-while-revalidate=604800' } });
    }
    // not in any database — GS1 prefix still tells us where the code was issued
    return NextResponse.json({ ...base, found: false, hsn: null, gst_percent: null }, {
      headers: { 'cache-control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
    });
  } catch {
    return NextResponse.json({ ...base, found: false }, { headers: { 'cache-control': 'public, s-maxage=600' } });
  }
}