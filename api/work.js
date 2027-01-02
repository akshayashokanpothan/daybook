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

// The sessions the mentor has marked, keyed by "2027-01-31/UI".
const attendanceOf = async (course) => Object.fromEntries((await query('SELECT day, state FROM attendance WHERE course = $1', [course])).map((r) => [r.day, r.state]));

// New deadlines a mentee has asked for, keyed by assignment. `moved` is the last one the mentor agreed to.
const extensionsOf = async (course) => Object.fromEntries((await query('SELECT assignment, asked, was, moved, reason, status FROM extensions WHERE course = $1', [course])).map(({ assignment, ...rest }) => [assignment, rest]));

// The deadline in force: the agreed one, unless the brief now gives a later one.
const dueNow = (task, extension) => (extension?.moved && new Date(extension.moved) > Date.parse(task.due) ? new Date(extension.moved).toISOString() : task.due);

// The mentor already knows each mentee's number. Until it is changed in the app it comes from
// MENTEE_PHONES ("email:+91XXXXXXXXXX,..."), which keeps numbers out of the code.
const knownPhone = (email) => (process.env.MENTEE_PHONES ?? '').split(',').map((entry) => entry.trim().split(':')).find(([who]) => who?.toLowerCase() === email.toLowerCase())?.[1] ?? '';
const FIELDS = { name: [2, 80], address: [5, 300], landmark: [2, 120], pin: [6, 6], goal: [3, 300], dob: [10, 10] };
// A real date, ten years ago or more.
const born = (day) => /^(19|20)\d\d-\d\d-\d\d$/.test(day) && new Date(`${day}T00:00:00Z`).toJSON()?.startsWith(day) && day >= '1930' && Number(day.slice(0, 4)) <= new Date().getFullYear() - 10;
async function profileOf(email) {
  const [row] = await query('SELECT name, address, landmark, pin, goal, dob, phone, at FROM profiles WHERE email = $1', [email]);
  return { name: row?.name ?? '', address: row?.address ?? '', landmark: row?.landmark ?? '', pin: row?.pin ?? '', goal: row?.goal ?? '', dob: row?.dob ?? '', phone: row?.phone ?? knownPhone(email), saved: row?.at ?? null };
}

// Days are India days, as the deadlines are.
const IST = 330 * 60_000;
const istDay = (time) => new Date(time + IST).toISOString().slice(0, 10);
const allowed = (day) => /^\d{4}-\d\d-\d\d$/.test(day) && day > istDay(Date.now()) && day <= istDay(Date.now() + 14 * 86_400_000);
// The new day at the old time of day.
const onDay = (day, was) => new Date(`${day}T${new Date(Date.parse(was) + IST).toISOString().slice(11, 19)}+05:30`);
const nice = (time) => new Date(time).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

