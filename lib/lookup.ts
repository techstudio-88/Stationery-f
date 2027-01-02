import { supabase } from './supabase';

/**
 * "Scan any barcode, get the product."
 *
 * Resolution order — fastest and most private first:
 *   1. a product already in this shop's catalogue (barcode / SKU match)
 *   2. this shop's own `scan_cache` (what we learned last time — works offline)
 *   3. /api/lookup — Open Food Facts / Open Products Facts / GS1 prefix
 *
 * Whatever a human confirms is written back to `scan_cache`, so the second scan
 * of the same item is instant and needs no internet at all.
 */

export interface LookupResult {
  found: boolean;
  code: string;
  name?: string | null;
  name_hi?: string | null;
  name_hinglish?: string | null;
  brand?: string | null;
  quantity?: string | null;
  image?: string | null;
  category?: string | null;
  categories?: string[];
  hsn?: string | null;
  gst_percent?: number | null;
  tax_guess?: boolean;
  country?: string | null;
  source?: string | null;
  confidence?: number;
}

const EMPTY: LookupResult = { found: false, code: '' };

/** Resolve a scanned code to product details. Never throws. */
export async function lookupCode(
  shopId: string,
  code: string,
  signal?: AbortSignal
): Promise<LookupResult> {
  const clean = code.trim();
  if (!clean) return EMPTY;
  try {
    const { data } = await supabase
      .from('scan_cache')
      .select('payload')
      .eq('shop_id', shopId)
      .eq('code', clean)
      .maybeSingle();
    if (data?.payload) {
      const cached = data.payload as LookupResult;
      if (cached.name) {
        return { ...cached, code: clean, source: 'saved', confidence: 1 };
      }
    }
  } catch {
    /* offline — fall through to the API */
  }

  // A lookup that hangs (weak shop wifi, captive portal) must not leave the
  // scanner dialog spinning forever — 6s is plenty, then we fall back to typing.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener('abort', () => ctrl.abort(), { once: true });
  }
  try {
    const res = await fetch(`/api/lookup?code=${encodeURIComponent(clean)}`, { signal: ctrl.signal });
    if (res.ok) {
      const body = (await res.json()) as LookupResult;
      return { ...body, code: clean };
    }
  } catch {
    /* offline, blocked or timed out */
  } finally {
    clearTimeout(timer);
  }
  return { ...EMPTY, code: clean };
}

/** Remember what a human confirmed for a code (per shop). */
export async function rememberCode(shopId: string, code: string, payload: LookupResult, productId?: string) {
  const clean = code.trim();
  if (!clean) return;
  try {
    const { data } = await supabase
      .from('scan_cache')
      .select('id, hits')
      .eq('shop_id', shopId)
      .eq('code', clean)
      .maybeSingle();
    if (data?.id) {
      await supabase
        .from('scan_cache')
        .update({
          payload,
          product_id: productId ?? null,
          hits: Number(data.hits || 1) + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.id);
    } else {
      await supabase.from('scan_cache').insert({
        shop_id: shopId,
        code: clean,
        payload,
        product_id: productId ?? null,
      });
    }
  } catch {
    /* cache write is best-effort */
  }
}

/** Recent scans for a shop (the "recently scanned" strip). */
export async function recentScans(shopId: string, limit = 12) {
  try {
    const { data } = await supabase
      .from('scan_cache')
      .select('code, payload, updated_at')
      .eq('shop_id', shopId)
      .order('updated_at', { ascending: false })
      .limit(limit);
    return (data || []) as { code: string; payload: LookupResult; updated_at: string }[];
  } catch {
    return [];
  }
}