'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Loader2, PackagePlus, ScanLine, Sparkles } from 'lucide-react';
import { Badge, Button, Field, Input, Modal, Select } from './ui';
import { useApp } from '../lib/app-context';
import { useI18n } from '../lib/i18n';
import { lookupCode, rememberCode, type LookupResult } from '../lib/lookup';
import { namesFromLatin } from '../lib/translit';
import { saveProduct } from '../lib/db';

/**
 * "What is this barcode?" — resolves a scanned code to product details and
 * saves it as a real product in one tap.
 *
 * The detection is a *suggestion*: name, brand, HSN, GST and pack size are
 * pre-filled from the database that knew the code, and the shopkeeper confirms
 * or edits before it is stored. Whatever is confirmed is written to
 * `scan_cache`, so the next scan of the same code is instant and offline.
 */
export default function ScanDetect({
  open,
  code,
  onClose,
  onSaved,
  allowSave = true,
}: {
  open: boolean;
  code: string;
  onClose: () => void;
  /** called with the created product id after "save" */
  onSaved?: (productId: string, result: LookupResult) => void;
  allowSave?: boolean;
}) {
  const { t } = useI18n();
  const { shop, toast } = useApp();

  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState(false);
  const [res, setRes] = useState<LookupResult | null>(null);

  const [name, setName] = useState('');
  const [nameHi, setNameHi] = useState('');
  const [nameHinglish, setNameHinglish] = useState('');
  const [brand, setBrand] = useState('');
  const [quantity, setQuantity] = useState('');
  const [image, setImage] = useState('');
  const [hsn, setHsn] = useState('');
  const [gst, setGst] = useState('18');
  const [unit, setUnit] = useState('pcs');
  const [isService, setIsService] = useState(false);
  const [category, setCategory] = useState('');

  /** which boxes were pre-filled by the scan — highlighted, and cleared as soon as you type */
  const [auto, setAuto] = useState<Record<string, boolean>>({});
  const autoCls = (f: string) => (auto[f] ? 'bg-amber-50 ring-2 ring-amber-300 focus:ring-amber-400' : '');
  const clearAuto = (f: string) => setAuto((a) => (a[f] ? { ...a, [f]: false } : a));
  const chip = (f: string) =>
    auto[f] ? (
      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-black tracking-wide text-amber-700 uppercase">auto</span>
    ) : null;

  useEffect(() => {
    if (!open || !code) return;
    let alive = true;
    setLooking(true);
    setRes(null);
    setName('');
    setNameHi('');
    setNameHinglish('');
    setAuto({});
    setBrand('');
    setQuantity('');
    setImage('');
    setHsn('');
    setGst('18');
    setUnit('pcs');
    setIsService(false);
    setCategory('');
    (async () => {
      const out = await lookupCode(shop.id, code);
      if (!alive) return;
      setRes(out);
      const filled: Record<string, boolean> = {};
      if (out.name) {
        const names = namesFromLatin(out.name, out.name_hi);
        setName(names.name);
        setNameHi(names.name_hi);
        setNameHinglish(names.name_hinglish);
        filled.name = true;
        filled.name_hi = true;
        filled.name_hinglish = true;
      }
      if (out.brand) {
        setBrand(out.brand);
        filled.brand = true;
      }
      if (out.quantity) {
        setQuantity(out.quantity);
        filled.quantity = true;
      }
      if (out.image) {
        setImage(out.image);
        filled.image = true;
      }
      if (out.hsn) {
        setHsn(out.hsn);
        filled.hsn = true;
      }
      if (out.gst_percent != null) {
        setGst(String(out.gst_percent));
        filled.gst = true;
      }
      if (out.category) {
        setCategory(out.category);
        filled.category = true;
      }
      setAuto(filled);
      setLooking(false);
    })();
    return () => {
      alive = false;
    };
  }, [open, code, shop.id]);

  const verified = !!res?.found;
  const conf = res?.confidence ?? 0;
  const sourceLabel = useMemo(() => {
    if (!res) return '';
    if (res.source) return res.source;
    return t('det.unknown');
  }, [res, t]);

  const save = async () => {
    if (!name.trim()) {
      toast(t('det.needName'), 'error');
      return;
    }
    setBusy(true);
    try {
      const id = await saveProduct(shop.id, {
        name: name.trim(),
        name_hi: nameHi.trim() || null,
        name_hinglish: nameHinglish.trim() || null,
        sku: null,
        barcode: code.trim(),
        image_url: image.trim() || null,
        category_id: null,
        supplier_id: null,
        unit,
        purchase_price: 0,
        sale_price: 0,
        sale_price_r: 0,
        sale_price_w: 0,
        mrp: null,
        gst_percent: Number(gst) || 0,
        stock: 0,
        min_stock: Number(shop.low_stock_threshold || 5),
        hsn: hsn.trim() || null,
        is_service: isService,
        is_active: true,
      });
      const payload: LookupResult = {
        ...res,
        found: true,
        code: code.trim(),
        name: name.trim(),
        brand: brand.trim() || null,
        quantity: quantity.trim() || null,
        image: image.trim() || null,
        category: category.trim() || null,
        hsn: hsn.trim() || null,
        gst_percent: Number(gst) || null,
        source: 'saved',
        confidence: 1,
      };
      await rememberCode(shop.id, code.trim(), payload, id);
      toast(t('det.saved', { name: name.trim() }));
      onSaved?.(id, payload);
      onClose();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('det.title')}
      sub={`${t('det.code')}: ${code || '—'}`}
      size="md"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
            {looking ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t('det.looking')}
              </>
            ) : (
              <>
                <BadgeCheck className="h-3.5 w-3.5 text-emerald-500" />
                {sourceLabel}
                {conf > 0 && conf < 1 ? ` · ${Math.round(conf * 100)}%` : ''}
              </>
            )}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            {allowSave && (
              <Button onClick={save} loading={busy} disabled={!name.trim()}>
                <PackagePlus className="h-4 w-4" />
                {t('det.save')}
              </Button>
            )}
          </div>
        </div>
      }
    >
      {looking ? (
        <div className="flex flex-col items-center gap-3 py-10 text-slate-400">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
          <p className="text-xs font-semibold">{t('det.looking')}</p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* what the databases said */}
          {verified ? (
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50/70 p-3 ring-1 ring-emerald-200">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" className="h-14 w-14 shrink-0 rounded-lg bg-white object-contain ring-1 ring-emerald-200" />
              ) : (
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-white ring-1 ring-emerald-200">
                  <ScanLine className="h-6 w-6 text-emerald-500" />
                </span>
              )}
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t('det.detected')}
                </p>
                <p className="truncate text-sm font-extrabold text-slate-900">{res?.name || name}</p>
                <p className="truncate text-[11px] text-slate-500">
                  {[res?.brand, res?.quantity, res?.country ? `${t('det.madeIn')}: ${res.country}` : null].filter(Boolean).join(' · ')}
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-amber-50/80 p-3 ring-1 ring-amber-200">
              <p className="text-xs font-bold text-amber-800">{t('det.notFound')}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-amber-700">
                {res?.country ? `${t('det.madeIn')}: ${res.country}. ` : ''}
                {t('det.notFoundHint')}
              </p>
            </div>
          )}

          {Object.values(auto).some(Boolean) && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
              {t('det.autoLegend')}
            </p>
          )}
          <Field
            label={
              <>
                {t('inv.productName')}
                {chip('name')}
              </>
            }
            required
          >
            <Input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                clearAuto('name');
              }}
              className={autoCls('name')}
              placeholder={t('det.namePlaceholder')}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field
              label={
                <>
                  {t('inv.productNameHi')}
                  {chip('name_hi')}
                </>
              }
            >
              <Input
                value={nameHi}
                onChange={(e) => {
                  setNameHi(e.target.value);
                  clearAuto('name_hi');
                }}
                className={autoCls('name_hi')}
              />
            </Field>
            <Field
              label={
                <>
                  {t('inv.productNameHinglish')}
                  {chip('name_hinglish')}
                </>
              }
            >
              <Input
                value={nameHinglish}
                onChange={(e) => {
                  setNameHinglish(e.target.value);
                  clearAuto('name_hinglish');
                }}
                className={autoCls('name_hinglish')}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field
              label={
                <>
                  {t('det.brand')}
                  {chip('brand')}
                </>
              }
            >
              <Input
                value={brand}
                onChange={(e) => {
                  setBrand(e.target.value);
                  clearAuto('brand');
                }}
                className={autoCls('brand')}
              />
            </Field>
            <Field
              label={
                <>
                  {t('det.quantity')}
                  {chip('quantity')}
                </>
              }
            >
              <Input
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  clearAuto('quantity');
                }}
                className={autoCls('quantity')}
                placeholder="500 ml / 12 pcs"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field
              label={
                <>
                  {t('inv.hsn')}
                  {chip('hsn')}
                </>
              }
              hint={res?.tax_guess ? t('det.guess') : undefined}
            >
              <Input
                value={hsn}
                onChange={(e) => {
                  setHsn(e.target.value);
                  clearAuto('hsn');
                }}
                className={autoCls('hsn')}
                placeholder="9608"
              />
            </Field>
            <Field
              label={
                <>
                  {t('inv.gst')}
                  {chip('gst')}
                </>
              }
              hint={res?.tax_guess ? t('det.guess') : undefined}
            >
              <Input
                type="number"
                step="0.01"
                value={gst}
                onChange={(e) => {
                  setGst(e.target.value);
                  clearAuto('gst');
                }}
                className={autoCls('gst')}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('inv.unit')}>
              <Select value={unit} onChange={(e) => setUnit(e.target.value)}>
                {['pcs', 'dozens', 'box', 'pack', 'set', 'ream', 'roll', 'kg'].map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={
                <>
                  {t('inv.category')}
                  {chip('category')}
                </>
              }
            >
              <Input
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  clearAuto('category');
                }}
                className={autoCls('category')}
                placeholder={t('det.categoryPlaceholder')}
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <input type="checkbox" checked={isService} onChange={(e) => setIsService(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
            {t('inv.isService')}
          </label>
          {hsn && res?.tax_guess && (
            <p className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500">
              <Badge tone="amber">{t('det.guess')}</Badge>
              {t('det.taxHint')}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}