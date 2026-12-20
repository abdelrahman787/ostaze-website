-- Recorded lectures hosted elsewhere (YouTube, Drive, Vimeo, Bunny...) that
-- admins share by link + code. A visitor must leave name, phone and email
-- (a lead) before the lecture-access function reveals the video, and only
-- for the lecture of that share. Admins manage everything; visitors never
-- read these tables (lecture-access uses the service role).
CREATE TABLE IF NOT EXISTS public.shared_lectures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 200),
  description text CHECK (description IS NULL OR length(description) <= 2000),
  video_url text NOT NULL CHECK (video_url ~ '^https://' AND length(video_url) <= 2000),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One row per "share": its own link slug and access code. A single-use share
-- binds to the first device that opens it (SHA-256 of a random browser token).
CREATE TABLE IF NOT EXISTS public.lecture_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lecture_id uuid NOT NULL REFERENCES public.shared_lectures(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[A-Za-z0-9]{10,32}$'),
  code text NOT NULL CHECK (code ~ '^[0-9]{6}$'),
  label text CHECK (label IS NULL OR length(label) <= 120),
  single_use boolean NOT NULL DEFAULT false,
  bound_device_hash text,
  bound_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lecture_shares_lecture_idx ON public.lecture_shares(lecture_id);

-- Every form submission, kept even if the lecture or share is deleted later.
-- result: ok | wrong_code | taken (a single-use link already bound elsewhere).
CREATE TABLE IF NOT EXISTS public.lecture_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_id uuid REFERENCES public.lecture_shares(id) ON DELETE SET NULL,
  lecture_id uuid REFERENCES public.shared_lectures(id) ON DELETE SET NULL,
  lecture_title text,
  share_label text,
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 100),
  phone text NOT NULL CHECK (phone ~ '^[0-9]{8,15}$'),
  email text NOT NULL CHECK (length(email) BETWEEN 5 AND 255),
  result text NOT NULL CHECK (result IN ('ok', 'wrong_code', 'taken')),
  device_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lecture_leads_created_idx ON public.lecture_leads(created_at DESC);
CREATE INDEX IF NOT EXISTS lecture_leads_lecture_idx ON public.lecture_leads(lecture_id);
CREATE INDEX IF NOT EXISTS lecture_leads_device_idx ON public.lecture_leads(share_id, device_hash) WHERE result = 'ok';

ALTER TABLE public.shared_lectures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_leads ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.shared_lectures, public.lecture_shares, public.lecture_leads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shared_lectures, public.lecture_shares TO authenticated;
GRANT SELECT, DELETE ON public.lecture_leads TO authenticated;
GRANT ALL ON public.shared_lectures, public.lecture_shares, public.lecture_leads TO service_role;

DROP POLICY IF EXISTS shared_lectures_admin ON public.shared_lectures;
CREATE POLICY shared_lectures_admin ON public.shared_lectures FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS lecture_shares_admin ON public.lecture_shares;
CREATE POLICY lecture_shares_admin ON public.lecture_shares FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS lecture_leads_admin_select ON public.lecture_leads;
CREATE POLICY lecture_leads_admin_select ON public.lecture_leads FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS lecture_leads_admin_delete ON public.lecture_leads;
CREATE POLICY lecture_leads_admin_delete ON public.lecture_leads FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
