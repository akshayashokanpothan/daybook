// About the mentee: a card that fills as they type, and the number Akshay already knows.
import { call } from './account.js';
import { artHtml } from './states.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

const FIELDS = ['name', 'address', 'landmark', 'pin', 'goal', 'dob'];
const bornText = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const saved = (course) => read(`profile:${course}`, {});
const complete = (p) => FIELDS.every((key) => p[key]);
// +91 98765 43210
const phoneText = (phone) => phone.replace(/^(\+91)(\d{5})(\d{5})$/, '$1 $2 $3');

function cardHtml(p, { stamp = false } = {}) {
  const lines = [p.address, [p.landmark && `Near ${p.landmark}`, p.pin].filter(Boolean).join(' · '), p.dob && `Born ${bornText(p.dob)}`, p.goal && `Goal: ${p.goal}`].filter(Boolean);
  return `<div class="id-card">${stamp && p.phone ? '<span class="stamp">VERIFIED</span>' : ''}<small>DAYBOOK MENTEE</small><b>${esc(p.name || 'Your name')}</b>
    ${lines.length ? `<p>${lines.map(esc).join('<br>')}</p>` : '<i></i><i></i>'}${p.phone ? `<p><strong>${esc(phoneText(p.phone))}</strong></p>` : ''}</div>`;
}

const field = (key, label, value, attrs) => `<label>${label}${key === 'address' || key === 'goal'
  ? `<textarea name="${key}" rows="3" required ${attrs}>${esc(value)}</textarea>`
  : `<input name="${key}" value="${esc(value)}" required ${attrs}>`}</label>`;

function formHtml(p, course) {
  const values = { ...p, ...read(`draft:${course}:profile`, {}) };
  return `${cardHtml(values)}<form data-about="mentee">
    ${field('name', 'Full name', values.name, 'minlength="2" maxlength="80" autocomplete="name"')}
    ${field('address', 'Full address', values.address, 'minlength="5" maxlength="300" autocomplete="street-address"')}
    <div class="pair">${field('landmark', 'Landmark', values.landmark, 'minlength="2" maxlength="120"')}
    ${field('pin', 'Pin code', values.pin, 'inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="6" autocomplete="postal-code" title="6 digit pin code"')}</div>
    ${field('dob', 'Date of birth', values.dob, `type="date" min="1930-01-01" max="${new Date().getFullYear() - 10}-12-31" autocomplete="bday"`)}
    ${field('goal', 'Learning goal: what do you want from this mentorship?', values.goal, 'minlength="3" maxlength="300"')}
    <div class="phone"><span>Phone number</span><p>${p.phone ? `${esc(phoneText(p.phone))}<em>✓ Verified</em>` : 'Not added yet'}</p>
    <small>To change it, <button type="button" data-ask-phone>ask Akshay</button></small></div>
    <button class="btn primary wide" type="submit">Save profile</button></form>`;
}

const doneHtml = (p) => `${cardHtml(p, { stamp: true })}<div class="mine-done">${artHtml('happy')}<p>Your page is complete.</p></div>
  <button class="btn wide" type="button" data-about-edit>Edit details</button>`;

// A birthday on 29 February is kept on the 28th in other years.
function birthday(dob, now = new Date()) {
  if (!dob) return false;
  let [, month, day] = dob.split('-').map(Number);
  if (month === 2 && day === 29 && new Date(now.getFullYear(), 1, 29).getDate() !== 29) day = 28;
  return now.getMonth() + 1 === month && now.getDate() === day;
}

const HAT = '<g transform="rotate(-9 128 42)"><path d="M104 48L130 -6L158 44Q132 56 104 48Z" fill="#FF8FA3"/><path d="M114 27q18 9 33-1M108 39q23 12 45 0" stroke="#FFD166" stroke-width="6" fill="none"/><circle cx="130" cy="-7" r="8" fill="#FFD166"/></g>';
const CAKE = '<g transform="translate(160 132)"><rect y="34" width="74" height="40" rx="9" fill="#FF8FA3"/><path d="M0 46q9 12 18 0t19 0 19 0 18 0v-6q0-9-9-9H9q-9 0-9 9z" fill="#fff"/><rect x="33" y="8" width="8" height="24" rx="3" fill="#4F8BFF"/><path d="M37-12q11 12 0 19q-11-7 0-19z" fill="#FFD166"/></g>';
const partyArt = (cake) => artHtml('happy').replace('viewBox="0 0 250 226"', 'viewBox="0 -22 250 248"').replace('</svg>', `${HAT}${cake ? CAKE : ''}</svg>`);
const first = (name) => String(name ?? '').trim().split(/\s+/)[0];
const CONFETTI = `<span class="confetti" aria-hidden="true">${'<i></i>'.repeat(14)}</span>`;
const wishButton = (email, course, text, label) => `<button type="button" class="btn primary wide" data-wish="draft:${esc(email)}:${esc(course)}" data-course="${esc(course)}" data-text="${esc(text)}">${label}</button>`;

// On the mentee's own Home, for the day.
export function birthdayHtml(user) {
  const p = saved(user.course);
  if (!birthday(p.dob)) return '';
  return `<section class="bday">${CONFETTI}${partyArt(true)}<h2>Happy birthday, ${esc(first(p.name || user.name))}</h2>
    <p>Another page full of good things. Akshay and I are cheering for you.</p>${wishButton(user.email, user.course, 'Thank you! ', 'Thank you')}</section>`;
}

