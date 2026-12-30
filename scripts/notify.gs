// Emails the mentee through Resend when a day's notes, a bonus deck, a things-to-do list or a new assignment appear in the course folder,
// when an upcoming session is moved, cancelled or added in the mentor's calendar, and an hour before each one.
// Runs in the mentor's own Google account (script.google.com). Run setup() once; see README.
// The Resend key goes in Project Settings > Script properties as RESEND_API_KEY, never in this file.
const COURSE_FOLDER = 'PASTE_THE_COURSE_FOLDER_ID';
const MENTEE = 'PASTE_THE_MENTEE_EMAIL';
const SITE = 'https://daybook.akshayashokanpothan.com/';
const FROM = 'Daybook by Akshay Ashokan Pothan <daybook@mail.akshayashokanpothan.com>'; // the domain must be verified in Resend
const ZONE = 'Asia/Kolkata';
const DAYS_AHEAD = 14;

// HOW OFTEN IT CHECKS, IN MINUTES
// To change from 15 to 5:
//   1. Change the 15 below to 5.
//   2. Save (Ctrl+S, or Cmd+S on a Mac).
//   3. Choose "setup" in the dropdown at the top and click Run. Saving alone does not change the timer.
// You get a "Daybook emails are on" mail to confirm. Only 1, 5, 10, 15 or 30 work.
const EVERY_MINUTES = 15;

const FOLDER = 'application/vnd.google-apps.folder';
const SHORTCUT = 'application/vnd.google-apps.shortcut';
const DAY = /\bday[\s_-]*0*(\d{1,3})/i;

// Safe to run again: it never re-sends, and it skips notes that are already there the first time.
function setup() {
  const store = PropertiesService.getScriptProperties();
  if (!store.getProperty('ready')) {
    findNotes().forEach((day) => store.setProperty(day.key, 'skipped'));
    store.setProperty('ready', 'yes');
  }
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('check').timeBased().everyMinutes(EVERY_MINUTES).create();
  if (!store.getProperty('calendar')) checkCalendar();
  send(Session.getEffectiveUser().getEmail(), 'Daybook emails are on',
    'From now on, ' + MENTEE + ' gets an email when notes are added or a session time changes.');
}

// Sends one example to you, not to the mentee.
function sendTest() {
  const me = Session.getEffectiveUser().getEmail();
  sendNotes(me, { course: 'UX Mentorship', label: 'Day 1', title: '' });
  sendBonus(me, { course: 'UX Mentorship', label: 'Day 7', date: '30th Dec' }, 'Best Workspace Practices');
  const tomorrow = Utilities.formatDate(new Date(Date.now() + 86400000), ZONE, 'yyyy-MM-dd');
  const at = (hour) => [hour, hour + 1].map((h) => Date.parse(tomorrow + 'T' + h + ':30:00+05:30'));
  sendChanges(me, [{ course: 'UX Mentorship', before: [at(19)], after: [at(20)] }]);
  sendAssignment(me, 'Redraw a sign-up screen');
  sendTodo(me, 'TTD, 26 Dec', '• Explore the session\n• Audit one familiar app');
  sendReminder(me, { course: 'UX Mentorship', start: at(19)[0] });
}

// The trigger runs this. One check failing must not stop the other.
function check() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  const errors = [];
  try {
    [checkNotes, checkBonus, checkCalendar, checkTodos, checkAssignments, checkReminders].forEach((job) => {
      try { job(); } catch (error) { errors.push(job.name + ': ' + error.message); }
    });
  } finally {
    lock.releaseLock();
  }
  // Apps Script emails the owner about failed runs.
  if (errors.length) throw new Error(errors.join('\n'));
}

function checkNotes() {
  const store = PropertiesService.getScriptProperties();
  if (!store.getProperty('ready')) return;
  findNotes().forEach((day) => {
    const state = store.getProperty(day.key);
    if (state === 'sent' || state === 'skipped') return;
    if (day.files.some(menteeCanOpen)) {
      sendNotes(MENTEE, day);
      store.setProperty(day.key, 'sent');
    } else if (state !== 'warned') {
      send(Session.getEffectiveUser().getEmail(), 'Share the notes for ' + day.label + ', ' + day.course,
        'The notes are in Daybook, but ' + MENTEE + ' cannot open them yet. Share them and the email goes out by itself:\n\n' +
        day.files.map((f) => f.getUrl()).join('\n'));
      store.setProperty(day.key, 'warned');
    }
  });
}

