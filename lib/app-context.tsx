'use client';

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { Profile, Role, Shop } from './types';
import { cn } from '../components/ui';

export type Perm =
  | 'pos'
  | 'inventory_write'
  | 'inventory_delete'
  | 'purchases'
  | 'customers_write'
  | 'collections'
  | 'team'
  | 'expenses'
  | 'reports'
  | 'shop_settings'
  | 'staff_manage';

export const ROLE_PERMS: Record<Role, Perm[]> = {
  owner: [
    'pos',
    'inventory_write',
    'inventory_delete',
    'purchases',
    'customers_write',
    'collections',
    'team',
    'expenses',
    'reports',
    'shop_settings',
    'staff_manage',
  ],
  manager: [
    'pos',
    'inventory_write',
    'inventory_delete',
    'purchases',
    'customers_write',
    'collections',
    'team',
    'expenses',
    'reports',
  ],
  cashier: ['pos', 'inventory_write', 'customers_write', 'collections'],
  worker: [],
};

interface ToastItem {
  id: number;
  msg: string;
  kind: 'success' | 'error' | 'info';
}

interface AppValue {
  user: { id: string; email?: string | null };
  profile: Profile;
  shop: Shop;
  role: Role;
  can: (p: Perm) => boolean;
  toast: (msg: string, kind?: ToastItem['kind']) => void;
  refresh: () => Promise<void>;
  patchShop: (patch: Partial<Shop>) => void;
  replayIntro: () => void;
}

const AppContext = createContext<AppValue | null>(null);

export function AppProvider({
  user,
  profile,
  shop,
  onRefresh,
  onShopPatch,
  onReplayIntro,
  children,
}: {
  user: { id: string; email?: string | null };
  profile: Profile;
  shop: Shop;
  onRefresh: () => Promise<void>;
  onShopPatch: (patch: Partial<Shop>) => void;
  onReplayIntro: () => void;
  children: React.ReactNode;
}) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const toast = useCallback((msg: string, kind: ToastItem['kind'] = 'success') => {
    const id = ++seq.current;
    setToasts((prev) => [...prev.slice(-3), { id, msg, kind }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3400);
  }, []);

  const can = useCallback((p: Perm) => ROLE_PERMS[profile.role]?.includes(p) ?? false, [profile.role]);

  const value = useMemo<AppValue>(
    () => ({ user, profile, shop, role: profile.role, can, toast, refresh: onRefresh, patchShop: onShopPatch, replayIntro: onReplayIntro }),
    [user, profile, shop, can, toast, onRefresh, onShopPatch, onReplayIntro]
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      {/* toasts */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[90] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-5 sm:items-end">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              'kk-fade-up pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-semibold shadow-xl ring-1',
              t.kind === 'success' && 'bg-slate-900 text-white ring-white/10',
              t.kind === 'error' && 'bg-rose-600 text-white ring-rose-400/40',
              t.kind === 'info' && 'bg-white text-slate-800 ring-slate-200'
            )}
          >
            {t.kind === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
            {t.kind === 'error' && <AlertCircle className="h-4 w-4 shrink-0" />}
            {t.kind === 'info' && <Info className="h-4 w-4 shrink-0 text-indigo-500" />}
            <span className="leading-snug">{t.msg}</span>
            <button
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="ml-1 rounded-md p-0.5 opacity-60 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp(): AppValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}