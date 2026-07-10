'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { BottomNav } from '@/components/layout/BottomNav';
import { FactoryProvider } from '@/hooks/useActiveFactory';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading, isAdmin } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // Admin role is attendance-only — block direct URL access to restricted pages
  const ADMIN_BLOCKED_PREFIXES = ['/salary', '/reports', '/advances', '/employees', '/settings', '/admins'];

  // NOTE: Auth redirect to /login is handled by middleware (server-side).
  // No client-side useEffect redirect needed — this prevents the reload loop.

  useEffect(() => {
    if (!loading && isAdmin) {
      const isBlocked = ADMIN_BLOCKED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
      if (isBlocked) {
        router.replace('/attendance');
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, loading, pathname]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-zinc-50">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <FactoryProvider>
      <div className="flex h-screen bg-zinc-50 overflow-hidden">
        {/* Desktop Sidebar */}
        <div className="hidden lg:flex">
          <Sidebar />
        </div>

        {/* Main Content */}
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden relative">
          <Topbar />
          <main className="flex-1 overflow-y-auto scrollbar-thin p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8">
            {children}
          </main>
          
          {/* Mobile Bottom Navigation */}
          <BottomNav />
        </div>
      </div>
    </FactoryProvider>
  );
}
