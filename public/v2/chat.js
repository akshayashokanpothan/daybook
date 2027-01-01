// The chat screens. New messages are fetched every few seconds while a chat is open.
import { call } from './account.js';
import { isNetwork, isOff } from './net.js';
import { notifyHtml } from './push.js';
import { AI, BUDDY, showBuddy } from './buddy.js';
import { playSound, unlockSound } from './sound.js';

const $ = (id) => document.getElementById(id);
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (paths) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const BACK = icon('<path d="M15 18L9 12L15 6"/>');
const SEND = icon('<path d="M10.0296 15.7599C9.8799 15.3463 9.64105 14.9706 9.32999 14.6595C9.01893 14.3485 8.64326 14.1096 8.22961 13.9599L2.51961 11.8799C2.35457 11.789 2.21857 11.6534 2.12726 11.4886C2.03594 11.3238 1.99304 11.1366 2.00349 10.9485C2.01394 10.7604 2.07732 10.579 2.18632 10.4254C2.29533 10.2717 2.44552 10.1519 2.61961 10.0799L19.6196 3.07991C19.8013 3.00717 20.0004 2.98936 20.1922 3.0287C20.3839 3.06803 20.5599 3.16278 20.6983 3.30119C20.8367 3.43961 20.9315 3.6156 20.9708 3.80735C21.0102 3.9991 20.9923 4.19819 20.9196 4.37991L13.9196 21.3799C13.842 21.5649 13.7105 21.7223 13.5422 21.8316C13.3739 21.9409 13.1766 21.9971 12.976 21.9928C12.7754 21.9884 12.5807 21.9239 12.4173 21.8074C12.2538 21.691 12.1292 21.5281 12.0596 21.3399L10.0296 15.7599Z"/><path d="M20.6998 3.2998L9.33984 14.6598"/>');
const tick = (paths, width) => `<svg width="${width}" height="12" viewBox="0 0 ${width} 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const WAITING = tick('<circle cx="7" cy="6" r="5" /><path d="M7 3.4V6l1.7 1" />', 14);
const ONE = tick('<path d="M1.5 6.5 5 10l7-8" />', 14);
const CLIP = icon('<path d="m16 6-8.4 8.6a2 2 0 0 0 2.8 2.8l8.4-8.6a4 4 0 0 0-5.7-5.6l-8.4 8.5a6 6 0 0 0 8.5 8.5l8.4-8.6" />');
const DOC = icon('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /><path d="M8 13h8" /><path d="M8 17h8" />');
const LIMIT = 4 * 1024 * 1024;
const MOST = 10; // files in one message
const size = (bytes) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const card = (name, note) => `<span class="doc">${DOC}</span><span class="what"><b>${esc(name)}</b><small>${esc(note)}</small></span>`;
// Shared files are the first lines of a message, each a name and then its Drive link. A caption follows an empty line.
const FILE = /^(.{1,200})\n(https:\/\/drive\.google\.com\/[^\s"<>]+)(?:\n|$)/;
const split = (body) => {
  let rest = body;
  const files = [];
  for (let found; (found = rest.match(FILE)); rest = rest.slice(found[0].length)) files.push({ name: found[1], url: found[2] });
  return !files.length || (rest && !rest.startsWith('\n')) ? { files: [], text: body } : { files, text: rest.trim() };
};
const bodyHtml = (body) => {
  const { files, text } = split(body);
  if (!files.length) return rich(text);
  return `${files.map(({ name, url }) => `<a class="filecard" href="${esc(url)}" target="_blank" rel="noopener">${card(name, `${name.split('.').pop().toUpperCase()} · tap to open`)}</a>`).join('')}${text ? `<span class="caption">${rich(text)}</span>` : ''}`;
};
// A message in a line or two, for the quote above the box. The server words it the same way (previewOf).
const brief = (body) => {
  const { files, text } = split(body);
  if (!files.length) return text;
  const kind = files.every(({ name }) => /\.(png|jpe?g|webp|gif)$/i.test(name)) ? 'images' : 'files';
  return `📎 ${files.length === 1 ? files[0].name : `${files.length} ${kind}`}${text ? ` · ${text}` : ''}`;
};
const TWO = tick('<path d="M1.5 6.5 5 10l7-8" /><path d="m9.5 9 1 1 7-8" />', 19);
const STATUS = { sent: ['Sent', ONE], received: ['Received', TWO], seen: ['Seen', TWO] };
const ticks = (status) => (STATUS[status] ? `<span class="ticks is-${status}" title="${STATUS[status][0]}">${STATUS[status][1]}<span class="sr">, ${STATUS[status][0]}</span></span>` : '');
const TAG = icon('<path d="M12.586 2.586C12.211 2.2109 11.7024 2.00011 11.172 2H4C3.46957 2 2.96086 2.21071 2.58579 2.58579C2.21071 2.96086 2 3.46957 2 4V11.172C2.00011 11.7024 2.2109 12.211 2.586 12.586L11.29 21.29C11.7445 21.7416 12.3592 21.9951 13 21.9951C13.6408 21.9951 14.2555 21.7416 14.71 21.29L21.29 14.71C21.7416 14.2555 21.9951 13.6408 21.9951 13C21.9951 12.3592 21.7416 11.7445 21.29 11.29L12.586 2.586Z"/><path d="M7.5 8C7.77614 8 8 7.77614 8 7.5C8 7.22386 7.77614 7 7.5 7C7.22386 7 7 7.22386 7 7.5C7 7.77614 7.22386 8 7.5 8Z" fill="currentColor" stroke="none"/>');
const pad = (n) => String(n).padStart(2, '0');

// Reactions: each has its own soft colour.
const mark = (paths) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const REACTIONS = {
  up: ['Thumbs up', mark('<path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88" /><path d="M7 10v12" />')],
  down: ['Thumbs down', mark('<path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88" /><path d="M17 14V2" />')],
  heart: ['Heart', mark('<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" />')],
  party: ['Celebrate', mark('<path d="M10 2.015a3 3 0 0 1 .836 3.216" /><path d="M14.53 8.849c0-.798.37-1.596 1.755-1.596 1.126 0 1.855-.515 1.855-1.684C18.153 2.948 20.6 2 22 2" /><path d="M15 2h.01" /><path d="M21 16h.01" /><path d="M22 11.764a3 3 0 0 0-4.246.247" /><path d="M22 7h.01" /><path d="M3.828 15.828 8.13 20.13" /><path d="m5.46 11.462 7.001 7" /><path d="M6 3h.01" /><path d="M6.591 8.465a1 1 0 0 1 1.585-.249l7.595 7.454a1 1 0 0 1-.341 1.646l-12.134 4.68A1 1 0 0 1 2 20.713L6.54 8.579z" />')],
  smile: ['Smile', mark('<path d="M15 10V9" /><path d="M16.472 15a6 6 0 0 1-8.943 0" /><path d="M9 10V9" /><circle cx="12" cy="12" r="10" />')],
};
const REPLY = mark('<path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />');
const pickerHtml = (m) => `<span class="reactions" role="group" aria-label="React">${Object.entries(REACTIONS).map(([key, [name, icon]]) => `<button type="button" class="r-${key}" data-react="${key}" aria-pressed="${m.reaction === key}" aria-label="${name}">${icon}</button>`).join('')}<button type="button" class="reply-key" data-reply aria-label="Reply">${REPLY}</button></span>`;
const quoteHtml = (chat, { mine, text }) => `<b>${mine ? 'You' : esc(chat.name)}</b><span>${esc(text)}</span>`;
const badgesHtml = (m) => {
  const given = [m.reaction, m.theirs].filter((key) => REACTIONS[key]);
  return given.length ? `<span class="badges">${[...new Set(given)].map((key) => `<span class="r-${key}" title="${REACTIONS[key][0]}">${REACTIONS[key][1]}${given.filter((k) => k === key).length > 1 ? '2' : ''}<span class="sr">${REACTIONS[key][0]}</span></span>`).join('')}</span>` : '';
};
const face = (person) => `<img class="face" src="${esc(person?.picture || '/avatar.svg')}" alt="" referrerpolicy="no-referrer">`;
const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
const dayName = (iso) => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
// Text stays text; only full https links become links.
const rich = (text) => esc(text).replace(/https:\/\/[^\s<]+/g, (url) => `<a href="${url}" target="_blank" rel="noopener">${url}</a>`);

const QUICK = ['Okay, Noted', 'Thanks', 'On it', 'LMC', 'BrB'];

// A call that starts within half an hour, or is on now, is offered at the top of the chat.
const SOON = 30 * 60_000;

function showSession(chat) {
  const now = Date.now();
  const next = chat.upcoming?.find((s) => s.meet && Date.parse(s.start) - now <= SOON && Date.parse(s.end) > now);
  const strip = $('chat-call');
  strip.hidden = !next;
  if (!next) return;
  const name = `${next.course.match(/\bU[XI]\b/)?.[0] ?? ''} Session`.trim();
  const minutes = Math.ceil((Date.parse(next.start) - now) / 60_000);
  const label = minutes > 0 ? `${name} in ${minutes} min` : `${name} now`;
  strip.querySelector('span').innerHTML = `${esc(label)} <small>· ${new Date(next.start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</small>`;
  strip.querySelector('a').href = next.meet;
}

// The course list is read again every few minutes, so a session booked meanwhile still shows.
async function watchSession(chat) {
  if (Date.now() - (chat.askedAt ?? 0) > 3 * 60_000) {
    chat.askedAt = Date.now();
    try {
      const res = await fetch(`/api/course?folder=${encodeURIComponent(chat.course)}`);
      if (res.ok) chat.upcoming = (await res.json()).upcoming ?? [];
    } catch { /* asked again later */ }
  }
  if (open === chat) showSession(chat);
}

let timer;
let held = false; // A long press has just opened the reactions, so its click is not a tap.
let open; // The chat on screen: { course, last }.
let checkedAt = 0;

export function showUnread(count) {
  $('unread').textContent = count > 9 ? '9+' : count;
  $('unread').hidden = !count;
  $('chat').setAttribute('aria-label', count ? `Chat, ${count} unread` : 'Chat');
}

// Each chat's newest line and unread count, for the mentor's Home.
let hasBuddy = false; // once its key is set on the server
let known = [];
export const lastChat = (course) => known.find((c) => c.course === course);
function keepChats(chats) {
  known = chats ?? [];
  document.dispatchEvent(new Event('chats'));
}

// The dot on the chat button. Checked on page changes, at most once a minute.
export async function checkUnread(force = false) {
  if (!force && Date.now() - checkedAt < 60_000) return;
  checkedAt = Date.now();
  try {
    const { unread, chats, buddy } = await call('/api/chat');
    hasBuddy = buddy;
    // The chat may have been drawn before this was known.
    if (buddy && open?.course) document.querySelector('.chatbar .round')?.setAttribute('href', '#chat');
    showUnread(unread);
    keepChats(chats);
  } catch { /* shows next time */ }
}

export function leaveChat() {
  clearInterval(timer);
  open = null;
  document.body.classList.remove('chatting');
}

const byTouch = () => matchMedia('(pointer: coarse)').matches;

function messageHtml(chat, m, before, picking) {
  const day = before && dayName(before.at) === dayName(m.at) ? '' : `<li class="day">${dayName(m.at)}</li>`;
  return `${day}<li class="msg${m.mine ? ' me' : ''}${chat.coach === m.id ? ` coached${byTouch() ? ' by-touch' : ''}` : ''}" data-id="${m.id}"><span class="sr">${m.mine ? 'You' : 'Them'}: </span><div class="bubble">${picking ? pickerHtml(m) : ''}<p>${m.about ? `<span class="about">Assignment ${pad(m.about)}</span>` : ''}${m.reply ? `<button type="button" class="quote" data-jump="${m.reply.id}">${quoteHtml(chat, m.reply)}</button>` : ''}${bodyHtml(m.body)}<small class="when">${time(m.at)}${ticks(m.status)}</small></p></div>${badgesHtml(m)}<button type="button" class="sr react-key">React or reply</button>${chat.coach === m.id && byTouch() ? `<span class="swipe-mark coach-mark" aria-hidden="true">${REPLY}</span>` : ''}</li>`;
}

const atBottom = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 120;
const toBottom = () => scrollTo(0, document.documentElement.scrollHeight);

function draw(chat, messages, follow) {
  // Redraw for a new message, or when ticks change.
  chat.messages = messages;
  const mine = waiting().filter((m) => m.course === chat.course);
  const state = `${mine.map((m) => `${m.client}${m.failed ?? ''}${m.sent ?? ''}`)} ${chat.picking} ${chat.coach} ${messages.map((m) => `${m.id}${m.status ?? ''}${m.reaction ?? ''}-${m.theirs ?? ''}`).join()}`;
  if (state === chat.last) return;
  const stick = follow || atBottom();
  chat.last = state;
  $('thread').innerHTML = messages.map((m, i) => messageHtml(chat, m, messages[i - 1], m.id === chat.picking)).join('') + mine.map(waitingHtml).join('') || '<li class="day">No messages yet. Say hello.</li>';
  if (stick) toBottom();
}

// Messages on their way. They are kept on this device until the server has them, so none is lost without internet.
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode or full */ } };
const mail = () => read('me', null)?.email ?? '';
const waiting = () => read(`outbox:${mail()}`, []);
const change = (client, next) => write(`outbox:${mail()}`, waiting().flatMap((m) => (m.client !== client ? [m] : next ? [{ ...m, ...next }] : [])));
const keepMessages = (course, messages) => write(`chat:${mail()}:${course}`, messages.slice(-40));

function waitingHtml(m) {
  return `<li class="msg me waiting${m.failed ? ' failed' : ''}" data-client="${esc(m.client)}"><span class="sr">You: </span><div class="bubble"><p>${m.about ? `<span class="about">Assignment ${pad(m.about)}</span>` : ''}${m.reply ? `<span class="quote">${quoteHtml(open, m.reply)}</span>` : ''}${bodyHtml(m.body)}${m.failed
    ? '<small class="when not-sent"><button type="button" data-again>Not sent. Try again</button><button type="button" data-delete>Delete</button></small>'
    : `<small class="when">${time(m.at)}<span class="ticks" title="${m.sent ? 'Sent' : 'Waiting to send'}">${m.sent ? ONE : WAITING}<span class="sr">, ${m.sent ? 'sent' : 'waiting to send'}</span></span></small>`}</p></div></li>`;
}

let sendingNow = null;
// Sends what is waiting, oldest first. Resolves to true when nothing is left waiting.
export function sendWaiting() {
  const show = (follow) => { if (open?.course && open.messages) draw(open, open.messages, follow); };
  sendingNow ??= (async () => {
    for (;;) {
      const next = waiting().find((m) => !m.failed && !m.sent);
      if (!next) return true;
      const { client, course, body, about, reply } = next;
      try {
        await call('/api/chat', { course, body, about, reply: reply?.id ?? null, client });
      } catch (error) {
        // No internet or signed out: it waits. Anything else needs the person.
        if (isNetwork(error) || error.status === 401) return false;
        change(client, { failed: true });
        show();
        continue;
      }
      playSound('sent');
      if (open?.course !== course) { change(client); continue; }
      change(client, { sent: true });
      show();
      await refresh(open, true).catch(() => {});
    }
  })().finally(() => { sendingNow = null; });
  return sendingNow;
}

async function refresh(chat, follow) {
  const { messages } = await call(`/api/chat?open=${encodeURIComponent(chat.course)}`);
  if (open !== chat) return;
  waiting().filter((m) => m.sent && m.course === chat.course).forEach((m) => change(m.client));
  keepMessages(chat.course, messages);
  hear(chat, messages);
  draw(chat, messages, follow);
}

// A sound for anything from the other side that was not there a moment ago.
function hear(chat, messages) {
  const newest = messages.reduce((top, m) => (m.mine ? top : Math.max(top, m.id)), 0);
  if (chat.heard !== undefined && newest > chat.heard) playSound('received');
  chat.heard = Math.max(newest, chat.heard ?? 0);
}

for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => { if (open) unlockSound(); });

// Shows or hides the reactions of one message.
function pick(chat, id) {
  chat.picking = chat.picking === id ? null : id;
  draw(chat, chat.messages);
}

async function react(chat, id, key, toast) {
  const message = chat.messages.find((m) => m.id === id);
  const reaction = message.reaction === key ? null : key;
  chat.picking = null;
  draw(chat, chat.messages.map((m) => (m === message ? { ...m, reaction } : m)));
  try {
    await call('/api/chat', { course: chat.course, react: id, reaction });
  } catch {
    toast('That reaction did not save. Try again.');
    await refresh(chat).catch(() => {});
  }
}

// Swiping a message towards the empty side of the chat answers it: theirs to the right, yours to the left.
const FAR = 56;
function watchSwipes(list, answer) {
  let row;
  let from;
  let way;
  let gone;
  const reset = () => {
    if (!row) return;
    row.classList.remove('swiping');
    row.style.translate = '';
    row.querySelector('.swipe-mark:not(.coach-mark)')?.remove();
    row = null;
  };
  list.addEventListener('pointerdown', (event) => {
    reset();
    if (event.pointerType === 'mouse' || !event.isPrimary || !event.target.closest('.bubble p')) return;
    row = event.target.closest('.msg');
    from = [event.clientX, event.clientY];
    way = row.classList.contains('me') ? -1 : 1;
    gone = null;
  });
  list.addEventListener('pointermove', (event) => {
    if (!row || !event.isPrimary) return;
    const across = (event.clientX - from[0]) * way;
    if (gone === null) {
      const down = Math.abs(event.clientY - from[1]);
      if (Math.max(Math.abs(across), down) < 10) return;
      if (across < down * 1.3) { row = null; return; }
      row.classList.add('swiping');
      row.insertAdjacentHTML('beforeend', `<span class="swipe-mark" aria-hidden="true">${REPLY}</span>`);
      gone = 0;
    }
    // It follows the finger, then resists.
    const next = Math.max(0, across - 10);
    if (gone < FAR && next >= FAR) navigator.vibrate?.(10);
    gone = next;
    row.style.translate = `${way * (gone < FAR ? gone : FAR + (gone - FAR) * .2)}px`;
    row.querySelector('.swipe-mark:not(.coach-mark)').style.opacity = Math.min(1, gone / FAR);
  });
  list.addEventListener('pointerup', () => {
    if (!row) return;
    const id = Number(row.dataset.id);
    if (gone !== null) held = true; // so its click is not a tap
    const far = gone >= FAR;
    reset();
    if (far) answer(id);
  });
  list.addEventListener('pointercancel', reset);
}

// Goes to the message a quote came from, if it is still on the page.
function jump(list, id) {
  const row = list.querySelector(`.msg[data-id="${id}"]`);
  if (!row) return;
  row.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  row.classList.remove('found');
  void row.offsetWidth; // starts the flash again
  row.classList.add('found');
}

// A tap on a message opens its reactions. On a link or file a tap opens it, so hold instead.
function watchReactions(chat, list, toast) {
  let wait;
  const idOf = (el) => Number(el.closest('.msg')?.dataset.id);
  const stop = () => clearTimeout(wait);
  list.addEventListener('pointerdown', (event) => {
    held = false;
    if (event.pointerType === 'mouse' || !event.target.closest('.bubble a') || event.target.closest('[data-client]')) return;
    wait = setTimeout(() => { held = true; pick(chat, idOf(event.target)); }, 450);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointermove']) list.addEventListener(type, stop);
  list.addEventListener('contextmenu', (event) => { if (held) event.preventDefault(); });
  list.addEventListener('click', (event) => {
    event.stopPropagation();
    if (held) { held = false; return event.preventDefault(); }
    const own = event.target.closest('[data-client]');
    if (own) {
      const again = event.target.closest('[data-again]');
      if (!again && !event.target.closest('[data-delete]')) return;
      change(own.dataset.client, again && { failed: undefined });
      draw(chat, chat.messages ?? []);
      if (again) sendWaiting();
      return;
    }
    const choice = event.target.closest('[data-react]');
    if (choice) return react(chat, idOf(choice), choice.dataset.react, toast);
    if (event.target.closest('[data-reply]')) {
      const id = idOf(event.target);
      pick(chat, id);
      return chat.answer(id);
    }
    const quote = event.target.closest('[data-jump]');
    if (quote) return jump(list, quote.dataset.jump);
    if (event.target.closest('a') || String(getSelection())) return;
    if (event.target.closest('.bubble p, .badges, .react-key')) return pick(chat, idOf(event.target));
    if (chat.picking) pick(chat, chat.picking);
  });
}

// A tap anywhere else, or Escape, closes the reactions.
document.addEventListener('click', (event) => { if (open?.picking && !event.target.closest('#thread')) pick(open, open.picking); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && open?.picking) pick(open, open.picking); });

async function showThread(main, me, course, toast) {
  const mentor = me.role === 'mentor';
  const chat = (open = { course, last: null, reply: null });
  if (navigator.userActivation?.hasBeenActive) unlockSound();
  let other = mentor ? me.mentees.find((m) => m.course === course) : { name: 'Akshay' };
  chat.name = other?.name || 'Mentee';
  document.title = 'Chat | Daybook';
  document.body.classList.add('chatting');
  $('tabs').hidden = false;
  $('tabs').classList.add('wide-only');
  $('tabs').querySelectorAll('nav a').forEach((a) => a.removeAttribute('aria-current'));
  main.innerHTML = `<header class="chatbar"><a class="round" href="${mentor || hasBuddy ? '#chat' : '#'}">${BACK}<span class="sr">Back</span></a><span id="chat-face">${face(other)}</span>
      <div><h1>${esc(other?.name || 'Chat')}</h1><p>${mentor ? 'Mentee' : 'Mentor'}</p></div>
      <div class="call chat-call" id="chat-call" hidden><i aria-hidden="true"></i><span></span><a target="_blank" rel="noopener">Join<span class="sr"> (opens in a new tab)</span></a></div></header>
    ${notifyHtml()}<ol class="thread" id="thread" aria-live="polite"></ol>
    <form class="composer" id="composer" novalidate>
      <div class="quick" id="quick" role="group" aria-label="Quick replies">${QUICK.map((text) => `<button type="button">${text}</button>`).join('')}</div>
      <div class="picked-file" id="chosen" hidden></div><input type="file" id="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx,.ppt,.pptx,.xls,.xlsx" multiple hidden>
      <div class="coach" id="coach" role="status" hidden></div>
      <div class="replying" id="replying" hidden></div>
      <div class="write"><span class="pick" id="pick" hidden><span id="picked" aria-hidden="true">${TAG}</span><select id="about" aria-label="Tag an assignment"><option value="">No tag</option></select></span><button type="button" class="clip" id="clip" hidden>${CLIP}<span class="sr">Attach files</span></button><textarea id="message" rows="1" maxlength="4000" placeholder="Message" aria-label="Message"></textarea><button class="send">${SEND}<span class="sr">Send</span></button></div></form>`;
  watchReactions(chat, $('thread'), toast);
  watchSession(chat);
  const box = $('message');
  const grow = () => {
    // Once there is text, the tag and file buttons make room for it.
    $('composer').classList.toggle('typing', box.value !== '');
    box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 130)}px`;
  };
  box.addEventListener('input', grow);
  // What is half typed is kept too, in case the app closes.
  const draft = `draft:${me.email}:${course}`;
  box.value = read(draft, '');
  if (box.value) requestAnimationFrame(grow);
  box.addEventListener('input', () => write(draft, box.value));
  // The box is wider once the buttons have gone, so measure its height again.
  box.addEventListener('transitionend', grow);
  // The round button shows the chosen assignment's number.
  const mark = () => {
    const number = $('about').value;
    $('picked').innerHTML = number ? pad(number) : TAG;
    $('pick').classList.toggle('on', Boolean(number));
  };
  $('about').addEventListener('change', (event) => { event.stopPropagation(); mark(); });
  // The message being answered waits above the box until it is sent or closed.
  chat.answer = (id) => {
    const m = chat.messages?.find((message) => message.id === id);
    const stick = atBottom();
    chat.reply = m ? id : null;
    $('replying').hidden = !m;
    $('replying').innerHTML = m ? `<span class="quote"><span class="sr">Replying to </span>${quoteHtml(chat, { mine: m.mine, text: brief(m.body) })}</span><button type="button" aria-label="Cancel reply">✕</button>` : '';
    if (stick) toBottom(); // the newest message stays in view above the quote
    if (m) box.focus({ preventScroll: true });
    if (m && chat.coach) chat.endCoach();
  };
  // Once on each device, after the guide: a real message shows how it is answered. It ends when they try it or close it.
  chat.startCoach = () => {
    try { if (!localStorage.getItem('replyTold2') || localStorage.getItem('replyTried')) return; } catch { return; }
    const recent = (chat.messages ?? []).slice(-3);
    const m = recent.findLast?.((message) => !message.mine) ?? recent.at(-1);
    if (!m || chat.coach || document.querySelector('.reply-new')) return;
    chat.coach = m.id;
    $('coach').innerHTML = `<p><b>Try a reply</b>${byTouch() ? `Swipe the marked message to the ${m.mine ? 'left' : 'right'}.` : 'Click the marked message, then the reply arrow.'}</p><button type="button" class="btn">Got it</button>`;
    $('coach').hidden = false;
    draw(chat, chat.messages, true);
  };
  chat.endCoach = () => {
    try { localStorage.setItem('replyTried', '1'); } catch { /* private mode */ }
    chat.coach = null;
    $('coach').hidden = true;
    draw(chat, chat.messages);
  };
  $('coach').addEventListener('click', (event) => {
    if (!event.target.closest('button')) return;
    event.stopPropagation();
    chat.endCoach();
  });
  $('replying').addEventListener('click', (event) => {
    if (!event.target.closest('button')) return;
    event.stopPropagation();
    chat.answer(null);
    box.focus();
  });
  box.addEventListener('keydown', (event) => { if (event.key === 'Escape' && chat.reply) chat.answer(null); });
  watchSwipes($('thread'), chat.answer);
  // Sent: the quote goes, unless another message was chosen meanwhile.
  const answered = (reply) => { if (open === chat && chat.reply === reply) chat.answer(null); };
  let files = []; // { file, picture, text }: text is its line in the message, once it is in Drive
  let sending = false;
  const showFiles = () => {
    const many = files.length;
    const pictures = files.every((f) => f.picture);
    $('chosen').hidden = !many;
    $('chosen').innerHTML = many ? `<small role="status">${many} ${pictures ? 'image' : 'file'}${many > 1 ? 's' : ''} · ${sending ? 'sending…' : 'ready to send'}</small>${files.map(({ file, picture }, i) => `<span class="${picture ? 'thumb' : 'chip-file'}" title="${esc(file.name)}">${picture ? `<img src="${picture}" alt="${esc(file.name)}">` : card(file.name, size(file.size))}${sending ? '' : `<button type="button" data-drop="${i}" aria-label="Remove ${esc(file.name)}">✕</button>`}</span>`).join('')}` : '';
    box.placeholder = many ? 'Add a caption' : 'Message';
  };
  const drop = (gone) => {
    gone.forEach((f) => f.picture && URL.revokeObjectURL(f.picture));
    files = files.filter((f) => !gone.includes(f));
    showFiles();
  };
  const add = (list) => {
    if (sending) return toast('Wait for the last ones to send, then add more.');
    const small = list.filter((f) => f.size <= LIMIT);
    if (small.length < list.length) toast('A file over 4 MB was left out. Paste a Drive link instead.');
    if (files.length + small.length > MOST) toast(`${MOST} files at a time. The rest were left out.`);
    for (const file of small.slice(0, MOST - files.length)) files.push({ file, picture: /^image\//.test(file.type) && URL.createObjectURL(file) });
    showFiles();
    box.focus();
  };
  $('chosen').addEventListener('click', (event) => {
    const button = event.target.closest('[data-drop]');
    if (!button) return;
    // Redrawn below, so the page must not look for this button afterwards.
    event.stopPropagation();
    drop([files[button.dataset.drop]]);
    box.focus();
  });
  // Three at a time, in any order; each keeps its place in the message. One already saved is not sent again.
  const saveFiles = async () => {
    const waiting = files.filter((f) => !f.text);
    const next = async () => {
      for (let item; (item = waiting.shift());) {
        const query = new URLSearchParams({ course, name: item.file.name, hold: 1 });
        const res = await fetch(`/api/upload?${query}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: item.file });
        if (!res.ok) throw new Error('upload');
        item.text = (await res.json()).text;
      }
    };
    const done = await Promise.allSettled([next(), next(), next()]);
    if (done.some((d) => d.status === 'rejected')) throw new Error('upload');
  };
  // Pasted pictures wait above the box like attached files. Text copied with a picture of itself, as from
  // a spreadsheet, still pastes as text.
  let pasted = 0;
  box.addEventListener('paste', async (event) => {
    const images = [...event.clipboardData?.files ?? []].filter((f) => f.type.startsWith('image/'));
    if (!images.length || $('clip').hidden || event.clipboardData.getData('text/plain')) return;
    event.preventDefault();
    const ready = (await Promise.all(images.map((image) => pastedImage(image, pasted += 1).catch(() => null)))).filter(Boolean);
    if (open !== chat) return;
    if (ready.length < images.length) toast('That picture could not be added. Save it and attach it instead.');
    if (ready.length) add(ready);
  });
  // A message shows at once, with a clock until the server has it.
  const queue = (body, about) => {
    const { reply } = chat;
    const m = reply && chat.messages?.find((message) => message.id === reply);
    const client = crypto.randomUUID?.() ?? `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    write(`outbox:${mail()}`, [...waiting(), { client, course, body, about, reply: m ? { id: m.id, mine: m.mine, text: brief(m.body) } : null, at: new Date().toISOString() }]);
    answered(reply);
    draw(chat, chat.messages ?? [], true);
    sendWaiting();
  };
  // A quick reply is sent as it is; anything half typed stays in the box.
  $('quick').addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    event.stopPropagation();
    queue(button.textContent, null);
  });
  $('clip').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', (event) => {
    event.stopPropagation();
    const list = [...event.target.files];
    event.target.value = '';
    if (list.length) add(list);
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
    if ((!body && !files.length) || button.disabled) return;
    if (!files.length) {
      queue(body, Number($('about').value) || null);
      box.value = '';
      write(draft, '');
      $('about').value = '';
      mark();
      grow();
      return;
    }
    if (isOff()) return toast('Files need internet. They stay here until you are back.');
    button.disabled = true;
    try {
      const about = Number($('about').value) || null;
      const sent = [...files];
      const { reply } = chat;
      if (sent.length) {
        sending = true;
        showFiles();
        await saveFiles();
      }
      await call('/api/chat', { course, body: [sent.map((f) => f.text).join('\n'), body].filter(Boolean).join('\n\n'), about, reply });
      answered(reply);
      sending = false;
      playSound('sent');
      pasted = 0;
      box.value = '';
      write(draft, '');
      drop(sent);
      $('about').value = '';
      mark();
      grow();
      await refresh(chat, true);
    } catch {
      sending = false;
      if (files.length) showFiles();
      toast('That did not send. Try again.');
    }
    button.disabled = false;
  });

  // Until the chat has loaded once it is tried again and again, so nobody has to refresh.
  let ready = false;
  let told = false;
  const load = async () => {
    try {
      const data = await call(`/api/chat?open=${encodeURIComponent(course)}&first=1`);
      if (open !== chat) return;
      ready = true;
      other = { ...other, ...Object.fromEntries(Object.entries(data.with ?? {}).filter(([, v]) => v)) };
      chat.name = other.name || 'Mentee';
      $('chat-face').innerHTML = face(other);
      $('clip').hidden = !data.files;
      hear(chat, data.messages);
      keepMessages(course, data.messages);
      draw(chat, data.messages, true);
      sendWaiting();
      chat.startCoach();
      checkUnread(true);
    } catch (error) {
      if (open === chat && !told && !isOff() && !isNetwork(error)) toast('Messages are slow to load. Still trying.');
      told = true;
      setTimeout(() => { if (open === chat && !ready) load(); }, 1500);
    }
  };
  const loadTags = async () => {
    const { assignments } = await call(`/api/chat?open=${encodeURIComponent(course)}&tags=1`);
    if (open !== chat || !assignments?.length) return;
    $('about').insertAdjacentHTML('beforeend', assignments.map((a) => `<option value="${a.number}">${pad(a.number)} · ${esc(a.name)}</option>`).join(''));
    $('pick').hidden = false;
  };
  loadTags().catch(() => {}); // a message can always go without a tag
  // The last messages seen here show at once, also without internet.
  const seen = read(`chat:${me.email}:${course}`, null);
  if (seen || waiting().some((m) => m.course === course)) draw(chat, seen ?? [], true);
  else $('thread').innerHTML = '<li class="day">Loading messages</li>';
  clearInterval(timer);
  timer = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (isOff()) return;
    if (ready) refresh(chat).catch(() => {});
    sendWaiting();
    watchSession(chat);
  }, 5000);
  await load();
}

