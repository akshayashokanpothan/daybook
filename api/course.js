import { upcomingSessions } from '../lib/calendar.js';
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
    const [course, events] = await Promise.all([
      buildCourse(root, drive.listChildren),
      drive.listEvents(process.env.GOOGLE_CALENDAR_ID).catch((error) => {
        console.error('calendar', error.message);
        return [];
      }),
    ]);
    course.upcoming = upcomingSessions(events, root.name);
    // New uploads show within a minute; the edge cache absorbs repeat visits.
    return Response.json(course, {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600' },
    });
  } catch (error) {
    console.error('course', error.code ?? '', error.message);
    return fail(error instanceof DriveError ? error.code : 'unknown');
  }
}
