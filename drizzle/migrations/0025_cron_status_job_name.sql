-- The reminders job is scheduled as send-session-reminders; the diagnostics
-- lookup still asked for the old Lovable name and always reported it missing.
CREATE OR REPLACE FUNCTION public.get_automation_cron_status()
RETURNS TABLE(jobname text, schedule text, active boolean)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'cron'
AS $$
  SELECT j.jobname::text, j.schedule::text, j.active
  FROM cron.job j
  WHERE j.jobname IN ('send-session-reminders', 'session-whatsapp-reminders')
  ORDER BY j.jobname = 'send-session-reminders' DESC
  LIMIT 1;
$$;
