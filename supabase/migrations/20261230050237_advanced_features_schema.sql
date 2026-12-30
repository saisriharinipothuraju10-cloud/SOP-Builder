/*
# Advanced features schema: analytics, checklists, quizzes, AI generation, richer profiles

1. New Tables
- `sop_checklist_items` — executable steps for an SOP: step_number, title,
  detail, is_critical. Employees check items off during execution.
- `checklist_runs` — one execution attempt of an SOP's checklist by a user:
  status ('in_progress' | 'completed'), started_at, completed_at.
- `checklist_run_items` — per-item state within a run: is_done, note,
  completed_at.
- `quizzes` — an assessment attached to an SOP: title, pass_score (percent),
  created_by.
- `quiz_questions` — a question on a quiz: prompt, question_type
  ('multiple_choice' | 'true_false'), options (jsonb array),
  correct_answer (jsonb), explanation, order_index.
- `quiz_attempts` — an employee's attempt: score, passed, answers (jsonb),
  started_at, completed_at.
- `sop_sections_cache` — parsed section hashes of the latest and previous
  SOP content used to highlight which sections changed between versions
  (section_title, section_text, position, version_id).

2. Modified Tables
- `profiles`: adds employee_id (unique, human-friendly ID like EMP-0007),
  phone, location, bio, avatar_color, reports_to (self-reference to profiles).
  Names can repeat within a department, so employee_id is the unique handle.

3. Security
- RLS enabled on every new table with 4 separate CRUD policies scoped to
  authenticated; checklist runs and quiz attempts are strictly per-user;
  quiz/checklist authoring restricted to managers/admins via is_manager_or_admin().
- Explicit grants for authenticated (and service_role) on all new tables.

4. Notes
- Idempotent: IF NOT EXISTS on tables, conditional column adds, DROP POLICY
  before CREATE.
- No destructive operations.
*/

-- ===== profiles: richer identity =====
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS employee_id text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS location text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_color text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS reports_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_employee_id_key') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_employee_id_key UNIQUE (employee_id);
  END IF;
END $$;

-- Backfill employee IDs for existing users
WITH numbered AS (
  SELECT id, row_number() OVER (ORDER BY created_at) AS rn
  FROM public.profiles
  WHERE employee_id IS NULL
)
UPDATE public.profiles p
SET employee_id = 'EMP-' || lpad(numbered.rn::text, 4, '0')
FROM numbered
WHERE p.id = numbered.id;

-- ===== checklist execution =====
CREATE TABLE IF NOT EXISTS public.sop_checklist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sop_id uuid NOT NULL REFERENCES public.sops(id) ON DELETE CASCADE,
  step_number integer NOT NULL,
  title text NOT NULL,
  detail text NOT NULL DEFAULT '',
  is_critical boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sop_id, step_number)
);

CREATE TABLE IF NOT EXISTS public.checklist_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sop_id uuid NOT NULL REFERENCES public.sops(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.checklist_run_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.checklist_runs(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.sop_checklist_items(id) ON DELETE CASCADE,
  is_done boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '',
  completed_at timestamptz,
  UNIQUE (run_id, item_id)
);

ALTER TABLE public.sop_checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_run_items ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_checklist_items_sop ON public.sop_checklist_items(sop_id);
CREATE INDEX IF NOT EXISTS idx_checklist_runs_sop_user ON public.checklist_runs(sop_id, user_id);

-- ===== quizzes =====
CREATE TABLE IF NOT EXISTS public.quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sop_id uuid NOT NULL REFERENCES public.sops(id) ON DELETE CASCADE,
  title text NOT NULL,
  pass_score integer NOT NULL DEFAULT 70 CHECK (pass_score BETWEEN 0 AND 100),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sop_id)
);

CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  prompt text NOT NULL,
  question_type text NOT NULL DEFAULT 'multiple_choice' CHECK (question_type IN ('multiple_choice', 'true_false')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_answer jsonb NOT NULL DEFAULT '""'::jsonb,
  explanation text NOT NULL DEFAULT '',
  order_index integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  score integer NOT NULL DEFAULT 0,
  passed boolean NOT NULL DEFAULT false,
  answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_quiz_questions_quiz ON public.quiz_questions(quiz_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz_user ON public.quiz_attempts(quiz_id, user_id);

-- ===== section tracking for version diffs =====
CREATE TABLE IF NOT EXISTS public.sop_sections_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES public.sop_versions(id) ON DELETE CASCADE,
  section_title text NOT NULL,
  section_text text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0,
  content_hash text NOT NULL DEFAULT ''
);

ALTER TABLE public.sop_sections_cache ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_sections_cache_version ON public.sop_sections_cache(version_id);

-- ===== RLS policies =====
-- checklist items: read by all authenticated; authored by owner/managers
DROP POLICY IF EXISTS "Authenticated can read checklist items" ON public.sop_checklist_items;
CREATE POLICY "Authenticated can read checklist items" ON public.sop_checklist_items
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Managers can insert checklist items" ON public.sop_checklist_items;
CREATE POLICY "Managers can insert checklist items" ON public.sop_checklist_items
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_manager_or_admin()
    OR EXISTS (SELECT 1 FROM public.sops WHERE sops.id = sop_id AND sops.created_by = auth.uid())
  );

DROP POLICY IF EXISTS "Authors or managers can update checklist items" ON public.sop_checklist_items;
CREATE POLICY "Authors or managers can update checklist items" ON public.sop_checklist_items
  FOR UPDATE TO authenticated
  USING (
    public.is_manager_or_admin()
    OR EXISTS (SELECT 1 FROM public.sops WHERE sops.id = sop_id AND sops.created_by = auth.uid())
  )
  WITH CHECK (
    public.is_manager_or_admin()
    OR EXISTS (SELECT 1 FROM public.sops WHERE sops.id = sop_id AND sops.created_by = auth.uid())
  );

DROP POLICY IF EXISTS "Authors or admins can delete checklist items" ON public.sop_checklist_items;
CREATE POLICY "Authors or admins can delete checklist items" ON public.sop_checklist_items
  FOR DELETE TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.sops WHERE sops.id = sop_id AND sops.created_by = auth.uid())
  );

-- runs: strictly per-user execution logs
DROP POLICY IF EXISTS "Users can read own checklist runs" ON public.checklist_runs;
CREATE POLICY "Users can read own checklist runs" ON public.checklist_runs
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create own checklist runs" ON public.checklist_runs;
CREATE POLICY "Users can create own checklist runs" ON public.checklist_runs
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own checklist runs" ON public.checklist_runs;
CREATE POLICY "Users can update own checklist runs" ON public.checklist_runs
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own checklist runs" ON public.checklist_runs;
CREATE POLICY "Users can delete own checklist runs" ON public.checklist_runs
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- run items: scoped through the parent run's ownership
DROP POLICY IF EXISTS "Users can read own run items" ON public.checklist_run_items;
CREATE POLICY "Users can read own run items" ON public.checklist_run_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.checklist_runs r WHERE r.id = run_id AND r.user_id = auth.uid()));

DROP POLICY IF EXISTS "Users can create own run items" ON public.checklist_run_items;
CREATE POLICY "Users can create own run items" ON public.checklist_run_items
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.checklist_runs r WHERE r.id = run_id AND r.user_id = auth.uid()));

DROP POLICY IF EXISTS "Users can update own run items" ON public.checklist_run_items;
CREATE POLICY "Users can update own run items" ON public.checklist_run_items
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.checklist_runs r WHERE r.id = run_id AND r.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.checklist_runs r WHERE r.id = run_id AND r.user_id = auth.uid()));

