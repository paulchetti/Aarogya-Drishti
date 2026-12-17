// The build supplies assets and cacheName. Never cache API responses or user images.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('aarogya-shell-') && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const shell = request.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname);
  if (!shell && (!assets.includes(url.pathname) || url.search)) return;
  const cached = async key => (await caches.open(cacheName)).match(key);
  if (shell) {
    event.respondWith(fetch(request).catch(()=>cached('/index.html')));
  } else {
    event.respondWith(cached(url.pathname).then(hit=>hit || fetch(request)));
  }
});
