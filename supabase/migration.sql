-- ============================================================
-- Migration: Support Multiple Factories
-- Run this in your Supabase SQL Editor
-- ============================================================

-- 1. Create the new factories table (replaces factory_settings singleton)
CREATE TABLE IF NOT EXISTS public.factories (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  factory_name        TEXT NOT NULL,
  factory_address     TEXT DEFAULT '',
  logo_url            TEXT DEFAULT '',
  whatsapp_phone_id   TEXT DEFAULT '',
  whatsapp_token      TEXT DEFAULT '',
  whatsapp_enabled    BOOLEAN DEFAULT FALSE,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Insert a default factory (safe even if factory_settings never existed)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'factory_settings') THEN
    -- 2. Insert a default factory
    INSERT INTO public.factories (id, factory_name, factory_address)
    VALUES ('d0000000-0000-0000-0000-000000000001'::UUID, 'Default Factory', '')
    ON CONFLICT (id) DO NOTHING;
    DROP TABLE IF EXISTS public.factory_settings;
  ELSE
    -- No old table exists, just create a default factory
    INSERT INTO public.factories (id, factory_name, factory_address)
    VALUES ('d0000000-0000-0000-0000-000000000001'::UUID, 'Default Factory', '')
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

-- 4. Add factory_id to employees table
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS factory_id UUID REFERENCES public.factories(id) ON DELETE CASCADE;

-- Update existing employees to point to the default factory
UPDATE public.employees SET factory_id = 'd0000000-0000-0000-0000-000000000001'::UUID WHERE factory_id IS NULL;

-- Make factory_id NOT NULL
ALTER TABLE public.employees ALTER COLUMN factory_id SET NOT NULL;

-- Create index on employees factory_id
CREATE INDEX IF NOT EXISTS idx_employees_factory_id ON public.employees(factory_id);

-- 5. Add factory_id to admins table
ALTER TABLE public.admins ADD COLUMN IF NOT EXISTS factory_id UUID REFERENCES public.factories(id) ON DELETE SET NULL;

-- Update existing standard admins and viewers to point to the default factory
UPDATE public.admins SET factory_id = 'd0000000-0000-0000-0000-000000000001'::UUID 
WHERE role IN ('admin', 'viewer') AND factory_id IS NULL;

-- 6. Helper function to get the current user's factory ID
CREATE OR REPLACE FUNCTION public.get_my_factory_id()
RETURNS UUID AS $$
  SELECT factory_id FROM public.admins WHERE id = auth.uid();
$$ LANGUAGE SQL SECURITY DEFINER STABLE;

-- 7. Update Row-Level Security (RLS) policies

-- ---- employees table policies ----
DROP POLICY IF EXISTS "employees_select_all_auth" ON public.employees;
DROP POLICY IF EXISTS "employees_insert_admin" ON public.employees;
DROP POLICY IF EXISTS "employees_update_admin" ON public.employees;
DROP POLICY IF EXISTS "employees_delete_super" ON public.employees;

CREATE POLICY "employees_select_all_auth" ON public.employees
  FOR SELECT USING (
    public.get_my_role() = 'super_admin' 
    OR factory_id = public.get_my_factory_id()
  );

CREATE POLICY "employees_insert_admin" ON public.employees
  FOR INSERT WITH CHECK (
    public.get_my_role() = 'super_admin'
    OR (public.get_my_role() = 'admin' AND factory_id = public.get_my_factory_id())
  );

CREATE POLICY "employees_update_admin" ON public.employees
  FOR UPDATE USING (
    public.get_my_role() = 'super_admin'
    OR (public.get_my_role() = 'admin' AND factory_id = public.get_my_factory_id())
  );

CREATE POLICY "employees_delete_super" ON public.employees
  FOR DELETE USING (public.get_my_role() = 'super_admin');


-- ---- attendance table policies ----
DROP POLICY IF EXISTS "attendance_select_all_auth" ON public.attendance;
DROP POLICY IF EXISTS "attendance_insert_admin" ON public.attendance;
DROP POLICY IF EXISTS "attendance_update_admin" ON public.attendance;
DROP POLICY IF EXISTS "attendance_delete_admin" ON public.attendance;

CREATE POLICY "attendance_select_all_auth" ON public.attendance
  FOR SELECT USING (
    public.get_my_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.employees e 
      WHERE e.id = employee_id AND e.factory_id = public.get_my_factory_id()
    )
  );

CREATE POLICY "attendance_insert_admin" ON public.attendance
  FOR INSERT WITH CHECK (
    public.get_my_role() = 'super_admin'
    OR (
      public.get_my_role() = 'admin' 
      AND EXISTS (
        SELECT 1 FROM public.employees e 
        WHERE e.id = employee_id AND e.factory_id = public.get_my_factory_id()
      )
    )
  );

