-- The tutor's host (start) link is fetched from Zoom at reminder time and sent
-- on its own track: retried every 5 minutes until it is delivered, and admins
-- are alerted once if it still failed 15 minutes before the start.
ALTER TABLE public.session_requests
  ADD COLUMN host_link_sent_at timestamptz,
  ADD COLUMN host_link_alert_sent_at timestamptz;
ALTER TABLE public.zoom_sessions
  ADD COLUMN host_link_sent_at timestamptz,
  ADD COLUMN host_link_alert_sent_at timestamptz;
