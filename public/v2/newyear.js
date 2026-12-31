// New Year: a string of crackers, fireworks behind the title, and a greeting shown once.
// theme.js turns it on by the date (data-newyear on <html>), so it ends by itself. To remove it for good:
// delete this file, its lines in app.js and theme.js, and the New Year block in styles.css.
import { pixel } from './pixel.js';

const LOOP = 4200; // ms, the time in which each firework goes off once
const still = matchMedia('(prefers-reduced-motion: reduce)');
const dark = () => document.documentElement.dataset.theme === 'dark';

export const festive = () => 'newyear' in document.documentElement.dataset;

const NIGHT = { gold: '#FFD166', red: '#FF6B6B', blue: '#7FB2FF', green: '#7CE0A3', pink: '#F7A1E0', tip: '#FFF4D6' };
const DAY = { gold: '#E09B00', red: '#DC2626', blue: '#2563EB', green: '#15803D', pink: '#C026A8', tip: '#E09B00' };
// Across and down (0 to 1), size, colour, when in the loop it starts.
const HEAD = [[.62, .32, 50, 'gold', .02], [.88, .3, 40, 'red', .35], [.44, .27, 32, 'blue', .6]];
const CARD = [[.68, .27, 44, 'gold', .02], [.44, .2, 30, 'blue', .38], [.86, .62, 48, 'red', .62], [.9, .26, 30, 'green', .2]];
// A wide screen has room on both sides of the page.
const SIDES = [[.83, .45, 80, 'gold', .02], [.17, .5, 74, 'red', .3], [.93, .62, 52, 'blue', .55], [.22, .27, 40, 'green', .7]];
const FULL = [[.22, .17, 92, 'gold', .02], [.8, .13, 78, 'blue', .3], [.52, .3, 64, 'pink', .55], [.14, .74, 70, 'green', .45], [.86, .7, 88, 'red', .12], [.45, .87, 60, 'gold', .72]];

function draw(c, w, h, bursts, t, colours) {
  c.clearRect(0, 0, w, h);
  const grow = bursts === FULL ? Math.min(1.9, Math.max(1, Math.min(w, h) / 480)) : 1;
  for (const [across, down, base, name, from] of bursts) {
    const size = base * grow;
    const x = across * w;
    const y = down * h;
    const p = (t - from + 1) % 1;
    if (t < from) continue; // not yet, in the first loop
    if (p < .22) { // on its way up
      const top = h - (h - y) * (1 - (1 - p / .22) ** 2);
      const trail = c.createLinearGradient(0, top, 0, top + 38);
      trail.addColorStop(0, colours.gold);
      trail.addColorStop(1, `${colours.gold}00`);
      c.strokeStyle = trail;
      c.lineWidth = 2;
      c.beginPath(); c.moveTo(x, top); c.lineTo(x, top + 38); c.stroke();
      continue;
    }
    const q = (p - .22) / .78;
    const grown = 1 - (1 - q) ** 3;
    c.globalAlpha = Math.min(1, (1 - q) * 1.5);
    const glow = c.createRadialGradient(x, y, 0, x, y, size * 1.2);
    glow.addColorStop(0, `${colours[name]}32`);
    glow.addColorStop(1, `${colours[name]}00`);
    c.fillStyle = glow;
    c.fillRect(x - size * 1.3, y - size * 1.3, size * 2.6, size * 2.6);
    c.fillStyle = colours.tip;
    for (const [count, reach, dot] of [[22, 1, 1.7], [12, .55, 1.1]]) {
      c.strokeStyle = reach === 1 ? colours[name] : colours.tip;
      c.lineWidth = dot;
      for (let i = 0; i < count; i++) {
        const angle = i / count * 2 * Math.PI + reach + across * 9;
        const r = size * reach * grown * (.9 + .1 * Math.sin(i * 7));
        const tail = r * (.62 + .2 * q);
        const fall = size * .28 * q * q;
        const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
        c.beginPath(); c.moveTo(x + dx * tail, y + dy * tail + fall * .7); c.lineTo(x + dx * r, y + dy * r + fall); c.stroke();
        c.beginPath(); c.arc(x + dx * r, y + dy * r + fall, dot, 0, 7); c.fill();
      }
    }
    c.globalAlpha = 1;
  }
}

