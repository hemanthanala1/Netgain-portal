import { authenticateClientRequest, authenticateStaffRequest } from '@/lib/ads/server-guard'
export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { GoogleDriveClient } from '@/lib/google-drive'
import { resolveWorkspaceDriveOwner, summarizeWorkspaceDrive } from '@/lib/google-drive-workspace-state'
import { mapGoogleFileToItem } from '@/lib/storage-provider'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const supabaseAdmin = createClient(
  supabaseUrl.startsWith('http') ? supabaseUrl : `https://${supabaseUrl}.supabase.co`,
  supabaseServiceKey
)

async function driveSettings() {
  const {data,error}=await supabaseAdmin.from('company_settings').select('storage').order('updated_at',{ascending:false}).limit(1).maybeSingle()
  if(error) throw Error('Cannot verify Drive settings')
  return data?.storage || {}
}

// Helper to authenticate user
async function authenticate(request: NextRequest, requestProjectId?: string | null, jsonAction?: string | null) {
  const authorization = request.headers.get('authorization') || ''
  if (!/^Bearer\s+client:/i.test(authorization)) {
    const { user } = await authenticateStaffRequest(request, 'projects')
    if (user) return { id: user.id, email: user.email, isClient: false }
  }
  const { session } = await authenticateClientRequest(request)
  if (!session) return null

  const action = request.nextUrl.searchParams.get('action') || 'list'
  const isWorkspaceRead = request.method === 'GET'
    && (action === 'workspace-status' || action === 'list' || action === 'download' || action === 'dashboard' || action === 'permissions')
  const isFileUpload = request.method === 'POST'
    && request.headers.get('content-type')?.includes('multipart/form-data')
  const isClientShareAction = request.method === 'POST'
    && (jsonAction === 'share' || jsonAction === 'remove-permission')
  if (!isWorkspaceRead && !isFileUpload && !isClientShareAction) return null

  const projectId = requestProjectId || request.nextUrl.searchParams.get('projectId')
  if (!projectId) return null

  const { data: project, error: projectError } = await supabaseAdmin
    .from('projects')
    .select('id')
    .eq('id', projectId)
    .eq('client_id', session.clientId)
    .maybeSingle()
  if (projectError) throw new Error(`Failed to verify client project: ${projectError.message}`)
  if (!project) return null

  if (action !== 'download') {
    return { id: session.clientAccountId, email: session.email, isClient: true, clientId: session.clientId }
  }

  const fileId = request.nextUrl.searchParams.get('fileId')
  if (!fileId) return null
  const results = await Promise.all(['project_files', 'project_reports'].map(table => supabaseAdmin.from(table).select('file_path').eq('project_id', projectId).eq('visibility', 'Published to Client')))
  const published = results.some(result => result.data?.some(row => {
    try {
      const url = new URL(row.file_path)
      if (!['drive.google.com', 'docs.google.com'].includes(url.hostname)) return false
      return (url.pathname.match(/\/d\/([^/]+)/)?.[1] || url.searchParams.get('id')) === fileId
    } catch { return false }
  }))
  return published ? { id: session.clientAccountId, email: session.email, isClient: true, clientId: session.clientId } : null
}

