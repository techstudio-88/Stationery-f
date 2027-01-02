'use client';

import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Boxes,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  Settings,
  ShoppingCart,
  Truck,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { BrandLockup, LogoMark } from './Logo';
import { Badge, cn } from './ui';
import { useI18n, LANG_SHORT } from '../lib/i18n';
import { useApp } from '../lib/app-context';
import type { Lang, Role } from '../lib/types';
import Dashboard from './pages/Dashboard';
import Pos from './pages/Pos';
import Inventory from './pages/Inventory';
import Purchases from './pages/Purchases';
import Customers from './pages/Customers';
import Team from './pages/Team';
import Expenses from './pages/Expenses';
import Reports from './pages/Reports';
import Sales from './pages/Sales';
import SettingsPage from './pages/Settings';
import Racks from './pages/Racks';

export type PageId =
  | 'dashboard'
  | 'pos'
  | 'sales'
  | 'inventory'
  | 'racks'
  | 'purchases'
  | 'customers'
  | 'team'
  | 'expenses'
  | 'reports'
  | 'settings';

interface NavItem {
  id: PageId;
  labelKey: Parameters<ReturnType<typeof useI18n>['t']>[0];
  icon: React.ComponentType<{ className?: string }>;
  roles: Role[];
  group: 'sell' | 'stock' | 'people' | 'money' | 'system';
}

const ALL: Role[] = ['owner', 'manager', 'cashier', 'worker'];
const STAFF_ONLY: Role[] = ['owner', 'manager'];
const SELLERS: Role[] = ['owner', 'manager', 'cashier'];