// A bonus deck is a file in a day's folder with "bonus" in its name or its Drive description.
function checkBonus() {
  const store = PropertiesService.getScriptProperties();
  const first = !store.getProperty('bonusReady');
  findFiles(isBonus).forEach((day) => day.files.forEach((file) => {
    const key = 'bonus:' + file.getId();
    const state = store.getProperty(key);
    if (state === 'sent' || state === 'skipped') return;
    // What was already there when this email was switched on is not announced.
    if (first) return store.setProperty(key, 'skipped');
    if (menteeCanOpen(file)) {
      sendBonus(MENTEE, day, bonusName(file.getName()));
      store.setProperty(key, 'sent');
    } else if (state !== 'warned') {
      send(Session.getEffectiveUser().getEmail(), 'Share the bonus deck ' + bonusName(file.getName()),
        'It is in Daybook, but ' + MENTEE + ' cannot open it yet. Share it and the email goes out by itself:\n\n' + file.getUrl());
      store.setProperty(key, 'warned');
    }
  }));
  if (first) store.setProperty('bonusReady', 'yes');
}

const BONUS = /(^|[^a-z])bonus([^a-z]|$)/i;

function isBonus(name, type, item) {
  if (/^(video|audio)\//.test(type)) return false;
  return BONUS.test(name) || BONUS.test((item.getDescription && item.getDescription()) || '');
}

// "Bonus deck - Workplace habits.pdf" -> "Workplace habits"
function bonusName(name) {
  const bare = name.replace(/\.(pptx?|pdf|docx?|key|md|txt)$/i, '');
  return bare.replace(/^bonus( deck)?[\s:_–—-]+/i, '') || bare;
}

// This pair's sessions that have not started yet: [{ course, start, end }]
function sessions(from, to) {
  const pair = (name) => ((name.match(/\[[^\]]+\]/) || [''])[0]).toLowerCase().replace(/\s+/g, ' ');
  const who = pair(DriveApp.getFolderById(COURSE_FOLDER).getName());
  if (!who) return null;
  return CalendarApp.getDefaultCalendar().getEvents(new Date(from), new Date(to))
    .filter((event) => !event.isAllDayEvent() && event.getStartTime().getTime() > from && pair(event.getTitle()) === who)
    .map((event) => {
      const title = event.getTitle();
      const course = /\bUX\b/i.test(title) ? 'UX Mentorship' : /\bUI\b/i.test(title) ? 'UI Mentorship' : 'Mentorship';
      return { course: course, start: event.getStartTime().getTime(), end: event.getEndTime().getTime() };
    });
}

// Compares each day's session times with what was there last time.
function checkCalendar() {
  const store = PropertiesService.getScriptProperties();
  const now = Date.now();
  const until = now + DAYS_AHEAD * 86400000;
  const dateOf = (ms) => Utilities.formatDate(new Date(ms), ZONE, 'yyyy-MM-dd');
  const list = sessions(now, until);
  if (!list) return;
  const found = {};
  list.forEach((session) => {
    const key = session.course + '|' + dateOf(session.start);
    (found[key] = found[key] || []).push([session.start, session.end]);
  });
  Object.keys(found).forEach((key) => found[key].sort((a, b) => a[0] - b[0]));

  const saved = JSON.parse(store.getProperty('calendar') || 'null');
  if (saved) {
    const changes = [];
    const keys = Object.keys(Object.assign({}, saved.slots, found));
    keys.sort((a, b) => a.split('|')[1].localeCompare(b.split('|')[1]));
    keys.forEach((key) => {
      // Days that were beyond the last look are new to us, not newly added.
      if (key.split('|')[1] >= dateOf(saved.until)) return;
      const before = (saved.slots[key] || []).filter((s) => s[0] > now);
      const after = found[key] || [];
      if (JSON.stringify(before) !== JSON.stringify(after)) changes.push({ course: key.split('|')[0], before: before, after: after });
    });
    if (changes.length) sendChanges(MENTEE, changes);
  }
  store.setProperty('calendar', JSON.stringify({ until: until, slots: found }));
}

