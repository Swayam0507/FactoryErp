const CACHE_VERSION = 'vaghani-erp-v1';

self.addEventListener('install', (event) => {
  // Skip waiting so the new SW activates immediately after install.
  // This is safe because our fetch handler is network-first (pass-through).
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Clean up any old caches from previous versions
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_VERSION)
          .map((name) => caches.delete(name))
      );

      // IMPORTANT: Only claim clients if there is no existing controller.
      // On first visit, navigator.serviceWorker.controller is null, so we claim
      // to start controlling the page immediately. On subsequent SW updates,
      // the page already has a controller, so we skip claim() to avoid
      // triggering a controllerchange → reload loop.
      const allClients = await clients.matchAll({ type: 'window' });
      const hasControlledClients = allClients.some(
        (client) => client.url && new URL(client.url).origin === self.location.origin
      );

      // On a truly fresh install (no existing controller for these clients),
      // we DO want to claim. But we guard against update-triggered claim loops
      // by checking if this is the very first SW activation (no old caches existed).
      if (cacheNames.length === 0) {
        // First-ever install — safe to claim
        await clients.claim();
      }
      // On updates: skip clients.claim() — the old SW already controls the page.
      // The new SW will take over on next navigation automatically.
    })()
  );
});

self.addEventListener('fetch', (event) => {
  // Network-first pass-through: let the browser handle all requests normally.
  // This is sufficient for PWA installability criteria without risking
  // stale cache issues.
  const { request } = event;

  // Only handle same-origin requests; let cross-origin pass through
  if (!request.url.startsWith(self.location.origin)) {
    return;
  }

  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }

  // Skip API routes and auth-related requests
  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_next/')) {
    return;
  }

  // Network-first with no cache fallback — pure pass-through for PWA compliance
  event.respondWith(
    fetch(request).catch(() => {
      // If network fails and we had a cached version, serve it
      return caches.match(request);
    })
  );
});
