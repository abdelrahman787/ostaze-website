-- Refunds made in the Kashier dashboard reach the site through the signed
-- webhook; each provider refund is recorded once (its transaction id) so a
-- redelivered event never counts twice.
CREATE TABLE IF NOT EXISTS public.payment_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  provider_transaction_id text NOT NULL UNIQUE,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  event jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_refunds_payment_idx ON public.payment_refunds(payment_id);
ALTER TABLE public.payment_refunds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_refunds FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.payment_refunds TO authenticated;
GRANT ALL ON public.payment_refunds TO service_role;
DROP POLICY IF EXISTS payment_refunds_admin_select ON public.payment_refunds;
CREATE POLICY payment_refunds_admin_select ON public.payment_refunds FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- refunded_amount: total refunded through Kashier; problem_alerted_at: admins
-- were told once that money arrived but could not be settled automatically.
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS refunded_amount numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz,
  ADD COLUMN IF NOT EXISTS problem_alerted_at timestamptz;

-- Bookings left unpaid for two days are deleted with their unpaid payment
-- attempts, but only once no payment link for them can still be paid
-- (expired over an hour ago; student checkouts live one hour).
CREATE OR REPLACE FUNCTION public.purge_unpaid_session_requests()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ids uuid[]; n integer;
BEGIN
  SELECT array_agg(sr.id) INTO ids
  FROM public.session_requests sr
  WHERE sr.status = 'pending_payment'
    AND sr.payment_state = 'unpaid'
    AND sr.created_at < now() - interval '2 days'
    AND NOT EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.session_request_id = sr.id
        AND (p.status = 'paid'
             OR coalesce(p.expires_at, p.created_at + interval '1 hour') > now() - interval '1 hour'));
  IF ids IS NULL THEN RETURN 0; END IF;
  DELETE FROM public.payments WHERE session_request_id = ANY(ids) AND status IN ('created', 'failed');
  DELETE FROM public.session_requests WHERE id = ANY(ids);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.purge_unpaid_session_requests() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule('purge-unpaid-bookings')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-unpaid-bookings');
SELECT cron.schedule('purge-unpaid-bookings', '17 * * * *',
  'select public.purge_unpaid_session_requests();');
