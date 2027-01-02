-- ============================================================
-- Migration: Add Employee Categories & Machines Handled
-- Run this in your Supabase SQL Editor
-- ============================================================

-- 1. Add category column with check constraint
ALTER TABLE public.employees 
  ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'helper';

-- Add check constraint (skip if exists)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'employees_category_check'
  ) THEN
    ALTER TABLE public.employees 
      ADD CONSTRAINT employees_category_check 
      CHECK (category IN ('tfo', 'operator', 'supervisor', 'master', 'helper'));
  END IF;
END $$;

-- 2. Add machines_handled column
ALTER TABLE public.employees 
  ADD COLUMN IF NOT EXISTS machines_handled INTEGER DEFAULT 0;
