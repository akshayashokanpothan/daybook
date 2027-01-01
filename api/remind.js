// Emails a reminder for chat messages still unread after 20 minutes, and pushes new session notes. The mentor's Apps Script
// (scripts/chat-files.gs) calls this every 5 minutes, because nothing here runs on a timer.
import { timingSafeEqual } from 'node:crypto';
import { announce } from '../lib/announce.js';
import { json, mentees } from '../lib/auth.js';
import { query } from '../lib/db.js';
import { send } from '../lib/mail.js';
import { APP, mentorEmail, person, previewOf } from './chat.js';

function allowed(secret) {
  const [given, wanted] = [Buffer.from(String(secret ?? '')), Buffer.from(process.env.CHAT_UPLOAD_SECRET ?? '')];
  return wanted.length > 0 && given.length === wanted.length && timingSafeEqual(given, wanted);
}

export async function POST(request, { mail = send, course, push } = {}) {
  const { secret } = await request.json().catch(() => ({}));
  if (!allowed(secret)) return json(403, { error: 'forbidden' });
  try {
    // While these calls keep coming, new messages are not emailed one by one.
    await query("INSERT INTO heartbeat (name, at) VALUES ('remind', now()) ON CONFLICT (name) DO UPDATE SET at = now()");
    // One reminder for a run of unread messages: none if an earlier unread one already had it.
    const due = await query(`UPDATE messages m SET reminded_at = now()
      WHERE read_at IS NULL AND reminded_at IS NULL AND at < now() - interval '20 minutes' AND at > now() - interval '1 day'
      RETURNING id, mentee, from_mentor, body,
        EXISTS (SELECT 1 FROM messages o WHERE o.mentee = m.mentee AND o.from_mentor = m.from_mentor AND o.read_at IS NULL AND o.reminded_at IS NOT NULL AND o.id < m.id) AS told`);
    const chats = new Map();
    for (const m of due.filter((m) => !m.told).sort((a, b) => a.id - b.id)) {
      const key = `${m.from_mentor} ${m.mentee}`;
      chats.set(key, [...(chats.get(key) ?? []), m]);
    }
    let sent = 0;
    for (const rows of chats.values()) {
      const { mentee, from_mentor: fromMentor } = rows[0];
      const from = fromMentor ? 'Akshay' : (await person(mentee)).name || 'your mentee';
      const said = rows.slice(-5).map((m) => previewOf(m.body));
      const ok = await mail({
        to: fromMentor ? mentee : mentorEmail(),
        subject: `Unread message from ${from}`,
        lines: [`${from} wrote to you in Daybook and it is still unread:`, ...said],
        link: `${APP}#chat/${mentees().find((m) => m.email === mentee)?.course ?? ''}`,
        card: { tag: 'Message', heading: said.length > 1 ? 'You have unread messages' : 'You have an unread message', line: `${from} wrote to you in Daybook.`, rows: said.map((text) => [text]), button: 'Open chat' },
      });
      // Try again on the next call if the email did not go.
      if (ok === false) await query('UPDATE messages SET reminded_at = NULL WHERE id = ANY($1::int[])', [rows.map((m) => m.id)]);
      else sent += 1;
    }
    // A Drive hiccup must not hold back the chat reminders above.
    const pushed = await announce({ course, push }).catch((error) => { console.error('announce', error.message); return 0; });
    console.log('remind', sent, pushed); // shows in the logs that the 5 minute call still comes
    return json(200, { sent, pushed });
  } catch (error) {
    console.error('remind', error.message);
    return json(502, { error: 'unknown' });
  }
}
