// Lets Daybook's own player read a recording with the viewer's own Google permission. The pass stays in
// this page's memory only; the service worker asks for it each time it fetches part of a video.
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const GIS = 'https://accounts.google.com/gsi/client';
let pass; // { token, expires }

export const hasPass = () => Boolean(pass && pass.expires > Date.now());
export const videoUrl = (id) => `/drive-video/${encodeURIComponent(id)}`;
export const forget = () => { pass = null; };

// Google's script has to be in place before the tap, or the browser blocks the permission window.
export function prepare() {
  if (window.google?.accounts || document.querySelector(`script[src="${GIS}"]`)) return;
  const script = document.createElement('script');
  script.src = GIS;
  script.onerror = () => script.remove();
  document.head.append(script);
}

// Must run directly from a tap.
export function allow(clientId, email) {
  return new Promise((resolve, reject) => {
    if (!navigator.serviceWorker?.controller) return reject(new Error('Close Daybook, open it again and retry.'));
    if (!window.google?.accounts?.oauth2) { prepare(); return reject(new Error('Still loading. Tap once more.')); }
    google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      hint: email,
      callback: (got) => {
        if (got.error || !google.accounts.oauth2.hasGrantedAllScopes(got, SCOPE)) return reject(new Error('Drive permission was not given.'));
        pass = { token: got.access_token, expires: Date.now() + (got.expires_in - 60) * 1000 };
        resolve();
      },
      error_callback: () => reject(new Error('The permission window was closed.')),
    }).requestAccessToken();
  });
}

// Drive's own words for a refusal, so a screenshot is enough to fix it.
export async function whyNot(id) {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=size,mimeType&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${pass?.token}` } }).catch(() => null);
  if (!res) return 'No connection to Drive.';
  if (res.ok) return 'This device could not play the file.';
  return (await res.json().catch(() => null))?.error?.message || `Drive answered ${res.status}.`;
}

navigator.serviceWorker?.addEventListener('message', (event) => {
  if (event.data === 'drive-pass') event.ports[0]?.postMessage(hasPass() ? pass.token : null);
});
navigator.serviceWorker?.startMessages?.();
