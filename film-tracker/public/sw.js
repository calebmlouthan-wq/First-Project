// Lets Film Tracker open offline and install as an app. Own files only: network first, saved copy when offline.
const C = 'ft-v1';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Google, Gmail, TMDB go straight to the network
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); return r })
    .catch(() => caches.match(e.request)));
});
