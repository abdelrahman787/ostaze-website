-- The admin "Supervisors" tab lists every admin, but user_roles only let a user
-- read their own rows, so each admin saw just themselves. has_role() requires
-- AAL2 for the caller, so this read stays behind admin MFA.
DROP POLICY IF EXISTS "Admins can view all roles" ON public.user_roles;
CREATE POLICY "Admins can view all roles" ON public.user_roles
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));