// On the mentor's Home.
export const wishesHtml = (user, team) => team.filter((m) => birthday(m.profile?.dob)).map((m) =>
  `<section class="bday small">${partyArt(false)}<div><h2>${esc(m.name)}'s birthday today</h2><p>Send a wish. The chat opens with a message ready.</p></div>
    ${wishButton(user.email, m.course, `Happy birthday, ${first(m.name)}! 🎂`, 'Send a wish')}</section>`).join('');

// Said once to a mentee whose page is not filled in yet.
export function tellProfile(user) {
  try { if (localStorage.getItem('profileTold')) return; } catch { return; }
  if (complete(saved(user.course))) return;
  // One at a time: after whatever is already being said.
  const open = document.querySelector('dialog[open]');
  if (open) return open.addEventListener('close', () => setTimeout(() => tellProfile(user), 300), { once: true });
  document.body.insertAdjacentHTML('beforeend', `<dialog class="search sheet popup profile-new" aria-labelledby="profile-head">${artHtml('happy')}
    <h2 id="profile-head">Fill in your profile</h2>
    <p class="note">Tap your picture at the top, then add your name, address, birthday and learning goal. Your number is already there.</p>
    <button type="button" class="btn primary wide" data-fill>Fill it now</button><button type="button" class="btn wide">Later</button></dialog>`);
  const box = document.querySelector('.profile-new');
  box.addEventListener('close', () => {
    try { localStorage.setItem('profileTold', '1'); } catch { /* private mode */ }
    box.remove();
  });
  box.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    event.stopPropagation();
    box.close();
    if ('fill' in button.dataset) location.hash = 'profile';
  });
  box.showModal();
}

let me;
let say = () => {};

export const aboutHtml = (user) => {
  const p = saved(user.course);
  return `<section id="about-me" class="mine"><h3>Your details</h3><p class="hint">Only you and Akshay see these.</p>${complete(p) && !read(`draft:${user.course}:profile`, null) ? doneHtml(p) : formHtml(p, user.course)}</section>`;
};

// What the mentor sees on the mentee's page, with the only place the number can be changed.
export function menteeAboutHtml(course, name) {
  const p = saved(course);
  return `<section id="about-them" class="mine">${FIELDS.some((key) => p[key]) ? cardHtml(p, { stamp: complete(p) }) : `<p class="hint">${esc(name)} has not filled this in yet.</p>`}
    <form data-about="mentor" data-course="${esc(course)}"><label>Phone number, shown to ${esc(name)} as verified<input name="phone" type="tel" inputmode="tel" value="${esc(phoneText(p.phone ?? ''))}" required></label>
    <button class="btn wide" type="submit">Save number</button></form></section>`;
}

const typed = (form) => Object.fromEntries(FIELDS.map((key) => [key, form.elements[key].value]));

document.addEventListener('input', (event) => {
  const form = event.target.closest?.('form[data-about="mentee"]');
  if (!form) return;
  const values = typed(form);
  write(`draft:${me.course}:profile`, values);
  form.parentElement.querySelector('.id-card').outerHTML = cardHtml({ ...saved(me.course), ...values });
});

document.addEventListener('submit', async (event) => {
  const form = event.target;
  const who = form.dataset.about;
  if (!who) return;
  event.preventDefault();
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  const course = who === 'mentor' ? form.dataset.course : me.course;
  try {
    const body = who === 'mentor' ? { action: 'phone', course, phone: form.elements.phone.value } : { action: 'profile', ...typed(form) };
    const { profile } = await call('/api/work', body);
    write(`profile:${course}`, profile);
    if (who === 'mentor') {
      form.elements.phone.value = phoneText(profile.phone);
      const card = form.parentElement.querySelector('.id-card');
      if (card) card.outerHTML = cardHtml(profile, { stamp: complete(profile) });
      say('Number saved.');
    } else {
      localStorage.removeItem(`draft:${course}:profile`);
      document.activeElement?.blur();
      document.getElementById('about-me').outerHTML = aboutHtml(me);
      say('Profile saved.');
    }
  } catch (error) {
    say(error.status === 400 ? (who === 'mentor' ? 'Enter a 10 digit mobile number.' : 'Check the details and try again.') : 'Not saved. Check your connection and try again.');
  }
  button.disabled = false;
});

document.addEventListener('click', (event) => {
  const wish = event.target.closest('[data-wish]');
  if (wish) {
    if (!read(wish.dataset.wish, '')) write(wish.dataset.wish, wish.dataset.text);
    location.hash = `chat/${wish.dataset.course}`;
  } else if (event.target.closest('[data-about-edit]')) {
    const section = document.getElementById('about-me');
    section.querySelector('.mine-done').previousElementSibling.remove();
    section.querySelector('.mine-done').remove();
    section.querySelector('[data-about-edit]').outerHTML = formHtml(saved(me.course), me.course);
    section.querySelector('input').focus();
  } else if (event.target.closest('[data-ask-phone]')) {
    // The request is written in the chat, ready to send.
    if (!read(`draft:${me.email}:${me.course}`, '')) write(`draft:${me.email}:${me.course}`, 'Please change my phone number to ');
    location.hash = `chat/${me.course}`;
  }
});

export function wireAbout(user, toast) {
  me = user;
  say = toast;
}
