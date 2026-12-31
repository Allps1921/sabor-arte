const CACHE = 'sabor-e-arte-shell-v3'
const SHELL = ['/', '/manifest.webmanifest', '/favicon.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((key) => key.startsWith('sabor-e-arte-') && key !== CACHE).map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  if (!SHELL.includes(url.pathname) && !/^\/assets\/[\w.-]+$/.test(url.pathname)) return
  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    try {
      const response = await fetch(event.request)
      if (response.ok && !response.headers.get('cache-control')?.includes('no-store')) {
        await cache.put(event.request, response.clone())
      }
      return response
    } catch {
      return await cache.match(event.request) ?? Response.error()
    }
  })())
})

// Toque no aviso: volta para o app já aberto.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const [client] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    return client ? client.focus() : self.clients.openWindow('/')
  })())
})
