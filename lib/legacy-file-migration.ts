import * as crypto from 'node:crypto'

export type StorageAccessType = 'public' | 'sign' | 'authenticated' | 'direct_path'

export type ParsedFileReference =
  | { kind: 'empty' }
  | { kind: 'already_private_route'; privatePath: string; projectId?: string }
  | { kind: 'data_uri' }
  | { kind: 'external_url'; url: string }
  | {
      kind: 'supabase_storage'
      accessType: StorageAccessType
      bucket: string
      objectPath: string
      raw: string
    }

export type AssetClassification =
  | 'already_private'
  | 'public_branding'
  | 'migrate_to_private'
  | 'ambiguous_ownership'
  | 'external_link'

export interface LegacyFileCandidate {
  key: string
  table:
    | 'project_files'
    | 'project_reports'
    | 'project_requirement_submissions'
    | 'client_notifications'
    | 'support_messages'
    | 'company_settings'
    | 'profiles'
    | 'team_members'
    | 'ads_reports'
    | 'ai_knowledge_base'
  recordId: string
  field: string
  itemIndex?: number
  rawUrl: string
  parsed: ParsedFileReference
  projectId: string | null
  clientId: string | null
  publicationState: string
  classification: AssetClassification
  reason: string
  proposedDestinationBucket: string | null
  proposedDestinationPath: string | null
  proposedAppUrl: string | null
  status: 'pending' | 'copied' | 'db_updated' | 'verified' | 'retired' | 'skipped' | 'failed'
  sourceBytes?: number
  sourceSha256?: string
  destBytes?: number
  destSha256?: string
  error?: string
}

export interface LegacyFileManifest {
  version: 1
  generatedAt: string
  updatedAt: string
  buckets: Array<{ id: string; name: string; public: boolean; fileSizeLimit: number | null }>
  summary: {
    totalScanned: number
    migrateToPrivate: number
    alreadyPrivate: number
    publicBranding: number
    ambiguousOwnership: number
    externalLinks: number
    completed: number
    failed: number
    retired: number
  }
  entries: LegacyFileCandidate[]
}

const PRIVATE_DOWNLOAD_PREFIX = '/api/project-files/download?path='
const SAFE_PROJECT_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/
const PUBLIC_BRANDING_BUCKETS = new Set(['avatars', 'branding', 'public-assets'])

export function parseSupabaseStorageUrl(rawValue: unknown, expectedHost?: string): ParsedFileReference {
  if (typeof rawValue !== 'string') return { kind: 'empty' }
  const raw = rawValue.trim()
  if (!raw) return { kind: 'empty' }
  if (raw.startsWith('data:')) return { kind: 'data_uri' }

  if (raw.startsWith(PRIVATE_DOWNLOAD_PREFIX)) {
    const encoded = raw.slice(PRIVATE_DOWNLOAD_PREFIX.length)
    try {
      const decoded = decodeURIComponent(encoded)
      const projectId = decoded.includes('/') ? decoded.split('/')[0] : undefined
      return { kind: 'already_private_route', privatePath: decoded, projectId }
    } catch {
      return { kind: 'already_private_route', privatePath: encoded }
    }
  }

  const storageRegex = /\/storage\/v1\/object\/(public|sign|authenticated)\/([^/?#]+)\/([^?#]+)/i
  const match = raw.match(storageRegex)
  if (match) {
    try {
      if (raw.startsWith('http://') || raw.startsWith('https://')) {
        const urlObj = new URL(raw)
        if (expectedHost && urlObj.hostname.toLowerCase() !== expectedHost.toLowerCase() && !urlObj.hostname.endsWith('.supabase.co')) {
          return { kind: 'external_url', url: raw }
        }
      }
      const accessType = match[1].toLowerCase() as StorageAccessType
      const bucket = decodeURIComponent(match[2])
      const objectPath = decodeURIComponent(match[3])
      return { kind: 'supabase_storage', accessType, bucket, objectPath, raw }
    } catch {
      return { kind: 'external_url', url: raw }
    }
  }

  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) {
    return { kind: 'external_url', url: raw }
  }

  return { kind: 'external_url', url: raw }
}

export function extractSafeExtension(objectPath: string): string {
  const clean = objectPath.split('?')[0].split('#')[0]
  const base = clean.split('/').pop() || ''
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return 'bin'
  const ext = base.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '')
  return ext || 'bin'
}

