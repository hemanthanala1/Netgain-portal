import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { ParsedIncomingMessage, ParsedMessageStatus, ParsedWebhookBatch } from './parser.ts'

export interface PersistSummary {
  processedMessages: number
  duplicateMessages: number
  processedStatuses: number
  duplicateStatuses: number
}

const STATUS_RANK: Record<string, number> = {
  queued: 1,
  sent: 2,
  delivered: 3,
  read: 4,
  failed: 5,
  deleted: 6,
}

async function resolveClientIdByPhone(
  supabase: SupabaseClient,
  customerPhone: string
): Promise<string | null> {
  const { data, error } = await supabase.rpc('find_crm_client_by_phone', {
    raw_phone: customerPhone,
  })
  if (error) {
    console.warn('[whatsapp-webhook] CRM phone lookup warning:', error.message)
    return null
  }
  return typeof data === 'string' && data ? data : null
}

async function ensureConversation(
  supabase: SupabaseClient,
  msg: ParsedIncomingMessage
): Promise<{ id: string; clientId: string | null; unreadCount: number }> {
  const matchedClientId = await resolveClientIdByPhone(supabase, msg.customerPhone)

  // Insert conversation if it does not exist yet (atomic on unique constraint)
  await supabase
    .from('whatsapp_conversations')
    .upsert(
      {
        waba_id: msg.wabaId,
        phone_number_id: msg.phoneNumberId,
        customer_phone: msg.customerPhone,
        customer_name: msg.customerName,
        client_id: matchedClientId,
        status: 'open',
      },
      { onConflict: 'phone_number_id,customer_phone', ignoreDuplicates: true }
    )

  const { data: convo, error } = await supabase
    .from('whatsapp_conversations')
    .select('id, client_id, customer_name, unread_count, waba_id')
    .eq('phone_number_id', msg.phoneNumberId)
    .eq('customer_phone', msg.customerPhone)
    .single()

  if (error || !convo) {
    throw new Error(`Failed to resolve conversation: ${error?.message || 'not found'}`)
  }

  return {
    id: convo.id,
    clientId: convo.client_id ?? matchedClientId,
    unreadCount: Number(convo.unread_count) || 0,
  }
}

async function persistIncomingMessage(
  supabase: SupabaseClient,
  msg: ParsedIncomingMessage
): Promise<'inserted' | 'duplicate'> {
  const convo = await ensureConversation(supabase, msg)

  const { data: insertedRows, error: insertErr } = await supabase
    .from('whatsapp_messages')
    .upsert(
      {
        conversation_id: convo.id,
        client_id: convo.clientId,
        wa_message_id: msg.waMessageId,
        waba_id: msg.wabaId,
        phone_number_id: msg.phoneNumberId,
        customer_phone: msg.customerPhone,
        sender_phone: msg.customerPhone,
        recipient_phone: msg.displayPhoneNumber || msg.phoneNumberId,
        direction: 'incoming',
        message_type: msg.messageType,
        content: msg.content,
        media_id: msg.mediaId,
        media_mime_type: msg.mediaMimeType,
        media_sha256: msg.mediaSha256,
        media_filename: msg.mediaFilename,
        reply_to_wa_message_id: msg.replyToWaMessageId,
        delivery_status: 'received',
        message_timestamp: msg.messageTimestamp,
        raw_payload: msg.rawPayload,
      },
      { onConflict: 'wa_message_id', ignoreDuplicates: true }
    )
    .select('id')

  if (insertErr) {
    throw new Error(`Failed to insert incoming WhatsApp message: ${insertErr.message}`)
  }

  // If Meta retried a webhook for an existing wa_message_id, do not double-increment unread_count
  if (!insertedRows || insertedRows.length === 0) {
    return 'duplicate'
  }

  const preview = msg.content.length > 240 ? `${msg.content.slice(0, 237)}...` : msg.content
  const updatePayload: Record<string, unknown> = {
    last_message_id: msg.waMessageId,
    last_message_preview: preview,
    last_message_type: msg.messageType,
    last_message_direction: 'incoming',
    last_message_at: msg.messageTimestamp,
    last_customer_message_at: msg.messageTimestamp,
    unread_count: convo.unreadCount + 1,
    status: 'open',
  }

  if (msg.wabaId) updatePayload.waba_id = msg.wabaId
  if (msg.customerName) updatePayload.customer_name = msg.customerName
  if (convo.clientId) updatePayload.client_id = convo.clientId

  const { error: convoUpdateErr } = await supabase
    .from('whatsapp_conversations')
    .update(updatePayload)
    .eq('id', convo.id)

  if (convoUpdateErr) {
    console.warn('[whatsapp-webhook] Conversation summary update warning:', convoUpdateErr.message)
  }

  return 'inserted'
}