async function showList(main, me) {
  if (!open?.list) main.innerHTML = '<p class="note">Loading chats.</p>';
  const list = (open = { list: true });
  const show = ({ chats, unread, buddy }) => {
    hasBuddy = buddy;
    // Until Buddy is there a mentee has only the one chat.
    if (!buddy && me.role === 'mentee') return location.replace(`#chat/${me.course}`);
    showUnread(unread);
    keepChats(chats);
    $('subtitle').textContent = unread ? `${unread} unread` : 'All read';
    main.innerHTML = `${notifyHtml()}<ul class="list chats">${chats.map((c) => {
      const mentee = me.role === 'mentee' ? { name: 'Akshay' } : me.mentees.find((m) => m.course === c.course);
      return `<li><a class="item" href="#chat/${esc(c.course)}">${face(mentee)}<span><b>${esc(mentee?.name || 'Mentee')}</b><small>${esc(c.last || 'No messages yet')}</small></span>${c.unread ? `<em class="unread">${c.unread}<span class="sr"> unread</span></em>` : ''}</a></li>`;
    }).join('')}${buddy ? `<li><a class="item" href="#chat/buddy">${BUDDY}<span><b>Daybook Buddy${AI}</b><small>Ask me any design doubt</small></span></a></li>` : ''}</ul><p class="note">${me.role === 'mentee' ? 'Buddy answers design doubts at any time. For feedback on your own work, ask Akshay.' : 'Each mentee has a private chat with you. They cannot see each other.'}</p>`;
  };
  const saved = read(`chats:${me.email}`, null);
  if (saved) show(saved);
  try {
    const data = await call('/api/chat');
    if (open !== list) return;
    write(`chats:${me.email}`, data);
    show(data);
  } catch {
    if (open !== list) return;
    if (!saved) main.innerHTML = `<p class="note">${isOff() ? 'Chats show here once you are back online.' : 'Chats are slow to load. Still trying.'}</p>`;
    timer = setTimeout(() => { if (open === list) showList(main, me); }, 3000);
  }
}

