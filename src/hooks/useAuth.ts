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
 * Check if the current browser device is authorized for this user.
 * Returns true if authorized (or if no device lock is configured yet).
 */
function isDeviceAuthorized(userMetadata: Record<string, any> | undefined): boolean {
  const deviceIds: string[] = userMetadata?.device_ids || [];
  const deviceInfo: { id: string }[] = userMetadata?.device_info || [];
  const currentDeviceId = localStorage.getItem('deviceId');

  // No device lock configured yet — allow
  if (deviceIds.length === 0 && deviceInfo.length === 0) return true;

  // No local device ID — not authorized
  if (!currentDeviceId) return false;

  // Check both old and new format
  return deviceIds.includes(currentDeviceId) || deviceInfo.some(d => d.id === currentDeviceId);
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
        if (!isDeviceAuthorized(user.user_metadata)) {
          await supabase.auth.signOut();
          if (!cancelled) setState({ user: null, admin: null, role: null, loading: false });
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
          if (!isDeviceAuthorized(session.user.user_metadata)) {
            await supabase.auth.signOut();
            if (!cancelled) setState({ user: null, admin: null, role: null, loading: false });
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
    await supabase.auth.signOut();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canWrite = state.role === 'super_admin' || state.role === 'admin';
  const isSuperAdmin = state.role === 'super_admin';
  const isAdmin = state.role === 'admin';

  return { ...state, signOut, canWrite, isSuperAdmin, isAdmin };
}
