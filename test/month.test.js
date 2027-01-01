import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calledSessions } from '../lib/calendar.js';
import { dayParts, daySessions } from '../public/v2/month.js';

const at = (d, h, m = 0) => new Date(2027, 0, d, h, m).getTime();
const ui = (d) => ({ course: 'UI Mentorship', start: new Date(at(d, 10, 30)).toISOString(), end: new Date(at(d, 11, 30)).toISOString() });
const ux = (d) => ({ course: 'UX Mentorship', start: new Date(at(d, 19, 30)).toISOString(), end: new Date(at(d, 20, 30)).toISOString() });
const filed = (course, d) => ({ course: `🧠 ${course} Deep Dive`, time: at(d, 0) });
const both = [ui(5), ux(5)];
const parts = (now, held = [], calls = both, one) => dayParts(daySessions({ calls, held, date: at(5, 0), now }), one);

test('today fills as each session ends, before any files arrive', () => {
  assert.deepEqual(parts(at(5, 9)), ['', '']);
  assert.deepEqual(parts(at(5, 11), [filed('UI', 5)]), ['', '']); // still on, deck up early
  assert.deepEqual(parts(at(5, 11, 30)), ['done', '']);
  assert.deepEqual(parts(at(5, 20, 30)), ['done', 'done']);
});

test('from the next day, a session with nothing in Drive was missed', () => {
  const next = at(6, 0, 1);
  assert.deepEqual(parts(next, [filed('UI', 5), filed('UX', 5)]), ['done', 'done']);
  assert.deepEqual(parts(next, [filed('UX', 5)]), ['missed', 'done']);
  assert.deepEqual(parts(next, [filed('UI', 5)]), ['done', 'missed']);
  assert.deepEqual(parts(next), ['missed', 'missed']);
});

test('a day with one session fills its own part only', () => {
  const next = at(6, 9);
  assert.deepEqual(parts(next, [filed('UX', 5)], [ux(5)]), ['', 'done']);
  assert.deepEqual(parts(next, [filed('UI', 5)], [ui(5)]), ['done', '']);
  assert.deepEqual(parts(next, [], [ux(5)]), ['', 'missed']);
  assert.deepEqual(parts(next, [], [ui(5)]), ['missed', '']);
  assert.deepEqual(parts(next, [filed('UX', 5)], [ux(5)], true), ['done', 'done']); // a mentee with one course
});

test('days off, lost calendars, moved and swapped sessions', () => {
  const next = at(6, 9);
  assert.deepEqual(parts(next, [], []), ['', '']); // taken off the calendar: not missed
  assert.deepEqual(dayParts(daySessions({ held: [filed('UI', 5)], date: at(5, 0), now: next })), ['done', '']); // no calendar
  assert.deepEqual(parts(at(4, 9), [filed('UI', 5)], []), ['', '']); // prepared ahead
  const early = { ...ux(5), start: new Date(at(5, 8)).toISOString(), end: new Date(at(5, 9)).toISOString() };
  assert.deepEqual(parts(next, [filed('UI', 5)], [ui(5), early]), ['missed', 'done']); // UX came first that day
});

test('the calendar gives each session once, without private details', () => {
  const event = { summary: 'UX 1:1 [Mo & Ann]', start: { dateTime: ux(5).start }, end: { dateTime: ux(5).end }, hangoutLink: 'https://meet.google.com/a', description: 'secret' };
  const out = calledSessions([event, event, { ...event, status: 'cancelled' }, { ...event, summary: 'Dentist' }], 'P [Mo & Ann]', at(5, 20));
  assert.deepEqual(out, [ux(5)]);
});

test('the mentor\'s mark has the last word, and taking it away goes back to automatic', () => {
  const marked = (now, marks, held = [], calls = both) => dayParts(daySessions({ calls, held, marks, date: at(5, 0), now }));
  assert.deepEqual(marked(at(5, 11), { '2027-01-05/UI': 'done' }), ['done', '']); // while it is still on
  assert.deepEqual(marked(at(6, 9), { '2027-01-05/UI': 'missed' }, [filed('UI', 5), filed('UX', 5)]), ['missed', 'done']); // files, but nobody came
  assert.deepEqual(marked(at(6, 9), { '2027-01-05/UX': 'done' }), ['missed', 'done']); // came, no files
  assert.deepEqual(marked(at(6, 9), { '2027-01-05/UX': 'done' }, [], []), ['', 'done']); // off the calendar
  assert.deepEqual(marked(at(6, 9), { '2027-01-04/UX': 'done' }), ['missed', 'missed']); // another day
});
