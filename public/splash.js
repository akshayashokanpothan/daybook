// The first-load screen: a kid puzzled by UI and UX pieces. Styles are under .splash in styles.css.
const SCENE = `<svg class="scene" viewBox="0 0 800 640"><defs><clipPath id="splash-page"><path d="M-300-300H1100V640H-300z"/></clipPath></defs><circle cx="400" cy="330" r="290" fill="#BFDBFE"/><ellipse cx="400" cy="310" rx="345" ry="238" fill="none" stroke="#60A5FA" stroke-width="5" stroke-linecap="round" class="dash"/>
<g clip-path="url(#splash-page)"><path d="M250 660c0-120 22-206 150-206s150 86 150 206z" fill="#2563EB"/><path d="M336 462c10 44 118 44 128 0l-20-22h-88z" fill="#1D4ED8"/><path d="M374 492v52M426 492v44" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
</g>
<g transform="translate(400 338)">
<g class="head"><path d="M-34 70h68v56h-68z" fill="#A96F48"/><circle cx="-96" cy="14" r="21" fill="#A96F48"/><circle cx="96" cy="14" r="21" fill="#A96F48"/><path d="M-94-20c0-62 40-92 94-92s94 30 94 92v28c0 58-42 96-94 96S-94 66-94 8z" fill="#C68A5F"/><path d="M-104 0c-14-40-6-66 6-80-16-6-20-20-20-28 16 6 28 4 38-4-4-16 2-30 10-38 6 14 18 20 30 20 6-18 22-28 38-30-4 14 0 24 8 30 16-8 34-4 44 4-14 4-18 12-16 20 22 0 40 14 44 26-12-2-20 2-22 8 16 22 16 50 8 72l-14-2c0-22-6-40-16-52-14 12-34 14-48 8 4-6 6-12 6-18-22 20-54 28-76 20-4 14-6 28-6 44z" fill="#0F1D4D"/><path d="M40-84C98-70 112-24 102 4L82 2C82-20 74-34 50-46z" fill="#0F1D4D"/><ellipse cx="-58" cy="50" rx="15" ry="9" fill="#E0785F" opacity=".45"/><ellipse cx="58" cy="50" rx="15" ry="9" fill="#E0785F" opacity=".45"/><circle cx="-41" cy="14" r="32" fill="#fff"/><circle cx="41" cy="14" r="32" fill="#fff"/>
<g class="eyes"><circle cx="-41" cy="15" r="13" fill="#0F1D4D"/><circle cx="41" cy="15" r="13" fill="#0F1D4D"/><circle cx="-36" cy="10" r="4.5" fill="#fff"/><circle cx="46" cy="10" r="4.5" fill="#fff"/>
</g>
<g fill="none" stroke="#0F1D4D" stroke-width="7" stroke-linecap="round"><circle cx="-41" cy="14" r="33"/><circle cx="41" cy="14" r="33"/><path d="M-8 10q8-7 16 0"/><path d="M-66-32q20-10 42 2" stroke-width="9"/><path d="M20-44q24-14 46 2" stroke-width="9"/><path d="M-24 74q8-11 16 0t16 0 16-3"/>
</g><path d="M-6 44q7 8 13 0" fill="none" stroke="#A96F48" stroke-width="6" stroke-linecap="round"/>
</g>
</g><path d="M516 540 C600 560 640 470 520 300" fill="none" stroke="#1D4ED8" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/>
<g class="scratch">
<g transform="translate(506 268) rotate(-38)">
<g stroke="#C68A5F" stroke-width="15" stroke-linecap="round"><path d="M-14-8v-24M0-10v-30M14-8v-25M-18 6l-16-10"/>
</g><circle r="25" fill="#C68A5F"/>
</g>
</g><path d="M150 640V604q125-38 250 6 125-44 250-6v36z" fill="#fff"/><path d="M150 640v-14q125-32 250 10 125-42 250-10v14z" fill="#60A5FA"/><path d="M400 610v30" stroke="#2563EB" stroke-width="5"/><path d="M286 540Q236 590 306 596" fill="none" stroke="#2563EB" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/><circle cx="330" cy="594" r="29" fill="#C68A5F"/><path d="M318 581v18M332 579v20M345 582v16" stroke="#A96F48" stroke-width="4" stroke-linecap="round"/><path d="M322 612 366 540" stroke="#0F1D4D" stroke-width="13" stroke-linecap="round"/><path d="M322 612l3-14 9 6z" fill="#fff"/>
<g transform="translate(120 170) rotate(-8)">
<g class="b"><rect x="-76" y="-56" width="152" height="112" rx="14" fill="#fff"/><path d="M-76-28v-14a14 14 0 0 1 14-14H62a14 14 0 0 1 14 14v14z" fill="#0F1D4D"/><circle cx="-60" cy="-42" r="4.5" fill="#60A5FA"/><circle cx="-46" cy="-42" r="4.5" fill="#60A5FA"/><circle cx="-32" cy="-42" r="4.5" fill="#60A5FA"/><rect x="-62" y="-14" width="54" height="56" rx="8" fill="#BFDBFE"/><rect x="4" y="-12" width="58" height="10" rx="5" fill="#60A5FA"/><rect x="4" y="8" width="44" height="10" rx="5" fill="#BFDBFE"/><rect x="4" y="28" width="34" height="14" rx="7" fill="#2563EB"/>
</g>
</g>
<g transform="translate(100 366) rotate(6)">
<g class="b" style="animation-delay:-1.4s"><rect x="-58" y="-40" width="116" height="80" rx="14" fill="#fff"/><circle cx="-28" cy="-10" r="12" fill="#2563EB"/><path d="M-48 24a20 18 0 0 1 40 0z" fill="#2563EB"/><rect x="4" y="-20" width="42" height="9" rx="4" fill="#0F1D4D"/><rect x="4" y="-2" width="34" height="8" rx="4" fill="#BFDBFE"/><rect x="4" y="14" width="38" height="8" rx="4" fill="#BFDBFE"/>
</g>
</g>
<g transform="translate(262 66) rotate(4)">
<g class="b" style="animation-delay:-0.7s"><rect x="-38" y="-22" width="76" height="44" rx="22" fill="#2563EB"/><circle class="knob" cx="-16" r="16" fill="#fff"/>
</g>
</g>
<g transform="translate(676 150) rotate(8)">
<g class="b" style="animation-delay:-2s"><rect x="-38" y="-68" width="76" height="136" rx="16" fill="#0F1D4D"/><rect x="-31" y="-60" width="62" height="120" rx="10" fill="#fff"/><circle cy="-34" r="14" fill="#60A5FA"/><rect x="-20" y="-10" width="40" height="8" rx="4" fill="#0F1D4D"/><rect x="-20" y="6" width="40" height="8" rx="4" fill="#BFDBFE"/><rect x="-20" y="32" width="40" height="16" rx="8" fill="#2563EB"/>
</g>
</g>
<g transform="translate(540 62) rotate(-4)">
<g class="b" style="animation-delay:-1s"><rect x="-72" y="-27" width="144" height="54" rx="16" fill="#2563EB"/><text x="0" y="8" font-size="22" font-weight="800" fill="#fff" text-anchor="middle">Button?</text>
</g>
</g>
<g transform="translate(716 330) rotate(6)">
<g class="b" style="animation-delay:-0.4s"><path d="M-44-44h88v64l-24 24h-64z" fill="#60A5FA"/><path d="M44 20 20 44V20z" fill="#2563EB"/><text x="-2" y="4" font-size="23" font-weight="800" fill="#0F1D4D" text-anchor="middle">Why?</text>
</g>
</g>
<g transform="translate(690 484) rotate(-6)">
<g class="b" style="animation-delay:-2.3s"><path d="M-50 0H50M0 0v38" stroke="#0F1D4D" stroke-width="6"/><rect x="-74" y="-18" width="44" height="36" rx="8" fill="#2563EB"/><path d="M0-27 27 0 0 27-27 0z" fill="#60A5FA"/><rect x="30" y="-18" width="44" height="36" rx="8" fill="#0F1D4D"/><rect x="-20" y="34" width="40" height="28" rx="8" fill="#fff"/>
</g>
</g>
<g transform="translate(118 512) rotate(8)">
<g class="b" style="animation-delay:-1.8s"><text x="0" y="24" font-size="68" font-weight="800" fill="#0F1D4D" text-anchor="middle">Aa</text>
</g>
</g>
<g transform="translate(400 86)">
<g class="pop"><text x="0" y="30" font-size="86" font-weight="800" fill="#2563EB" text-anchor="middle">?</text>
</g>
</g>
<g transform="translate(232 196) rotate(-14)">
<g class="pop" style="animation-delay:-0.9s"><text x="0" y="30" font-size="86" font-weight="800" fill="#0F1D4D" text-anchor="middle">?</text>
</g>
</g>
<g transform="translate(608 232) rotate(14)">
<g class="pop" style="animation-delay:-1.6s"><text x="0" y="30" font-size="86" font-weight="800" fill="#fff" text-anchor="middle">?</text>
</g>
</g>
<g transform="translate(636 60)">
<g class="b" style="animation-delay:-2.7s"><path d="M-20-28 26 6 4 10 16 34 4 40-7 15-22 30z" fill="#0F1D4D" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
</g>
</g></svg>`;

