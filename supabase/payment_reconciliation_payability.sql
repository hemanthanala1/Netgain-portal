-- Apply after payment_reconciliation.sql. Review and rehearse in staging with Razorpay test fixtures first.
BEGIN;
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
  ELSIF invoice.paid_at IS NOT NULL OR invoice.payment_date IS NOT NULL THEN
    problem := 'already_settled';
  ELSIF invoice.published IS NOT TRUE OR invoice.visibility_status = 'hidden' OR
        regexp_replace(btrim(lower(regexp_replace(coalesce(invoice.status, ''), '[_-]+', ' ', 'g'))), '[[:space:]]+', ' ', 'g') IN
          ('archived', 'cancelled', 'canceled', 'void', 'voided', 'refunded', 'signed', 'completed',
           'expired', 'rejected', 'declined', 'needs revision', 'revision requested', 'changes requested',
           'converted', 'approved', 'accepted') THEN
    problem := 'invoice_no_longer_payable';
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
