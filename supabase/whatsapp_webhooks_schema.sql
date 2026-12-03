-- ============================================================================
-- Meta WhatsApp Cloud API Webhook Persistence Schema for Netgain Studio ERP
-- ============================================================================
-- Purpose:
--   Stores incoming & outgoing WhatsApp messages, per-customer conversation
--   threads, and delivery/read/failed webhook status transitions in Supabase.
--
-- Reuses existing ERP tables cleanly:
--   - public.crm_clients(id)     -> links WhatsApp threads/messages to leads/clients
--   - auth.users(id)             -> optional inbox agent assignment
--
-- Supports future modular ERP extensions:
--   - Two-way WhatsApp Inbox (Realtime enabled on all 3 tables)
--   - Multiple WhatsApp Business Accounts (waba_id + phone_number_id scoping)
--   - Lead Follow-ups, Templates & Automated Notifications
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper: Normalize any phone string to digits only (for matching crm_clients)
CREATE OR REPLACE FUNCTION public.normalize_phone_digits(raw_phone TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(coalesce(raw_phone, ''), '\D', '', 'g');
$$;

-- Helper: Look up an existing CRM lead/client by normalized phone (exact or last 10 digits)
CREATE OR REPLACE FUNCTION public.find_crm_client_by_phone(raw_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  digits TEXT;
  last10 TEXT;
  matched_id TEXT;
BEGIN
  digits := public.normalize_phone_digits(raw_phone);
  IF digits = '' THEN
    RETURN NULL;
  END IF;

  last10 := CASE WHEN length(digits) >= 10 THEN right(digits, 10) ELSE digits END;

  SELECT id INTO matched_id
  FROM public.crm_clients
  WHERE public.normalize_phone_digits(phone) = digits
     OR (length(last10) = 10 AND right(public.normalize_phone_digits(phone), 10) = last10)
  ORDER BY created_at DESC NULLS LAST
  LIMIT 1;

  RETURN matched_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. whatsapp_conversations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    waba_id TEXT,
    phone_number_id TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_name TEXT,
    client_id TEXT REFERENCES public.crm_clients(id) ON DELETE SET NULL,
    assigned_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'pending', 'resolved', 'archived')),
    last_message_id TEXT,
    last_message_preview TEXT,
    last_message_type TEXT,
    last_message_direction TEXT
        CHECK (last_message_direction IS NULL OR last_message_direction IN ('incoming', 'outgoing')),
    last_message_at TIMESTAMPTZ,
    last_customer_message_at TIMESTAMPTZ,
    unread_count INTEGER NOT NULL DEFAULT 0,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    CONSTRAINT uq_whatsapp_conversation_number_customer UNIQUE (phone_number_id, customer_phone)
);

CREATE INDEX IF NOT EXISTS idx_wa_conversations_customer_phone
    ON public.whatsapp_conversations (customer_phone);

CREATE INDEX IF NOT EXISTS idx_wa_conversations_client_id
    ON public.whatsapp_conversations (client_id)
    WHERE client_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wa_conversations_waba_id
    ON public.whatsapp_conversations (waba_id)
    WHERE waba_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wa_conversations_last_message_at
    ON public.whatsapp_conversations (last_message_at DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_wa_conversations_assigned_status
    ON public.whatsapp_conversations (assigned_user_id, status);

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION public.whatsapp_conversations_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_whatsapp_conversations_updated_at ON public.whatsapp_conversations;
CREATE TRIGGER trigger_whatsapp_conversations_updated_at
    BEFORE UPDATE ON public.whatsapp_conversations
    FOR EACH ROW
    EXECUTE FUNCTION public.whatsapp_conversations_set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. whatsapp_messages
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
    client_id TEXT REFERENCES public.crm_clients(id) ON DELETE SET NULL,
    wa_message_id TEXT NOT NULL,
    waba_id TEXT,
    phone_number_id TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    sender_phone TEXT,
    recipient_phone TEXT,
    direction TEXT NOT NULL CHECK (direction IN ('incoming', 'outgoing')),
    message_type TEXT NOT NULL DEFAULT 'text',
    content TEXT,
    media_id TEXT,
    media_mime_type TEXT,
    media_sha256 TEXT,
    media_filename TEXT,
    reply_to_wa_message_id TEXT,
    delivery_status TEXT NOT NULL DEFAULT 'received'
        CHECK (delivery_status IN ('received', 'queued', 'sent', 'delivered', 'read', 'failed', 'deleted')),
    error_code TEXT,
    error_message TEXT,
    message_timestamp TIMESTAMPTZ NOT NULL,
    status_updated_at TIMESTAMPTZ,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    CONSTRAINT uq_whatsapp_messages_wamid UNIQUE (wa_message_id)
);

