/**
 * Legacy Public File Inventory & Resumable Migration CLI
 *
 * Usage (from repository root):
 *   node --env-file=.env.local scripts/legacy-files-migrate.cjs --mode=inventory --manifest=../legacy-manifest.json
 *   node --env-file=.env.local scripts/legacy-files-migrate.cjs --mode=dry-run --manifest=../legacy-manifest.json
 *   node --env-file=.env.local scripts/legacy-files-migrate.cjs --mode=apply --manifest=../legacy-manifest.json
 *   node --env-file=.env.local scripts/legacy-files-migrate.cjs --mode=verify --manifest=../legacy-manifest.json
 *   node --env-file=.env.local scripts/legacy-files-migrate.cjs --mode=rollback --manifest=../legacy-manifest.json
 *   node --env-file=.env.local scripts/legacy-files-migrate.cjs --mode=retire-public --manifest=../legacy-manifest.json --confirm-retire
 */
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const { createClient } = require('@supabase/supabase-js')

function loadMigrationHelpers() {
  const filePath = path.resolve(__dirname, '../lib/legacy-file-migration.ts')
  const source = fs.readFileSync(filePath, 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require,
    process,
    Buffer,
    URL,
    console,
  }
  vm.runInNewContext(compiled, sandbox)
  return mod.exports
}

function parseArgs(argv) {
  const args = { mode: 'dry-run', manifest: '', confirmRetire: false }
  for (const raw of argv.slice(2)) {
    if (raw.startsWith('--mode=')) args.mode = raw.slice('--mode='.length)
    else if (raw.startsWith('--manifest=')) args.manifest = raw.slice('--manifest='.length)
    else if (raw === '--confirm-retire') args.confirmRetire = true
  }
  return args
}

function getSupabaseAdmin() {
  let url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  }
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = `https://${url}.supabase.co`
  }
  return {
    host: new URL(url).hostname,
    client: createClient(url, key, { auth: { persistSession: false } }),
  }
}

async function fetchAllRows(db, table, selectCols) {
  const { data, error } = await db.from(table).select(selectCols)
  if (error) {
    if (/relation .* does not exist/i.test(error.message || '')) return []
    throw new Error(`Query failed on ${table}: ${error.message}`)
  }
  return data || []
}

