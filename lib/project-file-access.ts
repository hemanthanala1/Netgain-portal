import { NextRequest, NextResponse } from 'next/server'
import { authenticateClientRequest, authenticateStaffRequest, supabaseAdmin } from './ads/server-guard'

export async function authorizeProjectFile(request: NextRequest, projectId: string, write = false) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(projectId)) return NextResponse.json({ error: 'Invalid project' }, { status: 400 })
  const staff = await authenticateStaffRequest(request, write ? 'projects:update' : 'projects:read')
  if (staff.user) return null
  const client = await authenticateClientRequest(request)
  if (!client.session) return client.errorResponse!
  const { data, error } = await supabaseAdmin!.from('projects').select('id').eq('id', projectId).eq('client_id', client.session.clientId).maybeSingle()
  if (error || !data) return NextResponse.json({ error: 'Project access denied' }, { status: 403 })
  return null
}
