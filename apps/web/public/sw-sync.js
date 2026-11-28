// Background Sync hook imported into the Workbox service worker.
// The outbox lives in encrypted IndexedDB; the page owns the sync logic, so the
// service worker only wakes open pages to flush it.
self.addEventListener('sync', (event) => {
  if (event.tag !== 'asha-outbox') return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const c of clients) c.postMessage({ type: 'sync-outbox' });
    }),
  );
});
