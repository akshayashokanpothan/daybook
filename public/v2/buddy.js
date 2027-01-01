// Daybook Buddy's chat: questions about design, answered by an AI (api/buddy.js).
import { call } from './account.js';
import { isOff } from './net.js';

const $ = (id) => document.getElementById(id);
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (paths) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
export const BUDDY = '<img class="face" src="/v2/buddy.svg" alt="">';
export const AI = '<span class="ai">AI</span>';
const STARTERS = ['Padding vs margin?', 'What is a good contrast ratio?', 'When do I use auto layout?', 'How do I write a good survey question?'];
// Ready questions for a picture, shown beside it.
const ABOUT = ['What works here?', 'What can I improve?', 'Is the spacing right?'];

const PICTURE = '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>';
// The AI sparkles: one large star and two small ones.
const SPARKLES = '<svg class="sparkles" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 4c.9 4.9 2.6 6.6 7.5 7.5-4.9.9-6.6 2.6-7.5 7.5-.9-4.9-2.6-6.6-7.5-7.5C7.4 10.6 9.1 8.9 10 4Z"/><path d="M18.5 2c.4 2.1 1.1 2.8 3.2 3.2-2.1.4-2.8 1.1-3.2 3.2-.4-2.1-1.1-2.8-3.2-3.2 2.1-.4 2.8-1.1 3.2-3.2Z"/><path d="M18.5 16c.3 1.7.9 2.3 2.6 2.6-1.7.3-2.3.9-2.6 2.6-.3-1.7-.9-2.3-2.6-2.6 1.7-.3 2.3-.9 2.6-2.6Z"/></svg>';
// The quick options behind the sparkles. Those marked `after` need an answer to be about; `first` is asked when there is none yet.
const QUICK = [
  { text: 'Explain it simpler', ask: 'Explain that again in simpler words.', after: true, icon: '<path d="M9 18h6M10 22h4M15.1 14c.2-1 .7-1.7 1.4-2.5A4.7 4.7 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.2 1.5 1.4 2.5"/>' },
  { text: 'Show an example', note: 'Buddy draws it for you', ask: 'Show me an example of that.', first: 'Show me an example of good spacing on a screen.', icon: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/>' },
  { text: 'Quiz me', ask: 'Quiz me on something from my latest sessions. Ask one question at a time.', icon: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>' },
];
const MOST = 3; // pictures in one question

// A picture as a JPEG small enough to send. It is only for this question and is never stored.
async function shrink(file) {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    for (const [longest, quality] of [[1568, .85], [1568, .6], [1100, .6]]) {
      const scale = Math.min(1, longest / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const paint = canvas.getContext('2d');
      paint.fillStyle = '#fff';
      paint.fillRect(0, 0, canvas.width, canvas.height);
      paint.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length < 690_000) return data;
    }
    throw new Error('too_big');
  } finally { URL.revokeObjectURL(image.src); }
}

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

// What Buddy drew is shown as a picture, never as part of the page, so nothing in it can run.
const asImage = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const drawnHtml = (svg) => {
  const title = svg.match(/<title>([^<]{1,160})<\/title>/)?.[1].replace(/&amp;/g, '&') ?? 'Example';
  return `<button type="button" class="drawn" data-zoom><img src="${asImage(svg)}" alt="${esc(title)}"><span class="sr">Open larger</span></button>`;
};
const messageHtml = (m, before) => `${before && dayName(before.at) === dayName(m.at) ? '' : `<li class="day">${dayName(m.at)}</li>`}
  <li class="msg${m.mine ? ' me' : ''}"><span class="sr">${m.mine ? 'You' : 'Buddy'}: </span><div class="bubble"><p>${m.pictures ? `<span class="shots">${m.pictures.map((src) => `<img src="${src}" alt="Your image">`).join('')}</span>` : m.images ? `<span class="about">${m.images} ${m.images === 1 ? 'image' : 'images'}</span>` : ''}${m.mine ? esc(m.body) : marked(m.body)}${m.drawing ? drawnHtml(m.drawing) : ''}${m.session ? `<a class="from" href="#sessions/${esc(encodeURIComponent(m.session.key.split('/')[0]))}" data-session="${esc(m.session.key.split('/')[1])}">${icon('<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>')}<span>${esc(m.session.label)}</span></a>` : ''}<small class="when">${time(m.at)}</small></p></div></li>`;

function zoom({ src, alt }) {
  document.body.insertAdjacentHTML('beforeend', `<dialog class="zoomed" aria-label="${esc(alt)}"><img src="${src}" alt="${esc(alt)}"><button type="button" class="round">${icon('<path d="M18 6 6 18M6 6l12 12"/>')}<span class="sr">Close</span></button></dialog>`);
  const box = document.querySelector('.zoomed');
  box.addEventListener('close', () => box.remove());
  box.addEventListener('click', (event) => { event.stopPropagation(); box.close(); });
  box.showModal();
}

// `chat` is the page's own record of what is open; `current` says if it still is.
export async function showBuddy({ main, back, current, sessions, toast }) {
  told(); // whoever finds it alone needs no guide
  document.title = 'Daybook Buddy | Daybook';
  main.innerHTML = `<header class="chatbar"><a class="round" href="${back}">${icon('<path d="M15 18L9 12L15 6"/>')}<span class="sr">Back</span></a>${BUDDY}<div><h1>Daybook Buddy${AI}</h1><p>Design doubts, any time</p></div></header>
    <ol class="thread" id="thread" aria-live="polite"><li class="day">Loading messages</li></ol>
    <form class="composer buddy-box" id="composer" novalidate><p class="fine" id="left">Buddy is AI. It can be wrong.</p>
      <div class="picked-file" id="shots" hidden></div>
      <div class="quick-menu" id="quick-menu" hidden></div><input type="file" id="shot" accept="image/*" multiple hidden>
      ${has(QUICK_TRIED) ? '' : '<p class="quick-tip" id="quick-tip">Tap for quick options</p>'}
      <div class="write"><button type="button" class="clip" id="plus" aria-haspopup="true" aria-expanded="false" aria-controls="quick-menu">${SPARKLES}${icon('<path d="M18 6 6 18M6 6l12 12"/>')}<span class="sr">Quick options</span></button><textarea id="message" rows="1" maxlength="2000" placeholder="Ask a design doubt" aria-label="Ask a design doubt"></textarea><button class="send">${icon('<path d="M22 2 11 13M22 2l-7 20-4-9-9-4Z"/>')}<span class="sr">Send</span></button></div></form>`;
  const box = $('message');
  const button = main.querySelector('.send');
  let messages = [];
  let waiting = null; // the question being answered
  let shots = []; // pictures waiting above the box, as data addresses
  const kept = new Map(); // the pictures of this visit, by message
  const showShots = () => {
    $('shots').hidden = !shots.length;
    $('shots').innerHTML = shots.map((src, i) => `<span class="thumb"><img src="${src}" alt="Image ${i + 1}"><button type="button" data-drop="${i}" aria-label="Remove image ${i + 1}">✕</button></span>`).join('') + (shots.length ? `<div class="asks">${ABOUT.map((text) => `<button type="button" class="chip" data-about>${text}</button>`).join('')}</div>` : '');
    box.placeholder = shots.length ? 'Ask about this image' : 'Ask a design doubt';
  };
  const add = async (files) => {
    const list = files.slice(0, MOST - shots.length);
    if (list.length < files.length) toast(`${MOST} images at a time. The rest were left out.`);
    const ready = (await Promise.all(list.map((file) => shrink(file).catch(() => null)))).filter(Boolean);
    if (!current()) return;
    if (ready.length < list.length) toast('That image could not be opened. Try a PNG or JPEG.');
    shots = [...shots, ...ready].slice(0, MOST);
    showShots();
    box.focus({ preventScroll: true });
  };
  const menu = (open) => {
    $('quick-menu').hidden = !open;
    $('plus').setAttribute('aria-expanded', open);
    if (!open) return;
    keep(QUICK_TRIED);
    $('quick-tip')?.remove();
    const answered = messages.some((m) => !m.mine);
    $('quick-menu').innerHTML = `<button type="button" data-shot>${icon(PICTURE)}<span>Image reference<small>Ask about a screen or design</small></span></button>${QUICK.map((q, i) => (q.after && !answered ? '' : `<button type="button" data-quick="${i}">${icon(q.icon)}<span>${q.text}${q.note ? `<small>${q.note}</small>` : ''}</span></button>`)).join('')}${answered ? `<b>Quick questions</b>${STARTERS.map((text) => `<button type="button" class="ready" data-ready>${text}</button>`).join('')}` : ''}`;
    $('quick-menu').querySelector('button').focus({ preventScroll: true });
  };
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
  const ask = async (typed) => {
    if (waiting || (!typed && !shots.length)) return;
    if (isOff()) { if (!box.value) box.value = typed; return toast('Buddy needs internet. Your question stays here.'); }
    const text = typed || 'What can I learn from this design?';
    const sent = shots;
    waiting = { mine: true, body: text, at: new Date().toISOString(), ...(sent.length && { pictures: sent }) };
    const before = [...messages].reverse().find((m) => kept.has(m.id));
    const bare = (list) => list.map((src) => src.slice(src.indexOf(',') + 1));
    shots = [];
    showShots();
    box.value = '';
    grow();
    button.disabled = true;
    draw();
    try {
      const data = await call('/api/buddy', { body: text, sessions: sessions(), images: bare(sent), ...(before && !sent.length && { again: { id: before.id, images: bare(kept.get(before.id)) } }) });
      if (!current()) return;
      if (sent.length) kept.set(data.messages[0].id, data.messages[0].pictures = sent);
      messages = [...messages, ...data.messages];
      left(data.left);
    } catch (error) {
      if (!current()) return;
      // The question goes back into the box, ready to send again.
      if (!box.value) box.value = typed;
      if (!shots.length) { shots = sent; showShots(); }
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
  $('plus').addEventListener('click', (event) => { event.stopPropagation(); menu($('quick-menu').hidden); });
  $('quick-menu').addEventListener('click', (event) => {
    event.stopPropagation();
    const choice = event.target.closest('button');
    if (!choice) return;
    menu(false);
    if ('shot' in choice.dataset) $('shot').click();
    else if ('ready' in choice.dataset) ask(choice.textContent);
    else {
      const { ask: words, first } = QUICK[choice.dataset.quick];
      ask(first && !messages.some((m) => !m.mine) ? first : words);
    }
  });
  // A tap elsewhere or Escape closes the menu.
  main.addEventListener('click', () => { if (current() && !$('quick-menu').hidden) menu(false); });
  $('composer').addEventListener('keydown', (event) => { if (event.key === 'Escape' && !$('quick-menu').hidden) { menu(false); $('plus').focus(); } });
  $('shot').addEventListener('change', (event) => {
    event.stopPropagation();
    const files = [...event.target.files];
    event.target.value = '';
    if (files.length) add(files);
  });
  $('shots').addEventListener('click', (event) => {
    const about = event.target.closest('[data-about]');
    if (about) { event.stopPropagation(); return ask(about.textContent); }
    const button = event.target.closest('[data-drop]');
    if (!button) return;
    event.stopPropagation();
    shots = shots.filter((_, i) => i !== Number(button.dataset.drop));
    showShots();
  });
  box.addEventListener('paste', (event) => {
    const files = [...event.clipboardData?.files ?? []].filter((f) => f.type.startsWith('image/'));
    if (!files.length || event.clipboardData.getData('text/plain')) return;
    event.preventDefault();
    add(files);
  });
  $('composer').addEventListener('submit', (event) => { event.preventDefault(); event.stopPropagation(); ask(box.value.trim()); });
  $('thread').addEventListener('click', (event) => {
    const starter = event.target.closest('[data-ask-buddy]');
    if (starter) ask(starter.textContent);
    const drawn = event.target.closest('[data-zoom]');
    if (drawn) zoom(drawn.querySelector('img'));
  });
  // A drawing the browser can't read is taken away; the words still stand.
  $('thread').addEventListener('error', (event) => event.target.closest?.('.drawn')?.remove(), true);
  // Pictures get their height late, so the newest message is brought back into view.
  $('thread').addEventListener('load', (event) => { if (event.target.closest?.('.msg:last-child')) bottom(); }, true);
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
  if (openMenu && current()) menu(true);
  openMenu = false;
}

const TOLD = 'buddyTold';
const told = () => { try { localStorage.setItem(TOLD, '1'); } catch { /* private mode */ } };

// Shown once on each device, after the earlier guides, and only when Buddy can answer.
// Whoever has not met Buddy yet gets the introduction in the same guide.
const QUICK_TOLD = 'buddyQuickTold';
const QUICK_TRIED = 'buddyQuickTried';
const has = (key) => { try { return Boolean(localStorage.getItem(key)); } catch { return true; } };
const keep = (key) => { try { localStorage.setItem(key, '1'); } catch { /* private mode */ } };
let openMenu = false; // "Try it" opens the chat with its menu already open

export async function tellBuddy() {
  if (has(QUICK_TOLD)) return;
  const met = has(TOLD) || location.hash === '#chat/buddy';
  const { buddy } = await call('/api/chat').catch(() => ({}));
  // Anything else on screen goes first; this waits for the next visit.
  if (!buddy || document.querySelector('dialog[open]')) return;
  const row = (paths, text) => `<span>${icon(paths)}${text}</span>`;
  document.body.insertAdjacentHTML('beforeend', `<dialog class="search sheet popup buddy-new" aria-labelledby="buddy-head">
    <div class="demo demo-quick" aria-hidden="true">
      <div class="q-menu">${row(PICTURE, 'Image reference')}${row(QUICK[1].icon, 'Show an example')}${row(QUICK[2].icon, 'Quiz me')}</div>
      <div class="q-answer">${BUDDY}<p>Here is one.<svg viewBox="0 0 150 62"><rect width="71" height="62" rx="8"/><rect x="79" width="71" height="62" rx="8"/><path class="q-text" d="M5 9h36M5 17h24M91 15h34M91 24h22"/><path class="q-button" d="M9 29h53M95 45h39"/></svg></p></div>
      <div class="q-bar"><i>${SPARKLES}</i>Ask a design doubt</div></div>
    <h2 id="buddy-head">${met ? 'Ask Buddy in one tap' : 'Daybook now has a Buddy'}</h2>
    ${met ? '' : '<p class="note">Ask your design doubts with your Buddy, any time. Buddy is in your chats.</p>'}
    <ol class="steps-3"><li>Tap the sparkles beside the text bar.</li><li>Pick an option: add an image, see an example drawn, or take a quiz.</li><li>Buddy answers. No typing needed.</li></ol>
    <button type="button" class="btn primary wide" data-to-buddy>Try it</button><button type="button" class="btn wide">Got it</button></dialog>`);
  const box = document.querySelector('.buddy-new');
  box.addEventListener('close', () => { told(); keep(QUICK_TOLD); box.remove(); });
  box.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    event.stopPropagation();
    box.close();
    if (!('toBuddy' in button.dataset)) return;
    if (location.hash === '#chat/buddy' && $('plus')) return $('plus').click();
    openMenu = true;
    location.hash = '#chat/buddy';
  });
  box.showModal();
}
