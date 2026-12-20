-- Temporary passwords set by the owner carry app_metadata.must_change_password.
-- The app shows a blocking "choose a new password" screen while it is set, and
-- this trigger drops it once the user's own password change is saved. It only
-- clears a flag the row already had, so setting a temporary password together
-- with the flag keeps it. app_metadata is not writable by users.
CREATE OR REPLACE FUNCTION public.clear_must_change_password()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.encrypted_password IS DISTINCT FROM OLD.encrypted_password
     AND COALESCE((OLD.raw_app_meta_data ->> 'must_change_password')::boolean, false) THEN
    NEW.raw_app_meta_data := NEW.raw_app_meta_data - 'must_change_password';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_must_change_password() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_password_changed ON auth.users;
CREATE TRIGGER on_auth_password_changed
  BEFORE UPDATE OF encrypted_password ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.clear_must_change_password();
