'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import {
  Archive,
  LayoutDashboard,
  Users,
  CalendarCheck,
  Wallet,
  BarChart3,
  Settings,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  ChevronRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export function BottomNav() {
  const pathname = usePathname();
  const { role, admin, signOut } = useAuth();
  const [showMore, setShowMore] = useState(false);

  const mainNav = [
    { label: 'Home', href: '/', icon: LayoutDashboard, roles: ['super_admin', 'admin', 'viewer'] },
    { label: 'Attendance', href: '/attendance', icon: CalendarCheck, roles: ['super_admin', 'admin', 'viewer'] },
    { label: 'Advances', href: '/advances', icon: Wallet, roles: ['super_admin', 'viewer'] },
  ];

  const moreNav = [
    { label: 'Employees', href: '/employees', icon: Users, roles: ['super_admin', 'viewer'] },
    { label: 'Salary', href: '/salary', icon: BarChart3, roles: ['super_admin'] },
    { label: 'Reports', href: '/reports', icon: BarChart3, roles: ['super_admin'] },
    { label: 'Archive', href: '/archive', icon: Archive, roles: ['super_admin'] },
    { label: 'Admin Users', href: '/admins', icon: ShieldCheck, roles: ['super_admin'] },
    { label: 'Settings', href: '/settings', icon: Settings, roles: ['super_admin'] },
  ];

  const filteredMain = mainNav.filter(item => role && item.roles.includes(role));
  const filteredMore = moreNav.filter(item => role && item.roles.includes(role));

  return (
    <>
      {/* Bottom Sheet for "More" Menu */}
      {showMore && (
        <div className="fixed inset-0 z-40 lg:hidden flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowMore(false)} />
          
          <div className="relative bg-white dark:bg-slate-900 rounded-t-3xl shadow-2xl pb-24 pt-4 px-4 w-full animate-in slide-in-from-bottom-full duration-300 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 px-2">
              <h2 className="text-lg font-bold text-slate-800 dark:text-white">More Options</h2>
              <button onClick={() => setShowMore(false)} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 hover:text-slate-800 dark:hover:text-white transition">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="space-y-1">
              {filteredMore.map(item => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setShowMore(false)}
                  className="flex items-center gap-4 p-4 rounded-2xl active:bg-slate-100 dark:active:bg-slate-800 transition"
                >
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                    <item.icon className="w-5 h-5" />
                  </div>
                  <span className="flex-1 font-semibold text-slate-700 dark:text-slate-200">{item.label}</span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </Link>
              ))}

              <div className="my-2 border-t border-slate-100 dark:border-slate-800" />
              
              {/* User profile summary inside "More" */}
              <div className="p-4 flex items-center gap-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl mb-2">
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white text-lg font-bold">
                  {admin?.name?.charAt(0)?.toUpperCase() || 'A'}
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-slate-800 dark:text-white">{admin?.name}</p>
                  <p className="text-xs text-slate-500 capitalize">{role?.replace('_', ' ')}</p>
                </div>
              </div>

              <button
                onClick={signOut}
                className="w-full flex items-center gap-4 p-4 rounded-2xl text-red-600 active:bg-red-50 dark:active:bg-red-900/20 transition"
              >
                <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-900/30 flex items-center justify-center">
                  <LogOut className="w-5 h-5" />
                </div>
                <span className="font-semibold">Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Bottom Nav Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 lg:hidden bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl border-t border-slate-200/60 dark:border-slate-800/60 pb-safe">
        <div className="flex items-center justify-around px-2 pb-2 pt-3 h-16">
          {filteredMain.map(item => {
            const isActive = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex flex-col items-center justify-center w-16 gap-1 group"
              >
                <div className={cn(
                  "flex items-center justify-center w-10 h-8 rounded-full transition-all duration-300",
                  isActive ? "bg-indigo-100 dark:bg-indigo-900/50" : "bg-transparent group-active:bg-slate-100 dark:group-active:bg-slate-800"
                )}>
                  <item.icon className={cn(
                    "w-5 h-5 transition-all duration-300",
                    isActive ? "text-indigo-600 dark:text-indigo-400" : "text-slate-500 dark:text-slate-400"
                  )} />
                </div>
                <span className={cn(
                  "text-[10px] font-medium transition-colors duration-300",
                  isActive ? "text-indigo-600 dark:text-indigo-400" : "text-slate-500 dark:text-slate-400"
                )}>
                  {item.label}
                </span>
              </Link>
            );
          })}
          
          <button
            onClick={() => setShowMore(true)}
            className="flex flex-col items-center justify-center w-16 gap-1 group"
          >
            <div className={cn(
              "flex items-center justify-center w-10 h-8 rounded-full transition-all duration-300",
              showMore ? "bg-indigo-100 dark:bg-indigo-900/50" : "bg-transparent group-active:bg-slate-100 dark:group-active:bg-slate-800"
            )}>
              <Menu className={cn(
                "w-5 h-5 transition-all duration-300",
                showMore ? "text-indigo-600 dark:text-indigo-400" : "text-slate-500 dark:text-slate-400"
              )} />
            </div>
            <span className={cn(
              "text-[10px] font-medium transition-colors duration-300",
              showMore ? "text-indigo-600 dark:text-indigo-400" : "text-slate-500 dark:text-slate-400"
            )}>
              Menu
            </span>
          </button>
        </div>
      </nav>
    </>
  );
}
