-- Zoom cloud recordings copied to the admin's Google Drive. A row is created by
-- the zoom-recording-webhook (recording.completed) for each MP4 of a session we
-- scheduled; process-recordings streams it to Drive in resumable chunks across
-- runs, shares it by link and notifies the student and tutor (standalone
-- sessions: WhatsApp to the student). Upload state stays service-only.
CREATE TABLE public.lecture_recordings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_request_id uuid REFERENCES public.session_requests(id) ON DELETE SET NULL,
  zoom_session_id uuid REFERENCES public.zoom_sessions(id) ON DELETE SET NULL,
  zoom_meeting_id bigint NOT NULL,
  zoom_meeting_uuid text NOT NULL,
  zoom_recording_id text NOT NULL UNIQUE,
  download_url text NOT NULL,
  title text NOT NULL,
  recorded_at timestamptz,
  file_size bigint,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'uploading', 'done', 'failed')),
  drive_file_id text,
  drive_url text,
  upload_session_url text,
  uploaded_bytes bigint NOT NULL DEFAULT 0,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  notified_at timestamptz,
  zoom_trashed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lecture_recordings_session_request_idx ON public.lecture_recordings(session_request_id);
CREATE INDEX lecture_recordings_status_idx ON public.lecture_recordings(status) WHERE status IN ('pending', 'uploading');
ALTER TABLE public.lecture_recordings ENABLE ROW LEVEL SECURITY;

-- The session's student and tutor (and admins) read the safe columns only.
REVOKE ALL ON public.lecture_recordings FROM anon, authenticated, PUBLIC;
GRANT SELECT (id, session_request_id, zoom_session_id, title, recorded_at, status, drive_url, created_at)
  ON public.lecture_recordings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lecture_recordings TO service_role;
CREATE POLICY "lecture_recordings_participant_select" ON public.lecture_recordings
  FOR SELECT TO authenticated USING (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.session_requests sr
      WHERE sr.id = lecture_recordings.session_request_id
        AND (sr.student_id = auth.uid() OR sr.teacher_id = auth.uid())
    )
  );

-- internal_secrets now also holds the Google Drive connection (service role writes it).
GRANT INSERT, UPDATE ON public.internal_secrets TO service_role;

-- Keep uploads moving: resumes partial uploads and retries failures every 5 minutes.
SELECT cron.schedule(
  'process-lecture-recordings',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://qpxkeitemanlrbrbnhlx.supabase.co/functions/v1/process-recordings',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select value from public.internal_secrets where name = 'session_reminders_cron')
    ),
    body := '{}'::jsonb
  );
  $$
);
