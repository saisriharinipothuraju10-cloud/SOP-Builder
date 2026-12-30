/*
# SOP Builder for Teams Productivity - core schema

1. New Tables
- `departments` — organization departments (name, description).
- `profiles` — one row per application user, linked 1:1 to auth.users.
  Holds full_name, role ('admin' | 'manager' | 'employee'), department_id,
  job_title, created_at. Role is stored in raw_app_meta_data on the auth user
  AND mirrored here for display.
- `sops` — the SOP document master record: title, summary, content (rich text
  HTML), category, department_id, status ('draft' | 'pending' | 'approved' |
  'rejected' | 'changes_requested'), current_version, created_by, created_at,
  updated_at.
- `sop_versions` — immutable snapshot of every published change to an SOP:
  version_number, title, content, change_description, created_by, created_at.
- `approval_requests` — a review request tied to an SOP: requested_by,
  reviewer_id (a manager/admin), status ('pending' | 'approved' | 'rejected' |
  'changes_requested'), decision_note, decided_at.
- `comments` — threaded collaboration feedback on an SOP: body, author,
  created_at.
- `notifications` — in-app alerts per user: title, body, type, is_read,
  link_sop_id.
- `activity_logs` — audit trail of every action: action, actor, sop_id,
  detail, created_at.

2. Security
- RLS enabled on every table.
- All authenticated members of the organization share the SOP data (it is a
  centralized company platform), so row visibility is granted to all
  authenticated users; who may DO what (create/approve/manage users) is
  enforced by helper functions that read the caller's role from JWT
  app_metadata (user-immutable), e.g. `is_admin()`, `is_manager_or_admin()`.
- Grants: SELECT/INSERT/UPDATE/DELETE to authenticated on the tables the app
  writes; profiles and activity_logs are read-mostly (profiles UPDATE limited
  to own row + admin).
- service_role granted full access for background jobs.

3. Important Notes
- No destructive operations. Idempotent via IF NOT EXISTS / DROP POLICY first.
- role_checked_access helper functions use SECURITY DEFINER to read
  auth.jwt() app_metadata.
*/

-- ===== Helper functions =====
CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT COALESCE(
    current_setting('request.jwt.claims', true)::jsonb -> 'app_metadata' ->> 'role',
    auth.jwt() -> 'app_metadata' ->> 'role'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT public.current_app_role() = 'admin';
$$;

CREATE OR REPLACE FUNCTION public.is_manager_or_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT public.current_app_role() IN ('admin', 'manager');
$$;

REVOKE EXECUTE ON FUNCTION public.current_app_role() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_manager_or_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_manager_or_admin() TO authenticated;

-- ===== Departments =====
CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

-- ===== Profiles =====
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL,
  role text NOT NULL DEFAULT 'employee' CHECK (role IN ('admin', 'manager', 'employee')),
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  job_title text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- ===== SOPs =====
CREATE TABLE IF NOT EXISTS public.sops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  content text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'General',
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'approved', 'rejected', 'changes_requested')),
  current_version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sops ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_sops_status ON public.sops(status);
CREATE INDEX IF NOT EXISTS idx_sops_department ON public.sops(department_id);
CREATE INDEX IF NOT EXISTS idx_sops_created_by ON public.sops(created_by);
CREATE INDEX IF NOT EXISTS idx_sops_category ON public.sops(category);

-- ===== SOP versions =====
CREATE TABLE IF NOT EXISTS public.sop_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sop_id uuid NOT NULL REFERENCES public.sops(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  change_description text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sop_id, version_number)
);

ALTER TABLE public.sop_versions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_sop_versions_sop ON public.sop_versions(sop_id);

-- ===== Approval requests =====
CREATE TABLE IF NOT EXISTS public.approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sop_id uuid NOT NULL REFERENCES public.sops(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'changes_requested')),
  decision_note text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.approval_requests ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_approval_requests_sop ON public.approval_requests(sop_id);
CREATE INDEX IF NOT EXISTS idx_approval_requests_reviewer ON public.approval_requests(reviewer_id);

