/**
 * Hybrid Server Cache Layer (In-Memory L1 + Optional Upstash Redis REST L2)
 * Accelerates settings, document templates, lookups, and PDF payloads across routes.
 * Includes in-flight request deduplication so concurrent requests trigger one query.
 */

interface CacheEntry {
  value: unknown
  expiresAt: number
}

const g = globalThis as typeof globalThis & {
  __nbosServerCacheMap?: Map<string, CacheEntry>
  __nbosServerCacheInFlight?: Map<string, Promise<unknown>>
}

const memoryMap = g.__nbosServerCacheMap ?? new Map<string, CacheEntry>()
g.__nbosServerCacheMap = memoryMap

const inFlightMap = g.__nbosServerCacheInFlight ?? new Map<string, Promise<unknown>>()
g.__nbosServerCacheInFlight = inFlightMap

function getRedisConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.REDIS_REST_TOKEN
  if (!url || !token) return null
  return { url: url.replace(/\/+$/, ''), token }
}

export function isRedisConfigured(): boolean {
  return getRedisConfig() !== null
}

async function redisGet<T>(key: string): Promise<T | null> {
  const cfg = getRedisConfig()
  if (!cfg) return null
  try {
    const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
      cache: 'no-store',
    })
    if (!res.ok) return null
    const json = await res.json()
    if (json?.result === null || json?.result === undefined) return null
    return typeof json.result === 'string' ? (JSON.parse(json.result) as T) : (json.result as T)
  } catch {
    return null
  }
}

async function redisSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const cfg = getRedisConfig()
  if (!cfg) return
  try {
    await fetch(`${cfg.url}/set/${encodeURIComponent(key)}/${encodeURIComponent(JSON.stringify(value))}?EX=${Math.max(1, Math.round(ttlSeconds))}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}` },
      cache: 'no-store',
    })
  } catch {
    // Graceful fallback to L1 memory cache
  }
}

async function redisDel(keys: string[]): Promise<void> {
  const cfg = getRedisConfig()
  if (!cfg || keys.length === 0) return
  try {
    await fetch(`${cfg.url}/del/${keys.map(encodeURIComponent).join('/')}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}` },
      cache: 'no-store',
    })
  } catch {
    // Graceful fallback
  }
}

export async function getServerCache<T>(key: string): Promise<T | null> {
  const hit = memoryMap.get(key)
  if (hit && hit.expiresAt > Date.now()) {
    return hit.value as T
  }
  if (hit) memoryMap.delete(key)

  const remote = await redisGet<T>(key)
  if (remote !== null) {
    memoryMap.set(key, { value: remote, expiresAt: Date.now() + 30_000 })
    return remote
  }
  return null
}

export async function setServerCache<T>(key: string, value: T, ttlSeconds = 60): Promise<void> {
  memoryMap.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  })
  await redisSet(key, value, ttlSeconds)
}

export async function getOrSetServerCache<T>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const cached = await getServerCache<T>(key)
  if (cached !== null) return cached

  const existing = inFlightMap.get(key)
  if (existing) {
    return (await existing) as T
  }

  const work = (async () => {
    try {
      const value = await fetcher()
      if (value !== undefined && value !== null) {
        await setServerCache(key, value, ttlSeconds)
      }
      return value
    } finally {
      inFlightMap.delete(key)
    }
  })()

  inFlightMap.set(key, work)
  return await work
}

export async function invalidateServerCache(keys: string | string[]): Promise<void> {
  const list = Array.isArray(keys) ? keys : [keys]
  for (const k of list) {
    memoryMap.delete(k)
    inFlightMap.delete(k)
  }
  await redisDel(list)
}

export async function invalidateServerCachePrefix(prefix: string): Promise<void> {
  const matching: string[] = []
  for (const k of Array.from(memoryMap.keys())) {
    if (k.startsWith(prefix)) {
      memoryMap.delete(k)
      matching.push(k)
    }
  }
  for (const k of Array.from(inFlightMap.keys())) {
    if (k.startsWith(prefix)) inFlightMap.delete(k)
  }
  if (matching.length > 0) {
    await redisDel(matching)
  }
}
