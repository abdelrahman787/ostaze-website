-- Zoom meeting id per confirmed session, so reminders can fetch a fresh host
-- (start) link: Zoom start links expire two hours after they are issued.
ALTER TABLE public.session_requests ADD COLUMN zoom_meeting_id bigint;

-- Standalone Zoom sessions made from SalesHub: not tied to a student or tutor
-- account, only phone numbers for the WhatsApp links. Admin-only; written by the
-- admin-zoom-session function (service role).
CREATE TABLE public.zoom_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 200),
  starts_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 15 AND 300),
  zoom_meeting_id bigint NOT NULL,
  join_url text NOT NULL,
  student_phone text CHECK (student_phone IS NULL OR student_phone ~ '^[0-9]{8,15}$'),
  tutor_phone text CHECK (tutor_phone IS NULL OR tutor_phone ~ '^[0-9]{8,15}$'),
  note text CHECK (note IS NULL OR length(note) <= 500),
  created_by uuid NOT NULL,
  reminder_1h_sent_at timestamptz,
  start_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX zoom_sessions_starts_at_idx ON public.zoom_sessions(starts_at);
ALTER TABLE public.zoom_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "zoom_sessions_admin_select" ON public.zoom_sessions
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
GRANT SELECT ON public.zoom_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.zoom_sessions TO service_role;