export async function GET(request, { assignments = assignmentsOf } = {}) {
  const user = who(request);
  if (!user) return json(401, { error: 'signed_out' });
  try {
    if (user.role === 'mentee') {
      return json(200, { submissions: await latest(user.course), progress: await progressOf(user.course, user.email), names: await namesOf(user.course), attendance: await attendanceOf(user.course), extensions: await extensionsOf(user.course), profile: await profileOf(user.email) });
    }
    const all = await Promise.all(mentees().map(async (m) => {
      const [submissions, progress, tasks] = await Promise.all([latest(m.course), progressOf(m.course, m.email), assignments(m.course).catch(() => [])]);
      const names = Object.fromEntries(tasks.map((t) => [t.id, { name: t.name, number: t.number }]));
      const [person] = await query('SELECT seen_at FROM people WHERE email = $1', [m.email]);
      const extensions = await extensionsOf(m.course);
      const list = tasks.map((t) => ({ id: t.id, name: t.name, number: t.number, due: dueNow(t, extensions[t.id]) }));
      return { ...m, progress, extensions, profile: await profileOf(m.email), names: await namesOf(m.course), attendance: await attendanceOf(m.course), tasks: list, seen: person?.seen_at ?? null, submissions: submissions.map((s) => ({ ...s, ...names[s.assignment] })) };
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
  const mentorOnly = ['feedback', 'name', 'decide', 'attend', 'phone'].includes(body.action);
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
      const mailed = await mail({ to: process.env.MENTOR_EMAIL || process.env.GOOGLE_CALENDAR_ID, subject: 'Work submitted', lines: [`A link was submitted in Daybook for "${task.name}".`], link: link.href,
        card: { tag: 'Submitted', heading: 'Work is in', line: `A link was submitted for ${task.name}.`, rows: [[link.href, 'link']], button: 'Open the work' } });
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

    if (body.action === 'profile') {
      const values = Object.keys(FIELDS).map((key) => String(body[key] ?? '').trim());
      const bad = Object.values(FIELDS).some(([min, max], i) => values[i].length < min || values[i].length > max) || !/^[1-9]\d{5}$/.test(values[3]) || !born(values[5]);
      if (bad) return json(400, { error: 'bad_request' });
      await query('INSERT INTO profiles (email, name, address, landmark, pin, goal, dob, at) VALUES ($1, $2, $3, $4, $5, $6, $7, now()) ON CONFLICT (email) DO UPDATE SET name = $2, address = $3, landmark = $4, pin = $5, goal = $6, dob = $7, at = now()', [user.email, ...values]);
      return json(200, { profile: await profileOf(user.email) });
    }

    if (body.action === 'phone') {
      const mentee = mentees().find((m) => m.course === body.course);
      const phone = String(body.phone ?? '').replace(/[\s-]/g, '').replace(/^(\+91)?/, '+91');
      if (!mentee || !/^\+91[6-9]\d{9}$/.test(phone)) return json(400, { error: 'bad_request' });
      await query('INSERT INTO profiles (email, phone) VALUES ($1, $2) ON CONFLICT (email) DO UPDATE SET phone = $2', [mentee.email, phone]);
      return json(200, { profile: await profileOf(mentee.email) });
    }

    if (body.action === 'attend') {
      const [, day] = /^(\d{4}-\d\d-\d\d)\/(UI|UX|Session)$/.exec(body.day) ?? [];
      // The last day a session can be marked is today, in India.
      if (!mentees().some((m) => m.course === body.course) || !day || !(Date.parse(day) <= Date.parse(istDay(Date.now()))) || !['done', 'missed', ''].includes(body.state)) return json(400, { error: 'bad_request' });
      // No state takes the mark away, and the circle fills by itself again.
      if (body.state) await query('INSERT INTO attendance (course, day, state) VALUES ($1, $2, $3) ON CONFLICT (course, day) DO UPDATE SET state = $3, at = now()', [body.course, body.day, body.state]);
      else await query('DELETE FROM attendance WHERE course = $1 AND day = $2', [body.course, body.day]);
      return json(200, { state: body.state });
    }

    if (body.action === 'propose') {
      const reason = String(body.reason ?? '').trim();
      if (!reason || reason.length > 500 || !allowed(body.date)) return json(400, { error: 'bad_request' });
      const task = (await assignments(user.course)).find((a) => a.id === body.assignment);
      if (!task?.due) return json(404, { error: 'no_assignment' });
      const was = dueNow(task, (await extensionsOf(user.course))[task.id]);
      if (Date.parse(was) > Date.now()) return json(409, { error: 'not_due' });
      const [sent] = await query('SELECT 1 FROM submissions WHERE course = $1 AND email = $2 AND assignment = $3 LIMIT 1', [user.course, user.email, task.id]);
      if (sent) return json(409, { error: 'submitted' });
      // One request at a time, so a second tap cannot send a second email.
      const [saved] = await query(`INSERT INTO extensions (course, assignment, asked, was, reason, status) VALUES ($1, $2, $3, $4, $5, 'asked')
        ON CONFLICT (course, assignment) DO UPDATE SET asked = $3, was = $4, reason = $5, status = 'asked' WHERE extensions.status <> 'asked'
        RETURNING asked, was, moved, reason, status`, [user.course, task.id, onDay(body.date, was).toISOString(), was, reason]);
      if (!saved) return json(409, { error: 'waiting' });
      const mailed = await mail({ to: process.env.MENTOR_EMAIL || process.env.GOOGLE_CALENDAR_ID, subject: 'New date asked', lines: [`A new deadline was proposed for "${task.name}": ${nice(saved.asked)} IST.`, `Reason: ${reason}`], link: APP,
        card: { tag: 'New date', heading: 'A new deadline was asked', line: `For ${task.name}.`, rows: [[`${nice(was)} IST`, 'old'], [`${nice(saved.asked)} IST`, 'big'], [`“${reason}”`]], button: 'Review request' } });
      return json(200, { extension: saved, mailed });
    }

    if (body.action === 'decide') {
      const mentee = mentees().find((m) => m.course === body.course);
      if (!mentee || !['approve', 'decline'].includes(body.verdict) || (body.date && !allowed(body.date))) return json(400, { error: 'bad_request' });
      const current = (await extensionsOf(mentee.course))[body.assignment];
      if (current?.status !== 'asked') return json(404, { error: 'no_request' });
      const yes = body.verdict === 'approve';
      const moved = yes ? (body.date ? onDay(body.date, current.was) : new Date(current.asked)).toISOString() : current.moved;
      const [saved] = await query('UPDATE extensions SET status = $3, moved = $4 WHERE course = $1 AND assignment = $2 RETURNING asked, was, moved, reason, status',
        [mentee.course, body.assignment, yes ? 'approved' : 'declined', moved]);
      const name = (await assignments(mentee.course).catch(() => [])).find((a) => a.id === body.assignment)?.name ?? 'your assignment';
      const mailed = await mail({ to: mentee.email, subject: yes ? 'New deadline' : 'Deadline unchanged', lines: [yes ? `Akshay agreed a new deadline for "${name}": ${nice(saved.moved)} IST.` : `Akshay did not agree the new date for "${name}". Send your work as soon as you can, or propose another date.`], link: `${APP}#assignments`,
        card: yes
          ? { tag: 'Deadline', heading: 'Your new date is agreed', line: `${name} is now due:`, rows: [[`${nice(saved.moved)} IST`, 'big']], button: 'Open assignment' }
          : { tag: 'Deadline', heading: 'Your deadline is unchanged', line: `Akshay did not agree the new date for ${name}.`, rows: [['Send your work as soon as you can, or propose another date.']], button: 'Open assignment' } });
      return json(200, { extension: saved, mailed });
    }

    if (body.action === 'feedback') {
      const text = String(body.feedback ?? '').trim();
      if (!Number.isInteger(body.id) || !text || text.length > 4000 || !['changes', 'complete'].includes(body.verdict)) return json(400, { error: 'bad_request' });
      const [saved] = await query('UPDATE submissions SET feedback = $2, verdict = $3, reviewed_at = now() WHERE id = $1 RETURNING *', [body.id, text, body.verdict]);
      if (!saved) return json(404, { error: 'no_submission' });
      const name = (await assignments(saved.course).catch(() => [])).find((a) => a.id === saved.assignment)?.name;
      const done = body.verdict === 'complete';
      const mailed = await mail({ to: saved.email, subject: body.verdict === 'complete' ? 'Your work is marked complete' : 'Feedback on your work', lines: ['Akshay left feedback in Daybook:', text], link: `${APP}#assignments`,
        card: { tag: done ? 'Complete' : 'Feedback', heading: done ? 'Your work is marked complete' : 'Akshay left you feedback', line: name ? `On ${name}.` : 'On your work.', rows: [[text]], button: 'Read in Daybook' } });
      return json(200, { submission: saved, mailed });
    }
    return json(400, { error: 'bad_request' });
  } catch (error) {
    console.error('work', error.message);
    return json(502, { error: 'unknown' });
  }
}
