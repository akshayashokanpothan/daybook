import assert from 'node:assert/strict';
import { generateKeyPairSync, createSign } from 'node:crypto';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import * as auth from '../api/auth.js';
import * as work from '../api/work.js';
import { useQuery } from '../lib/db.js';

Object.assign(process.env, { GOOGLE_CLIENT_ID: 'client', DATABASE_URL: 'postgres://test', MENTOR_EMAIL: 'mentor@x.com', MENTEES: 'a@x.com:course-aaaaaaaa,b@x.com:course-bbbbbbbb' });
delete process.env.RESEND_API_KEY;

const db = new PGlite();
useQuery(async (text, params) => (await db.query(text, params)).rows);

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const keys = [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }];
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function token(email, extra = {}) {
  const body = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64({ aud: 'client', iss: 'https://accounts.google.com', exp: Date.now() / 1000 + 600, email, email_verified: true, given_name: email[0], ...extra })}`;
  return `${body}.${createSign('RSA-SHA256').update(body).sign(privateKey, 'base64url')}`;
}
const request = (body, cookie = '', headers = {}) => new Request('https://d.test/api', { method: body ? 'POST' : 'GET', headers: { host: 'd.test', cookie, ...headers }, body: body && JSON.stringify(body) });
const signIn = async (email) => (await auth.POST(request({ credential: token(email) }), { keys })).headers.get('set-cookie').split(';')[0];
const sent = [];
const deps = { assignments: async () => [{ id: 't1', name: 'Mockup', number: 1 }], mail: async (m) => { sent.push(m); return true; } };
const post = async (cookie, body) => { const res = await work.POST(request(body, cookie), deps); return [res.status, await res.json()]; };

test('only invited people with a genuine Google token get in', async () => {
  const status = async (credential) => (await auth.POST(request({ credential }), { keys })).status;
  assert.equal(await status(token('stranger@x.com')), 403);
  assert.equal(await status(token('a@x.com', { aud: 'other' })), 401);
  assert.equal(await status(token('a@x.com', { exp: 1 })), 401);
  assert.equal(await status(token('a@x.com', { email_verified: false })), 401);
  assert.equal(await status(`${token('a@x.com').slice(0, -6)}AAAAAA`), 401);
  assert.equal(await status(token('a@x.com')), 200);
  assert.equal((await work.GET(request(null, 'daybook_session=eyJ9.bad'), deps)).status, 401);
});

test('a mentee saves work only in their own course, and the mentor gives feedback', async () => {
  const [a, b, mentor] = [await signIn('a@x.com'), await signIn('b@x.com'), await signIn('mentor@x.com')];
  const [status, { submission }] = await post(a, { action: 'submit', assignment: 't1', url: 'https://figma.com/x' });
  assert.equal(status, 200);
  await post(a, { action: 'progress', kind: 'steps', key: 't1/Read', on: true });

  const mine = await (await work.GET(request(null, a), deps)).json();
  assert.equal(mine.submissions.length, 1);
  assert.deepEqual(mine.progress.steps, ['t1/Read']);
  const theirs = await (await work.GET(request(null, b), deps)).json();
  assert.deepEqual([theirs.submissions, theirs.progress.steps], [[], []]);

  assert.equal((await post(a, { action: 'feedback', id: submission.id, feedback: 'x', verdict: 'complete' }))[0], 403);
  assert.equal((await post(mentor, { action: 'submit', assignment: 't1', url: 'https://x.com' }))[0], 403);
  assert.equal((await post(mentor, { action: 'feedback', id: submission.id, feedback: 'Good', verdict: 'changes' }))[0], 200);
  assert.equal(sent.at(-1).to, 'a@x.com');

  const all = await (await work.GET(request(null, mentor), deps)).json();
  assert.equal(all.mentees[0].submissions[0].feedback, 'Good');
  assert.equal(all.mentees[0].submissions[0].name, 'Mockup');
});

test('other sites and removed people are refused', async () => {
  const a = await signIn('a@x.com');
  assert.equal((await work.POST(request({ action: 'progress', kind: 'done', key: 'k', on: true }, a, { origin: 'https://evil.test' }), deps)).status, 403);
  process.env.MENTEES = 'b@x.com:course-bbbbbbbb';
  assert.equal((await work.GET(request(null, a), deps)).status, 401);
});

test('only the mentor names a session, and the mentee sees it', async () => {
  process.env.MENTEES = 'a@x.com:course-aaaaaaaa';
  const [a, mentor] = [await signIn('a@x.com'), await signIn('mentor@x.com')];
  const named = { action: 'name', course: 'course-aaaaaaaa', item: 'track-ux-folder/5', name: ' Research basics ' };
  assert.equal((await post(a, named))[0], 403);
  assert.equal((await post(mentor, { ...named, course: 'course-zzzzzzzz' }))[0], 400);
  assert.equal((await post(mentor, named))[0], 200);
  const names = async () => (await (await work.GET(request(null, a), deps)).json()).names;
  assert.deepEqual(await names(), { 'track-ux-folder/5': 'Research basics' });
  await post(mentor, { ...named, name: '' });
  assert.deepEqual(await names(), {});
});

test('a late mentee proposes a new date and only the mentor moves the deadline', async () => {
  process.env.MENTEES = 'a@x.com:course-aaaaaaaa';
  const [a, mentor] = [await signIn('a@x.com'), await signIn('mentor@x.com')];
  const day = (ahead) => new Date(Date.now() + 330 * 60_000 + ahead * 86_400_000).toISOString().slice(0, 10);
  const due = new Date(Date.now() - 86_400_000).toISOString();
  const late = { ...deps, assignments: async () => [{ id: 't2', name: 'Plan', number: 2, due }] };
  const send = async (cookie, body) => { const res = await work.POST(request(body, cookie), late); return [res.status, await res.json()]; };
  const ask = { action: 'propose', assignment: 't2', date: day(2), reason: 'Exams' };
  const agree = { action: 'decide', course: 'course-aaaaaaaa', assignment: 't2', verdict: 'approve' };
  assert.equal((await send(a, { ...ask, date: day(0) }))[0], 400);
  assert.equal((await send(a, ask))[0], 200);
  assert.equal((await send(a, ask))[0], 409);
  assert.equal((await send(a, agree))[0], 403);
  assert.equal((await send(mentor, agree))[0], 200);
  const all = await (await work.GET(request(null, mentor), late)).json();
  const moved = all.mentees[0].tasks[0].due;
  assert.equal(new Date(Date.parse(moved) + 330 * 60_000).toISOString().slice(0, 10), day(2));
  assert.equal(moved.slice(11), due.slice(11, 19) + '.000Z');
  assert.equal((await send(a, ask))[1].error, 'not_due');
});

test('only the mentor marks attendance, never ahead of time, and the mentee sees it', async () => {
  process.env.MENTEES = 'a@x.com:course-aaaaaaaa';
  const [a, mentor] = [await signIn('a@x.com'), await signIn('mentor@x.com')];
  const old = { action: 'attend', course: 'course-aaaaaaaa', day: '2026-01-02/UI', state: 'missed' };
  const seen = async () => (await (await work.GET(request(null, a), deps)).json()).attendance;
  assert.equal((await post(a, old))[0], 403);
  const ahead = `${new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)}/UI`;
  for (const bad of [{ day: ahead }, { day: '2026-99-99/UI' }, { day: '2026-01-02/XX' }, { day: undefined }, { state: 'late' }, { course: 'course-zzzzzzzz' }]) assert.equal((await post(mentor, { ...old, ...bad }))[0], 400);
  assert.deepEqual(await seen(), {});
  await post(mentor, old);
  assert.equal((await post(mentor, { ...old, state: 'done' }))[0], 200);
  assert.deepEqual(await seen(), { '2026-01-02/UI': 'done' });
  assert.deepEqual((await (await work.GET(request(null, mentor), deps)).json()).mentees[0].attendance, { '2026-01-02/UI': 'done' });
  await post(mentor, { ...old, state: '' });
  assert.deepEqual(await seen(), {});
});

test('a mentee fills the profile, and only the mentor sets the phone number', async () => {
  process.env.MENTEE_PHONES = 'a@x.com:+919000000001';
  const a = await signIn('a@x.com');
  const mentor = await signIn('mentor@x.com');
  const get = async (cookie) => (await work.GET(request(null, cookie), deps)).json();
  assert.equal((await get(a)).profile.phone, '+919000000001');
  const details = { action: 'profile', name: 'A Person', address: '12 Main Road, Town', landmark: 'Gate 2', pin: '560038', goal: 'Design better screens', dob: '2000-03-12' };
  assert.equal((await post(a, { ...details, dob: '2000-02-30' }))[0], 400);
  assert.equal((await post(a, { ...details, goal: '' }))[0], 400);
  assert.equal((await post(a, { ...details, pin: '12' }))[0], 400);
  assert.equal((await post(a, { ...details, phone: '+919999999999' }))[1].profile.phone, '+919000000001');
  assert.equal((await post(a, { action: 'phone', course: 'course-aaaaaaaa', phone: '9000000002' }))[0], 403);
  assert.equal((await post(mentor, { action: 'phone', course: 'course-aaaaaaaa', phone: '12345' }))[0], 400);
  assert.equal((await post(mentor, { action: 'phone', course: 'course-aaaaaaaa', phone: '90000 00002' }))[1].profile.phone, '+919000000002');
  assert.deepEqual([(await get(a)).profile.name, (await get(a)).profile.phone], ['A Person', '+919000000002']);
  assert.equal((await get(mentor)).mentees[0].profile.pin, '560038');
  assert.equal((await post(mentor, details))[0], 403);
});