const LINES = ['Is this UI or UX?', 'Where does this button go?', 'Wait, who is the user?', 'It will all make sense soon.'];
const LINE_MS = 2200;
const MIN_MS = 1200; // long enough to read as a screen, not a flicker

const page = document.querySelector('.wrap');
let screen, shownAt, timer;

export function showSplash() {
  if (screen) return;
  screen = document.createElement('div');
  screen.className = 'splash';
  screen.innerHTML = `<p class="sr" role="status">Loading sessions</p><div class="splash-art" aria-hidden="true">${SCENE}
    <div class="brand"><img src="/logo.svg" alt="" width="40" height="30">Daybook</div><p>${LINES[0]}</p></div>`;
  document.body.append(screen);
  page.inert = true;
  shownAt = Date.now();
  const line = screen.querySelector('.splash-art p');
  let i = 0;
  timer = setInterval(() => { line.textContent = LINES[++i % LINES.length]; }, LINE_MS);
}

// Resolves once the screen, if there is one, has been up for its minimum time.
export const splashSeen = () => new Promise((done) => setTimeout(done, screen ? Math.max(0, shownAt + MIN_MS - Date.now()) : 0));

export function hideSplash() {
  if (!screen) return;
  const old = screen;
  screen = null;
  clearInterval(timer);
  page.inert = false;
  old.classList.add('leaving');
  setTimeout(() => old.remove(), 250);
}
