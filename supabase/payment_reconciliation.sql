BEGIN;
CREATE TABLE IF NOT EXISTS public.payment_reconciliation (
  payment_id text PRIMARY KEY,
  order_id text NOT NULL,
  invoice_ref text NOT NULL,
  amount_minor bigint NOT NULL,
  currency text NOT NULL,
  reason text NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolution_note text,
  reviewed_by uuid
);
ALTER TABLE public.payment_reconciliation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_reconciliation FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.payment_reconciliation TO authenticated;
DROP POLICY IF EXISTS finance_review ON public.payment_reconciliation;
CREATE POLICY finance_review ON public.payment_reconciliation FOR SELECT TO authenticated
  USING (public.portal_staff_access('finance','read'));
GRANT SELECT, INSERT, UPDATE ON public.payment_reconciliation TO service_role;
GRANT UPDATE (resolved_at, resolution_note, reviewed_by) ON public.payment_reconciliation TO authenticated;
DROP POLICY IF EXISTS finance_resolve ON public.payment_reconciliation;
CREATE POLICY finance_resolve ON public.payment_reconciliation FOR UPDATE TO authenticated
  USING (resolved_at IS NULL AND public.portal_staff_access('finance','update'))
  WITH CHECK (resolved_at IS NOT NULL AND reviewed_by = (select auth.uid())
    AND nullif(trim(resolution_note),'') IS NOT NULL AND public.portal_staff_access('finance','update'));

CREATE OR REPLACE FUNCTION public.settle_razorpay_capture(
  invoice_ref text, payment_ref text, order_ref text, amount_minor bigint,
  payment_currency text, provider_matches boolean, captured_at timestamptz,
  method text, signature text, history_action text, actor text
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  invoice public.invoices;
  problem text;
BEGIN
  SELECT * INTO invoice FROM public.invoices WHERE doc_id = invoice_ref FOR UPDATE;
  IF NOT FOUND THEN
    problem := 'invoice_missing';
  ELSIF lower(invoice.status) = 'paid' AND invoice.payment_id = payment_ref THEN
    RETURN 'already_paid';
  ELSIF lower(invoice.status) = 'paid' THEN
    problem := 'already_settled';
  ELSIF provider_matches IS NOT TRUE OR amount_minor <= 0 OR
        round(invoice.amount * 100) IS DISTINCT FROM amount_minor THEN
    problem := 'amount_or_currency_mismatch';
  END IF;
  IF problem IS NOT NULL THEN
    INSERT INTO public.payment_reconciliation(payment_id, order_id, invoice_ref, amount_minor, currency, reason)
      VALUES (payment_ref, order_ref, $1, $4, payment_currency, problem)
      ON CONFLICT (payment_id) DO NOTHING;
    RETURN 'review';
  END IF;
  UPDATE public.invoices SET status = 'paid', payment_gateway = 'razorpay',
    payment_id = payment_ref, payment_order_id = order_ref, payment_method = method,
    payment_signature = coalesce(signature, payment_signature), paid_at = captured_at,
    payment_date = captured_at, history = coalesce(history, '[]'::jsonb) ||
      jsonb_build_array(jsonb_build_object('date', captured_at, 'action', history_action, 'canDownload', true))
    WHERE id = invoice.id;
  INSERT INTO public.system_activities(user_name, action, module)
    VALUES (actor, 'Payment received for Invoice ' || invoice_ref || ' via Razorpay', 'finance');
  UPDATE public.payment_reconciliation SET resolved_at = now() WHERE payment_id = payment_ref AND resolved_at IS NULL;
  RETURN 'paid';
END;
$$;
REVOKE ALL ON FUNCTION public.settle_razorpay_capture(text,text,text,bigint,text,boolean,timestamptz,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_razorpay_capture(text,text,text,bigint,text,boolean,timestamptz,text,text,text,text) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