// Arrives about an hour before the start: 55 minutes, plus up to EVERY_MINUTES.
function checkReminders() {
  const store = PropertiesService.getScriptProperties();
  const now = Date.now();
  // Forget reminders for sessions that have started.
  store.getKeys().forEach((key) => {
    if (key.indexOf('remind:') === 0 && Number(key.split(':')[1]) < now) store.deleteProperty(key);
  });
  (sessions(now, now + (55 + EVERY_MINUTES) * 60000) || []).forEach((session) => {
    const key = 'remind:' + session.start + ':' + session.course;
    // A moved session has a new start, so it is reminded again.
    if (session.start > now + (55 + EVERY_MINUTES) * 60000 || store.getProperty(key)) return;
    sendReminder(MENTEE, session);
    store.setProperty(key, 'sent');
  });
}

// Each file or folder in a "Things to do" folder is one list. Its Drive description holds the items.
function checkTodos() {
  const store = PropertiesService.getScriptProperties();
  findTasks(DriveApp.getFolderById(COURSE_FOLDER), 0, /^(things to do|ttd)$/i).forEach((task) => {
    const key = 'task:' + task.id;
    const state = store.getProperty(key);
    if (state === 'sent' || state === 'skipped') return;
    if (menteeCanOpen(task.item)) {
      sendTodo(MENTEE, task.name, task.item.getDescription() || '');
      store.setProperty(key, 'sent');
    } else if (state !== 'warned') {
      send(Session.getEffectiveUser().getEmail(), 'Share the list ' + task.name,
        'It is in Daybook, but ' + MENTEE + ' cannot open it yet. Share it and the email goes out by itself:\n\n' + task.item.getUrl());
      store.setProperty(key, 'warned');
    }
  });
}

// Each file or folder in an "Assignments" folder is one assignment.
function checkAssignments() {
  const store = PropertiesService.getScriptProperties();
  const first = !store.getProperty('tasksReady');
  findTasks(DriveApp.getFolderById(COURSE_FOLDER), 0, /^assignments?$/i).forEach((task) => {
    const key = 'task:' + task.id;
    const state = store.getProperty(key);
    if (state === 'sent' || state === 'skipped') return;
    // What was already there when this email was switched on is not announced.
    if (first) return store.setProperty(key, 'skipped');
    if (menteeCanOpen(task.item)) {
      sendAssignment(MENTEE, task.name);
      store.setProperty(key, 'sent');
    } else if (state !== 'warned') {
      send(Session.getEffectiveUser().getEmail(), 'Share the assignment ' + task.name,
        'It is in Daybook, but ' + MENTEE + ' cannot open it yet. Share it and the email goes out by itself:\n\n' + task.item.getUrl());
      store.setProperty(key, 'warned');
    }
  });
  if (first) store.setProperty('tasksReady', 'yes');
}

const all = (iterator) => {
  const items = [];
  while (iterator.hasNext()) items.push(iterator.next());
  return items;
};

function findTasks(folder, depth, wanted) {
  let tasks = [];
  all(folder.getFolders()).forEach((child) => {
    const name = child.getName();
    if (/^\s*🔒/.test(name) || DAY.test(name)) return;
    if (!wanted.test(name.replace(/^[^A-Za-z0-9]+/, '').trim())) {
      if (depth < 3) tasks = tasks.concat(findTasks(child, depth + 1, wanted));
      return;
    }
    all(child.getFolders()).concat(all(child.getFiles())).forEach((item) => {
      const title = item.getName();
      // Lock a draft to keep it quiet. Untitled and empty items wait until they are filled in.
      if (/^\s*🔒/.test(title) || /^untitled/i.test(title)) return;
      let target = item;
      const isFolder = !item.getMimeType;
      if (isFolder && !(item.getDescription && item.getDescription()) && !item.getFiles().hasNext() && !item.getFolders().hasNext()) return;
      if (!isFolder && item.getMimeType() === SHORTCUT) {
        try {
          target = item.getTargetMimeType() === FOLDER ? DriveApp.getFolderById(item.getTargetId()) : DriveApp.getFileById(item.getTargetId());
        } catch (error) {
          return;
        }
      }
      tasks.push({ id: item.getId(), name: title.replace(/\.(pptx?|pdf|docx?|key|md|txt|xlsx?)$/i, ''), item: target });
    });
  });
  return tasks;
}

