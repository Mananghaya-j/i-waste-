const CACHE_VERSION = 'i-waste-pwa-v1'
const STATIC_CACHE = `${CACHE_VERSION}-static`
const APP_CACHE = `${CACHE_VERSION}-app`
const OFFLINE_URL = '/offline.html'
const PRECACHE_URLS = [
  '/',
  '/index.html',
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
]
const STATIC_FILE = /\.(?:avif|css|eot|gif|ico|jpe?g|js|mjs|png|svg|ttf|webp|woff2?)$/i
const SAFE_PUBLIC_API_PATHS = new Set(['/api/public/dashboard'])

async function networkFirstPublicApi(request) {
  const cache = await caches.open(APP_CACHE)
  let response
  try {
    response = await fetch(request)
  } catch {
    const cachedResponse = await cache.match(request)
    if (cachedResponse) return cachedResponse
    return new Response(JSON.stringify({ error: { message: 'This data is unavailable while offline.' } }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  }

  const cacheControl = response.headers.get('cache-control') || ''
  const vary = response.headers.get('vary') || ''
  if (response.ok
    && response.type === 'basic'
    && !/\b(?:private|no-store)\b/i.test(cacheControl)
    && vary !== '*') {
    try {
      await cache.put(request, response.clone())
    } catch (error) {
      console.warn('Public dashboard response could not be cached.', error)
    }
  }
  return response
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE)
    await cache.addAll(PRECACHE_URLS)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys()
    await Promise.all(cacheNames
      .filter((name) => name.startsWith('i-waste-pwa-') && name !== STATIC_CACHE && name !== APP_CACHE)
      .map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const requestUrl = new URL(request.url)
  if (request.method !== 'GET' || requestUrl.origin !== self.location.origin) return

  if (requestUrl.pathname.startsWith('/api/')) {
    event.respondWith(SAFE_PUBLIC_API_PATHS.has(requestUrl.pathname)
      ? networkFirstPublicApi(request)
      : fetch(request))
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request)
        if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
          const cache = await caches.open(APP_CACHE)
          await cache.put('/index.html', response.clone())
        }
        return response
      } catch {
        const cachedPage = await caches.match(request)
        if (cachedPage) return cachedPage
        return await caches.match('/index.html') || await caches.match(OFFLINE_URL)
      }
    })())
    return
  }

  const isDevSource = ['localhost', '127.0.0.1', '[::1]'].includes(requestUrl.hostname)
    && (requestUrl.pathname.startsWith('/frontend/src/') || requestUrl.pathname.startsWith('/node_modules/'))
  if (isDevSource) return

  if (STATIC_FILE.test(requestUrl.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE)
      const cachedResponse = await cache.match(request)
      if (cachedResponse) return cachedResponse
      const response = await fetch(request)
      if (response.ok && response.type === 'basic') await cache.put(request, response.clone())
      return response
    })())
  }
})

self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data?.json() || {}
  } catch {
    payload = { body: event.data?.text() || '' }
  }

  const title = payload.title || 'i-WASTE update'
  const options = {
    body: payload.body || 'You have a new update.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: payload.url || '/' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const target = new URL(event.notification.data?.url || '/', self.location.origin)
    if (target.origin !== self.location.origin) target.href = self.location.origin
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of clients) {
      if (client.url.startsWith(self.location.origin) && 'focus' in client) {
        await client.navigate(target.href)
        return client.focus()
      }
    }
    return self.clients.openWindow(target.href)
  })())
})
