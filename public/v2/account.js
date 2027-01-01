// Sign-in and saved work for v2. Until sign-in is set up on the server, v2 runs without accounts.
const KEYS = ['steps', 'done', 'todo'];
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

export async function call(path, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body),
    // A read that hangs, as on a phone changing networks, gives up so that it can be tried again.
    signal: body || !AbortSignal.timeout ? undefined : AbortSignal.timeout(8_000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'unknown'), { status: res.status });
  return data;
}

// Who was signed in here last, so their pages can draw before the server answers.
export const lastUser = () => read('me', null);

// { clientId, user }. Offline, the last signed-in person still opens their saved copy.
export async function session() {
  try {
    const state = await call('/api/auth');
    write('me', state.user);
    return state;
  } catch {
    const user = read('me', null);
    return { clientId: user ? 'offline' : null, user };
  }
}

// Draws Google's own button into the element and reloads once signed in.
export function googleButton(element, clientId, onError) {
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.onload = () => {
    google.accounts.id.initialize({
      client_id: clientId,
      callback: async ({ credential }) => {
        try {
          await call('/api/auth', { credential });
          location.reload();
        } catch (error) {
          onError(error.message);
        }
      },
    });
    google.accounts.id.renderButton(element, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', width: Math.min(element.clientWidth, 400) });
  };
  script.onerror = () => onError('offline');
  document.head.append(script);
}

// Brings the server's copy into this device. `extra` is what only this device had, to send up once.
export function store(course, { submissions = [], progress = {}, names, extensions, attendance }, merge) {
  if (attendance) write(`marks:${course}`, attendance);
  if (extensions) write(`ext:${course}`, extensions);
  if (names) write(`names:${course}`, names);
  const extra = {};
  for (const kind of KEYS) {
    const server = new Set(progress[kind] ?? []);
    if (merge) {
      const local = read(`${kind}:${course}`, []).filter((key) => !server.has(key));
      if (local.length) extra[kind] = local;
      local.forEach((key) => server.add(key));
    }
    write(`${kind}:${course}`, [...server]);
  }
  const sent = merge ? read(`sub:${course}`, {}) : {};
  for (const s of submissions) sent[s.assignment] = { url: s.url, at: s.at, feedback: s.feedback, verdict: s.verdict, reviewed: s.reviewed_at };
  write(`sub:${course}`, sent);
  return extra;
}

export async function syncMentee(user) {
  const flag = `merged:${user.email}`;
  const extra = store(user.course, await call('/api/work'), !read(flag, false));
  if (Object.keys(extra).length) await call('/api/work', { action: 'import', progress: extra });
  write(flag, true);
}

export async function signOut() {
  // Stop this phone getting the next person's messages.
  await import('./push.js').then((push) => push.disablePush()).catch(() => {});
  await call('/api/auth', undefined, 'DELETE').catch(() => {});
  Object.keys(localStorage).filter((key) => /^(me$|merged:|sub:|names:|marks:|ext:|steps:|done:|todo:|course2:|last$)/.test(key)).forEach((key) => localStorage.removeItem(key));
  location.hash = '';
  location.reload();
}
