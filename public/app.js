// Routes live in the hash:  #folder  or  #folder/track
import COURSES from './courses.js';
import { showSplash, splashSeen, hideSplash } from './splash.js';

const SAMPLE = 'sample';

// Once someone has signed in to the new Daybook, this address takes them straight there.
if (localStorage.getItem('v2')) location.replace(`/v2/${location.hash}`);

// Until then, offer the switch. Nothing shows when sign-in is off or the phone is offline.
async function offerNew() {
  if (localStorage.getItem('v2') || sessionStorage.getItem('later')) return;
  const state = await fetch('/api/auth').then((res) => res.json()).catch(() => ({}));
  if (!state.clientId) return;
  const box = document.createElement('dialog');
  box.className = 'switch';
  box.setAttribute('aria-labelledby', 'switch-title');
  box.innerHTML = `<p class="kick">New</p><h2 id="switch-title">Daybook has a new look</h2>
    <p>Sign in with Google to keep your progress on any device and see Akshay's feedback.</p>
    <a class="btn primary" href="/v2/">Switch to the new Daybook</a><button class="btn" type="button">Not now</button>`;
  box.querySelector('button').addEventListener('click', () => box.close());
  box.addEventListener('close', () => { sessionStorage.setItem('later', '1'); box.remove(); });
  document.body.append(box);
  box.showModal();
}

