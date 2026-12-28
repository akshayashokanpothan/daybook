// Web push: one notification to every device a person has turned on.
import { createECDH, createHash } from 'node:crypto';
import webpush from 'web-push';
import { query } from './db.js';

// The signing key pair comes from the database address, which only the server knows,
// so there is no extra key to create or paste anywhere.
export function vapidKeys() {
  const privateKey = createHash('sha256').update(`daybook-push ${process.env.DATABASE_URL}`).digest();
  const curve = createECDH('prime256v1');
  curve.setPrivateKey(privateKey);
  return { publicKey: curve.getPublicKey('base64url'), privateKey: privateKey.toString('base64url') };
}

// The server posts to whatever address a browser hands over, so only real push services are accepted.
const SERVICES = /^(fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*notify\.windows\.com)$/;
export function pushEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && SERVICES.test(url.hostname) && value.length < 1000;
  } catch {
    return false;
  }
}

export async function notify(email, payload, { deliver = webpush.sendNotification.bind(webpush) } = {}) {
  const devices = await query('SELECT endpoint, p256dh, auth FROM devices WHERE email = $1', [email]);
  const options = { vapidDetails: { subject: 'https://daybook.akshayashokanpothan.com', ...vapidKeys() }, TTL: 86_400, urgency: 'high', timeout: 5000 };
  await Promise.all(devices.map(async ({ endpoint, p256dh, auth }) => {
    try {
      await deliver({ endpoint, keys: { p256dh, auth } }, JSON.stringify(payload), options);
    } catch (error) {
      // Gone for good: the app was removed or permission withdrawn.
      if (error.statusCode === 404 || error.statusCode === 410) await query('DELETE FROM devices WHERE endpoint = $1', [endpoint]);
      else console.error('push', error.statusCode ?? error.message);
    }
  }));
}
