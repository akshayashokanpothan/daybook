// Routes live in the hash:  #folder  or  #folder/track
import COURSES from '../courses.js';
import { showSplash, splashSeen, hideSplash } from './loading.js';
import { pixel } from './pixel.js';
import { call, googleButton, lastUser, saveTick, sendTicks, session, signOut, store as keep, syncMentee } from './account.js';
import { checkUnread, leaveChat, sendWaiting, showChat, lastChat, tellReplies } from './chat.js';
import { aboutHtml, birthdayHtml, menteeAboutHtml, tellProfile, wireAbout, wishesHtml } from './profile.js';
import { check, isNetwork, isOff, missed, reached } from './net.js';
import { stateHtml } from './states.js';
import { tellBuddy } from './buddy.js';
import { enablePush, notifyHtml, syncPush } from './push.js';
import { createPlayer } from './player.js';
import * as own from './own.js';
import { startRail } from './rail.js';
import { courseKey, dateKey, dayParts, daySessions } from './month.js';
import { decorate, festive, homeCard, pageLine } from './newyear.js';

const SAMPLE = 'sample';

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
const svg = (paths) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const OUT = svg('<path d="M7 7H17V17"/><path d="M7 17L17 7"/>');
const SEND = svg('<path d="M10.0296 15.7599C9.8799 15.3463 9.64105 14.9706 9.32999 14.6595C9.01893 14.3485 8.64326 14.1096 8.22961 13.9599L2.51961 11.8799C2.35457 11.789 2.21857 11.6534 2.12726 11.4886C2.03594 11.3238 1.99304 11.1366 2.00349 10.9485C2.01394 10.7604 2.07732 10.579 2.18632 10.4254C2.29533 10.2717 2.44552 10.1519 2.61961 10.0799L19.6196 3.07991C19.8013 3.00717 20.0004 2.98936 20.1922 3.0287C20.3839 3.06803 20.5599 3.16278 20.6983 3.30119C20.8367 3.43961 20.9315 3.6156 20.9708 3.80735C21.0102 3.9991 20.9923 4.19819 20.9196 4.37991L13.9196 21.3799C13.842 21.5649 13.7105 21.7223 13.5422 21.8316C13.3739 21.9409 13.1766 21.9971 12.976 21.9928C12.7754 21.9884 12.5807 21.9239 12.4173 21.8074C12.2538 21.691 12.1292 21.5281 12.0596 21.3399L10.0296 15.7599Z"/><path d="M20.6998 3.2998L9.33984 14.6598"/>');
const NEW_TAB = '<span class="sr"> (opens in a new tab)</span>';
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
  const url = app ? `https://docs.google.com/${app}/d/${encodeURIComponent(id)}/edit` : `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
  // On a device with several Google accounts, open as the one signed in here.
  return me?.email ? `${url}?authuser=${encodeURIComponent(me.email)}` : url;
}

// Only recordings play inside Daybook; slides, notes and other files open in Drive.
const isVideo = (file) => file.kind === 'recording' || /^video\//.test(file.mime);

const openAttrs = (file) => (course.id === SAMPLE
  ? `href="${link(SAMPLE)}" data-sample`
  : `href="${driveUrl(file)}" target="_blank" rel="noopener"${isVideo(file) ? ` data-preview="${previewUrl(file)}" data-file="${esc(file.id)}" data-called="${esc(file.name)}"` : ''}`) + ` title="${esc(file.fullName)}"`;

// A recording as a page that can sit inside Daybook, so a phone never hands it to the Drive app.
const previewUrl = (file) => driveUrl(file).replace(/\/(edit|view)(?=\?|$)/, '/preview');

// A new frame each time: changing an old one's address would add steps for the Back button to walk through.
function showFile({ name, href, src }) {
  $('viewer-out').href = href;
  const frame = document.createElement('iframe');
  frame.title = name;
  frame.allow = 'autoplay; fullscreen';
  frame.allowFullscreen = true;
  frame.src = src;
  $('viewer-body').replaceChildren(frame);
}

// The session a recording belongs to, so its other files can be listed under the player.
let watching; // { track, day }
const sessionOf = (id) => course.tracks.flatMap((track) => track.days.map((day) => ({ track, day })))
  .find(({ day }) => day.files.some((f) => f.id === id && f.kind === 'recording'));

// What a file is called in that list, the line under it, and its icon.
function listed(file, files) {
  const { notes, slides } = sortFiles({ files });
  if (file.kind === 'recording') return [recordingText(file, files).replace('Watch ', ''), 'Video', PLAY_ICON];
  if (file === slides) return ['Slides', 'Slide deck', SLIDES_ICON];
  if (file === notes) return ['Notes', 'Session notes', NOTES_ICON];
  return file.kind === 'assignment' ? [file.name, 'Assignment', ASSIGNMENT_ICON] : [file.name, 'File', NOTES_ICON];
}

// Daybook's player is with the mentor first, until it has proved itself on a real recording.
const ownOffered = () => mentor() && clientId && clientId !== 'saved' && clientId !== 'offline';

function playOwn(file, subtitle, problem) {
  const id = file.id;
  $('viewer-body').replaceChildren(createPlayer({
    src: own.videoUrl(id), title: dayTitle(watching.day), subtitle,
    onError: async () => {
      const why = await own.whyNot(id);
      if (!$('viewer-body').querySelector(`video[src$="${own.videoUrl(id)}"]`)) return;
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      own.forget();
      showFile({ name: file.name, href: driveUrl(file), src: previewUrl(file) });
      problem(why);
    },
  }));
}

function offerOwn(file, subtitle) {
  const box = document.createElement('div');
  box.className = 'own';
  box.innerHTML = '<button class="btn wide" type="button">Play in Daybook player</button><p class="meta" role="status"></p>';
  const [button, note] = box.children;
  const problem = (why) => { note.textContent = why; button.hidden = false; };
  const start = () => { button.hidden = true; note.textContent = ''; playOwn(file, subtitle, problem); };
  // Called straight from a tap, which Google's window needs.
  const ask = () => own.allow(clientId, me.email).then(() => { if (box.isConnected) start(); }, (error) => problem(error.message));
  button.addEventListener('click', () => (own.hasPass(me.email) ? start() : ask()));
  $('viewer-info').prepend(box);
  if (own.hasPass(me.email)) start();
  // Allowed before: the tap that opened the recording is enough to renew the pass.
  else if (own.allowedBefore(me.email)) { button.hidden = true; ask(); }
  else own.prepare();
}

function play(id) {
  const { track, day } = watching;
  const file = day.files.find((f) => f.id === id);
  const href = driveUrl(file);
  showFile({ name: file.name, href, src: previewUrl(file) });
  $('viewer-name').textContent = 'Watch Recording';
  const { notes, slides, others } = sortFiles(day);
  const files = [...others.filter((f) => f.kind === 'recording'), slides, notes, ...others.filter((f) => f.kind !== 'recording')].filter(Boolean);
  $('viewer-info').innerHTML = `<p class="meta">${esc([describe(track).title, dayLabel(day), day.date].filter(Boolean).join(' · '))}</p>
    <h3>${esc(dayTitle(day))}</h3><h4>From this session</h4>
    <ul>${files.map((f) => {
    const [name, kind, icon] = listed(f, day.files);
    const on = f.id === id;
    const inside = `<i>${icon}</i><span><b>${esc(name)}</b><small>${on ? 'Playing now' : kind}</small></span>`;
    return isVideo(f)
      ? `<li><button type="button" data-play="${esc(f.id)}"${on ? ' aria-current="true"' : ''}>${inside}</button></li>`
      : `<li><a href="${driveUrl(f)}" target="_blank" rel="noopener">${inside}</a></li>`;
  }).join('')}</ul>`;
  if (ownOffered()) {
    const part = recordingText(file, day.files).split(' · ')[1];
    offerOwn(file, [dayLabel(day), day.date, part].filter(Boolean).join(' · '));
  }
}

function openViewer({ href, dataset }) {
  watching = sessionOf(dataset.file);
  $('viewer').classList.toggle('session-view', Boolean(watching));
  if (watching) play(dataset.file);
  else {
    $('viewer-name').textContent = dataset.called;
    $('viewer-info').innerHTML = '';
    showFile({ name: dataset.called, href, src: dataset.preview });
  }
  // Back should close the file, not leave the page.
  history.pushState({ viewer: true }, '');
  $('viewer').showModal();
}

function viewerClosed() {
  $('viewer-body').replaceChildren();
  if (history.state?.viewer) history.back();
}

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

document.addEventListener('visibilitychange', () => { if (me && document.visibilityState === 'visible') checkUnread(); });
// Coming back to an app left open brings in what the mentor marked meanwhile.
document.addEventListener('visibilitychange', () => {
  if (!me || mentor() || document.visibilityState !== 'visible') return;
  call('/api/work').then(({ attendance }) => { if (attendance) { store.set(`marks:${me.course}`, attendance); refreshDays(); } }, () => { /* the next visit tries again */ });
});

const ticks = (key) => new Set(store.get(key, []));
const subKey = (courseId) => `sub:${courseId}`;
const stepSet = (courseId) => ticks(`steps:${courseId}`);
const todoKey = (courseId) => `todo:${courseId}`;
const pad = (n) => String(n).padStart(2, '0');
const stamp = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/^(\w+),/, '$1');
const shortDate = (time) => new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const today = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });

// The big page title and the line under it.
function setHead(title, sub = '') {
  $('brand').textContent = title;
  $('subtitle').textContent = sub;
}

// The description's lines: "•" lines are things to tick, the rest are notes. In "• Title | more" the part
// after the bar opens under the title, and only the title names the tick, so rewording keeps it.
function todoItems(todo) {
  const lines = (todo.description ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
  const bullets = lines.filter((line) => /^[•\-*]/.test(line));
  return {
    items: (bullets.length ? bullets : lines).map((line) => {
      const [first, ...rest] = line.split('|');
      return { key: `${todo.name}/${first.trim()}`, text: first.replace(/^[•\-*]\s*/, '').trim(), more: rest.join('|').trim() };
    }),
    notes: bullets.length ? lines.filter((line) => !bullets.includes(line)) : [],
  };
}

const checkHtml = (attrs, checked, title, note = '') => `<li><label class="tick"><input type="checkbox" ${attrs}${checked ? ' checked' : ''}><span><b>${esc(title)}</b>${note ? `<small>${esc(note)}</small>` : ''}</span></label></li>`;
// A row that opens: the circle ticks, the title and arrow show the rest.
const openHtml = (attrs, checked, title, more) => `<li class="ttd"><input type="checkbox" ${attrs}${checked ? ' checked' : ''} aria-label="${esc(title)}"><div><button type="button" data-more aria-expanded="false"><b>${esc(title)}</b><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><p hidden>${esc(more)}</p></div></li>`;
const segments = (values) => values.map((on) => `<i${on ? ' class="on"' : ''}></i>`).join('');
const nothing = (text) => `<section class="card nothing"><img src="/assignments.svg" alt="" width="160" height="120"><div><p>${text}</p></div></section>`;

function todoHtml() {
  const todos = course.todos ?? [];
  setHead('To do', todos[0]?.name ?? today());
  if (!todos.length) return nothing('Nothing to do yet.');
  const done = ticks(todoKey(course.id));
  const first = todoItems(todos[0]).items;
  const left = first.filter((item) => !done.has(item.key)).length;
  const lists = todos.map((todo, i) => {
    const { items, notes } = todoItems(todo);
    const files = todo.description ? todo.files.filter((f) => !/^things to do\b/i.test(f.name)) : todo.files;
    return `<h2 class="label">${i ? esc(todo.name) : 'Your list'}</h2>
      ${notes.map((line) => `<p class="note">${esc(line)}</p>`).join('')}
      <ul class="list">${items.map((item) => (item.more ? openHtml : checkHtml)(`data-todo="${esc(item.key)}"`, done.has(item.key), item.text, item.more)).join('')}
      ${files.map((f) => `<li><a class="item" ${openAttrs(f)}><span>${esc(f.name)}</span>${NEW_TAB}${OUT}</a></li>`).join('')}</ul>`;
  });
  const [current, ...earlier] = lists;
  return `<section class="panel" data-todos>
      <div class="line"><span>This list</span><b class="tag blue">${left ? `${left} left` : 'All done'}</b></div>
      <div class="bars" aria-hidden="true">${segments(first.map((item) => done.has(item.key)))}</div>
    </section>${current}${earlier.length ? `<details class="earlier"><summary><b>Earlier lists</b><span>${earlier.length}</span></summary>${earlier.join('')}</details>` : ''}`;
}

// Time to the deadline as "2d 04h" or "2h 05m".
function timeLeft(due) {
  const left = Math.max(0, Math.floor((Date.parse(due) - Date.now()) / 60_000));
  return left >= 1440 ? `${Math.floor(left / 1440)}d ${pad(Math.floor(left / 60) % 24)}h` : `${Math.floor(left / 60)}h ${pad(left % 60)}m`;
}

// A row of ticks that fills as the time between being set and being due runs out.
function countdownHtml(due, given) {
  const end = Date.parse(due);
  const start = Date.parse(given) || end - 3 * 86_400_000;
  const over = end <= Date.now();
  const used = Math.min(1, Math.max(0, (Date.now() - start) / Math.max(1, end - start)));
  const marks = Array.from({ length: 36 }, (_, i) => `<i class="${i < Math.round(used * 36) ? 'on' : ''}${i % 6 ? '' : ' tall'}"></i>`).join('');
  return `${pixel(timeLeft(due))}<div class="ruler" aria-hidden="true">${marks}</div>
    <div class="ends"><span>${given ? `Given ${shortDate(given)}` : ''}</span><span>${over ? 'Deadline passed' : `Due ${stamp(due)}`}</span></div>`;
}
setInterval(() => main.querySelectorAll('[data-due]').forEach((el) => (el.innerHTML = countdownHtml(el.dataset.due, el.dataset.given))), 15_000);

const feedbackHtml = (sent) => (!sent?.feedback ? '' : `<div class="feedback"><p class="kick">${mentor() ? 'Your feedback' : 'Feedback from Akshay'}</p><p>${esc(sent.feedback)}</p>
    <small>${sent.verdict === 'complete' ? 'Marked complete' : 'Changes asked'} · ${esc(stamp(sent.reviewed))}</small></div>`);

function handInHtml({ id }, ready, sent) {
  if (mentor()) {
    return sent ? `<div class="sent"><p><strong>Submitted</strong> ${esc(stamp(sent.at))}</p><a href="${esc(sent.url)}" target="_blank" rel="noopener">${esc(sent.url)}${NEW_TAB}</a></div>${feedbackHtml(sent)}
      <button class="btn primary wide" type="button" data-review="${esc(id)}">Give feedback</button>` : '<p class="note">Not submitted yet.</p>';
  }
  const form = `<form class="handin" data-handin="${esc(id)}" novalidate hidden>
      <label for="url-${esc(id)}">Link to your work</label>
      <input id="url-${esc(id)}" type="url" inputmode="url" autocomplete="off" placeholder="https://www.figma.com/…" aria-describedby="err-${esc(id)}">
      <p class="err" id="err-${esc(id)}" role="alert"></p>
      <button class="btn primary wide">${SEND}Send to Akshay</button></form>`;
  if (!sent) return `<button class="btn wide${ready ? ' primary' : ''}" type="button" data-open="${esc(id)}">${SEND}Submit work</button>${form}`;
  return `<div class="sent"><p><strong>Sent to Akshay</strong> ${esc(stamp(sent.at))}</p><a href="${esc(sent.url)}" target="_blank" rel="noopener">${esc(sent.url)}${NEW_TAB}</a></div>${feedbackHtml(sent)}
    <button class="btn wide" type="button" data-open="${esc(id)}">Send a new link</button>${form}`;
}

function assignmentHtml(task) {
  const { id, number = 1, name, given, steps = [], notes = [], files } = task;
  const due = dueOf(task);
  const brief = files.find((f) => /pdf|document/.test(f.mime)) ?? files[0];
  const others = files.filter((f) => f !== brief);
  const ticked = stepSet(course.id);
  const has = (s) => ticked.has(`${id}/${s.title}`);
  const count = steps.filter(has).length;
  const sent = store.get(subKey(course.id), {})[id];
  const clock = !due || sent ? '' : `<section class="panel">
      <div class="line"><span>Time left on ${pad(number)}</span>${Date.parse(due) - Date.now() < SOON ? `<b class="tag">${Date.parse(due) > Date.now() ? 'Due soon' : 'Overdue'}</b>` : ''}</div>
      <div data-due="${esc(due)}" data-given="${esc(given ?? '')}">${countdownHtml(due, given)}</div></section>`;
  return `${clock}${extensionHtml(task, sent)}<div data-task="${esc(id)}">
    <div class="title"><h2>${esc(name)}</h2>${brief ? `<a class="btn small" ${openAttrs(brief)}>Brief${NEW_TAB}</a>` : ''}</div>
    ${notes.map((line) => `<p class="note">${esc(line)}</p>`).join('')}
    ${steps.length ? `<div class="progress"><div class="bars thin" aria-hidden="true">${segments(steps.map(has))}</div><span>${count} of ${steps.length} done</span></div>
    <ul class="list">${steps.map((s) => checkHtml(`data-step="${esc(`${id}/${s.title}`)}"`, has(s), s.title, s.note)).join('')}</ul>` : ''}
    ${others.map((f) => `<a class="item" ${openAttrs(f)}><span>${esc(f.name)}</span>${NEW_TAB}${OUT}</a>`).join('')}
    ${handInHtml(task, steps.length > 0 && count === steps.length, sent)}
  </div>`;
}

const STATUS = { done: 'Submitted', late: 'Overdue', soon: 'Due soon', open: 'Open' };
const SOON = 48 * 60 * 60_000;

// The next five India days, to tap one as the new deadline.
const istDay = (ahead) => new Date(Date.now() + 330 * 60_000 + ahead * 86_400_000).toISOString().slice(0, 10);
const dayPart = (day, options) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
const askText = (day) => `Request ${dayPart(day, { weekday: 'short' })}, ${dayPart(day, { day: 'numeric', month: 'short' })}`;

function extensionHtml(task, sent) {
  const due = dueOf(task);
  if (mentor() || !me || sent || !due) return '';
  const asked = extensionsFor(course.id)[task.id];
  if (asked?.status === 'asked') return `<section class="panel"><div class="line"><span>New date requested</span><b class="tag blue">Waiting for Akshay</b></div><p class="newdate">${esc(stamp(asked.asked))}</p></section>`;
  if (Date.parse(due) > Date.now()) return '';
  const days = [1, 2, 3, 4, 5].map((i) => {
    const day = istDay(i);
    return `<label><input type="radio" name="newdate" value="${day}"${i === 2 ? ' checked' : ''}><span><small>${dayPart(day, { weekday: 'short' })}</small><b>${dayPart(day, { day: 'numeric' })}</b></span></label>`;
  }).join('');
  return `<section class="panel propose" data-propose="${esc(task.id)}">
    <p class="kick">Pick a new date</p>
    ${asked?.status === 'declined' ? '<p class="note">That date was not agreed. Pick another, or message Akshay.</p>' : ''}
    <div class="daystrip" role="radiogroup" aria-label="New date">${days}</div>
    <textarea rows="2" maxlength="500" aria-label="Why do you need more time?" placeholder="Why do you need more time?"></textarea>
    <p class="err" role="alert"></p>
    <button type="button" class="btn primary wide" data-ask>${askText(istDay(2))}</button>
  </section>`;
}

async function propose(button) {
  const box = button.closest('[data-propose]');
  const reason = box.querySelector('textarea').value.trim();
  const fail = (text) => (box.querySelector('.err').textContent = text);
  if (!reason) return (box.querySelector('textarea').focus(), fail('Add a line on why you need more time.'));
  if (button.disabled) return;
  fail('');
  button.disabled = true;
  try {
    const assignment = box.dataset.propose;
    const { extension } = await call('/api/work', { action: 'propose', assignment, date: box.querySelector('input:checked').value, reason });
    store.set(`ext:${course.id}`, { ...extensionsFor(course.id), [assignment]: extension });
    document.activeElement?.blur();
    route();
    toast('Request sent to Akshay.');
  } catch {
    button.disabled = false;
    fail('Not sent. Check your connection and try again.');
  }
}

// What is waiting for the mentor's answer, across mentees.
function requestsHtml() {
  const cards = team.flatMap((m) => Object.entries(m.extensions ?? {}).filter(([, e]) => e.status === 'asked').map(([id, e]) => {
    const task = m.tasks.find((t) => t.id === id);
    return `<section class="panel request" data-request="${esc(id)}" data-course="${esc(m.course)}">
      <p class="who"><b>${esc(m.name)}${task ? ` · Assignment ${pad(task.number)}` : ''}</b></p>
      <p>${esc(task?.name ?? 'Assignment')}</p><p class="note">Was due ${esc(stamp(e.was))}</p>
      <p class="newdate">${esc(stamp(e.asked))}</p><p class="why">“${esc(e.reason)}”</p>
      <button type="button" class="btn primary wide" data-decide="approve">Approve new date</button>
      <div class="pair"><button type="button" class="btn" data-change>Change date</button><button type="button" class="btn" data-decide="decline">Decline</button></div>
      <div class="other" hidden><input type="date" aria-label="New date" min="${istDay(1)}" max="${istDay(14)}"><button type="button" class="btn" data-decide="approve">Set this date</button></div>
    </section>`;
  }));
  return cards.length ? `<h2 class="label">New date requests</h2>${cards.join('')}` : '';
}

async function decide(button) {
  const box = button.closest('[data-request]');
  const other = button.closest('.other');
  const date = other ? other.querySelector('input').value : undefined;
  if (other && !date) return toast('Pick a date first.');
  const buttons = box.querySelectorAll('button');
  buttons.forEach((b) => (b.disabled = true));
  try {
    const { mailed } = await call('/api/work', { action: 'decide', course: box.dataset.course, assignment: box.dataset.request, verdict: button.dataset.decide, date });
    await loadTeam();
    document.activeElement?.blur();
    route();
    toast(mailed ? 'Sent. Your mentee has an email.' : 'Saved. The email did not go, so tell your mentee.');
  } catch {
    buttons.forEach((b) => (b.disabled = false));
    toast('Not saved. Check your connection and try again.');
  }
}

function statusOf(task) {
  const { id } = task;
  const due = dueOf(task);
  if (store.get(subKey(course.id), {})[id]) return 'done';
  const left = due ? Date.parse(due) - Date.now() : Infinity;
  return left <= 0 ? 'late' : left < SOON ? 'soon' : 'open';
}

let pickedTask; // The assignment chosen in the row of numbers.

// Without a choice: the next one due that is not sent yet, else the newest unsent, else the newest.
function defaultTask(list) {
  const unsent = list.filter((t) => statusOf(t) !== 'done');
  const next = unsent.filter((t) => Date.parse(dueOf(t)) > Date.now()).sort((a, b) => Date.parse(dueOf(a)) - Date.parse(dueOf(b)))[0];
  return next ?? unsent.at(-1) ?? list.at(-1);
}

const MIN_STEPS = 4;

// Each number is a card filled with its status colour: pale until picked, solid once picked.
const CHECK = svg('<path d="M20 6 9 17l-5-5" />');
const LOCK = svg('<rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />');
const MARKS = { done: CHECK, late: '<i></i>', soon: '<i></i>', open: '<i></i>' };
const cardHtml = (number, mark, label) => `<span class="mark">${mark}</span>${pixel(pad(number), 4)}<span class="what">${label}</span>`;

// Numbers with no assignment yet are locked; tapping one only says so.
const lockedHtml = (number) => `<button type="button" class="step none" data-locked="${pad(number)}" aria-disabled="true">${cardHtml(number, LOCK, 'Locked')}<span class="sr">, not assigned</span></button>`;

function stepperHtml(list, selected) {
  const last = list.at(-1)?.number ?? 0;
  const locked = Array.from({ length: Math.max(0, MIN_STEPS - list.length) }, (_, i) => lockedHtml(last + i + 1)).join('');
  return `<nav class="chips stepper" aria-label="Choose an assignment">${list.map((task) => {
    const state = statusOf(task);
    return `<button type="button" class="step is-${state}" data-pick="${esc(task.id)}" aria-pressed="${task === selected}" title="${esc(task.name)}">${cardHtml(task.number, MARKS[state], STATUS[state])}<span class="sr">: ${esc(task.name)}</span></button>`;
  }).join('')}${locked}</nav>`;
}

function assignmentsHtml() {
  setHead('Assignments', today());
  // Numbered left to right in the order they were given.
  const list = [...(course.assignments ?? [])].sort((a, b) => a.number - b.number);
  if (!list.length) return stepperHtml(list) + nothing('Nothing assigned by Akshay yet.');
  const selected = list.find((t) => t.id === pickedTask) ?? defaultTask(list);
  pickedTask = selected.id;
  return stepperHtml(list, selected) + assignmentHtml(selected);
}

// A long row scrolls sideways; keep the chosen number in view.
function showPicked() {
  const row = main.querySelector('.stepper');
  const chip = row?.querySelector('[aria-pressed="true"]');
  if (chip) row.scrollLeft = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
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
    if (me) await call('/api/work', { action: 'submit', assignment: id, url });
    else await call('/api/submit', { folder: course.id, id, url });
    store.set(subKey(course.id), { ...store.get(subKey(course.id), {}), [id]: { url, at: new Date().toISOString() } });
    toast('Sent to Akshay.');
    renderHome('assignments');
  } catch {
    button.disabled = false;
    fail('That did not send. Try again, or share the link with Akshay directly.');
  }
}

let shownTrack; // The course on screen.
let chosenTrack; // Set once someone switches course; until then the one with the latest session opens.
let filter = 'all';
const PAGES = { todo: 'To do', assignments: 'Assignments', sessions: 'Sessions' };

// Home is the dashboard; the other three tabs are pages of their own.
function renderHome(page, trackId) {
  const named = course.tracks.find((t) => t.id === trackId);
  if (named) chosenTrack = named.id;
  const track = named ?? course.tracks.find((t) => t.id === chosenTrack) ?? latestTrack();
  shownTrack = track?.id;
  document.title = PAGES[page] ? `${PAGES[page]} | Daybook` : 'Daybook';
  if (mentor()) main.innerHTML = page === 'mentee' ? menteeHtml() : page === 'mentees' ? menteesHtml() : page === 'sessions' ? mentorSessionsHtml(track) : reviewHtml();
  else if (page === 'todo') main.innerHTML = todoHtml();
  else if (page === 'assignments') {
    main.innerHTML = assignmentsHtml();
    showPicked();
  } else if (page === 'sessions') main.innerHTML = sessionsHtml(track);
  else main.innerHTML = homeHtml(track);
  showCall();
  $('new-session').hidden = !(mentor() && page === 'sessions' && canSchedule);
  $('tabs').hidden = false;
  $('tabs').classList.remove('wide-only');
  $('tabs').querySelectorAll('nav a').forEach((a) => (a.dataset.page === (page === 'mentee' ? 'mentees' : page || 'home') ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
}

const NONE = '<p class="next">No sessions yet. Folders named “Day 1”, “Day 2” and so on will show up here.</p>';

// Every session that has a date in its folder name.
const datedDays = () => course.tracks
  .flatMap((track) => track.days.map((day) => ({ track, day, time: parseDate(day.date) })))
  .filter(({ time }) => time !== null);

// A call still ahead today means that course's folder for today has not been taught yet.
const stillAhead = (track) => (course.upcoming ?? []).some((s) => courseKey(track.name) && courseKey(s.course) === courseKey(track.name)
  && Date.parse(s.start) > Date.now() && new Date(s.start).toDateString() === new Date().toDateString());

// The one session held most recently, across courses. On the same date the first course, the evening one, wins.
function newestSession() {
  const today = new Date().setHours(0, 0, 0, 0);
  return datedDays()
    .filter(({ track, day, time }) => day.files.length && time <= today && !(time === today && stillAhead(track)))
    .reduce((best, s) => (!best || s.time > best.time || (s.time === best.time && s.track === best.track) ? s : best), null);
}
const latestTrack = () => newestSession()?.track ?? course.tracks[0];

const DAY_SAYS = { done: 'present', missed: 'missed', '': 'to come' };
// What was held on each day, for the circles here and the mentor's attendance.
function dayReader() {
  const held = datedDays().filter(({ day }) => day.files.length).map(({ track, time }) => ({ course: track.name, time }));
  const { calls } = course;
  const marks = store.get(`marks:${course.id}`, {});
  const names = [...new Set([...course.tracks.map((t) => t.name), ...(calls ?? []).map((c) => c.course)].map(courseKey))];
  return {
    names,
    on: (time) => daySessions({ calls, held, marks, date: time }),
    parts: (sessions) => dayParts(sessions, names.length < 2),
    says: (time, sessions) => `${shortDate(time)}${sessions.length ? `: ${sessions.map((s) => `${s.key ?? 'Session'} ${DAY_SAYS[s.state]}`).join(', ')}` : ''}`,
  };
}
const partClass = ([ring, centre]) => [ring && `ring-${ring}`, centre && `centre-${centre}`].filter(Boolean).join(' ');
const countOf = (days, state) => days.flat().filter((s) => s.state === state).length;
// The midnights of a month.
const monthDays = (year, month) => Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => new Date(year, month, i + 1).getTime());

// This month as circles, one a day: the ring is the day's first session, the centre its second (month.js).
function monthHtml() {
  const now = new Date();
  const today = new Date().setHours(0, 0, 0, 0);
  const { on, parts, says } = dayReader();
  const times = monthDays(now.getFullYear(), now.getMonth());
  const days = times.map(on);
  const week = Array.from({ length: 7 }, (_, i) => on(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + i).getTime()));
  const month = now.toLocaleDateString('en-GB', { month: 'long' });
  const dots = days.map((sessions, i) => `<i class="${[partClass(parts(sessions)), times[i] > today && 'ahead', times[i] === today && 'now'].filter(Boolean).join(' ')}"${sessions.length ? ` title="${says(times[i], sessions)}"` : ''}></i>`).join('');
  const missed = countOf(days, 'missed');
  return `<section class="panel" id="month">
    <div class="line"><span>Sessions in ${month}</span><small>${countOf(week, 'done')} this week</small></div>
    <div class="dots" role="img" aria-label="${countOf(days, 'done')} sessions done${missed ? ` and ${missed} missed` : ''} in ${month}">${dots}</div>
    <div class="ends"><span>1 ${month.slice(0, 3)}</span><span>${times.length} ${month.slice(0, 3)}</span></div></section>`;
}

// Attendance, which only the mentor marks: today's card on Home, and the month on the mentee's page.
let pickedDay; // the day open in the month, as its midnight; today when not set
const TICK = svg('<path d="m5 12 5 5L20 7" />');
const CROSS = svg('<path d="M6 6l12 12M18 6 6 18" />');

function attendRows(time, sessions) {
  const today = new Date().setHours(0, 0, 0, 0);
  return sessions.map((s) => {
    const name = s.key ?? 'Session';
    const clock = new Date(time + s.at).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
    const waiting = !s.marked && time === today && !s.unplanned && time + s.at > Date.now();
    const note = waiting ? `Starts ${clock}` : [s.unplanned ? 'Not on the calendar' : clock, !s.marked && (s.state ? 'Filled automatically' : 'Not marked yet')].filter(Boolean).join(' · ');
    const button = (state, text, icon) => `<button type="button" data-mark="${dateKey(time)}/${name}" data-state="${state}" aria-pressed="${Boolean(s.marked) && s.state === state}"${waiting ? ' disabled' : ''}>${icon}${text}</button>`;
    return `<div class="attend"><span><b>${name}</b><small>${note}</small></span><div role="group" aria-label="${name}, ${shortDate(time)}">${button('done', 'Present', TICK)}${button('missed', 'Missed', CROSS)}</div></div>`;
  }).join('');
}
// The day's sessions, and the courses that had none, so that a session held off the calendar can be marked too.
const withAll = (sessions, names) => [...sessions, ...names.filter((key) => !sessions.some((s) => s.key === key)).map((key) => ({ key, at: 0, state: '', unplanned: true }))];

function todayAttendHtml() {
  const { names, on, parts } = dayReader();
  const today = new Date().setHours(0, 0, 0, 0);
  const planned = on(today);
  const sessions = course.calls ? planned : withAll(planned, names);
  if (!sessions.length) return '<div id="attend-today"></div>';
  const marked = sessions.filter((s) => s.marked).length;
  // Done for the day: it leaves Home. The register on the mentee's page still changes it.
  if (marked === sessions.length) return '<div id="attend-today"></div>';
  const name = menteeFor(course.id).name?.split(' ')[0] || 'Your mentee';
  return `<section class="panel" id="attend-today"><div class="line"><span>Today's attendance</span><small>${esc(name)}</small></div>
    <div class="attend dots"><i class="${partClass(parts(planned))}"></i><span><b>${marked} of ${sessions.length} marked</b><small>${esc(name)}'s circle for today</small></span></div>${attendRows(today, sessions)}</section>`;
}

