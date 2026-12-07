import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { authorizeProjectFile } from '@/lib/project-file-access'
import { authenticateClientRequest, authenticateStaffRequest, supabaseAdmin } from '@/lib/ads/server-guard'

const MAX_SIZE = 20 * 1024 * 1024
const TYPES: Record<string, string[]> = {
  pdf: ['application/pdf'], png: ['image/png'], jpg: ['image/jpeg'], jpeg: ['image/jpeg'],
  webp: ['image/webp'], txt: ['text/plain'], csv: ['text/csv', 'application/vnd.ms-excel'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  zip: ['application/zip', 'application/x-zip-compressed'], mp4: ['video/mp4'],
}
export async function POST(request: NextRequest) {
  if (Number(request.headers.get('content-length')) > MAX_SIZE + 65536) return NextResponse.json({ error: 'File exceeds 20 MB' }, { status: 413 })
  try {
    const form = await request.formData()
    const projectId = String(form.get('projectId') || '')
    const denied = await authorizeProjectFile(request, projectId, true)
    if (denied) return denied
    const file = form.get('file')
    if (!(file instanceof File) || !file.size || file.size > MAX_SIZE) return NextResponse.json({ error: 'Choose a file up to 20 MB' }, { status: 400 })
    const extension = file.name.split('.').pop()?.toLowerCase() || ''
    if (!TYPES[extension]?.includes(file.type)) return NextResponse.json({ error: 'Unsupported file type' }, { status: 400 })
    if (!supabaseAdmin) return NextResponse.json({ error: 'Storage unavailable' }, { status: 503 })
    // A dedicated private bucket avoids silently changing existing public links.
    const { data: bucket, error: bucketError } = await supabaseAdmin.storage.getBucket('project-files-private')
    if (bucketError || !bucket || bucket.public) return NextResponse.json({ error: 'Private project storage must be configured' }, { status: 503 })
    const key = `${projectId}/${randomUUID()}.${extension}`
    const { error } = await supabaseAdmin.storage.from('project-files-private').upload(key, await file.arrayBuffer(), { contentType: file.type, upsert: false })
    if (error) throw error
    const url = `/api/project-files/download?path=${encodeURIComponent(key)}`
    const staff = await authenticateStaffRequest(request, 'projects:update')
    if (!staff.user) {
      const { session } = await authenticateClientRequest(request)
      if (!session) throw new Error('Client session expired')
      const record = await supabaseAdmin.from('project_files').insert({
        project_id: projectId, name: file.name, file_path: url, category: String(form.get('category') || 'Other Documents').slice(0, 100), version: 1,
        visibility: 'Published to Client', uploaded_by: session.name || session.email
      })
      if (record.error) {
        await supabaseAdmin.storage.from('project-files-private').remove([key])
        throw record.error
      }
    }
    return NextResponse.json({ success: true, url: `/api/project-files/download?path=${encodeURIComponent(key)}`, storageType: 'supabase', fileName: file.name })
  } catch (error) {
    console.error('[Project upload]', error)
    return NextResponse.json({ error: 'Could not upload file' }, { status: 500 })
  }
}
