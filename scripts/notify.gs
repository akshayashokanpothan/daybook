// Emails the mentee through Resend when a day's notes appear in the course folder, and when an upcoming
// session is moved, cancelled or added in the mentor's calendar.
// Runs in the mentor's own Google account (script.google.com). Run setup() once; see README.
// The Resend key goes in Project Settings > Script properties as RESEND_API_KEY, never in this file.
const COURSE_FOLDER = 'PASTE_THE_COURSE_FOLDER_ID';
const MENTEE = 'PASTE_THE_MENTEE_EMAIL';
const SITE = 'https://daybook.akshayashokanpothan.com/';
const FROM = 'Daybook by Akshay Ashokan Pothan <daybook@mail.akshayashokanpothan.com>'; // the domain must be verified in Resend
const ZONE = 'Asia/Kolkata';
const DAYS_AHEAD = 14;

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
  ScriptApp.newTrigger('check').timeBased().everyMinutes(15).create();
  if (!store.getProperty('calendar')) checkCalendar();
  send(Session.getEffectiveUser().getEmail(), 'Daybook emails are on',
    'From now on, ' + MENTEE + ' gets an email when notes are added or a session time changes.');
}

// Sends one example to you, not to the mentee.
function sendTest() {
  const me = Session.getEffectiveUser().getEmail();
  sendNotes(me, { course: 'UX Mentorship', label: 'Day 1', title: '' });
  const tomorrow = Utilities.formatDate(new Date(Date.now() + 86400000), ZONE, 'yyyy-MM-dd');
  const at = (hour) => [hour, hour + 1].map((h) => Date.parse(tomorrow + 'T' + h + ':30:00+05:30'));
  sendChanges(me, [{ course: 'UX Mentorship', before: [at(19)], after: [at(20)] }]);
}

// The trigger runs this. One check failing must not stop the other.
function check() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  const errors = [];
  try {
    [checkNotes, checkCalendar].forEach((job) => {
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

// Compares each day's session times with what was there last time.
function checkCalendar() {
  const store = PropertiesService.getScriptProperties();
  const pair = (name) => ((name.match(/\[[^\]]+\]/) || [''])[0]).toLowerCase().replace(/\s+/g, ' ');
  const who = pair(DriveApp.getFolderById(COURSE_FOLDER).getName());
  if (!who) return;
  const now = Date.now();
  const until = now + DAYS_AHEAD * 86400000;
  const dateOf = (ms) => Utilities.formatDate(new Date(ms), ZONE, 'yyyy-MM-dd');
  const found = {};
  CalendarApp.getDefaultCalendar().getEvents(new Date(now), new Date(until)).forEach((event) => {
    const title = event.getTitle();
    const start = event.getStartTime().getTime();
    if (event.isAllDayEvent() || start <= now || pair(title) !== who) return;
    const course = /\bUX\b/i.test(title) ? 'UX Mentorship' : /\bUI\b/i.test(title) ? 'UI Mentorship' : 'Mentorship';
    const key = course + '|' + dateOf(start);
    (found[key] = found[key] || []).push([start, event.getEndTime().getTime()]);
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

function sendNotes(to, day) {
  const name = day.label + ' of ' + day.course + (day.title ? ', ' + day.title + ',' : '');
  const line = 'Notes from ' + name + ' are ready for you.';
  send(to, 'Your session notes are ready: ' + day.label + ', ' + day.course,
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

function send(to, subject, text, html) {
  const key = PropertiesService.getScriptProperties().getProperty('RESEND_API_KEY');
  if (!key) throw new Error('Add RESEND_API_KEY under Project Settings > Script properties.');
  const response = UrlFetchApp.fetch('https://api.resend.com/emails', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify({ from: FROM, to: [to], cc: to === MENTEE ? [Session.getEffectiveUser().getEmail()] : undefined, reply_to: Session.getEffectiveUser().getEmail(), subject: subject, text: text + '\n\nDaybook by Akshay Ashokan Pothan', html: html }),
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

// Every day that has notes: [{ key, course, label, title, files }]
function findNotes() {
  const days = {};
  walk(DriveApp.getFolderById(COURSE_FOLDER), null, null, 0, days);
  return Object.keys(days).map((key) => days[key]);
}

function walk(folder, course, day, depth, days) {
  if (depth > 4) return;
  const items = [];
  const folders = folder.getFolders();
  while (folders.hasNext()) items.push(folders.next());
  const files = folder.getFiles();
  while (files.hasNext()) items.push(files.next());

  items.forEach((item) => {
    const name = item.getName();
    const bare = name.replace(/^[^A-Za-z0-9]+/, '').trim();
    if (/^\s*🔒/.test(name) || /^assignments?$/i.test(bare)) return;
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
    });
    if (type === FOLDER) {
      const track = !here && /\bUX\b/i.test(name) ? 'UX Mentorship' : !here && /\bUI\b/i.test(name) ? 'UI Mentorship' : course;
      walk(target, track, here || null, depth + 1, days);
    } else if (here && isNotes(name, type)) {
      const key = 'day:' + here.folder + ':' + here.n;
      days[key] = days[key] || { key: key, course: here.course, label: 'Day ' + here.n, title: here.title, files: [] };
      days[key].files.push(target);
    }
  });
}

function isNotes(name, type) {
  if (/^(video|audio)\/|presentation|powerpoint/.test(type) || /\.(pptx?|key)$/i.test(name)) return false;
  if (type === 'application/pdf') return /\b(notes?|transcript|summary)\b/i.test(name);
  return /document|msword|^text\//.test(type);
}
