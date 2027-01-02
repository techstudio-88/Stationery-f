'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes,
  Check,
  MapPin,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  Download,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Spinner, cn } from '../ui';
import Scanner from '../Scanner';
import { useApp } from '../../lib/app-context';
import { useI18n } from '../../lib/i18n';
import { assignRack, deleteRack, listProducts, listRacks, saveRack } from '../../lib/db';
import { inr } from '../../lib/format';
import { printRackLabels } from '../../lib/rack-print';
import type { Product, Rack } from '../../lib/types';

interface RackForm {
  id: string;
  code: string;
  name: string;
  zone: string;
}

const emptyRack: RackForm = { id: '', code: '', name: '', zone: '' };

/**
 * Rack / shelf management.
 *
 * A rack is the physical place a product lives ("A1", "B2", "Counter"). Pick a
 * rack, then tap products to put them there (or take them off) — the same list
 * answers "ye kahan rakha hai?" at the counter, and the rack code prints as a
 * scannable label for the shelf itself.
 */
export default function Racks() {
  const { t, tp } = useI18n();
  const { shop, can, toast } = useApp();

  const [loading, setLoading] = useState(true);
  const [racks, setRacks] = useState<Rack[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  /** selected rack + mode: 'assign' puts products on it, 'remove' takes them off */
  const [rackId, setRackId] = useState('');
  const [mode, setMode] = useState<'assign' | 'remove'>('assign');
  const [search, setSearch] = useState('');
  const [showUnrackedOnly, setShowUnrackedOnly] = useState(true);

  const [scanOpen, setScanOpen] = useState(false);

  const [rackModal, setRackModal] = useState(false);
  const [rForm, setRForm] = useState<RackForm>(emptyRack);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, p] = await Promise.all([listRacks(shop.id), listProducts(shop.id)]);
      setRacks(r);
      setProducts(p);
      setRackId((cur) => (cur && r.some((x) => x.id === cur) ? cur : r[0]?.id || ''));
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [shop.id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const rackMap = useMemo(() => new Map(racks.map((r) => [r.id, r])), [racks]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of products) {
      if (p.rack_id) m.set(p.rack_id, (m.get(p.rack_id) || 0) + 1);
    }
    return m;
  }, [products]);

  const selected = rackMap.get(rackId) || null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (mode === 'assign' && showUnrackedOnly && p.rack_id) return false;
      if (mode === 'remove' && p.rack_id !== rackId) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.name_hi || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, mode, rackId, showUnrackedOnly]);

  const toggle = async (p: Product) => {
    const onThis = p.rack_id === rackId;
    const next = mode === 'assign' ? (onThis ? null : rackId) : null;
    if (mode === 'assign' && !rackId) {
      toast(t('rack.needRack'), 'error');
      return;
    }
    try {
      await assignRack(p.id, next);
      setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, rack_id: next } : x)));
      toast(next ? `${tp(p)} → ${selected?.code ?? ''}` : t('rack.removed'), 'info');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  /** scan a product's barcode while a rack is selected → assign / remove it */
  const onScan = useCallback(
    (code: string) => {
      const clean = code.trim().toLowerCase();
      const hit = products.find(
        (p) => (p.barcode || '').toLowerCase() === clean || (p.sku || '').toLowerCase() === clean
      );
      if (!hit) {
        toast(t('rack.scanMiss', { code }), 'info');
        return;
      }
      setScanOpen(false);
      void toggle(hit);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, mode, rackId]
  );

  const saveRackForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rForm.code.trim()) return toast(t('rack.needCode'), 'error');
    setSaving(true);
    try {
      await saveRack(shop.id, {
        id: rForm.id || undefined,
        code: rForm.code.trim().toUpperCase(),
        name: rForm.name.trim() || null,
        zone: rForm.zone.trim() || null,
        sort_order: racks.length,
      });
      toast(t('rack.saved'));
      setRackModal(false);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeRack = async (r: Rack) => {
    if (!window.confirm(`${t('rack.deleteConfirm')}\n\n${r.code}`)) return;
    try {
      await deleteRack(r.id);
      toast(t('common.deleted'), 'info');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const unracked = products.filter((p) => !p.rack_id).length;

  const fileRef = useRef<HTMLInputElement>(null);

  /** download barcode,sku,name,rack_code for every product — edit in Excel, import back */
  const exportCsv = () => {
    const rows = [['barcode', 'sku', 'name', 'rack_code']];
    for (const p of products) {
      rows.push([
        p.barcode || '',
        p.sku || '',
        p.name.replace(/"/g, '""'),
        p.rack_id ? rackMap.get(p.rack_id)?.code || '' : '',
      ]);
    }
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `racks-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /** import the same CSV back: barcode_or_sku, rack_code → bulk assign */
  const importCsv = async (file: File) => {
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return toast(t('rack.importNone'), 'info');
    const splitRow = (line: string) =>
      line
        .split(/[",;\t]/)
        .map((c) => c.replace(/\ufeff/g, '').trim())
        .filter((c) => c !== '');
    const head = splitRow(lines[0]).map((c) => c.toLowerCase());
    const hasHeader = head.some((c) => c.includes('rack') || c.includes('barcode') || c.includes('sku'));
    const body = hasHeader ? lines.slice(1) : lines;
    const codeIdx = hasHeader ? Math.max(0, head.findIndex((c) => c.includes('rack'))) : 1;
    const keyIdx = hasHeader ? Math.max(0, head.findIndex((c) => c.includes('barcode') || c.includes('sku'))) : 0;

    const byKey = new Map<string, Product>();
    for (const p of products) {
      if (p.barcode) byKey.set(p.barcode.toLowerCase(), p);
      if (p.sku) byKey.set(p.sku.toLowerCase(), p);
    }
    const byRackCode = new Map<string, Rack>();
    for (const r of racks) {
      byRackCode.set(r.code.toLowerCase(), r);
      if (r.name) byRackCode.set(r.name.toLowerCase(), r);
    }

    const jobs: { p: Product; next: string | null }[] = [];
    for (const line of body) {
      const cols = splitRow(line);
      const key = (cols[keyIdx] || '').toLowerCase();
      const raw = (cols[codeIdx] || '').trim().toLowerCase();
      const p = byKey.get(key);
      if (!p) continue;
      const rack = raw ? byRackCode.get(raw) : undefined;
      if (raw && !rack) continue;
      const next = rack ? rack.id : null;
      if (next !== p.rack_id) jobs.push({ p, next });
    }
    if (!jobs.length) return toast(t('rack.importNone'), 'info');
    try {
      // small batches so we don't flood the database in one go
      for (let i = 0; i < jobs.length; i += 20) {
        await Promise.all(jobs.slice(i, i + 20).map((j) => assignRack(j.p.id, j.next)));
      }
      const map = new Map(jobs.map((j) => [j.p.id, j.next]));
      setProducts((prev) => prev.map((p) => (map.has(p.id) ? { ...p, rack_id: map.get(p.id)! } : p)));
      toast(t('rack.imported', { n: jobs.length }), 'info');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('rack.title')}
        sub={t('rack.subtitle', { n: racks.length, u: unracked })}
        actions={
          <>
            <Button variant="secondary" onClick={exportCsv} disabled={!products.length}>
              <Download className="h-4 w-4" />
              {t('rack.export')}
            </Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" />
              {t('rack.importCsv')}
            </Button>
            <Button variant="secondary" onClick={() => void printRackLabels(shop, racks)} disabled={!racks.length}>
              <Printer className="h-4 w-4" />
              {t('rack.printAll')}
            </Button>
            <Button
              onClick={() => {
                setRForm({ ...emptyRack, code: nextCode(racks) });
                setRackModal(true);
              }}
            >
              <Plus className="h-4 w-4" />
              {t('rack.add')}
            </Button>
          </>
        }
      />

      {/* rack chips */}
      {racks.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Boxes className="h-8 w-8" />}
            title={t('rack.empty')}
            hint={t('rack.emptyHint')}
            action={
              <Button
                size="sm"
                onClick={() => {
                  setRForm({ ...emptyRack, code: 'A1' });
                  setRackModal(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                {t('rack.add')}
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="thin-scroll -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {racks.map((r) => (
              <button
                key={r.id}
                onClick={() => setRackId(r.id)}
                className={cn(
                  'shrink-0 rounded-2xl border px-4 py-2.5 text-left transition active:scale-[0.98]',
                  r.id === rackId
                    ? 'border-indigo-500 bg-indigo-50 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-indigo-300'
                )}
              >
                <span className={cn('block text-sm font-black', r.id === rackId ? 'text-indigo-700' : 'text-slate-800')}>
                  {r.code}
                </span>
                <span className="block text-[10px] font-semibold text-slate-400">
                  {r.name || r.zone || '—'} · {counts.get(r.id) || 0}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              <button
                onClick={() => setMode('assign')}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-bold transition',
                  mode === 'assign' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'
                )}
              >
                {t('rack.assign')}
              </button>
              <button
                onClick={() => setMode('remove')}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-bold transition',
                  mode === 'remove' ? 'bg-white text-rose-600 shadow-sm' : 'text-slate-500'
                )}
              >
                {t('rack.remove')}
              </button>
            </div>
            {selected && (
              <Badge tone="indigo">
                <MapPin className="mr-1 h-3 w-3" />
                {selected.code}
              </Badge>
            )}
            <Button variant="secondary" size="sm" onClick={() => setScanOpen(true)}>
              <Search className="h-3.5 w-3.5" />
              {t('rack.scan')}
            </Button>
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('rack.search')} className="pl-10" />
            </div>
            {mode === 'assign' && (
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <input
                  type="checkbox"
                  checked={showUnrackedOnly}
                  onChange={(e) => setShowUnrackedOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                {t('rack.unrackedOnly')}
              </label>
            )}
          </div>

          {/* product list */}
          <Card className="overflow-hidden">
            {filtered.length === 0 ? (
              <EmptyState icon={<Boxes className="h-8 w-8" />} title={t('rack.noProducts')} />
            ) : (
              <div className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const here = p.rack_id === rackId;
                  const active = mode === 'assign' ? here : true;
                  return (
                    <button
                      key={p.id}
                      onClick={() => toggle(p)}
                      className={cn(
                        'flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50',
                        active && 'bg-indigo-50/50'
                      )}
                    >
                      {p.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.image_url} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-slate-200" />
                      ) : (
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-xs font-black text-slate-400">
                          {tp(p).slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-slate-800">{tp(p)}</span>
                        <span className="block truncate text-[11px] text-slate-400">
                          {[p.sku, p.barcode, `${inr(p.sale_price)}`].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {p.rack_id && p.rack_id !== rackId && (
                        <Badge tone="slate">{rackMap.get(p.rack_id)?.code || '—'}</Badge>
                      )}
                      <span
                        className={cn(
                          'grid h-6 w-6 shrink-0 place-items-center rounded-full text-white',
                          active ? 'bg-indigo-600' : 'bg-slate-200'
                        )}
                      >
                        {active ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5 text-slate-500" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      )}

      {/* edit / delete racks */}
      {racks.length > 0 && (
        <Card className="p-4">
          <p className="mb-2 text-xs font-bold tracking-wide text-slate-500 uppercase">{t('rack.layout')}</p>
          <div className="flex flex-wrap gap-1.5">
            {racks.map((r) => (
              <span key={r.id} className="flex items-center gap-1 rounded-xl bg-slate-50 py-1 pr-1 pl-2.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                {r.code}
                <button
                  onClick={() => {
                    setRForm({ id: r.id, code: r.code, name: r.name || '', zone: r.zone || '' });
                    setRackModal(true);
                  }}
                  className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-indigo-600"
                  title={t('common.edit')}
                >
                  <Pencil className="h-3 w-3" />
                </button>
                {can('inventory_delete') && (
                  <button onClick={() => removeRack(r)} className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-rose-600" title={t('common.delete')}>
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        </Card>
      )}

      {/* rack form */}
      <Modal
        open={rackModal}
        onClose={() => setRackModal(false)}
        title={rForm.id ? t('rack.edit') : t('rack.add')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRackModal(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" form="rack-form" loading={saving}>
              {t('common.save')}
            </Button>
          </>
        }
      >
        <form id="rack-form" onSubmit={saveRackForm} className="space-y-3">
          <Field label={t('rack.code')} required hint={t('rack.codeHint')}>
            <Input
              value={rForm.code}
              onChange={(e) => setRForm({ ...rForm, code: e.target.value.toUpperCase() })}
              placeholder="A1"
              className="text-center text-lg font-black tracking-widest uppercase"
            />
          </Field>
          <Field label={t('rack.name')}>
            <Input value={rForm.name} onChange={(e) => setRForm({ ...rForm, name: e.target.value })} placeholder={t('rack.namePlaceholder')} />
          </Field>
          <Field label={t('rack.zone')}>
            <Input value={rForm.zone} onChange={(e) => setRForm({ ...rForm, zone: e.target.value })} placeholder={t('rack.zonePlaceholder')} />
          </Field>
        </form>
      </Modal>

      <input
        ref={fileRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importCsv(f).catch(() => toast(t('rack.importBad'), 'error'));
          e.target.value = '';
        }}
      />

      <Scanner open={scanOpen} onClose={() => setScanOpen(false)} onDetected={onScan} continuous={false} />
    </div>
  );
}

/** suggest the next free code: A1, A2 … B1 … (26 per row) */
function nextCode(racks: Rack[]): string {
  const used = new Set(racks.map((r) => r.code.toUpperCase()));
  const rows = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (const row of rows) {
    for (let i = 1; i <= 26; i += 1) {
      const code = `${row}${i}`;
      if (!used.has(code)) return code;
    }
  }
  return `R${racks.length + 1}`;
}