function monthAttendHtml() {
  const { names, on, parts, says } = dayReader();
  const today = new Date().setHours(0, 0, 0, 0);
  const now = new Date(today);
  const earliest = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  const picked = pickedDay >= earliest && pickedDay <= today ? pickedDay : today;
  const shown = new Date(picked);
  const isNow = shown.getMonth() === now.getMonth();
  const times = monthDays(shown.getFullYear(), shown.getMonth());
  const days = times.map(on);
  const turn = (to, label, path, off) => `<button type="button" class="turn" data-day="${to}" aria-label="${label}"${off ? ' disabled' : ''}>${svg(path)}</button>`;
  const dots = times.map((time, i) => `<button type="button" data-day="${time}" aria-pressed="${time === picked}" aria-label="${says(time, days[i])}" title="${says(time, days[i])}"${time > today ? ' disabled' : ''}><i class="${[partClass(parts(days[i])), time > today && 'ahead', time === today && 'now'].filter(Boolean).join(' ')}"></i></button>`).join('');
  return `<div id="attend-month"><section class="panel"><div class="line"><span class="months">${turn(new Date(now.getFullYear(), now.getMonth(), 0).getTime(), 'Previous month', '<path d="m15 18-6-6 6-6" />', !isNow)}${shown.toLocaleDateString('en-GB', { month: 'long' })}${turn(today, 'This month', '<path d="m9 18 6-6-6-6" />', isNow)}</span><small>${countOf(days, 'done')} present · ${countOf(days, 'missed')} missed</small></div>
    <div class="dots days">${dots}</div>
    <p class="legend"><span><i class="yes"></i>Present</span><span><i class="no"></i>Missed</span>${names.length > 1 ? '<span>Ring: first session, centre: second</span>' : ''}</p></section>
    <section class="panel"><div class="line"><span>${shown.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')}</span><small>Tap any day to change it</small></div>${attendRows(picked, withAll(on(picked), names))}</section></div>`;
}

