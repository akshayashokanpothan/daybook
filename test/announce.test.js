import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { announce } from '../lib/announce.js';
import { useQuery } from '../lib/db.js';

test('a session is pushed once after its files settle, a bonus deck on its own, old files never', async () => {
  Object.assign(process.env, { DATABASE_URL: 'postgres://test', MENTEES: 'a@x.com:course-aaaaaaaa' });
  const db = new PGlite();
  useQuery(async (text, params) => (await db.query(text, params)).rows);
  const days = [{ key: '1', n: 1, files: [{ id: 'old', kind: 'notes' }] }];
  const pushes = [];
  const run = (minutes) => announce({ course: async () => ({ tracks: [{ id: 't', name: 'UX Mentorship', days }] }), push: async (to, p) => pushes.push([to, p.title, p.body]), now: Date.UTC(2027, 0, 1) + minutes * 60_000 });
  await run(0);
  days.push({ key: '2', n: 2, files: [{ id: 's', kind: 'slides' }] });
  await run(20);
  assert.equal(pushes.length, 0);
  days[1].files.push({ id: 'n', kind: 'notes' });
  await run(25);
  await run(30);
  assert.equal(pushes.length, 0);
  days[1].files.push({ id: 'b', name: 'Bonus deck - Habits', kind: 'other', bonus: true });
  await run(35);
  await run(40);
  await run(45);
  await run(50);
  days[1].files.push({ id: 'r', kind: 'recording' });
  await run(90);
  assert.deepEqual(pushes, [
    ['a@x.com', 'UX Day 2 is ready', 'Slides and notes are ready.'],
    ['a@x.com', 'You have a Bonus Deck from Akshay', 'Habits · UX Day 2'],
  ]);
});