const $ = (id) => document.getElementById(id);
const main = $('main');
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (...parts) => `#${parts.map(encodeURIComponent).join('/')}`;
const readHash = () => location.hash.slice(1).split('/').map((part) => { try { return decodeURIComponent(part); } catch { return ''; } });
// Anything after # that cannot be a folder is ignored, so a stray address still opens the course.
const asFolder = (part) => (part === SAMPLE || part === 'setup' || /^[\w-]{10,100}$/.test(part) ? part : '');
const store = {
  get: (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set: (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
};

// Icons from Lucide (ISC licence), the set Trace uses.
const svg = (paths) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const OUT = svg('<path d="M7 7h10v10" /><path d="M7 17 17 7" />');
const VIDEO = svg('<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" /><rect x="2" y="6" width="14" height="12" rx="2" />');
const DECK = svg('<path d="M2 3h20" /><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3" /><path d="m7 21 5-5 5 5" />');
const NOTES = svg('<path d="M2 6h4" /><path d="M2 10h4" /><path d="M2 14h4" /><path d="M2 18h4" /><rect width="16" height="20" x="4" y="2" rx="2" /><path d="M9.5 8h5" /><path d="M9.5 12H16" /><path d="M9.5 16H14" />');
const SEND = svg('<path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" />');
const NEW_TAB = '<span class="sr"> (opens in a new tab)</span>';
const HERO = `<div class="hero"><p class="kick">1:1 design mentorship</p><h1>Your learning, day by day.</h1>
  <p>A focused space for your one-on-one product design mentorship. Follow each session, access notes and slide decks, and revisit anytime.</p></div>`;

const doneKey = (courseId) => `done:${courseId}`;
const doneSet = (courseId) => new Set(store.get(doneKey(courseId), []));

// The planned title and length when the folder is a known course, else what Drive says.
function describe(track) {
  const plan = COURSES.find((c) => c.match.test(track.name));
  const last = Math.max(...track.days.map((day) => day.to ?? day.n));
  return {
    title: plan?.title ?? track.name.replace(/^[^\p{L}\p{N}]+/u, ''),
    days: Math.max(plan?.days ?? 0, last),
    last,
    summary: plan?.summary ?? '',
  };
}

function driveUrl({ id, mime }) {
  const app = { document: 'document', presentation: 'presentation', spreadsheet: 'spreadsheets' }[mime.split('google-apps.')[1]];
  return app ? `https://docs.google.com/${app}/d/${encodeURIComponent(id)}/edit` : `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
}

const openAttrs = (file) => (course.id === SAMPLE
  ? `href="${link(SAMPLE)}" data-sample`
  : `href="${driveUrl(file)}" target="_blank" rel="noopener"`) + ` title="${esc(file.fullName)}"`;

// "Today, 7:30 PM" in the viewer's own time zone.
function when(start, end) {
  const from = new Date(start);
  const days = Math.round((new Date(from).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
  const time = from.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  const day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : from.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return from <= Date.now() && Date.now() < new Date(end) ? 'Happening now' : `${day}, ${time}`;
}

// The saved copy can be hours old, so drop sessions that have ended since.
const comingUp = () => (course?.upcoming ?? []).filter((s) => Date.parse(s.end) > Date.now()).slice(0, 2);

// The navbar's round shortcut into the next session's call.
function markJoin() {
  const next = comingUp()[0];
  const button = $('join');
  button.hidden = !next?.meet;
  if (button.hidden) return;
  button.href = next.meet;
  button.title = `${next.course}, ${when(next.start, next.end)}`;
  $('join-for').textContent = ` for ${button.title} (opens in a new tab)`;
}
document.addEventListener('visibilitychange', markJoin);

function upcomingHtml() {
  const next = comingUp();
  if (!next.length) return '';
  // Only the next session gets a button. It turns primary shortly before the start.
  const [{ start, meet, course: name }] = next;
  const soon = Date.parse(start) - Date.now() < 10 * 60_000;
  const join = meet ? `<a class="btn${soon ? ' primary' : ''}" href="${esc(meet)}" target="_blank" rel="noopener">${VIDEO}Join now<span class="sr"> for ${esc(name)}</span>${NEW_TAB}</a>` : '';
  return `<section class="card upcoming" aria-labelledby="upcoming-title">
    <h2 id="upcoming-title">Coming up</h2>
    <ul>${next.map((s) => `<li><time datetime="${esc(s.start)}">${esc(when(s.start, s.end))}</time><span>${esc(s.course)}</span></li>`).join('')}</ul>${join}
  </section>`;
}

// The description's lines, with "•" lines shown as a list.
const linesHtml = (text) => (text ? text.split('\n').map((line) => `<p${/^\s*•/.test(line) ? ' class="bullet"' : ''}>${esc(line.replace(/^\s*•\s*/, '').replace(/\s*\|\s*/, ': '))}</p>`).join('') : '');

function todosHtml(limit) {
  const list = (course.todos ?? []).slice(0, limit);
  if (!list.length) return '';
  return `<h2 class="section" id="todos-title">${limit ? 'Latest to do' : 'Things to do'}</h2>
    <ul class="card resources assigned" aria-labelledby="todos-title">${list.map(({ name, description, files }) => {
    // The "Things to do" document repeats the lines shown here, so it gets no link of its own.
    const extra = description ? files.filter((f) => !/^things to do\b/i.test(f.name)) : files;
    return `<li class="task"><h3>${esc(name)}</h3>${linesHtml(description)}${extra.map((f) => `<a ${openAttrs(f)}>${esc(f.name)}${NEW_TAB}${OUT}</a>`).join('')}</li>`;
  }).join('')}</ul>${limit && course.todos.length > limit ? '<p class="all"><a href="#todo">See all things to do</a></p>' : ''}`;
}

const subKey = (courseId) => `sub:${courseId}`;
const stepSet = (courseId) => new Set(store.get(`steps:${courseId}`, []));
const stamp = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/^(\w+),/, '$1');

function countdownHtml(due) {
  const left = Math.max(0, Math.floor((Date.parse(due) - Date.now()) / 60_000));
  if (!left) return '<p class="over">The deadline has passed.</p>';
  const parts = [[Math.floor(left / 1440), 'day'], [Math.floor(left / 60) % 24, 'hour'], [left % 60, 'min']];
  return parts.map(([n, unit], i) => `<b>${i ? String(n).padStart(2, '0') : n}<small>${unit}${n === 1 ? '' : 's'}</small></b>`).join('');
}
setInterval(() => main.querySelectorAll('[data-due]').forEach((el) => (el.innerHTML = countdownHtml(el.dataset.due))), 15_000);

function handInHtml({ id }, ready, sent) {
  const form = `<form class="handin" data-handin="${esc(id)}" novalidate hidden>
      <label for="url-${esc(id)}">Link to your work</label>
      <input id="url-${esc(id)}" type="url" inputmode="url" autocomplete="off" placeholder="https://www.figma.com/…" aria-describedby="err-${esc(id)}">
      <p class="err" id="err-${esc(id)}" role="alert"></p>
      <button class="btn primary">${SEND}Send to Akshay</button></form>`;
  if (!sent) return `<button class="btn wide${ready ? ' primary' : ''}" type="button" data-open="${esc(id)}">${SEND}Submit work</button>${form}`;
  return `<div class="sent"><p><strong>Sent to Akshay</strong> ${esc(stamp(sent.at))}</p><a href="${esc(sent.url)}" target="_blank" rel="noopener">${esc(sent.url)}${NEW_TAB}</a></div>
    <button class="btn wide" type="button" data-open="${esc(id)}">Send a new link</button>${form}`;
}

function assignmentHtml(task) {
  const { id, number = 1, name, due, steps = [], notes = [], files } = task;
  const brief = files.find((f) => /pdf|document/.test(f.mime)) ?? files[0];
  const others = files.filter((f) => f !== brief);
  const ticked = stepSet(course.id);
  const count = steps.filter((s) => ticked.has(`${id}/${s.title}`)).length;
  const sent = store.get(subKey(course.id), {})[id];
  return `<section class="task-head" aria-labelledby="task-${esc(id)}">
    <div class="line"><p>Assignment ${String(number).padStart(2, '0')}</p>${brief ? `<a class="btn" ${openAttrs(brief)}>${NOTES}Brief${NEW_TAB}</a>` : ''}</div>
    <h3 id="task-${esc(id)}">${esc(name)}</h3>${due ? `<p>Due ${esc(stamp(due))}</p>${sent ? '' : `<div class="count" data-due="${esc(due)}">${countdownHtml(due)}</div>`}` : ''}
  </section>
  <div class="card task-body" data-task="${esc(id)}">
    ${notes.map((line) => `<p class="note">${esc(line)}</p>`).join('')}
    ${steps.length ? `<div class="progress"><span>${count} of ${steps.length} done</span><i style="--done:${(count / steps.length) * 100}%" aria-hidden="true"></i></div>
    <ul class="steps">${steps.map((s) => `<li><label><input type="checkbox" data-step="${esc(`${id}/${s.title}`)}"${ticked.has(`${id}/${s.title}`) ? ' checked' : ''}><span><b>${esc(s.title)}</b>${s.note ? `<small>${esc(s.note)}</small>` : ''}</span></label></li>`).join('')}</ul>` : ''}
    ${others.map((f) => `<a class="extra" ${openAttrs(f)}>${esc(f.name)}${NEW_TAB}${OUT}</a>`).join('')}
    ${handInHtml(task, steps.length > 0 && count === steps.length, sent)}
  </div>`;
}

// Colour, icon and word together, so status never rests on colour alone.
const STATUS = { done: ['Submitted', '✓'], late: ['Overdue', '!'], soon: ['Due soon', '◷'], open: ['Open', '•'] };
const SOON = 48 * 60 * 60_000;

function statusOf({ id, due }) {
  if (store.get(subKey(course.id), {})[id]) return 'done';
  const left = due ? Date.parse(due) - Date.now() : Infinity;
  return left <= 0 ? 'late' : left < SOON ? 'soon' : 'open';
}

let pickedTask; // The assignment chosen in the stepper.

// Without a choice: the next one due that is not sent yet, else the newest unsent, else the newest.
function defaultTask(list) {
  const unsent = list.filter((t) => statusOf(t) !== 'done');
  const next = unsent.filter((t) => t.due && Date.parse(t.due) > Date.now()).sort((a, b) => Date.parse(a.due) - Date.parse(b.due))[0];
  return next ?? unsent.at(-1) ?? list.at(-1);
}

const MIN_STEPS = 4;
const pad = (n) => String(n).padStart(2, '0');

// Numbers with no assignment yet stay greyed out; tapping one only says so.
function lockedHtml(number) {
  return `<button type="button" class="none" data-locked="${pad(number)}" aria-disabled="true">
    <i>${pad(number)}</i><span>Not yet</span><span class="sr">, assignment ${pad(number)} is not assigned</span></button>`;
}

function stepperHtml(list, selected) {
  const last = list.at(-1)?.number ?? 0;
  const locked = Array.from({ length: Math.max(0, MIN_STEPS - list.length) }, (_, i) => lockedHtml(last + i + 1)).join('');
  return `<nav class="stepper" aria-label="Choose an assignment">${list.map((task) => {
    const state = statusOf(task);
    const [word, icon] = STATUS[state];
    const number = String(task.number).padStart(2, '0');
    return `<button type="button" class="${state}" data-pick="${esc(task.id)}" aria-pressed="${task === selected}" title="${esc(task.name)}">
      <i>${number}<em aria-hidden="true">${icon}</em></i><span>${word}</span><span class="sr">, assignment ${number}: ${esc(task.name)}</span></button>`;
  }).join('')}${locked}</nav>`;
}

function assignmentsHtml() {
  // Numbered left to right in the order they were given.
  const list = [...(course.assignments ?? [])].sort((a, b) => a.number - b.number);
  if (!list.length) {
    return `<h2 class="section">Assignments</h2>${stepperHtml(list)}<section class="card nothing">
      <img src="assignments.svg" alt="" width="160" height="120"><div><p>Nothing assigned by Akshay yet.</p></div></section>`;
  }
  const selected = list.find((t) => t.id === pickedTask) ?? defaultTask(list);
  pickedTask = selected.id;
  return `<h2 class="section">Assignments</h2>${stepperHtml(list, selected)}${assignmentHtml(selected)}`;
}

// A long row scrolls sideways; keep the chosen number in view.
function showPicked() {
  const row = main.querySelector('.stepper');
  const dot = row?.querySelector('[aria-pressed="true"]');
  if (dot) row.scrollLeft = dot.offsetLeft - (row.clientWidth - dot.offsetWidth) / 2;
}

async function handIn(form) {
  const id = form.dataset.handin;
  const input = form.querySelector('input');
  const error = form.querySelector('.err');
  const url = input.value.trim();
  const fail = (text) => { input.setAttribute('aria-invalid', 'true'); error.textContent = text; };
  if (!/^https:\/\/[^\s/]+\.[^\s]+$/i.test(url)) return fail('Paste the full link, starting with https://');
  if (course.id === SAMPLE) return toast('This is a sample. Nothing is sent.');
  input.removeAttribute('aria-invalid');
  error.textContent = '';
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const res = await fetch('/api/submit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ folder: course.id, id, url }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
    store.set(subKey(course.id), { ...store.get(subKey(course.id), {}), [id]: { url, at: new Date().toISOString() } });
    toast('Sent to Akshay.');
    renderHome('assignments');
  } catch {
    button.disabled = false;
    fail('That did not send. Try again, or share the link with Akshay directly.');
  }
}

let shownTrack; // Sessions keeps the course you were last reading.
const PAGES = { todo: 'To do', assignments: 'Assignments', sessions: 'Sessions' };

// Home is the dashboard; the other three tabs are pages of their own.
function renderHome(page, trackId) {
  const track = course.tracks.find((t) => t.id === (trackId ?? shownTrack)) ?? course.tracks[0];
  shownTrack = track?.id;
  document.title = PAGES[page] ? `${PAGES[page]} | Daybook` : 'Daybook';
  const extras = !course.extras.length ? '' : `<h2 class="section">More resources</h2>
    <ul class="card resources">${course.extras.map((f) => `<li><a ${openAttrs(f)}>${esc(f.name)}${NEW_TAB}${OUT}</a></li>`).join('')}</ul>`;
  const none = '<p class="next">No sessions yet. Folders named “Day 1”, “Day 2” and so on will show up here.</p>';

  if (page === 'todo') {
    main.innerHTML = todosHtml() || `<h2 class="section" id="todos-title">Things to do</h2>
      <section class="card nothing"><img src="assignments.svg" alt="" width="160" height="120"><div><p>Nothing to do yet.</p></div></section>`;
  } else if (page === 'assignments') {
    main.innerHTML = assignmentsHtml();
    showPicked();
  } else if (page === 'sessions') {
    const cards = `<nav class="courses" aria-label="Courses">${course.tracks.map((t) => {
      const { title, days, summary } = describe(t);
      return `<a class="card course" href="${link(course.id, t.id)}"${t === track ? ' aria-current="true"' : ''}>
        <div><h2>${esc(title)}</h2>${summary ? `<p>${esc(summary)}</p>` : ''}</div><strong>${t === track ? 'Viewing, ' : ''}${days} ${days === 1 ? 'day' : 'days'}</strong></a>`;
    }).join('')}</nav>`;
    main.innerHTML = `<h2 class="section">Sessions</h2>${track ? cards + trackHtml(track) : none}${extras}`;
  } else {
    const newest = course.todos?.length ? todosHtml(1) : '';
    main.innerHTML = HERO + (track ? upcomingHtml() + latestHtml(track) : none) + newest;
  }
  $('tabs').hidden = false;
  $('tabs').querySelectorAll('nav a').forEach((a) => (a.dataset.page === (page || 'home') ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
}

function trackHtml(track) {
  const { title, days, last } = describe(track);
  const done = doneSet(course.id);
  const count = track.days.filter((day) => done.has(`${track.id}/${day.key}`)).length;
  const latest = track.days.findLast((day) => day.files.length) ?? track.days.at(-1);
  const rest = last >= days ? '' : last + 1 === days ? `Day ${days} is coming soon.` : `Days ${last + 1} to ${days} are coming soon.`;

  return `<div class="course-head" id="sessions" tabindex="-1"><div><h2>${esc(title)}</h2>
      <div class="progress"><span id="count">${count} of ${days} completed</span><i id="bar" style="--done:${(count / days) * 100}%" data-days="${days}" aria-hidden="true"></i></div></div>
      ${track.days.length > 1 ? `<a class="btn" href="#" data-jump="day-${latest.key}">Go to Day ${latest.n}</a>` : ''}</div>
    <ol class="sessions">${track.days.map((day) => sessionHtml(track, day, done)).join('')}${rest ? `<li class="next">${rest}</li>` : ''}</ol>`;
}

function dayLabel(day) {
  const pad = (n) => String(n).padStart(2, '0');
  return `Day ${pad(day.n)}${day.to ? `-${pad(day.to)}` : ''}`;
}

const dayTitle = (day) => day.title || (day.date ? `Session on ${day.date}` : `Session ${day.n}`);

// Two buttons open the day's notes and deck. With several decks, the one named after a day wins.
function sortFiles(day) {
  const first = (kind) => {
    const files = day.files.filter((f) => f.kind === kind);
    return files.find((f) => !f.group && /\bday\b/i.test(f.name)) ?? files.find((f) => !f.group) ?? files[0];
  };
  const notes = first('notes');
  const slides = first('slides');
  return { notes, slides, others: day.files.filter((f) => f !== notes && f !== slides) };
}

const action = (file, icon, text, label, style = '') => (file
  ? `<a class="btn ${style}" ${openAttrs(file)}>${icon}${text}<span class="sr"> for ${label}</span>${NEW_TAB}</a>`
  : `<span class="btn soon">${text} coming soon</span>`);

// "25th Dec" or "Dec 25" as a timestamp. Folders rarely say the year, so take the one closest to today.
export function parseDate(text, now = Date.now()) {
  const day = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/i)?.[1];
  const month = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(text.match(/[a-z]{3,}/i)?.[0].slice(0, 3).toLowerCase() ?? '?');
  if (!day || month < 0 || month % 3) return null;
  const year = new Date(now).getFullYear();
  return [year - 1, year, year + 1]
    .map((y) => new Date(y, month / 3, Number(day)).getTime())
    .sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
}

// Every session on the newest date that has files, across all courses. Days prepared ahead do not count yet.
function findLatest(fallback) {
  const dated = course.tracks
    .flatMap((track) => track.days.map((day) => ({ track, day, time: parseDate(day.date) })))
    .filter(({ day, time }) => day.files.length && time !== null && time <= Date.now());
  if (dated.length) {
    const newest = Math.max(...dated.map((s) => s.time));
    return dated.filter((s) => s.time === newest);
  }
  const day = fallback?.days.findLast((d) => d.files.length);
  return day ? [{ track: fallback, day }] : [];
}

function latestHtml(selected) {
  const sessions = findLatest(selected);
  return sessions.map(({ track, day }, i) => {
    const label = dayLabel(day);
    const { notes, slides } = sortFiles(day);
    const detail = [day.title && day.date, day.description].filter(Boolean).map(esc).join(' · ');
    const id = `latest-title-${i}`;
    return `<section class="card latest" aria-labelledby="${id}">
    <div class="info">${i ? '' : `<p class="kicker">Latest ${sessions.length > 1 ? 'sessions' : 'session'}</p>`}
      <h2 id="${id}">${esc(dayTitle(day))}</h2>
      <p class="meta"><span class="day">${label}</span>${esc(describe(track).title)}</p>${detail ? `<p>${detail}</p>` : ''}</div>
    <div class="row">${action(slides, DECK, 'Slide deck', label, 'primary')}${action(notes, NOTES, 'Notes', label)}</div>
  </section>`;
  }).join('');
}

function sessionHtml(track, day, done) {
  const key = `${track.id}/${day.key}`;
  const label = dayLabel(day);
  const { notes, slides, others } = sortFiles(day);
  const detail = [day.title && day.date, day.description].filter(Boolean).map(esc).join(' · ');

  return `<li class="card session" id="day-${day.key}" tabindex="-1">
    <span class="day">${label}</span>
    <div class="info"><h3>${esc(dayTitle(day))}</h3>${detail ? `<p>${detail}</p>` : ''}
      ${others.length ? `<div class="more">${others.map((f) => `<a ${openAttrs(f)}>${esc(f.name)}${NEW_TAB}</a>`).join('')}</div>` : ''}</div>
    <div class="row">${action(slides, DECK, 'Slide deck', label, 'primary')}${action(notes, NOTES, 'Notes', label)}</div>
    <label class="check"><input type="checkbox" data-done="${esc(key)}"${done.has(key) ? ' checked' : ''}>Completed<span class="sr">, ${label}</span></label>
  </li>`;
}

const PROBLEMS = {
  bad_link: ['That link does not look right', 'Copy the link of a Google Drive folder and paste it again.'],
  not_folder: ['That link opens a file, not a folder', 'Paste the link of the folder that holds your Day 1, Day 2 folders.'],
  not_shared: ['This folder is not shared with the site', 'Check the folder’s sharing in Google Drive, then try again.'],
  busy: ['Google Drive is busy', 'Wait a minute, then try again.'],
  config: ['The site is not connected to Google Drive yet', 'Add the Google key described in the README, then try again.'],
  unknown: ['The sessions could not be loaded', 'Check your connection, then try again.'],
};

function renderProblem(code, detail = '') {
  const [title, help] = code === 'broken' ? ['Daybook could not show this page', `Send Akshay a screenshot of this: ${esc(detail)}`] : PROBLEMS[code] ?? PROBLEMS.unknown;
  document.title = `${title} | Daybook`;
  $('tabs').hidden = true;
  main.innerHTML = `<div class="setup"><div class="hero"><h1>${title}</h1><p>${help}</p></div>
    <div class="row"><button class="btn primary" type="button" data-retry>Try again</button><a class="btn" href="#setup">Use another folder</a></div></div>`;
}

function renderProfile() {
  document.title = 'Profile | Daybook';
  $('tabs').hidden = true;
  $('profile').hidden = true;
  main.innerHTML = `<div class="setup"><div class="hero"><p class="kick">Profile</p><h1>Coming soon.</h1><p>Your profile page is on the way.</p></div>
    <div class="row"><a class="btn" href="#">Back to Daybook</a></div></div>`;
}

function renderSetup() {
  document.title = 'Daybook';
  $('tabs').hidden = true;
  main.innerHTML = `<div class="setup">
    <div class="hero"><h1>Open your Daybook</h1><p>Paste the Google Drive folder link for your mentorship. Sessions appear day by day, and the files stay in Drive.</p></div>
    <form class="card" novalidate><label for="folder">Google Drive folder link</label>
      <input id="folder" name="folder" type="url" inputmode="url" autocomplete="off" placeholder="https://drive.google.com/drive/folders/…" aria-describedby="folder-err">
      <p class="err" id="folder-err" role="alert"></p>
      <div class="row"><button class="btn primary">Show sessions</button><a class="btn" href="#${SAMPLE}">See a sample</a></div></form>
    <ul><li><b>Name folders by day</b>“Day 4 (24th Dec) - Personas” gives a day, a date and a title. The folder’s description in Drive becomes the line below.</li>
      <li><b>Add notes and slide decks</b>New files show up here within a minute.</li>
      <li><b>Hide something from the list</b>Start its name with 🔒. Its sharing in Drive stays the same.</li></ul></div>`;
}

export function folderId(text) {
  const value = text.trim();
  return value.match(/\/folders\/([\w-]{10,})/)?.[1] ?? value.match(/[?&]id=([\w-]{10,})/)?.[1] ?? value.match(/^[\w-]{20,}$/)?.[0] ?? '';
}

let course = null;
let fetchedAt = 0;

const savedKey = (id) => `course2:${id}`;
const forget = (id) => { try { localStorage.removeItem(savedKey(id)); } catch { /* private mode */ } };

async function load(id) {
  if (id === SAMPLE) return (await import('./sample.js')).default;
  const res = await fetch(`/api/course?folder=${encodeURIComponent(id)}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw body.error ?? 'unknown';
  store.set(savedKey(id), body);
  store.set('last', id);
  return body;
}

function paint(page, trackId) {
  $('brand').href = link(course.id);
  $('foot').innerHTML = `${course.id === SAMPLE ? 'Sample content. ' : `<a href="https://drive.google.com/drive/folders/${esc(course.id)}" target="_blank" rel="noopener">Open the Drive folder</a>`}<a href="#setup">Use another folder</a>`;
  renderHome(page, trackId);
  $('profile').hidden = false;
  markJoin();
}

async function route({ force = false } = {}) {
  let [folder, trackId] = readHash();
  // #folder is home, #folder/track is that course's sessions, and the tabs are #todo, #assignments, #sessions.
  const page = PAGES[folder] ? folder : trackId ? 'sessions' : '';
  if (PAGES[folder]) folder = '';
  if (folder === 'profile') {
    hideSplash();
    markJoin();
    return renderProfile();
  }
  const id = asFolder(folder) || course?.id || store.get('last', '') || document.documentElement.dataset.start || 'setup';
  if (id === 'setup') {
    course = null;
    $('brand').href = '#setup';
    $('foot').textContent = '';
    hideSplash();
    markJoin();
    $('profile').hidden = true;
    return renderSetup();
  }
  // Installing from here should open this course (see api/manifest.js).
  const manifest = id === SAMPLE || id === 'setup' ? 'api/manifest' : `api/manifest?folder=${encodeURIComponent(id)}`;
  if ($('manifest').getAttribute('href') !== manifest) $('manifest').setAttribute('href', manifest);
  if (course?.id !== id) {
    course = id === SAMPLE ? null : store.get(savedKey(id), null);
    fetchedAt = 0;
  }
  // If a page cannot be drawn, say why instead of leaving it blank.
  let fault = '';
  const draw = (...args) => {
    try { paint(...args); } catch (error) { console.error(error); fault = String(error?.message ?? error); throw error; }
  };
  if (course) {
    try {
      draw(page, trackId);
      hideSplash();
    } catch {
      // Most likely a bad saved copy: drop it and fetch again.
      forget(id);
      course = null;
      fetchedAt = 0;
      fault = '';
    }
  }
  if (!course) {
    main.innerHTML = '';
    $('tabs').hidden = true;
    $('profile').hidden = true;
    markJoin();
    showSplash();
  }
  if (!force && Date.now() - fetchedAt < 60_000) return;

  // Show the saved copy first, then redraw only if Drive has changed.
  fetchedAt = Date.now();
  const before = JSON.stringify(course);
  try {
    const fresh = await load(id);
    await splashSeen();
    const [first, nowTrack] = readHash();
    const nowFolder = PAGES[first] ? '' : asFolder(first);
    if ((nowFolder || id) !== id) return;
    course = fresh;
    if (JSON.stringify(fresh) !== before) draw(PAGES[first] ? first : nowTrack ? 'sessions' : '', nowTrack);
    hideSplash();
  } catch (error) {
    await splashSeen();
    const [now] = readHash();
    if ((PAGES[now] ? id : asFolder(now) || id) !== id) return;
    fetchedAt = 0;
    // A folder that is no longer shared must not keep showing from the saved copy.
    if (!course || fault || error === 'not_shared') {
      course = null;
      forget(id);
      markJoin();
      $('profile').hidden = true;
      renderProblem(fault ? 'broken' : typeof error === 'string' ? error : 'unknown', fault);
      hideSplash();
    }
  }
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').textContent = ''), 3000);
}

document.addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.target.dataset.handin) return handIn(event.target);
  const input = $('folder');
  const id = folderId(input.value);
  input.setAttribute('aria-invalid', String(!id));
  $('folder-err').textContent = id ? '' : /\/(file|document|presentation|spreadsheets)\//.test(input.value) ? 'That is a file link. Paste the link of the folder instead.' : 'Paste a Google Drive folder link, such as https://drive.google.com/drive/folders/…';
  if (id) location.hash = link(id);
  else input.focus();
});

