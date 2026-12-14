-- Apply once in the attendance project's SQL editor. The whole change is atomic.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL search_path = pg_catalog;

-- Prevent a concurrent policy edit between validation and replacement.
LOCK TABLE public.attendance, public.periods, public.profiles, public.student_fair_weights
  IN ACCESS EXCLUSIVE MODE;

-- The advisor reports names, not predicates. Abort if the installed rules
-- differ from the original definitions, so custom restrictions are preserved.
DO $guard$
DECLARE
  admin_rule CONSTANT text := '(public.get_user_role() = ''admin''::text)';
  instructor_rule CONSTANT text := '(public.get_user_role() = ''instructor''::text)';
  mismatch text;
BEGIN
  WITH expected(tbl, policy, cmd, using_expr, check_expr) AS (
    VALUES
      ('attendance', 'Admin can insert attendance', 'INSERT', NULL, admin_rule),
      ('attendance', 'Instructors can insert any attendance', 'INSERT', NULL, instructor_rule),
      ('attendance', 'Admin can update attendance', 'UPDATE', admin_rule, admin_rule),
      ('attendance', 'Instructors can update any attendance', 'UPDATE', instructor_rule, instructor_rule),
      ('periods', 'Admin can read all periods', 'SELECT', admin_rule, NULL),
      ('periods', 'Instructors can read all periods', 'SELECT', instructor_rule, NULL),
      ('profiles', 'Admin can read all profiles', 'SELECT', admin_rule, NULL),
      ('profiles', 'Users can read own profile', 'SELECT', '(id = auth.uid())', NULL),
      ('student_fair_weights', 'Authenticated users can upsert fairness weights', 'ALL', 'true', 'true'),
      ('student_fair_weights', 'Authenticated users can view fairness weights', 'SELECT', 'true', NULL)
  )
  SELECT string_agg(e.tbl || ': ' || e.policy, ', ') INTO mismatch
  FROM expected e
  WHERE NOT EXISTS (
    SELECT FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename = e.tbl AND p.policyname = e.policy
      AND p.cmd = e.cmd AND p.permissive = 'PERMISSIVE'
      AND p.roles = ARRAY['authenticated']::name[]
      AND p.qual IS NOT DISTINCT FROM e.using_expr
      AND p.with_check IS NOT DISTINCT FROM e.check_expr
  );
  IF mismatch IS NOT NULL THEN
    RAISE EXCEPTION 'Missing or changed RLS policies: %', mismatch;
  END IF;
END
$guard$;

-- Scalar subqueries let PostgreSQL evaluate session identity once per
-- statement per expression, independently of the rows being scanned.
DROP POLICY "Admin can read all profiles" ON public.profiles;
DROP POLICY "Users can read own profile" ON public.profiles;
CREATE POLICY "Admins read all profiles and users read their own"
  ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT public.get_user_role()) = 'admin');

DROP POLICY "Admin can read all periods" ON public.periods;
DROP POLICY "Instructors can read all periods" ON public.periods;
CREATE POLICY "Staff can read all periods"
  ON public.periods FOR SELECT TO authenticated
  USING ((SELECT public.get_user_role()) IN ('admin', 'instructor'));

DROP POLICY "Admin can insert attendance" ON public.attendance;
DROP POLICY "Instructors can insert any attendance" ON public.attendance;
CREATE POLICY "Staff can insert attendance"
  ON public.attendance FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.get_user_role()) IN ('admin', 'instructor'));

DROP POLICY "Admin can update attendance" ON public.attendance;
DROP POLICY "Instructors can update any attendance" ON public.attendance;
CREATE POLICY "Staff can update attendance"
  ON public.attendance FOR UPDATE TO authenticated
  USING ((SELECT public.get_user_role()) IN ('admin', 'instructor'))
  WITH CHECK ((SELECT public.get_user_role()) IN ('admin', 'instructor'));

-- The existing FOR ALL policy already permits the same SELECT operations.
DROP POLICY "Authenticated users can view fairness weights" ON public.student_fair_weights;
COMMIT;