CREATE INDEX IF NOT EXISTS idx_wa_messages_conversation_ts
    ON public.whatsapp_messages (conversation_id, message_timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_wa_messages_client_id
    ON public.whatsapp_messages (client_id)
    WHERE client_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wa_messages_customer_phone
    ON public.whatsapp_messages (customer_phone);

CREATE INDEX IF NOT EXISTS idx_wa_messages_delivery_status
    ON public.whatsapp_messages (delivery_status);

-- ----------------------------------------------------------------------------
-- 3. whatsapp_message_status
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_message_status (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id UUID REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,
    conversation_id UUID REFERENCES public.whatsapp_conversations(id) ON DELETE SET NULL,
    wa_message_id TEXT NOT NULL,
    waba_id TEXT,
    phone_number_id TEXT,
    recipient_phone TEXT,
    status TEXT NOT NULL,
    status_timestamp TIMESTAMPTZ NOT NULL,
    event_key TEXT NOT NULL,
    conversation_origin TEXT,
    pricing_category TEXT,
    pricing_billable BOOLEAN,
    error_code TEXT,
    error_title TEXT,
    error_message TEXT,
    error_details JSONB,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    CONSTRAINT uq_whatsapp_message_status_event_key UNIQUE (event_key)
);

CREATE INDEX IF NOT EXISTS idx_wa_message_status_wamid
    ON public.whatsapp_message_status (wa_message_id, status_timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_wa_message_status_message_id
    ON public.whatsapp_message_status (message_id)
    WHERE message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wa_message_status_status
    ON public.whatsapp_message_status (status);

-- ----------------------------------------------------------------------------
-- 4. Row Level Security (RLS)
-- ----------------------------------------------------------------------------
-- Edge Functions use SUPABASE_SERVICE_ROLE_KEY (which bypasses RLS safely).
-- Authenticated ERP users can read/manage WhatsApp records; anonymous callers
-- are blocked from reading private customer messages.
ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_message_status ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users read whatsapp conversations" ON public.whatsapp_conversations;
DROP POLICY IF EXISTS "Authenticated users manage whatsapp conversations" ON public.whatsapp_conversations;
CREATE POLICY "Authenticated users manage whatsapp conversations"
    ON public.whatsapp_conversations FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users read whatsapp messages" ON public.whatsapp_messages;
DROP POLICY IF EXISTS "Authenticated users insert/update whatsapp messages" ON public.whatsapp_messages;
CREATE POLICY "Authenticated users manage whatsapp messages"
    ON public.whatsapp_messages FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users read whatsapp message statuses" ON public.whatsapp_message_status;
CREATE POLICY "Authenticated users read whatsapp message statuses"
    ON public.whatsapp_message_status FOR SELECT
    TO authenticated
    USING (true);

-- ----------------------------------------------------------------------------
-- 5. Enable Supabase Realtime for Future Two-Way WhatsApp Inbox
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END
$$;

DO $$
DECLARE
  tbl RECORD;
BEGIN
  FOR tbl IN
    SELECT tablename FROM (
      VALUES
        ('whatsapp_conversations'),
        ('whatsapp_messages'),
        ('whatsapp_message_status')
    ) AS t(tablename)
  LOOP
    IF EXISTS (
      SELECT 1 FROM pg_tables
      WHERE schemaname = 'public' AND tablename = tbl.tablename
    ) AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl.tablename
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl.tablename);
    END IF;
  END LOOP;
END
$$;
