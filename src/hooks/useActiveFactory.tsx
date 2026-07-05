'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import type { Factory } from '@/types';

interface FactoryContextType {
  activeFactoryId: string | null;
  activeFactory: Factory | null;
  factories: Factory[];
  loading: boolean;
  setActiveFactoryId: (id: string) => void;
  refreshFactories: () => Promise<void>;
}

const FactoryContext = createContext<FactoryContextType | undefined>(undefined);

export function FactoryProvider({ children }: { children: React.ReactNode }) {
  // Stable supabase client — same pattern as useAuth to prevent infinite re-renders
  const supabaseRef = useRef(createClient());
  const supabase = supabaseRef.current;

  const { admin, role, loading: authLoading } = useAuth();
  const [factories, setFactories] = useState<Factory[]>([]);
  const [activeFactoryId, setActiveFactoryIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchFactories = useCallback(async () => {
    if (authLoading) return;
    setLoading(true);
    try {
      if (role === 'super_admin') {
        const { data, error } = await supabase
          .from('factories')
          .select('*')
          .order('factory_name', { ascending: true });
        
        if (error) throw error;
        setFactories(data || []);

        // Resolve active factory
        if (data && data.length > 0) {
          const savedId = localStorage.getItem('active_factory_id');
          const exists = data.find((f) => f.id === savedId);
          if (exists) {
            setActiveFactoryIdState(savedId);
          } else {
            setActiveFactoryIdState(data[0].id);
            localStorage.setItem('active_factory_id', data[0].id);
          }
        } else {
          setActiveFactoryIdState(null);
        }
      } else if (admin?.factory_id) {
        // Standard admin or viewer restricted to their assigned factory
        const { data, error } = await supabase
          .from('factories')
          .select('*')
          .eq('id', admin.factory_id)
          .single();

        if (error) throw error;
        setFactories(data ? [data] : []);
        setActiveFactoryIdState(admin.factory_id);
      } else {
        setFactories([]);
        setActiveFactoryIdState(null);
      }
    } catch (err) {
      console.error('[useActiveFactory] Error fetching factories:', err);
    } finally {
      setLoading(false);
    }
  // supabase is now a stable ref — excluded from deps to prevent infinite loop
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin, role, authLoading]);

  useEffect(() => {
    fetchFactories();
  }, [fetchFactories]);

  const setActiveFactoryId = useCallback((id: string) => {
    if (role === 'super_admin') {
      const exists = factories.find((f) => f.id === id);
      if (exists) {
        setActiveFactoryIdState(id);
        localStorage.setItem('active_factory_id', id);
      }
    }
  }, [role, factories]);

  const activeFactory = factories.find((f) => f.id === activeFactoryId) || null;

  return (
    <FactoryContext.Provider
      value={{
        activeFactoryId,
        activeFactory,
        factories,
        loading: loading || authLoading,
        setActiveFactoryId,
        refreshFactories: fetchFactories,
      }}
    >
      {children}
    </FactoryContext.Provider>
  );
}

export function useActiveFactory() {
  const context = useContext(FactoryContext);
  if (context === undefined) {
    throw new Error('useActiveFactory must be used within a FactoryProvider');
  }
  return context;
}
