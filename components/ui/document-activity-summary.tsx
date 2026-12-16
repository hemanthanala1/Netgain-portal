import { formatTimelineTimestamp } from '@/lib/date-format'

type DocumentActivityFields = {
  published?: boolean | null
  visibility_status?: string | null
  published_version?: number | null
  published_at?: string | null
  viewed_at?: string | null
  downloaded_at?: string | null
  signed_at?: string | null
}

export function DocumentVisibilityHint({ document }: { document: DocumentActivityFields }) {
  if (!document.published) return null
  return <p className="mt-1 text-xs leading-tight text-muted-foreground">
    {document.visibility_status === 'hidden' ? 'Hidden from clients' : 'Published'}
  </p>
}

export function DocumentActivitySummary({ document }: { document: DocumentActivityFields }) {
  const events = [
    ['Published version', document.published ? 'v' + (document.published_version || 1) : ''],
    ['Published', formatTimelineTimestamp(document.published_at)],
    ['PDF opened', formatTimelineTimestamp(document.viewed_at)],
    ['PDF download served', formatTimelineTimestamp(document.downloaded_at)],
    ['Signed', formatTimelineTimestamp(document.signed_at)],
  ].filter(([, value]) => Boolean(value))

  if (events.length === 0) return null
  return (
    <section className="min-w-0 space-y-2 rounded-lg border border-border bg-muted/20 p-3">
      <h3 className="text-xs font-semibold">Publication and activity</h3>
      <dl className="space-y-1.5 text-xs">
        {events.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-3 gap-y-1">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
