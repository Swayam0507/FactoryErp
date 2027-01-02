'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { employeeSchema, type EmployeeFormValues } from '@/lib/validations/employee';
import { useEmployees } from '@/hooks/useEmployees';
import { useAuth } from '@/hooks/useAuth';
import { useActiveFactory } from '@/hooks/useActiveFactory';
import { toast } from 'sonner';
import { ArrowLeft, Loader2 } from 'lucide-react';
import Link from 'next/link';
import type { Employee } from '@/types';

const CATEGORY_LABELS: Record<string, string> = {
  tfo: 'TFO',
  operator: 'Operator',
  supervisor: 'Supervisor',
  master: 'Master',
  helper: 'Helper',
};

export default function EditEmployeePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const supabase = createClient();
  const { updateEmployee } = useEmployees(true);
  const { isSuperAdmin } = useAuth();
  const { factories } = useActiveFactory();

  const [employee, setEmployee] = useState<Employee | null>(null);
  const [fetchLoading, setFetchLoading] = useState(true);
  const [loading, setLoading] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<EmployeeFormValues>({ resolver: zodResolver(employeeSchema) });

  const selectedCategory = watch('category');

  useEffect(() => {
    const fetch = async () => {
      const { data, error } = await supabase
        .from('employees')
        .select('*')
        .eq('id', id)
        .single();
      if (error || !data) { toast.error('Employee not found'); router.push('/employees'); return; }
      const emp = data as Employee;
      setEmployee(emp);
      reset({
        full_name: emp.full_name,
        mobile_number: emp.mobile_number || '',
        address: emp.address || '',
        joining_date: emp.joining_date || '',
        rate_per_attendance: emp.rate_per_attendance,
        status: emp.status,
        category: emp.category || 'helper',
        machines_handled: emp.machines_handled || 0,
        factory_id: emp.factory_id,
      });
      setFetchLoading(false);
    };
    fetch();
  }, [id]);

  // Reset machines_handled when switching away from tfo/operator
  useEffect(() => {
    if (selectedCategory && selectedCategory !== 'tfo' && selectedCategory !== 'operator') {
      setValue('machines_handled', 0);
    }
  }, [selectedCategory, setValue]);

  const onSubmit = async (data: EmployeeFormValues) => {
    setLoading(true);
    try {
      await updateEmployee(id, {
        full_name: data.full_name,
        mobile_number: data.mobile_number || null,
        address: data.address || null,
        joining_date: data.joining_date || null,
        rate_per_attendance: data.rate_per_attendance,
        status: data.status,
        category: data.category,
        machines_handled: data.machines_handled,
        factory_id: data.factory_id,
      });
      toast.success('Employee updated!');
      router.push(`/employees/${id}`);
    } catch (err) {
      toast.error((err as Error).message);
    }
    setLoading(false);
  };

  const onError = (errors: any) => {
    const firstError = Object.values(errors)[0] as any;
    if (firstError?.message) {
      toast.error(firstError.message);
    }
  };

  if (fetchLoading) {
    return (
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="h-8 w-48 rounded skeleton-shimmer" />
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          {[...Array(6)].map((_, i) => <div key={i} className="h-10 rounded skeleton-shimmer" />)}
        </div>
      </div>
    );
  }

  const inputClass = "w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500";
  const labelClass = "block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1";

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <Link href={`/employees/${id}`} className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Edit Employee</h1>
          <p className="text-slate-500 text-sm">
            <span className="font-mono bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded text-xs">{employee?.employee_code}</span>
            {' '}— {employee?.full_name}
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <form onSubmit={handleSubmit(onSubmit, onError)} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Employee Code (read-only) */}
            <div>
              <label className={labelClass}>Employee Code</label>
              <div className="w-full px-3 py-2 border border-slate-100 dark:border-slate-700 rounded-lg text-sm bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-mono">
                {employee?.employee_code}
              </div>
              <p className="text-xs text-slate-400 mt-1">Auto-generated, cannot be changed</p>
            </div>

            {/* Category */}
            <div>
              <label className={labelClass}>
                Category <span className="text-red-500">*</span>
              </label>
              <select
                {...register('category')}
                className={inputClass}
              >
                {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              {errors.category && (
                <p className="text-xs text-red-500 mt-1">{errors.category.message}</p>
              )}
            </div>

            {/* Full Name */}
            <div>
              <label className={labelClass}>Full Name *</label>
              <input {...register('full_name')} className={inputClass} />
              {errors.full_name && <p className="text-xs text-red-500 mt-1">{errors.full_name.message}</p>}
            </div>

            {/* Mobile */}
            <div>
              <label className={labelClass}>Mobile Number</label>
              <input {...register('mobile_number')} maxLength={10} className={inputClass} />
              {errors.mobile_number && <p className="text-xs text-red-500 mt-1">{errors.mobile_number.message}</p>}
            </div>

            {/* Joining Date */}
            <div>
              <label className={labelClass}>Joining Date</label>
              <input {...register('joining_date')} type="date" className={inputClass} />
            </div>

            {/* Rate per Attendance */}
            <div>
              <label className={labelClass}>Rate per Attendance (₹) *</label>
              <input {...register('rate_per_attendance', { valueAsNumber: true })} type="number" min={0} step={0.01} className={inputClass} />
              {errors.rate_per_attendance && <p className="text-xs text-red-500 mt-1">{errors.rate_per_attendance.message}</p>}
            </div>

            {/* Machines Handled (only for TFO and Operator) */}
            {(selectedCategory === 'tfo' || selectedCategory === 'operator') && (
              <div>
                <label className={labelClass}>Machines Handled</label>
                <input
                  {...register('machines_handled', { valueAsNumber: true })}
                  type="number"
                  min={0}
                  placeholder="2"
                  className={inputClass}
                />
                {errors.machines_handled && <p className="text-xs text-red-500 mt-1">{errors.machines_handled.message}</p>}
              </div>
            )}

            {/* Status */}
            <div>
              <label className={labelClass}>Status</label>
              <select {...register('status')} className={inputClass}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            {/* Factory (Super Admin only) */}
            {isSuperAdmin && (
              <div>
                <label className={labelClass}>
                  Factory <span className="text-red-500">*</span>
                </label>
                <select
                  {...register('factory_id')}
                  className={`${inputClass} font-medium`}
                >
                  <option value="">Select Factory</option>
                  {factories.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.factory_name}
                    </option>
                  ))}
                </select>
                {errors.factory_id && (
                  <p className="text-xs text-red-500 mt-1">{errors.factory_id.message}</p>
                )}
              </div>
            )}
          </div>

          {/* Address */}
          <div>
            <label className={labelClass}>Address</label>
            <textarea {...register('address')} rows={3} className={`${inputClass} resize-none`} />
          </div>

          {/* Submit */}
          <div className="flex items-center gap-3 pt-2">
            <button type="submit" disabled={loading} className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-lg transition shadow-sm disabled:opacity-60">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Changes
            </button>
            <Link href={`/employees/${id}`} className="px-4 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-sm rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition">
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
