// Routes live in the hash:  #folder  #folder/track  #folder/track/day/file
const APP = 'Daybook';
const MENTOR = 'Akshay Ashokan Pothan';
const SAMPLE = 'sample';

const $ = (id) => document.getElementById(id);
const main = $('main');
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (...parts) => `#${parts.map(encodeURIComponent).join('/')}`;
const store = {
  get: (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set: (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
};

const icon = (path) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const ICONS = {
  slides: icon('<path d="M3 4h18M4 4v11a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V4M12 16v3M8 21l4-3 4 3"/>'),
  notes: icon('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4"/>'),
  recording: icon('<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5.5 3.5-5.5 3.5z"/>'),
  other: icon('<path d="M4 6a2 2 0 0 1 2-2h3l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>'),
  next: icon('<path d="m9 6 6 6-6 6"/>'),
  back: icon('<path d="m15 6-6 6 6 6"/>'),
};
const KIND = { slides: 'Slides', notes: 'Notes', recording: 'Recording', other: 'File' };
const OPEN = { slides: 'Open slides', notes: 'Read notes', recording: 'Watch recording', other: 'Open file' };

const plain = (name) => name.replace(/^[^\p{L}\p{N}]+/u, '');
const dayLabel = (day) => `Day ${day.n}${day.to ? ` to ${day.to}` : ''}`;
const hue = (day) => `h${(day.n - 1 + 5) % 5}`;
// "Course 1:1 [A & B]" reads better as a title with the names below it.
function courseTitle(name) {
  const [, title, people] = plain(name).match(/^(.*?)\s*\[([^\]]+)\]\s*$/) ?? [null, plain(name), ''];
  return { title, people };
}

const doneKey = (courseId) => `done:${courseId}`;
const doneSet = (courseId) => new Set(store.get(doneKey(courseId), []));

function fileRow(course, track, day, file, current) {
  const detail = [KIND[file.kind], file.group].filter(Boolean).join(' · ');
  return `<li><a class="file" href="${link(course.id, track, day, file.id)}" title="${esc(file.fullName)}"${current ? ' aria-current="page"' : ''}>
    <span class="ic">${ICONS[file.kind]}</span><span><b>${esc(file.name)}</b><small>${esc(detail)}</small></span>${current === undefined ? `<span class="go">${ICONS.next}</span>` : ''}</a></li>`;
}

function renderHome(course, trackId) {
  const { title, people } = courseTitle(course.name);
  const track = course.tracks.find((t) => t.id === trackId) ?? course.tracks[0];
  document.title = `${title} | ${APP}`;

  const tabs = course.tracks.length < 2 ? '' : `<nav class="tabs" aria-label="Courses">${course.tracks.map((t) => `
    <a href="${link(course.id, t.id)}"${t === track ? ' aria-current="page"' : ''}>${esc(plain(t.name))} <small>${t.days.length}<span class="sr"> days</span></small></a>`).join('')}</nav>`;

  const extras = !course.extras.length ? '' : `<h2 class="section">More resources</h2>
    <ul class="card">${course.extras.map((f) => fileRow(course, 'more', '-', f)).join('')}</ul>`;

  main.innerHTML = `<div class="head"><h1>${esc(title)}</h1>${people ? `<p class="muted">${esc(people)}</p>` : ''}</div>
    ${tabs}${track ? trackHtml(course, track) : `<div class="card" style="margin-top:24px"><p class="none">No sessions yet. Folders named “Day 1”, “Day 2” and so on will show up here.</p></div>`}${extras}`;
}

function trackHtml(course, track) {
  const done = doneSet(course.id);
  const isDone = (day) => done.has(`${track.id}/${day.key}`);
  const latest = track.days.findLast((day) => day.files.length) ?? track.days.at(-1);
  const kinds = new Map(latest.files.map((f) => [f.kind, f]).reverse());
  const actions = ['slides', 'notes', 'recording', 'other'].filter((k) => kinds.has(k)).slice(0, 2);

  return `<section class="latest ${hue(latest)}" aria-label="Latest session">
      <div><p>Latest session${latest.date ? `, ${esc(latest.date)}` : ''}</p>
        <h2>${dayLabel(latest)}${latest.title ? `: ${esc(latest.title)}` : ''}</h2>
        <div class="row">${actions.map((k, i) => `<a class="btn${i ? '' : ' primary'}" href="${link(course.id, track.id, latest.key, kinds.get(k).id)}">${OPEN[k]}</a>`).join('')}</div></div>
      <div class="progress"><p id="count">${track.days.filter(isDone).length} of ${track.days.length} done</p>
        <div class="track">${track.days.map((day) => `<a class="${hue(day)}${isDone(day) ? ' done' : ''}" href="#" data-jump="day-${day.key}" aria-label="Go to ${dayLabel(day)}">${day.n}</a>`).join('')}</div></div>
    </section>
    <ol class="days">${track.days.map((day) => `
      <li class="day ${hue(day)}" id="day-${day.key}">
        <div class="day-id"><h2>${dayLabel(day)}</h2>${day.date ? `<span class="muted">${esc(day.date)}</span>` : ''}
          <label class="check"><input type="checkbox" data-done="${esc(`${track.id}/${day.key}`)}"${isDone(day) ? ' checked' : ''}>Done<span class="sr"> with ${dayLabel(day)}</span></label></div>
        <div class="day-main">${day.title ? `<h3>${esc(day.title)}</h3>` : ''}${day.files.length
          ? `<ul>${day.files.map((f) => fileRow(course, track.id, day.key, f)).join('')}</ul>`
          : '<p class="none">Nothing added yet.</p>'}</div>
      </li>`).join('')}</ol>`;
}

function driveUrls({ id, mime }) {
  const app = { document: 'document', presentation: 'presentation', spreadsheet: 'spreadsheets' }[mime.split('google-apps.')[1]];
  const base = app ? `https://docs.google.com/${app}/d/${id}` : `https://drive.google.com/file/d/${id}`;
  return { preview: `${base}/preview`, open: app ? `${base}/edit` : `${base}/view` };
}

function renderViewer(course, trackId, dayKey, fileId) {
  const more = trackId === 'more';
  const track = course.tracks.find((t) => t.id === trackId);
  const day = more ? { n: 1, files: course.extras } : track?.days.find((d) => d.key === dayKey);
  const file = day?.files.find((f) => f.id === fileId);
  if (!file) return location.replace(link(course.id));

  const label = more ? 'More resources' : dayLabel(day);
  const home = more ? link(course.id) : link(course.id, track.id);
  const index = more ? -1 : track.days.indexOf(day);
  const step = (offset, text) => {
    const other = more ? null : track.days[index + offset];
    return other?.files.length ? `<a class="btn" href="${link(course.id, track.id, other.key, other.files[0].id)}">${text}</a>` : '';
  };
  const urls = driveUrls(file);
  document.title = `${file.name}, ${label} | ${APP}`;
  main.classList.add('view');
  main.innerHTML = `<div class="viewer ${hue(day)}">
    <nav class="side" aria-label="${esc(label)}">
      <a class="back" href="${home}">${ICONS.back}All sessions</a>
      <h2>${esc(label)}</h2>
      <ul>${day.files.map((f) => fileRow(course, trackId, dayKey, f, f === file)).join('')}</ul>
      <div class="row">${step(-1, 'Previous day')}${step(1, 'Next day')}</div>
    </nav>
    <section class="stage">
      <div class="stage-bar"><h1>${esc(file.name)}</h1>${course.id === SAMPLE ? '' : `<a class="btn" href="${esc(urls.open)}" target="_blank" rel="noopener">Open in Drive</a>`}</div>
      ${course.id === SAMPLE
        ? `<div class="sample"><h2>${esc(file.name)}</h2><p>This is a sample file. With your own folder, the ${KIND[file.kind].toLowerCase()} from Google Drive open here.</p></div>`
        : `<iframe src="${esc(urls.preview)}" title="${esc(file.name)}" allow="autoplay; fullscreen" allowfullscreen></iframe>`}
    </section></div>`;
  main.querySelector('.side [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

const PROBLEMS = {
  bad_link: ['That link does not look right', 'Copy the link of a Google Drive folder and paste it again.'],
  not_folder: ['That link opens a file, not a folder', 'Paste the link of the folder that holds your Day 1, Day 2 folders.'],
  not_shared: ['This folder is not shared with the site', 'Check the folder’s sharing in Google Drive, then try again.'],
  busy: ['Google Drive is busy', 'Wait a minute, then try again.'],
  config: ['The site is not connected to Google Drive yet', 'Add the Google key described in the README, then try again.'],
  unknown: ['The sessions could not be loaded', 'Check your connection, then try again.'],
};

function renderProblem(code) {
  const [title, help] = PROBLEMS[code] ?? PROBLEMS.unknown;
  document.title = `${title} | ${APP}`;
  main.innerHTML = `<div class="setup"><div class="head"><h1>${title}</h1><p class="muted">${help}</p></div>
    <div class="row" style="margin-top:20px"><button class="btn primary" type="button" data-retry>Try again</button><a class="btn" href="#setup">Use another folder</a></div></div>`;
}

function renderSetup() {
  document.title = APP;
  main.innerHTML = `<div class="setup">
    <div class="head"><h1>Turn a Drive folder into a course</h1><p class="muted">Paste your Google Drive folder link. The sessions appear day by day, and stay in Drive.</p></div>
    <form novalidate><label for="folder">Google Drive folder link</label>
      <input id="folder" name="folder" type="url" inputmode="url" autocomplete="off" placeholder="https://drive.google.com/drive/folders/…" aria-describedby="folder-err">
      <p class="err" id="folder-err" role="alert"></p>
      <div class="row"><button class="btn primary">Show sessions</button><a class="btn" href="#${SAMPLE}">See a sample course</a></div></form>
    <ol><li><b>Name folders by day.</b> “Day 1 (21st Dec)” or “Day 4 - Personas” both work.</li>
      <li><b>Drop in slides, notes and recordings.</b> New files show up here within a minute.</li>
      <li><b>Keep something private.</b> Start its name with 🔒 and the site leaves it out.</li></ol></div>`;
}

export function folderId(text) {
  const value = text.trim();
  return value.match(/\/folders\/([\w-]{10,})/)?.[1] ?? value.match(/[?&]id=([\w-]{10,})/)?.[1] ?? value.match(/^[\w-]{20,}$/)?.[0] ?? '';
}

let course = null;
let fetchedAt = 0;

async function load(id) {
  if (id === SAMPLE) return (await import('./sample.js')).default;
  const res = await fetch(`/api/course?folder=${encodeURIComponent(id)}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw body.error ?? 'unknown';
  store.set(`course:${id}`, body);
  store.set('last', id);
  return body;
}

function paint(parts) {
  main.className = '';
  $('brand').href = link(course.id);
  $('brand-name').textContent = APP;
  $('copy').hidden = course.id === SAMPLE;
  $('foot').innerHTML = `<span>${APP}, mentorship by ${MENTOR}</span><div>${course.id === SAMPLE ? '' : `<a href="https://drive.google.com/drive/folders/${esc(course.id)}" target="_blank" rel="noopener">Open the Drive folder</a>`}<a href="#setup">Use another folder</a></div>`;
  $('foot').hidden = parts.length === 4;
  if (parts.length === 4) renderViewer(course, ...parts.slice(1));
  else renderHome(course, parts[1]);
}

async function route({ force = false } = {}) {
  const parts = location.hash.slice(1).split('/').map(decodeURIComponent);
  const id = parts[0] || store.get('last', '') || document.documentElement.dataset.start || 'setup';
  if (id === 'setup') {
    course = null;
    main.className = '';
    $('brand').href = '#setup';
    $('brand-name').textContent = APP;
    $('copy').hidden = true;
    $('foot').hidden = false;
    $('foot').innerHTML = `<span>${APP}, mentorship by ${MENTOR}</span>`;
    return renderSetup();
  }
  if (course?.id !== id) {
    course = id === SAMPLE ? null : store.get(`course:${id}`, null);
    fetchedAt = 0;
  }
  if (course) paint(parts);
  else main.innerHTML = `<p class="sr" role="status">Loading sessions</p><div class="days" aria-hidden="true">${'<div class="skeleton"></div>'.repeat(3)}</div>`;
  if (!force && Date.now() - fetchedAt < 60_000) return;

  // Show the saved copy first, then redraw only if Drive has changed.
  fetchedAt = Date.now();
  const before = JSON.stringify(course);
  try {
    const fresh = await load(id);
    const now = location.hash.slice(1).split('/').map(decodeURIComponent);
    if ((now[0] || id) !== id) return;
    course = fresh;
    // A redraw would restart an open file, so leave the viewer alone.
    if (JSON.stringify(fresh) !== before && !(before !== 'null' && now.length === 4)) paint(now);
  } catch (error) {
    fetchedAt = 0;
    // A folder that is no longer shared must not keep showing from the saved copy.
    if (!course || error === 'not_shared') {
      course = null;
      try { localStorage.removeItem(`course:${id}`); } catch { /* private mode */ }
      main.className = '';
      renderProblem(typeof error === 'string' ? error : 'unknown');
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
  const input = $('folder');
  const id = folderId(input.value);
  input.setAttribute('aria-invalid', String(!id));
  $('folder-err').textContent = id ? '' : /\/(file|document|presentation|spreadsheets)\//.test(input.value) ? 'That is a file link. Paste the link of the folder instead.' : 'Paste a Google Drive folder link, such as https://drive.google.com/drive/folders/…';
  if (id) location.hash = link(id);
  else input.focus();
});

document.addEventListener('change', ({ target }) => {
  const key = target.dataset.done;
  if (!key) return;
  const done = doneSet(course.id);
  if (target.checked) done.add(key); else done.delete(key);
  store.set(doneKey(course.id), [...done]);
  const day = target.closest('.day');
  main.querySelector(`[data-jump="${day.id}"]`).classList.toggle('done', target.checked);
  $('count').textContent = `${main.querySelectorAll('[data-done]:checked').length} of ${main.querySelectorAll('[data-done]').length} done`;
});

document.addEventListener('click', async (event) => {
  const hit = event.target.closest('[data-jump], [data-retry], [data-skip], #copy');
  if (!hit) return;
  event.preventDefault();
  if (hit.dataset.jump) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    $(hit.dataset.jump).scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  } else if ('retry' in hit.dataset) route({ force: true });
  else if ('skip' in hit.dataset) main.focus();
  else {
    const url = `${location.origin}${location.pathname}${link(course.id)}`;
    try { await navigator.clipboard.writeText(url); toast('Link copied. Send it to your mentee.'); } catch { toast(url); }
  }
});

window.addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
route();