async function buildManifest(db, expectedHost, helpers) {
  const { data: buckets, error: bucketErr } = await db.storage.listBuckets()
  if (bucketErr) throw new Error(`Unable to list storage buckets: ${bucketErr.message}`)

  const [
    projects,
    crmClients,
    projectFiles,
    projectReports,
    requirements,
    submissions,
    notifications,
    supportMessages,
    profiles,
    companySettings,
    adsReports,
    aiKnowledge,
  ] = await Promise.all([
    fetchAllRows(db, 'projects', 'id,client_id'),
    fetchAllRows(db, 'crm_clients', 'id'),
    fetchAllRows(db, 'project_files', 'id,project_id,file_path,visibility'),
    fetchAllRows(db, 'project_reports', 'id,project_id,file_path,visibility'),
    fetchAllRows(db, 'project_requirements', 'id,project_id'),
    fetchAllRows(db, 'project_requirement_submissions', 'id,requirement_id,file_paths'),
    fetchAllRows(db, 'client_notifications', 'id,client_id,project_id,status,type,attachments'),
    fetchAllRows(db, 'support_messages', 'id,ticket_id,attachments'),
    fetchAllRows(db, 'profiles', 'id,settings'),
    fetchAllRows(db, 'company_settings', 'id,company,founder'),
    fetchAllRows(db, 'ads_reports', 'id,client_id,storage_bucket,storage_path,published_to_client'),
    fetchAllRows(db, 'ai_knowledge_base', 'id,file_url'),
  ])

  const validClients = new Set(crmClients.map(c => String(c.id)))
  const projectMap = new Map(projects.map(p => [String(p.id), p.client_id && validClients.has(String(p.client_id)) ? String(p.client_id) : null]))
  const reqProjectMap = new Map(requirements.map(r => [String(r.id), r.project_id ? String(r.project_id) : null]))
  const ticketMap = new Map(notifications.map(n => [String(n.id), n]))

  const entries = []
  const push = (candidate) => {
    if (candidate.parsed.kind !== 'empty') entries.push(candidate)
  }

  for (const row of projectFiles) {
    const pid = row.project_id ? String(row.project_id) : null
    push(helpers.classifyLegacyAsset({
      table: 'project_files',
      recordId: row.id,
      field: 'file_path',
      rawUrl: row.file_path || '',
      projectId: pid,
      clientId: pid ? (projectMap.get(pid) || null) : null,
      publicationState: row.visibility || 'Internal Only',
      expectedHost,
    }))
  }

  for (const row of projectReports) {
    const pid = row.project_id ? String(row.project_id) : null
    push(helpers.classifyLegacyAsset({
      table: 'project_reports',
      recordId: row.id,
      field: 'file_path',
      rawUrl: row.file_path || '',
      projectId: pid,
      clientId: pid ? (projectMap.get(pid) || null) : null,
      publicationState: row.visibility || 'Internal Only',
      expectedHost,
    }))
  }

  for (const row of submissions) {
    const pid = reqProjectMap.get(String(row.requirement_id)) || null
    const cid = pid ? (projectMap.get(pid) || null) : null
    const paths = Array.isArray(row.file_paths) ? row.file_paths : []
    paths.forEach((p, idx) => {
      push(helpers.classifyLegacyAsset({
        table: 'project_requirement_submissions',
        recordId: row.id,
        field: 'file_paths',
        itemIndex: idx,
        rawUrl: p || '',
        projectId: pid,
        clientId: cid,
        publicationState: 'Published to Client',
        expectedHost,
      }))
    })
  }

  for (const row of notifications) {
    const pid = row.project_id ? String(row.project_id) : null
    const explicitClient = pid ? (projectMap.get(pid) || null) : (row.client_id && validClients.has(String(row.client_id)) ? String(row.client_id) : null)
    const atts = Array.isArray(row.attachments) ? row.attachments : []
    atts.forEach((att, idx) => {
      push(helpers.classifyLegacyAsset({
        table: 'client_notifications',
        recordId: row.id,
        field: 'attachments',
        itemIndex: idx,
        rawUrl: att?.url || '',
        projectId: pid,
        clientId: explicitClient,
        publicationState: row.status || 'open',
        expectedHost,
      }))
    })
  }

  for (const row of supportMessages) {
    const ticket = ticketMap.get(String(row.ticket_id))
    const pid = ticket?.project_id ? String(ticket.project_id) : null
    const explicitClient = pid ? (projectMap.get(pid) || null) : (ticket?.client_id && validClients.has(String(ticket.client_id)) ? String(ticket.client_id) : null)
    const atts = Array.isArray(row.attachments) ? row.attachments : []
    atts.forEach((att, idx) => {
      push(helpers.classifyLegacyAsset({
        table: 'support_messages',
        recordId: row.id,
        field: 'attachments',
        itemIndex: idx,
        rawUrl: att?.url || '',
        projectId: pid,
        clientId: explicitClient,
        publicationState: ticket?.status || 'open',
        expectedHost,
      }))
    })
  }

  for (const row of profiles) {
    const avatarUrl = row.settings && typeof row.settings === 'object' ? row.settings.avatar_url : ''
    push(helpers.classifyLegacyAsset({
      table: 'profiles',
      recordId: row.id,
      field: 'settings.avatar_url',
      rawUrl: avatarUrl || '',
      projectId: null,
      clientId: null,
      publicationState: 'staff_profile',
      expectedHost,
    }))
  }

  for (const row of companySettings) {
    const companyJson = row.company && typeof row.company === 'object' ? row.company : {}
    const founderJson = row.founder && typeof row.founder === 'object' ? row.founder : {}
    const brandFields = [
      { field: 'company.logo', url: companyJson.logo, state: 'branding_public' },
      { field: 'company.stamp', url: companyJson.stamp, state: 'branding_public' },
      { field: 'company.signature', url: companyJson.signature, state: 'branding_internal' },
      { field: 'founder.signature', url: founderJson.signature, state: 'branding_internal' },
    ]
    for (const bf of brandFields) {
      if (bf.url) {
        push(helpers.classifyLegacyAsset({
          table: 'company_settings',
          recordId: row.id,
          field: bf.field,
          rawUrl: bf.url,
          projectId: null,
          clientId: null,
          publicationState: bf.state,
          expectedHost,
        }))
      }
    }
  }

  for (const row of adsReports) {
    push(helpers.classifyLegacyAsset({
      table: 'ads_reports',
      recordId: row.id,
      field: 'storage_path',
      rawUrl: `/storage/v1/object/authenticated/${row.storage_bucket || 'ads-reports'}/${row.storage_path || ''}`,
      projectId: null,
      clientId: row.client_id ? String(row.client_id) : null,
      publicationState: row.published_to_client ? 'Published to Client' : 'Internal Only',
      expectedHost,
    }))
  }

  for (const row of aiKnowledge) {
    push(helpers.classifyLegacyAsset({
      table: 'ai_knowledge_base',
      recordId: row.id,
      field: 'file_url',
      rawUrl: row.file_url || '',
      projectId: null,
      clientId: null,
      publicationState: 'internal',
      expectedHost,
    }))
  }

  const now = new Date().toISOString()
  return {
    version: 1,
    generatedAt: now,
    updatedAt: now,
    buckets: (buckets || []).map(b => ({
      id: b.id,
      name: b.name,
      public: Boolean(b.public),
      fileSizeLimit: b.file_size_limit ?? null,
    })),
    summary: helpers.summarizeManifest(entries),
    entries,
  }
}

