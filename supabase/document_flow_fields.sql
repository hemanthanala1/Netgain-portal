-- Add document-level client details, dates, and agreement references.
-- Safe to run on existing installations; existing document layouts are unchanged.

ALTER TABLE quotations ADD COLUMN IF NOT EXISTS client_address TEXT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS client_address TEXT;

ALTER TABLE sows ADD COLUMN IF NOT EXISTS client_address TEXT;
ALTER TABLE sows ADD COLUMN IF NOT EXISTS quotation_ref TEXT;
ALTER TABLE sows ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE sows ADD COLUMN IF NOT EXISTS end_date DATE;
ALTER TABLE sows ADD COLUMN IF NOT EXISTS confidentiality TEXT;

ALTER TABLE agreements ADD COLUMN IF NOT EXISTS client_address TEXT;
ALTER TABLE agreements ADD COLUMN IF NOT EXISTS quotation_ref TEXT;
ALTER TABLE agreements ADD COLUMN IF NOT EXISTS sow_ref TEXT;
ALTER TABLE agreements ADD COLUMN IF NOT EXISTS effective_date DATE;
ALTER TABLE agreements ADD COLUMN IF NOT EXISTS end_date DATE;
ALTER TABLE agreements ADD COLUMN IF NOT EXISTS payment_terms TEXT;
ALTER TABLE agreements ADD COLUMN IF NOT EXISTS confidentiality TEXT;
ALTER TABLE agreements ADD COLUMN IF NOT EXISTS liability TEXT;
ALTER TABLE agreements ADD COLUMN IF NOT EXISTS revisions TEXT;
ALTER TABLE agreements ADD COLUMN IF NOT EXISTS dispute_resolution TEXT;