const loadImage = (blob) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = reject;
  image.src = URL.createObjectURL(blob);
});

// A pasted picture as a file to send. The clipboard calls everything "image.png", so it is named after the time.
// One that is too big, or of a kind the chat does not take, is redrawn as a JPEG that fits.
async function pastedImage(blob, number) {
  const name = `Pasted image ${new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(':', '.')}${number > 1 ? ` (${number})` : ''}`;
  const kind = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }[blob.type];
  if (kind && blob.size <= LIMIT) return new File([blob], `${name}.${kind}`, { type: blob.type });
  const image = await loadImage(blob);
  URL.revokeObjectURL(image.src);
  for (const longest of [3200, 2400, 1600]) {
    const scale = Math.min(1, longest / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const paint = canvas.getContext('2d');
    paint.fillStyle = '#fff';
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .9));
    if (jpeg && jpeg.size <= LIMIT) return new File([jpeg], `${name}.jpg`, { type: 'image/jpeg' });
  }
  throw new Error('too_big');
}

// #chat is the list; #chat/<course> is the chat of one mentee with the mentor, and #chat/buddy is the AI's.
export function showChat({ main, me, course, setHead, toast, sessions }) {
  leaveChat();
  if (course === 'buddy') {
    const chat = (open = { buddy: true });
    document.body.classList.add('chatting');
    $('tabs').hidden = false;
    $('tabs').classList.add('wide-only');
    $('tabs').querySelectorAll('nav a').forEach((a) => a.removeAttribute('aria-current'));
    return showBuddy({ main, back: '#chat', current: () => open === chat, sessions, toast });
  }
  // An older link to a mentee's chat can name a course that is not theirs; it opens their list.
  const own = me.role === 'mentee' ? (course === me.course ? me.course : undefined) : me.mentees.find((m) => m.course === course)?.course;
  if (own) return showThread(main, me, own, toast);
  setHead('Chats');
  $('tabs').hidden = false;
  $('tabs').classList.remove('wide-only');
  $('tabs').querySelectorAll('nav a').forEach((a) => a.removeAttribute('aria-current'));
  document.title = 'Chats | Daybook';
  return showList(main, me);
}

