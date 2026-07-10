-- ============================================================
-- Factory ERP System — Production Data Reset
-- Run this in your Supabase SQL Editor to clean all test data
-- ============================================================

-- This script will delete all employees.
-- Because of the "ON DELETE CASCADE" rules in the database schema, 
-- deleting employees will automatically delete all related data including:
-- 1. Attendance records
-- 2. Advance payments
-- 3. Salary reports

-- Start a transaction
BEGIN;

-- Delete all employees (and cascading data)
DELETE FROM public.employees;

-- We DO NOT delete factories or admins, ensuring the super admin and admin
-- configurations remain intact for real-life use.

COMMIT;

-- Note: After running this, the system will have 0 employees, 0 attendance records,
-- 0 advance payments, and 0 salary reports, but your factory and admin users will still be there.
