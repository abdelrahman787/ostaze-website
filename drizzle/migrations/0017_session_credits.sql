-- Paid private sessions become a credit balance; every booked session (with its
-- tutor and time) draws one credit, so invoices and tutor earnings keep coming
-- from session_requests. Credits are granted only by the signed payments-webhook.

CREATE TABLE public.session_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  payment_id uuid NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
  total integer NOT NULL CHECK (total BETWEEN 1 AND 50),
  used integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT session_credits_used_chk CHECK (used BETWEEN 0 AND total)
);
CREATE INDEX session_credits_student_idx ON public.session_credits(student_id);
ALTER TABLE public.session_credits ENABLE ROW LEVEL SECURITY;
-- Read-only for the owner and admins; writes go through the webhook (service role)
-- and the security-definer functions below.
CREATE POLICY "session_credits_select_own_or_admin" ON public.session_credits
  FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.session_requests
  ADD COLUMN credit_id uuid REFERENCES public.session_credits(id) ON DELETE RESTRICT;
CREATE INDEX session_requests_credit_idx ON public.session_requests(credit_id) WHERE credit_id IS NOT NULL;

-- Book one session from a credit: the student who owns it, or an admin (aal2).
CREATE OR REPLACE FUNCTION public.book_session_with_credit(
  _credit_id uuid, _teacher_id uuid, _subject text, _date date, _time time, _notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.session_credits; is_admin boolean; rid uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
  is_admin := public.has_role(auth.uid(), 'admin');
  SELECT * INTO c FROM public.session_credits WHERE id=_credit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Credit not found' USING ERRCODE='P0002'; END IF;
  IF NOT is_admin AND c.student_id <> auth.uid() THEN RAISE EXCEPTION 'Not your credit' USING ERRCODE='42501'; END IF;
  IF c.used >= c.total THEN RAISE EXCEPTION 'No session credits left' USING ERRCODE='P0001'; END IF;
  IF _date IS NULL OR _time IS NULL THEN RAISE EXCEPTION 'A date and time are required' USING ERRCODE='P0001'; END IF;
  IF NOT is_admin AND _date < current_date THEN RAISE EXCEPTION 'The date has passed' USING ERRCODE='P0001'; END IF;
  IF _teacher_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.teacher_profiles t WHERE t.user_id=_teacher_id) THEN
    RAISE EXCEPTION 'Unknown tutor' USING ERRCODE='P0001';
  END IF;

  INSERT INTO public.session_requests (student_id, teacher_id, subject, preferred_date, preferred_time, notes, status, credit_id)
  VALUES (c.student_id, _teacher_id, nullif(left(trim(_subject), 200), ''), _date, _time,
          nullif(left(trim(_notes), 1000), ''), 'pending_payment', c.id)
  RETURNING id INTO rid;
  -- Same transition the payment webhook makes; the update guard sets payment_state = 'paid'.
  UPDATE public.session_requests SET status='paid_awaiting_assignment' WHERE id=rid;
  UPDATE public.session_credits SET used = used + 1 WHERE id=c.id;

  PERFORM public.log_audit('session_booked_with_credit', c.student_id,
    jsonb_build_object('session_request_id', rid, 'credit_id', c.id, 'by_admin', is_admin,
                       'credits_left', c.total - c.used - 1));
  RETURN rid;
END $$;
REVOKE ALL ON FUNCTION public.book_session_with_credit(uuid, uuid, text, date, time, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_session_with_credit(uuid, uuid, text, date, time, text) TO authenticated;

-- A cancelled credit session settled as 'credit_issued' returns its credit once.
CREATE OR REPLACE FUNCTION public.restore_session_credit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.credit_id IS NOT NULL AND NEW.status = 'cancelled' AND NEW.refund_status = 'credit_issued'
     AND OLD.refund_status IS DISTINCT FROM 'credit_issued' THEN
    UPDATE public.session_credits SET used = greatest(used - 1, 0) WHERE id = NEW.credit_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.restore_session_credit() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_restore_session_credit AFTER UPDATE OF refund_status ON public.session_requests
  FOR EACH ROW EXECUTE FUNCTION public.restore_session_credit();

-- Service-only lookups for admin payment links (WhatsApp customers).
CREATE OR REPLACE FUNCTION public.find_student_by_phone(_digits text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH p AS (SELECT user_id, regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') d FROM public.profiles),
  exact AS (SELECT user_id FROM p WHERE d = _digits),
  -- Same national number written with or without the country code (2010… vs 010…).
  suffix AS (SELECT user_id FROM p WHERE length(d) >= 10 AND length(_digits) >= 10 AND right(d, 10) = right(_digits, 10))
  SELECT CASE
    WHEN (SELECT count(*) FROM exact) = 1 THEN (SELECT user_id FROM exact)
    WHEN (SELECT count(*) FROM exact) = 0 AND (SELECT count(*) FROM suffix) = 1 THEN (SELECT user_id FROM suffix)
  END
$$;
REVOKE ALL ON FUNCTION public.find_student_by_phone(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_student_by_phone(text) TO service_role;

CREATE OR REPLACE FUNCTION public.find_user_by_email(_email text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM auth.users WHERE lower(email) = lower(trim(_email)) LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.find_user_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_user_by_email(text) TO service_role;
