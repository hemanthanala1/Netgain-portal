export interface ParsedIncomingMessage {
  wabaId: string | null
  phoneNumberId: string
  displayPhoneNumber: string | null
  waMessageId: string
  customerPhone: string
  customerName: string | null
  messageType: string
  content: string
  mediaId: string | null
  mediaMimeType: string | null
  mediaSha256: string | null
  mediaFilename: string | null
  replyToWaMessageId: string | null
  messageTimestamp: string
  rawPayload: Record<string, unknown>
}

export interface ParsedMessageStatus {
  wabaId: string | null
  phoneNumberId: string
  waMessageId: string
  recipientPhone: string
  status: string
  statusTimestamp: string
  eventKey: string
  conversationOrigin: string | null
  pricingCategory: string | null
  pricingBillable: boolean | null
  errorCode: string | null
  errorTitle: string | null
  errorMessage: string | null
  errorDetails: unknown
  rawPayload: Record<string, unknown>
}

export interface ParsedWebhookBatch {
  isWhatsAppObject: boolean
  messages: ParsedIncomingMessage[]
  statuses: ParsedMessageStatus[]
}

function parseMetaUnixTimestamp(tsValue: unknown): { iso: string; raw: string } {
  const raw = String(tsValue ?? '').trim()
  const seconds = Number(raw)
  if (Number.isFinite(seconds) && seconds > 0) {
    return { iso: new Date(seconds * 1000).toISOString(), raw }
  }
  const nowIso = new Date().toISOString()
  return { iso: nowIso, raw: raw || String(Math.floor(Date.now() / 1000)) }
}

function extractMessageDetails(msg: Record<string, any>): {
  messageType: string
  content: string
  mediaId: string | null
  mediaMimeType: string | null
  mediaSha256: string | null
  mediaFilename: string | null
} {
  const messageType = typeof msg.type === 'string' && msg.type ? msg.type : 'unknown'

  switch (messageType) {
    case 'text': {
      return {
        messageType,
        content: String(msg.text?.body ?? ''),
        mediaId: null,
        mediaMimeType: null,
        mediaSha256: null,
        mediaFilename: null,
      }
    }
    case 'image':
    case 'video':
    case 'audio':
    case 'document':
    case 'sticker': {
      const media = msg[messageType] || {}
      const filename = typeof media.filename === 'string' ? media.filename : null
      const caption = typeof media.caption === 'string' ? media.caption.trim() : ''
      const fallbackLabel = filename ? `[${messageType}: ${filename}]` : `[${messageType}]`
      return {
        messageType,
        content: caption || fallbackLabel,
        mediaId: typeof media.id === 'string' ? media.id : null,
        mediaMimeType: typeof media.mime_type === 'string' ? media.mime_type : null,
        mediaSha256: typeof media.sha256 === 'string' ? media.sha256 : null,
        mediaFilename: filename,
      }
    }
    case 'interactive': {
      const interactive = msg.interactive || {}
      const title =
        interactive.button_reply?.title ||
        interactive.list_reply?.title ||
        interactive.nfm_reply?.body ||
        ''
      const description = interactive.list_reply?.description || ''
      const combined = [title, description].filter(Boolean).join(' — ')
      return {
        messageType,
        content: combined || '[interactive]',
        mediaId: null,
        mediaMimeType: null,
        mediaSha256: null,
        mediaFilename: null,
      }
    }
    case 'button': {
      return {
        messageType,
        content: String(msg.button?.text || msg.button?.payload || '[button]'),
        mediaId: null,
        mediaMimeType: null,
        mediaSha256: null,
        mediaFilename: null,
      }
    }
    case 'location': {
      const loc = msg.location || {}
      const parts = [
        loc.name,
        loc.address,
        loc.latitude !== undefined && loc.longitude !== undefined
          ? `${loc.latitude}, ${loc.longitude}`
          : '',
      ].filter(Boolean)
      return {
        messageType,
        content: parts.join(' | ') || '[location]',
        mediaId: null,
        mediaMimeType: null,
        mediaSha256: null,
        mediaFilename: null,
      }
    }
    case 'contacts': {
      const contacts = Array.isArray(msg.contacts) ? msg.contacts : []
      const names = contacts
        .map((c: any) => c?.name?.formatted_name || c?.phones?.[0]?.phone)
        .filter(Boolean)
      return {
        messageType,
        content: names.length ? `Contacts: ${names.join(', ')}` : '[contacts]',
        mediaId: null,
        mediaMimeType: null,
        mediaSha256: null,
        mediaFilename: null,
      }
    }
    case 'reaction': {
      const emoji = msg.reaction?.emoji || ''
      return {
        messageType,
        content: emoji ? `Reacted ${emoji}` : '[reaction removed]',
        mediaId: null,
        mediaMimeType: null,
        mediaSha256: null,
        mediaFilename: null,
      }
    }
    case 'system': {
      return {
        messageType,
        content: String(msg.system?.body || '[system update]'),
        mediaId: null,
        mediaMimeType: null,
        mediaSha256: null,
        mediaFilename: null,
      }
    }
    default: {
      const errDetail = Array.isArray(msg.errors) && msg.errors[0]?.title
        ? `: ${msg.errors[0].title}`
        : ''
      return {
        messageType,
        content: `[${messageType}${errDetail}]`,
        mediaId: null,
        mediaMimeType: null,
        mediaSha256: null,
        mediaFilename: null,
      }
    }
  }
}

