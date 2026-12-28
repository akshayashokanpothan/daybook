// Saved work. A mentee reads and writes only their own course; the mentor reads all and writes feedback.
import { json, mentees, roleOf, sameOrigin, sessionEmail } from '../lib/auth.js';
import { buildCourse } from '../lib/course.js';
import { query } from '../lib/db.js';
import { driveClient } from '../lib/drive.js';
import { send } from '../lib/mail.js';

const KINDS = ['steps', 'done', 'todo'];
const APP = 'https://daybook.akshayashokanpothan.com/v2/';

async function assignmentsOf(folder) {
  const drive = driveClient();
  return (await buildCourse(await drive.getFolder(folder), drive.listChildren)).assignments;
}

function who(request) {
  const email = sessionEmail(request);
  const role = email && roleOf(email);
  return role ? { email, ...role } : null;
}

// The newest submission of each assignment.
const latest = (course) => query(`SELECT DISTINCT ON (email, assignment) id, course, email, assignment, url, at, feedback, verdict, reviewed_at
  FROM submissions WHERE course = $1 ORDER BY email, assignment, id DESC`, [course]);

async function progressOf(course, email) {
  const rows = await query('SELECT kind, item FROM progress WHERE course = $1 AND email = $2', [course, email]);
  return Object.fromEntries(KINDS.map((kind) => [kind, rows.filter((r) => r.kind === kind).map((r) => r.item)]));
}

// What the mentor called each session, keyed by "track/day".
const namesOf = async (course) => Object.fromEntries((await query('SELECT item, name FROM session_names WHERE course = $1', [course])).map((r) => [r.item, r.name]));

export async function GET(request, { assignments = assignmentsOf } = {}) {
  const user = who(request);
  if (!user) return json(401, { error: 'signed_out' });
  try {
    if (user.role === 'mentee') {
      return json(200, { submissions: await latest(user.course), progress: await progressOf(user.course, user.email), names: await namesOf(user.course) });
    }
    const all = await Promise.all(mentees().map(async (m) => {
      const [submissions, progress, tasks] = await Promise.all([latest(m.course), progressOf(m.course, m.email), assignments(m.course).catch(() => [])]);
      const names = Object.fromEntries(tasks.map((t) => [t.id, { name: t.name, number: t.number }]));
      const [person] = await query('SELECT seen_at FROM people WHERE email = $1', [m.email]);
      const list = tasks.map(({ id, name, number, due }) => ({ id, name, number, due }));
      return { ...m, progress, names: await namesOf(m.course), tasks: list, seen: person?.seen_at ?? null, submissions: submissions.map((s) => ({ ...s, ...names[s.assignment] })) };
    }));
    return json(200, { mentees: all });
  } catch (error) {
    console.error('work', error.message);
    return json(502, { error: 'unknown' });
  }
}

export async function POST(request, { assignments = assignmentsOf, mail = send } = {}) {
  const user = who(request);
  if (!user) return json(401, { error: 'signed_out' });
  if (!sameOrigin(request)) return json(403, { error: 'forbidden' });
  const body = await request.json().catch(() => ({}));
  const mentorOnly = ['feedback', 'name'].includes(body.action);
  if (mentorOnly !== (user.role === 'mentor')) return json(403, { error: 'forbidden' });

  try {
    if (body.action === 'progress' || body.action === 'import') {
      const changes = body.action === 'progress' ? [body]
        : KINDS.flatMap((kind) => (body.progress?.[kind] ?? []).map((key) => ({ kind, key, on: true })));
      if (changes.length > 500 || changes.some((c) => !KINDS.includes(c.kind) || typeof c.key !== 'string' || !c.key || c.key.length > 500)) return json(400, { error: 'bad_request' });
      for (const { kind, key, on } of changes) {
        const row = [user.course, user.email, kind, key];
        await query(on ? 'INSERT INTO progress (course, email, kind, item) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING'
          : 'DELETE FROM progress WHERE course = $1 AND email = $2 AND kind = $3 AND item = $4', row);
      }
      return json(200, { ok: true });
    }

    if (body.action === 'submit') {
      let link;
      try { link = new URL(body.url); } catch { return json(400, { error: 'bad_link' }); }
      if (link.protocol !== 'https:' || body.url.length > 2000) return json(400, { error: 'bad_link' });
      const task = (await assignments(user.course)).find((a) => a.id === body.assignment);
      if (!task) return json(404, { error: 'no_assignment' });
      const [{ count }] = await query("SELECT count(*)::int AS count FROM submissions WHERE email = $1 AND at > now() - interval '10 minutes'", [user.email]);
      if (count >= 5) return json(429, { error: 'busy' });
      const [saved] = await query('INSERT INTO submissions (course, email, assignment, url) VALUES ($1, $2, $3, $4) RETURNING *', [user.course, user.email, task.id, link.href]);
      const mailed = await mail({ to: process.env.MENTOR_EMAIL || process.env.GOOGLE_CALENDAR_ID, subject: `Work submitted: ${task.name}`, lines: [`A link was submitted in Daybook for "${task.name}".`], link: link.href });
      return json(200, { submission: saved, mailed });
    }

    if (body.action === 'name') {
      const name = String(body.name ?? '').trim();
      if (!mentees().some((m) => m.course === body.course) || !/^[\w-]{10,100}\/\d{1,3}(-\d{1,3})?$/.test(body.item) || name.length > 120) return json(400, { error: 'bad_request' });
      // An empty name goes back to the date.
      if (name) await query('INSERT INTO session_names (course, item, name) VALUES ($1, $2, $3) ON CONFLICT (course, item) DO UPDATE SET name = $3', [body.course, body.item, name]);
      else await query('DELETE FROM session_names WHERE course = $1 AND item = $2', [body.course, body.item]);
      return json(200, { name });
    }

    if (body.action === 'feedback') {
      const text = String(body.feedback ?? '').trim();
      if (!Number.isInteger(body.id) || !text || text.length > 4000 || !['changes', 'complete'].includes(body.verdict)) return json(400, { error: 'bad_request' });
      const [saved] = await query('UPDATE submissions SET feedback = $2, verdict = $3, reviewed_at = now() WHERE id = $1 RETURNING *', [body.id, text, body.verdict]);
      if (!saved) return json(404, { error: 'no_submission' });
      const mailed = await mail({ to: saved.email, subject: body.verdict === 'complete' ? 'Your work is marked complete' : 'Feedback on your work', lines: ['Akshay left feedback in Daybook:', text], link: `${APP}#assignments` });
      return json(200, { submission: saved, mailed });
    }
    return json(400, { error: 'bad_request' });
  } catch (error) {
    console.error('work', error.message);
    return json(502, { error: 'unknown' });
  }
}
