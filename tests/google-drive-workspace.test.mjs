import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { transpileModule, ModuleKind, ScriptTarget } from 'typescript'
import * as workspaceState from '../lib/google-drive-workspace-state.ts'

const source = readFileSync(new URL('../app/api/storage/google/drive/route.ts', import.meta.url), 'utf8')
const { outputText } = transpileModule(source, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
})

const workspaceId = 'demo-project'
const ownerId = 'demo-staff-owner'
const clientId = 'demo-client'
const alternateId = 'unrelated-staff'
const folder = { id: 'mapping-1', project_id: workspaceId, folder_id: 'demo-folder', folder_name: 'Demo', linked_by: ownerId }

function fixture({ folders = [folder], connections = [ownerId], healthStatus = 200, folderStatus = 200, config = {} } = {}) {
  const accessUsers = []
  const providerCalls = []
  const dbWrites = []
  const response = {}
  const rows = {
    company_settings: [{ storage: config }],
    projects: [{ id: workspaceId, client_id: 'demo-crm-tenant' }],
    project_drive_mapping: folders,
    google_connections: connections.map(user_id => ({ user_id, google_email: user_id + '@example.test' })),
  }

  const from = table => {
    let results = [...(rows[table] ?? [])]
    const query = {
      select() { return this },
      order() { return this },
      eq(key, value) { results = results.filter(item => item[key] === value); return this },
      not(key, _operator, value) { results = results.filter(item => item[key] !== value); return this },
      limit(n) { results = results.slice(0, n); return this },
      maybeSingle() { return Promise.resolve({ data: results[0] ?? null, error: null }) },
      then(resolve) { return Promise.resolve({ data: results, error: null }).then(resolve) },
      delete() { dbWrites.push(table); return this },
      update(value) { dbWrites.push({ table, value }); return this },
      insert(value) { dbWrites.push({ table, value }); return this },
      upsert(value) { dbWrites.push({ table, value }); return this },
    }
    return query
  }

  class FakeDrive {
    constructor(userId) { this.userId = userId }
    async createFolder(name, parentId) {
      providerCalls.push({ action: 'create', name, parentId })
      return { id: 'new-folder', name, mimeType: 'application/vnd.google-apps.folder' }
    }
    async renameFile(id, name) {
      providerCalls.push({ action: 'rename', id, name })
      return { id, name, mimeType: 'application/vnd.google-apps.folder' }
    }
    async listFiles() { return [] }
    async getStorageUsage() { throw new Error('Shared viewers must not request owner quota') }
    async getValidAccessToken() {
      accessUsers.push(this.userId)
      if (!connections.includes(this.userId)) throw new Error('Google account not connected')
      return 'dummy-token'
    }
  }
  const deps = {
    'next/server': { NextResponse: { json: (data, options) => Response.json(data, options) } },
    '@supabase/supabase-js': { createClient: () => ({ from }) },
    '@/lib/google-drive': { GoogleDriveClient: FakeDrive },
    '@/lib/google-drive-workspace-state': workspaceState,
    '@/lib/storage-provider': { mapGoogleFileToItem: file => file },
    '@/lib/ads/server-guard': {
      authenticateStaffRequest: async request => (
        request.headers.get('authorization') === 'Bearer staff' ? { user: { id: ownerId } } : {}
      ),
      authenticateClientRequest: async request => {
        const token = request.headers.get('authorization')
        if (!token?.startsWith('Bearer client:')) return {}
        return { session: { clientAccountId: clientId, clientId: token === 'Bearer client:me' ? 'demo-crm-tenant' : 'different-tenant' } }
      },
    },
  }
  const fakeFetch = async url => {
    const { pathname } = new URL(url)
    providerCalls.push(pathname)
    const status = pathname.endsWith('/about') ? healthStatus : folderStatus
    return Response.json({ name: 'Dummy project folder', mimeType: 'application/vnd.google-apps.folder' }, { status })
  }
  new Function('exports', 'require', 'fetch', outputText)(response, id => deps[id], fakeFetch)
  const status = (token, checkOnly = true, action = 'workspace-status') => response.GET({
    method: 'GET',
    headers: new Headers({ authorization: token }),
    nextUrl: new URL(`https://portal.example.test/api/storage/google/drive?action=${action}&checkOnly=${checkOnly ? '1' : '0'}&folderId=${folder.folder_id}&projectId=${workspaceId}`),
  })
  const post = (body, token = 'Bearer staff') => response.POST({
    method: 'POST', headers: new Headers({ authorization: token, 'content-type': 'application/json' }),
    nextUrl: new URL('https://portal.example.test/api/storage/google/drive'),
    json: async () => ({ projectId: workspaceId, ...body }),
  })
  const upload = () => response.POST({
    method: 'POST', headers: new Headers({ authorization: 'Bearer staff', 'content-type': 'multipart/form-data; boundary=demo' }),
    nextUrl: new URL('https://portal.example.test/api/storage/google/drive'),
    formData: async () => {
      const form = new FormData()
      form.set('projectId', workspaceId)
      form.set('folderId', 'root')
      form.set('file', new File(['demo'], 'demo.txt', { type: 'text/plain' }))
      return form
    },
  })
  return { status, post, upload, providerCalls, accessUsers, dbWrites }
}