async function isProjectWorkspaceItem(
  client: GoogleDriveClient,
  projectId: string,
  itemId: string,
  foldersOnly: boolean = false
): Promise<boolean> {
  const { data: mappings, error } = await supabaseAdmin
    .from('project_drive_mapping')
    .select('folder_id')
    .eq('project_id', projectId)
  if (error) throw new Error(`Failed to load project Drive folders: ${error.message}`)

  const workspaceFolders = new Set((mappings || []).map(mapping => mapping.folder_id))
  if (workspaceFolders.has(itemId)) return true
  if (workspaceFolders.size === 0) return false

  const accessToken = await client.getValidAccessToken()
  const pending: Array<{ id: string; isStart: boolean }> = [{ id: itemId, isStart: true }]
  const visited = new Set<string>()
  while (pending.length > 0 && visited.size < 25) {
    const current = pending.shift()!
    if (visited.has(current.id)) continue
    visited.add(current.id)

    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(current.id)}?fields=id,mimeType,parents,trashed`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    )
    if (!response.ok) return false

    const metadata = await response.json()
    if (metadata.trashed) return false
    if ((foldersOnly || !current.isStart) && metadata.mimeType !== 'application/vnd.google-apps.folder') return false
    const parents = Array.isArray(metadata.parents) ? metadata.parents : []
    if (parents.some((parentId: string) => workspaceFolders.has(parentId))) return true
    pending.push(...parents.map((id: string) => ({ id, isStart: false })))
  }

  return false
}

async function isProjectWorkspaceFolder(client: GoogleDriveClient, projectId: string, folderId: string): Promise<boolean> {
  return isProjectWorkspaceItem(client, projectId, folderId, true)
}

/** Resolve a workspace's saved owner, never a different staff member's connection. */
async function resolveConnectionUserId(projectId: string | null, requestUserId: string): Promise<string> {
  if (!projectId) return requestUserId

  const { data, error } = await supabaseAdmin
    .from('project_drive_mapping')
    .select('linked_by')
    .eq('project_id', projectId)
    .not('linked_by', 'is', null)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (error) throw new Error('Could not check the project’s Drive owner.')
  return resolveWorkspaceDriveOwner(data?.linked_by, requestUserId)
}

interface VerifiedMappingFolder {
  id: string
  folderId: string
  folderName: string
  ownerEmail: string | null
  createdAt: string
  verified: boolean
  error?: string
}

async function pruneStaleDriveMappings(projectId: string, removedMappings: any[], actor?: { id: string; email?: string | null }) {
  if (removedMappings.length === 0) return
  const removedIds = removedMappings.map(m => m.id).filter(Boolean)
  const removedFolderIds = removedMappings.map(m => m.folder_id).filter(Boolean)

  if (removedIds.length > 0) {
    await supabaseAdmin
      .from('project_drive_mapping')
      .delete()
      .eq('project_id', projectId)
      .in('id', removedIds)
  }

  if (removedFolderIds.length > 0) {
    await supabaseAdmin
      .from('google_files_metadata')
      .delete()
      .eq('project_id', projectId)
      .in('file_id', removedFolderIds)

    await supabaseAdmin
      .from('google_files_metadata')
      .delete()
      .eq('project_id', projectId)
      .in('parent_id', removedFolderIds)
  }

  const folderNames = removedMappings.map(m => m.folder_name || m.folder_id).join(', ')
  await logGoogleActivity(
    actor?.id || 'system',
    actor?.email || 'System',
    projectId,
    'workspace_unlinked',
    folderNames,
    removedFolderIds[0] || '',
    `Removed stale link for deleted/trashed Drive folder: ${folderNames}`
  )
}

async function verifyAndPruneProjectDriveMappings(
  projectId: string,
  mappings: any[],
  accessToken: string,
  actor?: { id: string; email?: string | null },
  prune = true
): Promise<{ activeFolders: VerifiedMappingFolder[]; removedCount: number }> {
  const removedMappings: any[] = []
  const activeFolders: VerifiedMappingFolder[] = []

  const results = await Promise.all(
    mappings.map(async (mapping) => {
      let verified = false
      let removed = false
      let folderName = mapping.folder_name || 'Google Drive Workspace'
      let errorMsg = ''

      if (accessToken) {
        try {
          const metaRes = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(mapping.folder_id)}?fields=id,name,mimeType,trashed`,
            { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store', signal: AbortSignal.timeout(6000) }
          )
          if (metaRes.ok) {
            const meta = await metaRes.json()
            if (meta.trashed === true) {
              removed = true
              errorMsg = 'Folder was moved to Google Drive Trash.'
            } else if (meta.mimeType && meta.mimeType !== 'application/vnd.google-apps.folder') {
              removed = true
              errorMsg = 'Linked Drive item is no longer a folder.'
            } else {
              verified = true
              if (meta.name) folderName = meta.name
            }
          } else if (metaRes.status === 404) {
            errorMsg = 'This Drive account cannot find or access the folder.'
          } else {
            const errJson = await metaRes.json().catch(() => ({}))
            errorMsg = errJson?.error?.message || `HTTP ${metaRes.status}`
          }
        } catch (e: any) {
          errorMsg = e.message || 'Verification error'
        }
      } else {
        errorMsg = 'Google account not connected.'
      }

      return { mapping, verified, removed, folderName, errorMsg }
    })
  )

  for (const item of results) {
    if (item.removed) {
      removedMappings.push(item.mapping)
    } else {
      activeFolders.push({
        id: item.mapping.id,
        folderId: item.mapping.folder_id,
        folderName: item.folderName,
        ownerEmail: item.mapping.owner_email,
        createdAt: item.mapping.created_at,
        verified: item.verified,
        error: item.verified ? undefined : item.errorMsg,
      })
    }
  }

  if (prune && removedMappings.length > 0) {
    await pruneStaleDriveMappings(projectId, removedMappings, actor)
  }

  return { activeFolders, removedCount: prune ? removedMappings.length : 0 }
}

async function hasRecentWorkspaceUnlink(projectId: string): Promise<boolean> {
  try {
    const { data: logs } = await supabaseAdmin
      .from('google_activity_logs')
      .select('action')
      .eq('project_id', projectId)
      .in('action', ['workspace_linked', 'workspace_created', 'workspace_unlinked'])
      .order('created_at', { ascending: false })
      .limit(1)
    return Boolean(logs && logs.length > 0 && logs[0].action === 'workspace_unlinked')
  } catch {
    return false
  }
}

async function createAndLinkProjectWorkspace({
  client,
  connectionUserId,
  user,
  projectId,
  folderName,
  includeTemplateSubfolders = true,
}: {
  client: GoogleDriveClient
  connectionUserId: string
  user: { id: string; email?: string | null }
  projectId: string
  folderName: string
  includeTemplateSubfolders?: boolean
}) {
  const { data: existingRows } = await supabaseAdmin
    .from('project_drive_mapping')
    .select('*')
    .eq('project_id', projectId)
    .limit(1)

  if (existingRows && existingRows.length > 0) {
    return { folderId: existingRows[0].folder_id, alreadyExisted: true }
  }

  console.log(`[Google Drive Workspace] Creating root folder for project: ${folderName}...`)
  const rootFolder = await client.createFolder(folderName, 'root')

  const mappingRecord = {
    project_id: projectId,
    folder_id: rootFolder.id,
    folder_name: rootFolder.name,
    owner_email: user.email || 'unknown',
    linked_by: connectionUserId
  }
  const { error: mappingError } = await supabaseAdmin
    .from('project_drive_mapping')
    .insert(mappingRecord)

  if (mappingError) {
    if (mappingError.message.includes('project_drive_mapping_project_id_key') || mappingError.code === '23505') {
      try {
        await client.trashFile(rootFolder.id)
      } catch {}
      const { data: raceRow } = await supabaseAdmin
        .from('project_drive_mapping')
        .select('folder_id')
        .eq('project_id', projectId)
        .limit(1)
        .maybeSingle()
      if (raceRow?.folder_id) {
        return { folderId: raceRow.folder_id, alreadyExisted: true }
      }
    }
    try {
      await client.trashFile(rootFolder.id)
    } catch (cleanupError) {
      console.error('[Google Drive Workspace] Failed to remove unlinked folder:', cleanupError)
    }
    throw new Error(`Google Drive folder was created, but the project link could not be saved: ${mappingError.message}`)
  }

  if (includeTemplateSubfolders) {
    const foldersToCreate = [
      'Requirements', 'Branding', 'Design',
      'Development', 'Testing', 'Assets',
      'Deliverables', 'Documents', 'Archive'
    ]

    console.log(`[Google Drive Workspace] Generating folder structure templates under ${rootFolder.id}...`)
    await Promise.all(
      foldersToCreate.map(async (name) => {
        try {
          const sub = await client.createFolder(name, rootFolder.id)
          await supabaseAdmin.from('google_files_metadata').upsert({
            file_id: sub.id,
            project_id: projectId,
            name: sub.name,
            mime_type: sub.mimeType,
            parent_id: rootFolder.id,
            is_folder: true,
            provider_status: 'active',
            updated_at: new Date().toISOString()
          }, { onConflict: 'file_id' })
        } catch (e) {
          console.error(`[Google Drive Workspace] Error creating template folder ${name}:`, e)
        }
      })
    )
  }

  await logGoogleActivity(
    user.id,
    user.email || 'User',
    projectId,
    'workspace_created',
    rootFolder.name,
    rootFolder.id,
    `Created Google Drive root workspace folder: ${rootFolder.name}`
  )

  return { folderId: rootFolder.id, alreadyExisted: false }
}

