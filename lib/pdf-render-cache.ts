import { createHash } from 'node:crypto'

// Only cache completed bytes inside this server process. Permissions and document
// visibility are checked on every request before the renderer is invoked.
const MAX_BYTES = 16 * 1024 * 1024
const MAX_ENTRIES = 40
const TTL = 120_000
const completed = new Map<string, { bytes: Buffer; expires: number }>()
const pending = new Map<string, Promise<Buffer>>()
let size = 0

function discard(key: string) {
  const entry = completed.get(key)
  if (entry) size -= entry.bytes.length
  completed.delete(key)
}

export async function cachedPdf(payload: unknown, html: string | undefined, render: () => Promise<Buffer>) {
  // Some templates derive the issue date and payment reference at render time.
  const key = createHash('sha256').update(JSON.stringify([new Date().toDateString(), payload, html])).digest('hex')
  const now = Date.now()
  for (const [id, entry] of completed) if (entry.expires <= now) discard(id)
  const hit = completed.get(key)
  if (hit) {
    completed.delete(key)
    completed.set(key, hit)
    return hit.bytes
  }

  const existing = pending.get(key)
  if (existing) return existing
  const work = Promise.resolve().then(render)
  pending.set(key, work)
  try {
    const bytes = await work
    if (bytes.length && bytes.length <= MAX_BYTES) {
      while (completed.size >= MAX_ENTRIES || size + bytes.length > MAX_BYTES) {
        discard(completed.keys().next().value!)
      }
      completed.set(key, { bytes, expires: Date.now() + TTL })
      size += bytes.length
    }
    return bytes
  } finally {
    pending.delete(key)
  }
}
