// Checks for a new index.html on every load, ignoring how long the browser may
// keep it. That page names the matching scripts and styles, so nothing is stored here.
export {}; // a module, so that it can say what kind of worker it is
declare const self: ServiceWorkerGlobalScope;

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode !== 'navigate') return;
  // Without a connection, show the browser's last copy while the game reconnects.
  event.respondWith(fetch(request, { cache: 'no-cache' }).catch(() => fetch(request, { cache: 'force-cache' })));
});
