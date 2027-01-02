import { missed, reached } from './net.js';

// Sign-in and saved work for v2. Until sign-in is set up on the server, v2 runs without accounts.
const KEYS = ['steps', 'done', 'todo'];
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

export async function call(path, body, method = body ? 'POST' : 'GET') {
  const request = fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body),
    // A read that hangs, as on a phone changing networks, gives up so that it can be tried again.
    signal: body || !AbortSignal.timeout ? undefined : AbortSignal.timeout(8_000) });
  request.then(reached, missed);
  const res = await request;
  const data = await res.json().catch(() => ({}));
  // Signed out while the app was open, as after a long time away.
  if (res.status === 401 && path !== '/api/auth' && read('me', null)) document.dispatchEvent(new Event('signed-out'));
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
  } catch (error) {
    const user = read('me', null);
    return { clientId: user ? 'offline' : null, user, failed: error };
  }
}

const emailIn = (credential) => { try { return JSON.parse(atob(credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email ?? ''; } catch { return ''; } };

// Draws Google's own button into the element. Once signed in the page loads again, unless `onDone` takes over.
export function googleButton(element, clientId, onError, onDone = () => location.reload()) {
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.onload = () => {
    google.accounts.id.initialize({
      client_id: clientId,
      callback: async ({ credential }) => {
        try {
          const { user } = await call('/api/auth', { credential });
          write('me', user);
          onDone(user);
        } catch (error) {
          // The address is only read to say which account was used.
          onError(error.message, error.message === 'not_invited' ? emailIn(credential) : '');
        }
      },
    });
    google.accounts.id.renderButton(element, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', width: Math.min(element.clientWidth, 400) });
  };
  script.onerror = () => onError('offline');
  document.head.append(script);
}

// Brings the server's copy into this device. `extra` is what only this device had, to send up once.
export function store(course, { submissions = [], progress = {}, names, extensions, attendance, profile }, merge) {
  if (profile) write(`profile:${course}`, profile);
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
    // Ticks that have not reached the server yet still count.
    for (const [key, on] of Object.entries(read(`ticks:${course}`, {})[kind] ?? {})) { if (on) server.add(key); else server.delete(key); }
    write(`${kind}:${course}`, [...server]);
  }
  const sent = merge ? read(`sub:${course}`, {}) : {};
  for (const s of submissions) sent[s.assignment] = { url: s.url, at: s.at, feedback: s.feedback, verdict: s.verdict, reviewed: s.reviewed_at };
  write(`sub:${course}`, sent);
  return extra;
}

// A tick is kept here until the server has it, so that none is lost without internet. The newest one wins.
export async function saveTick(course, kind, key, on) {
  const all = read(`ticks:${course}`, {});
  (all[kind] ??= {})[key] = on;
  write(`ticks:${course}`, all);
  return sendTicks(course);
}
let sendingTicks = null;
export function sendTicks(course) {
  sendingTicks ??= (async () => {
    for (;;) {
      const all = read(`ticks:${course}`, {});
      const kind = Object.keys(all).find((name) => Object.keys(all[name]).length);
      if (!kind) return;
      const [key, on] = Object.entries(all[kind])[0];
      await call('/api/work', { action: 'progress', kind, key, on });
      const now = read(`ticks:${course}`, {});
      if (now[kind]?.[key] === on) delete now[kind][key]; // not if it was changed again meanwhile
      write(`ticks:${course}`, now);
    }
  })().finally(() => { sendingTicks = null; });
  return sendingTicks;
}

export async function syncMentee(user) {
  await sendTicks(user.course).catch(() => {});
  const flag = `merged:${user.email}`;
  const extra = store(user.course, await call('/api/work'), !read(flag, false));
  if (Object.keys(extra).length) await call('/api/work', { action: 'import', progress: extra });
  write(flag, true);
}

export async function signOut() {
  // Stop this phone getting the next person's messages.
  await import('./push.js').then((push) => push.disablePush()).catch(() => {});
  await call('/api/auth', undefined, 'DELETE').catch(() => {});
  Object.keys(localStorage).filter((key) => /^(me$|merged:|sub:|names:|marks:|ext:|steps:|done:|todo:|course2:|savedAt:|ticks:|outbox:|draft:|chat:|chats:|profile:|last$)/.test(key)).forEach((key) => localStorage.removeItem(key));
  location.hash = '';
  location.reload();
}
