-- Admins edit tutors' names, bios and photos from the Admin tutors tab; without
-- this policy profiles only allowed self-updates, so those saves matched no row
-- and were silently dropped (lost in the move off Lovable).
DROP POLICY IF EXISTS "Admins can update all profiles" ON public.profiles;
CREATE POLICY "Admins can update all profiles" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
