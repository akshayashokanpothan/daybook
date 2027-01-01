import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import * as chat from '../api/chat.js';
import { sessionCookie } from '../lib/auth.js';
import { useQuery } from '../lib/db.js';

Object.assign(process.env, { DATABASE_URL: 'postgres://test', MENTOR_EMAIL: 'mentor@x.com', MENTEES: 'a@x.com:course-aaaaaaaa,b@x.com:course-bbbbbbbb' });
const db = new PGlite();
useQuery(async (text, params) => (await db.query(text, params)).rows);

const sent = [];
const deps = { assignments: async () => [{ number: 1, name: 'Mockup' }], mail: async (m) => sent.push(m) };
const as = (email) => sessionCookie(email).split(';')[0];
const get = async (email, search = '') => (await chat.GET(new Request(`https://d.test/api/chat${search}`, { headers: { cookie: as(email), host: 'd.test' } }), deps)).json();
const post = async (email, body, headers = {}) => (await chat.POST(new Request('https://d.test/api/chat', { method: 'POST', headers: { cookie: as(email), host: 'd.test', ...headers }, body: JSON.stringify(body) }), deps)).status;

test('each mentee has a private chat with the mentor, with unread counts and one email per run', async () => {
  assert.equal(await post('a@x.com', { body: 'Hello', about: 1 }), 200);
  assert.equal(await post('a@x.com', { body: 'Are you there?' }), 200);
  assert.deepEqual(sent.map((m) => m.to), ['mentor@x.com']);
  assert.equal((await get('mentor@x.com')).unread, 2);

  // Naming another course does not move a mentee out of their own chat.
  assert.deepEqual((await get('b@x.com', '?open=course-aaaaaaaa')).messages, []);
  await post('b@x.com', { course: 'course-aaaaaaaa', body: 'Mine' });
  const open = await get('mentor@x.com', '?open=course-aaaaaaaa&first=1');
  assert.deepEqual(open.messages.map((m) => [m.body, m.mine, m.about]), [['Hello', false, 1], ['Are you there?', false, null]]);
  assert.equal((await get('mentor@x.com', '?open=course-aaaaaaaa&tags=1')).assignments[0].name, 'Mockup');
  assert.equal((await get('mentor@x.com')).unread, 1);

  assert.equal(await post('mentor@x.com', { course: 'course-aaaaaaaa', body: 'Yes' }), 200);
  assert.equal(sent.at(-1).to, 'a@x.com');
  assert.equal((await get('a@x.com')).unread, 1);
});

test('each side can react to a message in their own chat, change it and take it back', async () => {
  const [first] = (await get('mentor@x.com', '?open=course-aaaaaaaa')).messages;
  const open = async (email) => (await get(email, '?open=course-aaaaaaaa')).messages[0];
  assert.equal(await post('mentor@x.com', { course: 'course-aaaaaaaa', react: first.id, reaction: 'heart' }), 200);
  assert.equal(await post('a@x.com', { react: first.id, reaction: 'up' }), 200);
  assert.deepEqual([(await open('a@x.com')).reaction, (await open('a@x.com')).theirs], ['up', 'heart']);
  assert.equal(await post('a@x.com', { react: first.id, reaction: null }), 200);
  assert.equal((await open('mentor@x.com')).theirs, null);
  assert.equal(await post('b@x.com', { react: first.id, reaction: 'down' }), 404);
  assert.equal(await post('a@x.com', { react: first.id, reaction: 'poop' }), 400);
});

test('a reply carries the message it answers, only within its own chat', async () => {
  const [first] = (await get('a@x.com', '?open=course-aaaaaaaa')).messages;
  assert.equal(await post('mentor@x.com', { course: 'course-aaaaaaaa', body: 'Hi there', reply: first.id }), 200);
  assert.deepEqual((await get('a@x.com', '?open=course-aaaaaaaa')).messages.at(-1).reply, { id: first.id, mine: true, text: 'Hello' });
  assert.deepEqual((await get('mentor@x.com', '?open=course-aaaaaaaa')).messages.at(-1).reply, { id: first.id, mine: false, text: 'Hello' });
  assert.equal(await post('b@x.com', { body: 'x', reply: first.id }), 404);
  assert.equal(await post('a@x.com', { body: 'x', reply: 'y' }), 400);
});

test('a message sent again after a lost connection is kept once', async () => {
  const count = async () => (await get('b@x.com', '?open=course-bbbbbbbb')).messages.filter((m) => m.body === 'Once').length;
  const body = { body: 'Once', client: 'abcd-1234' };
  assert.deepEqual(await Promise.all([post('b@x.com', body), post('b@x.com', body)]), [200, 200]);
  assert.equal(await post('b@x.com', body), 200);
  assert.equal(await count(), 1);
  assert.equal(await post('a@x.com', body), 200); // another person may use the same name
  assert.equal((await get('a@x.com', '?open=course-aaaaaaaa')).messages.at(-1).body, 'Once');
  assert.equal(await post('b@x.com', { body: 'Once', client: 'no spaces allowed' }), 400);
});

test('empty, oversized, cross-site and stranger messages are refused', async () => {
  assert.equal(await post('a@x.com', { body: '  ' }), 400);
  assert.equal(await post('a@x.com', { body: 'x'.repeat(4001) }), 400);
  assert.equal(await post('a@x.com', { body: 'x', about: 'y' }), 400);
  assert.equal(await post('a@x.com', { body: 'x' }, { origin: 'https://evil.test' }), 403);
  assert.equal(await post('stranger@x.com', { body: 'x' }), 401);
  assert.equal(await post('mentor@x.com', { course: 'nope', body: 'x' }), 404);
});