const NAV: NavItem[] = [
  { id: 'dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard, roles: ALL, group: 'sell' },
  { id: 'pos', labelKey: 'nav.pos', icon: ShoppingCart, roles: SELLERS, group: 'sell' },
  { id: 'sales', labelKey: 'nav.sales', icon: ReceiptText, roles: ALL, group: 'sell' },
  { id: 'inventory', labelKey: 'nav.inventory', icon: Package, roles: ALL, group: 'stock' },
  { id: 'racks', labelKey: 'nav.racks', icon: Boxes, roles: ALL, group: 'stock' },
  { id: 'purchases', labelKey: 'nav.purchases', icon: Truck, roles: STAFF_ONLY, group: 'stock' },
  { id: 'customers', labelKey: 'nav.customers', icon: Users, roles: ALL, group: 'people' },
  { id: 'team', labelKey: 'nav.team', icon: UserCog, roles: STAFF_ONLY, group: 'people' },
  { id: 'expenses', labelKey: 'nav.expenses', icon: Wallet, roles: STAFF_ONLY, group: 'money' },
  { id: 'reports', labelKey: 'nav.reports', icon: BarChart3, roles: STAFF_ONLY, group: 'money' },
  { id: 'settings', labelKey: 'nav.settings', icon: Settings, roles: ALL, group: 'system' },
];

const GROUP_LABEL: Record<NavItem['group'], Parameters<ReturnType<typeof useI18n>['t']>[0]> = {
  sell: 'nav.groupSell',
  stock: 'nav.groupStock',
  people: 'nav.groupPeople',
  money: 'nav.groupMoney',
  system: 'nav.groupSystem',
};

const ROLE_TONE: Record<Role, string> = {
  owner: 'bg-amber-400/20 text-amber-200 ring-amber-300/30',
  manager: 'bg-violet-400/20 text-violet-200 ring-violet-300/30',
  cashier: 'bg-emerald-400/20 text-emerald-200 ring-emerald-300/30',
  worker: 'bg-sky-400/20 text-sky-200 ring-sky-300/30',
};

export default function AppShell() {
  const { t, lang, setLang } = useI18n();
  const { profile, shop, role, user } = useApp();
  const [page, setPage] = useState<PageId>('dashboard');
  const [drawer, setDrawer] = useState(false);

  const visibleNav = useMemo(() => NAV.filter((n) => n.roles.includes(role)), [role]);

  // if current page is not allowed for this role (e.g. role changed), fall back to dashboard
  const activePage: PageId = visibleNav.some((n) => n.id === page) ? page : 'dashboard';

  const groups: NavItem['group'][] = ['sell', 'stock', 'people', 'money', 'system'];

  const initials = (profile.full_name || 'K')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const go = (id: PageId) => {
    setPage(id);
    setDrawer(false);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  };

  const sidebar = (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#15123c] via-[#0f0d33] to-[#0b0a2a] text-white">
      {/* brand */}
      <div className="flex items-center justify-between px-5 pt-5 pb-4">
        <BrandLockup light markSize={38} size="sm" />
        <button onClick={() => setDrawer(false)} className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 lg:hidden">
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* shop card */}
      <div className="mx-4 mb-3 rounded-2xl bg-white/[0.07] p-3 ring-1 ring-white/10">
        <p className="truncate text-sm font-bold">{shop.name}</p>
        <div className="mt-1.5 flex items-center gap-2">
          <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset', ROLE_TONE[role])}>
            {t(`role.${role}`)}
          </span>
          {shop.gstin && <span className="truncate text-[10px] text-white/40">GSTIN {shop.gstin}</span>}
        </div>
      </div>

      {/* nav */}
      <nav className="thin-scroll flex-1 space-y-4 overflow-y-auto px-3 pb-4">
        {groups.map((g) => {
          const items = visibleNav.filter((n) => n.group === g);
          if (!items.length) return null;
          return (
            <div key={g}>
              <p className="mb-1.5 px-3 text-[10px] font-bold tracking-[0.18em] text-white/35 uppercase">{t(GROUP_LABEL[g])}</p>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => go(item.id)}
                      className={cn(
                        'group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
                        active
                          ? 'bg-gradient-to-r from-indigo-500/90 to-violet-500/80 text-white shadow-lg shadow-indigo-900/40'
                          : 'text-white/65 hover:bg-white/[0.07] hover:text-white'
                      )}
                    >
                      <Icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-white' : 'text-white/50 group-hover:text-white/80')} />
                      <span className="truncate">{t(item.labelKey)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* user */}
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-400 to-fuchsia-500 text-xs font-black text-white">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{profile.full_name}</p>
            <p className="truncate text-[11px] text-white/45">{user.email}</p>
          </div>
          <SignOutButton />
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-100">
      {/* desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block">{sidebar}</aside>

      {/* mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setDrawer(false)} />
          <div className="kk-fade-up absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl">{sidebar}</div>
        </div>
      )}

      {/* main */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* topbar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 px-3 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => setDrawer(true)}
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 lg:hidden">
              <LogoMark size={28} />
              <span className="truncate text-sm font-extrabold text-slate-900">{shop.name}</span>
            </div>
            <div className="hidden items-center gap-2 lg:flex">
              <span className="text-sm font-bold text-slate-700">{t(`nav.${activePage}`)}</span>
              <Badge tone="indigo">{t(`role.${role}`)}</Badge>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-0.5 rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200/70">
              <Globe className="mx-1 h-3.5 w-3.5 text-slate-400" />
              {(['en', 'hi', 'hinglish'] as Lang[]).map((l) => (
                <button
                  key={l}
                  onClick={() => setLang(l)}
                  className={cn(
                    'rounded-lg px-2 py-1 text-[11px] font-bold transition',
                    lang === l ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  )}
                  title={t(`set.lang.${l}`)}
                >
                  {LANG_SHORT[l]}
                </button>
              ))}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-6 sm:py-6">
          <div key={activePage} className="kk-page-in">
            {activePage === 'dashboard' && <Dashboard onNavigate={go} />}
            {activePage === 'pos' && <Pos />}
            {activePage === 'sales' && <Sales />}
            {activePage === 'inventory' && <Inventory />}
            {activePage === 'racks' && <Racks />}
            {activePage === 'purchases' && <Purchases />}
            {activePage === 'customers' && <Customers />}
            {activePage === 'team' && <Team />}
            {activePage === 'expenses' && <Expenses />}
            {activePage === 'reports' && <Reports />}
            {activePage === 'settings' && <SettingsPage />}
          </div>
        </main>
      </div>
    </div>
  );
}

function SignOutButton() {
  const { toast } = useApp();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  return (
    <button
      title={t('common.signOut')}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const { signOut } = await import('../lib/db');
          await signOut();
          toast(t('auth.signedOut'), 'info');
        } finally {
          setBusy(false);
        }
      }}
      className="rounded-lg p-2 text-white/50 transition hover:bg-white/10 hover:text-rose-300"
    >
      <LogOut className="h-4 w-4" />
    </button>
  );
}