CREATE POLICY "attendance_update_admin" ON public.attendance
  FOR UPDATE USING (
    public.get_my_role() = 'super_admin'
    OR (
      public.get_my_role() = 'admin' 
      AND EXISTS (
        SELECT 1 FROM public.employees e 
        WHERE e.id = employee_id AND e.factory_id = public.get_my_factory_id()
      )
    )
  );

CREATE POLICY "attendance_delete_admin" ON public.attendance
  FOR DELETE USING (
    public.get_my_role() = 'super_admin'
    OR (
      public.get_my_role() = 'admin' 
      AND EXISTS (
        SELECT 1 FROM public.employees e 
        WHERE e.id = employee_id AND e.factory_id = public.get_my_factory_id()
      )
    )
  );


-- ---- advance_payments table policies ----
DROP POLICY IF EXISTS "advances_select_super" ON public.advance_payments;
DROP POLICY IF EXISTS "advances_insert_super" ON public.advance_payments;
DROP POLICY IF EXISTS "advances_update_super" ON public.advance_payments;
DROP POLICY IF EXISTS "advances_delete_super" ON public.advance_payments;

CREATE POLICY "advances_select_super" ON public.advance_payments
  FOR SELECT USING (
    public.get_my_role() = 'super_admin'
    OR (
      public.get_my_role() = 'viewer' 
      AND EXISTS (
        SELECT 1 FROM public.employees e 
        WHERE e.id = employee_id AND e.factory_id = public.get_my_factory_id()
      )
    )
  );

CREATE POLICY "advances_insert_super" ON public.advance_payments
  FOR INSERT WITH CHECK (public.get_my_role() = 'super_admin');

CREATE POLICY "advances_update_super" ON public.advance_payments
  FOR UPDATE USING (public.get_my_role() = 'super_admin');

CREATE POLICY "advances_delete_super" ON public.advance_payments
  FOR DELETE USING (public.get_my_role() = 'super_admin');


-- ---- salary_reports table policies ----
DROP POLICY IF EXISTS "salary_select_super" ON public.salary_reports;
DROP POLICY IF EXISTS "salary_insert_super" ON public.salary_reports;
DROP POLICY IF EXISTS "salary_update_super" ON public.salary_reports;
DROP POLICY IF EXISTS "salary_delete_super" ON public.salary_reports;

CREATE POLICY "salary_select_super" ON public.salary_reports
  FOR SELECT USING (
    public.get_my_role() = 'super_admin'
    OR (
      public.get_my_role() = 'viewer' 
      AND EXISTS (
        SELECT 1 FROM public.employees e 
        WHERE e.id = employee_id AND e.factory_id = public.get_my_factory_id()
      )
    )
  );

CREATE POLICY "salary_insert_super" ON public.salary_reports
  FOR INSERT WITH CHECK (public.get_my_role() = 'super_admin');

CREATE POLICY "salary_update_super" ON public.salary_reports
  FOR UPDATE USING (public.get_my_role() = 'super_admin');

CREATE POLICY "salary_delete_super" ON public.salary_reports
  FOR DELETE USING (public.get_my_role() = 'super_admin');


-- ---- factories table policies ----
ALTER TABLE public.factories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "factories_select_all_auth" ON public.factories;
DROP POLICY IF EXISTS "factories_insert_super" ON public.factories;
DROP POLICY IF EXISTS "factories_update_super" ON public.factories;
DROP POLICY IF EXISTS "factories_delete_super" ON public.factories;

CREATE POLICY "factories_select_all_auth" ON public.factories
  FOR SELECT USING (
    public.get_my_role() = 'super_admin'
    OR id = public.get_my_factory_id()
  );

CREATE POLICY "factories_insert_super" ON public.factories
  FOR INSERT WITH CHECK (public.get_my_role() = 'super_admin');

CREATE POLICY "factories_update_super" ON public.factories
  FOR UPDATE USING (
    public.get_my_role() = 'super_admin'
    OR (public.get_my_role() = 'admin' AND id = public.get_my_factory_id())
  );

CREATE POLICY "factories_delete_super" ON public.factories
  FOR DELETE USING (public.get_my_role() = 'super_admin');


-- ---- storage bucket policies updates ----
DROP POLICY IF EXISTS "factory_assets_admin_upload" ON storage.objects;
DROP POLICY IF EXISTS "factory_assets_admin_delete" ON storage.objects;

CREATE POLICY "factory_assets_admin_upload" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'factory-assets'
    AND auth.role() = 'authenticated'
    AND (
      public.get_my_role() = 'super_admin'
    )
  );

CREATE POLICY "factory_assets_admin_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'factory-assets'
    AND public.get_my_role() = 'super_admin'
  );
