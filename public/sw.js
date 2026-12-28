// Keeps the app opening without a connection. Always tries the network first, so updates show at once.
// Sessions are not cached here: app.js keeps its own copy of the course.
const CACHE = 'daybook-v4';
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
