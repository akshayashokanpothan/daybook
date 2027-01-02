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
  if (event.target.closest('[data-about-edit]')) {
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
