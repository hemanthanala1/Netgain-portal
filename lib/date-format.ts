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