// Draws the circles again where they stand, keeping the focus on the button that was used.
function refreshDays() {
  if (!course) return;
  for (const [id, html] of [['month', monthHtml], ['attend-today', todayAttendHtml], ['attend-month', monthAttendHtml]]) {
    const old = $(id);
    if (!old) continue;
    const { mark, state, day } = old.contains(document.activeElement) ? document.activeElement.dataset : {};
    old.outerHTML = html();
    const same = mark ? `[data-mark="${mark}"][data-state="${state}"]` : day && `.days [data-day="${day}"]`;
    if (same) $(id)?.querySelector(same)?.focus({ preventScroll: true });
  }
}
// A session that starts or ends while the page is open changes its circle.
setInterval(refreshDays, 60_000);

let marking = Promise.resolve(); // one at a time, so that quick taps are saved in order
function markDay(button) {
  const { mark, state } = button.dataset;
  const { ariaPressed } = button;
  const onHome = button.closest('#attend-today');
  const folder = course.id;
  const put = (value) => {
    const marks = store.get(`marks:${folder}`, {});
    if (value) marks[mark] = value; else delete marks[mark];
    store.set(`marks:${folder}`, marks);
    refreshDays();
  };
  const before = store.get(`marks:${folder}`, {})[mark];
  // A second tap on the same button takes the mark away.
  const next = ariaPressed === 'true' ? '' : state;
  put(next);
  const finished = onHome && $('attend-today') && !$('attend-today').firstChild;
  const name = menteeFor(folder).name?.split(' ')[0] || 'your mentee';
  marking = marking.then(() => call('/api/work', { action: 'attend', course: folder, day: mark, state: next })).then(
    () => toast(finished ? `All marked. To change it, open ${name} in Mentees.` : next ? `Marked ${DAY_SAYS[next]}.` : 'Mark removed.'),
    () => { put(before); toast('Not saved. Check your connection and try again.'); });
}

const row = (badge, title, note, attrs, urgent = false) => `<li><a class="item" ${attrs}><em>${esc(badge)}</em><span><b>${esc(title)}</b><small${urgent ? ' class="urgent"' : ''}>${esc(note)}</small></span>${OUT}</a></li>`;

// The next calls, for the mentor. A mentee has upNextHtml.
function callsHtml() {
  const rows = comingUp().filter((s) => s.meet).map(({ start, end, meet, course: name }) => row(new Date(start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), name, `${when(start, end)} · Google Meet`, `href="${esc(meet)}" target="_blank" rel="noopener"`));
  return rows.length ? `<h2 class="label">Next call</h2><ul class="list">${rows.join('')}</ul>` : '';
}