export function buildPrivateDestinationKey(projectId: string, sourceObjectPath: string, deterministicSeed: string): string {
  if (!SAFE_PROJECT_ID_RE.test(projectId)) {
    throw new Error(`Unsafe project ID for private storage key: ${projectId}`)
  }
  const hash = crypto.createHash('sha256').update(deterministicSeed).digest('hex')
  const uuidLike = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`
  const ext = extractSafeExtension(sourceObjectPath)
  return `${projectId}/${uuidLike}.${ext}`
}

export function buildPrivateAppUrl(destinationKey: string): string {
  return `${PRIVATE_DOWNLOAD_PREFIX}${encodeURIComponent(destinationKey)}`
}

export function sha256Hex(data: Uint8Array | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex')
}

export function classifyLegacyAsset(input: {
  table: LegacyFileCandidate['table']
  recordId: string
  field: string
  itemIndex?: number
  rawUrl: string
  projectId: string | null
  clientId: string | null
  publicationState: string
  expectedHost?: string
}): LegacyFileCandidate {
  const key = `${input.table}:${input.recordId}:${input.field}:${input.itemIndex ?? 'single'}`
  const parsed = parseSupabaseStorageUrl(input.rawUrl, input.expectedHost)

  const base: LegacyFileCandidate = {
    key,
    table: input.table,
    recordId: String(input.recordId),
    field: input.field,
    ...(input.itemIndex !== undefined ? { itemIndex: input.itemIndex } : {}),
    rawUrl: input.rawUrl,
    parsed,
    projectId: input.projectId ? String(input.projectId) : null,
    clientId: input.clientId ? String(input.clientId) : null,
    publicationState: input.publicationState,
    classification: 'external_link',
    reason: '',
    proposedDestinationBucket: null,
    proposedDestinationPath: null,
    proposedAppUrl: null,
    status: 'pending',
  }

  if (parsed.kind === 'empty' || parsed.kind === 'data_uri' || parsed.kind === 'external_url') {
    return {
      ...base,
      classification: 'external_link',
      status: 'skipped',
      reason: parsed.kind === 'data_uri' ? 'Inline data URI (not a public storage object)' : 'External or non-storage reference',
    }
  }

  if (parsed.kind === 'already_private_route') {
    return {
      ...base,
      classification: 'already_private',
      status: 'skipped',
      reason: 'Already references authorized /api/project-files/download route',
    }
  }

  // Branding & public profile assets must not be blindly broken or privatized with project documents
  if (
    input.table === 'company_settings' ||
    input.table === 'profiles' ||
    input.table === 'team_members' ||
    PUBLIC_BRANDING_BUCKETS.has(parsed.bucket)
  ) {
    return {
      ...base,
      classification: 'public_branding',
      status: 'skipped',
      reason: `Shared/public branding or profile bucket (${parsed.bucket}); keep separate from private client migration`,
    }
  }

  if (input.table === 'ads_reports' || parsed.bucket === 'ads-reports') {
    return {
      ...base,
      classification: 'already_private',
      status: 'skipped',
      reason: 'Stored in private ads-reports bucket behind authorized download handler',
    }
  }

  if (parsed.bucket === 'project-files-private' && SAFE_PROJECT_ID_RE.test(input.projectId || '')) {
    const destAppUrl = buildPrivateAppUrl(parsed.objectPath)
    return {
      ...base,
      classification: 'migrate_to_private',
      reason: 'Object already resides in project-files-private; update raw storage URL to authorized download route',
      proposedDestinationBucket: 'project-files-private',
      proposedDestinationPath: parsed.objectPath,
      proposedAppUrl: destAppUrl,
    }
  }

  // Ownership check: strictly require verified projectId AND explicit clientId (never guess from company labels)
  if (!input.projectId || !SAFE_PROJECT_ID_RE.test(input.projectId) || !input.clientId) {
    return {
      ...base,
      classification: 'ambiguous_ownership',
      status: 'skipped',
      reason: !input.projectId
        ? 'Missing verified project_id; manual ownership review required before moving'
        : 'Missing explicit client_id on owning project/ticket; do not guess ownership from company name',
    }
  }

  const destPath = buildPrivateDestinationKey(
    input.projectId,
    parsed.objectPath,
    `${input.table}:${input.recordId}:${input.field}:${input.itemIndex ?? 'single'}:${parsed.bucket}/${parsed.objectPath}`
  )

  return {
    ...base,
    classification: 'migrate_to_private',
    reason: `Migrate public storage object (${parsed.bucket}) into project-files-private with verified project & client ownership`,
    proposedDestinationBucket: 'project-files-private',
    proposedDestinationPath: destPath,
    proposedAppUrl: buildPrivateAppUrl(destPath),
  }
}

export function replaceUrlInRecordField(
  currentValue: unknown,
  fieldType: 'string' | 'string_array' | 'attachment_array',
  oldUrl: string,
  newUrl: string,
  itemIndex?: number
): { changed: boolean; nextValue: unknown } {
  if (fieldType === 'string') {
    if (typeof currentValue !== 'string' || currentValue === newUrl) {
      return { changed: false, nextValue: currentValue }
    }
    if (currentValue !== oldUrl) {
      return { changed: false, nextValue: currentValue }
    }
    return { changed: true, nextValue: newUrl }
  }

  if (fieldType === 'string_array') {
    if (!Array.isArray(currentValue)) return { changed: false, nextValue: currentValue }
    let changed = false
    const next = currentValue.map((item, idx) => {
      if ((itemIndex === undefined || idx === itemIndex) && item === oldUrl) {
        changed = true
        return newUrl
      }
      return item
    })
    return { changed, nextValue: next }
  }

  if (!Array.isArray(currentValue)) return { changed: false, nextValue: currentValue }
  let changed = false
  const next = currentValue.map((item, idx) => {
    if (
      item &&
      typeof item === 'object' &&
      (itemIndex === undefined || idx === itemIndex) &&
      (item as Record<string, unknown>).url === oldUrl
    ) {
      changed = true
      return { ...(item as Record<string, unknown>), url: newUrl }
    }
    return item
  })
  return { changed, nextValue: next }
}

export function summarizeManifest(entries: LegacyFileCandidate[]): LegacyFileManifest['summary'] {
  let migrateToPrivate = 0
  let alreadyPrivate = 0
  let publicBranding = 0
  let ambiguousOwnership = 0
  let externalLinks = 0
  let completed = 0
  let failed = 0
  let retired = 0

  for (const e of entries) {
    if (e.classification === 'migrate_to_private') migrateToPrivate++
    else if (e.classification === 'already_private') alreadyPrivate++
    else if (e.classification === 'public_branding') publicBranding++
    else if (e.classification === 'ambiguous_ownership') ambiguousOwnership++
    else externalLinks++

    if (e.status === 'verified' || e.status === 'db_updated') completed++
    if (e.status === 'failed') failed++
    if (e.status === 'retired') retired++
  }

  return {
    totalScanned: entries.length,
    migrateToPrivate,
    alreadyPrivate,
    publicBranding,
    ambiguousOwnership,
    externalLinks,
    completed,
    failed,
    retired,
  }
}
