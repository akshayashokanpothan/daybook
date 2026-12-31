// On a wide screen the navbar is a bar on the left edge. Its bump sits on the current page and slides to the
// next one; pointing at the bar, or reaching it with the keyboard, opens it with names. The sizes are here
// and styles.css reads them from --open and --near, so the shape and what is on it move together.
const SHUT = 60;
const OPEN = 184;
const BUMP = 34;
const EDGE = 6;

const shape = (h, w, y, bump, reach) => {
  const b = w + BUMP * bump;
  const hump = bump ? `V${y - 54}C${w} ${y - 28} ${b} ${y - 36} ${b} ${y}C${b} ${y + 36} ${w} ${y + 28} ${w} ${y + 54}` : '';
  return `M-2 ${-reach}H${EDGE}V-46C${EDGE} 0 ${w} -22 ${w} 26${hump}V${h - 26}C${w} ${h + 22} ${EDGE} ${h} ${EDGE} ${h + 46}V${h + reach}H-2Z`;
};

export function startRail(tabs) {
  const wide = matchMedia('(min-width: 1080px)');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  tabs.insertAdjacentHTML('afterbegin', '<svg class="rail" width="1" height="1" aria-hidden="true"><path/></svg><b class="rail-pill" aria-hidden="true"></b>');
  const path = tabs.querySelector('.rail path');
  const pill = tabs.querySelector('.rail-pill');
  const links = () => [...tabs.querySelectorAll('nav a, .go')].filter((a) => !a.hidden);
  const middle = (a) => a.getBoundingClientRect().top - tabs.getBoundingClientRect().top + a.offsetHeight / 2;

  let now = null; // { open, y, bump }, each on its way to the same in goal
  let goal;
  let open = false;
  let frame = 0;
  let after; // what comes once the guide is closed
  let wanted = false; // the guide is due as soon as the bar is there

  function draw() {
    const w = SHUT + (OPEN - SHUT) * now.open;
    path.setAttribute('d', shape(tabs.offsetHeight, w, now.y, now.bump, innerHeight));
    tabs.style.setProperty('--open', now.open);
    pill.style.top = `${now.y - 23}px`;
    pill.style.opacity = now.bump;
    links().forEach((a) => a.style.setProperty('--near', now.bump * Math.max(0, 1 - Math.abs(middle(a) - now.y) / 60)));
  }

  function run(from, began) {
    frame = requestAnimationFrame((time) => {
      const t = Math.min(1, Math.max(0, (time - began) / 260));
      const eased = 1 - (1 - t) ** 3;
      now = Object.fromEntries(Object.keys(goal).map((k) => [k, from[k] + (goal[k] - from[k]) * eased]));
      draw();
      if (t < 1) run(from, began);
    });
  }

  function update() {
    cancelAnimationFrame(frame);
    if (!wide.matches || !tabs.offsetHeight) { now = null; return; }
    const on = links().find((a) => a.hasAttribute('aria-current'));
    // With no page to point at, the bump goes flat where it was.
    goal = { open: open ? 1 : 0, y: on ? middle(on) : now?.y ?? 0, bump: on ? 1 : 0 };
    if (!now || still.matches) { now = goal; draw(); } else run(now, performance.now());
    if (wanted) guide();
  }

  let held = false; // the guide keeps it open
  const set = (value) => { if (open !== (value || held)) { open = value || held; update(); } };
  // A finger has no hover: a tap on a wide tablet just opens the page.
  tabs.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') set(true); });
  tabs.addEventListener('pointerleave', () => set(false));
  // An address like #chat moves the focus too, so only the Tab key counts.
  let tabbed = false;
  addEventListener('keydown', (event) => { tabbed = event.key === 'Tab'; }, true);
  addEventListener('pointerdown', () => { tabbed = false; }, true);
  tabs.addEventListener('focusin', () => { if (tabbed) set(true); });
  tabs.addEventListener('focusout', (event) => { if (!tabs.contains(event.relatedTarget) && !tabs.matches(':hover')) set(false); });
  new MutationObserver(update).observe(tabs, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current', 'hidden', 'class'] });
  wide.addEventListener('change', update);
  addEventListener('resize', update);
  update();

  // Said once on each device, the first time Daybook opens on a wide screen: where the navbar is now.
  // It counts as said when it is closed, so a refresh in the middle shows it again.
  function guide() {
    wanted = false;
    const said = () => { try { return localStorage.getItem('railTold'); } catch { return true; } };
    if (said()) return after?.();
    document.body.insertAdjacentHTML('beforeend', `<div class="guide"><section role="dialog" aria-labelledby="guide-head">
      <h2 id="guide-head">Your navbar is now on the left</h2>
      <ul><li>Point at the bar and it opens with the names.</li><li>The bump shows the page you are on.</li><li>Join appears here when a session is coming up.</li></ul>
      <button type="button" class="btn primary">Got it</button></section></div>`);
    const box = document.querySelector('.guide');
    const before = document.activeElement;
    held = true;
    set(true);
    const stop = new AbortController();
    const close = () => {
      stop.abort();
      try { localStorage.setItem('railTold', '1'); } catch { /* private mode */ }
      held = false;
      box.remove();
      set(tabs.matches(':hover'));
      if (before?.isConnected) before.focus({ preventScroll: true });
      after?.();
    };
    box.querySelector('button').addEventListener('click', close);
    tabs.addEventListener('click', close, { signal: stop.signal });
    addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); }, { signal: stop.signal });
    // Made narrow, the bar is at the bottom again and there is nothing to point at.
    wide.addEventListener('change', () => { stop.abort(); held = false; open = false; box.remove(); wanted = true; update(); }, { signal: stop.signal });
    box.querySelector('button').focus({ preventScroll: true });
  }
  return (then) => {
    // On a phone there is no bar to show, so what comes next need not wait.
    if (wide.matches) after = then; else then?.();
    wanted = true;
    update();
  };
}
