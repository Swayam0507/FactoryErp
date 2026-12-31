-- ============================================================
-- Migration: Server-side device lock, WhatsApp token protection,
--            and Employee Archive (kept for 3 months)
--
-- Run this ONCE in Supabase → SQL Editor → New query → Run.
-- Safe to run again (everything is IF NOT EXISTS / OR REPLACE).
-- ============================================================

-- ------------------------------------------------------------
-- PART 1: SERVER-SIDE DEVICE LOCK
-- ------------------------------------------------------------
-- Trusted devices. The browser keeps a random secret in an httpOnly
-- cookie; only its SHA-256 hash is stored here. No client policies:
-- only the server (service role) can read or write this table.
CREATE TABLE IF NOT EXISTS public.trusted_devices (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash    TEXT NOT NULL UNIQUE,
  device_name   TEXT NOT NULL DEFAULT 'Unknown device',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_trusted_devices_user ON public.trusted_devices(user_id);
ALTER TABLE public.trusted_devices ENABLE ROW LEVEL SECURITY;

-- Login sessions that passed the server's device / OTP check.
-- The session_id comes from the Supabase JWT ("session_id" claim).
CREATE TABLE IF NOT EXISTS public.verified_sessions (
  session_id    UUID PRIMARY KEY,
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id     UUID NOT NULL REFERENCES public.trusted_devices(id) ON DELETE CASCADE,
  verified_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_verified_sessions_user ON public.verified_sessions(user_id);
ALTER TABLE public.verified_sessions ENABLE ROW LEVEL SECURITY;

-- True only when the current JWT's session was verified by the server.
CREATE OR REPLACE FUNCTION public.is_session_verified()
RETURNS BOOLEAN
LANGUAGE SQL SECURITY DEFINER STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.verified_sessions vs
    WHERE vs.user_id = auth.uid()
      AND vs.session_id::text = COALESCE(auth.jwt() ->> 'session_id', '')
  );
$$;

-- Every RLS policy uses these two helpers. They now return NULL for a
-- session that skipped the device check, so such a session sees no data.
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE SQL SECURITY DEFINER STABLE
SET search_path = public
AS $$
  SELECT role FROM public.admins
  WHERE id = auth.uid() AND public.is_session_verified();
$$;

CREATE OR REPLACE FUNCTION public.get_my_factory_id()
RETURNS UUID
LANGUAGE SQL SECURITY DEFINER STABLE
SET search_path = public
AS $$
  SELECT factory_id FROM public.admins
  WHERE id = auth.uid() AND public.is_session_verified();
$$;

-- Old device lists lived in user_metadata, which users can edit
-- themselves. Clear them; devices are re-registered with OTP once.
DO $$
BEGIN
  UPDATE auth.users
  SET raw_user_meta_data = raw_user_meta_data - 'device_ids' - 'device_info'
  WHERE raw_user_meta_data ? 'device_ids' OR raw_user_meta_data ? 'device_info';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not clear old device metadata (%). It is no longer used, so this is fine.', SQLERRM;
END $$;


-- ------------------------------------------------------------
-- PART 2: WHATSAPP TOKEN — hidden from all browser users
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.factory_secrets (
  factory_id      UUID PRIMARY KEY REFERENCES public.factories(id) ON DELETE CASCADE,
  whatsapp_token  TEXT NOT NULL DEFAULT '',
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- RLS on with no policies = no browser user (not even super_admin) can
-- read it. Only the server API (service role) reads it to send messages.
ALTER TABLE public.factory_secrets ENABLE ROW LEVEL SECURITY;

-- Move existing tokens out of factories, then drop the column.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'factories' AND column_name = 'whatsapp_token'
  ) THEN
    INSERT INTO public.factory_secrets (factory_id, whatsapp_token)
    SELECT id, whatsapp_token FROM public.factories
    WHERE COALESCE(whatsapp_token, '') <> ''
    ON CONFLICT (factory_id) DO UPDATE SET whatsapp_token = EXCLUDED.whatsapp_token, updated_at = NOW();

    ALTER TABLE public.factories DROP COLUMN whatsapp_token;
  END IF;
END $$;


-- ------------------------------------------------------------
-- PART 3: EMPLOYEE ARCHIVE (kept 3 months, then auto-deleted)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_archive (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id      UUID NOT NULL,
  factory_id       UUID,
  employee_code    TEXT NOT NULL,
  full_name        TEXT NOT NULL,
  employee         JSONB NOT NULL,
  attendance       JSONB NOT NULL DEFAULT '[]'::jsonb,
  advance_payments JSONB NOT NULL DEFAULT '[]'::jsonb,
  salary_reports   JSONB NOT NULL DEFAULT '[]'::jsonb,
  deleted_by       UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  purge_after      TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '3 months')
);
CREATE INDEX IF NOT EXISTS idx_employee_archive_factory ON public.employee_archive(factory_id);
CREATE INDEX IF NOT EXISTS idx_employee_archive_purge ON public.employee_archive(purge_after);
ALTER TABLE public.employee_archive ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "employee_archive_select_super" ON public.employee_archive;
CREATE POLICY "employee_archive_select_super" ON public.employee_archive
  FOR SELECT USING (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "employee_archive_delete_super" ON public.employee_archive;
CREATE POLICY "employee_archive_delete_super" ON public.employee_archive
  FOR DELETE USING (public.get_my_role() = 'super_admin');

-- Move an employee + full history into the archive, then delete.
CREATE OR REPLACE FUNCTION public.archive_employee(p_employee_id UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_emp public.employees;
  v_archive_id UUID;
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin can delete employees';
  END IF;

  SELECT * INTO v_emp FROM public.employees WHERE id = p_employee_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee not found';
  END IF;

  INSERT INTO public.employee_archive (
    employee_id, factory_id, employee_code, full_name, employee,
    attendance, advance_payments, salary_reports, deleted_by
  ) VALUES (
    v_emp.id, v_emp.factory_id, v_emp.employee_code, v_emp.full_name, to_jsonb(v_emp),
    COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.attendance_date) FROM public.attendance a WHERE a.employee_id = v_emp.id), '[]'::jsonb),
    COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.payment_date) FROM public.advance_payments p WHERE p.employee_id = v_emp.id), '[]'::jsonb),
    COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.year, s.month) FROM public.salary_reports s WHERE s.employee_id = v_emp.id), '[]'::jsonb),
    auth.uid()
  )
  RETURNING id INTO v_archive_id;

  -- Cascades to attendance, advance_payments and salary_reports.
  DELETE FROM public.employees WHERE id = v_emp.id;

  RETURN v_archive_id;
