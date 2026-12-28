// GET: is sign-in set up, and who am I. POST: sign in with Google. DELETE: sign out.
import { clearCookie, json, mentees, roleOf, sameOrigin, sessionCookie, sessionEmail, verifyGoogle } from '../lib/auth.js';
import { query } from '../lib/db.js';

const ready = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.DATABASE_URL);

async function profile(email) {
  const role = roleOf(email);
  if (!role) return null;
  const [person] = await query('SELECT name, picture FROM people WHERE email = $1', [email]);
  const user = { email, name: person?.name || email.split('@')[0], picture: person?.picture ?? '', ...role };
  if (role.role === 'mentor') {
    const known = await query('SELECT email, name, picture FROM people', []);
    user.mentees = mentees().map((m) => {
      const seen = known.find((p) => p.email === m.email);
      return { ...m, name: seen?.name || m.email.split('@')[0], picture: seen?.picture ?? '' };
    });
  }
  return user;
}

export async function GET(request) {
  if (!ready()) return json(200, { clientId: null, user: null });
  const email = sessionEmail(request);
  try {
    const user = email ? await profile(email) : null;
    // Every time a mentee opens the app, so the mentor can see when they were last there.
    if (user?.role === 'mentee') await query('UPDATE people SET seen_at = now() WHERE email = $1', [email]);
    return json(200, { clientId: process.env.GOOGLE_CLIENT_ID, user });
  } catch (error) {
    console.error('auth', error.message);
    return json(502, { error: 'unknown' });
  }
}

export async function POST(request, { keys } = {}) {
  if (!ready()) return json(503, { error: 'not_set_up' });
  if (!sameOrigin(request)) return json(403, { error: 'forbidden' });
  const { credential } = await request.json().catch(() => ({}));
  let who;
  try { who = await verifyGoogle(credential, process.env.GOOGLE_CLIENT_ID, keys); } catch { return json(401, { error: 'bad_token' }); }
  if (!roleOf(who.email)) return json(403, { error: 'not_invited' });
  try {
    await query('INSERT INTO people (email, name, picture) VALUES ($1, $2, $3) ON CONFLICT (email) DO UPDATE SET name = $2, picture = $3, seen_at = now()', [who.email, who.name, who.picture]);
    return json(200, { user: await profile(who.email) }, { 'Set-Cookie': sessionCookie(who.email) });
  } catch (error) {
    console.error('auth', error.message);
    return json(502, { error: 'unknown' });
  }
}

export function DELETE(request) {
  if (!sameOrigin(request)) return json(403, { error: 'forbidden' });
  return json(200, { ok: true }, { 'Set-Cookie': clearCookie() });
}
