'use client';

import React from 'react';

/**
 * Last line of defence: if any screen throws while rendering, the shopkeeper
 * still sees something useful instead of Next's generic "Application error"
 * wall — the real message, a Reload button, and (for the common case of a stale
 * deploy / stale offline shell) a one-tap "clear app cache & reload".
 */
export default class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null; reloaded: boolean }
> {
  state = { error: null as Error | null, reloaded: false };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error('[KalamKosh] render error:', error, info.componentStack);
  }

  componentDidMount() {
    // a chunk that no longer exists after a redeploy heals itself on reload
    const msg = this.state.error?.message || '';
    const chunky = /chunk|dynamically imported module|Loading CSS chunk|Importing a module script failed/i.test(msg);
    if (chunky && !this.state.reloaded) {
      try {
        if (sessionStorage.getItem('kk_reloaded') !== '1') {
          sessionStorage.setItem('kk_reloaded', '1');
          setTimeout(() => window.location.reload(), 400);
        }
      } catch {
        /* ignore */
      }
    }
  }

  hardReset = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      /* ignore */
    }
    window.location.href = window.location.pathname + '?fresh=' + Date.now();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-10">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl ring-1 ring-slate-200">
          <div className="mb-3 flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-rose-50 text-lg font-black text-rose-600">!</span>
            <div>
              <p className="text-sm font-extrabold text-slate-900">Kuch gadbad ho gayi</p>
              <p className="text-[11px] text-slate-500">Something went wrong on this screen</p>
            </div>
          </div>
          <pre className="thin-scroll max-h-40 overflow-auto rounded-xl bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">
            {error.message || String(error)}
          </pre>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => window.location.reload()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
            >
              Dobara load karein / Reload
            </button>
            <button
              onClick={this.hardReset}
              className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
            >
              Cache saaf karke reload
            </button>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
            Agar message wapas aaye to upar wala text screenshot kar ke bhej dijiye — usme exact problem likhi hoti hai.
          </p>
        </div>
      </div>
    );
  }
}