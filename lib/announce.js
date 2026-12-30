// Pushes what is new in Drive: one notification for a session's notes, slides and recordings, and a separate
// one for each bonus deck. Runs on the reminder's 5 minute call.
import { mentees } from './auth.js';
import { buildCourse } from './course.js';
import { query } from './db.js';
import { driveClient } from './drive.js';
import { notify } from './push.js';

// Wait until nothing new has arrived for this long, so one notification covers the lot.
const SETTLE = 8 * 60_000;

async function courseOf(folder) {
  const drive = driveClient();
  return buildCourse(await drive.getFolder(folder), drive.listChildren);
}

// "Slides, notes and recording are ready."
function ready(files) {
  const has = ['slides', 'notes', 'recording'].filter((kind) => files.some((f) => f.kind === kind));
  const list = has.length > 1 ? `${has.slice(0, -1).join(', ')} and ${has.at(-1)}` : has[0];
  return `${list[0].toUpperCase()}${list.slice(1)} ${has.length > 1 || list.endsWith('s') ? 'are' : 'is'} ready.`;
}

// What a session has to tell: its own files once notes are in, and each bonus deck by itself.
function news(track, day) {
  const course = track.name.match(/\bU[XI]\b/)?.[0];
  const where = `${course ? `${course} ` : ''}Day ${day.n}`;
  const own = day.files.filter((f) => !f.bonus && ['slides', 'notes', 'recording'].includes(f.kind));
  return [
    own.some((f) => f.kind === 'notes') && { item: `${track.id}/${day.key}`, files: own.map((f) => f.id).sort().join(' '), settle: SETTLE, title: `${where} is ready`, body: ready(own) },
    ...day.files.filter((f) => f.bonus).map((f) => ({ item: `bonus:${f.id}`, files: f.id, settle: 0, title: 'You have a Bonus Deck from Akshay', body: `${f.name.replace(/^bonus( deck)?[\s:_–—-]+/i, '') || f.name} · ${where}` })),
  ].filter(Boolean);
}

// A one-time try Akshay asked for on 30 Dec: today's notes push, to the mentee and the mentor. Remove after.
async function tryOnce(found, mentee, push, now) {
  if (now > Date.parse('2026-12-30T23:30:00+05:30')) return;
  const hit = found.tracks.filter((t) => /\bUX\b/.test(t.name)).flatMap((track) => track.days.filter((day) => day.n === 7).flatMap((day) => news(track, day))).find((n) => !n.item.startsWith('bonus:'));
  if (!hit) return;
  const [mine] = await query("INSERT INTO heartbeat (name, at) VALUES ('try notes 30 Dec', now()) ON CONFLICT (name) DO NOTHING RETURNING name");
  if (!mine) return;
  for (const to of [mentee, process.env.MENTOR_EMAIL || process.env.GOOGLE_CALENDAR_ID]) await push(to, { title: hit.title, body: hit.body, url: '/v2/#sessions' });
}

export async function announce({ course = courseOf, push = notify, now = Date.now() } = {}) {
  let sent = 0;
  for (const mentee of mentees()) {
    const found = await course(mentee.course);
    const [started] = await query('SELECT 1 AS on FROM heartbeat WHERE name = $1', [`announce ${mentee.course}`]);
    for (const { item, files, settle, title, body } of found.tracks.flatMap((track) => track.days.flatMap((day) => news(track, day)))) {
      // What was there when this started is not announced.
      const [row] = await query(`INSERT INTO announced (course, item, files, changed, sent) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (course, item) DO UPDATE SET files = $3, changed = CASE WHEN announced.files = $3 THEN announced.changed ELSE $4 END
        RETURNING changed, sent`, [mentee.course, item, files, new Date(now).toISOString(), !started]);
      if (row.sent || now - new Date(row.changed).getTime() < settle) continue;
      // Claimed first, so two calls at once cannot send it twice.
      const [mine] = await query('UPDATE announced SET sent = true WHERE course = $1 AND item = $2 AND NOT sent RETURNING item', [mentee.course, item]);
      if (!mine) continue;
      await push(mentee.email, { title, body, url: '/v2/#sessions' });
      sent += 1;
    }
    await query('INSERT INTO heartbeat (name, at) VALUES ($1, now()) ON CONFLICT (name) DO NOTHING', [`announce ${mentee.course}`]);
    await tryOnce(found, mentee.email, push, now);
  }
  return sent;
}