function tick(box) {
  const set = stepSet(course.id);
  if (box.checked) set.add(box.dataset.step); else set.delete(box.dataset.step);
  store.set(`steps:${course.id}`, [...set]);
  const card = box.closest('[data-task]');
  const boxes = [...card.querySelectorAll('[data-step]')];
  const count = boxes.filter((b) => b.checked).length;
  card.querySelector('.progress span').textContent = `${count} of ${boxes.length} done`;
  card.querySelector('.progress i').style.setProperty('--done', `${(count / boxes.length) * 100}%`);
  if (!card.querySelector('.sent')) card.querySelector('[data-open]').classList.toggle('primary', count === boxes.length);
}

document.addEventListener('change', ({ target }) => {
  if (target.dataset.step) return tick(target);
  const key = target.dataset.done;
  if (!key) return;
  const done = doneSet(course.id);
  if (target.checked) done.add(key); else done.delete(key);
  store.set(doneKey(course.id), [...done]);
  const { days } = $('bar').dataset;
  const count = main.querySelectorAll('[data-done]:checked').length;
  $('count').textContent = `${count} of ${days} completed`;
  $('bar').style.setProperty('--done', `${(count / days) * 100}%`);
});

document.addEventListener('click', (event) => {
  const hit = event.target.closest('[data-jump], [data-retry], [data-skip], [data-sample], [data-open], [data-pick], [data-locked]');
  if (!hit) return;
  event.preventDefault();
  if (hit.dataset.locked) {
    toast(`Assignment ${hit.dataset.locked} is not assigned yet.`);
  } else if (hit.dataset.pick) {
    pickedTask = hit.dataset.pick;
    renderHome('assignments');
    main.querySelector('.stepper [aria-pressed="true"]').focus({ preventScroll: true });
  } else if (hit.dataset.open) {
    const form = hit.parentElement.querySelector('form');
    form.hidden = false;
    hit.hidden = true;
    form.querySelector('input').focus();
  } else if (hit.dataset.jump) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    $(hit.dataset.jump).focus({ preventScroll: true });
    $(hit.dataset.jump).scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  } else if ('retry' in hit.dataset) route({ force: true });
  else if ('skip' in hit.dataset) main.focus();
  else toast('This is a sample. With your folder, the file opens from Google Drive.');
});

window.addEventListener('hashchange', (event) => {
  // Switching course keeps your place; moving to another page starts at the top.
  const pageOf = (url) => { const [a, b] = new URL(url).hash.slice(1).split('/'); return PAGES[a] || a === 'profile' ? a : b ? 'sessions' : a; };
  route();
  if (pageOf(event.oldURL) !== pageOf(event.newURL)) scrollTo(0, 0);
});

// A phone can keep an older copy of the page than of this script. Drop the copies and load once more.
if (['tabs', 'join', 'join-for', 'profile'].every($)) route();
else if (!sessionStorage.getItem('healed')) {
  sessionStorage.setItem('healed', '1');
  Promise.resolve(globalThis.caches?.keys()).then((keys) => Promise.all((keys ?? []).map((key) => caches.delete(key)))).finally(() => location.reload());
}

offerNew();
navigator.serviceWorker?.register('/sw.js').catch(() => { /* the site works without it */ });
