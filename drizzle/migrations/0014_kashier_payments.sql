-- Kashier replaces Stripe. One row per checkout attempt; payments.id is sent to
-- Kashier as the order id and comes back as merchantOrderId on the webhook, so a
-- payment always settles the exact session_request it was created for.
-- Written only by the create-checkout / payments-webhook edge functions (service role).
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_request_id uuid NOT NULL REFERENCES public.session_requests(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL,
  provider text NOT NULL DEFAULT 'kashier' CHECK (provider IN ('kashier')),
  environment text NOT NULL CHECK (environment IN ('test','live')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','paid','failed')),
  provider_session_id text,
  provider_order_id text,
  transaction_id text UNIQUE,
  method text,
  last_event jsonb,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_session_request_idx ON public.payments(session_request_id);
CREATE INDEX payments_student_idx ON public.payments(student_id);
GRANT SELECT ON public.payments TO authenticated;
GRANT ALL ON public.payments TO service_role;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY payments_select ON public.payments FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