// The strip on top of the nav bar: the next call, one tap away.
function showCall() {
  const next = comingUp().find((s) => s.meet);
  $('call').hidden = !next;
  if (!next) return;
  const [day, time] = when(next.start, next.end).split(', ');
  const clock = new Date(next.start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  // "Today's UX Session"; a later day is named after it.
  const session = `${next.course.match(/\bU[XI]\b/)?.[0] ?? ''} Session`.trim();
  const label = !time ? `${session} now` : day === 'Today' || day === 'Tomorrow' ? `${day}’s ${session}` : `${session} ${day}`;
  $('call-when').innerHTML = `<b>${esc(label)}${time ? ` <small><s>· </s>${clock}</small>` : ''}</b>`;
  // What the shut bar on a wide screen has room for.
  $('call-when').dataset.short = !time ? 'Now' : day === 'Today' ? clock : new Date(next.start).toLocaleDateString('en-GB', { weekday: 'short' });
  $('call-join').href = next.meet;
}
setInterval(showCall, 60_000);

function upNextHtml() {
  const rows = comingUp().map(({ start, end, meet, course: name }) => {
    const [day, time] = when(start, end).split(', ');
    const clock = new Date(start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return row(clock, name, `${time ? day : 'Happening now'}${meet ? ' · Google Meet' : ''}`, meet ? `href="${esc(meet)}" target="_blank" rel="noopener"` : 'href="#sessions"');
  });
  return rows.length ? `<h2 class="label">Next call</h2><ul class="list">${rows.join('')}</ul>` : '';
}

// Set when signed in: { role, name, picture, course | mentees }.
let me = null;
let clientId = null;
let team = []; // The mentor's view of each mentee's saved work.
let teamLoading = true;
const mentor = () => me?.role === 'mentor';

const face = (person) => `<img class="face" src="${esc(person?.picture || '/avatar.svg')}" alt="" referrerpolicy="no-referrer">`;

// The mentor's shortcuts, each with where things stand. They are about the mentee whose course is open.
const short = (name) => name.match(/\bU[XI]\b/)?.[0] ?? name;
const driveFolder = (id) => `https://drive.google.com/drive/folders/${encodeURIComponent(id)}?authuser=${encodeURIComponent(me.email)}`;

// Today's session folder; when both courses have one, the course of the next call. Before it is made, the course's own folder.
function filesTile() {
  const now = new Date().setHours(0, 0, 0, 0);
  const next = short(comingUp()[0]?.course ?? '');
  const mine = (track) => short(describe(track).title) === next;
  const days = datedDays().filter(({ day, time }) => day.folder && time === now);
  const day = days.find(({ track }) => mine(track)) ?? days[0];
  if (day) return { href: driveFolder(day.day.folder), note: `${short(describe(day.track).title)} · Day ${day.day.n} in Drive` };
  const track = course.tracks.find(mine) ?? latestTrack();
  return { href: driveFolder(track?.id ?? course.id), note: track ? `${short(describe(track).title)} folder in Drive` : 'Open Drive' };
}

const TILE_ICONS = {
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />',
  clip: '<rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01" />',
  list: '<path d="m3 7 2 2 4-4M3 17l2 2 4-4M13 6h8M13 12h8M13 18h8" />',
  play: '<circle cx="12" cy="12" r="10" /><path d="m10 8 6 4-6 4z" />',
  note: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M8 13h8M8 17h6" />',
};
const tile = (tag, attrs, colour, paths, title, note) => `<${tag} class="tile" ${attrs}><i class="t-${colour}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg></i><span><b>${esc(title)}</b><small>${esc(note)}</small></span></${tag}>`;

function tilesHtml() {
  const mentee = menteeFor(course.id);
  const member = team.find((m) => m.course === mentee.course);
  const page = link('mentees', mentee.course);
  const left = member?.tasks?.filter((t) => !member.submissions.some((s) => s.assignment === t.id)).length;
  const todo = course.todos?.[0];
  const items = todo ? todoItems(todo).items : [];
  const done = todo ? ticks(todoKey(course.id)) : null;
  const files = filesTile();
  const recorded = datedDays().filter(({ day }) => day.files.some((f) => f.kind === 'recording')).sort((x, y) => y.time - x.time)[0];
  const recording = recorded?.day.files.find((f) => f.kind === 'recording');
  const chat = lastChat(mentee.course);
  return `<h2 class="label" id="part-quick">Quick access</h2><div class="tiles">
    ${tile('button', 'type="button" data-new-session', 'blue', '<path d="M21 12V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7" /><path d="M16 2v4M8 2v4M3 10h18M19 16v6M16 19h6" />', 'New session', 'Pick a date and time')}
    ${tile('a', `href="${link('chat', mentee.course)}" data-chat-tile="${esc(mentee.course)}"`, 'green', TILE_ICONS.chat, `Message ${mentee.name?.split(' ')[0] || 'mentee'}`, chatNote(chat))}
    ${tile('a', `href="${files.href}" target="_blank" rel="noopener"`, 'violet', '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" /><path d="M12 17v-6M9 13.5 12 11l3 2.5" />', "Add today's files", files.note)}
    ${tile('a', `href="${page}" data-part="assignments"`, 'red', TILE_ICONS.clip, 'Assignments', left === undefined ? 'See where they stand' : left ? `${left} pending` : 'All submitted')}
    ${tile('a', `href="${page}" data-part="todos"`, 'amber', TILE_ICONS.list, 'To do list', items.length && !member ? 'See how it is going' : items.length ? `${items.filter((item) => done.has(item.key)).length} of ${items.length} done` : 'Nothing to do yet')}
    ${recording ? tile('a', openAttrs(recording), 'grey', TILE_ICONS.play, 'Latest recording', `${short(describe(recorded.track).title)} · ${shortDate(recorded.time)}`)
      : tile('a', 'href="#sessions"', 'grey', TILE_ICONS.play, 'Recordings', 'None yet')}
  </div>`;
}
// The mentee's shortcuts, under the latest session.
function menteeTilesHtml() {
  const open = (course.assignments ?? []).filter((t) => statusOf(t) !== 'done');
  const task = open.length ? defaultTask(open) : null;
  const due = task && dueOf(task);
  const todo = course.todos?.[0];
  const items = todo ? todoItems(todo).items : [];
  const done = todo ? ticks(todoKey(course.id)) : null;
  const noted = datedDays().filter(({ day }) => sortFiles(day).notes).sort((x, y) => y.time - x.time)[0];
  return `<h2 class="label" id="part-quick">Quick access</h2><div class="tiles two">
    ${tile('a', 'href="#todo"', 'amber', TILE_ICONS.list, 'To do list', items.length ? `${items.filter((item) => done.has(item.key)).length} of ${items.length} done` : 'Nothing to do yet')}
    ${tile('a', 'href="#assignments"', 'red', TILE_ICONS.clip, 'Submit work', !task ? 'All submitted' : `${pad(task.number)} ${!due ? 'is open' : statusOf(task) === 'late' ? 'is overdue' : `due ${new Date(due).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')}`}`)}
    ${me ? tile('a', `href="${link('chat', course.id)}" data-chat-tile="${esc(course.id)}"`, 'green', TILE_ICONS.chat, 'Message Akshay', chatNote(lastChat(course.id))) : ''}
    ${noted ? tile('a', openAttrs(sortFiles(noted.day).notes), 'blue', TILE_ICONS.note, 'Latest notes', `${short(describe(noted.track).title)} · ${shortDate(noted.time)}`)
      : tile('a', 'href="#sessions"', 'blue', TILE_ICONS.note, 'Notes', 'None yet')}
  </div>`;
}

const chatNote = (chat) => (chat?.unread ? `${chat.unread} new ${chat.unread === 1 ? 'message' : 'messages'}` : chat?.last || 'Open the chat');

// The chat's tile follows the chat itself.
document.addEventListener('chats', () => {
  const tile = main.querySelector('[data-chat-tile]');
  if (tile) tile.querySelector('small').textContent = chatNote(lastChat(tile.dataset.chatTile));
});

// A shortcut to one part of a page: which part to go to once that page is drawn.
let part = '';
function goToPart() {
  // A session Buddy pointed to.
  const day = part.startsWith('day-') && document.getElementById(part);
  if (day) {
    part = '';
    day.scrollIntoView({ block: 'center' });
    day.classList.add('found');
    return;
  }
  const heading = part && document.getElementById(`part-${part}`);
  if (heading) heading.scrollIntoView();
  if (heading && part === 'quick') heading.nextElementSibling.classList.add('found');
  part = '';
}
main.addEventListener('click', (event) => {
  const from = event.target.closest('[data-session]');
  if (from) { part = `day-${from.dataset.session}`; filter = 'all'; }
});
// What Buddy knows of the course: each session's name and the names of its files.
function sessionNames(id) {
  const known = course?.id === id ? course : store.get(savedKey(id), null);
  const names = store.get(`names:${id}`, {});
  return (known?.tracks ?? []).flatMap((track) => track.days.filter((day) => day.files.length).map((day) => {
    const key = `${track.id}/${day.key}`;
    const title = names[key] || day.title;
    return { key, label: `${short(describe(track).title)} Day ${day.n}${title ? `: ${title}` : ''}`, about: day.files.map((f) => f.name).join(', ') };
  })).slice(-80);
}
main.addEventListener('click', (event) => {
  const tile = event.target.closest('.tile');
  if (!tile) return;
  part = tile.dataset.part ?? '';
  if ('newSession' in tile.dataset) { if (canSchedule) openSession(); else toast('Scheduling is not ready yet. Try again in a moment.'); }
});

function reviewHtml() {
  setHead('Home', festive() ? pageLine() : today());
  if (teamLoading) return `${tilesHtml()}${callsHtml()}`;
  const waiting = team.flatMap((m) => m.submissions.filter((s) => !s.feedback).map((s) => ({ ...s, mentee: m })));
  const pending = team.flatMap((m) => (m.tasks ?? []).filter((t) => !m.submissions.some((s) => s.assignment === t.id)).map((t) => ({ ...t, mentee: m })));
  return `${wishesHtml(me, team)}${todayAttendHtml()}${requestsHtml()}<section class="panel"><div class="line"><span>Waiting for you</span><small>${waiting.length === 1 ? '1 submission' : `${waiting.length} submissions`}</small></div>${pixel(String(waiting.length), 8)}</section>
    ${waiting.map((s) => `<section class="card latest"><p class="meta who">${face(s.mentee)}<b>${esc(s.mentee.name)}</b> · ${esc(stamp(s.at))}</p><h2>${esc(s.name ?? 'Assignment')}</h2>
      <div class="row"><button class="btn primary" type="button" data-review="${esc(s.assignment)}" data-mentee="${esc(s.mentee.email)}">Review</button><a class="btn" href="${esc(s.url)}" target="_blank" rel="noopener">Open link${NEW_TAB}</a></div></section>`).join('')}
    ${tilesHtml()}
    ${pending.length ? `<h2 class="label">Still pending</h2><ul class="list">${pending.map((t) => row(pad(t.number), t.name, `${t.mentee.name} · ${t.due ? `due ${stamp(t.due)}` : 'open'}`, `href="${link('mentees', t.mentee.course)}"`, t.due && Date.parse(t.due) - Date.now() < SOON)).join('')}</ul>` : ''}
    ${callsHtml()}`;
}

// When a mentee last opened Daybook.
function lastOpened(iso) {
  if (!iso) return 'Not signed in yet';
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 2) return 'Active just now';
  if (minutes < 60) return `Active ${minutes} min ago`;
  if (minutes < 24 * 60) return `Active ${Math.floor(minutes / 60)} h ago`;
  return `Active ${stamp(iso)}`;
}

function menteesHtml() {
  setHead('Mentees', today());
  if (teamLoading) return '<p class="note" role="status">Loading your mentees.</p>';
  return `<ul class="list">${team.map((m) => `<li><a class="item who" href="${link('mentees', m.course)}">${face(m)}<span><b>${esc(m.name)}</b><small>${esc(lastOpened(m.seen))} · ${m.progress.done?.length ?? 0} ${m.progress.done?.length === 1 ? 'session' : 'sessions'} completed</small></span>${OUT}</a></li>`).join('')}</ul>`;
}

const state = (done) => `<b class="tag ${done ? 'ok' : 'no'}">${done ? 'Done' : 'Not yet'}</b>`;

// One mentee's course as they have left it. Nothing here can be ticked.
function menteeHtml() {
  const member = team.find((m) => m.course === course.id);
  const name = member?.name ?? menteeFor(course.id).name;
  wireAbout(me, toast);
  setHead(name, teamLoading ? today() : lastOpened(member?.seen));
  if (teamLoading) return '<p class="note" role="status">Loading their work.</p>';
  const tasks = [...(course.assignments ?? [])].sort((a, b) => a.number - b.number);
  const assignments = tasks.map((task) => {
    const sent = member?.submissions.find((s) => s.assignment === task.id);
    const note = sent ? `Submitted ${stamp(sent.at)}${sent.feedback ? ' · reviewed' : ''}` : task.due ? `Due ${stamp(task.due)}` : 'Open';
    const inner = `<em>${pad(task.number)}</em><span><b>${esc(task.name)}</b><small${!sent && statusOf(task) !== 'open' ? ' class="urgent"' : ''}>${esc(note)}</small></span>`;
    return sent ? `<li><button type="button" class="item who" data-review="${esc(task.id)}" data-mentee="${esc(member.email)}">${inner}<b class="tag blue">${sent.feedback ? 'Edit' : 'Review'}</b></button></li>`
      : `<li><div class="item">${inner}</div></li>`;
  }).join('');
  const done = ticks(todoKey(course.id));
  const todos = (course.todos ?? []).map((todo, i) => `<h2 class="label"${i ? '' : ' id="part-todos"'}>${esc(todo.name)}</h2><ul class="list">${todoItems(todo).items.map((item) => `<li><div class="item"><span><b>${esc(item.text)}</b></span>${state(done.has(item.key))}</div></li>`).join('')}</ul>`).join('');
  const held = doneSet(course.id);
  const sessions = course.tracks.map((track) => `<section class="panel">${progressHtml(track, describe(track).title)}</section>
    <ol class="list sessions">${track.days.filter((day) => day.files.length).reverse().map((day) => {
    const { notes, slides } = sortFiles(day);
    const chip = (file, text, kind, icon) => (file ? `<a class="btn small k-${kind}" ${openAttrs(file)}>${icon}${text}${NEW_TAB}</a>` : '');
    return `<li class="session"><em aria-hidden="true">${pad(day.n)}</em><div><h3>${esc(dayTitle(day))}</h3><div class="row">${chip(slides, 'Slides', 'slides', SLIDES_ICON)}${chip(notes, 'Notes', 'notes', NOTES_ICON)}</div></div>${state(held.has(`${track.id}/${day.key}`))}</li>`;
  }).join('')}</ol>`).join('');
  return `<a class="btn primary wide" href="${link('chat', course.id)}">Chat with ${esc(name)}</a>
    <h2 class="label" id="part-attendance">Attendance</h2>${monthAttendHtml()}
    <h2 class="label">Profile</h2>${menteeAboutHtml(course.id, name.split(' ')[0])}
    ${assignments ? `<h2 class="label" id="part-assignments">Assignments</h2><ul class="list">${assignments}</ul>` : ''}${todos}<h2 class="label">Sessions</h2>${sessions}`;
}

// The mentor's Sessions page: the calls ahead and every day's files. No ticks, those belong to the mentee.
function mentorSessionsHtml(track) {
  setHead('Sessions', track ? describe(track).title : today());
  const pick = (items, label) => (items.length < 2 ? '' : `<nav class="chips" aria-label="${label}">${items.map(([id, name, on]) => `<a class="chip" href="${link('sessions', id)}"${on ? ' aria-current="true"' : ''}>${esc(name)}</a>`).join('')}</nav>`);
  const mentees = pick(me.mentees.map((m) => [m.course, m.name, m.course === course.id]), 'Mentee');
  if (!track) return mentees + callsHtml() + NONE;
  // The course switch and the file filter share one row.
  const tracks = course.tracks.length < 2 ? '' : `<nav class="switch" aria-label="Course">${course.tracks.map((t) => `<a href="${link('sessions', t.id)}"${t === track ? ' aria-current="true"' : ''}>${esc(describe(t).title.replace(/ mentorship$/i, ''))}</a>`).join('')}</nav>`;
  const days = track.days.filter((day) => filter === 'all' || day.files.some((f) => f.kind === filter)).reverse();
  const filters = Object.entries(FILTERS).filter(([key]) => key !== 'todo').map(([key, name]) => `<button type="button" class="chip" data-filter="${key}" aria-pressed="${key === filter}">${name}</button>`).join('');
  return `${mentees}${callsHtml()}<h2 class="label">All sessions</h2>
    <div class="toolbar">${tracks}<div class="chips" role="group" aria-label="Show">${filters}</div></div>
    <ol class="list sessions">${days.map((day) => sessionHtml(track, day)).join('') || '<li class="next">Nothing here.</li>'}</ol>`;
}

// The mentor's navbar: Review, Mentees, Sessions and Chats.
function mentorNav() {
  const tabs = $('tabs');
  if (tabs.classList.contains('mentor')) return;
  tabs.classList.add('mentor');
  const nav = tabs.querySelector('nav');
  const icon = (paths) => `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const home = nav.querySelector('[data-page="home"] svg').outerHTML;
  nav.innerHTML = `<a href="#" data-page="home">${home}<span>Home</span></a>
    <a href="#mentees" data-page="mentees">${icon('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />')}<span>Mentees</span></a>
    <a href="#sessions" data-page="sessions">${icon('<rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />')}<span>Sessions</span></a>`;
}

const menteeFor = (folder) => me.mentees.find((m) => m.course === folder) ?? me.mentees[0];

async function loadTeam() {
  // Names and photos came with the sign-in.
  team = (await call('/api/work')).mentees.map((m) => ({ ...me.mentees.find((x) => x.email === m.email), ...m }));
  team.forEach((m) => keep(m.course, m));
}

function openName(item) {
  const [trackId, key] = item.split('/');
  const day = course.tracks.find((t) => t.id === trackId)?.days.find((d) => d.key === key);
  if (!day) return;
  $('naming').dataset.item = item;
  $('naming').dataset.course = course.id;
  $('naming-meta').textContent = [dayLabel(day), day.date].filter(Boolean).join(' · ');
  $('naming-text').value = day.named || day.title || '';
  $('naming-error').textContent = '';
  $('naming').showModal();
  $('naming-text').focus();
}

async function saveName(button) {
  const { item, course: folder } = $('naming').dataset;
  if (button.disabled) return;
  button.disabled = true;
  try {
    const { name } = await call('/api/work', { action: 'name', course: folder, item, name: $('naming-text').value });
    const names = store.get(`names:${folder}`, {});
    if (name) names[item] = name; else delete names[item];
    store.set(`names:${folder}`, names);
    $('naming').close();
    route();
    toast(name ? 'Session named.' : 'Name removed.');
  } catch {
    $('naming-error').textContent = 'Not saved. Check your connection and try again.';
  } finally {
    button.disabled = false;
  }
}

function openReview(assignment, email) {
  const mentee = team.find((m) => (email ? m.email === email : m.course === course?.id));
  const item = mentee?.submissions.find((s) => s.assignment === assignment);
  if (!item) return;
  $('review').dataset.id = item.id;
  $('review-meta').textContent = `${mentee.name} · submitted ${stamp(item.at)}`;
  $('review-title').textContent = item.name ?? 'Assignment';
  $('review-link').href = item.url;
  $('review-text').value = item.feedback ?? '';
  $('review-error').textContent = '';
  $('review').querySelector(`[value="${item.verdict ?? 'changes'}"]`).checked = true;
  $('review').showModal();
}

async function sendFeedback(button) {
  const feedback = $('review-text').value.trim();
  if (!feedback) return ($('review-error').textContent = 'Write a note first.');
  button.disabled = true;
  try {
    const { mailed } = await call('/api/work', { action: 'feedback', id: Number($('review').dataset.id), feedback, verdict: $('review').querySelector('[name="verdict"]:checked').value });
    await loadTeam();
    $('review').close();
    toast(mailed ? 'Feedback sent.' : 'Saved. The email did not send.');
    route();
  } catch {
    $('review-error').textContent = 'That did not save. Try again.';
  }
  button.disabled = false;
}

// Scheduling is offered once the mentor's Apps Script can do it.
let canSchedule = false;

async function checkScheduling() {
  try { canSchedule = (await call('/api/session')).ready; } catch { return; }
  if (canSchedule && readHash()[0] === 'sessions') $('new-session').hidden = false;
}

const radios = (name, items, checked) => items.map(([value, text]) => `<label><input type="radio" name="${name}" value="${esc(value)}"${value === checked ? ' checked' : ''}><span class="chip">${esc(text)}</span></label>`).join('');
const picked = (name) => $('session').querySelector(`[name="${name}"]:checked`)?.value;
const defaultTitle = (courseTitle) => `${courseTitle} 1:1`;

function sessionNote() {
  const name = menteeFor(picked('mentee')).name;
  $('session-note').textContent = `Adds it to your calendar with a Meet link. ${name} gets an invite.`;
}

function openSession() {
  const track = course?.tracks.find((t) => t.id === shownTrack);
  const chosen = (COURSES.find((c) => track && c.match.test(track.name)) ?? COURSES[0]).title;
  $('session-mentees').innerHTML = radios('mentee', me.mentees.map((m) => [m.course, m.name]), menteeFor(course?.id).course);
  $('session-courses').innerHTML = radios('track', COURSES.map((c) => [c.title, c.title.replace(/ mentorship$/i, '')]), chosen);
  $('session-title').value = defaultTitle(chosen);
  // Tomorrow, in the mentor's own time zone.
  const next = new Date(Date.now() + 86_400_000);
  $('session-date').value = `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
  $('session-date').min = new Date().toLocaleDateString('en-CA');
  $('session-time').value ||= '19:30';
  $('session-text').value = '';
  $('session-error').textContent = '';
  sessionNote();
  $('session').showModal();
}

async function schedule(button) {
  const title = $('session-title').value.trim();
  const start = new Date(`${$('session-date').value}T${$('session-time').value}`);
  const fail = (text) => ($('session-error').textContent = text);
  if (!title) return fail('Give the session a title.');
  if (!(start > Date.now())) return fail('Pick a date and time that are still ahead.');
  fail('');
  button.disabled = true;
  button.textContent = 'Scheduling…';
  try {
    await call('/api/session', { mentee: picked('mentee'), course: picked('track'), title, description: $('session-text').value.trim(), start: start.toISOString(), minutes: Number(picked('length')) });
    $('session').close();
    toast('Scheduled. It shows here in a minute or two.');
    setTimeout(() => route({ force: true }), 70_000);
  } catch {
    fail('That did not schedule. Check your calendar before trying again.');
  }
  button.disabled = false;
  button.textContent = 'Schedule and invite';
}

function renderSignIn() {
  document.title = 'Sign in | Daybook';
  setHead('Daybook', 'A little better, every day.');
  $('tabs').hidden = true;
  $('profile').hidden = true;
  $('find').hidden = true;
  $('foot').textContent = '';
  main.innerHTML = `<div class="signin"><img src="/logo.svg" alt="" width="96" height="72"><div id="google"></div>
    <p class="err" id="signin-error" role="alert"></p><p class="note">${wasIn ? 'Sign in to carry on. Your work is saved.' : 'Only people Akshay has added can open it.'}</p></div>`;
  googleButton($('google'), clientId, (code, email) => (code === 'not_invited' ? renderWrongAccount(email) : ($('signin-error').textContent = code === 'offline' ? 'Google sign-in could not load. Check your connection.' : 'Could not sign in. Try again.')));
}

let wasIn = false; // signed in here before, and no longer

function renderWrongAccount(email) {
  document.title = 'Another account | Daybook';
  document.body.classList.add('blocked');
  main.innerHTML = stateHtml('lost', "This account isn't on Daybook", `You signed in${email ? ` as <b>${esc(email)}</b>` : ''}. Use the account Akshay added, or ask Akshay to add this one.`,
    '<button type="button" class="btn primary wide" id="use-other">Use another account</button><button type="button" class="btn wide" id="ask-in">Ask Akshay</button>');
  $('use-other').addEventListener('click', () => {
    window.google?.accounts.id.disableAutoSelect();
    document.body.classList.remove('blocked');
    renderSignIn();
  });
  $('ask-in').addEventListener('click', async () => {
    const text = `Hi Akshay, please add ${email || 'my Google account'} to Daybook.`;
    try {
      if (navigator.share) return await navigator.share({ text });
      await navigator.clipboard.writeText(text);
      toast('Message copied. Paste it to Akshay.');
    } catch { /* closed without sharing */ }
  });
}

// Signed out while the app was open: signing in again happens on top, so nothing typed is lost.
document.addEventListener('signed-out', async () => {
  if (!me || document.querySelector('.again')) return;
  document.body.insertAdjacentHTML('beforeend', `<dialog class="search sheet popup again" aria-labelledby="again-head">
    <h2 id="again-head">Sign in to carry on</h2><p class="note">You have been signed out. What you typed is still here, and you stay on this page.</p>
    <div id="again-google"></div><p class="err" role="alert"></p></dialog>`);
  const box = document.querySelector('.again');
  const state = await call('/api/auth').catch(() => null);
  if (!state?.clientId || state.user) return box.remove();
  box.addEventListener('close', () => box.remove());
  box.showModal();
  googleButton($('again-google'), state.clientId, (code, email) => {
    if (code === 'not_invited') { box.close(); renderWrongAccount(email); } else box.querySelector('.err').textContent = 'Could not sign in. Try again.';
  }, (user) => {
    if (user.email !== me.email) return location.reload();
    box.close();
    catchUp();
  });
});

// Before the first session there is nothing to list, so say what will come and when.
function firstDayHtml() {
  const [next] = comingUp();
  return stateHtml('happy', 'Your first page is blank', 'Slides, notes and recordings show here after your first session.',
    `${next ? `<div class="card first-session"><small>First session</small><b>${esc(next.course)}</b><span>${when(next.start, next.end)}</span></div>` : ''}<a class="btn primary wide" href="#chat">Say hello to Akshay</a>`);
}

function homeHtml(track) {
  setHead('Today', festive() ? pageLine() : today());
  if (!track && me && !mentor()) return firstDayHtml();
  return track ? (me && !mentor() ? birthdayHtml(me) : '') + monthHtml() + latestHtml(track) + menteeTilesHtml() + upNextHtml() : NONE + upNextHtml();
}

// With a title, the block is headed by the course name and has no switcher.
function progressHtml(track, title) {
  const { days } = describe(track);
  const done = doneSet(course.id);
  const count = track.days.filter((day) => done.has(`${track.id}/${day.key}`)).length;
  const blocks = Array.from({ length: days }, (_, i) => {
    const day = track.days.find((d) => i + 1 >= d.n && i + 1 <= (d.to ?? d.n));
    const state = day && done.has(`${track.id}/${day.key}`) ? 'on' : day?.files.length ? 'held' : '';
    return `<i class="${state}"></i>`;
  }).join('');
  const switcher = title || course.tracks.length < 2 ? '' : `<nav class="switch" aria-label="Courses">${course.tracks.map((t) => `<a href="${link(course.id, t.id)}"${t === track ? ' aria-current="true"' : ''}>${esc(describe(t).title.replace(/ mentorship$/i, ''))}</a>`).join('')}</nav>`;
  return `<div class="line"><span>${esc(title ?? 'Progress')}</span>${switcher}</div>${pixel(`${count}/${days}`, 7)}
    <p class="sub">${count} of ${days} days completed</p><div class="blocks" aria-hidden="true">${blocks}</div>`;
}

const FILTERS = { all: 'All', slides: 'Slides', notes: 'Notes', todo: 'To catch up' };

function sessionsHtml(track) {
  setHead('Sessions', track ? describe(track).title : today());
  const extras = !course.extras.length ? '' : `<h2 class="label">More resources</h2>
    <ul class="list">${course.extras.map((f) => `<li><a class="item" ${openAttrs(f)}><span>${esc(f.name)}</span>${NEW_TAB}${OUT}</a></li>`).join('')}</ul>`;
  if (!track) return (me && !mentor() ? firstDayHtml() : NONE) + extras;
  const done = doneSet(course.id);
  const days = track.days.filter((day) => filter === 'all' || (filter === 'todo' ? day.files.length && !done.has(`${track.id}/${day.key}`) : day.files.some((f) => f.kind === filter))).reverse();
  return `<section class="panel" id="progress">${progressHtml(track)}</section>
    <div class="chips" role="group" aria-label="Show">${Object.entries(FILTERS).map(([key, name]) => `<button type="button" class="chip" data-filter="${key}" aria-pressed="${key === filter}">${name}</button>`).join('')}</div>
    <ol class="list sessions">${days.map((day) => sessionHtml(track, day, done)).join('') || '<li class="next">Nothing here.</li>'}</ol>${extras}`;
}

function dayLabel(day) {
  return `Day ${pad(day.n)}${day.to ? `-${pad(day.to)}` : ''}`;
}

const dayTitle = (day) => day.named || day.title || day.date || `Session ${day.n}`;

// The mentor's names sit beside the folder's own, so a new copy from Drive still compares equal.
function applyNames() {
  const names = store.get(`names:${course.id}`, {});
  for (const track of course.tracks) for (const day of track.days) day.named = names[`${track.id}/${day.key}`];
  const extensions = extensionsFor(course.id);
  for (const task of course.assignments ?? []) {
    const moved = extensions[task.id]?.moved;
    task.moved = moved && Date.parse(moved) > Date.parse(task.due) ? moved : undefined;
  }
}
const extensionsFor = (courseId) => store.get(`ext:${courseId}`, {});
const dueOf = (task) => task.moved || task.due;
const asDrive = (value) => JSON.stringify(value, (key, v) => (key === 'named' || key === 'moved' ? undefined : v));
const PEN = svg('<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />');

// What a file is shows before its name is read: slides first, then notes, then everything else.
const fileIcon = (paths) => `<svg class="kind" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const SLIDES_ICON = fileIcon('<rect x="3" y="4" width="18" height="12" rx="2" /><path d="M12 16v4M8 20h8" />');
const NOTES_ICON = fileIcon('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M8 13h8M8 17h6" />');
const PLAY_ICON = fileIcon('<polygon points="7 4 20 12 7 20" />');
const ASSIGNMENT_ICON = fileIcon('<rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01" />');
// A file that is work to do stands apart from the day's reading.
// Recordings all read "Watch Recording", numbered when a day has more than one.
const recordingText = (file, files) => {
  const all = files.filter((f) => f.kind === 'recording');
  return all.length > 1 ? `Watch Recording · Part ${all.indexOf(file) + 1}` : 'Watch Recording';
};
// A bonus deck gets its own gift card, matching the email that announces it.
const bonusCard = (f) => `<a class="bonus" ${openAttrs(f)}><span><small>Bonus deck</small><b>${esc(f.name.replace(/^bonus( deck)?[\s:_–—-]+/i, '') || f.name)}</b><em>Open</em></span><img src="/v2/bonus.svg" alt="" width="128" height="95">${NEW_TAB}</a>`;
const STAR_ICON = fileIcon('<path d="M12 2.8l2.8 5.8 6.4.9-4.6 4.5 1.1 6.3L12 17.3l-5.7 3 1.1-6.3-4.6-4.5 6.4-.9z" fill="currentColor" />');
const importantRow = (f) => `<a class="btn small file k-star" ${openAttrs(f)}>${STAR_ICON}<span><small>Important</small>${esc(f.name)}</span>${NEW_TAB}${OUT}</a>`;
const fileRow = (f, i, files) => {
  if (f.bonus) return bonusCard(f);
  if (f.important) return importantRow(f);
  const task = f.kind === 'assignment';
  return `<a class="btn small file ${task ? 'k-assign' : f.kind === 'recording' ? 'k-record' : 'k-rest'}" ${openAttrs(f)}>${task ? ASSIGNMENT_ICON : f.kind === 'recording' ? PLAY_ICON : otherIcon(f)}<span>${f.kind === 'recording' ? recordingText(f, files) : esc(f.name)}</span>${NEW_TAB}${OUT}</a>`;
};
const otherIcon = (file) => (/record/i.test(file.name) || /video/.test(file.mime ?? '') ? PLAY_ICON : NOTES_ICON);

// Videos to watch after a session, picked by course and date.
const TUTORIALS = [
  { course: /\bUI\b/i, date: /^28(th)? Dec/i, url: 'https://www.youtube.com/watch?v=1SNZRCVNizg' },
  { course: /\bUI\b/i, date: /^31(st)? Dec/i, url: 'https://www.youtube.com/watch?v=WxSYc5afjDY' },
];
function watchHtml(track, day, label, size = '') {
  const video = TUTORIALS.find((v) => v.course.test(track.name) && v.date.test(day.date ?? ''));
  return video ? `<a class="btn ${size} k-watch" href="${video.url}" target="_blank" rel="noopener">${PLAY_ICON}Watch Tutorial<span class="sr"> for ${label}</span>${NEW_TAB}</a>` : '';
}

// After a session its slides, notes and recording arrive one at a time. Once one of them is in, the others
// show as processing, for the day of the session and two more, until that course's next session is held.
// A bonus deck is extra, so it is never waited for.
const EXPECTED = ['slides', 'notes', 'recording'];
function processing(track, day) {
  const now = Date.now();
  const today = new Date(now).setHours(0, 0, 0, 0);
  const time = parseDate(day.date ?? '');
  if (time === null || time > today || today - time > 2 * 86_400_000) return [];
  // An older session that is still missing a file is not getting one.
  const newer = track.days.some((d) => { const at = parseDate(d.date ?? ''); return d.files.length && at > time && at <= today; });
  if (newer) return [];
  // Files put there before the call is over do not start the wait.
  const running = time === today && (course.upcoming ?? []).some((s) => courseKey(s.course) === courseKey(track.name)
    && Date.parse(s.end) > now && new Date(s.start).setHours(0, 0, 0, 0) === today);
  const missing = EXPECTED.filter((kind) => !day.files.some((f) => f.kind === kind));
  return running || missing.length === EXPECTED.length ? [] : missing;
}
const processingHtml = (kind, label, size = '') => `<span class="btn ${size} soon processing${kind === 'recording' ? ' file' : ''}"><i aria-hidden="true"></i>${kind[0].toUpperCase()}${kind.slice(1)} processing<span class="sr"> for ${label}</span></span>`;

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

const action = (file, text, label, kind) => (file
  ? `<a class="btn k-${kind}" ${openAttrs(file)}>${kind === 'slides' ? SLIDES_ICON : NOTES_ICON}${text}<span class="sr"> for ${label}</span>${NEW_TAB}</a>`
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
  const dated = datedDays().filter(({ day, time }) => day.files.length && time <= Date.now());
  if (dated.length) {
    const newest = Math.max(...dated.map((s) => s.time));
    return dated.filter((s) => s.time === newest);
  }
  const day = fallback?.days.findLast((d) => d.files.length);
  return day ? [{ track: fallback, day }] : [];
}

function latestHtml(selected) {
  return findLatest(selected).map(({ track, day }, i) => {
    const label = dayLabel(day);
    const { notes, slides, others } = sortFiles(day);
    const waiting = processing(track, day);
    const main = (file, text, kind) => (!file && waiting.includes(kind) ? processingHtml(kind, label) : action(file, text, label, kind));
    const id = `latest-title-${i}`;
    return `<section class="card latest" aria-labelledby="${id}">
    <p class="meta"><b>${esc(describe(track).title)}</b> · ${label}</p>
    <h2 id="${id}">${esc(dayTitle(day))}</h2>
    <div class="row">${main(slides, 'Open slide deck', 'slides')}${main(notes, 'Notes', 'notes')}${watchHtml(track, day, label)}${waiting.includes('recording') ? processingHtml('recording', label) : ''}${others.filter((f) => f.kind === 'assignment' || f.important).map(fileRow).join('')}</div>
  </section>`;
  }).join('');
}

function sessionHtml(track, day, done) {
  const key = `${track.id}/${day.key}`;
  const label = dayLabel(day);
  const { notes, slides, others } = sortFiles(day);
  const named = day.named || day.title;
  const detail = [named && day.date, day.description].filter(Boolean).map(esc).join(' · ');
  // After a session the mentor names it here; a name already there is tapped to change it.
  const edit = mentor() && !done ? `data-name="${esc(key)}"` : '';
  const title = edit && named ? `<button type="button" class="rename" ${edit}>${esc(named)}<span class="sr">, change name</span></button>` : esc(dayTitle(day));
  const add = edit && !named ? `<button type="button" class="addname" ${edit}>${PEN}Add session name<span class="sr"> for ${label}</span></button>` : '';
  const chip = (file, text, kind, icon) => (file ? `<a class="btn small k-${kind}" ${openAttrs(file)}>${icon}${text}<span class="sr"> for ${label}</span>${NEW_TAB}</a>` : '');

  const waiting = processing(track, day);
  const soon = (kind) => (waiting.includes(kind) ? processingHtml(kind, label, 'small') : '');
  const newest = newestSession()?.day === day;
  return `<li class="session${newest ? ' newest' : ''}" id="day-${day.key}">
    <em aria-hidden="true">${pad(day.n)}</em>
    <div><h3><span class="sr">${label}: </span>${title}${newest ? ' <span class="newtag">Latest session</span>' : ''}</h3>${detail ? `<p>${detail}</p>` : ''}${add}
      <div class="row">${chip(slides, 'Slides', 'slides', SLIDES_ICON) || soon('slides')}${chip(notes, 'Notes', 'notes', NOTES_ICON) || soon('notes')}${watchHtml(track, day, label, 'small')}${soon('recording')}${others.map(fileRow).join('')}${day.files.length ? '' : '<small>Coming soon</small>'}</div></div>
    ${done ? `<label class="done"><input type="checkbox" data-done="${esc(key)}"${done.has(key) ? ' checked' : ''}><span class="sr">${label} completed</span></label>` : ''}
  </li>`;
}

// Search across sessions, assignments and things to do.
function searchHtml(query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || !course) return '';
  const match = (...parts) => words.every((word) => parts.join(' ').toLowerCase().includes(word));
  const rows = [
    ...course.tracks.flatMap((t) => t.days.filter((d) => match(dayTitle(d), dayLabel(d), d.description, d.date, ...d.files.map((f) => f.name)))
      .map((d) => row(pad(d.n), dayTitle(d), describe(t).title, `href="${link(course.id, t.id)}" data-found`))),
    ...(course.assignments ?? []).filter((a) => match('assignment', a.name, ...(a.steps ?? []).map((s) => s.title)))
      .map((a) => row(pad(a.number), a.name, 'Assignment', `href="#assignments" data-found="${esc(a.id)}"`)),
    ...(course.todos ?? []).flatMap((todo) => todoItems(todo).items.filter((item) => match(item.text, item.more))
      .map((item) => row('✓', item.text, todo.name, 'href="#todo" data-found'))),
  ];
  return rows.join('') || '<li class="next">Nothing found.</li>';
}

// What is in the way, in the notebook's words: [picture, title, text].
const PROBLEMS = {
  off: ['off', "I've come unplugged", "There's no internet right now. I'll be back the moment you are, and nothing you typed is lost."],
  busy: ['busy', 'Taking a quick nap', "Google Drive is busy. I'll wake up and try again by myself in a moment."],
  unknown: ['broke', 'Ouch, that was my fault', "Something broke on Daybook's side. Your work is safe, and your files still open in Drive."],
  broken: ['broke', 'Ouch, that was my fault', 'This page would not open. Your work is safe. If it happens again, send Akshay a screenshot.'],
  lost: ['lost', "I can't find that page", 'The link may be old or mistyped. Home has everything you need.'],
  not_shared: ['lost', "I can't open the folder", 'The Drive folder is no longer shared with Daybook. Akshay can share it again in Google Drive.'],
  bad_link: ['lost', 'That link does not look right', 'Copy the link of a Google Drive folder and paste it again.'],
  not_folder: ['lost', 'That link opens a file, not a folder', 'Paste the link of the folder that holds your Day 1, Day 2 folders.'],
};
const RETRY_IN = 20; // seconds, while Drive is busy
let retryTimer;
let retryWith = null; // what "Try again" does, when it is not simply loading the course

function renderProblem(code, detail = '', folder = '', again = null) {
  const [art, title, text] = PROBLEMS[code] ?? PROBLEMS.unknown;
  retryWith = again;
  document.title = `${title} | Daybook`;
  $('tabs').hidden = true;
  $('new-session').hidden = true;
  $('find').hidden = true;
  setHead('Daybook');
  document.body.classList.add('blocked');
  const button = (label) => `<button class="btn primary wide" type="button" data-retry>${label}</button>`;
  const drive = folder && folder !== SAMPLE && ['broke', 'busy'].includes(art) ? `<a class="btn wide" href="https://drive.google.com/drive/folders/${esc(folder)}" target="_blank" rel="noopener">Open files in Drive</a>` : '';
  const actions = code === 'lost' ? '<a class="btn primary wide" href="#">Go to Home</a><a class="btn wide" href="#sessions">See all sessions</a>'
    : button(art === 'busy' ? 'Try now' : 'Try again') + drive + (me || again ? '' : '<a class="btn wide" href="#setup">Use another folder</a>');
  main.innerHTML = stateHtml(art, title, text, actions, { off: 'Waiting for your connection…', busy: `Trying again in ${RETRY_IN} seconds`, broke: detail ? esc(detail) : '' }[art] ?? '');
  main.querySelector('h2').focus({ preventScroll: true });
  clearInterval(retryTimer);
  if (art === 'off') check();
  if (art !== 'busy') return;
  let left = RETRY_IN;
  retryTimer = setInterval(() => {
    left -= 1;
    if (left > 0) main.querySelector('.st-status span').textContent = `Trying again in ${left} second${left === 1 ? '' : 's'}`;
    else { clearInterval(retryTimer); route({ force: true }); }
  }, 1000);
}

const themePick = () => { try { return localStorage.getItem('theme') || 'dark'; } catch { return 'dark'; } };
const appearanceHtml = () => `<div class="appearance"><span>Appearance</span><div class="switch" role="group" aria-label="Appearance">${['light', 'dark', 'auto']
  .map((id) => `<button type="button" data-look="${id}" aria-pressed="${themePick() === id}">${id[0].toUpperCase()}${id.slice(1)}</button>`).join('')}</div></div>`;

function setLook(button) {
  try { localStorage.setItem('theme', button.dataset.look); } catch { /* private mode */ }
  window.applyTheme?.();
  button.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === button));
}

// Said once on each device, the first time it opens in the dark.
function tellDark() {
  if (document.documentElement.dataset.theme !== 'dark') return;
  try {
    if (localStorage.getItem('darkTold')) return;
    localStorage.setItem('darkTold', '1');
  } catch { return; }
  $('dark-new').showModal();
}

// Said once on each device: Home has shortcuts now. It comes after the other guides.
function tellHome() {
  try { if (localStorage.getItem('homeTold')) return tellBuddy(); } catch { return; }
  const shown = (mentor() ? [['blue', TILE_ICONS.note], ['green', TILE_ICONS.chat], ['red', TILE_ICONS.clip], ['grey', TILE_ICONS.play]] : [['amber', TILE_ICONS.list], ['red', TILE_ICONS.clip], ['green', TILE_ICONS.chat], ['blue', TILE_ICONS.note]])
    .map(([colour, icon]) => tile('span', '', colour, icon, '', '')).join('');
  document.body.insertAdjacentHTML('beforeend', `<dialog class="search sheet popup home-new" aria-labelledby="home-head">
    <div class="demo demo-home" aria-hidden="true">${shown}</div>
    <h2 id="home-head">Daybook has a new Home</h2>
    <p class="note">${mentor() ? 'Start a session, message your mentee, add files or check their work, all in one tap.' : 'Your to do list, submissions, chat and latest notes are now one tap away.'}</p>
    <button type="button" class="btn primary wide" data-to-home>Show me</button><button type="button" class="btn wide">Got it</button></dialog>`);
  const box = document.querySelector('.home-new');
  box.addEventListener('close', () => {
    try { localStorage.setItem('homeTold', '1'); } catch { /* private mode */ }
    box.remove();
  });
  box.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    event.stopPropagation();
    box.close();
    if (!('toHome' in button.dataset)) return;
    part = 'quick';
    if (location.hash.length > 1) location.hash = '';
    else goToPart();
  });
  box.showModal();
}

function renderProfile() {
  // A refresh must not redraw the form under someone's fingers.
  if ($('about-me')?.contains(document.activeElement)) return;
  document.title = 'Profile | Daybook';
  // The bar on the left stays; the one at the bottom of a phone goes.
  $('tabs').hidden = !me;
  $('tabs').classList.add('wide-only');
  $('tabs').querySelectorAll('nav a').forEach((a) => a.removeAttribute('aria-current'));
  $('profile').hidden = true;
  setHead('Profile', today());
  main.innerHTML = me ? `<div class="profile">${face(me)}<h2>${esc(me.name)}</h2><p>${esc(me.email)}</p>
      ${mentor() ? '' : aboutHtml(me)}
      <ul class="list"><li class="item"><span><b>Role</b><small>${mentor() ? 'Mentor' : 'Mentee'}</small></span></li></ul>
      ${notifyHtml({ always: true })}
      ${appearanceHtml()}
      <button class="btn wide" type="button" data-signout>Sign out</button></div>`
    : `<div class="profile">${face()}<h2>Preview.</h2><p>Sign-in is not switched on yet.</p><a class="btn wide" href="#">Back to Daybook</a></div>`;
  if (me) wireAbout(me, toast);
}

function renderSetup() {
  document.title = 'Daybook';
  $('tabs').hidden = true;
  setHead('Daybook', 'A little better, every day.');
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
  if (id === SAMPLE) return (await import('../sample.js')).default;
  const request = fetch(`/api/course?folder=${encodeURIComponent(id)}`);
  request.then(reached, missed);
  const res = await request;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw body.error ?? 'unknown';
  store.set(savedKey(id), body);
  store.set('last', id);
  store.set(`savedAt:${id}`, Date.now());
  return body;
}

function paint(page, trackId) {
  applyNames();
  $('brand').href = link(course.id);
  $('foot').innerHTML = `${course.id === SAMPLE ? 'Sample content. ' : `<a href="https://drive.google.com/drive/folders/${esc(course.id)}" target="_blank" rel="noopener">Drive folder ↗</a>`}${me ? `<a href="#chat">${mentor() ? 'Chats' : 'Chat with Akshay'}</a>` : '<a href="#setup">Use another folder</a>'}`;
  renderHome(page, trackId);
  $('profile').hidden = false;
  $('find').hidden = mentor();
}

// Which page an address means, which differs for the mentor.
const pageFor = (first, second) => {
  if (mentor()) return first === 'mentees' ? (second ? 'mentee' : 'mentees') : first === 'sessions' ? 'sessions' : '';
  return PAGES[first] ? first : second ? 'sessions' : '';
};

// `quiet` only looks for changes, and leaves the page alone if there are none.
async function route({ force = false, quiet = false } = {}) {
  const { classList } = document.body;
  if (quiet && classList.contains('blocked')) return; // nothing to refresh under a problem screen
  classList.remove('blocked');
  if (!quiet) $('new-session').hidden = true;
  clearInterval(retryTimer);
  if (clientId && !me) return (hideSplash(), renderSignIn());
  let [folder, trackId] = readHash();
  if (me) {
    $('chat').hidden = false;
    $('chat').toggleAttribute('aria-current', folder === 'chat');
    if (folder === 'chat') {
      hideSplash();
      $('find').hidden = true;
      $('profile').hidden = false;
      $('foot').textContent = '';
      return showChat({ main, me, course: trackId, setHead, toast, sessions: () => sessionNames(mentor() ? menteeFor(course?.id).course : me.course) });
    }
    leaveChat();
    checkUnread();
  }
  // #folder is home, #folder/track is that course's sessions, and the tabs are #todo, #assignments, #sessions.
  const page = pageFor(folder, trackId);
  // The mentor's pages name a mentee after the slash, if at all.
  // On Sessions the part after the slash can also be one of the mentee's courses.
  if (mentor() && folder !== 'profile') folder = folder === 'mentees' || (folder === 'sessions' && me.mentees.some((m) => m.course === trackId)) ? trackId ?? '' : '';
  if (PAGES[folder]) folder = '';
  if (folder === 'profile') {
    hideSplash();
    return renderProfile();
  }
  // An address nobody made, like a mistyped link.
  const [first] = readHash();
  if (me && !quiet && first && !PAGES[first] && !['mentees', 'setup', course?.id, me.course, ...(me.mentees ?? []).map((m) => m.course)].includes(first) && !asFolder(first)) {
    hideSplash();
    return renderProblem('lost');
  }
  // A mentee only ever opens their own course; the mentor opens a mentee's.
  const id = me ? (mentor() ? menteeFor(asFolder(folder) || course?.id).course : me.course)
    : asFolder(folder) || course?.id || store.get('last', '') || document.documentElement.dataset.start || 'setup';
  if (id === 'setup') {
    course = null;
    $('brand').href = '#setup';
    $('foot').textContent = '';
    hideSplash();
    $('profile').hidden = true;
    $('find').hidden = true;
    return renderSetup();
  }
  // Installing from here should open this course (see api/manifest.js).
  const manifest = id === SAMPLE || id === 'setup' ? '/api/manifest' : `/api/manifest?folder=${encodeURIComponent(id)}`;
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
  if (course && !quiet) {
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
    showSplash();
  }
  if (!force && Date.now() - fetchedAt < 20_000) return;

  // Show the saved copy first, then redraw only if Drive has changed.
  fetchedAt = Date.now();
  const before = asDrive(course);
  try {
    const fresh = await load(id);
    await splashSeen();
    const [first, nowTrack] = readHash();
    const nowFolder = PAGES[first] ? '' : asFolder(first);
    if (me && first === 'chat') { course = fresh; return; } // The chat stays on screen.
    if (!me && (nowFolder || id) !== id) return;
    course = fresh;
    applyNames();
    if (asDrive(fresh) !== before) draw(pageFor(first, nowTrack), nowTrack);
    hideSplash();
  } catch (error) {
    await splashSeen();
    const [now] = readHash();
    if (me && now === 'chat') { fetchedAt = 0; return; }
    if (!me && (PAGES[now] ? id : asFolder(now) || id) !== id) return;
    fetchedAt = 0;
    // A folder that is no longer shared must not keep showing from the saved copy.
    if (!course || fault || error === 'not_shared') {
      course = null;
      forget(id);
      $('profile').hidden = true;
      renderProblem(fault ? 'broken' : typeof error === 'string' ? error : isNetwork(error) ? 'off' : 'unknown', fault, id);
      hideSplash();
    }
  }
}

// Coming back to an open Daybook, say from Drive, brings in files added meanwhile. Not in the middle of something.
function lookAgain() {
  if (!course || document.visibilityState !== 'visible' || ['chat', 'profile', 'setup'].includes(readHash()[0])) return;
  if (document.querySelector('dialog[open]') || [...main.querySelectorAll('textarea, input:not([type="checkbox"], [type="radio"])')].some((el) => el === document.activeElement || el.value !== el.defaultValue)) return;
  route({ quiet: true });
}
addEventListener('focus', lookAgain);
document.addEventListener('visibilitychange', lookAgain);

// The strip that says there is no internet, and that it is back.
document.querySelector('.wrap > header').insertAdjacentHTML('afterend', '<div id="net" role="status" hidden></div>');
const WIFI = '<path d="M5 12.9a10 10 0 0 1 14 0M8.5 16.4a5 5 0 0 1 7 0M2 8.8a15 15 0 0 1 20 0M12 20h.01"/>';
const NO_WIFI = '<path d="M2 2l20 20M8.5 16.4a5 5 0 0 1 7 0M5 12.900a10 10 0 0 1 5.2-2.700M19 12.900a10 10 0 0 0-2-1.500M2 8.800a15 15 0 0 1 4.2-2.600M22 8.800a15 15 0 0 0-11.3-3.700M12 20h.01"/>';
let netTimer;
function strip(paths, title, line, tone) {
  $('net').className = tone;
  $('net').innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg><span><b>${title}</b><small>${line}</small></span>`;
  $('net').hidden = false;
}
function sayOffline() {
  if (!isOff()) return;
  clearTimeout(netTimer);
  const [first, second] = readHash();
  const at = store.get(`savedAt:${course?.id}`, 0);
  const seen = at && (new Date(at).toDateString() === new Date().toDateString() ? new Date(at).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }) : shortDate(at));
  strip(NO_WIFI, "You're offline", first === 'chat' ? (second === 'buddy' ? 'Buddy answers when you are back' : 'Messages send when you are back') : seen ? `Showing your saved copy from ${seen}` : 'Daybook reconnects on its own', 'is-off');
}
// Back again, or signed in again: send what waited, then look for what is new.
async function catchUp() {
  const waited = await Promise.allSettled([sendWaiting(), me && !mentor() ? sendTicks(me.course) : null]);
  if (course) await route({ force: true, quiet: true }).catch(() => {});
  return waited.every((w) => w.status === 'fulfilled' && w.value !== false) && !isOff();
}
document.addEventListener('net', async ({ detail: { off } }) => {
  if (off) return sayOffline();
  if ($('net').hidden === false) strip(WIFI, 'Back online', 'Catching up…', 'is-on');
  // A screen that was waiting for internet opens by itself.
  if (main.querySelector('.state.is-off')) (retryWith ?? (() => route({ force: true })))();
  else if (!me && $('google')) return location.reload();
  const done = await catchUp();
  if (isOff() || $('net').hidden) return;
  if (done) strip(WIFI, 'Back online', 'Everything is up to date', 'is-on');
  netTimer = setTimeout(() => { if (!isOff()) $('net').hidden = true; }, 3500);
});
addEventListener('hashchange', () => setTimeout(sayOffline));
// Files, videos and calls open outside Daybook, so they can only wait.
document.addEventListener('click', (event) => {
  if (!isOff() || !event.target.closest('a[target="_blank"], [data-view], [data-play]')) return;
  event.preventDefault();
  event.stopPropagation();
  toast('That needs internet. It opens once you are back.');
}, true);
sayOffline();

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').textContent = ''), 3000);
}

