// Picks a course's sessions out of the mentor's calendar. Only times, the course and the Meet link leave
// the server: no titles, guests or descriptions.
import COURSES from '../public/courses.js';

// "Deep Dive into Product Design 1:1 [Akshay & Ajanya]" -> "[akshay & ajanya]"
const pair = (name) => name.match(/\[[^\]]+\]/)?.[0].toLowerCase().replace(/\s+/g, ' ') ?? '';

// This pair's sessions, in order.
function sessionsOf(events, folderName) {
  const who = pair(folderName);
  // Without names to match on, showing nothing beats showing someone else's meetings.
  if (!who) return [];
  return events
    .filter((e) => e.status !== 'cancelled' && e.start?.dateTime && e.end?.dateTime && pair(e.summary ?? '') === who)
    .map((e) => ({
      start: e.start.dateTime,
      end: e.end.dateTime,
      course: COURSES.find((c) => c.match.test(e.summary))?.title ?? 'Mentorship',
      ...(e.hangoutLink?.startsWith('https://meet.google.com/') && { meet: e.hangoutLink }),
    }))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

export const upcomingSessions = (events, folderName, now = Date.now()) =>
  sessionsOf(events, folderName).filter((s) => Date.parse(s.end) > now).slice(0, 6);

// Every session of the last weeks and the next two days, for the month on Home: when, and which course.
export function calledSessions(events, folderName, now = Date.now()) {
  const seen = new Set();
  return sessionsOf(events, folderName)
    .filter((s) => Date.parse(s.start) < now + 2 * 86_400_000 && !seen.has(s.start + s.course) && seen.add(s.start + s.course))
    .map(({ start, end, course }) => ({ start, end, course }));
}