test('disconnect hides Drive for both views without falling back to another account or deleting the saved mapping', async () => {
  const f = fixture({ connections: [alternateId, clientId] })
  for (const viewer of ['Bearer staff', 'Bearer client:me']) {
    const response = await f.status(viewer)
    const data = await response.json()
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(data.linked, true)
    assert.equal(data.verified, false)
    assert.equal(data.googleConnectionState, 'disconnected')
    assert.deepEqual(data.folders, [])
  }
  assert.deepEqual(f.accessUsers, [])
  assert.deepEqual(f.providerCalls, [])
  assert.deepEqual(f.dbWrites, [])
})

test('reconnecting the saved owner restores the same folder for both views', async () => {
  const f = fixture()
  for (const viewer of ['Bearer staff', 'Bearer client:me']) {
    const data = await (await f.status(viewer)).json()
    assert.equal(data.googleConnected, viewer === 'Bearer staff')
    assert.equal(data.driveAccessible, true)
    assert.equal(data.verified, true)
    assert.equal(data.folderId, folder.folder_id)
    if (viewer.startsWith('Bearer client:')) assert.equal(data.googleEmail, null)
  }
  assert.deepEqual(f.accessUsers, [ownerId, ownerId])
  assert.deepEqual(f.dbWrites, [])
})

test('Google denying consent prompts reconnect, rather than showing a stale connected badge', async () => {
  const f = fixture({ healthStatus: 401 })
  const data = await (await f.status('Bearer staff')).json()
  assert.equal(data.googleConnectionState, 'reconnect')
  assert.equal(data.verified, false)
  assert.deepEqual(f.providerCalls, ['/drive/v3/about'])
  assert.deepEqual(f.dbWrites, [])
})

test('a folder inaccessible to the connected account remains mapped without being marked available', async () => {
  const f = fixture({ folderStatus: 404 })
  const data = await (await f.status('Bearer client:me')).json()
  assert.equal(data.linked, true)
  assert.equal(data.googleConnected, false)
  assert.equal(data.driveAccessible, true)
  assert.equal(data.verified, false)
  assert.equal(data.folderId, undefined)
  assert.deepEqual(f.dbWrites, [])
})

test('background status checks don’t create folders and cannot read another client’s project', async () => {
  const f = fixture({ folders: [], connections: [clientId] })
  const own = await (await f.status('Bearer client:me')).json()
  assert.equal(own.googleConnected, true)
  assert.equal(own.linked, false)
  assert.equal((await f.status('Bearer client:other')).status, 401)
  assert.deepEqual(f.providerCalls, ['/drive/v3/about'])
  assert.deepEqual(f.dbWrites, [])
})

test('a temporary provider outage is not presented as a successful or disconnected check', async () => {
  const f = fixture({ healthStatus: 503 })
  assert.equal((await f.status('Bearer staff')).status, 503)
  assert.deepEqual(f.dbWrites, [])
})


test('opening a workspace never creates folders even with auto-create enabled', async () => {
  for (const autoCreateFolder of [false, true]) {
    const f = fixture({ folders: [], config: { autoCreateFolder } })
    const data = await (await f.status('Bearer staff', false)).json()
    assert.equal(data.linked, false)
    assert.deepEqual(f.dbWrites, [])
    assert.deepEqual(f.providerCalls, ['/drive/v3/about'])
  }
})

test('manual workspace creation honors its name and optional subfolders with auto-create off', async () => {
  for (const includeTemplateSubfolders of [false, true]) {
    const f = fixture({ folders: [], config: { autoCreateFolder: false } })
    const result = await f.post({ action: 'create-workspace-folder', folderName: '  Client assets  ', includeTemplateSubfolders })
    assert.equal(result.status, 200)
    const created = f.providerCalls.filter(call => call.action === 'create')
    assert.equal(created.length, includeTemplateSubfolders ? 10 : 1)
    assert.equal(created[0].name, 'Client assets')
    assert.equal(created[0].parentId, 'root')
  }
})

test('renaming a linked folder updates the saved project label', async () => {
  const f = fixture()
  const result = await f.post({ action: 'rename', fileId: folder.folder_id, name: '  New project name  ' })
  assert.equal(result.status, 200)
  assert.ok(f.dbWrites.some(write => write.table === 'project_drive_mapping' && write.value.folder_name === 'New project name'))
})

test('clients cannot create or rename workspace folders', async () => {
  const f = fixture()
  for (const action of ['create-workspace-folder', 'rename']) {
    const result = await f.post({ action, folderName: 'Unauthorized', fileId: folder.folder_id, name: 'Unauthorized' }, 'Bearer client:me')
    assert.equal(result.status, 401)
  }
  assert.deepEqual(f.providerCalls, [])
  assert.deepEqual(f.dbWrites, [])
})

test('shared project dashboard never exposes the folder owner account quota', async () => {
  const f = fixture()
  const result = await f.status('Bearer client:me', true, 'dashboard')
  assert.equal(result.status, 200)
  const data = await result.json()
  assert.equal(data.storageQuotaUsed, null)
  assert.equal(data.storageQuotaTotal, null)
})


test('upload cannot implicitly create a root folder with automatic creation disabled', async () => {
  const f = fixture({ folders: [], config: { autoCreateFolder: false } })
  const result = await f.upload()
  assert.equal(result.status, 403)
  assert.deepEqual(f.providerCalls, [])
  assert.deepEqual(f.dbWrites, [])
})
