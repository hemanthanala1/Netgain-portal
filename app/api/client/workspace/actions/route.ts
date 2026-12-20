import { after, NextRequest, NextResponse } from 'next/server'
import { authenticateClientRequest, supabaseAdmin } from '@/lib/ads/server-guard'
import { dispatchPendingPushJobs } from '@/lib/push-dispatch'

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await authenticateClientRequest(request)
  if (!session) return errorResponse!
  const headers = { 'Cache-Control': 'private, no-store' }
  const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers })
  try {
    const body = await request.json()
    if (!['submit', 'approve', 'reject'].includes(body.action) || typeof body.id !== 'string') return fail('Invalid workspace action')
    const table = body.action === 'submit' ? 'project_requirements' : 'project_approvals'
    const { data: record, error } = await supabaseAdmin!.from(table).select('*').eq('id', body.id).maybeSingle()
    if (error || !record) return fail('Record unavailable', 404)
    const project = await supabaseAdmin!.from('projects').select('id').eq('id', record.project_id).eq('client_id', session.clientId).maybeSingle()
    if (project.error || !project.data) return fail('Record unavailable', 404)
    if (body.action !== 'submit') {
      const { data, error } = await supabaseAdmin!.from('project_approvals').update({
        status: body.action === 'approve' ? 'Approved' : 'Rejected', approved_at: new Date().toISOString(), approved_by: session.name || session.email
      }).eq('id', record.id).eq('project_id', record.project_id).eq('status', 'Pending').select('id')
      if (error) throw error
      if (!data?.length) return fail('This approval has already been decided. Refresh to see its status.', 409)
      after(() => { void dispatchPendingPushJobs().catch(err => console.warn('[workspace/actions] push dispatch failed:', err)) })
      return NextResponse.json({ success: true }, { headers })
    }
    const text = typeof body.text === 'string' ? body.text.trim() : ''
    const notes = typeof body.notes === 'string' ? body.notes.trim() : ''
    const links = body.links ?? [], files = body.files ?? []
    if (text.length > 20000 || notes.length > 5000 || !Array.isArray(links) || !Array.isArray(files) || links.length > 20 || files.length > 10) return fail('Submission exceeds the allowed size')
    if (!text && !links.length && !files.length) return fail('Add a response, link or file')
    if ((text && !record.allow_text) || (links.length && !record.allow_link) || (files.length && !record.allow_file)) return fail('This response type is not enabled for this requirement')
    if (!record.allow_multiple && (files.length > 1 || links.length > 1)) return fail('Only one file and one link are allowed')
    for (const link of links) {
      if (typeof link !== 'string' || link.length > 2048) return fail('Invalid link')
      try { if (!['https:', 'http:'].includes(new URL(link).protocol)) return fail('Use an HTTP or HTTPS link') } catch { return fail('Invalid link') }
    }
    for (const url of files) {
      if (typeof url !== 'string' || !url.startsWith('/api/project-files/download?path=')) return fail('Invalid file')
      const file = await supabaseAdmin!.from('project_files').select('id').eq('project_id', record.project_id).eq('file_path', url).eq('visibility', 'Published to Client').limit(1)
      if (file.error || !file.data?.length) return fail('File unavailable', 403)
    }
    const result = await supabaseAdmin!.rpc('portal_submit_requirement', {
      p_requirement_id: record.id, p_client_id: session.clientId, p_submitted_by: session.name || session.email,
      p_text: text, p_notes: notes, p_links: links, p_files: files
    })
    if (result.error?.code === 'P0001') return fail('This requirement is no longer accepting submissions. Refresh its status.', 409)
    if (result.error) throw result.error
    after(() => { void dispatchPendingPushJobs().catch(err => console.warn('[workspace/actions] push dispatch failed:', err)) })
    return NextResponse.json({ success: true }, { headers })
  } catch { return fail('Unable to save this action. Please try again.', 503) }
}
