// Turning notifications on and off for a device, and the device saying a message has arrived.
import { json, roleOf, sameOrigin, sessionEmail } from '../lib/auth.js';
import { query } from '../lib/db.js';
import { pushEndpoint, vapidKeys } from '../lib/push.js';

function who(request) {
  const email = sessionEmail(request);
  const role = email && roleOf(email);
  return role ? { email, ...role } : null;
}

export async function GET(request) {
  return who(request) ? json(200, { key: vapidKeys().publicKey }) : json(401, { error: 'signed_out' });
}

export async function POST(request) {
  const user = who(request);
  if (!user) return json(401, { error: 'signed_out' });
  if (!sameOrigin(request)) return json(403, { error: 'forbidden' });
  const { action, subscription, endpoint, id } = await request.json().catch(() => ({}));
  try {
    if (action === 'subscribe') {
      const { p256dh, auth } = subscription?.keys ?? {};
      if (!pushEndpoint(subscription?.endpoint) || ![p256dh, auth].every((k) => typeof k === 'string' && /^[\w=+/-]{10,200}$/.test(k))) return json(400, { error: 'bad_request' });
      // A shared phone notifies only whoever signed in on it last.
      await query('INSERT INTO devices (endpoint, email, p256dh, auth) VALUES ($1, $2, $3, $4) ON CONFLICT (endpoint) DO UPDATE SET email = $2, p256dh = $3, auth = $4, at = now()', [subscription.endpoint, user.email, p256dh, auth]);
      await query('DELETE FROM devices WHERE email = $1 AND endpoint NOT IN (SELECT endpoint FROM devices WHERE email = $1 ORDER BY at DESC LIMIT 10)', [user.email]);
    } else if (action === 'unsubscribe') {
      await query('DELETE FROM devices WHERE endpoint = $1 AND email = $2', [String(endpoint), user.email]);
    } else if (action === 'received' && Number.isInteger(id)) {
      // Everything in that chat up to this message, and only messages written to this person.
      const mentor = user.role === 'mentor';
      await query(`UPDATE messages SET delivered_at = now() WHERE delivered_at IS NULL AND from_mentor <> $2 AND id <= $1
        AND mentee = (SELECT mentee FROM messages WHERE id = $1) AND ($2 OR mentee = $3)`, [id, mentor, user.email]);
    } else return json(400, { error: 'bad_request' });
    return json(200, { ok: true });
  } catch (error) {
    console.error('push', error.message);
    return json(502, { error: 'unknown' });
  }
}
