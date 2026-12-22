// The build supplies assets and cacheName. Never cache API responses or user images.
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(assets.map(path => new Request(path, { cache: 'reload' })));
    // Activate only a complete release. Never interrupt an open consultation by reloading it.
    if (activateOnInstall) await self.skipWaiting();
  })());
});
self.addEventListener('message', event => {
  if (event.data !== 'check-offline' || !event.ports[0]) return;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const keys = new Set((await cache.keys()).map(request => request.url));
    const missing = assets.filter(path => !keys.has(new URL(path,self.location.origin).href));
    let complete = !missing.length;
    if (missing.length) {
      // Only repair a matching release. Never mix new HTML with an older bundle.
      try {
        const response = await fetch('/oral-sw.js',{cache:'no-store'});
        if (response.ok && (await response.text()).includes(JSON.stringify(cacheName))) {
          await cache.addAll(missing);
          complete = true;
        }
      } catch { /* Verification will report that offline storage is incomplete. */ }
    }
    event.ports[0].postMessage({complete,assets});
  })());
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
  if (runtimeUrls.includes(url.pathname) && !url.search) {
    event.respondWith(caches.open('aarogya-medgemma-runtime').then(async cache =>
      (await cache.match(request)) || fetch(request)));
    return;
  }
  const shell = request.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname);
  if (!shell && (!assets.includes(url.pathname) || url.search)) return;
  const cached = async key => (await caches.open(cacheName)).match(key);
  if (shell) {
    // Serve the same build as the cached chunks. This also works on a connected
    // phone with no usable mobile data. Worker updates replace the complete set.
    event.respondWith(cached('/index.html').then(hit=>hit || fetch(request)));
  } else {
    event.respondWith(cached(url.pathname).then(hit=>hit || fetch(request)));
  }
});