async function recordWebhookAuditEvent(
  supabase: SupabaseClient,
  event: {
    eventType: string
    waMessageId?: string | null
    wabaId?: string | null
    phoneNumberId?: string | null
    messageStatus?: string | null
    errorCode?: string | null
    errorDetails?: unknown
    eventTimestamp: string
    processingStatus: 'processed' | 'duplicate' | 'ignored' | 'failed'
    eventKey?: string | null
  }
) {
  try {
    await supabase.from('whatsapp_webhook_events').upsert(
      {
        event_type: event.eventType,
        wa_message_id: event.waMessageId ?? null,
        waba_id: event.wabaId ?? null,
        phone_number_id: event.phoneNumberId ?? null,
        message_status: event.messageStatus ?? null,
        error_code: event.errorCode ?? null,
        error_details: event.errorDetails ?? null,
        event_timestamp: event.eventTimestamp,
        processing_status: event.processingStatus,
        event_key: event.eventKey ?? null,
      },
      { onConflict: 'event_key', ignoreDuplicates: true }
    )
  } catch (err) {
    console.warn('[whatsapp-webhook] Audit event warning:', err instanceof Error ? err.message : err)
  }
}

async function persistMessageStatus(
  supabase: SupabaseClient,
  st: ParsedMessageStatus
): Promise<'inserted' | 'duplicate'> {
  const { data: existingMsg } = await supabase
    .from('whatsapp_messages')
    .select('id, conversation_id, delivery_status')
    .eq('wa_message_id', st.waMessageId)
    .maybeSingle()

  const { data: insertedStatusRows, error: statusErr } = await supabase
    .from('whatsapp_message_status')
    .upsert(
      {
        message_id: existingMsg?.id ?? null,
        conversation_id: existingMsg?.conversation_id ?? null,
        wa_message_id: st.waMessageId,
        waba_id: st.wabaId,
        phone_number_id: st.phoneNumberId,
        recipient_phone: st.recipientPhone || null,
        status: st.status,
        status_timestamp: st.statusTimestamp,
        event_key: st.eventKey,
        conversation_origin: st.conversationOrigin,
        pricing_category: st.pricingCategory,
        pricing_billable: st.pricingBillable,
        error_code: st.errorCode,
        error_title: st.errorTitle,
        error_message: st.errorMessage,
        error_details: st.errorDetails,
        raw_payload: st.rawPayload,
      },
      { onConflict: 'event_key', ignoreDuplicates: true }
    )
    .select('id')

  if (statusErr) {
    throw new Error(`Failed to persist WhatsApp message status: ${statusErr.message}`)
  }

  if (!insertedStatusRows || insertedStatusRows.length === 0) {
    return 'duplicate'
  }

  // Update parent whatsapp_messages record if present and status moves forward (or fails/deletes)
  if (existingMsg?.id) {
    const currentRank = STATUS_RANK[existingMsg.delivery_status] ?? 0
    const nextRank = STATUS_RANK[st.status] ?? 0
    const isAllowedTransition =
      nextRank >= currentRank || st.status === 'failed' || st.status === 'deleted'

    if (isAllowedTransition) {
      const msgUpdate: Record<string, unknown> = {
        delivery_status: st.status,
        status_updated_at: st.statusTimestamp,
      }
      if (st.status === 'sent') msgUpdate.sent_at = st.statusTimestamp
      if (st.status === 'delivered') msgUpdate.delivered_at = st.statusTimestamp
      if (st.status === 'read') msgUpdate.read_at = st.statusTimestamp
      if (st.status === 'failed') msgUpdate.failed_at = st.statusTimestamp
      if (st.errorCode) msgUpdate.error_code = st.errorCode
      if (st.errorMessage) msgUpdate.error_message = st.errorMessage

      const { error: msgUpdateErr } = await supabase
        .from('whatsapp_messages')
        .update(msgUpdate)
        .eq('id', existingMsg.id)

      if (msgUpdateErr) {
        console.warn('[whatsapp-webhook] Message status update warning:', msgUpdateErr.message)
      }
    }
  }

  return 'inserted'
}

export async function persistWhatsAppWebhookEvents(
  supabase: SupabaseClient,
  batch: ParsedWebhookBatch
): Promise<PersistSummary> {
  const summary: PersistSummary = {
    processedMessages: 0,
    duplicateMessages: 0,
    processedStatuses: 0,
    duplicateStatuses: 0,
  }

  for (const msg of batch.messages) {
    const outcome = await persistIncomingMessage(supabase, msg)
    await recordWebhookAuditEvent(supabase, {
      eventType: 'incoming_message',
      waMessageId: msg.waMessageId,
      wabaId: msg.wabaId,
      phoneNumberId: msg.phoneNumberId,
      messageStatus: 'received',
      eventTimestamp: msg.messageTimestamp,
      processingStatus: outcome === 'inserted' ? 'processed' : 'duplicate',
      eventKey: `msg:${msg.waMessageId}`,
    })
    if (outcome === 'inserted') {
      summary.processedMessages += 1
    } else {
      summary.duplicateMessages += 1
    }
  }

  for (const st of batch.statuses) {
    const outcome = await persistMessageStatus(supabase, st)
    await recordWebhookAuditEvent(supabase, {
      eventType: 'status_update',
      waMessageId: st.waMessageId,
      wabaId: st.wabaId,
      phoneNumberId: st.phoneNumberId,
      messageStatus: st.status,
      errorCode: st.errorCode,
      errorDetails: st.errorDetails,
      eventTimestamp: st.statusTimestamp,
      processingStatus: outcome === 'inserted' ? 'processed' : 'duplicate',
      eventKey: `st:${st.eventKey}`,
    })
    if (outcome === 'inserted') {
      summary.processedStatuses += 1
    } else {
      summary.duplicateStatuses += 1
    }
  }

  return summary
}
