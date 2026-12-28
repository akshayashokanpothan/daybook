// Keeps the app opening without a connection. Always tries the network first, so updates show at once.
// Sessions are not cached here: app.js keeps its own copy of the course.
const CACHE = 'daybook-v10';
const SHELL = ['/', '/app.js', '/assignments.svg', '/avatar.svg', '/courses.js', '/favicon.svg', '/fonts/ibm-plex-mono-latin-500-normal.woff2', '/fonts/ibm-plex-mono-latin-600-normal.woff2', '/fonts/inter.woff2', '/logo.svg', '/sample.js', '/splash.js', '/styles.css', '/tokens.css'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // no-cache: the phone's own copy is checked with the server, so page and script stay the same version.
  event.respondWith(fetch(request, { cache: 'no-cache' }).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
    }
    return response;
  }).catch(async () => (await caches.match(request, { ignoreSearch: true })) ?? Response.error()));
});

// A new chat message: show it, and tell the server it has arrived so the sender sees two ticks.
self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? {};
  // With that chat already on screen it plays its own sound, so the notification stays quiet.
  const shown = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
    const silent = windows.some((w) => w.visibilityState === 'visible' && new URL(w.url).hash === new URL(data.url || '/', location.origin).hash);
    return self.registration.showNotification(data.title || 'Daybook', { body: data.body, icon: '/apple-touch-icon.png', tag: data.url, renotify: Boolean(data.url), silent, data: { url: data.url } });
  });
  event.waitUntil(Promise.all([
    shown,
    data.id && fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'received', id: data.id }) }).catch(() => {}),
  ]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/v2/', location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
    const app = windows.find((w) => new URL(w.url).pathname.startsWith('/v2/'));
    if (!app) return self.clients.openWindow(url);
    await app.focus();
    return app.navigate(url).catch(() => self.clients.openWindow(url));
  }));
});
