import { NextRequest, NextResponse } from 'next/server'
import { authenticateClientRequest, supabaseAdmin } from '@/lib/ads/server-guard'

const TABLES = ['quotations', 'sows', 'agreements', 'invoices', 'marketing_reports', 'projects'] as const
const PUBLIC_FIELDS = new Set(('id doc_id client_id client contact phone email client_address project_id project_title project type title status created created_at published published_version published_at visibility_status viewed_at downloaded_at signed_at amount value total subtotal discount grand_total gst_rate tax due_date valid_until duration services objectives deliverables milestones payment confidentiality revisions exclusions jurisdiction custom_terms quotation_ref sow_ref effective_date end_date template_id items payment_schedule_id payment_schedule_obj paid_at').split(' '))
export async function GET(request: NextRequest) {
  const { session, errorResponse } = await authenticateClientRequest(request)
  if (!session) return errorResponse!
  const result: Record<string, any> = {}
  const allowedDocuments = new Map<string, string>()
  await Promise.all(TABLES.map(async table => {
    let query = supabaseAdmin!.from(table).select('*').eq('client_id', session.clientId)
    if (table !== 'projects') query = query.eq('published', true).or('visibility_status.is.null,visibility_status.neq.hidden')
    const { data, error } = await query
    result[table] = { data: error ? [] : (data || []).map(row => {
      if (table !== 'projects') allowedDocuments.set(row.id, ({ quotations: 'Quotation', sows: 'SOW', agreements: 'Agreement', invoices: 'Invoice', marketing_reports: 'Marketing' } as Record<string, string>)[table])
      const safe = Object.fromEntries(Object.entries(row).filter(([key]) => PUBLIC_FIELDS.has(key)))
      if (table === 'projects') {
        try {
          const stack = JSON.parse(row.stack || '{}')
          const fields = ['type', 'timeline', 'progress', 'milestones', 'pm', 'currentStage', 'sprintGoal']
          safe.stack = JSON.stringify(Object.fromEntries(fields.filter(key => key in stack).map(key => [key, stack[key]])))
        } catch { safe.stack = '{}' }
      }
      return safe
    }), error: error ? 'This section is temporarily unavailable' : null }
  }))
  // Never expose signing capabilities belonging to another client or an expired link.
  const ids = Array.from(allowedDocuments.keys())
  result.tokens = { data: [] }
  if (ids.length) {
    const { data } = await supabaseAdmin!.from('document_tokens').select('document_id,document_type,token,expires_at').in('document_id', ids).eq('status', 'active')
    result.tokens.data = (data || []).filter(row => allowedDocuments.get(row.document_id) === row.document_type && (!row.expires_at || new Date(row.expires_at).getTime() > Date.now()))
  }
  return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
}
