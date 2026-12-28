// The production bundle prepends VERSION and FILES. Never cache players, rooms or account data.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(FILES))
      .then(() => self.skipWaiting()),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('matchpoint-') && k !== VERSION).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (event) => {
  const u = new URL(event.request.url)
  if (event.request.method !== 'GET' || u.origin !== location.origin || !FILES.includes(u.pathname)) return
  event.respondWith(
    caches
      .open(VERSION)
      .then((c) => c.match(u.pathname))
      .then((cached) => {
        if (u.pathname === '/') return fetch(event.request).catch(() => cached)
        return cached || fetch(event.request)
      }),
  )
})