// Runs non-stop until its canvas has gone. To save battery it draws 30 times a second at most, and
// nothing while it is out of sight: scrolled away, inside a chat, or Daybook in the background.
function play(canvas, bursts, night) {
  const c = canvas.getContext('2d');
  const paint = (t) => {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const scale = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) { canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale); }
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.lineCap = 'round';
    draw(c, w, h, bursts === HEAD && w >= 1080 ? SIDES : bursts, t, night || dark() ? NIGHT : DAY);
  };
  if (still.matches) { paint(1.7); return; }
  let began;
  let drawn = 0;
  const step = (time) => {
    began ??= time;
    if (!canvas.isConnected) return;
    requestAnimationFrame(step);
    if (time - drawn < 30 || canvas.getBoundingClientRect().bottom <= 0) return;
    drawn = time;
    const t = (time - began) / LOOP;
    // The first loop starts empty; after that every firework repeats, until the last one has gone out.
    paint(t < 1 ? t : 1 + t % 1);
  };
  requestAnimationFrame(step);
}

function crackers(width) {
  const count = Math.round(width / 23);
  const sag = 20;
  const one = (i) => {
    const u = i / (count - 1);
    return `<g transform="translate(${(14 + u * (width - 28)).toFixed(1)} ${(8 + Math.sin(u * Math.PI) * sag).toFixed(1)}) rotate(${i % 2 ? -16 : 16})"><rect x="-4" y="2" width="8" height="21" rx="2.5" fill="${i % 3 === 1 ? '#E0353F' : '#C9252F'}"/><path d="M-4 6h8v3h-8zM-4 17h8v2h-8z" fill="#FFD166"/></g>`;
  };
  const rays = Array.from({ length: 11 }, (_, i) => {
    const angle = i / 11 * 2 * Math.PI;
    const far = 8 + i % 3 * 2.5;
    return `M${(Math.cos(angle) * 3).toFixed(1)} ${(Math.sin(angle) * 3).toFixed(1)}L${(Math.cos(angle) * far).toFixed(1)} ${(Math.sin(angle) * far).toFixed(1)}`;
  }).join('');
  return `<svg width="${width}" height="62" viewBox="0 0 ${width} 62"><path d="M0 8Q${width / 2} ${8 + sag * 2} ${width} 8" fill="none" stroke="#C99A3F" stroke-width="2"/>${Array.from({ length: count }, (_, i) => one(i)).join('')}
    <g transform="translate(${width - 13} 13)"><path class="ny-spark" d="${rays}" stroke="#FFC233" stroke-width="1.7" stroke-linecap="round"/></g></svg>`;
}

// The string of crackers and the fireworks behind the title.
export function decorate() {
  if (!festive()) return;
  document.body.insertAdjacentHTML('afterbegin', '<div class="ny" aria-hidden="true"><canvas></canvas><div></div></div>');
  const [canvas, string] = document.querySelector('.ny').children;
  let width = 0;
  new ResizeObserver(([{ contentRect }]) => {
    if (Math.round(contentRect.width) === width || !contentRect.width) return;
    width = Math.round(contentRect.width);
    string.innerHTML = crackers(width);
  }).observe(string);
  play(canvas, HEAD);
  if (still.matches) return;
  addEventListener('pointerdown', spark, { capture: true, passive: true });
  // A finger that scrolls the page only keeps sending touch events, so those are used for touch.
  const quiet = { capture: true, passive: true };
  addEventListener('touchstart', ({ touches: [t] }) => startChain(t), quiet);
  addEventListener('touchmove', ({ touches: [t] }) => chain(t), quiet);
  addEventListener('mousedown', startChain, quiet);
  addEventListener('mousemove', (event) => { if (event.buttons & 1) chain(event); }, quiet);
}

// Dragging leaves a string of crackers behind the finger, and they go off one after another.
const GAP = 24;
let from; // where the last cracker of the string hangs
let links = 0;

function startChain({ clientX, clientY }) { from = { x: clientX, y: clientY }; }

