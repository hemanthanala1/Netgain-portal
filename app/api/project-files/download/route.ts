import { NextRequest, NextResponse } from 'next/server'
import { authorizeProjectFile } from '@/lib/project-file-access'
import { authenticateStaffRequest, supabaseAdmin } from '@/lib/ads/server-guard'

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
    if (!results.some(result => !result.error && result.data?.length)) return NextResponse.json({ error: 'File is not published to this client' }, { status: 403 })
  }
  const { data, error } = await supabaseAdmin!.storage.from('project-files-private').createSignedUrl(key, 60, { download: true })
  if (error || !data) return NextResponse.json({ error: 'File unavailable' }, { status: 404 })
  const response = NextResponse.redirect(data.signedUrl)
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}
