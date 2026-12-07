import { NextRequest, NextResponse } from 'next/server'
import { authenticateClientRequest, supabaseAdmin } from '@/lib/ads/server-guard'

const fields: Record<string, string> = {
  project_requirements: 'id,project_id,title,description,category,priority,due_date,allow_file,allow_link,allow_text,allow_multiple,is_required,status,created_at',
  project_files: 'id,project_id,name,file_path,category,version,visibility,uploaded_at',
  project_links: 'id,project_id,title,category,description,url,visibility,published_at',
  project_reports: 'id,project_id,title,report_type,file_path,version,visibility,uploaded_at',
  project_approvals: 'id,project_id,title,description,status,requested_at,approved_at,approved_by',
  project_milestones: 'id,project_id,title,description,status,order_index,created_at',
  project_tasks: 'id,project_id,milestone_id,title,description,assigned_to,due_date,priority,status,progress,created_at',
  project_announcements: 'id,project_id,title,content,visibility,created_at',
}
const publishedTables = new Set(['project_files', 'project_links', 'project_reports', 'project_announcements'])

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await authenticateClientRequest(request)
  if (!session) return errorResponse!
  const { data: projects, error } = await supabaseAdmin!.from('projects').select('id').eq('client_id', session.clientId)
  if (error) return NextResponse.json({ error: 'Workspace unavailable' }, { status: 503 })
  const ids = (projects || []).map(project => project.id)
  const result: Record<string, { data: any[]; error?: string }> = {}
  await Promise.all(Object.entries(fields).map(async ([table, columns]) => {
    if (!ids.length) { result[table] = { data: [] }; return }
    let query = supabaseAdmin!.from(table).select(columns).in('project_id', ids)
    if (publishedTables.has(table)) query = query.eq('visibility', 'Published to Client')
    // Never return staff-assigned tasks or their internal effort/cost metadata.
    if (table === 'project_tasks') query = query.is('assigned_employee_id', null).eq('assigned_to', session.email)
    const { data, error } = await query
    result[table] = { data: error ? [] : data || [], ...(error ? { error: 'This section is temporarily unavailable' } : {}) }
  }))
  // The legacy activity log has no publication field; it is staff-only.
  result.project_activity_timeline = { data: [] }
  const requirementIds = result.project_requirements.data.map(row => row.id)
  result.project_requirement_submissions = { data: [] }
  if (requirementIds.length) {
    const { data, error } = await supabaseAdmin!.from('project_requirement_submissions')
      .select('id,requirement_id,text_response,links,file_paths,submitted_by,submitted_at,feedback,feedback_at')
      .in('requirement_id', requirementIds).order('submitted_at', { ascending: false })
    result.project_requirement_submissions = { data: error ? [] : data || [], ...(error ? { error: 'Submissions unavailable' } : {}) }
  }
  return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
}
