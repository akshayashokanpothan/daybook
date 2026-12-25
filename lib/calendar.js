// Picks a course's sessions out of the mentor's calendar. Only times, the course and the Meet link leave
// the server: no titles, guests or descriptions.
import COURSES from '../public/courses.js';

// "Deep Dive into Product Design 1:1 [Akshay & Ajanya]" -> "[akshay & ajanya]"
const pair = (name) => name.match(/\[[^\]]+\]/)?.[0].toLowerCase().replace(/\s+/g, ' ') ?? '';

export function upcomingSessions(events, folderName, now = Date.now()) {
  const who = pair(folderName);
  // Without names to match on, showing nothing beats showing someone else's meetings.
  if (!who) return [];
  return events
    .filter((e) => e.status !== 'cancelled' && e.start?.dateTime && Date.parse(e.end?.dateTime) > now)
    .filter((e) => pair(e.summary ?? '') === who)
    .map((e) => ({
      start: e.start.dateTime,
      end: e.end.dateTime,
      course: COURSES.find((c) => c.match.test(e.summary))?.title ?? 'Mentorship',
      ...(e.hangoutLink?.startsWith('https://meet.google.com/') && { meet: e.hangoutLink }),
    }))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .slice(0, 6);
}