async function runMigrationStep({ db, manifest, mode, helpers, confirmRetire }) {
  const targetBucket = 'project-files-private'
  if (mode === 'apply' || mode === 'verify') {
    const { data: bucket, error: bucketErr } = await db.storage.getBucket(targetBucket)
    if (bucketErr || !bucket || bucket.public) {
      throw new Error('Target bucket project-files-private must exist and be private before applying migration')
    }
  }

  const fieldTypeByTable = {
    project_files: 'string',
    project_reports: 'string',
    project_requirement_submissions: 'string_array',
    client_notifications: 'attachment_array',
    support_messages: 'attachment_array',
  }

  for (const entry of manifest.entries) {
    if (entry.classification !== 'migrate_to_private') continue
    if (!entry.proposedDestinationBucket || !entry.proposedDestinationPath || !entry.proposedAppUrl) continue
    if (entry.parsed.kind !== 'supabase_storage') continue

    const fType = fieldTypeByTable[entry.table]
    if (!fType) continue

    if (mode === 'apply') {
      if (entry.status === 'verified' || entry.status === 'retired') continue
      try {
        const srcBucket = entry.parsed.bucket
        const srcPath = entry.parsed.objectPath
        const destBucket = entry.proposedDestinationBucket
        const destPath = entry.proposedDestinationPath

        if (srcBucket !== destBucket || srcPath !== destPath) {
          // Download source & compute SHA-256 without logging contents
          const { data: srcBlob, error: dlErr } = await db.storage.from(srcBucket).download(srcPath)
          if (dlErr || !srcBlob) throw new Error(`Source download failed: ${dlErr?.message || 'missing object'}`)
          const srcBuf = Buffer.from(await srcBlob.arrayBuffer())
          const srcHash = helpers.sha256Hex(srcBuf)
          entry.sourceBytes = srcBuf.length
          entry.sourceSha256 = srcHash

          // Upload to private bucket (upsert false; if already copied idempotently, download & verify checksum)
          const { error: upErr } = await db.storage.from(destBucket).upload(destPath, srcBuf, {
            contentType: srcBlob.type || 'application/octet-stream',
            upsert: false,
          })
          if (upErr && !/already exists|Duplicate/i.test(upErr.message || '')) {
            throw new Error(`Destination upload failed: ${upErr.message}`)
          }

          // Re-download destination to verify byte length & checksum before touching DB
          const { data: verifyBlob, error: vErr } = await db.storage.from(destBucket).download(destPath)
          if (vErr || !verifyBlob) throw new Error(`Destination verification download failed: ${vErr?.message || 'missing'}`)
          const destBuf = Buffer.from(await verifyBlob.arrayBuffer())
          const destHash = helpers.sha256Hex(destBuf)
          entry.destBytes = destBuf.length
          entry.destSha256 = destHash

          if (destBuf.length !== srcBuf.length || destHash !== srcHash) {
            throw new Error('Checksum or byte-length mismatch between source and private copy')
          }
          entry.status = 'copied'
        }

        // Update DB reference only after private copy verification succeeded
        const { data: row, error: fetchErr } = await db.from(entry.table).select(entry.field).eq('id', entry.recordId).maybeSingle()
        if (fetchErr || !row) throw new Error(`Target DB record unavailable: ${fetchErr?.message || entry.recordId}`)

        const { changed, nextValue } = helpers.replaceUrlInRecordField(
          row[entry.field],
          fType,
          entry.rawUrl,
          entry.proposedAppUrl,
          entry.itemIndex
        )
        if (changed) {
          const { error: updErr } = await db.from(entry.table).update({ [entry.field]: nextValue }).eq('id', entry.recordId)
          if (updErr) throw new Error(`DB update failed: ${updErr.message}`)
        }
        entry.status = 'verified'
        entry.error = undefined
      } catch (err) {
        entry.status = 'failed'
        entry.error = err?.message || 'Migration error'
      }
    } else if (mode === 'rollback') {
      if (entry.status !== 'db_updated' && entry.status !== 'verified') continue
      try {
        const { data: row, error: fetchErr } = await db.from(entry.table).select(entry.field).eq('id', entry.recordId).maybeSingle()
        if (fetchErr || !row) throw new Error(`Record unavailable for rollback: ${fetchErr?.message || entry.recordId}`)
        const { changed, nextValue } = helpers.replaceUrlInRecordField(
          row[entry.field],
          fType,
          entry.proposedAppUrl,
          entry.rawUrl,
          entry.itemIndex
        )
        if (changed) {
          const { error: updErr } = await db.from(entry.table).update({ [entry.field]: nextValue }).eq('id', entry.recordId)
          if (updErr) throw new Error(`Rollback DB update failed: ${updErr.message}`)
        }
        entry.status = 'pending'
        entry.error = undefined
      } catch (err) {
        entry.status = 'failed'
        entry.error = err?.message || 'Rollback error'
      }
    } else if (mode === 'retire-public') {
      if (!confirmRetire) {
        throw new Error('Refusing to remove public objects without --confirm-retire')
      }
      // Never delete source objects unless verified private copy + DB update succeeded,
      // and never delete if another pending/failed entry still points to the same source object.
      if (entry.status !== 'verified') continue
      if (entry.parsed.bucket === targetBucket || PUBLIC_BRANDING_SKIP(entry.parsed.bucket)) continue

      const stillReferenced = manifest.entries.some(
        other =>
          other.key !== entry.key &&
          other.parsed.kind === 'supabase_storage' &&
          other.parsed.bucket === entry.parsed.bucket &&
          other.parsed.objectPath === entry.parsed.objectPath &&
          other.status !== 'verified' &&
          other.status !== 'retired'
      )
      if (stillReferenced) continue

      const { error: remErr } = await db.storage.from(entry.parsed.bucket).remove([entry.parsed.objectPath])
      if (remErr) {
        entry.status = 'failed'
        entry.error = `Public cleanup failed: ${remErr.message}`
      } else {
        entry.status = 'retired'
        entry.error = undefined
      }
    }
  }

  manifest.updatedAt = new Date().toISOString()
  manifest.summary = helpers.summarizeManifest(manifest.entries)
  return manifest
}

