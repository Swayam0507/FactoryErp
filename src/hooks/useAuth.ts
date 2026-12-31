'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Admin, UserRole } from '@/types';
import type { User } from '@supabase/supabase-js';

interface AuthState {
  user: User | null;
  admin: Admin | null;
  role: UserRole | null;
  loading: boolean;
}

/**
 * Asks the server whether this login session passed the device check.
 * The real protection is in the database (RLS needs a verified session);
 * this only signs out a session that would otherwise see empty pages.
 * Cached per user so the many useAuth() instances on a page share one call.
 */
let deviceCheck: { userId: string; result: Promise<boolean> } | null = null;

function isSessionVerified(userId: string): Promise<boolean> {
  if (deviceCheck?.userId === userId) return deviceCheck.result;
  const result = fetch('/api/auth/session', { method: 'POST' })
    .then(async (res) => {
      if (res.ok) return true;
      // 401/403 = not verified. Other errors (server down) = don't log out.
      if (res.status === 401 || res.status === 403) return false;
      return true;
    })
    .catch(() => true);
  deviceCheck = { userId, result };
  return result;
}

export function useAuth() {
  // Use useRef so the Supabase client is created once and stays stable across renders.
  // This prevents the infinite re-render loop that happened when createClient() was
  // called directly in the component body (new object every render → new useCallback
  // → new useEffect → setState → re-render → repeat forever).
  const supabaseRef = useRef(createClient());
  const supabase = supabaseRef.current;

  const [state, setState] = useState<AuthState>({
    user: null,
    admin: null,
    role: null,
    loading: true,
  });

  const fetchAdmin = useCallback(async (userId: string) => {
    const { data } = await supabase
      .from('admins')
      .select('*')
      .eq('id', userId)
      .single();
    return data as Admin | null;
  // supabase is now a stable ref — this callback never changes
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;

      if (user) {
        if (!(await isSessionVerified(user.id))) {
          deviceCheck = null;
          await supabase.auth.signOut({ scope: 'local' });
          if (!cancelled) setState({ user: null, admin: null, role: null, loading: false });
          if (window.location.pathname !== '/login') window.location.replace('/login');
          return;
        }

        const admin = await fetchAdmin(user.id);
        if (!cancelled) setState({ user, admin, role: admin?.role ?? null, loading: false });
      } else {
        if (!cancelled) setState({ user: null, admin: null, role: null, loading: false });
      }
    };

    init();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        if (cancelled) return;

        if (session?.user) {
          if (!(await isSessionVerified(session.user.id))) {
            deviceCheck = null;
            await supabase.auth.signOut({ scope: 'local' });
            if (!cancelled) setState({ user: null, admin: null, role: null, loading: false });
            if (window.location.pathname !== '/login') window.location.replace('/login');
            return;
          }

          const admin = await fetchAdmin(session.user.id);
          if (!cancelled) {
            setState({
              user: session.user,
              admin,
              role: admin?.role ?? null,
              loading: false,
            });
          }
        } else {
          if (!cancelled) setState({ user: null, admin: null, role: null, loading: false });
        }
      }
    );

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signOut = useCallback(async () => {
    deviceCheck = null;
    await supabase.auth.signOut();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canWrite = state.role === 'super_admin' || state.role === 'admin';
  const isSuperAdmin = state.role === 'super_admin';
  const isAdmin = state.role === 'admin';

  return { ...state, signOut, canWrite, isSuperAdmin, isAdmin };
}
