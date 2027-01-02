'use client';

import { useEffect, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useActiveFactory } from '@/hooks/useActiveFactory';
import type { Employee, EmployeeCategory } from '@/types';

const CATEGORY_PREFIX: Record<EmployeeCategory, string> = {
  tfo: 'TFO',
  operator: 'OP',
  supervisor: 'SUP',
  master: 'MST',
  helper: 'HLP',
};

export function useEmployees(includeInactive = false) {
  const supabase = createClient();
  const { activeFactoryId, loading: factoryLoading } = useActiveFactory();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchEmployees = useCallback(async () => {
    if (factoryLoading) return;
    if (!activeFactoryId) {
      setEmployees([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    let query = supabase
      .from('employees')
      .select('*')
      .eq('factory_id', activeFactoryId)
      .order('full_name', { ascending: true });

    if (!includeInactive) {
      query = query.eq('status', 'active');
    }

    const { data, error: err } = await query;
    if (err) {
      setError(err.message);
    } else {
      setEmployees(data as Employee[]);
    }
    setLoading(false);
  }, [supabase, includeInactive, activeFactoryId, factoryLoading]);

  useEffect(() => {
    fetchEmployees();
  }, [fetchEmployees]);

  const generateCategoryCode = async (category: EmployeeCategory, factoryId: string): Promise<string> => {
    const prefix = CATEGORY_PREFIX[category];
    
    // Get all employee codes with this prefix for this factory
    const { data } = await supabase
      .from('employees')
      .select('employee_code')
      .eq('factory_id', factoryId)
      .like('employee_code', `${prefix}%`);

    let maxNum = 0;
    if (data && data.length > 0) {
      for (const emp of data) {
        const numPart = emp.employee_code.replace(prefix, '');
        const num = parseInt(numPart, 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    }

    return `${prefix}${maxNum + 1}`;
  };

  const addEmployee = async (payload: Omit<Employee, 'id' | 'created_at' | 'factory_id' | 'employee_code'> & { factory_id?: string }) => {
    if (!activeFactoryId) throw new Error('No active factory selected');
    const factoryId = payload.factory_id || activeFactoryId;
    
    // Auto-generate employee code based on category
    const employeeCode = await generateCategoryCode(payload.category, factoryId);

    const { data, error: err } = await supabase
      .from('employees')
      .insert({
        ...payload,
        employee_code: employeeCode,
        factory_id: factoryId,
      })
      .select()
      .single();
    if (err) throw new Error(err.message);
    await fetchEmployees();
    return data as Employee;
  };

  const updateEmployee = async (id: string, payload: Partial<Employee>) => {
    const { error: err } = await supabase
      .from('employees')
      .update(payload)
      .eq('id', id);
    if (err) throw new Error(err.message);
    await fetchEmployees();
  };

  // "Delete" moves the employee and their full history (attendance,
  // advances, salary) to the Archive, where it is kept for 3 months.
  const deleteEmployee = async (id: string) => {
    const { error: err } = await supabase.rpc('archive_employee', { p_employee_id: id });
    if (err) throw new Error(err.message);
    await fetchEmployees();
  };

  return {
    employees,
    loading,
    error,
    refetch: fetchEmployees,
    addEmployee,
    updateEmployee,
    deleteEmployee,
  };
}
