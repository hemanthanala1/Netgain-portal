import { NextRequest, NextResponse } from 'next/server'
import { authenticateClientRequest, supabaseAdmin } from '@/lib/ads/server-guard'
import { clientNotificationKeys } from '@/lib/client-notification-access'

const headers = { 'Cache-Control': 'private, no-store' }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export async function POST(request: NextRequest) {
  const { session, errorResponse } = await authenticateClientRequest(request)
  if (!session) return errorResponse!
  const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers })
  try {
    const body = await request.json()
    if (!body || !['create', 'reply', 'close'].includes(body.action)) return fail('Invalid action')
    if ((body.action === 'reply' || body.requestId != null) &&
      (typeof body.requestId !== 'string' || !uuid.test(body.requestId))) return fail('Invalid request identifier')
    const keys = await clientNotificationKeys(session.clientId)
    let ticket: any = null
    if (body.action !== 'create') {
      if (typeof body.ticketId !== 'string') return fail('Invalid ticket')
      const result = await supabaseAdmin!.from('client_notifications').select('id,project_id,status')
        .eq('id', body.ticketId).eq('type', 'support').in('client_id', keys).maybeSingle()
      if (result.error || !result.data) return fail('Ticket unavailable', 404)
      ticket = result.data
    }
    const projectId = ticket ? ticket.project_id : body.projectId
    if (projectId) {
      if (typeof projectId !== 'string') return fail('Invalid project')
      const { data, error } = await supabaseAdmin!.from('projects').select('id').eq('id', projectId).eq('client_id', session.clientId).maybeSingle()
      if (error || !data) return fail('Project unavailable', 403)
    }
    const attachments = body.attachments ?? []
    if (!Array.isArray(attachments) || attachments.length > 10) return fail('Too many attachments')
    const safeAttachments = []
    for (const file of attachments) {
      if (!projectId || typeof file?.name !== 'string' || file.name.length > 255 || typeof file.url !== 'string' || !file.url.startsWith('/api/project-files/download?path=')) return fail('Invalid attachment')
      const { data, error } = await supabaseAdmin!.from('project_files').select('id').eq('project_id', projectId)
        .eq('file_path', file.url).eq('visibility', 'Published to Client').limit(1)
      if (error || !data?.length) return fail('Attachment unavailable', 403)
      safeAttachments.push({ name: file.name, url: file.url, provider: 'internal' })
    }
    const message = typeof body.message === 'string' ? body.message.trim() : ''
    if (message.length > 20000 || (body.action !== 'close' && !message && !safeAttachments.length)) return fail('Enter a message up to 20,000 characters')
    if (body.action === 'create') {
      const title = typeof body.title === 'string' ? body.title.trim() : ''
      if (!title || title.length > 200 || !message) return fail('Enter a subject and description')
      if (!['low', 'medium', 'high', 'urgent'].includes(body.priority)) return fail('Invalid priority')
      if (typeof body.requestType !== 'string' || !/^[a-z_ -]{1,50}$/i.test(body.requestType)) return fail('Invalid request type')
      const { error } = await supabaseAdmin!.from('client_notifications').insert({
        ...(body.requestId ? { id: body.requestId } : {}),
        client_id: session.clientId, title, message, type: 'support', status: 'open', is_read: false,
        priority: body.priority, project_id: projectId || null, request_type: body.requestType, attachments: safeAttachments,
        timeline: [{ event: 'Ticket created', date: new Date().toISOString(), by: session.name || session.email }]
      })
      // A retry after a lost response must never create two tickets or edit an existing one.
      if (error?.code === '23505' && body.requestId) {
        const { data, error: lookupError } = await supabaseAdmin!.from('client_notifications')
          .select('title,message,project_id,request_type,attachments')
          .eq('id', body.requestId).eq('type', 'support').eq('client_id', session.clientId).maybeSingle()
        if (lookupError) throw lookupError
        if (!data || data.title !== title || data.message !== message || data.project_id !== (projectId || null) ||
          data.request_type !== body.requestType || !Array.isArray(data.attachments) ||
          data.attachments.length !== safeAttachments.length ||
          safeAttachments.some((file, i) => file.url !== data.attachments[i]?.url || file.name !== data.attachments[i]?.name))
          return fail('Could not confirm the previous request. Check your requests before trying again.', 409)
        return NextResponse.json({ success: true, replayed: true }, { headers })
      }
      if (error) throw error
    } else {
      const { data, error } = await supabaseAdmin!.rpc('portal_support_action', {
        p_ticket: ticket.id, p_keys: keys, p_actor_id: session.clientAccountId, p_actor_name: session.name || session.email,
        p_role: 'client', p_message: message, p_attachments: safeAttachments, p_request: body.requestId || null,
        p_action: body.action, p_wait: false
      })
      if (error?.code === 'P0001') return fail(error.message, 409)
      if (error) throw error
      return NextResponse.json({ success: true, status: data.status, replayed: data.replayed }, { headers })
    }
    return NextResponse.json({ success: true }, { headers })
  } catch { return fail('Unable to save support request', 503) }
}
