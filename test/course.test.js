import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import { GET } from '../api/course.js';
import { upcomingSessions } from '../lib/calendar.js';
import { buildCourse, displayName, kindOf, parseBrief, parseDay } from '../lib/course.js';
import { POST } from '../api/submit.js';

const FOLDER = 'application/vnd.google-apps.folder';
const DOC = 'application/vnd.google-apps.document';
const folder = (id, name) => ({ id, name, mimeType: FOLDER });
const file = (id, name, mimeType = 'application/pdf') => ({ id, name, mimeType });

const DRIVE = {
  root: [folder('ui', '🎨 UI Deep Dive'), folder('ux', '🧠 UX Deep Dive'), folder('lock', '🔒 Assignments'), file('w', 'Welcome.pdf')],
  ux: [folder('d10', 'Day 10 (3rd Jan)'), { ...folder('d2', 'Day 2 (22nd Dec) - Personas'), description: 'Who we design for.' }, folder('d1', 'Day 1 (21st Dec)')],
  ui: [folder('u1', 'Day 1 (25th Dec)')],
  lock: [file('secret', 'Answers.pdf')],
  d1: [
    { id: 's', name: 'Call [A & B] – 2026/12/21 19:31 IST – Notes by Gemini', mimeType: 'application/vnd.google-apps.shortcut', shortcutDetails: { targetId: 'real', targetMimeType: DOC } },
    file('p', 'Mindset.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'),
  ],
  d2: [], d10: [], u1: [folder('sub', 'Homework')], sub: [file('h', 'Brief.pdf')],
};
const list = async (id) => DRIVE[id];

test('reads the day, date and title from a folder name', () => {
  assert.deepEqual(parseDay('Day 1 (25th Dec)'), { n: 1, to: null, date: '25th Dec', title: '' });
  assert.deepEqual(parseDay('Day 04 - Personas'), { n: 4, to: null, date: '', title: 'Personas' });
  assert.deepEqual(parseDay('Day 6 - 10'), { n: 6, to: 10, date: '', title: '' });
  assert.equal(parseDay('Assignments'), null);
  assert.equal(parseDay('Monday 3'), null);
});

test('names and sorts file types', () => {
  assert.equal(displayName('A – 2026/12/25 10:31 IST – Notes by Gemini'), 'Session notes');
  assert.equal(displayName('Deck v1.2.pptx'), 'Deck v1.2');
  assert.equal(kindOf(file('x', 'Day 6 (slides 1-6).pdf')), 'slides');
  assert.equal(kindOf(file('x', 'PDL C6 Notes.pdf')), 'notes');
  assert.equal(kindOf(file('x', 'See the Screen - Assignment.pdf')), 'assignment');
  assert.equal(kindOf(file('x', 'call.mp4', 'video/mp4')), 'recording');
});

test('builds tracks and days, follows shortcuts, hides locked folders', async () => {
  const course = await buildCourse(folder('root', 'Course'), list);
  assert.deepEqual(course.tracks.map((t) => t.id), ['ux', 'ui']);
  assert.deepEqual(course.tracks[0].days.map((d) => d.n), [1, 2, 10]);
  assert.deepEqual(course.tracks[0].days[0].files.map((f) => [f.id, f.kind]), [['p', 'slides'], ['real', 'notes']]);
  const { title, date, description } = course.tracks[0].days[1];
  assert.deepEqual([title, date, description], ['Personas', '22nd Dec', 'Who we design for.']);
  assert.equal(course.tracks[1].days[0].files[0].group, 'Homework');
  assert.ok(course.tracks[1].days[0].folder);
  assert.deepEqual(course.extras.map((f) => f.id), ['w']);
  assert.ok(!JSON.stringify(course).match(/Assignments|Answers/));
  assert.deepEqual(course.assignments, []);
});

test('groups loose files by day, and survives folder loops', async () => {
  const loop = { r: [file('a', 'UX Day 2.pdf'), file('b', 'UX Day 1.pdf'), folder('r', 'Back to start')] };
  const course = await buildCourse(folder('r', 'Flat'), async (id) => loop[id]);
  assert.deepEqual(course.tracks[0].days.map((d) => d.n), [1, 2]);
});

const call = (id) => GET({ url: `/api/course?folder=${id}` });
const mockFetch = (t, handler) => t.mock.method(globalThis, 'fetch', async (url, init) => handler(new URL(url), init));

test('API: rejects bad ids before calling Google', async (t) => {
  const fetch = mockFetch(t, () => assert.fail('called'));
  assert.equal((await call("x' or '1'='1")).status, 400);
  assert.equal(fetch.mock.callCount(), 0);
});

test('API: works with an API key, pages, and reports an unshared folder', async (t) => {
  t.mock.method(console, 'error', () => {});
  process.env.GOOGLE_API_KEY = 'k';
  t.after(() => delete process.env.GOOGLE_API_KEY);
  mockFetch(t, (url, init) => {
    assert.equal(init.headers['x-goog-api-key'], 'k');
    if (url.pathname.endsWith('/missing-folder')) return Response.json({ error: { message: 'nope' } }, { status: 404 });
    if (url.pathname.endsWith('/shared-folder')) return Response.json(folder('shared-folder', 'C'));
    if (url.searchParams.get('pageToken')) return Response.json({ files: [file('b', 'Day 2.pdf')] });
    return Response.json({ nextPageToken: 'n', files: [file('a', 'Day 1.pdf')] });
  });
  const ok = await call('shared-folder');
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).tracks[0].days.length, 2);
  const missing = await call('missing-folder');
  assert.deepEqual([missing.status, await missing.json()], [404, { error: 'not_shared' }]);
});

