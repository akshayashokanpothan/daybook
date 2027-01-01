import { calledSessions, upcomingSessions } from '../lib/calendar.js';
import { buildCourse } from '../lib/course.js';
import { DriveError, driveClient } from '../lib/drive.js';

const STATUS = { bad_link: 400, not_folder: 400, not_shared: 404, busy: 503, config: 500 };

const fail = (code) =>
  Response.json({ error: code }, { status: STATUS[code] ?? 502, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request) {
  const id = new URL(request.url, 'http://localhost').searchParams.get('folder') ?? '';
  if (!/^[\w-]{10,100}$/.test(id)) return fail('bad_link');
  try {
    const drive = driveClient();
    const root = await drive.getFolder(id);
    const calendar = process.env.GOOGLE_CALENDAR_ID;
    const [course, events, past] = await Promise.all([
      buildCourse(root, drive.listChildren),
      drive.listEvents(calendar).catch((error) => {
        console.error('calendar', error.message);
        return [];
      }),
      // Far enough back for this month and the one before, which the mentor can still mark.
      drive.listEvents(calendar, Date.now() - 63 * 86_400_000, Date.now()).catch(() => null),
    ]);
    course.upcoming = upcomingSessions(events, root.name);
    // Left out when the calendar cannot be read, so that no session looks missed.
    if (past) course.calls = calledSessions([...past, ...events], root.name);
    // New uploads show within seconds; the edge cache absorbs repeat visits. It never hands out an older copy while
    // it fetches a new one: the app already shows its saved copy meanwhile, and a file just added must not be missing.
    return Response.json(course, {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=15' },
    });
  } catch (error) {
    console.error('course', error.code ?? '', error.message);
    return fail(error instanceof DriveError ? error.code : 'unknown');
  }
}
