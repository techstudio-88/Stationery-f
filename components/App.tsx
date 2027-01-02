'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { I18nProvider } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { getProfile, getShop, mySubscription, signOut } from '../lib/db';
import type { Profile, Shop, ShopSubscription } from '../lib/types';
import Splash from './Splash';
import AuthScreen from './AuthScreen';
import AppShell from './AppShell';
import LockScreen from './LockScreen';
import { AppProvider } from '../lib/app-context';
import { LogoMark } from './Logo';
import Pwa from './Pwa';
import ErrorBoundary from './ErrorBoundary';

const INTRO_KEY = 'kk_intro_seen';

interface SessionUser {
  id: string;
  email?: string | null;
}

function Root() {
  const [showSplash, setShowSplash] = useState(false);
  const [resolved, setResolved] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [sub, setSub] = useState<ShopSubscription | null>(null);

  const resolveSession = useCallback(async () => {
    setBootError(null);
    try {
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      if (!session) {
        setUser(null);
        setProfile(null);
        setShop(null);
        setSub(null);
        return;
      }
      setUser({ id: session.user.id, email: session.user.email });
      const p = await getProfile(session.user.id);
      if (p) {
        setProfile(p);
        const s = await getShop(p.shop_id);
        setShop(s);
        setSub(await mySubscription());
      } else {
        setProfile(null);
        setShop(null);
        setSub(null);
      }
    } catch (err) {
      setBootError((err as Error).message || 'Failed to load');
    } finally {
      setResolved(true);
    }
  }, []);

  // initial boot + auth listener
  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(INTRO_KEY) === '1';
    } catch {
      /* ignore */
    }
    if (!seen) setShowSplash(true);
    void resolveSession();

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        void resolveSession();
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [resolveSession]);

  const handleSplashDone = useCallback(() => {
    setShowSplash(false);
    try {
      sessionStorage.setItem(INTRO_KEY, '1');
    } catch {
      /* ignore */
    }
  }, []);

  const replayIntro = useCallback(() => setShowSplash(true), []);

  const handleSignOut = useCallback(async () => {
    await signOut();
    await resolveSession();
  }, [resolveSession]);

  const patchShop = useCallback((patch: Partial<Shop>) => {
    setShop((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  if (showSplash) {
    return <Splash onDone={handleSplashDone} />;
  }

  if (!resolved) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#0b0a2a]">
        <div className="kk-glow absolute h-72 w-72 rounded-full bg-indigo-500/25 blur-3xl" />
        <LogoMark size={84} animated />
        <div className="h-1 w-40 overflow-hidden rounded-full bg-white/10">
          <div className="kk-shimmer h-full w-full rounded-full bg-indigo-400/60" />
        </div>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-6 text-center">
        <LogoMark size={64} />
        <p className="text-sm font-semibold text-slate-700">{bootError}</p>
        <button
          onClick={() => {
            setResolved(false);
            void resolveSession();
          }}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthed={resolveSession} onSignedOut={handleSignOut} />;
  }

  if (!profile || !shop) {
    return (
      <AuthScreen
        onboarding
        userEmail={user.email}
        onAuthed={resolveSession}
        onSignedOut={handleSignOut}
      />
    );
  }

  if (sub && sub.status !== 'active') {
    return <LockScreen sub={sub} shopName={shop.name} onSignOut={handleSignOut} />;
  }

  return (
    <AppProvider
      user={user}
      profile={profile}
      shop={shop}
      onRefresh={resolveSession}
      onShopPatch={patchShop}
      onReplayIntro={replayIntro}
    >
      <AppShell />
    </AppProvider>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <ErrorBoundary>
        <Pwa />
        <Root />
      </ErrorBoundary>
    </I18nProvider>
  );
}