import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import * as chat from '../api/chat.js';
import * as upload from '../api/upload.js';
import { sessionCookie } from '../lib/auth.js';
import { useQuery } from '../lib/db.js';

Object.assign(process.env, { DATABASE_URL: 'postgres://test', MENTOR_EMAIL: 'mentor@x.com', MENTEES: 'a@x.com:course-aaaaaaaa,b@x.com:course-bbbbbbbb', CHAT_UPLOAD_URL: 'https://script.test/exec', CHAT_UPLOAD_SECRET: 's' });
const db = new PGlite();
useQuery(async (text, params) => (await db.query(text, params)).rows);

const saved = [];
const pushes = [];
const deps = { save: async (file) => { saved.push(file); return 'https://drive.google.com/file/d/abc123/view?usp=drivesdk'; }, mail: async () => {}, push: async (to, payload) => pushes.push(payload) };
const headers = (email, extra) => ({ cookie: sessionCookie(email).split(';')[0], host: 'd.test', ...extra });
const send = async (email, query, bytes = 'hello', extra) => (await upload.POST(new Request(`https://d.test/api/upload?${query}`, { method: 'POST', headers: headers(email, extra), body: bytes }), deps)).status;

test('a file goes to Drive and arrives in chat as its name and link', async () => {
  assert.equal(await send('a@x.com', 'course=course-bbbbbbbb&name=Research%20plan.pdf'), 200);
  // A mentee's file goes to their own folder, whatever course they name.
  assert.equal(saved[0].mentee, 'a@x.com');
  assert.equal(saved[0].type, 'application/pdf');
  assert.equal(pushes[0].body, '📎 Research plan.pdf');
  const list = await (await chat.GET(new Request('https://d.test/api/chat', { headers: headers('mentor@x.com') }))).json();
  assert.equal(list.chats[0].last, '📎 Research plan.pdf');
  const open = await (await chat.GET(new Request('https://d.test/api/chat?open=course-aaaaaaaa', { headers: headers('mentor@x.com') }))).json();
  assert.equal(open.messages[0].body, 'Research plan.pdf\nhttps://drive.google.com/file/d/abc123/view?usp=drivesdk');
});

test('other file types, big files, strangers and other sites are refused, and nothing is saved', async () => {
  const before = saved.length;
  assert.equal(await send('a@x.com', 'name=run.exe'), 415);
  assert.equal(await send('a@x.com', 'name=big.pdf', Buffer.alloc(4 * 1024 * 1024 + 1)), 413);
  assert.equal(await send('a@x.com', 'name=a.pdf', ''), 400);
  assert.equal(await send('stranger@x.com', 'name=a.pdf'), 401);
  assert.equal(await send('a@x.com', 'name=a.pdf', 'x', { origin: 'https://evil.test' }), 403);
  assert.equal(saved.length, before);
});