END;
$$;

-- Put an archived employee and all their history back.
CREATE OR REPLACE FUNCTION public.restore_employee(p_archive_id UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_arc public.employee_archive;
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin can restore employees';
  END IF;

  SELECT * INTO v_arc FROM public.employee_archive WHERE id = p_archive_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Archive entry not found';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.factories WHERE id = v_arc.factory_id) THEN
    RAISE EXCEPTION 'The factory of this employee no longer exists';
  END IF;

  IF EXISTS (SELECT 1 FROM public.employees WHERE id = v_arc.employee_id OR employee_code = v_arc.employee_code) THEN
    RAISE EXCEPTION 'Employee code % is already used by another employee', v_arc.employee_code;
  END IF;

  INSERT INTO public.employees
    SELECT * FROM jsonb_populate_record(NULL::public.employees, v_arc.employee);
  INSERT INTO public.attendance
    SELECT * FROM jsonb_populate_recordset(NULL::public.attendance, v_arc.attendance);
  INSERT INTO public.advance_payments
    SELECT * FROM jsonb_populate_recordset(NULL::public.advance_payments, v_arc.advance_payments);
  INSERT INTO public.salary_reports
    SELECT * FROM jsonb_populate_recordset(NULL::public.salary_reports, v_arc.salary_reports);

  DELETE FROM public.employee_archive WHERE id = p_archive_id;
  RETURN v_arc.employee_id;
END;
$$;

-- Daily clean-up: archive older than 3 months, and stale login sessions.
CREATE OR REPLACE FUNCTION public.purge_expired_data()
RETURNS VOID
LANGUAGE SQL SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.employee_archive WHERE purge_after < NOW();
  DELETE FROM public.verified_sessions WHERE last_seen_at < NOW() - INTERVAL '30 days';
$$;

REVOKE ALL ON FUNCTION public.archive_employee(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.restore_employee(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.purge_expired_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_employee(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_employee(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_data() TO authenticated;

-- Schedule the clean-up every night (03:00 IST = 21:30 UTC) with pg_cron.
-- If pg_cron is not available this only prints a notice; the Archive
-- page also runs the clean-up whenever a Super Admin opens it.
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'purge-expired-data';
  PERFORM cron.schedule('purge-expired-data', '30 21 * * *', 'SELECT public.purge_expired_data()');
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron not scheduled (%). Enable it in Database → Extensions and run this block again.', SQLERRM;
END $$;
