// Keeps the app opening without a connection. Always tries the network first, so updates show at once.
// Sessions are not cached here: app.js keeps its own copy of the course.
const CACHE = 'daybook-v64';
const SHELL = ['/', '/app.js', '/assignments.svg', '/avatar.svg', '/courses.js', '/favicon.svg', '/fonts/ibm-plex-mono-latin-500-normal.woff2', '/fonts/ibm-plex-mono-latin-600-normal.woff2', '/fonts/inter.woff2', '/logo.svg', '/sample.js', '/splash.js', '/styles.css', '/tokens.css',
  '/v2/', '/v2/account.js', '/v2/app.js', '/v2/bonus.svg', '/v2/buddy.js', '/v2/buddy.svg', '/v2/chat.js', '/v2/loading.js', '/v2/month.js', '/v2/net.js', '/v2/newyear.js', '/v2/own.js', '/v2/pixel.js', '/v2/player.js', '/v2/profile.js', '/v2/push.js', '/v2/rail.js', '/v2/sound.js', '/v2/states.js', '/v2/styles.css', '/v2/theme.js', '/v2/tokens.css'];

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
  // Daybook's own player: the recording comes straight from the viewer's Drive, never through our server.
  if (url.pathname.startsWith('/drive-video/')) return event.respondWith(driveVideo(event, url.pathname.slice('/drive-video/'.length)));
  // no-cache: the phone's own copy is checked with the server, so page and script stay the same version.
  event.respondWith(fetch(request, { cache: 'no-cache' }).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
    }
    return response;
  }).catch(async () => (await caches.match(request, { ignoreSearch: true })) ?? ((request.mode === 'navigate' && await caches.match('/v2/')) || Response.error())));
});

const CHUNK = 8 * 1024 * 1024;
const videos = new Map(); // id -> { size, type }

const askPass = async (clientId) => {
  const client = await self.clients.get(clientId);
  if (!client) return null;
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 3000);
    channel.port1.onmessage = ({ data }) => { clearTimeout(timer); resolve(data); };
    client.postMessage('drive-pass', [channel.port2]);
  });
};

async function driveVideo(event, id) {
  const token = await askPass(event.clientId);
  if (!token) return new Response(null, { status: 401 });
  const file = `https://www.googleapis.com/drive/v3/files/${id}?supportsAllDrives=true`;
  const headers = { Authorization: `Bearer ${token}` };
  let meta = videos.get(id);
  if (!meta) {
    const res = await fetch(`${file}&fields=size,mimeType`, { headers });
    if (!res.ok) return new Response(null, { status: res.status });
    const body = await res.json();
    meta = { size: Number(body.size), type: body.mimeType };
    videos.set(id, meta);
  }
  // Hand the video over in pieces, so seeking is quick and nothing large is held.
  const [, from = '0', to = ''] = /bytes=(\d+)-(\d*)/.exec(event.request.headers.get('range') || '') || [];
  const start = Number(from);
  if (start >= meta.size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${meta.size}` } });
  const end = Math.min(to ? Number(to) : meta.size - 1, start + CHUNK - 1, meta.size - 1);
  const part = await fetch(`${file}&alt=media`, { headers: { ...headers, Range: `bytes=${start}-${end}` }, signal: event.request.signal });
  if (part.status !== 206) return new Response(null, { status: part.ok ? 502 : part.status });
  return new Response(part.body, { status: 206, headers: {
    'Content-Type': meta.type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${meta.size}`, 'Accept-Ranges': 'bytes',
  } });
}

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
