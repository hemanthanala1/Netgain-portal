BEGIN;

-- Add document-level client details, dates, and agreement references.
-- Safe to run on existing installations; existing document layouts are unchanged.

ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS client_address TEXT;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS client_address TEXT;

ALTER TABLE public.sows ADD COLUMN IF NOT EXISTS client_address TEXT;
ALTER TABLE public.sows ADD COLUMN IF NOT EXISTS quotation_ref TEXT;
ALTER TABLE public.sows ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE public.sows ADD COLUMN IF NOT EXISTS end_date DATE;
ALTER TABLE public.sows ADD COLUMN IF NOT EXISTS confidentiality TEXT;

ALTER TABLE public.agreements ADD COLUMN IF NOT EXISTS client_address TEXT;
ALTER TABLE public.agreements ADD COLUMN IF NOT EXISTS quotation_ref TEXT;
ALTER TABLE public.agreements ADD COLUMN IF NOT EXISTS sow_ref TEXT;
ALTER TABLE public.agreements ADD COLUMN IF NOT EXISTS effective_date DATE;
ALTER TABLE public.agreements ADD COLUMN IF NOT EXISTS end_date DATE;
ALTER TABLE public.agreements ADD COLUMN IF NOT EXISTS payment_terms TEXT;
ALTER TABLE public.agreements ADD COLUMN IF NOT EXISTS confidentiality TEXT;
ALTER TABLE public.agreements ADD COLUMN IF NOT EXISTS liability TEXT;
ALTER TABLE public.agreements ADD COLUMN IF NOT EXISTS revisions TEXT;
ALTER TABLE public.agreements ADD COLUMN IF NOT EXISTS dispute_resolution TEXT;

-- Write the SOW and replace its items in the same transaction under staff RLS.
CREATE OR REPLACE FUNCTION public.save_sow_with_items(p_document jsonb, p_items jsonb, p_edit boolean)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  doc public.sows;
BEGIN
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR p_edit IS NULL THEN
    RAISE EXCEPTION 'Expected a list of SOW items and an edit flag';
  END IF;
  doc := jsonb_populate_record(NULL::public.sows, p_document);
  IF p_edit THEN
    UPDATE public.sows SET
      doc_id = doc.doc_id,
      client = doc.client,
      contact = doc.contact,
      phone = doc.phone,
      email = doc.email,
      client_address = doc.client_address,
      quotation_ref = doc.quotation_ref,
      project = doc.project,
      project_id = doc.project_id,
      value = doc.value,
      timeline = doc.timeline,
      start_date = doc.start_date,
      end_date = doc.end_date,
      confidentiality = doc.confidentiality,
      objectives = doc.objectives,
      deliverables = doc.deliverables,
      milestones = doc.milestones,
      payment = doc.payment,
      exclusions = doc.exclusions,
      revisions = doc.revisions,
      jurisdiction = doc.jurisdiction,
      status = doc.status,
      created = doc.created,
      history = doc.history,
      custom_terms = doc.custom_terms,
      template_id = doc.template_id
    WHERE id = doc.id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'SOW could not be updated';
    END IF;
    DELETE FROM public.sow_items WHERE sow_id = doc.id;
  ELSE
    INSERT INTO public.sows (
      id, doc_id, client, contact, phone,
      email, client_address, quotation_ref, project, project_id,
      value, timeline, start_date, end_date, confidentiality,
      objectives, deliverables, milestones, payment, exclusions,
      revisions, jurisdiction, status, created, history,
      custom_terms, template_id
    ) VALUES (
      doc.id, doc.doc_id, doc.client, doc.contact, doc.phone,
      doc.email, doc.client_address, doc.quotation_ref, doc.project, doc.project_id,
      doc.value, doc.timeline, doc.start_date, doc.end_date, doc.confidentiality,
      doc.objectives, doc.deliverables, doc.milestones, doc.payment, doc.exclusions,
      doc.revisions, doc.jurisdiction, doc.status, doc.created, doc.history,
      doc.custom_terms, doc.template_id
    );
  END IF;
  INSERT INTO public.sow_items
    (sow_id, service_id, service_name, description, quantity, unit_price, discount, tax, total, sort_order)
  SELECT doc.id, nullif(item.service_id, ''), item.service_name, item.description,
    coalesce(item.quantity, 1), coalesce(item.unit_price, 0), coalesce(item.discount, 0),
    coalesce(item.tax, 0), coalesce(item.total, 0), (entry.position - 1)::integer
  FROM jsonb_array_elements(p_items) WITH ORDINALITY AS entry(value, position)
  CROSS JOIN LATERAL jsonb_to_record(entry.value) AS item(service_id text, service_name text, description text, quantity numeric, unit_price numeric, discount numeric, tax numeric, total numeric);
END;
$$;
REVOKE ALL ON FUNCTION public.save_sow_with_items(jsonb,jsonb,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_sow_with_items(jsonb,jsonb,boolean) TO authenticated;

-- Refresh the REST API schema after the added fields are committed.
NOTIFY pgrst, 'reload schema';
COMMIT;