document.addEventListener('submit', (event) => {
  if (event.target.dataset.about) return; // profile.js saves these
  event.preventDefault();
  if (event.target.dataset.handin) return handIn(event.target);
  const input = $('folder');
  const id = folderId(input.value);
  input.setAttribute('aria-invalid', String(!id));
  $('folder-err').textContent = id ? '' : /\/(file|document|presentation|spreadsheets)\//.test(input.value) ? 'That is a file link. Paste the link of the folder instead.' : 'Paste a Google Drive folder link, such as https://drive.google.com/drive/folders/…';
  if (id) location.hash = link(id);
  else input.focus();
});

function toggle(key, value, on) {
  const set = ticks(key);
  if (on) set.add(value); else set.delete(value);
  store.set(key, [...set]);
  if (me) saveTick(course.id, key.split(':')[0], value, on).catch(() => toast('Saved here. It syncs when you are back online.'));
}

// A step was ticked: redraw its bar and count, and offer Submit once all are done.
function tick(box) {
  toggle(`steps:${course.id}`, box.dataset.step, box.checked);
  const card = box.closest('[data-task]');
  const boxes = [...card.querySelectorAll('[data-step]')];
  const count = boxes.filter((b) => b.checked).length;
  card.querySelector('.progress span').textContent = `${count} of ${boxes.length} done`;
  card.querySelector('.bars').innerHTML = segments(boxes.map((b) => b.checked));
  if (!card.querySelector('.sent')) card.querySelector('[data-open]').classList.toggle('primary', count === boxes.length);
}

