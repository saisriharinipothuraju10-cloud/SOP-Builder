/*
# Tighten SECURITY DEFINER function access and activity log policy

1. Security fixes (from database security advisor findings)
- `handle_new_user()`: this function must ONLY fire from the auth-system
  trigger, never be called through the web API. Revoked EXECUTE from PUBLIC,
  anon, and authenticated. Postgres function defaults grant EXECUTE to
  PUBLIC, so an explicit revoke chain is required.
- `current_app_role()`, `is_admin()`, `is_manager_or_admin()`: these are
  only used inside RLS policies, never called by the app. Revoked EXECUTE
  from PUBLIC, anon, and authenticated.
- `activity_logs` INSERT policy: it used WITH CHECK (true), which lets any
  signed-in user write arbitrary audit entries impersonating anyone. The
  policy now requires the actor to be the signed-in user.

2. Tables changed
- `activity_logs`: replaced the INSERT policy with a stricter one requiring
  actor_id = auth.uid(). A column default of auth.uid() is added so app
  inserts that omit actor_id still satisfy the policy.

3. Notes
- Idempotent: policy is dropped before recreate; revokes are idempotent.
- No data is changed or removed.
*/

-- Restrict who may execute the definer functions
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.current_app_role() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_manager_or_admin() FROM PUBLIC, anon, authenticated;

-- The trigger runs as the function owner, unaffected by the EXECUTE revokes.
-- (Postgres checks EXECUTE privilege only for direct RPC calls, not trigger
-- invocation.)

-- Lock down activity log inserts: actor must be the signed-in user
DROP POLICY IF EXISTS "Authenticated can create activity logs" ON public.activity_logs;

-- Ensure actor_id is filled automatically when omitted
ALTER TABLE public.activity_logs
  ALTER COLUMN actor_id SET DEFAULT auth.uid();

CREATE POLICY "Actor can log own actions" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid());

GRANT INSERT (actor_id, action, sop_id, detail) ON public.activity_logs TO authenticated;