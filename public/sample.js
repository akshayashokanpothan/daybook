// A made-up course for trying the site without a Drive folder.
const file = (id, name, kind, group = '') => ({ id, name, fullName: name, kind, mime: '', group });
const day = (n, date, files, title = '') => ({ key: String(n), n, to: null, date, title, files });

export default {
  id: 'sample',
  name: 'Deep Dive into Product Design 1:1',
  tracks: [
    {
      id: 'ux',
      name: '🧠 UX Deep Dive',
      days: [
        day(1, '21st Dec', [file('a1', 'Designer mindset', 'slides'), file('a2', 'Session notes', 'notes')]),
        day(2, '22nd Dec', [file('b1', 'What UX design is', 'slides'), file('b2', 'Session notes', 'notes'), file('b3', 'Session recording', 'recording')]),
        day(3, '23rd Dec', [file('c1', 'Problem framing', 'slides'), file('c2', 'Session notes', 'notes'), file('c3', 'Practice brief', 'notes', 'Homework')]),
        day(4, '24th Dec', [file('d1', 'Research methods', 'slides'), file('d2', 'Session notes', 'notes')]),
      ],
    },
    {
      id: 'ui',
      name: '🎨 UI Deep Dive',
      days: [day(1, '25th Dec', [file('e1', 'Visual foundations and scanning', 'slides'), file('e2', 'Session notes', 'notes')])],
    },
  ],
  extras: [file('x1', 'Course outline', 'notes'), file('x2', 'Reading list', 'other')],
};
