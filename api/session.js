// The mentor schedules a session. The event is created by the mentor's own Apps Script (scripts/chat-files.gs),
// because Daybook's service account can only read the calendar and cannot invite anyone.
import COURSES from '../public/courses.js';
import { json, sameOrigin } from '../lib/auth.js';
import { driveClient } from '../lib/drive.js';
import { thread, who } from './chat.js';

const MINUTES = [30, 60, 90, 120];

const configured = () => Boolean(process.env.CHAT_UPLOAD_URL && process.env.CHAT_UPLOAD_SECRET && process.env.GOOGLE_CALENDAR_ID);

async function script(body) {
  const res = await fetch(process.env.CHAT_UPLOAD_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: process.env.CHAT_UPLOAD_SECRET, ...body }),
    signal: AbortSignal.timeout(45_000),
  });
  return res.json();
}

const folderName = async (id) => (await driveClient().getFolder(id)).name;

// Daybook and the emails find a session by the [A & B] in its title, and its course by "UX" or "UI".
export function eventTitle(title, course, folder) {
  const pair = folder.match(/\[[^\]]+\]/)?.[0];
  if (!pair) return null;
  const clean = title.replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s+/g, ' ').trim();
  return `${clean}${course.match.test(clean) ? '' : ` · ${course.title}`} ${pair}`;
}

// Whether the script has been updated to schedule. Asked before the button is shown.
export async function GET(request, { run = script } = {}) {
  const user = who(request);
  if (user?.role !== 'mentor') return json(403, { error: 'forbidden' });
  if (!configured()) return json(200, { ready: false });
  try {
    return json(200, { ready: (await run({ action: 'can' })).sessions === true });
  } catch {
    return json(200, { ready: false });
  }
}

export async function POST(request, { run = script, nameOf = folderName } = {}) {
  const user = who(request);
  if (!user) return json(401, { error: 'signed_out' });
  if (user.role !== 'mentor' || !sameOrigin(request)) return json(403, { error: 'forbidden' });
  if (!configured()) return json(503, { error: 'not_set_up' });
  const body = await request.json().catch(() => ({}));
  const chat = thread(user, body.mentee);
  const course = COURSES.find((c) => c.title === body.course);
  const title = String(body.title ?? '').trim();
  const description = String(body.description ?? '').trim();
  const start = Date.parse(body.start);
  if (!chat || !course || !title || title.length > 150 || description.length > 4000 || !MINUTES.includes(body.minutes)
    || !(start > Date.now() && start < Date.now() + 366 * 86_400_000)) return json(400, { error: 'bad_request' });
  try {
    const summary = eventTitle(title, course, await nameOf(chat.course));
    if (!summary) return json(409, { error: 'no_names' });
    const made = await run({
      action: 'session',
      calendar: process.env.GOOGLE_CALENDAR_ID,
      mentee: chat.email,
      title: summary,
      description,
      start: new Date(start).toISOString(),
      end: new Date(start + body.minutes * 60_000).toISOString(),
    });
    if (!made.id) throw new Error('not_created');
    return json(200, { ok: true });
  } catch (error) {
    console.error('session', error.message);
    return json(502, { error: 'unknown' });
  }
}
