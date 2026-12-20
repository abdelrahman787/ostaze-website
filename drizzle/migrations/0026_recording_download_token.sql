-- Zoom's recording.completed carries a 24-hour download token that needs no
-- OAuth scope; keep it with the row (service role only, like download_url).
ALTER TABLE public.lecture_recordings ADD COLUMN IF NOT EXISTS download_token text;
