'use client';

import React, { useEffect, useState } from 'react';
import { LogoMark } from './Logo';
import { useI18n } from '../lib/i18n';
import { LANG_SHORT } from '../lib/i18n';
import type { Lang } from '../lib/types';

const TAGLINES: { lang: Lang; text: string }[] = [
  { lang: 'hinglish', text: 'Apni stationery dukan ko pro ki tarah chalayein' },
  { lang: 'hi', text: 'अपनी स्टेशनरी दुकान को प्रो की तरह चलाएँ' },
  { lang: 'en', text: 'Run your stationery shop like a pro' },
];

const FLOATERS: { emoji: string; left: string; top: string; size: string; dur: string; delay: string; rot: string }[] = [
  { emoji: '✏️', left: '8%', top: '16%', size: 'text-3xl sm:text-4xl', dur: '6s', delay: '0s', rot: '-12deg' },
  { emoji: '📒', left: '84%', top: '12%', size: 'text-3xl sm:text-4xl', dur: '7s', delay: '0.6s', rot: '10deg' },
  { emoji: '🖍️', left: '14%', top: '72%', size: 'text-2xl sm:text-3xl', dur: '5.5s', delay: '1.1s', rot: '8deg' },
  { emoji: '📐', left: '82%', top: '68%', size: 'text-3xl sm:text-4xl', dur: '6.5s', delay: '0.3s', rot: '-8deg' },
  { emoji: '✂️', left: '90%', top: '40%', size: 'text-2xl sm:text-3xl', dur: '7.5s', delay: '1.4s', rot: '14deg' },
  { emoji: '🎒', left: '5%', top: '44%', size: 'text-2xl sm:text-3xl', dur: '6.8s', delay: '0.9s', rot: '-6deg' },
  { emoji: '🖊️', left: '24%', top: '8%', size: 'text-xl sm:text-2xl', dur: '5.8s', delay: '1.7s', rot: '18deg' },
  { emoji: '📏', left: '72%', top: '84%', size: 'text-2xl sm:text-3xl', dur: '6.2s', delay: '0.5s', rot: '-16deg' },
];

export default function Splash({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const [leaving, setLeaving] = useState(false);
  const [tagIdx, setTagIdx] = useState(0);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    const tagTimer = setInterval(() => setTagIdx((i) => (i + 1) % TAGLINES.length), 900);
    const pctTimer = setInterval(() => setPct((p) => Math.min(100, p + 4 + Math.random() * 9)), 110);
    const leaveTimer = setTimeout(() => setLeaving(true), 2700);
    const doneTimer = setTimeout(() => onDone(), 3250);
    return () => {
      clearInterval(tagTimer);
      clearInterval(pctTimer);
      clearTimeout(leaveTimer);
      clearTimeout(doneTimer);
    };
  }, [onDone]);

  const skip = () => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(onDone, 320);
  };

  const tag = TAGLINES[tagIdx];

  return (
    <div
      onClick={skip}
      className={`fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#0b0a2a] transition-all duration-500 ${
        leaving ? 'pointer-events-none scale-105 opacity-0' : 'opacity-100'
      }`}
    >
      {/* background layers */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_0%,#3730a3_0%,#1e1b4b_45%,#0b0a2a_100%)]" />
      <div className="kk-glow absolute -top-32 left-1/2 h-[420px] w-[420px] -translate-x-1/2 rounded-full bg-indigo-500/30 blur-3xl" />
      <div className="kk-glow absolute -bottom-40 right-[-80px] h-[380px] w-[380px] rounded-full bg-fuchsia-500/20 blur-3xl" style={{ animationDelay: '1.2s' }} />
      <div className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(rgba(255,255,255,0.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.6)_1px,transparent_1px)] [background-size:44px_44px]" />

      {/* rotating dashed ring */}
      <div className="kk-spin-slow absolute h-[340px] w-[340px] rounded-full border border-dashed border-white/15 sm:h-[440px] sm:w-[440px]" />
      <div className="kk-spin-slow absolute h-[260px] w-[260px] rounded-full border border-white/10 sm:h-[340px] sm:w-[340px]" style={{ animationDirection: 'reverse', animationDuration: '20s' }} />

      {/* floating stationery */}
      {FLOATERS.map((f, i) => (
        <span
          key={i}
          className={`kk-float absolute select-none drop-shadow-lg ${f.size}`}
          style={
            {
              left: f.left,
              top: f.top,
              ['--dur' as string]: f.dur,
              ['--delay' as string]: f.delay,
              ['--rot' as string]: f.rot,
            } as React.CSSProperties
          }
        >
          {f.emoji}
        </span>
      ))}

      {/* center lockup */}
      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        <div className="kk-pop relative" style={{ animationDelay: '0.1s' }}>
          <div className="absolute -inset-6 rounded-[36px] bg-gradient-to-br from-indigo-400/40 via-violet-400/30 to-fuchsia-400/30 blur-2xl" />
          <div className="relative rounded-[28px] bg-white/10 p-3 ring-1 ring-white/20 backdrop-blur-sm">
            <LogoMark size={112} animated />
          </div>
        </div>

        <h1 className="kk-fade-up mt-7 text-4xl font-black tracking-tight text-white sm:text-5xl" style={{ animationDelay: '0.45s' }}>
          Kalam<span className="bg-gradient-to-r from-amber-300 to-orange-400 bg-clip-text text-transparent">Kosh</span>
        </h1>
        <p className="kk-fade-up mt-2 text-[11px] font-semibold tracking-[0.34em] text-white/55 uppercase sm:text-xs" style={{ animationDelay: '0.65s' }}>
          Stationery Business OS
        </p>

        {/* trilingual tagline cycler */}
        <div className="mt-6 h-8 w-full max-w-md">
          <p key={tagIdx} className="kk-fade text-sm font-medium text-indigo-100/90 sm:text-base">
            <span className="mr-2 rounded-md bg-white/10 px-1.5 py-0.5 align-middle text-[10px] font-bold tracking-wider text-amber-200 uppercase">
              {LANG_SHORT[tag.lang]}
            </span>
            {tag.text}
          </p>
        </div>

        <div className="kk-fade-up mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-white/45" style={{ animationDelay: '0.9s' }}>
          <span>Billing</span><span>·</span><span>Stock</span><span>·</span><span>Udhaar</span><span>·</span><span>Staff</span><span>·</span><span>Reports</span>
        </div>
      </div>

      {/* progress */}
      <div className="absolute bottom-10 left-1/2 z-10 w-64 -translate-x-1/2 sm:w-80">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-violet-400 to-amber-300 transition-all duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="mt-3 flex items-center justify-between text-[11px] text-white/45">
          <span>{t('splash.loading')}</span>
          <span className="rounded-md px-2 py-0.5 font-semibold text-white/60 ring-1 ring-white/15">{t('splash.skip')}</span>
        </div>
      </div>
    </div>
  );
}