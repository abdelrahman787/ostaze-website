-- Site bookings wait for admin approval in SalesHub; only bookings an admin made
-- (payment-link first session, admin credit booking) confirm themselves once paid.
ALTER TABLE public.session_requests
  ADD COLUMN auto_confirm boolean NOT NULL DEFAULT false;

-- Students can never mark their own booking for auto-confirmation.
CREATE OR REPLACE FUNCTION public.guard_session_request_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') THEN
    NEW.payment_state := 'unpaid';
    NEW.refund_status := NULL;
    NEW.cancelled_by := NULL; NEW.cancelled_by_role := NULL; NEW.cancel_reason := NULL; NEW.cancelled_at := NULL;
    NEW.status := 'pending_payment';
    NEW.auto_confirm := false;
  END IF;
  RETURN NEW;
END $function$;

-- Credit bookings: an admin's booking confirms itself; a student's waits for approval.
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
  UPDATE public.session_requests SET status='paid_awaiting_assignment', auto_confirm=is_admin WHERE id=rid;
  UPDATE public.session_credits SET used = used + 1 WHERE id=c.id;

  PERFORM public.log_audit('session_booked_with_credit', c.student_id,
    jsonb_build_object('session_request_id', rid, 'credit_id', c.id, 'by_admin', is_admin,
                       'credits_left', c.total - c.used - 1));
  RETURN rid;
END $$;