document.addEventListener('change', ({ target }) => {
  if (target.name === 'verdict') return;
  if (target.name === 'newdate') return void (target.closest('[data-propose]').querySelector('[data-ask]').textContent = askText(target.value));
  if (mentor() && target.type === 'checkbox') {
    target.checked = !target.checked;
    return toast('Only your mentee can tick this.');
  }
  if (target.dataset.step) return tick(target);
  if (target.dataset.todo) {
    toggle(todoKey(course.id), target.dataset.todo, target.checked);
    const boxes = [...main.querySelector('.list').querySelectorAll('[data-todo]')];
    const left = boxes.filter((b) => !b.checked).length;
    const panel = main.querySelector('[data-todos]');
    panel.querySelector('.tag').textContent = left ? `${left} left` : 'All done';
    panel.querySelector('.bars').innerHTML = segments(boxes.map((b) => b.checked));
    return;
  }
  if (!target.dataset.done) return;
  toggle(doneKey(course.id), target.dataset.done, target.checked);
  $('progress').innerHTML = progressHtml(course.tracks.find((t) => t.id === shownTrack));
});

$('find').addEventListener('click', () => {
  $('results').innerHTML = searchHtml($('query').value);
  $('search').showModal();
  $('query').select();
});
$('query').addEventListener('input', () => ($('results').innerHTML = searchHtml($('query').value)));
$('search').addEventListener('click', ({ target }) => {
  const found = target.closest('[data-found]');
  if (found?.dataset.found) pickedTask = found.dataset.found;
  if (found || target.closest('[data-close]')) $('search').close();
  // The same page would not redraw on its own.
  if (found && found.getAttribute('href') === location.hash) route();
});

