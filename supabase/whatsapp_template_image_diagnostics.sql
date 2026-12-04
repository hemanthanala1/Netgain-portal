ALTER TABLE public.whatsapp_api_logs
    ADD COLUMN IF NOT EXISTS meta_error_subcode TEXT,
    ADD COLUMN IF NOT EXISTS meta_error_details TEXT,
    ADD COLUMN IF NOT EXISTS fbtrace_id TEXT,
    ADD COLUMN IF NOT EXISTS endpoint TEXT,
    ADD COLUMN IF NOT EXISTS failure_stage TEXT,
    ADD COLUMN IF NOT EXISTS error_payload JSONB;