// The New Year look "Fresh page": a notebook edge on top, a page-a-day card on Home, and ink under the finger.
// theme.js turns it on by the date (data-newyear on <html>), so it ends by itself. To remove it for good:
// delete this file, its lines in app.js and theme.js, and the New Year block in styles.css.
import { pixel } from './pixel.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const DAYS = 365;

export const festive = () => 'newyear' in document.documentElement.dataset;

// Which day of 2027 it is where the person is.
const pageNumber = (now = new Date()) => Math.max(1, Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(2027, 0, 1)) / 864e5) + 1);
export const pageLine = () => `Page ${pageNumber()} of ${DAYS}`;

// Draws again whenever the width of `box` changes.
function fit(box, draw) {
  let width = 0;
  new ResizeObserver(([{ contentRect }]) => {
    const next = Math.round(contentRect.width);
    if (!next || next === width) return;
    width = next;
    box.innerHTML = draw(width);
  }).observe(box);
}

const rings = (width) => `<svg width="${width}" height="40">${Array.from({ length: Math.ceil(width / 26) }, (_, i) => {
  const x = 16 + i * 26;
  return `<circle cx="${x}" cy="26" r="5"/><path d="M${x - 4} 27C${x - 7} 2 ${x + 7} 2 ${x + 4} 27"/>`;
}).join('')}</svg>`;

// A dot for every day of the year: the days so far are in ink, and today's beats.
function dots(width) {
  const gap = 5.5;
  const across = Math.floor((width - 5) / gap);
  const today = pageNumber();
  return `<svg width="${width}" height="${Math.ceil(DAYS / across) * gap + 5}">${Array.from({ length: DAYS }, (_, i) =>
    `<circle cx="${(5 + i % across * gap).toFixed(1)}" cy="${(5 + Math.floor(i / across) * gap).toFixed(1)}" r="${i === today - 1 ? 3.6 : i < today ? 2.3 : 1.7}"${i < today ? ` class="${i === today - 1 ? 'today' : 'gone'}"` : ''}/>`).join('')}</svg>`;
}

export function decorate() {
  if (!festive()) return;
  document.body.insertAdjacentHTML('afterbegin', '<div class="ny" aria-hidden="true"></div>');
  fit(document.querySelector('.ny'), rings);
  if (still.matches) return;
  const quiet = { capture: true, passive: true };
  addEventListener('pointerdown', drop, quiet);
  // A finger that scrolls the page only keeps sending touch events, so those are used for touch.
  addEventListener('touchstart', ({ touches: [t] }) => lift(t), quiet);
  addEventListener('touchmove', ({ touches: [t] }) => write(t), quiet);
  addEventListener('mousedown', lift, quiet);
  addEventListener('mousemove', (event) => { if (event.buttons & 1) write(event); }, quiet);
}

// The card at the top of Home, until it is closed. It sits outside the page's own content, so a refresh of
// that content does not restart it; styles.css shows it on Home only.
export function homeCard(name) {
  const closed = () => { try { return localStorage.getItem('newYearPage'); } catch { return false; } };
  if (!festive() || closed() || document.querySelector('.ny-card')) return;
  const leaf = (date) => `<b>${date.toLocaleDateString('en-GB', { month: 'short' })}</b><span>${date.getDate()}</span>`;
  const day = pageNumber();
  document.getElementById('main').insertAdjacentHTML('beforebegin', `<section class="ny-card" aria-label="Happy New Year">
    <div class="ny-day" aria-hidden="true"><div>${leaf(new Date(2027, 0, day))}</div><div class="old">${leaf(new Date(2027, 0, day - 1))}</div></div>
    <p>Happy New Year, <span></span></p>${pixel('2027', 6)}<small>A fresh page. ${DAYS} days to fill.</small><div class="ny-year" role="img" aria-label="Day ${day} of ${DAYS}"></div>
    <button type="button" aria-label="Close the New Year card"><i>✕</i></button></section>`);
  const card = document.querySelector('.ny-card');
  card.querySelector('p span').textContent = name.split(' ')[0];
  fit(card.querySelector('.ny-year'), dots);
  card.querySelector('button').addEventListener('click', () => {
    try { localStorage.setItem('newYearPage', '1'); } catch { /* private mode */ }
    card.remove();
    document.getElementById('main').focus({ preventScroll: true });
  });
}

// Ink. It is drawn on a sheet over the whole screen that never takes a tap itself. As a popover the sheet is
// above an open pop-up too; an older browser draws it under one.
function ink(shape, ms) {
  let sheet = document.querySelector('.ny-ink');
  if (!sheet) {
    sheet = document.createElement('div');
    sheet.className = 'ny-ink';
    sheet.setAttribute('aria-hidden', 'true');
    sheet.innerHTML = '<svg></svg>';
    if (sheet.showPopover) sheet.popover = 'manual';
    document.body.append(sheet);
    sheet.showPopover?.();
  }
  const svg = sheet.firstChild;
  if (svg.childElementCount > 120) return;
  svg.insertAdjacentHTML('beforeend', shape);
  const mark = svg.lastChild;
  setTimeout(() => { mark.remove(); if (!svg.childElementCount) sheet.remove(); }, ms);
}

// A touch leaves a drop,
function drop({ clientX, clientY }) {
  const turn = Math.random() * 6;
  const splash = Array.from({ length: 9 }, (_, i) => {
    const angle = turn + i / 9 * 2 * Math.PI;
    const far = i % 2 ? 22 : 29;
    return `<circle cx="${(Math.cos(angle) * far).toFixed(1)}" cy="${(Math.sin(angle) * far).toFixed(1)}" r="${i % 3 + 1.8}"/>`;
  }).join('');
  ink(`<g transform="translate(${clientX} ${clientY})"><g class="drop"><path d="M-13 0q3-13 13-12t11 11q-2 13-12 13t-12-12z"/>${splash}</g></g>`, 700);
}

// and dragging writes a line that dries up.
let from;
function lift({ clientX, clientY }) { from = [clientX, clientY]; }
function write({ clientX, clientY }) {
  if (!from || Math.hypot(clientX - from[0], clientY - from[1]) < 5) return;
  ink(`<path class="line" d="M${from[0]} ${from[1]}L${clientX} ${clientY}"/>`, 1000);
  from = [clientX, clientY];
}