function PUBLIC_BRANDING_SKIP(bucket) {
  return bucket === 'avatars' || bucket === 'branding' || bucket === 'public-assets'
}

async function main() {
  const args = parseArgs(process.argv)
  const helpers = loadMigrationHelpers()
  const { client: db, host } = getSupabaseAdmin()

  if (args.mode === 'inventory' || args.mode === 'dry-run') {
    const manifest = await buildManifest(db, host, helpers)
    if (args.manifest) {
      fs.writeFileSync(path.resolve(args.manifest), JSON.stringify(manifest, null, 2))
    }
    console.log(JSON.stringify({ mode: args.mode, summary: manifest.summary, buckets: manifest.buckets }, null, 2))
    return
  }

  if (!args.manifest || !fs.existsSync(path.resolve(args.manifest))) {
    throw new Error('Provide an existing --manifest=<path> produced by --mode=inventory or --mode=dry-run')
  }
  const manifestPath = path.resolve(args.manifest)
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  const updated = await runMigrationStep({ db, manifest, mode: args.mode, helpers, confirmRetire: args.confirmRetire })
  fs.writeFileSync(manifestPath, JSON.stringify(updated, null, 2))
  console.log(JSON.stringify({ mode: args.mode, summary: updated.summary }, null, 2))
}

if (require.main === module) {
  main().catch(err => {
    console.error(err?.message || 'Legacy file migration CLI error')
    process.exitCode = 1
  })
}

module.exports = { loadMigrationHelpers, runMigrationStep }
