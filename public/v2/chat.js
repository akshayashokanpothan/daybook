// The chat screens. New messages are fetched every few seconds while a chat is open.
import { call } from './account.js';

const $ = (id) => document.getElementById(id);
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (paths) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const BACK = icon('<path d="m15 18-6-6 6-6" />');
const SEND = icon('<path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" />');
const TAG = icon('<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z" /><circle cx="7.5" cy="7.5" r=".8" />');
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
  return `${day}<li class="msg${m.mine ? ' me' : ''}"><span class="sr">${m.mine ? 'You' : 'Them'}: </span><p>${m.about ? `<span class="about">Assignment ${pad(m.about)}</span>` : ''}${rich(m.body)}</p><small>${time(m.at)}</small></li>`;
}

const atBottom = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 120;
const toBottom = () => scrollTo(0, document.documentElement.scrollHeight);

function draw(chat, messages, follow) {
  const newest = messages.at(-1)?.id ?? 0;
  if (newest === chat.last) return;
  const stick = follow || atBottom();
  chat.last = newest;
  $('thread').innerHTML = messages.map((m, i) => messageHtml(m, messages[i - 1])).join('') || '<li class="day">No messages yet. Say hello.</li>';
  if (stick) toBottom();
}

async function refresh(chat, follow) {
  const { messages } = await call(`/api/chat?open=${encodeURIComponent(chat.course)}`);
  if (open === chat) draw(chat, messages, follow);
}

async function showThread(main, me, course, toast) {
  const mentor = me.role === 'mentor';
  const chat = (open = { course, last: -1 });
  let other = mentor ? me.mentees.find((m) => m.course === course) : { name: 'Akshay' };
  document.title = 'Chat | Daybook';
  document.body.classList.add('chatting');
  $('tabs').hidden = true;
  main.innerHTML = `<header class="chatbar"><a class="round" href="${mentor ? '#chat' : '#'}">${BACK}<span class="sr">Back</span></a><span id="chat-face">${face(other)}</span>
      <div><h1>${esc(other?.name || 'Chat')}</h1><p>${mentor ? 'Mentee' : 'Mentor'}</p></div></header>
    <ol class="thread" id="thread" aria-live="polite"></ol>
    <form class="composer" id="composer" novalidate>
      <div class="write"><span class="pick" id="pick" hidden><span id="picked" aria-hidden="true">${TAG}</span><select id="about" aria-label="Tag an assignment"><option value="">No tag</option></select></span><textarea id="message" rows="1" maxlength="4000" placeholder="Message" aria-label="Message"></textarea><button class="send">${SEND}<span class="sr">Send</span></button></div></form>`;
  const box = $('message');
  const grow = () => { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 130)}px`; };
  box.addEventListener('input', grow);
  // The round button shows the chosen assignment's number.
  const mark = () => {
    const number = $('about').value;
    $('picked').innerHTML = number ? pad(number) : TAG;
    $('pick').classList.toggle('on', Boolean(number));
  };
  $('about').addEventListener('change', (event) => { event.stopPropagation(); mark(); });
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
    const button = event.target.querySelector('button');
    if (!body || button.disabled) return;
    button.disabled = true;
    try {
      await call('/api/chat', { course, body, about: Number($('about').value) || null });
      box.value = '';
      $('about').value = '';
      mark();
      grow();
      await refresh(chat, true);
    } catch {
      toast('That did not send. Try again.');
    }
    button.disabled = false;
  });

  try {
    const data = await call(`/api/chat?open=${encodeURIComponent(course)}&first=1`);
    if (open !== chat) return;
    other = { ...other, ...Object.fromEntries(Object.entries(data.with ?? {}).filter(([, v]) => v)) };
    $('chat-face').innerHTML = face(other);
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
    main.innerHTML = `<ul class="list chats">${chats.map((c) => {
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
