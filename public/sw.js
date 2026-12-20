// Netgain Operating Portal — Service Worker
// Handles PWA offline fallback, static asset caching, and Web Push notifications

const CACHE_NAME = 'netgain-portal-static-v2'
const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/icon-72.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
  '/logo.png',
]

const STATIC_ASSET_PATTERN = /^\/(_next\/static\/|fonts\/|icon-.*\.png$|apple-touch-icon\.png$|logo\.png$|netgain-landscape\.webp$|favicon\.ico$|manifest\.json$)/

function offlinePageResponse() {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <title>Offline — Netgain Portal</title>
  <style>
    :root { color-scheme: light dark; }
    body {
      margin: 0; min-height: 100svh; display: grid; place-items: center; padding: 1.5rem;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f4f7f5; color: #121417;
    }
    @media (prefers-color-scheme: dark) {
      body { background: #0a0b0b; color: #f6f7f9; }
      .card { background: #16181a !important; border-color: #292c30 !important; }
      .muted { color: #aeb3bd !important; }
    }
    .card {
      width: min(100%, 26rem); padding: 2rem; border-radius: 1.25rem;
      background: #ffffff; border: 1px solid #dfe5e2; text-align: center;
      box-shadow: 0 20px 48px -32px rgba(5, 118, 92, 0.35);
    }
    .badge {
      display: inline-block; padding: .35rem .7rem; border-radius: 999px;
      background: rgba(5, 118, 92, 0.12); color: #05765c;
      font-size: .75rem; font-weight: 600; letter-spacing: .06em; text-transform: uppercase;
    }
    h1 { margin: 1rem 0 .5rem; font-size: 1.5rem; letter-spacing: -.03em; }
    p { margin: 0 0 1.5rem; font-size: .94rem; line-height: 1.55; color: #545b68; }
    button {
      width: 100%; min-height: 46px; border: 0; border-radius: .75rem; cursor: pointer;
      background: #05765c; color: #ffffff; font-size: .95rem; font-weight: 600;
    }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">Offline Mode</span>
    <h1>You're offline</h1>
    <p class="muted">Netgain Portal needs an internet connection to load your live projects, documents, and invoices.</p>
    <button type="button" onclick="window.location.reload()">Try again</button>
  </main>
</body>
</html>`
  return new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  })
}

// ─── Install & Activate ─────────────────────────────────────────────────────

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          fetch(url, { cache: 'reload' }).then((res) => {
            if (res.ok) return cache.put(url, res)
          })
        )
      )
    })
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('netgain-portal-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => clients.claim())
  )
})

// ─── Fetch (PWA Installability + Safe Offline Support) ──────────────────────

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Never intercept or cache API calls or dynamic Next.js data payloads
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_next/data/')) {
    return
  }

  // Navigation requests: network-first, with cached landing shell or branded offline screen
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        if (url.pathname === '/') {
          const cachedHome = await caches.match('/')
          if (cachedHome) return cachedHome
        }
        return offlinePageResponse()
      })
    )
    return
  }

  // Public static assets & immutable Next.js bundles: stale-while-revalidate
  if (STATIC_ASSET_PATTERN.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request)
        const networkPromise = fetch(request)
          .then((res) => {
            if (res.ok && res.type === 'basic') {
              void cache.put(request, res.clone())
            }
            return res
          })
          .catch(() => null)

        if (cached) {
          void networkPromise
          return cached
        }
        const fresh = await networkPromise
        return fresh || new Response('', { status: 504, statusText: 'Offline' })
      })
    )
  }
})

// ─── Push Event ─────────────────────────────────────────────────────────────
// Fired when the server sends a push message via web-push

self.addEventListener('push', (event) => {
  let data = {
    title: 'Netgain Portal',
    body: 'You have a new notification.',
    url: '/',
    icon: '/icon-192.png',
    badge: '/icon-72.png',
    tag: 'netgain-notif',
    type: 'info'
  }

  // Parse the push payload (JSON sent from /api/push/send)
  if (event.data) {
    try {
      const parsed = event.data.json()
      data = { ...data, ...parsed }
    } catch {
      data.body = event.data.text()
    }
  }

  // Map notification type to an emoji prefix for visual flair
  const typeEmoji = {
    support: '🎫',
    document: '📄',
    file: '📁',
    requirement: '📋',
    meeting: '📅',
    payment: '💳',
    success: '✅',
    warning: '⚠️',
    info: 'ℹ️'
  }[data.type] || '🔔'

  const options = {
    body: data.body,
    icon: data.icon || '/icon-192.png',
    badge: data.badge || '/icon-72.png',
    tag: data.tag || `netgain-${Date.now()}`,
    // Reuse the same tag to replace repeated notifications of same type
    renotify: true,
    // Keep the notification visible until the user interacts
    requireInteraction: false,
    // WhatsApp-style vibration pattern: buzz-pause-buzz
    vibrate: [200, 100, 200],
    // Store the URL to navigate to on click
    data: {
      url: data.url || '/',
      notifId: data.notifId || null
    },
    actions: [
      {
        action: 'open',
        title: 'Open Portal'
      },
      {
        action: 'dismiss',
        title: 'Dismiss'
      }
    ],
    // Silent: false — let the OS play the default notification sound
    silent: false,
    // Timestamp for ordering
    timestamp: Date.now()
  }

  // Prepend the type emoji to the title
  const title = `${typeEmoji} ${data.title}`

  event.waitUntil(
    self.registration.showNotification(title, options)
  )
})

// ─── Notification Click ──────────────────────────────────────────────────────
// When user clicks the notification or an action button

self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  if (event.action === 'dismiss') {
    // User dismissed — just close, do nothing
    return
  }

  // Get the URL from the notification data
  const targetUrl = (event.notification.data && event.notification.data.url)
    ? event.notification.data.url
    : '/'

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // Check if there's already a window open for this portal
      for (const client of windowClients) {
        // If we find an open tab for our portal, focus it and navigate
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.focus()
          client.navigate(targetUrl)
          return
        }
      }
      // Otherwise, open a new tab
      if (clients.openWindow) {
        return clients.openWindow(targetUrl)
      }
    })
  )
})

// ─── Notification Close ──────────────────────────────────────────────────────

self.addEventListener('notificationclose', (event) => {
  // Optional: log that user dismissed the notification
  // Can be used for analytics in the future
})

// ─── Push Subscription Change ────────────────────────────────────────────────
// Fired when the browser automatically rotates push keys (rare but important)

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: event.oldSubscription
        ? event.oldSubscription.options.applicationServerKey
        : null
    }).then((subscription) => {
      // Re-register the new subscription
      return fetch('/api/push/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: subscription.toJSON(),
          userType: 'admin', // Will be overridden by stored value if needed
          resubscribe: true
        })
      })
    })
  )
})
