/* Read-only smoke checks against a locally running, isolated portal build. */
const assert = require('node:assert/strict')
const base = new URL(process.env.PORTAL_SMOKE_URL || 'http://localhost:3100')
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
  throw new Error('Run these synthetic smoke checks against a local fixture only.')
}
async function expect(path, status, type, location) {
  const response = await fetch(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(15000) })
  assert.equal(response.status, status, path)
  if (type) assert.ok(response.headers.get('content-type')?.includes(type), path)
  if (location) assert.equal(new URL(response.headers.get('location'), base).pathname, location, path)
  await response.body?.cancel()
  console.log(path, status)
}

async function main() {
  for (const path of ['/', '/login', '/client/login', '/client/reset-password', '/privacy', '/terms']) {
    await expect(path, 200, 'text/html')
  }
  await expect('/sw.js', 200, 'javascript')
  await expect('/manifest.json', 200, 'application/json')
  await expect('/icon-192.png', 200, 'image/png')
  await expect('/icon-72.png', 200, 'image/png')
  for (const path of ['/dashboard', '/documents', '/projects', '/support', '/settings', '/finance', '/team']) {
    await expect(path, 307, undefined, '/login')
  }
  for (const path of ['/api/search', '/api/client/session', '/api/client/notifications', '/api/client/documents', '/api/client/meetings', '/api/client/workspace']) {
    await expect(path, 401, 'application/json')
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
