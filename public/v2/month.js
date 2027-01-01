// What each day's circle on Home says. A day has two sessions: the first is the outer ring, the second the
// centre. Each is 'done', 'missed' or '' (not held yet, or none planned).
const HOUR = 3_600_000;
const USUAL = { UI: 10.5 * HOUR, UX: 19.5 * HOUR }; // when a session is held if the calendar does not say

export const courseKey = (name) => name?.match(/\b(UX|UI)\b/i)?.[1].toUpperCase();

export const dateKey = (time) => {
  const day = new Date(time);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

// `calls` are the calendar's sessions ({ start, end, course }); `held` are the Drive days that have files
// ({ course, time }, time being that day's midnight); `date` is the midnight of the day asked about.
// `marks` is the mentor's attendance ({ '2027-01-31/UI': 'done' }), which always has the last word.
export function daySessions({ calls = [], held, marks = {}, date, now = Date.now() }) {
  const today = new Date(now).setHours(0, 0, 0, 0);
  const files = held.filter((h) => h.time === date).map((h) => courseKey(h.course));
  const sessions = calls.filter((c) => new Date(c.start).setHours(0, 0, 0, 0) === date).map((c) => {
    const key = courseKey(c.course);
    const proof = key ? files.includes(key) : files.length > 0;
    // Once its time is over, a session counts as held for the rest of that day, because files often arrive
    // later. From the next day on it needs something in Drive, or it was missed.
    const state = Date.parse(c.end) > now ? '' : proof || date === today ? 'done' : 'missed';
    return { key, at: Date.parse(c.start) - date, state };
  });
  // Held without being in the calendar, such as a session moved by hand.
  if (date <= today) for (const key of new Set(files)) if (!sessions.some((s) => s.key === key || !s.key)) sessions.push({ key, at: USUAL[key] ?? 0, state: 'done', unplanned: true });
  for (const name of ['UI', 'UX', 'Session']) {
    const mark = marks[`${dateKey(date)}/${name}`];
    const key = name === 'Session' ? undefined : name;
    if (!mark) continue;
    if (!sessions.some((s) => s.key === key)) sessions.push({ key, at: USUAL[key] ?? 0, unplanned: true });
    for (const s of sessions) if (s.key === key) Object.assign(s, { state: mark, marked: true });
  }
  return sessions.sort((a, b) => a.at - b.at);
}

// The two parts of the circle, [ring, centre].
export function dayParts(sessions, oneCourse = false) {
  if (!sessions.length) return ['', ''];
  const [first, ...rest] = sessions;
  if (!rest.length) {
    if (oneCourse) return [first.state, first.state];
    const second = first.key ? first.key === 'UX' : first.at >= 14 * HOUR;
    return second ? ['', first.state] : [first.state, ''];
  }
  // A third session shares the centre.
  return [first.state, rest.some((s) => s.state === 'missed') ? 'missed' : rest.every((s) => s.state === 'done') ? 'done' : ''];
}
