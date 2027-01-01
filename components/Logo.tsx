'use client';

import React from 'react';
import { cn } from './ui';

/**
 * KalamKosh logo mark — a pencil drawing a notebook page, inside a rounded tile.
 * `animated` runs the stroke-draw intro used on the splash screen.
 */
export function LogoMark({
  size = 56,
  animated = false,
  className,
}: {
  size?: number;
  animated?: boolean;
  className?: string;
}) {
  const uid = React.useId().replace(/:/g, '');
  const g1 = `kk-g1-${uid}`;
  const g2 = `kk-g2-${uid}`;
  const draw = animated ? 'kk-draw' : '';
  const style = (delay: string, dash = 400): React.CSSProperties => ({
    animationDelay: delay,
    ['--dash' as string]: dash,
  });

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={cn('shrink-0', className)}
      aria-hidden
    >
      <defs>
        <linearGradient id={g1} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366f1" />
          <stop offset="0.55" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#d946ef" />
        </linearGradient>
        <linearGradient id={g2} x1="14" y1="14" x2="52" y2="52" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fbbf24" />
          <stop offset="1" stopColor="#f97316" />
        </linearGradient>
      </defs>

      {/* tile */}
      <rect x="2" y="2" width="60" height="60" rx="17" fill={`url(#${g1})`} />
      <rect x="2" y="2" width="60" height="60" rx="17" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />

      {/* notebook page */}
      <path
        d="M17 20.5C17 18.6 18.6 17 20.5 17H43C44.9 17 46.5 18.6 46.5 20.5V45.5C46.5 47.4 44.9 49 43 49H20.5C18.6 49 17 47.4 17 45.5V20.5Z"
        stroke="#ffffff"
        strokeWidth="2.6"
        strokeLinejoin="round"
        className={draw}
        style={style('0.05s', 230)}
        opacity={animated ? 1 : 0.95}
      />
      {/* page lines */}
      <path
        d="M23 25.5H40M23 31H40M23 36.5H33"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="2.4"
        strokeLinecap="round"
        className={draw}
        style={style('0.55s', 120)}
      />
      {/* pencil */}
      <g className={animated ? 'kk-pop' : ''} style={animated ? { animationDelay: '0.75s' } : undefined}>
        <path d="M39.5 12.5L51.5 24.5L33.2 42.8L20.2 44L21.4 31L39.5 12.5Z" fill={`url(#${g2})`} stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M36.4 15.6L48.4 27.6" stroke="rgba(255,255,255,0.65)" strokeWidth="1.8" />
        <path d="M21.4 31L33.2 42.8" stroke="rgba(255,255,255,0.65)" strokeWidth="1.8" />
        <path d="M20.2 44L21.4 38.4L25.6 42.6L20.2 44Z" fill="#1e1b4b" opacity="0.75" />
      </g>
      {/* sparkle */}
      <g className={animated ? 'kk-pop' : ''} style={animated ? { animationDelay: '1.05s' } : undefined}>
        <path d="M49 9L50.2 12.3L53.5 13.5L50.2 14.7L49 18L47.8 14.7L44.5 13.5L47.8 12.3L49 9Z" fill="#fde68a" />
      </g>
    </svg>
  );
}

export function Wordmark({
  size = 'md',
  light = false,
  className,
}: {
  size?: 'sm' | 'md' | 'lg';
  light?: boolean;
  className?: string;
}) {
  const sizes = {
    sm: { name: 'text-base', sub: 'text-[9px]' },
    md: { name: 'text-xl', sub: 'text-[10px]' },
    lg: { name: 'text-3xl sm:text-4xl', sub: 'text-[11px] sm:text-xs' },
  }[size];
  return (
    <div className={cn('leading-none', className)}>
      <div
        className={cn(
          'font-extrabold tracking-tight',
          sizes.name,
          light ? 'text-white' : 'text-slate-900'
        )}
      >
        Kalam<span className={light ? 'text-amber-300' : 'text-indigo-600'}>Kosh</span>
      </div>
      <div
        className={cn(
          'mt-1 font-semibold tracking-[0.22em] uppercase',
          sizes.sub,
          light ? 'text-white/60' : 'text-slate-400'
        )}
      >
        Stationery OS
      </div>
    </div>
  );
}

export function BrandLockup({
  size = 'md',
  light = false,
  markSize = 40,
}: {
  size?: 'sm' | 'md' | 'lg';
  light?: boolean;
  markSize?: number;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={markSize} />
      <Wordmark size={size} light={light} />
    </div>
  );
}