function sendAssignment(to, name) {
  send(to, 'New assignment',
    'Hi,\n\nYou have a new assignment: ' + name + '.\n\n' + SITE + '#' + COURSE_FOLDER,
    template('Assignment', 'You have a new assignment', escapeHtml(name) + ' is waiting for you.', '', 'Open assignment'));
}

function sendTodo(to, name, description) {
  // "Title | more" reads as "Title: more" in the email.
  const items = description.split('\n').map((line) => line.replace(/^\s*•\s*/, '').replace(/\s*\|\s*/, ': ').trim()).filter(Boolean);
  const list = items.length ? '<ul style="text-align:left;margin:0 0 16px;padding-left:20px">' +
    items.map((item) => '<li style="margin-bottom:6px">' + escapeHtml(item) + '</li>').join('') + '</ul>' : '';
  send(to, 'Things to do',
    'Hi,\n\nHere is your things-to-do list, ' + name + ':\n\n' + items.map((item) => '• ' + item).join('\n') + '\n\n' + SITE + '#' + COURSE_FOLDER,
    template('To do', 'Your things to do', escapeHtml(name), list, 'Open Daybook'));
}

function sendReminder(to, session) {
  const time = Utilities.formatDate(new Date(session.start), ZONE, 'h:mm a') + ' IST';
  const line = session.course + ' starts at ' + time + '.';
  send(to, 'Your session starts soon',
    'Hi,\n\n' + line + '\n\nJoin from Daybook: ' + SITE + '#' + COURSE_FOLDER,
    template('In about an hour', 'Your session starts soon', line, '', 'Join from Daybook'));
}

function sendNotes(to, day) {
  const name = day.label + ' of ' + day.course + (day.title ? ', ' + day.title + ',' : '');
  const line = 'Notes from ' + name + ' are ready for you.';
  send(to, 'Your session notes are ready',
    'Hi,\n\n' + line + '\n\n' + SITE + '#' + COURSE_FOLDER,
    template(day.label.replace(/ (\d)$/, ' 0$1'), 'Your session notes are ready', escapeHtml(line), '', 'Open notes'));
}

// changes: [{ course, before: [[start, end]], after: [[start, end]] }]
function sendChanges(to, changes) {
  const date = (slot) => Utilities.formatDate(new Date(slot[0]), ZONE, 'EEE d MMM');
  const times = (slots) => slots.map((s) => Utilities.formatDate(new Date(s[0]), ZONE, 'h:mm a') + ' to ' + Utilities.formatDate(new Date(s[1]), ZONE, 'h:mm a')).join(' and ') + ' IST';
  const what = (c) => (!c.before.length ? 'added' : !c.after.length ? 'cancelled' : 'moved');
  const lines = changes.map((c) => c.course + ' ' + what(c) + ', ' + date((c.after.length ? c.after : c.before)[0]) + ': ' +
    (c.before.length ? times(c.before) : '') + (c.before.length && c.after.length ? '  →  ' : '') + (c.after.length ? times(c.after) : ''));
  const boxes = changes.map((c) =>
    '<div style="border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;margin:0 0 12px;text-align:left">' +
    '<div style="font-weight:600">' + c.course + ', ' + date((c.after.length ? c.after : c.before)[0]) + '</div>' +
    (c.before.length ? '<div style="color:#64748B;text-decoration:line-through">' + times(c.before) + '</div>' : '') +
    '<div style="font-weight:700;color:#2563EB;font-size:18px">' + (c.after.length ? times(c.after) : 'Cancelled') + '</div></div>').join('');
  const moved = changes.length === 1 && what(changes[0]) === 'moved';
  send(to, 'Your session timing has changed',
    'Hi,\n\nThere is a change to your sessions:\n\n' + lines.join('\n') + '\n\n' + SITE + '#' + COURSE_FOLDER,
    template(moved ? 'New time' : 'Schedule update', 'Your session time has changed',
      moved ? 'Here is the updated time for your next session.' : 'Here is what changed in your sessions.', boxes, 'View schedule'));
}