// Helper to log google activity
async function logGoogleActivity(userId: string, userName: string, projectId: string, action: string, fileName: string, fileId: string, details: string) {
  try {
    // Unlink events also prevent unwanted automatic re-provisioning.
    if(action!=='workspace_unlinked' && !(await driveSettings()).enableActivityLog) return
    // 1. Insert into Google activities log
    await supabaseAdmin.from('google_activity_logs').insert({
      user_id: userId,
      user_name: userName,
      project_id: projectId || null,
      file_id: fileId,
      file_name: fileName,
      action,
      details
    })

    // 2. Insert into Project activity timeline if project-scoped
    if (projectId) {
      await supabaseAdmin.from('project_activity_timeline').insert({
        project_id: projectId,
        user_name: userName,
        action: `Google Drive: ${action}`,
        notes: details
      })
    }
  } catch (err) {
    console.error('[Google Activity Log Error]', err)
  }
}

/**
 * GET Handler
 */
export async function GET(request: NextRequest) {
  try {
    const user = await authenticate(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const searchParams = request.nextUrl.searchParams
    const action = searchParams.get('action') || 'list'
    const projectId = searchParams.get('projectId')

    const config=await driveSettings()
    if(config.enableGoogleDrive===false) {
      if(request.method==='GET' && request.nextUrl.searchParams.get('action')==='workspace-status') return NextResponse.json({linked:false,verified:false,googleConnected:false,disabled:true})
      return NextResponse.json({error:'Google Drive is disabled in Workspace Settings.'},{status:403})
    }
    const connectionUserId = await resolveConnectionUserId(projectId, user.id)
    const client = new GoogleDriveClient(connectionUserId)

    // A. LIST FILES
    if (action === 'list') {
      const folderId = searchParams.get('folderId') || 'root'
      const search = searchParams.get('search') || ''
      const projectId = searchParams.get('projectId') || ''

      if (user.isClient && folderId !== 'root' && !(await isProjectWorkspaceFolder(client, projectId, folderId))) {
        return NextResponse.json({ error: 'Folder is outside this project workspace.' }, { status: 403 })
      }

      if (folderId === 'root' && projectId) {
        // Return active top-level linked Google Drive folders as folder FileItems
        const { data: mappings, error: mappingError } = await supabaseAdmin
          .from('project_drive_mapping')
          .select('*')
          .eq('project_id', projectId)

        if (mappingError) return NextResponse.json({ error: 'Could not load linked Google Drive folders.' }, { status: 503 })
        if (mappings && mappings.length > 0) {
          const accessToken = await client.getValidAccessToken().catch(() => '')
          if (!accessToken) return NextResponse.json({ error: 'Could not verify Google Drive access.' }, { status: 503 })
          const { activeFolders } = await verifyAndPruneProjectDriveMappings(projectId, mappings, accessToken, user, false)
          if (!activeFolders.some(folder => folder.verified)) {
            return NextResponse.json({ error: 'Could not verify any linked Google Drive folders.' }, { status: 503 })
          }
          const folderItems = activeFolders.filter(folder => folder.verified).map((folder) => ({
            id: folder.folderId,
            name: folder.folderName,
            mimeType: 'application/vnd.google-apps.folder',
            size: 0,
            webViewLink: `https://drive.google.com/drive/folders/${folder.folderId}`,
            webContentLink: '',
            isFolder: true,
            provider: 'google-drive',
            projectId: projectId,
            ownerName: folder.ownerEmail || 'Google Drive',
            createdTime: folder.createdAt,
            modifiedTime: folder.createdAt,
          }))
          const mapped = folderItems.map(f => mapGoogleFileToItem(f as any, projectId))
          return NextResponse.json({ files: mapped })
        }
        return NextResponse.json({ files: [] })
      }

      const files = await client.listFiles(folderId, search)
      const mapped = files.map(f => mapGoogleFileToItem(f, projectId))
      return NextResponse.json({ files: mapped })
    }

    // B. DOWNLOAD FILE
    if (action === 'download') {
      const fileId = searchParams.get('fileId')
      if (!fileId) return NextResponse.json({ error: 'File ID required' }, { status: 400 })

      const { buffer, mimeType, fileName } = await client.downloadFile(fileId)

      // Log download
      const projectId = searchParams.get('projectId') || ''
      await logGoogleActivity(user.id, user.email || 'User', projectId, 'downloaded', fileName, fileId, `Downloaded file: ${fileName}`)

      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
        }
      })
    }

    // C. WORKSPACE STATUS (LINKED DRIVE FOLDERS FOR PROJECT)
    if (action === 'workspace-status') {
      const projectId = searchParams.get('projectId')
      if (!projectId) return NextResponse.json({ error: 'Project ID required' }, { status: 400 })

      const checkOnly = searchParams.get('checkOnly') === '1'
      const [{ data: connRow, error: connectionError }, { data: mappings, error: mappingError }] = await Promise.all([
        supabaseAdmin.from('google_connections').select('google_email').eq('user_id', connectionUserId).maybeSingle(),
        supabaseAdmin.from('project_drive_mapping').select('*').eq('project_id', projectId)
          .order('created_at', { ascending: true }).order('id', { ascending: true }),
      ])
      if (connectionError || mappingError) {
        return NextResponse.json({ error: 'Could not check Google Drive status.' }, { status: 500 })
      }

      const connectionOwnedByUser = connectionUserId === user.id
      let accessToken = connRow ? await client.getValidAccessToken().catch(() => '') : ''
      // A cached token can still be unexpired after consent was revoked in Google.
      if (accessToken) {
        const probe = await fetch('https://www.googleapis.com/drive/v3/about?fields=kind', {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
          signal: AbortSignal.timeout(6000),
        }).catch(() => null)
        if (probe?.status === 401 || probe?.status === 403) accessToken = ''
        else if (!probe?.ok) return NextResponse.json({ error: 'Google Drive status is temporarily unavailable.' }, { status: 503 })
      }

      const workspaceResponse = (folders: VerifiedMappingFolder[], removedCount = 0) =>
        NextResponse.json({
          ...summarizeWorkspaceDrive(folders, Boolean(accessToken), Boolean(connRow)),
          googleEmail: connectionOwnedByUser && accessToken ? connRow?.google_email || null : null,
          connectionOwnedByUser,
          cleanedDeletedFolder: removedCount > 0,
        }, { headers: { 'Cache-Control': 'private, no-store' } })

      if (mappings?.length) {
        const { activeFolders, removedCount } = await verifyAndPruneProjectDriveMappings(projectId, mappings, accessToken, user, !checkOnly)
        return workspaceResponse(activeFolders, removedCount)
      }

      // Automatically provision project workspace once Google Drive is connected (Staff Settings or Client's own Company Profile connection)
      const canAutoProvision = config.autoCreateFolder===true && !checkOnly && Boolean(accessToken) && connectionOwnedByUser
      if (canAutoProvision && !(await hasRecentWorkspaceUnlink(projectId))) {
        try {
          const [{ data: projRow }, { data: settingsRow }] = await Promise.all([
            supabaseAdmin.from('projects').select('id, title').eq('id', projectId).maybeSingle(),
            supabaseAdmin.from('company_settings').select('storage').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
          ])
          if (projRow) {
            const storageCfg = (settingsRow?.storage || {}) as Record<string, any>
            const includeTemplateSubfolders = storageCfg.autoCreateFolder !== false
            await createAndLinkProjectWorkspace({
              client,
              connectionUserId,
              user,
              projectId,
              folderName: `${projRow.title || 'Project'} Workspace`,
              includeTemplateSubfolders,
            })
            const refreshed = await supabaseAdmin
              .from('project_drive_mapping')
              .select('*')
              .eq('project_id', projectId)
            if (!refreshed.error && refreshed.data && refreshed.data.length > 0) {
              const { activeFolders } = await verifyAndPruneProjectDriveMappings(projectId, refreshed.data, accessToken, user)
              if (activeFolders.length > 0) return workspaceResponse(activeFolders)
            }
          }
        } catch (autoErr) {
          console.warn('[Google Drive Workspace] Auto-provision skipped:', autoErr)
        }
      }

      return workspaceResponse([])
    }

    // D. FILE PERMISSIONS
    if (action === 'permissions') {
      const fileId = searchParams.get('fileId')
      const projectId = searchParams.get('projectId')
      if (!fileId) return NextResponse.json({ error: 'File ID required' }, { status: 400 })

      if (user.isClient) {
        if (!projectId) return NextResponse.json({ error: 'Project ID required' }, { status: 400 })
        if (connectionUserId !== user.id) {
          return NextResponse.json({ error: 'Forbidden: Only team administrators or the connected Drive owner can view access permissions.' }, { status: 403 })
        }
        if (!(await isProjectWorkspaceItem(client, projectId, fileId))) {
          return NextResponse.json({ error: 'File or folder is outside this project workspace.' }, { status: 403 })
        }
      }

      const permissions = await client.getPermissions(fileId)
      if(config.syncPermissions && permissions.length) {
        const synced=await supabaseAdmin.from('google_permissions').upsert(permissions.map(p=>({
          file_id:fileId,permission_id:p.id,email_address:p.emailAddress||null,role:p.role,type:p.type
        })),{onConflict:'file_id,permission_id'})
        if(synced.error) throw Error('Drive access could not be synchronized.')
      }
      return NextResponse.json({ permissions })
    }

    // E. GOOGLE DRIVE DASHBOARD INFO FOR PROJECT
    if (action === 'dashboard') {
      const projectId = searchParams.get('projectId')
      const folderId = searchParams.get('folderId')
      if (!projectId || !folderId) {
        return NextResponse.json({ error: 'Project ID and Folder ID required' }, { status: 400 })
      }

      if (user.isClient && !(await isProjectWorkspaceFolder(client, projectId, folderId))) {
        return NextResponse.json({ error: 'Folder is outside this project workspace.' }, { status: 403 })
      }

      const accessToken = await client.getValidAccessToken().catch(() => '')
      let folderMissingOrTrashed = false
      if (accessToken && folderId !== 'root') {
        const checkRes = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,trashed`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        ).catch(() => null)
        if (checkRes) {
          if (checkRes.status === 404 || checkRes.status === 403) {
            return NextResponse.json({ error: 'The linked Google Drive folder is not accessible.' }, { status: 409 })
          } else if (checkRes.ok) {
            const meta = await checkRes.json().catch(() => ({}))
            if (meta?.trashed === true) folderMissingOrTrashed = true
          }
        }
      }

      if (folderMissingOrTrashed) {
        const { data: staleRows } = await supabaseAdmin
          .from('project_drive_mapping')
          .select('*')
          .eq('project_id', projectId)
          .eq('folder_id', folderId)
        if (staleRows && staleRows.length > 0) {
          await pruneStaleDriveMappings(projectId, staleRows, user)
        }
        const { used, total } = await client.getStorageUsage().catch(() => ({ used: 0, total: 0 }))
        return NextResponse.json({
          fileCount: 0,
          folderCount: 0,
          totalSize: 0,
          storageQuotaUsed: used,
          storageQuotaTotal: total,
          largestFiles: [],
          recentActivity: [],
          folderDeleted: true,
        })
      }

      // Fetch files under project drive folder
      const files = await client.listFiles(folderId)
      
      const fileCount = files.filter(f => f.mimeType !== 'application/vnd.google-apps.folder').length
      const folderCount = files.filter(f => f.mimeType === 'application/vnd.google-apps.folder').length
      
      // Calculate sizes
      const largestFiles = [...files]
        .filter(f => f.mimeType !== 'application/vnd.google-apps.folder')
        .sort((a, b) => (Number(b.size) || 0) - (Number(a.size) || 0))
        .slice(0, 5)
        .map(f => mapGoogleFileToItem(f, projectId))

      const totalSize = files.reduce((acc, f) => acc + (Number(f.size) || 0), 0)

      // Fetch recent connection usage quota
      const { used, total } = await client.getStorageUsage()

      // Fetch connection logs
      const { data: logs } = await supabaseAdmin
        .from('google_activity_logs')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false })
        .limit(10)

      return NextResponse.json({
        fileCount,
        folderCount,
        totalSize,
        storageQuotaUsed: used,
        storageQuotaTotal: total,
        largestFiles,
        recentActivity: logs || []
      })
    }

    // F. LIST REPORTS FILES FROM DRIVE
    if (action === 'list-reports') {
      // Find the Netgain Reports folder in user's Drive root
      const accessToken = await client.getValidAccessToken()
      const q = encodeURIComponent(`name = 'Netgain Reports' and mimeType = 'application/vnd.google-apps.folder' and 'root' in parents and trashed = false`)
      const searchRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      )
      const searchData = await searchRes.json()
      const reportsFolders = searchData.files || []
      if (reportsFolders.length === 0) {
        return NextResponse.json({ files: [], folderId: null })
      }
      const reportsFolderId = reportsFolders[0].id
      const files = await client.listFiles(reportsFolderId)
      return NextResponse.json({
        files: files.map(f => mapGoogleFileToItem(f, undefined)),
        folderId: reportsFolderId
      })
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 })
  } catch (err: any) {
    console.error('[Google Drive GET API Exception]', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

/**
 * POST Handler
 */
export async function POST(request: NextRequest) {
  try {
    // Check content-type to handle file uploads
    const contentType = request.headers.get('content-type') || ''
    
    let projectId: string | null = null
    let body: any = null
    let formData: any = null

    if (contentType.includes('multipart/form-data')) {
      formData = await request.formData()
      projectId = formData.get('projectId') as string | null
    } else {
      body = await request.json()
      projectId = body?.projectId || null
    }

    const user = await authenticate(request, projectId, body?.action || null)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const config=await driveSettings()
    if(config.enableGoogleDrive===false) {
      if(request.method==='GET' && request.nextUrl.searchParams.get('action')==='workspace-status') return NextResponse.json({linked:false,verified:false,googleConnected:false,disabled:true})
      return NextResponse.json({error:'Google Drive is disabled in Workspace Settings.'},{status:403})
    }
    const connectionUserId = await resolveConnectionUserId(projectId, user.id)
    const client = new GoogleDriveClient(connectionUserId)

    // A. MULTIPART FILE UPLOAD
    if (contentType.includes('multipart/form-data')) {
      const file = formData.get('file') as File | null
      let folderId = (formData.get('folderId') as string) || 'root'
      const category = (formData.get('category') as string) || 'Other Documents'
      const visibility = (formData.get('visibility') as string) || 'Published to Client'

      if(user.isClient && !config.enableClientUpload) return NextResponse.json({error:'Client uploads to Drive are disabled.'},{status:403})
      const direct=formData.get('direct')==='1'
      const size=direct?Number(formData.get('size')):file?.size
      if(!Number.isSafeInteger(size) || size==null || size<0 || (!direct && !file)) return NextResponse.json({error:'Select a file.'},{status:400})
      if(size>100*1024*1024 && !config.allowLargeFiles) return NextResponse.json({error:'Files over 100 MB are disabled.'},{status:413})
      const subfolders=String(formData.get('directory')||'').split('/').filter(Boolean)
      if(subfolders.length && (!config.allowFolderUpload || subfolders.length>20 || subfolders.some(v=>v==='.'||v==='..'||v.length>255))) return NextResponse.json({error:'Folder upload is disabled or the path is invalid.'},{status:400})
      if (user.isClient && folderId && folderId !== 'root' && !(await isProjectWorkspaceFolder(client, projectId || '', folderId))) {
        return NextResponse.json({ error: 'Upload folder is outside this project workspace.' }, { status: 403 })
      }

      if (projectId && (!folderId || folderId === 'root')) {
        const { data: existingMap } = await supabaseAdmin
          .from('project_drive_mapping')
          .select('folder_id')
          .eq('project_id', projectId)
          .limit(1)
          .maybeSingle()
        if (existingMap?.folder_id) {
          folderId = existingMap.folder_id
        } else if (config.autoCreateFolder===true && (!user.isClient || connectionUserId === user.id)) {
          const { data: projRow } = await supabaseAdmin
            .from('projects')
            .select('title')
            .eq('id', projectId)
            .maybeSingle()
          const provisioned = await createAndLinkProjectWorkspace({
            client,
            connectionUserId,
            user,
            projectId,
            folderName: `${projRow?.title || 'Project'} Workspace`,
            includeTemplateSubfolders: true,
          })
          folderId = provisioned.folderId
        } else {
          return NextResponse.json({ error: 'Upload folder is outside this project workspace.' }, { status: 403 })
        }
      } else if (user.isClient && (!folderId || folderId === 'root')) {
        return NextResponse.json({ error: 'Upload folder is outside this project workspace.' }, { status: 403 })
      }

      for(const name of subfolders) {
        const children=await client.listFiles(folderId,name)
        const existing=children.find(item=>item.name===name && item.mimeType==='application/vnd.google-apps.folder')
        folderId=existing?.id || (await client.createFolder(name,folderId)).id
      }
      if(direct) {
        const name=String(formData.get('name')||'')
        const type=String(formData.get('type')||'application/octet-stream')
        if(!name || /[\/\\\r\n]/.test(name) || !/^[\w.+-]+\/[\w.+-]+$/.test(type)) return NextResponse.json({error:'Invalid file metadata.'},{status:400})
        const token=await client.getValidAccessToken()
        const init=await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size',{
          method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','X-Upload-Content-Type':type,'X-Upload-Content-Length':String(size)},
          body:JSON.stringify({name,mimeType:type,parents:[folderId]})
        })
        const location=init.headers.get('location')
        if(!init.ok || !location || new URL(location).origin!=='https://www.googleapis.com') throw Error('Could not prepare a direct Drive upload.')
        if(projectId) await logGoogleActivity(user.id,user.email||'User',projectId,'upload_started',name,folderId,'Started direct upload')
        return NextResponse.json({location},{headers:{'Cache-Control':'no-store'}})
      }
      if(!file) return NextResponse.json({error:'Choose a file.'},{status:400})
      const bytes = await file.arrayBuffer()
      const buffer = Buffer.from(bytes)

      console.log(`[Google Drive Upload] Uploading ${file.name} (${file.size} bytes) to folder ${folderId}...`)

      const uploaded = await client.uploadFile(buffer, file.name, file.type, folderId)

      // Link in database metadata cache
      await supabaseAdmin.from('google_files_metadata').upsert({
        file_id: uploaded.id,
        project_id: projectId || null,
        name: uploaded.name,
        mime_type: uploaded.mimeType,
        size: Number(uploaded.size) || file.size,
        web_view_link: uploaded.webViewLink,
        web_content_link: uploaded.webContentLink,
        parent_id: folderId,
        created_time: uploaded.createdTime,
        modified_time: uploaded.modifiedTime,
        owner_name: uploaded.owners?.[0]?.displayName || 'User',
        owner_email: uploaded.owners?.[0]?.emailAddress || user.email,
        provider_status: 'active',
        is_folder: false,
        updated_at: new Date().toISOString()
      }, { onConflict: 'file_id' })

      // Log activity
      if (projectId) {
        await logGoogleActivity(
          user.id,
          user.email || 'User',
          projectId,
          'uploaded',
          uploaded.name,
          uploaded.id,
          `Uploaded file: ${uploaded.name} (${category})`
        )
      }

      return NextResponse.json({
        success: true,
        file: mapGoogleFileToItem(uploaded, projectId || undefined)
      })
    }

    // B. JSON ACTIONS
    const { action } = body

    if (!action) return NextResponse.json({ error: 'Action required' }, { status: 400 })

    // Prevent client sessions from executing administrative or destructive Drive actions
    const adminOnlyActions = new Set([
      'create-workspace-folder',
      'link-workspace',
      'unlink-workspace',
      'delete',
      'rename',
      'move',
      'copy',
      'create-folder',
      'get-or-create-reports-folder'
    ])
    if ((user as any).isClient && adminOnlyActions.has(action)) {
      return NextResponse.json({ error: 'Forbidden: Clients cannot modify or delete Drive workspace structure.' }, { status: 403 })
    }

    // B1. CREATE FOLDER
    if (action === 'create-folder') {
      const { name, parentId, projectId } = body
      if (!name) return NextResponse.json({ error: 'Folder name required' }, { status: 400 })

      const folder = await client.createFolder(name, parentId || 'root')

      // Cache folder metadata
      await supabaseAdmin.from('google_files_metadata').upsert({
        file_id: folder.id,
        project_id: projectId || null,
        name: folder.name,
        mime_type: folder.mimeType,
        parent_id: parentId || 'root',
        is_folder: true,
        provider_status: 'active',
        updated_at: new Date().toISOString()
      }, { onConflict: 'file_id' })

      // Log activity
      if (projectId) {
        await logGoogleActivity(
          user.id,
          user.email || 'User',
          projectId,
          'folder_created',
          folder.name,
          folder.id,
          `Created folder: ${folder.name}`
        )
      }

      return NextResponse.json({ success: true, folder: mapGoogleFileToItem(folder, projectId) })
    }

    // B2. RENAME FILE/FOLDER
    if (action === 'rename') {
      const { fileId, name, projectId } = body
      if (!fileId || !name) return NextResponse.json({ error: 'File ID and name required' }, { status: 400 })

      const updated = await client.renameFile(fileId, name)

      // Update cache
      await supabaseAdmin.from('google_files_metadata')
        .update({ name: updated.name, updated_at: new Date().toISOString() })
        .eq('file_id', fileId)

      // Log activity
      if (projectId) {
        await logGoogleActivity(
          user.id,
          user.email || 'User',
          projectId,
          updated.mimeType === 'application/vnd.google-apps.folder' ? 'folder_renamed' : 'renamed',
          updated.name,
          updated.id,
          `Renamed file/folder to: ${updated.name}`
        )
      }

      return NextResponse.json({ success: true, file: mapGoogleFileToItem(updated, projectId) })
    }

    // B3. MOVE FILE/FOLDER
    if (action === 'move') {
      const { fileId, sourceParentId, targetParentId, projectId } = body
      if (!fileId || !sourceParentId || !targetParentId) {
        return NextResponse.json({ error: 'File ID, source parent, and target parent required' }, { status: 400 })
      }

      const moved = await client.moveFile(fileId, sourceParentId, targetParentId)

      // Update cache
      await supabaseAdmin.from('google_files_metadata')
        .update({ parent_id: targetParentId, updated_at: new Date().toISOString() })
        .eq('file_id', fileId)

      // Log activity
      if (projectId) {
        await logGoogleActivity(
          user.id,
          user.email || 'User',
          projectId,
          'moved',
          moved.name,
          moved.id,
          `Moved file/folder: ${moved.name} to new directory`
        )
      }

      return NextResponse.json({ success: true, file: mapGoogleFileToItem(moved, projectId) })
    }

    // B4. COPY FILE
    if (action === 'copy') {
      const { fileId, name, targetParentId, projectId } = body
      if (!fileId || !name) return NextResponse.json({ error: 'File ID and target name required' }, { status: 400 })

      const copied = await client.copyFile(fileId, name, targetParentId || 'root')

      // Cache metadata
      await supabaseAdmin.from('google_files_metadata').upsert({
        file_id: copied.id,
        project_id: projectId || null,
        name: copied.name,
        mime_type: copied.mimeType,
        parent_id: targetParentId || 'root',
        is_folder: false,
        provider_status: 'active',
        updated_at: new Date().toISOString()
      }, { onConflict: 'file_id' })

      // Log activity
      if (projectId) {
        await logGoogleActivity(
          user.id,
          user.email || 'User',
          projectId,
          'copied',
          copied.name,
          copied.id,
          `Copied file: ${copied.name}`
        )
      }

      return NextResponse.json({ success: true, file: mapGoogleFileToItem(copied, projectId) })
    }

    // B5. TRASH/DELETE FILE/FOLDER
    if (action === 'delete') {
      const { fileId, projectId, permanent } = body
      if (!fileId) return NextResponse.json({ error: 'File ID required' }, { status: 400 })

      // Fetch name first for logging
      const { data: cachedFile } = await supabaseAdmin
        .from('google_files_metadata')
        .select('name, is_folder')
        .eq('file_id', fileId)
        .maybeSingle()

      const fileName = cachedFile?.name || 'unknown file'
      const isFolder = cachedFile?.is_folder || false

      if (permanent) {
        await client.deleteFile(fileId)
      } else {
        await client.trashFile(fileId)
      }

      // Mark status in cache
      await supabaseAdmin.from('google_files_metadata')
        .update({ provider_status: 'deleted', updated_at: new Date().toISOString() })
        .eq('file_id', fileId)

      // Log activity
      if (projectId) {
        await logGoogleActivity(
          user.id,
          user.email || 'User',
          projectId,
          isFolder ? 'folder_deleted' : 'deleted',
          fileName,
          fileId,
          `Deleted file/folder: ${fileName}`
        )
      }

      return NextResponse.json({ success: true })
    }

    // B6. SHARE FILE (PERMISSIONS SYNC)
    if (action === 'share') {
      const { fileId, email, role, projectId: bodyProjectId } = body
      if (!fileId || !email || !role) {
        return NextResponse.json({ error: 'File ID, email, and role required' }, { status: 400 })
      }

      if (user.isClient) {
        if (!bodyProjectId) return NextResponse.json({ error: 'Project ID required' }, { status: 400 })
        if (connectionUserId !== user.id) {
          return NextResponse.json({ error: 'Forbidden: Only team administrators or the connected Drive owner can assign access.' }, { status: 403 })
        }
        if (role === 'Owner') {
          return NextResponse.json({ error: 'Forbidden: Ownership transfer is restricted.' }, { status: 403 })
        }
        if (!(await isProjectWorkspaceItem(client, bodyProjectId, fileId))) {
          return NextResponse.json({ error: 'File or folder is outside this project workspace.' }, { status: 403 })
        }
      }

      const roleMap: Record<string, 'owner' | 'writer' | 'commenter' | 'reader'> = {
        Owner: 'owner',
        Editor: 'writer',
        Commenter: 'commenter',
        Viewer: 'reader'
      }

      const driveRole = roleMap[role] || 'reader'

      const permission = await client.shareFile(fileId, email, driveRole)

      // Cache only when permission synchronization is enabled
      if(config.syncPermissions) await supabaseAdmin.from('google_permissions').upsert({
        file_id: fileId,
        permission_id: permission.id,
        email_address: email,
        role: driveRole,
        type: 'user'
      }, { onConflict: 'file_id, permission_id' })

      // Log activity
      if (bodyProjectId) {
        await logGoogleActivity(
          user.id,
          user.email || 'User',
          bodyProjectId,
          'shared',
          '',
          fileId,
          `Shared resource with ${email} as ${role}`
        )
      }

      return NextResponse.json({ success: true, permission })
    }

    // B6b. REMOVE SHARE PERMISSION
    if (action === 'remove-permission') {
      const { fileId, permissionId, projectId: bodyProjectId } = body
      if (!fileId || !permissionId) {
        return NextResponse.json({ error: 'File ID and Permission ID required' }, { status: 400 })
      }

      if (user.isClient) {
        if (!bodyProjectId) return NextResponse.json({ error: 'Project ID required' }, { status: 400 })
        if (connectionUserId !== user.id) {
          return NextResponse.json({ error: 'Forbidden: Only team administrators or the connected Drive owner can revoke access.' }, { status: 403 })
        }
        if (!(await isProjectWorkspaceItem(client, bodyProjectId, fileId))) {
          return NextResponse.json({ error: 'File or folder is outside this project workspace.' }, { status: 403 })
        }
      }

      await client.removePermission(fileId, permissionId)
      await supabaseAdmin
        .from('google_permissions')
        .delete()
        .eq('file_id', fileId)
        .eq('permission_id', permissionId)

      return NextResponse.json({ success: true })
    }

    // B7. LINK EXISTING DRIVE FOLDER TO PROJECT
    if (action === 'link-workspace') {
      const { projectId, folderId, folderName } = body
      if (!projectId || !folderId) {
        return NextResponse.json({ error: 'Project ID and Folder ID required' }, { status: 400 })
      }

      const accessToken = await client.getValidAccessToken().catch(() => null)
      if (!accessToken) return NextResponse.json({ error: 'Reconnect the workspace’s Google Drive in Settings first.' }, { status: 409 })
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,trashed`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
      )
      const meta = await metaRes.json().catch(() => null)
      if (!metaRes.ok || meta?.mimeType !== 'application/vnd.google-apps.folder' || meta.trashed) {
        return NextResponse.json({ error: 'The workspace’s connected Drive cannot access that folder.' }, { status: 409 })
      }
      const resolvedFolderName = folderName && folderName !== 'Google Drive Workspace' ? folderName : meta.name || 'Google Drive Workspace'

      // Check if this exact folder is already linked to this project
      const { data: existingMapping } = await supabaseAdmin
        .from('project_drive_mapping')
        .select('id')
        .eq('project_id', projectId)
        .eq('folder_id', folderId)
        .maybeSingle()

      if (existingMapping) {
        // Update existing folder record
        const { error: updateError } = await supabaseAdmin
          .from('project_drive_mapping')
          .update({
            folder_name: resolvedFolderName,
            owner_email: user.email || 'unknown',
            linked_by: connectionUserId
          })
          .eq('id', existingMapping.id)

        if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 })
      } else {
        // Insert new folder record alongside existing folders for this project
        const { error: insertError } = await supabaseAdmin
          .from('project_drive_mapping')
          .insert({
            project_id: projectId,
            folder_id: folderId,
            folder_name: resolvedFolderName,
            owner_email: user.email || 'unknown',
            linked_by: connectionUserId
          })

        if (insertError) {
          // If the DB table in Supabase still has the single-project UNIQUE(project_id) constraint,
          // catch the constraint error and update the existing mapping row so linking succeeds smoothly
          if (insertError.message.includes('project_drive_mapping_project_id_key') || insertError.code === '23505') {
            const { error: updateExistingErr } = await supabaseAdmin
              .from('project_drive_mapping')
              .update({
                folder_id: folderId,
                folder_name: resolvedFolderName,
                owner_email: user.email || 'unknown',
                linked_by: connectionUserId
              })
              .eq('project_id', projectId)

            if (updateExistingErr) return NextResponse.json({ error: updateExistingErr.message }, { status: 500 })
          } else {
            return NextResponse.json({ error: insertError.message }, { status: 500 })
          }
        }
      }

      // Log activity
      await logGoogleActivity(
        user.id,
        user.email || 'User',
        projectId,
        'workspace_linked',
        resolvedFolderName,
        folderId,
        `Linked Google Drive folder: ${resolvedFolderName}`
      )

      return NextResponse.json({ success: true, folderId })
    }

    // B8. UNLINK DRIVE FOLDER FROM PROJECT
    if (action === 'unlink-workspace') {
      const { projectId, folderId } = body
      if (!projectId) return NextResponse.json({ error: 'Project ID required' }, { status: 400 })

      let query = supabaseAdmin.from('project_drive_mapping').delete().eq('project_id', projectId)
      if (folderId) {
        query = query.eq('folder_id', folderId)
      }
      const { error } = await query

      if (error) return NextResponse.json({ error: error.message }, { status: 500 })

      // Log activity
      await logGoogleActivity(
        user.id,
        user.email || 'User',
        projectId,
        'workspace_unlinked',
        '',
        folderId || '',
        `Unlinked Google Drive folder from project`
      )

      return NextResponse.json({ success: true })
    }

    // B9. CREATE WORKSPACE FOLDER AND DEFAULT STRUCTURE TEMPLATE
    if (action === 'create-workspace-folder') {
      const { projectId, folderName } = body
      if (!projectId || !folderName) {
        return NextResponse.json({ error: 'Project ID and folder name required' }, { status: 400 })
      }

      const result = await createAndLinkProjectWorkspace({
        client,
        connectionUserId,
        user,
        projectId,
        folderName,
        includeTemplateSubfolders: true,
      })

      return NextResponse.json({ success: true, folderId: result.folderId })
    }


    // B10. GET OR CREATE "NETGAIN REPORTS" FOLDER IN DRIVE ROOT
    if (action === 'get-or-create-reports-folder') {
      const accessToken = await client.getValidAccessToken()

      // Search for existing folder
      const q = encodeURIComponent(`name = 'Netgain Reports' and mimeType = 'application/vnd.google-apps.folder' and 'root' in parents and trashed = false`)
      const searchRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      )
      const searchData = await searchRes.json()
      const existing = (searchData.files || [])[0]

      if (existing) {
        return NextResponse.json({ success: true, folderId: existing.id, folderName: existing.name, created: false })
      }

      // Create folder
      const newFolder = await client.createFolder('Netgain Reports', 'root')
      await logGoogleActivity(
        user.id,
        user.email || 'User',
        '',
        'reports_folder_created',
        'Netgain Reports',
        newFolder.id,
        'Created Netgain Reports folder in Google Drive root'
      )
      return NextResponse.json({ success: true, folderId: newFolder.id, folderName: newFolder.name, created: true })
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 })

  } catch (err: any) {
    console.error('[Google Drive POST API Exception]', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
