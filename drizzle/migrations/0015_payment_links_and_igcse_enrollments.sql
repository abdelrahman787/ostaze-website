-- Every booking is paid: one price for private sessions (server-side), IGCSE courses at
-- their own price_egp, and admin-made payment links for WhatsApp customers (who may have
-- no account). payments stays service-role-written; the amount is never client input.

-- ===== payments: purpose, IGCSE, guest customers, admin links =====
ALTER TABLE public.payments
  ALTER COLUMN session_request_id DROP NOT NULL,
  ALTER COLUMN student_id DROP NOT NULL,
  ADD COLUMN purpose text NOT NULL DEFAULT 'session' CHECK (purpose IN ('session','igcse_course')),
  ADD COLUMN igcse_course_id text REFERENCES public.igcse_courses(id) ON DELETE RESTRICT,
  ADD COLUMN customer_name text CHECK (customer_name IS NULL OR length(customer_name) BETWEEN 2 AND 120),
  ADD COLUMN customer_phone text CHECK (customer_phone IS NULL OR customer_phone ~ '^[0-9]{8,15}$'),
  ADD COLUMN note text CHECK (note IS NULL OR length(note) <= 500),
  ADD COLUMN created_by uuid,
  ADD COLUMN payment_url text,
  ADD COLUMN expires_at timestamptz;

ALTER TABLE public.payments ADD CONSTRAINT payments_target_chk CHECK (
  (purpose = 'session' AND igcse_course_id IS NULL)
  OR (purpose = 'igcse_course' AND igcse_course_id IS NOT NULL AND session_request_id IS NULL)
);
-- A student checkout always has a payer; an admin link always has a customer contact.
ALTER TABLE public.payments ADD CONSTRAINT payments_payer_chk CHECK (
  student_id IS NOT NULL OR (created_by IS NOT NULL AND customer_phone IS NOT NULL)
);
CREATE INDEX payments_created_by_idx ON public.payments(created_by) WHERE created_by IS NOT NULL;

-- ===== IGCSE enrollments: created only by the signed payment webhook =====
CREATE TABLE public.igcse_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  igcse_course_id text NOT NULL REFERENCES public.igcse_courses(id) ON DELETE RESTRICT,
  student_id uuid,
  customer_name text,
  customer_phone text,
  payment_id uuid NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX igcse_enrollments_student_idx ON public.igcse_enrollments(student_id);
GRANT SELECT ON public.igcse_enrollments TO authenticated;
GRANT UPDATE (status) ON public.igcse_enrollments TO authenticated;
GRANT ALL ON public.igcse_enrollments TO service_role;
ALTER TABLE public.igcse_enrollments ENABLE ROW LEVEL SECURITY;
CREATE POLICY igcse_enrollments_select ON public.igcse_enrollments FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY igcse_enrollments_admin_update ON public.igcse_enrollments FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- ===== Bookings made by students always await payment =====
-- Free bookings used to be chosen in the browser; now only admins (SalesHub) may
-- create a request in any other state.
CREATE OR REPLACE FUNCTION public.guard_session_request_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') THEN
    NEW.payment_state := 'unpaid';
    NEW.refund_status := NULL;
    NEW.cancelled_by := NULL; NEW.cancelled_by_role := NULL; NEW.cancel_reason := NULL; NEW.cancelled_at := NULL;
    NEW.status := 'pending_payment';
  END IF;
  RETURN NEW;
END $$;
