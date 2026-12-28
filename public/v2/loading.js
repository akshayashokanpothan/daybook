// The loading screen: blocks drifting into line. The same markup sits in index.html for before scripts run.
const MIN_MS = 700; // long enough to read, not a flicker
const HTML = '<div class="loading" role="status"><div class="align" aria-hidden="true"><i></i><i></i><i></i><i></i></div><p>Things are getting aligned</p></div>';

const page = document.querySelector('.wrap');
let screen, shownAt;

export function showSplash() {
  if (screen) return;
  screen = document.createElement('div');
  screen.className = 'splash';
  screen.innerHTML = HTML;
  document.body.append(screen);
  page.inert = true;
  shownAt = Date.now();
}

// Resolves once the screen, if there is one, has been up for its minimum time.
export const splashSeen = () => new Promise((done) => setTimeout(done, screen ? Math.max(0, shownAt + MIN_MS - Date.now()) : 0));

export function hideSplash() {
  if (!screen) return;
  const old = screen;
  screen = null;
  page.inert = false;
  old.classList.add('leaving');
  setTimeout(() => old.remove(), 250);
}
