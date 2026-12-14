export const ERP_TIMEZONE = 'Asia/Kolkata'

export function formatPaymentTimestamp(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const date = value instanceof Date ? value : new Date(String(value))
  if (Number.isNaN(date.getTime())) return undefined

  return date.toLocaleString('en-IN', {
    timeZone: ERP_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).replace(/\bat\b/i, 'at')
}

export function formatTimelineTimestamp(value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  const raw = String(value)
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw)
  const date = isDateOnly ? new Date(`${raw}T12:00:00+05:30`) : new Date(raw)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-IN', {
    timeZone: ERP_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(isDateOnly ? {} : { hour: '2-digit', minute: '2-digit', hour12: true }),
  })
}

export interface DocumentTimelineItem {
  action: string
  date: string
  timestamp: number
}

function documentEventKind(value: unknown): string {
  const event = String(value || '').toLowerCase().replace(/[\s-]+/g, '_')
  if (event.includes('signing_link') || event.includes('sent_to_client_for_e_signature')) return event.includes('cancel') ? 'link_cancelled' : 'link_created'
  if (event.includes('internal_review')) return 'internal_review'
  if (event.includes('unpublish')) return 'unpublished'
  if (event.includes('payment') || event.includes('paid')) return 'paid'
  if (event.includes('publish')) return 'published'
  if (event.includes('view')) return 'viewed'
  if (event.includes('download')) return 'downloaded'
  if (event.includes('sign')) return 'signed'
  if (event.includes('approv')) return 'approved'
  if (event.includes('reject') || event.includes('declin')) return 'rejected'
  if (event.includes('revision')) return 'revision'
  if (event.includes('creat') || event.includes('generat')) return 'created'
  if (event.includes('sent') || event.includes('share')) return 'sent'
  return event
}

export function buildDocumentTimeline(document: any): DocumentTimelineItem[] {
  const raw = document?.raw || document || {}
  const events: DocumentTimelineItem[] = []
  const representedKinds = new Set<string>()
  const addEvent = (action: string, value: unknown, kind: string) => {
    if (!value) return
    const date = String(value)
    const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(`${date}T00:00:00+05:30`).getTime()
      : new Date(date).getTime()
    if (Number.isNaN(timestamp)) return
    events.push({ action, date, timestamp })
    representedKinds.add(kind)
  }

  const eventLabels: Record<string, string> = {
    created: 'Document generated',
    published: 'Document published to Client Portal',
    viewed: 'Open logged (legacy)',
    internal_review: 'Submitted for internal review',
    link_created: 'Signing link created',
    link_cancelled: 'Signing link cancelled',
    unpublished: 'Document unpublished',
    downloaded: 'Download logged (legacy)',
    signed: 'Document signed',
    approved: 'Document approved',
    paid: 'Payment received — Invoice marked Paid',
    revision: 'Document changes requested',
    rejected: 'Document declined',
    sent: 'Share activity logged (legacy)',
  }

  const persistedEvents = Array.isArray(raw.documentTimeline)
    ? raw.documentTimeline
    : Array.isArray(raw.document_timeline) ? raw.document_timeline : []
  for (const entry of persistedEvents) {
    const kind = documentEventKind(entry.event)
    const action = eventLabels[kind] || String(entry.event || 'Document updated').replace(/[_-]+/g, ' ')
    if ((kind === 'viewed' && raw.viewed_at) || (kind === 'downloaded' && raw.downloaded_at)) continue
    addEvent(action, entry.created_at || entry.date, kind)
  }

  const paidAt = raw.payment_date || raw.paid_at
  const lifecycleEvents: Array<{ kind: string; action: string; date: unknown }> = [
    { kind: 'created', action: eventLabels.created, date: raw.created_at || raw.created },
    { kind: 'published', action: eventLabels.published, date: raw.published_at },
    { kind: 'viewed', action: 'PDF opened', date: raw.viewed_at },
    { kind: 'downloaded', action: 'PDF download served', date: raw.downloaded_at },
    { kind: 'signed', action: eventLabels.signed, date: raw.signed_at },
    { kind: 'paid', action: eventLabels.paid, date: paidAt },
  ]
  for (const event of lifecycleEvents) {
    if (!representedKinds.has(event.kind)) addEvent(event.action, event.date, event.kind)
  }

  if (Array.isArray(raw.history)) {
    for (const entry of raw.history) {
      const kind = documentEventKind(entry.action)
      if (kind === 'paid' && paidAt) continue
      if (representedKinds.has(kind) && !(/^(Sent via |PDF .* previous publication)/i.test(String(entry.action)))) continue
      addEvent(String(entry.action || 'Document updated'), entry.timestamp || entry.date, kind)
    }
  }

  return events.sort((left, right) => right.timestamp - left.timestamp)
}

export function formatMeetingDate(value: unknown): string {
  if (!value) return ''
  const raw = String(value).slice(0, 10)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T12:00:00+05:30`)
    : new Date(String(value))
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-IN', {
    timeZone: ERP_TIMEZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatMeetingTime(value: unknown): string {
  if (!value) return ''
  const raw = String(value).trim()
  const match = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?/)
  if (match) {
    let hour = Number(match[1])
    const minute = match[2]
    const suffix = hour >= 12 ? 'PM' : 'AM'
    hour = hour % 12 || 12
    return `${String(hour).padStart(2, '0')}:${minute} ${suffix}`
  }

  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('en-IN', {
    timeZone: ERP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

export function extractMeetingNotes(value: unknown): string {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return ''
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return extractMeetingNotes(JSON.parse(trimmed))
      } catch {
        return ''
      }
    }
    return trimmed
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of ['value', 'notes', 'agenda', 'additional_notes', 'additionalNotes']) {
      const candidate = extractMeetingNotes(record[key])
      if (candidate) return candidate
    }
  }

  return ''
}
