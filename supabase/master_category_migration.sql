-- ============================================================
-- Migration: Add 'master' employee category
-- Run this in your Supabase SQL Editor (after category_migration.sql)
-- ============================================================

ALTER TABLE public.employees
  DROP CONSTRAINT IF EXISTS employees_category_check;

ALTER TABLE public.employees
  ADD CONSTRAINT employees_category_check
  CHECK (category IN ('tfo', 'operator', 'supervisor', 'master', 'helper'));
