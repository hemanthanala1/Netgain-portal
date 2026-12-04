-- ============================================================================
-- Complete Meta WhatsApp Cloud API Integration Migration (Non-Destructive)
-- ============================================================================
-- Safe to run on existing Netgain Studio ERP database where
-- `whatsapp_webhooks_schema.sql` was already applied.
-- ============================================================================

-- 1. Extend public.whatsapp_messages with template + status lifecycle timestamps
ALTER TABLE public.whatsapp_messages
    ADD COLUMN IF NOT EXISTS template_name TEXT,
    ADD COLUMN IF NOT EXISTS template_language TEXT,
    ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS failed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

-- Allow NULL wa_message_id so failed outbound attempts (before Meta assigns a wamid) can be recorded safely
ALTER TABLE public.whatsapp_messages
    ALTER COLUMN wa_message_id DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_whatsapp_messages_idempotency_key
    ON public.whatsapp_messages (idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wa_messages_created_at_desc
    ON public.whatsapp_messages (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wa_messages_direction_status
    ON public.whatsapp_messages (direction, delivery_status);

-- 2. Secure webhook events audit table (service-role only via RLS)
CREATE TABLE IF NOT EXISTS public.whatsapp_webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type TEXT NOT NULL, -- incoming_message, status_update, ignored, verification, error
    wa_message_id TEXT,
    waba_id TEXT,
    phone_number_id TEXT,
    message_status TEXT,
    error_code TEXT,
    error_details JSONB,
    event_timestamp TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    processing_status TEXT NOT NULL DEFAULT 'processed'
        CHECK (processing_status IN ('processed', 'duplicate', 'ignored', 'failed')),
    event_key TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_whatsapp_webhook_events_event_key
    ON public.whatsapp_webhook_events (event_key)
    WHERE event_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wa_webhook_events_wamid
    ON public.whatsapp_webhook_events (wa_message_id)
    WHERE wa_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wa_webhook_events_ts
    ON public.whatsapp_webhook_events (event_timestamp DESC);

ALTER TABLE public.whatsapp_webhook_events ENABLE ROW LEVEL SECURITY;
-- Intentionally NO anon/authenticated policies: webhook internals are restricted to service_role only.

-- 3. Sanitized WhatsApp API execution logs (service-role only via RLS; no full tokens or unmasked secrets)
CREATE TABLE IF NOT EXISTS public.whatsapp_api_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id TEXT NOT NULL,
    function_name TEXT NOT NULL,
    action TEXT NOT NULL, -- status, test_connection, list_templates, send
    masked_recipient TEXT,
    message_type TEXT,
    template_name TEXT,
    http_status INTEGER,
    meta_error_code TEXT,
    meta_error_message TEXT,
    meta_error_subcode TEXT,
    meta_error_details TEXT,
    fbtrace_id TEXT,
    endpoint TEXT,
    failure_stage TEXT,
    error_payload JSONB,
    wa_message_id TEXT,
    status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_wa_api_logs_created_at_desc
    ON public.whatsapp_api_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wa_api_logs_status
    ON public.whatsapp_api_logs (status, created_at DESC);

ALTER TABLE public.whatsapp_api_logs ENABLE ROW LEVEL SECURITY;
-- Intentionally NO anon/authenticated policies: Settings overview reads sanitized summaries via Edge Function.