/**
 * Parses a Meta WhatsApp Cloud API webhook payload into normalized
 * incoming messages and status updates without throwing on optional fields.
 */
export function parseMetaWebhookPayload(payload: unknown): ParsedWebhookBatch {
  if (!payload || typeof payload !== 'object') {
    return { isWhatsAppObject: false, messages: [], statuses: [] }
  }

  const root = payload as Record<string, any>
  if (root.object !== 'whatsapp_business_account') {
    return { isWhatsAppObject: false, messages: [], statuses: [] }
  }

  const entries = Array.isArray(root.entry) ? root.entry : []
  const messages: ParsedIncomingMessage[] = []
  const statuses: ParsedMessageStatus[] = []

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    const wabaId = typeof entry.id === 'string' && entry.id ? entry.id : null
    const changes = Array.isArray(entry.changes) ? entry.changes : []

    for (const change of changes) {
      if (!change || typeof change !== 'object') continue
      if (change.field && change.field !== 'messages') continue

      const value = change.value
      if (!value || typeof value !== 'object') continue

      const metadata = value.metadata || {}
      const phoneNumberId = String(metadata.phone_number_id || '').trim()
      if (!phoneNumberId) continue

      const displayPhoneNumber =
        typeof metadata.display_phone_number === 'string' ? metadata.display_phone_number : null

      // Build wa_id -> profile name lookup from contacts array
      const contactNames = new Map<string, string>()
      if (Array.isArray(value.contacts)) {
        for (const contact of value.contacts) {
          const waId = String(contact?.wa_id || '').trim()
          const profileName = String(contact?.profile?.name || '').trim()
          if (waId && profileName) {
            contactNames.set(waId, profileName)
          }
        }
      }

      // Incoming messages
      if (Array.isArray(value.messages)) {
        for (const msg of value.messages) {
          if (!msg || typeof msg !== 'object') continue
          const waMessageId = String(msg.id || '').trim()
          const customerPhone = String(msg.from || '').trim()
          if (!waMessageId || !customerPhone) continue

          const parsedTs = parseMetaUnixTimestamp(msg.timestamp)
          const details = extractMessageDetails(msg)
          const replyToWaMessageId =
            typeof msg.context?.id === 'string' && msg.context.id ? msg.context.id : null

          messages.push({
            wabaId,
            phoneNumberId,
            displayPhoneNumber,
            waMessageId,
            customerPhone,
            customerName: contactNames.get(customerPhone) || null,
            messageType: details.messageType,
            content: details.content,
            mediaId: details.mediaId,
            mediaMimeType: details.mediaMimeType,
            mediaSha256: details.mediaSha256,
            mediaFilename: details.mediaFilename,
            replyToWaMessageId,
            messageTimestamp: parsedTs.iso,
            rawPayload: msg as Record<string, unknown>,
          })
        }
      }

      // Delivery / read / failure status updates
      if (Array.isArray(value.statuses)) {
        for (const st of value.statuses) {
          if (!st || typeof st !== 'object') continue
          const waMessageId = String(st.id || '').trim()
          const statusValue = String(st.status || '').trim().toLowerCase()
          const recipientPhone = String(st.recipient_id || '').trim()
          if (!waMessageId || !statusValue) continue

          const parsedTs = parseMetaUnixTimestamp(st.timestamp)
          const firstErr = Array.isArray(st.errors) && st.errors.length > 0 ? st.errors[0] : null
          const errorCode = firstErr?.code !== undefined ? String(firstErr.code) : null
          const errorTitle = typeof firstErr?.title === 'string' ? firstErr.title : null
          const errorMessage =
            typeof firstErr?.error_data?.details === 'string'
              ? firstErr.error_data.details
              : typeof firstErr?.message === 'string'
                ? firstErr.message
                : errorTitle

          const eventKey = `${waMessageId}:${statusValue}:${parsedTs.raw}:${recipientPhone}:${errorCode ?? ''}`

          statuses.push({
            wabaId,
            phoneNumberId,
            waMessageId,
            recipientPhone,
            status: statusValue,
            statusTimestamp: parsedTs.iso,
            eventKey,
            conversationOrigin:
              typeof st.conversation?.origin?.type === 'string'
                ? st.conversation.origin.type
                : null,
            pricingCategory:
              typeof st.pricing?.category === 'string' ? st.pricing.category : null,
            pricingBillable:
              typeof st.pricing?.billable === 'boolean' ? st.pricing.billable : null,
            errorCode,
            errorTitle,
            errorMessage,
            errorDetails: firstErr ?? null,
            rawPayload: st as Record<string, unknown>,
          })
        }
      }
    }
  }

  return { isWhatsAppObject: true, messages, statuses }
}
