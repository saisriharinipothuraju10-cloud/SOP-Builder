/*
# Restore EXECUTE on role-check functions for authenticated users

1. Problem fixed
- The previous security migration revoked EXECUTE on current_app_role(),
  is_admin(), and is_manager_or_admin() from every role. These functions are
  also used inside row-level security policy expressions, which run with the
  querying user's privileges — so every query on sops, departments, etc. that
  evaluates those policies failed with "permission denied for function
  is_admin" (HTTP 403 / 42501).

2. Changes
- Grants EXECUTE on the three role-check functions to `authenticated` only
  (not anon, not PUBLIC). They remain off-limits to unsigned visitors, which
  addresses the original lint concern while keeping policies working.
- handle_new_user() stays revoked from everyone: it is only ever invoked by
  the auth trigger, which runs as the function owner and needs no grant.

3. Notes
- Idempotent. No data changes.
*/

GRANT EXECUTE ON FUNCTION public.current_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_manager_or_admin() TO authenticated;