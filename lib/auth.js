// Google sign-in and the session cookie. No library: Google's ID token is a signed JWT.
import { createHash, createHmac, createPublicKey, createVerify, timingSafeEqual } from 'node:crypto';

const CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
const COOKIE = 'daybook_session';
const DAYS = 30;

let certs = { keys: [], until: 0 };
async function googleKeys() {
  if (certs.until > Date.now()) return certs.keys;
  const res = await fetch(CERTS);
  if (!res.ok) throw new Error('certs_unavailable');
  certs = { keys: (await res.json()).keys, until: Date.now() + 3_600_000 };
  return certs.keys;
}

const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString());

export async function verifyGoogle(token, clientId, keys) {
  const [head, body, signature] = String(token).split('.');
  if (!signature) throw new Error('bad_token');
  const { kid, alg } = decode(head);
  const jwk = (keys ?? await googleKeys()).find((k) => k.kid === kid);
  if (!jwk || alg !== 'RS256') throw new Error('bad_token');
  const ok = createVerify('RSA-SHA256').update(`${head}.${body}`).verify(createPublicKey({ key: jwk, format: 'jwk' }), signature, 'base64url');
  const claims = decode(body);
  if (!ok || claims.aud !== clientId || !/^(https:\/\/)?accounts\.google\.com$/.test(claims.iss)
    || claims.exp * 1000 < Date.now() || claims.email_verified !== true) throw new Error('bad_token');
  return { email: claims.email.toLowerCase(), name: claims.given_name ?? claims.name ?? '', picture: claims.picture ?? '' };
}

// Who is allowed in, and as what. Read on every request, so removing someone takes effect at once.
// MENTEES is "email:courseFolderId", comma separated.
export function roleOf(email, env = process.env) {
  const mentor = (env.MENTOR_EMAIL || env.GOOGLE_CALENDAR_ID || '').toLowerCase();
  if (email && email === mentor) return { role: 'mentor' };
  const entry = mentees(env).find((m) => m.email === email);
  return entry ? { role: 'mentee', course: entry.course } : null;
}

export const mentees = (env = process.env) => (env.MENTEES ?? '').split(',')
  .map((pair) => pair.trim().split(':'))
  .filter(([email, course]) => email && course)
  .map(([email, course]) => ({ email: email.toLowerCase(), course }));

// The signing key is derived from the database address, which only the server knows.
const secret = () => createHash('sha256').update(`daybook-session ${process.env.DATABASE_URL}`).digest();
const sign = (text) => createHmac('sha256', secret()).update(text).digest('base64url');
const cookie = (value, age) => `${COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${age}`;

export function sessionCookie(email) {
  const body = Buffer.from(JSON.stringify({ email, exp: Date.now() + DAYS * 86_400_000 })).toString('base64url');
  return cookie(`${body}.${sign(body)}`, DAYS * 86_400);
}
export const clearCookie = () => cookie('', 0);

export function sessionEmail(request) {
  const value = (request.headers.get('cookie') ?? '').match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`))?.[1];
  const [body, mac] = (value ?? '').split('.');
  if (!mac) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const { email, exp } = decode(body);
  return exp > Date.now() ? email : null;
}

export const sameOrigin = (request) => {
  const origin = request.headers.get('origin');
  return !origin || new URL(origin).host === request.headers.get('host');
};

export const json = (status, body, headers = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
