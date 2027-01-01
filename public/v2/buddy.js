// Daybook Buddy's chat: questions about design, answered by an AI (api/buddy.js).
import { call } from './account.js';

const $ = (id) => document.getElementById(id);
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (paths) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
export const BUDDY = '<img class="face" src="/v2/buddy.svg" alt="">';
export const AI = '<span class="ai">AI</span>';
const STARTERS = ['Padding vs margin?', 'What is a good contrast ratio?', 'When do I use auto layout?', 'How do I write a good survey question?'];

const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
const dayName = (iso) => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
// Bold, values and short lists; everything else stays text.
const marked = (text) => esc(text)
  .replace(/`([^`\n]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
  .replace(/^[-*•] +(.+)$/gm, '<span class="point">$1</span>')
  .replace(/<\/span>\n+/g, '</span>\n').replace(/<\/span>\n(?=<span class="point">)/g, '</span>');

const messageHtml = (m, before) => `${before && dayName(before.at) === dayName(m.at) ? '' : `<li class="day">${dayName(m.at)}</li>`}
  <li class="msg${m.mine ? ' me' : ''}"><span class="sr">${m.mine ? 'You' : 'Buddy'}: </span><div class="bubble"><p>${m.mine ? esc(m.body) : marked(m.body)}${m.session ? `<a class="from" href="#sessions/${esc(encodeURIComponent(m.session.key.split('/')[0]))}" data-session="${esc(m.session.key.split('/')[1])}">${icon('<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>')}<span>${esc(m.session.label)}</span></a>` : ''}<small class="when">${time(m.at)}</small></p></div></li>`;

// `chat` is the page's own record of what is open; `current` says if it still is.
export async function showBuddy({ main, back, current, sessions, toast }) {
  told(); // whoever finds it alone needs no guide
  document.title = 'Daybook Buddy | Daybook';
  main.innerHTML = `<header class="chatbar"><a class="round" href="${back}">${icon('<path d="M15 18L9 12L15 6"/>')}<span class="sr">Back</span></a>${BUDDY}<div><h1>Daybook Buddy${AI}</h1><p>Design doubts, any time</p></div></header>
    <ol class="thread" id="thread" aria-live="polite"><li class="day">Loading messages</li></ol>
    <form class="composer buddy-box" id="composer" novalidate><p class="fine" id="left">Buddy is AI. It can be wrong.</p>
      <div class="write"><textarea id="message" rows="1" maxlength="2000" placeholder="Ask a design doubt" aria-label="Ask a design doubt"></textarea><button class="send">${icon('<path d="M22 2 11 13M22 2l-7 20-4-9-9-4Z"/>')}<span class="sr">Send</span></button></div></form>`;
  const box = $('message');
  const button = main.querySelector('.send');
  let messages = [];
  let waiting = null; // the question being answered
  const bottom = () => scrollTo(0, document.documentElement.scrollHeight);
  const grow = () => { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 130)}px`; };
  const draw = () => {
    const list = waiting ? [...messages, waiting] : messages;
    $('thread').innerHTML = (list.length ? '' : `<li class="hello">${BUDDY}<h2>What's the doubt?</h2><p>Layout, colour, type, research or Figma.</p><div>${STARTERS.map((text) => `<button type="button" class="chip" data-ask-buddy>${text}</button>`).join('')}</div></li>`)
      + list.map((m, i) => messageHtml(m, list[i - 1])).join('')
      + (waiting ? '<li class="msg"><div class="bubble"><p class="typing-dots"><span class="sr">Buddy is writing</span><i></i><i></i><i></i></p></div></li>' : '');
    bottom();
  };
  const left = (count) => { if (count <= 5) $('left').textContent = count ? `${count} ${count === 1 ? 'question' : 'questions'} left today.` : 'That is all for today. Buddy is back tomorrow.'; };
  const ask = async (text) => {
    if (waiting || !text) return;
    waiting = { mine: true, body: text, at: new Date().toISOString() };
    box.value = '';
    grow();
    button.disabled = true;
    draw();
    try {
      const data = await call('/api/buddy', { body: text, sessions: sessions() });
      if (!current()) return;
      messages = [...messages, ...data.messages];
      left(data.left);
    } catch (error) {
      if (!current()) return;
      // The question goes back into the box, ready to send again.
      if (!box.value) box.value = text;
      if (error.message === 'limit') left(0);
      toast(error.message === 'limit' ? 'You have used all your questions for today.' : 'Buddy could not answer just now. Try again in a minute.');
    }
    waiting = null;
    button.disabled = false;
    draw();
    grow();
    if (!matchMedia('(pointer: coarse)').matches) box.focus({ preventScroll: true });
  };
  box.addEventListener('input', grow);
  box.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || matchMedia('(pointer: coarse)').matches) return;
    event.preventDefault();
    ask(box.value.trim());
  });
  $('composer').addEventListener('submit', (event) => { event.preventDefault(); event.stopPropagation(); ask(box.value.trim()); });
  $('thread').addEventListener('click', (event) => {
    const starter = event.target.closest('[data-ask-buddy]');
    if (starter) ask(starter.textContent);
  });
  const load = async () => {
    try {
      const data = await call('/api/buddy');
      if (!current()) return;
      if (!data.ready) { location.replace(back); return; }
      messages = data.messages;
      left(data.left);
      draw();
    } catch {
      if (current()) setTimeout(() => { if (current()) load(); }, 1500);
    }
  };
  await load();
}

const TOLD = 'buddyTold';
const told = () => { try { localStorage.setItem(TOLD, '1'); } catch { /* private mode */ } };

// Said once on each device, after the earlier guides, and only when Buddy can answer.
export async function tellBuddy() {
  try { if (localStorage.getItem(TOLD)) return; } catch { return; }
  if (location.hash === '#chat/buddy') return told();
  const { buddy } = await call('/api/chat').catch(() => ({}));
  // Anything else on screen goes first; this waits for the next visit.
  if (!buddy || document.querySelector('dialog[open]') || location.hash === '#chat/buddy') return;
  document.body.insertAdjacentHTML('beforeend', `<dialog class="search sheet popup buddy-new" aria-labelledby="buddy-head">
    <div class="demo demo-buddy" aria-hidden="true"><p>When do I use auto layout?</p><div>${BUDDY}<p><i></i><i></i><i></i><span>When things sit in a row or a stack.</span></p></div></div>
    <h2 id="buddy-head">Daybook now has a Buddy</h2>
    <p class="note">Ask your design doubts with your Buddy, any time. You will find it in your chats.</p>
    <button type="button" class="btn primary wide" data-to-buddy>Ask Buddy</button><button type="button" class="btn wide">Got it</button></dialog>`);
  const box = document.querySelector('.buddy-new');
  box.addEventListener('close', () => { told(); box.remove(); });
  box.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    event.stopPropagation();
    box.close();
    if ('toBuddy' in button.dataset) location.hash = '#chat/buddy';
  });
  box.showModal();
}
