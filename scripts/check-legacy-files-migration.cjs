const assert = require('node:assert/strict')
const { loadMigrationHelpers, runMigrationStep } = require('./legacy-files-migrate.cjs')

async function main() {
  const helpers = loadMigrationHelpers()

  // 1. Classification checks: ownership ambiguity, public branding preservation, private migration
  const ambiguousNoClient = helpers.classifyLegacyAsset({
    table: 'project_files',
    recordId: 'pf-ambig',
    field: 'file_path',
    rawUrl: 'https://demo.supabase.co/storage/v1/object/public/legacy-files/proj-1/spec.pdf',
    projectId: 'proj-1',
    clientId: null,
    publicationState: 'Published to Client',
  })
  assert.equal(ambiguousNoClient.classification, 'ambiguous_ownership')

  const brandingAsset = helpers.classifyLegacyAsset({
    table: 'profiles',
    recordId: 'prof-1',
    field: 'settings.avatar_url',
    rawUrl: 'https://demo.supabase.co/storage/v1/object/public/avatars/founder.png',
    projectId: null,
    clientId: null,
    publicationState: 'staff_profile',
  })
  assert.equal(brandingAsset.classification, 'public_branding')

  const migrateItem = helpers.classifyLegacyAsset({
    table: 'project_files',
    recordId: 'pf-1',
    field: 'file_path',
    rawUrl: 'https://demo.supabase.co/storage/v1/object/public/legacy-files/contract.pdf',
    projectId: 'proj_123',
    clientId: 'client-a',
    publicationState: 'Published to Client',
  })
  assert.equal(migrateItem.classification, 'migrate_to_private')
  assert.ok(/^proj_123\/[a-f0-9-]+\.pdf$/.test(migrateItem.proposedDestinationPath))

  const supportAttachment = helpers.classifyLegacyAsset({
    table: 'support_messages',
    recordId: 'msg-1',
    field: 'attachments',
    itemIndex: 0,
    rawUrl: 'https://demo.supabase.co/storage/v1/object/public/support-uploads/screenshot.png',
    projectId: 'proj_123',
    clientId: 'client-a',
    publicationState: 'open',
  })
  assert.equal(supportAttachment.classification, 'migrate_to_private')

  // 2. Simulated resumable apply + checksum failure + rollback + guarded retire
  const storage = {
    'legacy-files': { 'contract.pdf': Buffer.from('contract-bytes') },
    'support-uploads': { 'screenshot.png': Buffer.from('img-bytes') },
    'avatars': { 'founder.png': Buffer.from('avatar-bytes') },
    'project-files-private': {},
  }
  const tables = {
    project_files: [{ id: 'pf-1', file_path: migrateItem.rawUrl }],
    support_messages: [{ id: 'msg-1', attachments: [{ name: 'shot.png', url: supportAttachment.rawUrl }] }],
  }
  let corruptNextVerify = true

  const db = {
    storage: {
      async getBucket(name) {
        return { data: { id: name, name, public: name !== 'project-files-private' }, error: null }
      },
      from(bucket) {
        return {
          async download(objectPath) {
            const buf = storage[bucket]?.[objectPath]
            if (!buf) return { data: null, error: { message: 'Not found' } }
            const payload = bucket === 'project-files-private' && objectPath === supportAttachment.proposedDestinationPath && corruptNextVerify
              ? Buffer.from('CORRUPT')
              : buf
            return { data: { type: 'application/octet-stream', async arrayBuffer() { return payload } }, error: null }
          },
          async upload(objectPath, data) {
            storage[bucket][objectPath] = Buffer.from(data)
            return { error: null }
          },
          async remove(paths) {
            for (const p of paths) delete storage[bucket][p]
            return { error: null }
          },
        }
      },
    },
    from(table) {
      return {
        select() {
          return {
            eq(_k, id) {
              return {
                async maybeSingle() {
                  return { data: tables[table].find(r => r.id === id) || null, error: null }
                },
              }
            },
          }
        },
        update(patch) {
          return {
            async eq(_k, id) {
              const row = tables[table].find(r => r.id === id)
              Object.assign(row, patch)
              return { error: null }
            },
          }
        },
      }
    },
  }

  const manifest = {
    version: 1,
    generatedAt: 'now',
    updatedAt: 'now',
    buckets: [],
    entries: [ambiguousNoClient, brandingAsset, migrateItem, supportAttachment],
    summary: helpers.summarizeManifest([ambiguousNoClient, brandingAsset, migrateItem, supportAttachment]),
  }

  // First apply: pf-1 succeeds, msg-1 fails checksum -> msg-1 DB untouched & source kept
  await runMigrationStep({ db, manifest, mode: 'apply', helpers, confirmRetire: false })
  assert.equal(migrateItem.status, 'verified')
  assert.equal(tables.project_files[0].file_path, migrateItem.proposedAppUrl)
  assert.equal(supportAttachment.status, 'failed')
  assert.equal(tables.support_messages[0].attachments[0].url, supportAttachment.rawUrl)

  // Resume apply after corruption cleared -> skips pf-1, fixes msg-1
  corruptNextVerify = false
  await runMigrationStep({ db, manifest, mode: 'apply', helpers, confirmRetire: false })
  assert.equal(supportAttachment.status, 'verified')
  assert.equal(tables.support_messages[0].attachments[0].url, supportAttachment.proposedAppUrl)

  // Retire public refuses without --confirm-retire, then deletes only verified non-branding sources
  await assert.rejects(() => runMigrationStep({ db, manifest, mode: 'retire-public', helpers, confirmRetire: false }))
  await runMigrationStep({ db, manifest, mode: 'retire-public', helpers, confirmRetire: true })
  assert.equal(storage['legacy-files']['contract.pdf'], undefined)
  assert.ok(storage['avatars']['founder.png'])

  // Rollback restores original reference
  brandingAsset.status = 'skipped'
  migrateItem.status = 'verified'
  await runMigrationStep({ db, manifest, mode: 'rollback', helpers, confirmRetire: false })
  assert.equal(tables.project_files[0].file_path, migrateItem.rawUrl)

  console.log('Legacy file migration checks passed: ownership ambiguity, branding preservation, checksum guard, idempotent resume, guarded retire and rollback.')
}

main().catch(err => {
  console.error(err)
  process.exitCode = 1
})