const escapeHtml = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function sendBonus(to, day, deck) {
  const where = [day.course, day.label, day.date].filter(Boolean).join(' · ');
  const link = SITE + '#' + COURSE_FOLDER;
  const font = 'font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif';
  send(to, 'You have a Bonus Deck from Akshay',
    'Hi,\n\nYou have a Bonus Deck from Akshay: ' + deck + ' (' + where + ').\n\n' + link,
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFFFFF"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#2563EB;border-radius:22px;' + font + ';color:#FFFFFF">' +
    '<tr><td style="padding:24px 24px 0;font:bold 11px Menlo,Consolas,monospace;color:#FFFFFF">FROM AKSHAY</td></tr>' +
    '<tr><td style="padding:14px 24px 0;font-size:58px;font-weight:900;line-height:.95;letter-spacing:-2px">BONUS<br>DECK.</td></tr>' +
    '<tr><td align="center" style="padding:4px 24px 0;line-height:0"><img src="' + SITE + 'email-bonus.png" width="320" height="213" alt="A gift box with a deck inside" style="max-width:100%;height:auto"></td></tr>' +
    '<tr><td style="padding:0 24px 24px">' +
    '<div style="background:#FFFFFF;color:#0F1D4D;border-radius:14px;padding:18px"><div style="font-size:13px;color:#64748B">You have a Bonus Deck from Akshay</div>' +
    '<div style="font-size:20px;font-weight:800;line-height:1.25;margin-top:6px">' + escapeHtml(deck) + '</div>' +
    '<div style="font-size:13px;color:#64748B;margin-top:6px">' + escapeHtml(where) + '</div></div>' +
    '<a href="' + link + '" style="display:block;background:#0F1D4D;color:#FFFFFF;text-decoration:none;text-align:center;font-weight:700;font-size:15px;padding:15px;border-radius:14px;margin-top:12px">Open it →</a>' +
    '</td></tr></table>' +
    '<div style="margin-top:16px;' + font + ';color:#0F1D4D;font-weight:700;font-size:19px"><img src="' + SITE + 'email-logo.png" width="28" height="21" alt="" style="vertical-align:-3px;margin-right:8px">Daybook</div>' +
    '<div style="' + font + ';color:#64748B;font-size:13px;line-height:1.6">A little better, every day.<br>Daybook by Akshay Ashokan Pothan</div>' +
    '</td></tr></table>');
}

// Tables and inline styles, because mail apps ignore most other layout. The images live on the site.
function template(tag, heading, line, extra, button) {
  const font = 'font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#0F1D4D';
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFF"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;' + font + '">' +
    '<tr><td align="center" style="background:#DBEAFE;border-radius:15px 15px 0 0;padding:16px 0 0;line-height:0"><img src="' + SITE + 'email-kid.png" width="196" height="147" alt=""></td></tr>' +
    '<tr><td align="center" style="padding:22px 24px 24px;font-size:16px;line-height:1.55">' +
    '<span style="display:inline-block;background:#DBEAFE;color:#1D4ED8;font:bold 12px/1 Menlo,Consolas,monospace;padding:7px 10px;border-radius:8px">' + tag + '</span>' +
    '<h1 style="font-size:22px;line-height:1.25;margin:14px 0 8px">' + heading + '</h1><p style="margin:0 0 16px">' + line + '</p>' + extra +
    '<a href="' + SITE + '#' + COURSE_FOLDER + '" style="display:block;background:#2563EB;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:13px 24px;border-radius:12px">' + button + '</a>' +
    '</td></tr></table>' +
    '<div style="margin-top:16px;' + font + ';font-weight:700;font-size:19px"><img src="' + SITE + 'email-logo.png" width="28" height="21" alt="" style="vertical-align:-3px;margin-right:8px">Daybook</div>' +
    '<div style="font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#64748B;font-size:13px;line-height:1.6">A little better, every day.<br>Daybook by Akshay Ashokan Pothan</div>' +
    '</td></tr></table>';
}

