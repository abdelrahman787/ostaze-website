-- Admin payment links for anything payable: session packages (quantity),
-- recorded courses, and custom items with an admin-set amount.
ALTER TABLE public.payments DROP CONSTRAINT payments_purpose_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_purpose_check
  CHECK (purpose IN ('session','igcse_course','course','custom'));

ALTER TABLE public.payments
  ADD COLUMN course_id uuid REFERENCES public.courses(id) ON DELETE RESTRICT,
  ADD COLUMN quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 50),
  ADD COLUMN item_description text CHECK (item_description IS NULL OR length(item_description) BETWEEN 2 AND 200);

ALTER TABLE public.payments DROP CONSTRAINT payments_target_chk;
ALTER TABLE public.payments ADD CONSTRAINT payments_target_chk CHECK (
  (purpose = 'session' AND igcse_course_id IS NULL AND course_id IS NULL)
  OR (purpose = 'igcse_course' AND igcse_course_id IS NOT NULL AND course_id IS NULL
      AND session_request_id IS NULL AND quantity = 1)
  OR (purpose = 'course' AND course_id IS NOT NULL AND igcse_course_id IS NULL
      AND session_request_id IS NULL AND quantity = 1)
  -- Custom items are admin-only: the admin who set the amount is recorded.
  OR (purpose = 'custom' AND item_description IS NOT NULL AND created_by IS NOT NULL
      AND course_id IS NULL AND igcse_course_id IS NULL AND session_request_id IS NULL)
);
-- A student's own checkout is always a single session at the fixed price.
ALTER TABLE public.payments ADD CONSTRAINT payments_quantity_admin_chk
  CHECK (quantity = 1 OR created_by IS NOT NULL);