function chain({ clientX, clientY }) {
  if (!from) return;
  const far = Math.hypot(clientX - from.x, clientY - from.y);
  if (far < GAP) return;
  let layer = document.querySelector('.ny-chain');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'ny-chain';
    layer.setAttribute('aria-hidden', 'true');
    if (layer.showPopover) layer.popover = 'manual';
    document.body.append(layer);
    layer.showPopover?.();
  }
  const angle = Math.atan2(clientY - from.y, clientX - from.x);
  const colours = Object.values(dark() || document.querySelector('.ny-hello') ? NIGHT : DAY);
  // A quick flick skips over places, so they are filled in, up to a sensible number.
  const count = Math.min(14, Math.floor(far / GAP));
  for (let i = 0; i < count && layer.childElementCount < 60; i++) {
    const link = document.createElement('div');
    link.className = 'ny-link';
    link.style.cssText = `left:${from.x}px;top:${from.y}px;--turn:${angle}rad;--wait:${i * 25}ms`;
    const rays = Array.from({ length: 8 }, (_, r) => {
      const a = links + r * Math.PI / 4;
      const reach = r % 2 ? 17 : 25;
      return `<path d="M${Math.cos(a) * 7} ${Math.sin(a) * 7}L${Math.cos(a) * reach} ${Math.sin(a) * reach}" stroke="${colours[(links + r) % colours.length]}"/>`;
    }).join('');
    link.innerHTML = `<svg class="ny-hang" viewBox="-30 -30 60 60"><path d="M0 0H${GAP}" stroke="#C99A3F"/><g transform="rotate(${links % 2 ? 24 : -24}) translate(0 ${links % 2 ? 0 : -22})"><rect x="-4" y="1" width="8" height="20" rx="2.5" fill="${links % 3 ? '#E0353F' : '#C9252F'}"/><path d="M-4 6H4M-4 16H4" stroke="#FFD166"/></g></svg><svg class="ny-pop" viewBox="-30 -30 60 60">${rays}</svg>`;
    links += 1;
    layer.append(link);
    setTimeout(() => { link.remove(); if (!layer.childElementCount) layer.remove(); }, 850 + i * 25);
    from = { x: from.x + Math.cos(angle) * GAP, y: from.y + Math.sin(angle) * GAP };
  }
  if (far / GAP > count) from = { x: clientX, y: clientY };
}

// A little cracker goes off wherever a finger or the mouse presses. It never takes the tap itself.
function spark({ clientX, clientY }) {
  if (document.querySelectorAll('.ny-tap').length > 5) return;
  const colours = Object.values(dark() || document.querySelector('.ny-hello') ? NIGHT : DAY);
  const turn = Math.random() * 6;
  const rays = Array.from({ length: 14 }, (_, i) => {
    const angle = turn + i / 14 * 2 * Math.PI;
    const far = i % 2 ? 26 : 38 + Math.random() * 6;
    const [x, y] = [Math.cos(angle), Math.sin(angle)];
    const colour = colours[i % colours.length];
    return `<path pathLength="1" d="M${x * 6} ${y * 6}L${x * far} ${y * far}" stroke="${colour}"/><circle cx="${x * far}" cy="${y * far}" r="1.8" fill="${colour}"/>`;
  }).join('');
  const box = document.createElement('div');
  box.className = 'ny-tap';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = `left:${clientX - 50}px;top:${clientY - 50}px`;
  box.innerHTML = `<svg viewBox="-50 -50 100 100" width="100" height="100">${rays}</svg>`;
  // As a popover it shows above an open pop-up too; an older browser draws it under one.
  if (box.showPopover) box.popover = 'manual';
  document.body.append(box);
  box.showPopover?.();
  setTimeout(() => box.remove(), 650);
}

// The big card at the top of Home, until it is closed. It sits outside the page's own content, so a refresh
// of that content does not restart it; styles.css shows it on Home only.
export function homeCard(name) {
  const closed = () => { try { return localStorage.getItem('newYearCard'); } catch { return false; } };
  if (!festive() || closed() || document.querySelector('.ny-card')) return;
  document.getElementById('main').insertAdjacentHTML('beforebegin', `<section class="ny-card" aria-label="Happy New Year"><canvas aria-hidden="true"></canvas>
    <div><p>Happy New Year, <span></span></p>${pixel('2027', 7)}<small>Here's to a little better, every day.</small></div>
    <button type="button" aria-label="Close the New Year card"><i>✕</i></button></section>`);
  const card = document.querySelector('.ny-card');
  card.querySelector('span').textContent = name.split(' ')[0];
  card.querySelector('button').addEventListener('click', () => {
    try { localStorage.setItem('newYearCard', '1'); } catch { /* private mode */ }
    card.remove();
    document.getElementById('main').focus({ preventScroll: true });
  });
  play(card.querySelector('canvas'), CARD, true);
}

// The greeting fills the screen once on each device. It counts as seen when it is closed.
export function greet(name, then) {
  const seen = () => { try { return localStorage.getItem('newYear2027'); } catch { return true; } };
  if (!festive() || seen()) return then();
  document.body.insertAdjacentHTML('beforeend', `<dialog class="ny-hello" aria-labelledby="ny-head"><canvas aria-hidden="true"></canvas><div>
    ${pixel('2027', 12)}<h2 id="ny-head">Happy New Year,<br><span></span></h2><p>Here's to a little better, every day.</p><button type="button">Start 2027</button></div></dialog>`);
  const box = document.querySelector('.ny-hello');
  box.querySelector('span').textContent = name.split(' ')[0];
  box.querySelector('button').addEventListener('click', () => box.close());
  box.addEventListener('close', () => {
    try { localStorage.setItem('newYear2027', '1'); } catch { /* private mode */ }
    box.remove();
    then();
  });
  box.showModal();
  play(box.querySelector('canvas'), FULL, true);
}