// Mail of one kind has one subject, and points at the same made-up first message, so it lands in one thread.
function send(to, subject, text, html) {
  const thread = '<daybook.' + subject.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '@mail.akshayashokanpothan.com>';
  const key = PropertiesService.getScriptProperties().getProperty('RESEND_API_KEY');
  if (!key) throw new Error('Add RESEND_API_KEY under Project Settings > Script properties.');
  const response = UrlFetchApp.fetch('https://api.resend.com/emails', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify({ from: FROM, to: [to], cc: to === MENTEE ? [Session.getEffectiveUser().getEmail()] : undefined, reply_to: Session.getEffectiveUser().getEmail(), subject: subject, headers: { References: thread }, text: text + '\n\nDaybook by Akshay Ashokan Pothan', html: html }),
    muteHttpExceptions: true,
  });
  if (response.getResponseCode() >= 300) throw new Error('Resend said: ' + response.getContentText());
}

function menteeCanOpen(file) {
  try {
    const link = file.getSharingAccess();
    if (link === DriveApp.Access.ANYONE || link === DriveApp.Access.ANYONE_WITH_LINK) return true;
    return file.getAccess(MENTEE) !== DriveApp.Permission.NONE;
  } catch (error) {
    return false;
  }
}

const findNotes = () => findFiles(isNotes);

// Every day with a wanted file: [{ key, course, label, date, title, files }]
function findFiles(wanted) {
  const days = {};
  walk(DriveApp.getFolderById(COURSE_FOLDER), null, null, 0, days, wanted);
  return Object.keys(days).map((key) => days[key]);
}

function walk(folder, course, day, depth, days, wanted) {
  if (depth > 4) return;
  const items = [];
  const folders = folder.getFolders();
  while (folders.hasNext()) items.push(folders.next());
  const files = folder.getFiles();
  while (files.hasNext()) items.push(files.next());

  items.forEach((item) => {
    const name = item.getName();
    const bare = name.replace(/^[^A-Za-z0-9]+/, '').trim();
    if (/^\s*🔒/.test(name) || /^(assignments?|things to do|ttd)$/i.test(bare)) return;
    let target = item;
    let type = item.getMimeType ? item.getMimeType() : FOLDER;
    if (type === SHORTCUT) {
      type = item.getTargetMimeType();
      try {
        target = type === FOLDER ? DriveApp.getFolderById(item.getTargetId()) : DriveApp.getFileById(item.getTargetId());
      } catch (error) {
        return;
      }
    }
    const match = name.match(DAY);
    const here = day || (match && {
      n: match[1],
      course: course || 'Mentorship',
      // "Day 4 (24th Dec) - Personas" -> "Personas"
      title: type === FOLDER ? name.slice(match.index + match[0].length).replace(/\([^)]*\)/, '').replace(/^[\s:.,_–—-]+|[\s:_–—-]+$/g, '') : '',
      folder: folder.getId(),
      date: (name.match(/\(([^)]*)\)/) || [])[1] || '',
    });
    if (type === FOLDER) {
      const track = !here && /\bUX\b/i.test(name) ? 'UX Mentorship' : !here && /\bUI\b/i.test(name) ? 'UI Mentorship' : course;
      walk(target, track, here || null, depth + 1, days, wanted);
    } else if (here && wanted(name, type, item)) {
      const key = 'day:' + here.folder + ':' + here.n;
      days[key] = days[key] || { key: key, course: here.course, label: 'Day ' + here.n, date: here.date, title: here.title, files: [] };
      days[key].files.push(target);
    }
  });
}

function isNotes(name, type) {
  if (BONUS.test(name)) return false;
  if (/^(video|audio)\/|presentation|powerpoint/.test(type) || /\.(pptx?|key)$/i.test(name)) return false;
  if (type === 'application/pdf') return /\b(notes?|transcript|summary)\b/i.test(name);
  return /document|msword|^text\//.test(type);
}
