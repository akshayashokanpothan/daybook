// "Submit work": emails the mentee's link to the mentor. Nothing is stored.
import { createHash } from 'node:crypto';
import { buildCourse } from '../lib/course.js';
import { driveClient } from '../lib/drive.js';
import { template, threadOf } from '../lib/mail.js';

const FROM = 'Daybook by Akshay Ashokan Pothan <daybook@mail.akshayashokanpothan.com>';
const reply = (status, error) =>
  Response.json(error ? { error } : { ok: true }, { status, headers: { 'Cache-Control': 'no-store' } });

// There is no sign-in, so cap how many emails one server instance will send.
const recent = [];
const LIMIT = 5;
const WINDOW = 10 * 60_000;

export async function POST(request) {
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) return reply(403, 'forbidden');

  const { folder = '', id = '', url = '' } = await request.json().catch(() => ({}));
  if (!/^[\w-]{10,100}$/.test(folder) || typeof url !== 'string' || url.length > 2000) return reply(400, 'bad_request');
  let link;
  try { link = new URL(url); } catch { return reply(400, 'bad_link'); }
  if (link.protocol !== 'https:') return reply(400, 'bad_link');

  const { RESEND_API_KEY: key, MENTOR_EMAIL, GOOGLE_CALENDAR_ID } = process.env;
  const to = MENTOR_EMAIL || GOOGLE_CALENDAR_ID;
  if (!key || !to) return reply(503, 'not_set_up');

  while (recent[0] < Date.now() - WINDOW) recent.shift();
  if (recent.length >= LIMIT) return reply(429, 'busy');

  try {
    const drive = driveClient();
    const course = await buildCourse(await drive.getFolder(folder), drive.listChildren);
    const task = course.assignments.find((a) => a.id === id);
    if (!task) return reply(404, 'no_assignment');

    recent.push(Date.now());
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        // The same link sent twice within a day arrives once.
        'idempotency-key': createHash('sha256').update(`${id} ${link.href}`).digest('hex'),
      },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        subject: 'Work submitted',
        headers: threadOf('Work submitted'),
        text: `A link was submitted in Daybook for "${task.name}" (${course.name}):\n\n${link.href}`,
        html: template({ tag: 'Submitted', heading: 'Work is in', line: `A link was submitted for ${task.name} (${course.name}).`, rows: [[link.href, 'link']], button: 'Open the work', href: link.href }),
      }),
    });
    if (res.ok) return reply(200);
    console.error('submit', res.status, await res.text());
    return reply(502, 'mail_failed');
  } catch (error) {
    console.error('submit', error.code ?? '', error.message);
    return reply(502, 'unknown');
  }
}
