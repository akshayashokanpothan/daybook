import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import webpush from 'web-push';
import * as chat from '../api/chat.js';
import * as push from '../api/push.js';
import { sessionCookie } from '../lib/auth.js';
import { query, useQuery } from '../lib/db.js';
import { notify, pushEndpoint, vapidKeys } from '../lib/push.js';

Object.assign(process.env, { DATABASE_URL: 'postgres://test', MENTOR_EMAIL: 'mentor@x.com', MENTEES: 'a@x.com:course-aaaaaaaa,b@x.com:course-bbbbbbbb' });
const db = new PGlite();
useQuery(async (text, params) => (await db.query(text, params)).rows);

const headers = (email, extra) => ({ cookie: sessionCookie(email).split(';')[0], host: 'd.test', ...extra });
const request = (path, email, body, extra) => new Request(`https://d.test/api/${path}`, { headers: headers(email, extra), ...(body && { method: 'POST', body: JSON.stringify(body) }) });
const pushes = [];
const deps = { assignments: async () => [], mail: async () => {}, push: async (to, payload) => pushes.push({ to, ...payload }) };
const get = async (email, search = '') => (await chat.GET(request(`chat${search}`, email), deps)).json();
const post = async (email, body) => (await chat.POST(request('chat', email, body), deps)).json();
const act = async (email, body, extra) => (await push.POST(request('push', email, body, extra))).status;

// A browser's subscription, with keys the real library can encrypt to.
const subscription = (endpoint) => {
  const curve = createECDH('prime256v1');
  curve.generateKeys();
  return { endpoint, keys: { p256dh: curve.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') } };
};

test('a message goes from sent to received to seen, and notifies the other person', async () => {
  const { message } = await post('a@x.com', { body: 'Hello' });
  assert.equal(message.status, 'sent');
  assert.deepEqual(pushes.at(-1), { to: 'mentor@x.com', id: message.id, title: 'your mentee', body: 'Hello', url: '/v2/#chat/course-aaaaaaaa' });
  const status = async () => (await get('a@x.com', '?open=course-aaaaaaaa')).messages[0].status;
  assert.equal(await status(), 'sent');

  // Neither the sender nor another mentee can mark it received.
  await act('a@x.com', { action: 'received', id: message.id });
  await act('b@x.com', { action: 'received', id: message.id });
  assert.equal(await status(), 'sent');
  await act('mentor@x.com', { action: 'received', id: message.id });
  assert.equal(await status(), 'received');

  const theirs = (await get('mentor@x.com', '?open=course-aaaaaaaa')).messages[0];
  assert.equal(theirs.status, undefined);
  assert.equal(await status(), 'seen');

  // Loading the list of chats is enough to count as received.
  await post('mentor@x.com', { course: 'course-aaaaaaaa', body: 'Hi' });
  await get('a@x.com');
  assert.equal((await get('mentor@x.com', '?open=course-aaaaaaaa')).messages[1].status, 'received');
});

test('devices are saved only for real push services, sent to, and dropped when gone', async () => {
  const phone = subscription('https://fcm.googleapis.com/fcm/send/abc');
  assert.equal(await act('a@x.com', { action: 'subscribe', subscription: phone }), 200);
  assert.equal(await act('a@x.com', { action: 'subscribe', subscription: subscription('https://evil.test/x') }), 400);
  assert.equal(await act('stranger@x.com', { action: 'subscribe', subscription: phone }), 401);
  assert.equal(await act('a@x.com', { action: 'subscribe', subscription: phone }, { origin: 'https://evil.test' }), 403);
  assert.equal(pushEndpoint('https://web.push.apple.com/Qabc'), true);
  assert.equal(pushEndpoint('https://fcm.googleapis.com.evil.test/x'), false);

  // The real library accepts the keys and builds an encrypted request.
  let built;
  await notify('a@x.com', { title: 'Hi' }, { deliver: async (sub, payload, options) => { built = webpush.generateRequestDetails(sub, payload, options); } });
  assert.match(built.headers.Authorization, /^vapid t=.+, k=/);
  assert.match(built.headers.Authorization, new RegExp(`k=${vapidKeys().publicKey}`));

  // Someone else signing in on the same phone takes it over.
  await act('b@x.com', { action: 'subscribe', subscription: phone });
  assert.deepEqual((await query('SELECT email FROM devices')).map((d) => d.email), ['b@x.com']);

  await notify('b@x.com', {}, { deliver: async () => { throw Object.assign(new Error('gone'), { statusCode: 410 }); } });
  assert.equal((await query('SELECT * FROM devices')).length, 0);
});
