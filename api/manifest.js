// The web app manifest. Installing from a course page makes the app open on that course, which matters
// on iPhone, where an installed app does not share the browser's saved "last folder".
export function GET(request) {
  const folder = new URL(request.url, 'http://localhost').searchParams.get('folder') ?? '';
  const manifest = {
    id: '/',
    name: 'Daybook',
    short_name: 'Daybook',
    description: 'Notes and slide decks from your one-on-one mentorship, day by day.',
    start_url: /^[\w-]{10,100}$/.test(folder) ? `/#${folder}` : '/',
    scope: '/',
    display: 'standalone',
    background_color: '#DBEAFE',
    theme_color: '#F3F5F8',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return new Response(JSON.stringify(manifest), { headers: { 'Content-Type': 'application/manifest+json' } });
}
