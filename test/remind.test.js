import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import * as chat from '../api/chat.js';
import * as remind from '../api/remind.js';
import { sessionCookie } from '../lib/auth.js';
import { useQuery } from '../lib/db.js';

Object.assign(process.env, { DATABASE_URL: 'postgres://test', MENTOR_EMAIL: 'mentor@x.com', MENTEES: 'a@x.com:course-aaaaaaaa', CHAT_UPLOAD_SECRET: 'secret' });
const db = new PGlite();
useQuery(async (text, params) => (await db.query(text, params)).rows);

const sent = [];
const mail = async (m) => sent.push(m);
const headers = (email) => ({ cookie: sessionCookie(email).split(';')[0], host: 'd.test' });
const post = (body) => chat.POST(new Request('https://d.test/api/chat', { method: 'POST', headers: headers('mentor@x.com'), body: JSON.stringify({ course: 'course-aaaaaaaa', body }) }), { mail, push: async () => {} });
const tick = async (secret = 'secret') => (await remind.POST(new Request('https://d.test/api/remind', { method: 'POST', body: JSON.stringify({ secret }) }), { mail, course: async () => ({ tracks: [] }), push: async () => {} })).status;
const age = () => db.query("UPDATE messages SET at = at - interval '21 minutes'");

test('only the script can ask', async () => {
  assert.equal(await tick('wrong!'), 403);
  assert.equal(await tick(''), 403);
});

test('once the script is calling, a message is emailed only if still unread after 20 minutes, and once', async () => {
  assert.equal(await tick(), 200);
  await post('One');
  await post('Two');
  assert.equal(await tick(), 200);
  assert.equal(sent.length, 0);
  await age();
  await tick();
  assert.deepEqual(sent.map((m) => [m.to, m.lines.slice(1)]), [['a@x.com', ['One', 'Two']]]);
  await post('Three');
  await age();
  await tick();
  assert.equal(sent.length, 1);
});

test('a read message is never emailed', async () => {
  await chat.GET(new Request('https://d.test/api/chat?open=course-aaaaaaaa', { headers: headers('a@x.com') }));
  await post('Four');
  await chat.GET(new Request('https://d.test/api/chat?open=course-aaaaaaaa', { headers: headers('a@x.com') }));
  await age();
  await tick();
  assert.equal(sent.length, 1);
});

test('if the script stops calling, messages are emailed straight away again', async () => {
  await db.query("UPDATE heartbeat SET at = now() - interval '1 hour'");
  await post('Five');
  assert.equal(sent.length, 2);
});

test('the New Year email goes once at 11 PM, with a copy to the mentor, and is tried again if it fails', async () => {
  const got = [];
  let fail = false;
  const at = (time) => remind.POST(new Request('https://d.test/api/remind', { method: 'POST', body: JSON.stringify({ secret: 'secret' }) }), { mail: async (m) => { if (m.subject !== 'Happy New Year 2027') return true; if (fail) return false; got.push(m.to); return true; }, course: async () => ({ tracks: [] }), push: async () => {}, now: Date.parse(time) });
  await at('2026-12-31T22:59:00+05:30');
  assert.deepEqual(got, []);
  fail = true;
  await at('2026-12-31T23:01:00+05:30');
  fail = false;
  await at('2026-12-31T23:06:00+05:30');
  await at('2026-12-31T23:11:00+05:30');
  assert.deepEqual(got, ['a@x.com', 'mentor@x.com']);
  assert.equal((await remind.GET(new Request('https://d.test/api/remind'), { mail: async (m) => got.push(m.to), now: Date.parse('2026-12-31T23:20:00+05:30') })).status, 200);
  assert.equal(got.length, 2);
});
