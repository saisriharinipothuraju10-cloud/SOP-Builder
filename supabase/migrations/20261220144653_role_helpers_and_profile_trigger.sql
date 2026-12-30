/*
# Role helpers read from profiles table

1. Changes
- `current_app_role()` now returns the caller's role from `public.profiles`
  instead of JWT app metadata. This keeps one source of truth and lets the
  admin panel change a user's role with a normal table update.
- `is_admin()` and `is_manager_or_admin()` unchanged in behavior.
- Adds `handle_new_user()` trigger: every new auth.users signup automatically
  gets a profiles row with role 'employee'.

2. Security
- Functions are SECURITY DEFINER with fixed search_path.
- EXECUTE revoked from PUBLIC/anon, granted to authenticated.
- Trigger on auth.users runs as definer; no grants needed.
*/

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

REVOKE EXECUTE ON FUNCTION public.current_app_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_app_role() TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, job_title)
  VALUES (
    new.id,
    new.email,
    COALESCE(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    'employee',
    new.raw_user_meta_data ->> 'job_title'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();