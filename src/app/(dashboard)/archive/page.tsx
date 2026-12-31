'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useActiveFactory } from '@/hooks/useActiveFactory';
import { formatCurrency, formatDate, formatMonthYear } from '@/lib/utils';
import { toast } from 'sonner';
import {
  Archive, ChevronDown, ChevronUp, Loader2, RotateCcw, Search, Trash2,
} from 'lucide-react';

interface ArchivedAttendance { attendance_date: string; attendance_count: number }
interface ArchivedAdvance { payment_date: string; amount: number; payment_mode: string; reason: string | null }
interface ArchivedSalary { month: number; year: number; total_attendance: number; final_salary: number }

interface ArchiveEntry {
  id: string;
  employee_id: string;
  factory_id: string | null;
  employee_code: string;
  full_name: string;
  employee: { mobile_number?: string | null; category?: string | null; joining_date?: string | null; rate_per_attendance?: number };
  attendance: ArchivedAttendance[];
  advance_payments: ArchivedAdvance[];
  salary_reports: ArchivedSalary[];
  deleted_at: string;
  purge_after: string;
}

function daysLeft(purgeAfter: string): number {
  return Math.max(0, Math.ceil((new Date(purgeAfter).getTime() - Date.now()) / 86_400_000));
}

export default function ArchivePage() {
  // createClient() returns one shared browser client, so this is stable.
  const supabase = createClient();
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const { activeFactoryId, loading: factoryLoading } = useActiveFactory();

  const [entries, setEntries] = useState<ArchiveEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || factoryLoading || !isSuperAdmin) return;
    let cancelled = false;
    (async () => {
      // Remove anything older than 3 months (also runs nightly via pg_cron).
      await supabase.rpc('purge_expired_data');
      const { data, error } = activeFactoryId
        ? await supabase
            .from('employee_archive')
            .select('*')
            .eq('factory_id', activeFactoryId)
            .order('deleted_at', { ascending: false })
        : { data: [], error: null };
      if (cancelled) return;
      if (error) toast.error(error.message);
      setEntries((data as ArchiveEntry[]) || []);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [supabase, authLoading, factoryLoading, isSuperAdmin, activeFactoryId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) => e.full_name.toLowerCase().includes(q) || e.employee_code.toLowerCase().includes(q)
    );
  }, [entries, search]);

  const handleRestore = async (entry: ArchiveEntry) => {
    if (!confirm(`Restore "${entry.full_name}" with all attendance, advances and salary history?`)) return;
    setBusyId(entry.id);
    const { error } = await supabase.rpc('restore_employee', { p_archive_id: entry.id });
    if (error) toast.error(error.message);
    else {
      toast.success(`${entry.full_name} restored`);
      setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    }
    setBusyId(null);
  };

  const handleDeleteForever = async (entry: ArchiveEntry) => {
    if (!confirm(`Permanently delete "${entry.full_name}" and all their history? This cannot be undone.`)) return;
    setBusyId(entry.id);
    const { error } = await supabase.from('employee_archive').delete().eq('id', entry.id);
    if (error) toast.error(error.message);
    else {
      toast.success(`${entry.full_name} permanently deleted`);
      setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    }
    setBusyId(null);
  };

  if (!authLoading && !isSuperAdmin) {
    return <p className="text-sm text-slate-500">Only Super Admin can view the archive.</p>;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Archive className="w-6 h-6 text-slate-500" />
          Archive
        </h1>
        <p className="text-slate-500 text-sm mt-0.5">
          Deleted employees and their full history are kept here for 3 months, then removed automatically.
        </p>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          placeholder="Search name or code…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {loading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => <div key={i} className="h-16 rounded-xl skeleton-shimmer" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500">
          No archived employees.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((entry) => {
            const isOpen = openId === entry.id;
            const totalAttendance = entry.attendance.reduce((s, a) => s + Number(a.attendance_count || 0), 0);
            const totalAdvance = entry.advance_payments.reduce((s, a) => s + Number(a.amount || 0), 0);
            const left = daysLeft(entry.purge_after);
            return (
              <div key={entry.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      {entry.full_name} <span className="text-xs font-mono text-slate-400">{entry.employee_code}</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Deleted {formatDate(entry.deleted_at)} ·{' '}
                      <span className={left <= 7 ? 'text-red-500 font-medium' : ''}>
                        {left} day{left === 1 ? '' : 's'} left
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setOpenId(isOpen ? null : entry.id)}
                      className="flex items-center gap-1 px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                    >
                      History {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={() => handleRestore(entry)}
                      disabled={busyId === entry.id}
                      className="flex items-center gap-1 px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition disabled:opacity-60"
                    >
                      {busyId === entry.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                      Restore
                    </button>
                    <button
                      onClick={() => handleDeleteForever(entry)}
                      disabled={busyId === entry.id}
                      title="Delete permanently"
                      className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition disabled:opacity-60"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-slate-100 dark:border-slate-800 p-4 space-y-4 text-sm">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <Stat label="Mobile" value={entry.employee.mobile_number || '—'} />
                      <Stat label="Joined" value={formatDate(entry.employee.joining_date)} />
                      <Stat label="Total attendance" value={`${totalAttendance} (${entry.attendance.length} days)`} />
                      <Stat label="Total advances" value={formatCurrency(totalAdvance)} />
                    </div>

                    <div>
                      <p className="font-medium text-slate-700 dark:text-slate-300 mb-1">Salary history</p>
                      {entry.salary_reports.length === 0 ? (
                        <p className="text-xs text-slate-400">No salary reports.</p>
                      ) : (
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                          {entry.salary_reports.map((s) => (
                            <li key={`${s.year}-${s.month}`} className="py-1.5 flex justify-between text-xs">
                              <span>{formatMonthYear(s.month, s.year)} · {s.total_attendance} att.</span>
                              <span className="font-medium">{formatCurrency(Number(s.final_salary))}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div>
                      <p className="font-medium text-slate-700 dark:text-slate-300 mb-1">Advances</p>
                      {entry.advance_payments.length === 0 ? (
                        <p className="text-xs text-slate-400">No advances.</p>
                      ) : (
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                          {entry.advance_payments.map((a, i) => (
                            <li key={i} className="py-1.5 flex justify-between text-xs">
                              <span>{formatDate(a.payment_date)} · {a.payment_mode}{a.reason ? ` · ${a.reason}` : ''}</span>
                              <span className="font-medium">{formatCurrency(Number(a.amount))}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2.5">
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{value}</p>
    </div>
  );
}