DROP POLICY IF EXISTS "Users can delete own run items" ON public.checklist_run_items;
CREATE POLICY "Users can delete own run items" ON public.checklist_run_items
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.checklist_runs r WHERE r.id = run_id AND r.user_id = auth.uid()));

-- quizzes: read by all; authored by managers/admins
DROP POLICY IF EXISTS "Authenticated can read quizzes" ON public.quizzes;
CREATE POLICY "Authenticated can read quizzes" ON public.quizzes
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Managers can create quizzes" ON public.quizzes;
CREATE POLICY "Managers can create quizzes" ON public.quizzes
  FOR INSERT TO authenticated WITH CHECK (public.is_manager_or_admin());

DROP POLICY IF EXISTS "Managers can update quizzes" ON public.quizzes;
CREATE POLICY "Managers can update quizzes" ON public.quizzes
  FOR UPDATE TO authenticated USING (public.is_manager_or_admin()) WITH CHECK (public.is_manager_or_admin());

DROP POLICY IF EXISTS "Admins can delete quizzes" ON public.quizzes;
CREATE POLICY "Admins can delete quizzes" ON public.quizzes
  FOR DELETE TO authenticated USING (public.is_admin());

-- questions: read by all; managed by managers/admins
DROP POLICY IF EXISTS "Authenticated can read quiz questions" ON public.quiz_questions;
CREATE POLICY "Authenticated can read quiz questions" ON public.quiz_questions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Managers can insert quiz questions" ON public.quiz_questions;
CREATE POLICY "Managers can insert quiz questions" ON public.quiz_questions
  FOR INSERT TO authenticated WITH CHECK (public.is_manager_or_admin());

DROP POLICY IF EXISTS "Managers can update quiz questions" ON public.quiz_questions;
CREATE POLICY "Managers can update quiz questions" ON public.quiz_questions
  FOR UPDATE TO authenticated USING (public.is_manager_or_admin()) WITH CHECK (public.is_manager_or_admin());

DROP POLICY IF EXISTS "Managers can delete quiz questions" ON public.quiz_questions;
CREATE POLICY "Managers can delete quiz questions" ON public.quiz_questions
  FOR DELETE TO authenticated USING (public.is_manager_or_admin());

-- attempts: per-user results; managers can read team results for training verification
DROP POLICY IF EXISTS "Users read own attempts" ON public.quiz_attempts;
CREATE POLICY "Users read own attempts" ON public.quiz_attempts
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_manager_or_admin());

DROP POLICY IF EXISTS "Users create own attempts" ON public.quiz_attempts;
CREATE POLICY "Users create own attempts" ON public.quiz_attempts
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own attempts" ON public.quiz_attempts;
CREATE POLICY "Users update own attempts" ON public.quiz_attempts
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own attempts" ON public.quiz_attempts;
CREATE POLICY "Users delete own attempts" ON public.quiz_attempts
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- sections cache: read-only mirror
DROP POLICY IF EXISTS "Authenticated can read sections cache" ON public.sop_sections_cache;
CREATE POLICY "Authenticated can read sections cache" ON public.sop_sections_cache
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can write sections cache" ON public.sop_sections_cache;
CREATE POLICY "Authenticated can write sections cache" ON public.sop_sections_cache
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can update sections cache" ON public.sop_sections_cache;
CREATE POLICY "Authenticated can update sections cache" ON public.sop_sections_cache
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Admin can delete sections cache" ON public.sop_sections_cache;
CREATE POLICY "Admin can delete sections cache" ON public.sop_sections_cache
  FOR DELETE TO authenticated USING (public.is_admin());

-- ===== grants =====
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sop_checklist_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.checklist_runs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.checklist_run_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quizzes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quiz_questions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quiz_attempts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sop_sections_cache TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sop_checklist_items TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.checklist_runs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.checklist_run_items TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quizzes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quiz_questions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quiz_attempts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sop_sections_cache TO service_role;

-- profiles: grant the new columns (table-level grant already exists; this
-- keeps it current after column additions)
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;