document.addEventListener('click', (event) => {
  const more = event.target.closest('[data-more]');
  if (more) {
    const open = more.getAttribute('aria-expanded') !== 'true';
    more.setAttribute('aria-expanded', open);
    more.nextElementSibling.hidden = !open;
    return;
  }
  const file = event.target.closest('a[data-preview]');
  if (file && !(event.metaKey || event.ctrlKey || event.shiftKey)) {
    event.preventDefault();
    return openViewer(file);
  }
  const hit = event.target.closest('[data-jump], [data-retry], [data-skip], [data-sample], [data-open], [data-pick], [data-locked], [data-filter], [data-review], [data-view], [data-name], [data-ask], [data-change], [data-decide], [data-look], [data-signout], [data-notify], [data-up], [data-mark], [data-day]');
  if (!hit) return;
  event.preventDefault();
  if (hit.dataset.mark) markDay(hit);
  else if (hit.dataset.day) { pickedDay = Number(hit.dataset.day); refreshDays(); }
  else if (hit.dataset.review) openReview(hit.dataset.review, hit.dataset.mentee);
  else if ('up' in hit.dataset) scrollTo({ top: 0, behavior: 'smooth' });
  else if (hit.dataset.look) setLook(hit);
  else if (hit.dataset.name) openName(hit.dataset.name);
  else if ('ask' in hit.dataset) propose(hit);
  else if ('change' in hit.dataset) hit.closest('[data-request]').querySelector('.other').hidden = false;
  else if (hit.dataset.decide) decide(hit);
  else if (hit.dataset.view) {
    course = null;
    const { course: folder } = team.find((m) => m.email === hit.dataset.view);
    me.mentees.sort((a, b) => (b.course === folder) - (a.course === folder));
    location.hash = 'sessions';
  } else if ('signout' in hit.dataset) { own.signedOut(); signOut(); }
  else if ('notify' in hit.dataset) {
    const line = hit.closest('.notify');
    enablePush().then((state) => {
      if (state === 'on') toast('Notifications are on.');
      line.outerHTML = notifyHtml({ always: readHash()[0] === 'profile' });
    }, () => toast('Notifications could not be turned on. Try again.'));
  }
  else if (hit.dataset.locked) {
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
  } else if (hit.dataset.filter) {
    filter = hit.dataset.filter;
    renderHome('sessions');
    main.querySelector(`[data-filter="${filter}"]`).focus({ preventScroll: true });
  } else if ('retry' in hit.dataset) (retryWith ?? (() => route({ force: true })))();
  else if ('skip' in hit.dataset) main.focus();
  else toast('This is a sample. With your folder, the file opens from Google Drive.');
});

