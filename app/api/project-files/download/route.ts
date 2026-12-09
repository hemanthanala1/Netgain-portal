import { NextRequest, NextResponse } from 'next/server'
import { authorizeProjectFile } from '@/lib/project-file-access'
import { authenticateClientRequest, authenticateStaffRequest, supabaseAdmin } from '@/lib/ads/server-guard'
import { clientNotificationKeys } from '@/lib/client-notification-access'

export async function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get('path') || ''
  if (!/^[a-zA-Z0-9_-]+\/[a-f0-9-]+\.[a-z0-9]+$/.test(key)) return NextResponse.json({ error: 'Invalid file' }, { status: 400 })
  const projectId = key.split('/')[0]
  const denied = await authorizeProjectFile(request, projectId)
  if (denied) return denied
  const staff = await authenticateStaffRequest(request, 'projects:read')
  if (!staff.user) {
    const url = `/api/project-files/download?path=${encodeURIComponent(key)}`
    const results = await Promise.all(['project_files', 'project_reports'].map(table =>
      supabaseAdmin!.from(table).select('id').eq('project_id', projectId).eq('file_path', url).eq('visibility', 'Published to Client').limit(1)))
    let authorized = results.some(result => !result.error && result.data?.length)

    if (!authorized) {
      const client = await authenticateClientRequest(request)
      if (client.session) {
        const reqRes = await supabaseAdmin!.from('project_requirements').select('id').eq('project_id', projectId)
        const reqIds = (reqRes.data || []).map((r: { id: string }) => r.id)
        if (reqIds.length) {
          const subRes = await supabaseAdmin!.from('project_requirement_submissions')
            .select('id,file_paths')
            .in('requirement_id', reqIds)
            .contains('file_paths', [url])
            .limit(1)
          if (!subRes.error && subRes.data?.length) authorized = true
        }
        if (!authorized) {
          const keys = await clientNotificationKeys(client.session.clientId)
          const ticketRes = await supabaseAdmin!.from('client_notifications')
            .select('id,attachments')
            .eq('project_id', projectId)
            .eq('type', 'support')
            .in('client_id', keys)
          const tickets = ticketRes.data || []
          if (tickets.some((t: any) => Array.isArray(t.attachments) && t.attachments.some((a: any) => a?.url === url))) {
            authorized = true
          } else if (tickets.length) {
            const msgRes = await supabaseAdmin!.from('support_messages')
              .select('id,attachments')
              .in('ticket_id', tickets.map((t: any) => t.id))
            if (!msgRes.error && (msgRes.data || []).some((m: any) => Array.isArray(m.attachments) && m.attachments.some((a: any) => a?.url === url))) {
              authorized = true
            }
          }
        }
      }
    }

    if (!authorized) return NextResponse.json({ error: 'File is not published to this client' }, { status: 403 })
  }
  const { data, error } = await supabaseAdmin!.storage.from('project-files-private').createSignedUrl(key, 60, { download: true })
  if (error || !data) return NextResponse.json({ error: 'File unavailable' }, { status: 404 })
  const response = NextResponse.redirect(data.signedUrl)
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}
