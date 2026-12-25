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
    const time = (ms) => Utilities.formatDate(new Date(ms), ZONE, 'h:mm a');
    const when = (slots) => slots.map((s) => Utilities.formatDate(new Date(s[0]), ZONE, 'EEE d MMM') + ', ' + time(s[0]) + ' to ' + time(s[1])).join(' and ');
    const changes = [];
    const keys = Object.keys(Object.assign({}, saved.slots, found));
    keys.sort((a, b) => a.split('|')[1].localeCompare(b.split('|')[1]));
    keys.forEach((key) => {
      const course = key.split('|')[0];
      // Days that were beyond the last look are new to us, not newly added.
      if (key.split('|')[1] >= dateOf(saved.until)) return;
      const before = (saved.slots[key] || []).filter((s) => s[0] > now);
      const after = found[key] || [];
      if (JSON.stringify(before) === JSON.stringify(after)) return;
      if (!before.length) changes.push(course + ' added: ' + when(after));
      else if (!after.length) changes.push(course + ' cancelled: ' + when(before));
      else changes.push(course + ' moved: ' + when(before) + '  →  ' + when(after));
    });
    if (changes.length) {
      send(MENTEE, 'Your session timing has changed',
        'Hi,\n\nThere is a change to your sessions (India time):\n\n' + changes.join('\n') + '\n\n' + SITE + '#' + COURSE_FOLDER);
    }
  }
  store.setProperty('calendar', JSON.stringify({ until: until, slots: found }));
}

function sendNotes(to, day) {
  const name = day.label + ' ' + (day.title ? day.title + ' (' + day.course + ')' : day.course);
  send(to, 'Your session notes are ready: ' + day.label + ', ' + day.course,
    'Hi,\n\nYour session notes are ready to access for ' + name + '.\n\n' + SITE + '#' + COURSE_FOLDER);
}

function send(to, subject, text) {
  const key = PropertiesService.getScriptProperties().getProperty('RESEND_API_KEY');
  if (!key) throw new Error('Add RESEND_API_KEY under Project Settings > Script properties.');
  const response = UrlFetchApp.fetch('https://api.resend.com/emails', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify({ from: FROM, to: [to], cc: to === MENTEE ? [Session.getEffectiveUser().getEmail()] : undefined, reply_to: Session.getEffectiveUser().getEmail(), subject: subject, text: text + '\n\nDaybook by Akshay Ashokan Pothan' }),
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
