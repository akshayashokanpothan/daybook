// The chat screens. New messages are fetched every few seconds while a chat is open.
import { call } from './account.js';
import { notifyHtml } from './push.js';

const $ = (id) => document.getElementById(id);
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (paths) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const BACK = icon('<path d="M15 18L9 12L15 6"/>');
const SEND = icon('<path d="M10.0296 15.7599C9.8799 15.3463 9.64105 14.9706 9.32999 14.6595C9.01893 14.3485 8.64326 14.1096 8.22961 13.9599L2.51961 11.8799C2.35457 11.789 2.21857 11.6534 2.12726 11.4886C2.03594 11.3238 1.99304 11.1366 2.00349 10.9485C2.01394 10.7604 2.07732 10.579 2.18632 10.4254C2.29533 10.2717 2.44552 10.1519 2.61961 10.0799L19.6196 3.07991C19.8013 3.00717 20.0004 2.98936 20.1922 3.0287C20.3839 3.06803 20.5599 3.16278 20.6983 3.30119C20.8367 3.43961 20.9315 3.6156 20.9708 3.80735C21.0102 3.9991 20.9923 4.19819 20.9196 4.37991L13.9196 21.3799C13.842 21.5649 13.7105 21.7223 13.5422 21.8316C13.3739 21.9409 13.1766 21.9971 12.976 21.9928C12.7754 21.9884 12.5807 21.9239 12.4173 21.8074C12.2538 21.691 12.1292 21.5281 12.0596 21.3399L10.0296 15.7599Z"/><path d="M20.6998 3.2998L9.33984 14.6598"/>');
const tick = (paths, width) => `<svg width="${width}" height="12" viewBox="0 0 ${width} 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ONE = tick('<path d="M1.5 6.5 5 10l7-8" />', 14);
const CLIP = icon('<path d="m16 6-8.4 8.6a2 2 0 0 0 2.8 2.8l8.4-8.6a4 4 0 0 0-5.7-5.6l-8.4 8.5a6 6 0 0 0 8.5 8.5l8.4-8.6" />');
const DOC = icon('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /><path d="M8 13h8" /><path d="M8 17h8" />');
const LIMIT = 4 * 1024 * 1024;
const size = (bytes) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const card = (name, note) => `<span class="doc">${DOC}</span><span class="what"><b>${esc(name)}</b><small>${esc(note)}</small></span>`;
// A shared file is stored as its name and its Drive link.
const FILE = /^(.{1,200})\n(https:\/\/drive\.google\.com\/[^\s"<>]+)$/;
const bodyHtml = (body) => {
  const [, name, url] = body.match(FILE) ?? [];
  if (!url) return rich(body);
  return `<a class="filecard" href="${esc(url)}" target="_blank" rel="noopener">${card(name, `${name.split('.').pop().toUpperCase()} · tap to open`)}</a>`;
};
const TWO = tick('<path d="M1.5 6.5 5 10l7-8" /><path d="m9.5 9 1 1 7-8" />', 19);
const STATUS = { sent: ['Sent', ONE], received: ['Received', TWO], seen: ['Seen', TWO] };
const ticks = (status) => (STATUS[status] ? `<span class="ticks is-${status}" title="${STATUS[status][0]}">${STATUS[status][1]}<span class="sr">, ${STATUS[status][0]}</span></span>` : '');
const TAG = icon('<path d="M12.586 2.586C12.211 2.2109 11.7024 2.00011 11.172 2H4C3.46957 2 2.96086 2.21071 2.58579 2.58579C2.21071 2.96086 2 3.46957 2 4V11.172C2.00011 11.7024 2.2109 12.211 2.586 12.586L11.29 21.29C11.7445 21.7416 12.3592 21.9951 13 21.9951C13.6408 21.9951 14.2555 21.7416 14.71 21.29L21.29 14.71C21.7416 14.2555 21.9951 13.6408 21.9951 13C21.9951 12.3592 21.7416 11.7445 21.29 11.29L12.586 2.586Z"/><path d="M7.5 8C7.77614 8 8 7.77614 8 7.5C8 7.22386 7.77614 7 7.5 7C7.22386 7 7 7.22386 7 7.5C7 7.77614 7.22386 8 7.5 8Z" fill="currentColor" stroke="none"/>');
const pad = (n) => String(n).padStart(2, '0');
const face = (person) => `<img class="face" src="${esc(person?.picture || '/avatar.svg')}" alt="" referrerpolicy="no-referrer">`;
const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
const dayName = (iso) => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
// Text stays text; only full https links become links.
const rich = (text) => esc(text).replace(/https:\/\/[^\s<]+/g, (url) => `<a href="${url}" target="_blank" rel="noopener">${url}</a>`);

let timer;
let open; // The chat on screen: { course, last }.
let checkedAt = 0;

export function showUnread(count) {
  $('unread').textContent = count > 9 ? '9+' : count;
  $('unread').hidden = !count;
  $('chat').setAttribute('aria-label', count ? `Chat, ${count} unread` : 'Chat');
}

// The dot on the chat button. Checked on page changes, at most once a minute.
export async function checkUnread(force = false) {
  if (!force && Date.now() - checkedAt < 60_000) return;
  checkedAt = Date.now();
  try { showUnread((await call('/api/chat')).unread); } catch { /* shows next time */ }
}

export function leaveChat() {
  clearInterval(timer);
  open = null;
  document.body.classList.remove('chatting');
}

function messageHtml(m, before) {
  const day = before && dayName(before.at) === dayName(m.at) ? '' : `<li class="day">${dayName(m.at)}</li>`;
  return `${day}<li class="msg${m.mine ? ' me' : ''}"><span class="sr">${m.mine ? 'You' : 'Them'}: </span><p>${m.about ? `<span class="about">Assignment ${pad(m.about)}</span>` : ''}${bodyHtml(m.body)}</p><small>${time(m.at)}${ticks(m.status)}</small></li>`;
}

const atBottom = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 120;
const toBottom = () => scrollTo(0, document.documentElement.scrollHeight);

function draw(chat, messages, follow) {
  // Redraw for a new message, or when ticks change.
  const state = messages.map((m) => `${m.id}${m.status ?? ''}`).join();
  if (state === chat.last) return;
  const stick = follow || atBottom();
  chat.last = state;
  $('thread').innerHTML = messages.map((m, i) => messageHtml(m, messages[i - 1])).join('') || '<li class="day">No messages yet. Say hello.</li>';
  if (stick) toBottom();
}

async function refresh(chat, follow) {
  const { messages } = await call(`/api/chat?open=${encodeURIComponent(chat.course)}`);
  if (open === chat) draw(chat, messages, follow);
}

async function showThread(main, me, course, toast) {
  const mentor = me.role === 'mentor';
  const chat = (open = { course, last: null });
  let other = mentor ? me.mentees.find((m) => m.course === course) : { name: 'Akshay' };
  document.title = 'Chat | Daybook';
  document.body.classList.add('chatting');
  $('tabs').hidden = true;
  main.innerHTML = `<header class="chatbar"><a class="round" href="${mentor ? '#chat' : '#'}">${BACK}<span class="sr">Back</span></a><span id="chat-face">${face(other)}</span>
      <div><h1>${esc(other?.name || 'Chat')}</h1><p>${mentor ? 'Mentee' : 'Mentor'}</p></div></header>
    ${notifyHtml()}<ol class="thread" id="thread" aria-live="polite"></ol>
    <form class="composer" id="composer" novalidate>
      <div class="picked-file" id="chosen" hidden></div><input type="file" id="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx,.ppt,.pptx,.xls,.xlsx" hidden>
      <div class="write"><span class="pick" id="pick" hidden><span id="picked" aria-hidden="true">${TAG}</span><select id="about" aria-label="Tag an assignment"><option value="">No tag</option></select></span><button type="button" class="clip" id="clip" hidden>${CLIP}<span class="sr">Attach a file</span></button><textarea id="message" rows="1" maxlength="4000" placeholder="Message" aria-label="Message"></textarea><button class="send">${SEND}<span class="sr">Send</span></button></div></form>`;
  const box = $('message');
  const grow = () => {
    // Once there is text, the tag and file buttons make room for it.
    $('composer').classList.toggle('typing', box.value !== '');
    box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 130)}px`;
  };
  box.addEventListener('input', grow);
  // The box is wider once the buttons have gone, so measure its height again.
  box.addEventListener('transitionend', grow);
  // The round button shows the chosen assignment's number.
  const mark = () => {
    const number = $('about').value;
    $('picked').innerHTML = number ? pad(number) : TAG;
    $('pick').classList.toggle('on', Boolean(number));
  };
  $('about').addEventListener('change', (event) => { event.stopPropagation(); mark(); });
  let file = null;
  const choose = (next, note) => {
    file = next;
    $('chosen').hidden = !file;
    $('chosen').innerHTML = file ? `${card(file.name, note ?? `${size(file.size)} · ready to send`)}<button type="button" id="unpick" aria-label="Remove the file">✕</button>` : '';
    if (file) $('unpick').addEventListener('click', () => { choose(null); $('file').value = ''; });
  };
  $('clip').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', (event) => {
    event.stopPropagation();
    const [next] = event.target.files;
    event.target.value = '';
    if (next && next.size > LIMIT) return toast('That file is over 4 MB. Paste a Drive link instead.');
    if (next) choose(next);
  });
  // A keyboard sends with Enter; on a phone Enter makes a new line.
  box.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || matchMedia('(pointer: coarse)').matches) return;
    event.preventDefault();
    $('composer').requestSubmit();
  });
  $('composer').addEventListener('submit', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const body = box.value.trim();
    const button = event.target.querySelector('.send');
    if ((!body && !file) || button.disabled) return;
    button.disabled = true;
    try {
      const about = Number($('about').value) || null;
      if (file) {
        choose(file, 'Sending…');
        const query = new URLSearchParams({ course, name: file.name, ...(about && { about }) });
        const res = await fetch(`/api/upload?${query}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file });
        if (!res.ok) throw new Error('upload');
        choose(null);
      }
      if (body) await call('/api/chat', { course, body, about });
      box.value = '';
      $('about').value = '';
      mark();
      grow();
      await refresh(chat, true);
    } catch {
      if (file) choose(file);
      toast('That did not send. Try again.');
    }
    button.disabled = false;
  });

  try {
    const data = await call(`/api/chat?open=${encodeURIComponent(course)}&first=1`);
    if (open !== chat) return;
    other = { ...other, ...Object.fromEntries(Object.entries(data.with ?? {}).filter(([, v]) => v)) };
    $('chat-face').innerHTML = face(other);
    $('clip').hidden = !data.files;
    if (data.assignments?.length) {
      $('about').insertAdjacentHTML('beforeend', data.assignments.map((a) => `<option value="${a.number}">${pad(a.number)} · ${esc(a.name)}</option>`).join(''));
      $('pick').hidden = false;
    }
    draw(chat, data.messages, true);
    checkUnread(true);
  } catch {
    toast('Messages could not be loaded.');
  }
  timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(chat).catch(() => {}); }, 5000);
}

async function showList(main, me) {
  main.innerHTML = '<p class="note">Loading chats.</p>';
  const list = (open = { list: true });
  try {
    const { chats, unread } = await call('/api/chat');
    if (open !== list) return;
    showUnread(unread);
    $('subtitle').textContent = unread ? `${unread} unread` : 'All read';
    main.innerHTML = `${notifyHtml()}<ul class="list chats">${chats.map((c) => {
      const mentee = me.mentees.find((m) => m.course === c.course);
      return `<li><a class="item" href="#chat/${esc(c.course)}">${face(mentee)}<span><b>${esc(mentee?.name || 'Mentee')}</b><small>${esc(c.last || 'No messages yet')}</small></span>${c.unread ? `<em class="unread">${c.unread}<span class="sr"> unread</span></em>` : ''}</a></li>`;
    }).join('')}</ul><p class="note">Each mentee has a private chat with you. They cannot see each other.</p>`;
  } catch {
    main.innerHTML = '<p class="note">Chats could not be loaded. Check your connection.</p>';
  }
}

// #chat is the mentee's chat or the mentor's list; #chat/<course> is one of the mentor's chats.
export function showChat({ main, me, course, setHead, toast }) {
  leaveChat();
  const own = me.role === 'mentee' ? me.course : me.mentees.find((m) => m.course === course)?.course;
  if (own) return showThread(main, me, own, toast);
  setHead('Chats');
  $('tabs').hidden = false;
  $('tabs').querySelectorAll('nav a').forEach((a) => a.removeAttribute('aria-current'));
  document.title = 'Chats | Daybook';
  return showList(main, me);
}
