-- 1) session_credits (0017) was created without table grants in this project, so the
--    payments webhook (service role) could not grant credits.
GRANT SELECT, INSERT, UPDATE ON public.session_credits TO service_role;
GRANT SELECT ON public.session_credits TO authenticated;

-- 2) Admin student picker for payment links: registered students only, with the
--    contact details links and invoices need (email lives in auth.users).
CREATE OR REPLACE FUNCTION public.admin_search_students(_q text DEFAULT NULL, _ids uuid[] DEFAULT NULL)
RETURNS TABLE (user_id uuid, full_name text, phone text, email text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE q text := nullif(trim(coalesce(_q, '')), ''); digits text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Admin with two-step verification required' USING ERRCODE = '42501';
  END IF;
  digits := nullif(regexp_replace(coalesce(q, ''), '[^0-9]', '', 'g'), '');
  RETURN QUERY
    SELECT p.user_id, p.full_name, p.phone, u.email::text
    FROM public.profiles p JOIN auth.users u ON u.id = p.user_id
    WHERE (_ids IS NOT NULL AND p.user_id = ANY(_ids))
       OR (_ids IS NULL AND p.account_type = 'student' AND (
            q IS NULL
            OR p.full_name ILIKE '%' || q || '%'
            OR u.email ILIKE '%' || q || '%'
            OR (digits IS NOT NULL AND length(digits) >= 4
                AND regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g') LIKE '%' || digits || '%')))
    ORDER BY p.full_name
    LIMIT CASE WHEN _ids IS NOT NULL THEN 500 ELSE 20 END;
END $$;
REVOKE ALL ON FUNCTION public.admin_search_students(text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_search_students(text, uuid[]) TO authenticated;

-- 3) Tutor earnings: a paid session with a tutor carries one pending 'earning' in
--    teacher_transactions (tutor finance), worth tutor_session_share() of what the
--    student paid for that session. Reassigning moves it; cancelling cancels it;
--    admins mark it completed when they pay the tutor.
CREATE OR REPLACE FUNCTION public.tutor_session_share()
RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT 0.50::numeric $$;

CREATE OR REPLACE FUNCTION public.session_paid_amount(_request_id uuid, _credit_id uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(
    (SELECT p.amount / c.total FROM public.session_credits c JOIN public.payments p ON p.id = c.payment_id
      WHERE c.id = _credit_id),
    (SELECT p.amount / p.quantity FROM public.payments p
      WHERE p.session_request_id = _request_id AND p.status = 'paid' ORDER BY p.paid_at LIMIT 1),
    1618.75 -- the standard session price (supabase/functions/_shared/pricing.ts)
  )
$$;
REVOKE ALL ON FUNCTION public.session_paid_amount(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS teacher_transactions_one_earning_per_session
  ON public.teacher_transactions(session_request_id) WHERE type = 'earning';

CREATE OR REPLACE FUNCTION public.sync_tutor_earning()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.teacher_transactions; amt numeric; descr text;
BEGIN
  SELECT * INTO e FROM public.teacher_transactions
    WHERE session_request_id = NEW.id AND type = 'earning' FOR UPDATE;

  -- No paid tutor work (cancelled, unpaid, or tutor removed): drop a pending earning.
  IF NEW.status = 'cancelled' OR NEW.payment_state <> 'paid' OR NEW.teacher_id IS NULL THEN
    IF FOUND AND e.status = 'pending' THEN
      UPDATE public.teacher_transactions SET status = 'cancelled', updated_at = now() WHERE id = e.id;
    END IF;
    RETURN NEW;
  END IF;

  amt := round(public.session_paid_amount(NEW.id, NEW.credit_id) * public.tutor_session_share(), 2);
  descr := 'حصة' || coalesce(' ' || NEW.subject, '') || coalesce(' — ' || NEW.preferred_date::text, '')
           || coalesce(' ' || to_char(NEW.preferred_time, 'HH24:MI'), '');
  IF NOT FOUND THEN
    INSERT INTO public.teacher_transactions (teacher_id, type, amount, currency, status, description, session_request_id)
    VALUES (NEW.teacher_id, 'earning', amt, 'EGP', 'pending', descr, NEW.id);
  ELSIF e.status <> 'completed' THEN
    -- Paid-out earnings stay as recorded; open ones follow the current tutor.
    UPDATE public.teacher_transactions
      SET teacher_id = NEW.teacher_id, amount = amt, description = descr, status = 'pending', updated_at = now()
      WHERE id = e.id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_tutor_earning() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_sync_tutor_earning
  AFTER INSERT OR UPDATE OF teacher_id, status, payment_state, credit_id ON public.session_requests
  FOR EACH ROW EXECUTE FUNCTION public.sync_tutor_earning();
