import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as session from '../api/session.js';
import { sessionCookie } from '../lib/auth.js';

Object.assign(process.env, { DATABASE_URL: 'postgres://test', MENTOR_EMAIL: 'mentor@x.com', MENTEES: 'a@x.com:course-aaaaaaaa', CHAT_UPLOAD_URL: 'https://script.test/exec', CHAT_UPLOAD_SECRET: 's', GOOGLE_CALENDAR_ID: 'cal@x.com' });

const made = [];
const deps = { run: async (body) => { made.push(body); return { id: 'e1', sessions: true }; }, nameOf: async () => 'Deep dive [Akshay & Ajanya]' };
const headers = (email, extra) => ({ cookie: sessionCookie(email).split(';')[0], host: 'd.test', ...extra });
const good = () => ({ mentee: 'course-aaaaaaaa', course: 'UI Mentorship', title: 'Grids [draft]', description: 'Read first', start: new Date(Date.now() + 86_400_000).toISOString(), minutes: 90 });
const send = async (email, body, extra) => (await session.POST(new Request('https://d.test/api/session', { method: 'POST', headers: headers(email, extra), body: JSON.stringify(body) }), deps)).status;

test('the event carries the course, the names and the mentee as guest', async () => {
  assert.equal(await send('mentor@x.com', good()), 200);
  assert.equal(made[0].title, 'Grids (draft) · UI Mentorship [Akshay & Ajanya]');
  assert.equal(made[0].mentee, 'a@x.com');
  assert.equal(made[0].calendar, 'cal@x.com');
  assert.equal(Date.parse(made[0].end) - Date.parse(made[0].start), 90 * 60_000);
});

test('a title that already names the course is left as written', () => {
  assert.equal(session.eventTitle('UX review', { match: /\bux\b/i, title: 'UX Mentorship' }, 'x [A & B]'), 'UX review [A & B]');
});

test('mentees, other sites and bad input create nothing', async () => {
  const before = made.length;
  assert.equal(await send('a@x.com', good()), 403);
  assert.equal(await send('mentor@x.com', good(), { origin: 'https://evil.test' }), 403);
  assert.equal(await send('mentor@x.com', { ...good(), start: '2020-01-01T10:00:00Z' }), 400);
  assert.equal(await send('mentor@x.com', { ...good(), minutes: 45 }), 400);
  assert.equal(await send('mentor@x.com', { ...good(), title: ' ' }), 400);
  assert.equal(made.length, before);
});