-- ===== Comments =====
CREATE TABLE IF NOT EXISTS public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sop_id uuid NOT NULL REFERENCES public.sops(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_comments_sop ON public.comments(sop_id);

-- ===== Notifications =====
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  type text NOT NULL DEFAULT 'info' CHECK (type IN ('info', 'success', 'warning', 'error')),
  is_read boolean NOT NULL DEFAULT false,
  link_sop_id uuid REFERENCES public.sops(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id);

-- ===== Activity logs =====
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  sop_id uuid REFERENCES public.sops(id) ON DELETE SET NULL,
  detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON public.activity_logs(created_at DESC);

-- ===== RLS policies =====
-- All authenticated members share centralized company SOP data for reading;
-- writes are guarded by role helpers reading immutable JWT app metadata.

-- departments: everyone authenticated reads; admin manages
DROP POLICY IF EXISTS "Authenticated can read departments" ON public.departments;
CREATE POLICY "Authenticated can read departments" ON public.departments
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage departments" ON public.departments;
CREATE POLICY "Admins manage departments" ON public.departments
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins update departments" ON public.departments;
CREATE POLICY "Admins update departments" ON public.departments
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins delete departments" ON public.departments;
CREATE POLICY "Admins delete departments" ON public.departments
  FOR DELETE TO authenticated USING (public.is_admin());

-- profiles: every authenticated member can read the directory; users update
-- only their own row (or admin any)
DROP POLICY IF EXISTS "Authenticated can read profiles" ON public.profiles;
CREATE POLICY "Authenticated can read profiles" ON public.profiles
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (auth.uid() = id OR public.is_admin());

-- sops: all authenticated read; employees create own; creator/admin/manager update
DROP POLICY IF EXISTS "Authenticated can read sops" ON public.sops;
CREATE POLICY "Authenticated can read sops" ON public.sops
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can create sops" ON public.sops;
CREATE POLICY "Authenticated can create sops" ON public.sops
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);

DROP POLICY IF EXISTS "Owner or managers can update sops" ON public.sops;
CREATE POLICY "Owner or managers can update sops" ON public.sops
  FOR UPDATE TO authenticated
  USING (auth.uid() = created_by OR public.is_manager_or_admin())
  WITH CHECK (auth.uid() = created_by OR public.is_manager_or_admin());

DROP POLICY IF EXISTS "Owner or admin can delete sops" ON public.sops;
CREATE POLICY "Owner or admin can delete sops" ON public.sops
  FOR DELETE TO authenticated
  USING (auth.uid() = created_by OR public.is_admin());

-- sop_versions: all authenticated read; creator/managers insert; admin delete
DROP POLICY IF EXISTS "Authenticated can read sop versions" ON public.sop_versions;
CREATE POLICY "Authenticated can read sop versions" ON public.sop_versions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can create sop versions" ON public.sop_versions;
CREATE POLICY "Authenticated can create sop versions" ON public.sop_versions
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.sops WHERE sops.id = sop_id)
    AND (auth.uid() = created_by OR public.is_manager_or_admin())
  );

-- approval_requests: all authenticated read; employees request; managers decide
DROP POLICY IF EXISTS "Authenticated can read approval requests" ON public.approval_requests;
CREATE POLICY "Authenticated can read approval requests" ON public.approval_requests
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can create approval requests" ON public.approval_requests;
CREATE POLICY "Authenticated can create approval requests" ON public.approval_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.sops WHERE sops.id = sop_id)
    AND (auth.uid() = requested_by OR public.is_manager_or_admin())
  );

DROP POLICY IF EXISTS "Reviewers can update approval requests" ON public.approval_requests;
CREATE POLICY "Reviewers can update approval requests" ON public.approval_requests
  FOR UPDATE TO authenticated
  USING (public.is_manager_or_admin())
  WITH CHECK (public.is_manager_or_admin());

-- comments: all authenticated read; any authenticated member posts on a
-- visible SOP; author or admin can delete own
DROP POLICY IF EXISTS "Authenticated can read comments" ON public.comments;
CREATE POLICY "Authenticated can read comments" ON public.comments
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can create comments" ON public.comments;
CREATE POLICY "Authenticated can create comments" ON public.comments
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = author_id
    AND EXISTS (SELECT 1 FROM public.sops WHERE sops.id = sop_id)
  );

DROP POLICY IF EXISTS "Author or admin can delete comments" ON public.comments;
CREATE POLICY "Author or admin can delete comments" ON public.comments
  FOR DELETE TO authenticated
  USING (auth.uid() = author_id OR public.is_admin());

-- notifications: strictly per-user
DROP POLICY IF EXISTS "Users can read own notifications" ON public.notifications;
CREATE POLICY "Users can read own notifications" ON public.notifications
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own notifications" ON public.notifications;
CREATE POLICY "Users can insert own notifications" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
CREATE POLICY "Users can update own notifications" ON public.notifications
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own notifications" ON public.notifications;
CREATE POLICY "Users can delete own notifications" ON public.notifications
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- activity_logs: everyone reads; insert by any authenticated (audit trail is
-- append-only; admin can prune)
DROP POLICY IF EXISTS "Authenticated can read activity logs" ON public.activity_logs;
CREATE POLICY "Authenticated can read activity logs" ON public.activity_logs
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can create activity logs" ON public.activity_logs;
CREATE POLICY "Authenticated can create activity logs" ON public.activity_logs
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Admin can delete activity logs" ON public.activity_logs;
CREATE POLICY "Admin can delete activity logs" ON public.activity_logs
  FOR DELETE TO authenticated USING (public.is_admin());

-- ===== Grants =====
GRANT SELECT, INSERT, UPDATE, DELETE ON public.departments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sops TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.sop_versions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.approval_requests TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.comments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.activity_logs TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.departments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sops TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sop_versions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.approval_requests TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.comments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_logs TO service_role;