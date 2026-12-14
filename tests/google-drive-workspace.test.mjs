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

function fixture({ folders = [folder], connections = [ownerId], healthStatus = 200, folderStatus = 200 } = {}) {
  const accessUsers = []
  const providerCalls = []
  const dbWrites = []
  const response = {}
  const rows = {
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
    }
    return query
  }

  class FakeDrive {
    constructor(userId) { this.userId = userId }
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
  const status = token => response.GET({
    method: 'GET',
    headers: new Headers({ authorization: token }),
    nextUrl: new URL('https://portal.example.test/api/storage/google/drive?action=workspace-status&checkOnly=1&projectId=' + workspaceId),
  })
  return { status, providerCalls, accessUsers, dbWrites }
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
    assert.equal(data.googleConnected, true)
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
  assert.equal(data.googleConnected, true)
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
