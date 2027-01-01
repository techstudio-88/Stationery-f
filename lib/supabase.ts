import { createClient } from '@supabase/supabase-js';

// Public anon key — safe to ship in the browser. All data is protected by
// Row Level Security in Postgres (see supabase/README.md).
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://pxcwyyrigbxqbakqqnkz.supabase.co';

export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB4Y3d5eXJpZ2J4cWJha3Fxbmt6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg4MDg2MDMsImV4cCI6MjExNDM4NDYwM30.s_iS0ybOGusHjNPJ6N3A8NaRG11CgoR5Q7UBxX3DVbE';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
/**
 * Separate Supabase client for the platform admin panel (/yug@admin).
 * It keeps its own session in localStorage so signing in as admin never
 * signs the shop user out.
 */
export const adminSupabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: 'kk_admin_auth',
  },
});

export const ADMIN_EMAIL = 'admin@yugadmin.in';
