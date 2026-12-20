-- Trigger and event-trigger functions run without EXECUTE checks when they
-- fire, so nobody needs to call them over the API (security advisor 0028/0029).
REVOKE EXECUTE ON FUNCTION public.guard_booking_update() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_enrollment_refund() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_session_request_insert() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_session_request_update() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
-- Pin the lookup path (advisor 0011).
ALTER FUNCTION public.tutor_session_share() SET search_path = public;