window.addEventListener('hashchange', (event) => {
  // Switching course keeps your place; moving to another page starts at the top.
  const pageOf = (url) => { const [a, b] = new URL(url).hash.slice(1).split('/'); return PAGES[a] || a === 'profile' ? a : a === 'chat' ? `chat/${b}` : b ? 'sessions' : a; };
  route();
  if (pageOf(event.oldURL) !== pageOf(event.newURL)) scrollTo(0, 0);
  goToPart();
});

// A phone can keep an older copy of the page than of this script. Drop the copies and load once more.
$('review-send').addEventListener('click', ({ currentTarget }) => sendFeedback(currentTarget));
$('review-close').addEventListener('click', () => $('review').close());
$('dark-keep').addEventListener('click', () => $('dark-new').close());
$('dark-light').addEventListener('click', () => {
  $('dark-new').close();
  location.hash = 'profile';
});
$('naming-send').addEventListener('click', ({ currentTarget }) => saveName(currentTarget));
$('naming-close').addEventListener('click', () => $('naming').close());
$('naming-text').addEventListener('keydown', (event) => { if (event.key === 'Enter') saveName($('naming-send')); });
$('new-session').addEventListener('click', openSession);
$('viewer-close').addEventListener('click', () => $('viewer').close());
$('viewer').addEventListener('close', viewerClosed);
$('viewer-info').addEventListener('click', ({ target }) => {
  const row = target.closest('[data-play]');
  if (!row || row.hasAttribute('aria-current')) return;
  play(row.dataset.play);
  $('viewer-info').querySelector('[aria-current]').focus({ preventScroll: true });
});
window.addEventListener('popstate', () => { if ($('viewer').open) $('viewer').close(); });
$('session-close').addEventListener('click', () => $('session').close());
$('session-send').addEventListener('click', ({ currentTarget }) => schedule(currentTarget));
// A title nobody has typed over follows the course.
$('session').addEventListener('change', ({ target }) => {
  if (target.name === 'mentee') sessionNote();
  if (target.name === 'track' && COURSES.some((c) => defaultTitle(c.title) === $('session-title').value)) $('session-title').value = defaultTitle(target.value);
});

// Draws again once something has arrived, without disturbing a chat or anything being typed.
function redraw() {
  if (readHash()[0] === 'chat' || document.activeElement?.matches('input:not([type="checkbox"]), textarea') || $('review').open || $('session').open || $('naming').open || $('dark-new').open) return;
  route();
}

function signedIn(user) {
  me = user;
  try { localStorage.setItem('v2', '1'); } catch { /* private mode */ } // The plain address now opens this version.
  if (mentor()) mentorNav();
  if (ownOffered() && own.allowedBefore(me.email)) own.prepare();
  $('profile').querySelector('img').src = me.picture || '/avatar.svg';
  homeCard(me.name);
}

let guide; // shows where the navbar is, once

async function start() {
  // Never a blank screen while waiting: the last person's saved pages, or else the loading screen.
  const last = lastUser();
  if (last) {
    clientId = 'saved';
    signedIn(last);
    route();
  } else {
    main.innerHTML = '';
    showSplash();
  }
  const state = await session();
  clientId = state.clientId;
  if (!state.user) {
    me = null;
    leaveChat();
    if (state.failed) {
      hideSplash();
      return renderProblem(isNetwork(state.failed) || state.failed.name === 'TimeoutError' ? 'off' : 'unknown', '', '', () => location.reload());
    }
    wasIn = Boolean(last);
    return route();
  }
  signedIn(state.user);
  syncPush();
  if (!last) route();
  tellDark();
  // One at a time: the guide waits for the note about the dark.
  if ($('dark-new').open) $('dark-new').addEventListener('close', () => guide(() => tellReplies(me, tellHome)), { once: true });
  else guide(() => tellReplies(me, tellHome));
  if (mentor()) checkScheduling();
  await (mentor() ? loadTeam() : syncMentee(me)).catch((error) => isNetwork(error) || toast('Saved work could not be loaded.'));
  teamLoading = false;
  redraw();
  if (!mentor() && readHash()[0] !== 'profile') tellProfile(me);
  sendWaiting();
}

if (['tabs', 'chat', 'unread', 'profile', 'subtitle', 'find', 'search', 'review', 'new-session', 'session', 'naming', 'dark-new', 'viewer', 'viewer-info'].every($)) { guide = startRail($('tabs')); decorate(); start(); }
else if (!sessionStorage.getItem('healed7')) {
  sessionStorage.setItem('healed7', '1');
  Promise.resolve(globalThis.caches?.keys()).then((keys) => Promise.all((keys ?? []).map((key) => caches.delete(key)))).finally(() => location.reload());
}

navigator.serviceWorker?.register('/sw.js').catch(() => { /* the site works without it */ });
