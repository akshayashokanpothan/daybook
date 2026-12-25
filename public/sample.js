// A made-up course for trying Daybook without a Drive folder.
const file = (id, name, kind, group = '') => ({ id, name, fullName: name, kind, mime: '', group });
const day = (n, date, title, description, files) => ({ key: String(n), n, to: null, date, title, description, files });
const both = (id) => [file(`${id}s`, 'Slides', 'slides'), file(`${id}n`, 'Session notes', 'notes')];

export default {
  id: 'sample',
  name: 'Sample course',
  tracks: [
    {
      id: 'ux',
      name: 'UX Deep Dive',
      days: [
        day(1, '21st Dec', 'Designer mindset', 'How designers think, and how we will work together.', both('a')),
        day(2, '22nd Dec', 'What UX design is', 'The parts of the job, from research to shipping.', [...both('b'), file('b3', 'Session recording', 'recording')]),
        day(3, '23rd Dec', 'Problem framing', 'Finding the right problem before solving it.', [...both('c'), file('c3', 'Practice brief', 'notes', 'Homework')]),
        day(4, '24th Dec', '', '', [file('dn', 'Session notes', 'notes')]),
      ],
    },
    { id: 'ui', name: 'UI Deep Dive', days: [day(1, '25th Dec', 'Visual foundations', 'Hierarchy, spacing and how people scan a screen.', both('e'))] },
  ],
  upcoming: [{ start: new Date(Date.now() + 86_400_000).toISOString(), end: new Date(Date.now() + 90_000_000).toISOString(), course: 'UX Mentorship', meet: 'https://meet.google.com/' }],
  assignments: [],
  extras: [file('x1', 'Course outline', 'notes'), file('x2', 'Reading list', 'other')],
};