// Said once on each device: messages can be answered one by one. Like the navbar's guide, it counts as said when closed.
// What comes after it waits for the next visit when the chat is on screen, where the tip takes over.
export function tellReplies(me, then) {
  try { if (localStorage.getItem('replyTold2')) return then?.(); } catch { return; }
  const touch = byTouch();
  document.body.insertAdjacentHTML('beforeend', `<dialog class="search sheet popup reply-new" aria-labelledby="reply-head">
    <div class="demo${touch ? '' : ' by-click'}" aria-hidden="true"><div class="demo-row"><i>${REPLY}</i><p>Shall we review it today?</p>${touch ? '' : `<b>${REPLY}</b>`}</div>
      <div class="demo-box"><span class="quote"><b>Replying to</b><span>Shall we review it today?</span></span></div></div>
    <h2 id="reply-head">You can now reply to a message</h2>
    <p class="note">${touch ? 'Swipe a message towards the empty side of the chat, then type your reply. Tap ✕ to cancel.' : 'Click a message in chat and choose the reply arrow, then type your reply. Click ✕ to cancel.'}</p>
    <button type="button" class="btn primary wide" data-to-chat>Open chat</button><button type="button" class="btn wide">Got it</button></dialog>`);
  const box = document.querySelector('.reply-new');
  box.addEventListener('close', () => {
    try { localStorage.setItem('replyTold2', '1'); } catch { /* private mode */ }
    box.remove();
    open?.startCoach?.(); // already in a chat
  });
  box.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    event.stopPropagation();
    box.close();
    // Straight into the conversation when there is only one.
    if (!('toChat' in button.dataset)) { if (!open) then?.(); } else if (!open || open.list) location.hash = me.role === 'mentee' ? `#chat/${me.course}` : me.mentees.length === 1 ? `#chat/${me.mentees[0].course}` : '#chat';
  });
  box.showModal();
}
