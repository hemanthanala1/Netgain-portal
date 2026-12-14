import type { SupabaseClient } from '@supabase/supabase-js'

const tracked = new Set(['quotations', 'sows', 'agreements', 'invoices', 'marketing_reports'])

export async function recordServedDocumentPdf(
  db: SupabaseClient,
  table: string,
  row: { id: string; published_at?: string | null; viewed_at?: string | null; downloaded_at?: string | null },
  audience: 'staff' | 'client' | 'link',
  download: boolean,
) {
  if (audience === 'staff' || !tracked.has(table)) return
  const field = download ? 'downloaded_at' : 'viewed_at'
  if (row[field]) return
  // Only stamp the served publication, and don't overwrite the first confirmed PDF request.
  let query = db.from(table).update({ [field]: new Date().toISOString() })
    .eq('id', row.id).eq('published', true).is(field, null)
    .or('visibility_status.is.null,visibility_status.neq.hidden')
  query = row.published_at ? query.eq('published_at', row.published_at) : query.is('published_at', null)
  const { error } = await query
  if (error) throw error
}