test('API: signs in as a service account, and survives an unshared calendar', async (t) => {
  t.mock.method(console, 'error', () => {});
  process.env.GOOGLE_CALENDAR_ID = 'me@example.com';
  t.after(() => delete process.env.GOOGLE_CALENDAR_ID);
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  process.env.GOOGLE_SERVICE_ACCOUNT = JSON.stringify({ client_email: 'bot@example.com', private_key: privateKey });
  t.after(() => delete process.env.GOOGLE_SERVICE_ACCOUNT);
  mockFetch(t, (url, init) => {
    if (url.host === 'oauth2.googleapis.com') {
      assert.equal(init.body.get('assertion').split('.').length, 3);
      return Response.json({ access_token: 'tok', expires_in: 3600 });
    }
    assert.equal(init.headers.authorization, 'Bearer tok');
    if (url.pathname.includes('/calendars/')) return Response.json({ error: { message: 'not shared' } }, { status: 404 });
    return Response.json(url.searchParams.has('q') ? { files: [] } : folder('private-folder', 'P [A & B]'));
  });
  assert.equal((await call('private-folder')).status, 200);
});

test('upcoming sessions: only this pair, future, with no private details', () => {
  const at = (summary, day, extra = {}) => ({ summary, start: { dateTime: `2030-01-0${day}T19:30:00+05:30` }, end: { dateTime: `2030-01-0${day}T20:30:00+05:30` }, hangoutLink: 'https://meet.google.com/abc-defg-hij', description: 'secret', ...extra });
  const events = [
    at('Deep Dive into UI & Figma 1:1 [Mo & Ann]', 3),
    at('Deep Dive into UX 1:1 [Mo & Ann]', 2),
    at('Deep Dive into UX 1:1 [Mo & Bea]', 2),
    at('Dentist', 2),
    at('UX 1:1 [Mo & Ann]', 1),
    at('UX 1:1 [Mo & Ann]', 4, { status: 'cancelled' }),
  ];
  const out = upcomingSessions(events, 'Design 1:1 [Mo & Ann]', Date.parse('2030-01-01T21:00:00+05:30'));
  assert.deepEqual(out.map((s) => s.course), ['UX Mentorship', 'UI Mentorship']);
  assert.deepEqual(Object.keys(out[0]), ['start', 'end', 'course', 'meet']);
  assert.equal(upcomingSessions([at('1:1 [Mo & Ann]', 2, { hangoutLink: 'javascript:alert(1)' })], '[Mo & Ann]', 0)[0].meet, undefined);
  assert.deepEqual(upcomingSessions(events, 'A folder with no names'), []);
});

test('assignments: each file or folder in an Assignments folder is one, locked items stay out', async () => {
  const tree = {
    root: [folder('a', '📝 Assignments')],
    a: [{ ...folder('a2', 'Task 2'), description: 'Sketch it.' }, file('f1', 'Task 1.pdf'), file('k', '🔒 Answers.pdf')],
    a2: [file('f2', 'Brief.pdf')],
  };
  const course = await buildCourse({ id: 'root', name: 'x' }, async (id) => tree[id] ?? []);
  assert.deepEqual(course.assignments.map((a) => [a.name, a.files.length]), [['Task 1', 1], ['Task 2', 1]]);
  assert.deepEqual(course.assignments[1].notes, ['Sketch it.']);
  assert.deepEqual([course.tracks, course.extras], [[], []]);
});

test('things to do: kept apart from assignments, newest first', async () => {
  const tree = {
    root: [folder('t', '✅ Things to do'), folder('a', 'Assignments')],
    t: [{ ...folder('old', 'TTD 1'), createdTime: '2030-01-01', description: '• Read' }, { ...folder('new', 'TTD 2'), createdTime: '2030-01-02' }],
  };
  const course = await buildCourse({ id: 'root', name: 'x' }, async (id) => tree[id] ?? []);
  assert.deepEqual(course.todos.map((t) => [t.name, t.description]), [['TTD 2', ''], ['TTD 1', '• Read']]);
  assert.deepEqual([course.assignments, course.tracks, course.extras], [[], [], []]);
});

test('reads the due date and steps from an assignment description', () => {
  const brief = parseBrief('Due Monday, 28 December, 11:30 AM IST\n• Read the brief | Open PDF\n• Share the link\nBring questions', '2026-12-25T19:29:57Z');
  assert.equal(brief.due, '2026-12-28T06:00:00.000Z');
  assert.deepEqual(brief.steps, [{ title: 'Read the brief', note: 'Open PDF' }, { title: 'Share the link', note: '' }]);
  assert.deepEqual(brief.notes, ['Bring questions']);
  assert.equal(parseBrief('Due 2 Jan', '2026-12-30T00:00:00Z').due, '2027-01-02T18:29:00.000Z');
  assert.equal(parseBrief().due, null);
});

test('submit refuses bad links and says when email is not set up', async () => {
  const send = (body) => POST(new Request('http://x/api/submit', { method: 'POST', body: JSON.stringify(body) }));
  assert.equal((await send({ folder: 'abcdefghijkl', id: 'a', url: 'javascript:alert(1)' })).status, 400);
  delete process.env.RESEND_API_KEY;
  assert.equal((await send({ folder: 'abcdefghijkl', id: 'a', url: 'https://figma.com/x' })).status, 503);
});

test('a file marked important in its description or name is flagged', async () => {
  const { isImportant } = await import('../lib/course.js');
  assert.ok(isImportant({ name: 'UX Laws.pdf', description: 'Important' }));
  assert.ok(isImportant({ name: 'Important - UX Laws.pdf' }));
  assert.ok(!isImportant({ name: 'Unimportant.pdf' }));
});
