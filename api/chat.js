// One private chat per mentee, with the mentor. A mentee can only ever reach their own.
import { json, mentees, roleOf, sameOrigin, sessionEmail } from '../lib/auth.js';
import { buildCourse } from '../lib/course.js';
import { query } from '../lib/db.js';
import { driveClient } from '../lib/drive.js';
import { send } from '../lib/mail.js';
import { notify } from '../lib/push.js';

export const APP = 'https://daybook.akshayashokanpothan.com/v2/';
export const mentorEmail = () => (process.env.MENTOR_EMAIL || process.env.GOOGLE_CALENDAR_ID || '').toLowerCase();

// Files in a message are its first lines, each a name and then its Drive link; a caption follows an empty line.
const FILES = /^(?:.{1,200}\nhttps:\/\/drive\.google\.com\/\S+(?:\n(?=.)|$|(?=\n\n)))+/;
// What a notification or a list says about a message: names and counts, never links.
export function previewOf(body) {
  const [files] = body.match(FILES) ?? [];
  const caption = files === undefined ? '' : body.slice(files.length);
  if (files === undefined || (caption && !caption.startsWith('\n\n'))) return body;
  const names = files.split('\n').filter((line, i) => line && i % 2 === 0);
  const pictures = names.every((name) => /\.(png|jpe?g|webp|gif)$/i.test(name));
  return `📎 ${names.length === 1 ? names[0] : `${names.length} ${pictures ? 'images' : 'files'}`}${caption ? ` · ${caption.trim()}` : ''}`;
}

const REACTIONS = ['up', 'down', 'heart', 'party', 'smile'];

async function assignmentsOf(folder) {
  const drive = driveClient();
  return (await buildCourse(await drive.getFolder(folder), drive.listChildren)).assignments;
}

export function who(request) {
  const email = sessionEmail(request);
  const role = email && roleOf(email);
  return role ? { email, ...role } : null;
}

// The mentee whose chat this is: yourself, or for the mentor the one whose course was asked for.
export const thread = (user, course) => (user.role === 'mentee' ? { email: user.email, course: user.course } : mentees().find((m) => m.course === course));
export const person = async (email) => (await query('SELECT name, picture FROM people WHERE email = $1', [email]))[0] ?? {};

export async function GET(request, { assignments = assignmentsOf } = {}) {
  const user = who(request);
  if (!user) return json(401, { error: 'signed_out' });
  const params = new URL(request.url).searchParams;
  const mine = user.role === 'mentor';
  // The other side's ticks: asking for chats means these messages have arrived.
  const arrived = (mentee) => query('UPDATE messages SET delivered_at = now() WHERE delivered_at IS NULL AND from_mentor <> $1 AND ($2::text IS NULL OR mentee = $2)', [mine, mentee]);
  try {
    // Unread counts, and for the mentor the list of chats.
    if (!params.has('open')) {
      await arrived(mine ? null : user.email);
      const list = mine ? mentees() : [thread(user)];
      const chats = await Promise.all(list.map(async (m) => {
        const [{ unread }] = await query('SELECT count(*)::int AS unread FROM messages WHERE mentee = $1 AND from_mentor <> $2 AND read_at IS NULL', [m.email, mine]);
        const [last] = await query('SELECT body, at FROM messages WHERE mentee = $1 ORDER BY id DESC LIMIT 1', [m.email]);
        // A file's row shows its name, not its link.
        const preview = previewOf(last?.body ?? '');
        return { course: m.course, unread, last: preview, at: last?.at ?? null };
      }));
      return json(200, { unread: chats.reduce((sum, c) => sum + c.unread, 0), chats, buddy: Boolean(process.env.ANTHROPIC_API_KEY) });
    }
    const chat = thread(user, params.get('open'));
    if (!chat) return json(404, { error: 'no_chat' });
    // What a message can be tagged with. This reads Drive, which can take seconds, so messages never wait for it.
    if (params.has('tags')) return json(200, { assignments: (await assignments(chat.course).catch(() => [])).map(({ number, name }) => ({ number, name })) });
    await arrived(chat.email);
    await query('UPDATE messages SET read_at = now() WHERE mentee = $1 AND from_mentor <> $2 AND read_at IS NULL', [chat.email, mine]);
    const rows = await query(`SELECT m.id, m.from_mentor, m.body, m.about, m.at, m.delivered_at, m.read_at, m.mentor_reaction, m.mentee_reaction,
      q.id AS quote, q.from_mentor AS quote_mentor, q.body AS quote_body
      FROM (SELECT * FROM messages WHERE mentee = $1 ORDER BY id DESC LIMIT 200) m LEFT JOIN messages q ON q.id = m.reply_to AND q.mentee = m.mentee ORDER BY m.id`, [chat.email]);
    // Only your own messages say how far they have got.
    const body = { messages: rows.map(({ from_mentor: fromMentor, delivered_at: delivered, read_at: read, mentor_reaction: byMentor, mentee_reaction: byMentee, quote, quote_mentor: quoteMentor, quote_body: quoteBody, ...row }) => {
      const m = { ...row, reaction: (mine ? byMentor : byMentee) ?? null, theirs: (mine ? byMentee : byMentor) ?? null,
        reply: quote ? { id: quote, mine: quoteMentor === mine, text: previewOf(quoteBody).slice(0, 200) } : null };
      return fromMentor === mine ? { ...m, mine: true, status: read ? 'seen' : delivered ? 'received' : 'sent' } : { ...m, mine: false };
    }) };
    // Asked for once, when the chat opens: who is on the other side, and if files can be sent.
    if (params.has('first')) {
      body.with = await person(mine ? chat.email : mentorEmail());
      body.files = Boolean(process.env.CHAT_UPLOAD_URL && process.env.CHAT_UPLOAD_SECRET);
    }
    return json(200, body);
  } catch (error) {
    console.error('chat', error.message);
    return json(502, { error: 'unknown' });
  }
}

