// Is there internet? A request that cannot leave the phone says no; the phone saying so is believed at once.
// While it is off, a tiny request is tried every few seconds, because "online" can also mean a Wi-Fi with no internet.
let off = false;
let timer;
const html = document.documentElement;
const tell = () => document.dispatchEvent(new CustomEvent('net', { detail: { off } }));

export const isOff = () => off;
// What fetch throws when nothing could be reached, in any browser.
export const isNetwork = (error) => error instanceof TypeError || navigator.onLine === false;

function set(next) {
  if (off === next) return;
  off = next;
  html.toggleAttribute('data-offline', off);
  clearInterval(timer);
  if (off) timer = setInterval(check, 8000);
  tell();
}
export const reached = () => set(false);
export async function check() {
  try {
    await fetch('/favicon.svg', { method: 'HEAD', cache: 'no-store' });
    set(false);
  } catch { set(true); }
  return !off;
}
// One failed request can be bad luck, so it is checked before saying anything.
export const missed = (error) => { if (!off && isNetwork(error)) check(); };

addEventListener('offline', () => set(true));
addEventListener('online', check);
if (navigator.onLine === false) set(true);