export async function POST(request, { mail = send, push = notify } = {}) {
  const user = who(request);
  if (!user) return json(401, { error: 'signed_out' });
  if (!sameOrigin(request)) return json(403, { error: 'forbidden' });
  const { course, body, about = null, react, reaction = null, reply = null, client = null } = await request.json().catch(() => ({}));
  if (react !== undefined) return setReaction(user, course, react, reaction);
  const text = String(body ?? '').trim();
  if (client !== null && !/^[\w-]{8,60}$/.test(client)) return json(400, { error: 'bad_request' });
  if (!text || text.length > 8000 || text.replace(FILES, '').trim().length > 4000 || (about !== null && !(Number.isInteger(about) && about > 0 && about < 100)) || (reply !== null && !(Number.isInteger(reply) && reply > 0 && reply < 2 ** 31))) return json(400, { error: 'bad_request' });
  const chat = thread(user, course);
  if (!chat) return json(404, { error: 'no_chat' });
  try {
    if (client && (await query('SELECT 1 FROM messages WHERE mentee = $1 AND from_mentor = $2 AND client = $3', [chat.email, user.role === 'mentor', client])).length) return json(200, { ok: true });
    if (reply && !(await query('SELECT 1 FROM messages WHERE id = $1 AND mentee = $2', [reply, chat.email])).length) return json(404, { error: 'no_message' });
    return await deliver(user, chat, about, async () => ({ text, preview: previewOf(text) }), { mail, push, reply, client });
  } catch (error) {
    console.error('chat', error.message);
    return json(502, { error: 'unknown' });
  }
}

// Each side has one reaction per message; null takes it back. Nobody is notified.
async function setReaction(user, course, id, reaction) {
  if (!Number.isInteger(id) || id < 1 || (reaction !== null && !REACTIONS.includes(reaction))) return json(400, { error: 'bad_request' });
  const chat = thread(user, course);
  if (!chat) return json(404, { error: 'no_chat' });
  const column = user.role === 'mentor' ? 'mentor_reaction' : 'mentee_reaction';
  try {
    const rows = await query(`UPDATE messages SET ${column} = $1 WHERE id = $2 AND mentee = $3 RETURNING id`, [reaction, id, chat.email]);
    return rows.length ? json(200, { ok: true }) : json(404, { error: 'no_message' });
  } catch (error) {
    console.error('chat', error.message);
    return json(502, { error: 'unknown' });
  }
}

// Saves a message and tells the other person. `content` runs only once the sender is under the limit.
export async function deliver(user, chat, about, content, { mail = send, push = notify, reply = null, client = null } = {}) {
  const mine = user.role === 'mentor';
  const [{ count }] = await query("SELECT count(*)::int AS count FROM messages WHERE mentee = $1 AND from_mentor = $2 AND at > now() - interval '1 minute'", [chat.email, mine]);
  if (count >= 20) return json(429, { error: 'busy' });
  const { text, preview } = await content();
  const [{ unread }] = await query('SELECT count(*)::int AS unread FROM messages WHERE mentee = $1 AND from_mentor = $2 AND read_at IS NULL', [chat.email, mine]);
  const [saved] = await query('INSERT INTO messages (mentee, from_mentor, body, about, reply_to, client) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (mentee, from_mentor, client) DO NOTHING RETURNING id, body, about, at', [chat.email, mine, text, about, reply, client]);
  if (!saved) return json(200, { ok: true }); // the same message arrived twice at once
  const from = mine ? 'Akshay' : (await person(chat.email)).name || 'your mentee';
  const to = mine ? chat.email : mentorEmail();
  // A failed notification must not look like a failed message.
  await push(to, { id: saved.id, title: from, body: preview.length > 140 ? `${preview.slice(0, 139)}…` : preview, url: `/v2/#chat/${chat.course}` })
    .catch((error) => console.error('push', error.message));
  // With the reminder running (api/remind.js), email waits until a message has gone unread.
  // Without it, one email for a run of unread messages, not one each.
  const [reminding] = await query("SELECT 1 AS on FROM heartbeat WHERE name = 'remind' AND at > now() - interval '30 minutes'");
  if (!unread && !reminding) await mail({ to, subject: `New message from ${from}`, lines: [`${from} wrote to you in Daybook:`, preview], link: `${APP}#chat/${chat.course}`,
    card: { tag: 'Message', heading: 'You have a new message', line: `${from} wrote to you in Daybook.`, rows: [[preview]], button: 'Open chat' } });
  return json(200, { message: { ...saved, mine: true, status: 'sent' } });
}
