// Daybook's own full screen player (floating dock). It only needs a video address it can play;
// where that address comes from is up to the caller.
const icon = (d, extra = '') => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
const PLAY = icon('<path d="M8 5.5v13l11-6.5z"/>', 'style="fill:currentColor"');
const PAUSE = icon('<path d="M8.5 5v14M15.5 5v14" stroke-width="3.5"/>');
const ten = (d) => icon(`${d}<text x="12" y="15.5" font-size="7" text-anchor="middle" fill="currentColor" stroke="none">10</text>`);
const BACK10 = ten('<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>');
const ON10 = ten('<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>');
const BIG = icon('<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>');
const SMALL = icon('<path d="M8 3v5H3M16 3v5h5M8 21v-5H3M16 21v-5h5"/>');
const FILES = icon('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>');
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const two = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

export function createPlayer({ src, title, subtitle, onError }) {
  const root = document.createElement('div');
  root.className = 'player';
  root.innerHTML = `<video playsinline preload="metadata"></video>
    <div class="p-top"><div><b></b><small></small></div></div>
    <div class="p-dock"><input type="range" min="0" max="1000" value="0" step="1" aria-label="Position">
      <div class="p-row"><span class="p-time">0:00 / 0:00</span>
        <span class="p-mid"><button type="button" data-do="back" aria-label="Back 10 seconds">${BACK10}</button><button type="button" data-do="play" class="p-play" aria-label="Play">${PLAY}</button><button type="button" data-do="on" aria-label="Forward 10 seconds">${ON10}</button></span>
        <span class="p-end"><button type="button" data-do="speed" aria-label="Playback speed">1x</button><button type="button" data-do="files" aria-label="Session files">${FILES}</button><button type="button" data-do="full" aria-label="Full screen">${BIG}</button></span></div></div>`;
  const video = root.querySelector('video');
  const range = root.querySelector('input');
  const button = (name) => root.querySelector(`[data-do="${name}"]`);
  root.querySelector('b').textContent = title;
  root.querySelector('small').textContent = subtitle;

  // The controls step aside while the video plays and return on any touch.
  let timer;
  const wake = () => {
    root.classList.remove('idle');
    clearTimeout(timer);
    if (!video.paused) timer = setTimeout(() => root.classList.add('idle'), 3000);
  };
  const draw = () => {
    const done = video.duration ? video.currentTime / video.duration : 0;
    range.value = Math.round(done * 1000);
    range.style.setProperty('--done', `${done * 100}%`);
    root.querySelector('.p-time').textContent = `${clock(video.currentTime)} / ${clock(video.duration)}`;
  };
  const state = () => {
    button('play').innerHTML = video.paused ? PLAY : PAUSE;
    button('play').setAttribute('aria-label', video.paused ? 'Play' : 'Pause');
    wake();
  };
  const toggle = () => (video.paused ? video.play().catch(() => {}) : video.pause());

  const full = () => document.fullscreenElement === root;
  const enter = async () => {
    await root.requestFullscreen?.().catch(() => {});
    // Recordings are wide. Devices that cannot turn the screen simply stay as they are.
    screen.orientation?.lock?.('landscape').catch(() => {});
  };
  const leave = () => (full() ? document.exitFullscreen().catch(() => {}) : null);
  root.addEventListener('fullscreenchange', () => {
    button('full').innerHTML = full() ? SMALL : BIG;
    button('full').setAttribute('aria-label', full() ? 'Leave full screen' : 'Full screen');
    if (!full()) screen.orientation?.unlock?.();
    wake();
  });

  const actions = {
    play: toggle,
    back: () => { video.currentTime -= 10; },
    on: () => { video.currentTime += 10; },
    speed: () => {
      video.playbackRate = SPEEDS[(SPEEDS.indexOf(video.playbackRate) + 1) % SPEEDS.length];
      button('speed').textContent = `${video.playbackRate}x`;
    },
    files: leave,
    full: () => (full() ? leave() : enter()),
  };
  root.addEventListener('click', ({ target }) => {
    const hit = target.closest('[data-do]');
    if (hit) actions[hit.dataset.do]();
    // A tap on the picture brings hidden controls back first; the next one plays or pauses.
    else if (target === video) { if (!root.classList.contains('idle')) toggle(); }
    wake();
  });
  range.addEventListener('input', () => { if (video.duration) video.currentTime = (range.value / 1000) * video.duration; wake(); });
  ['timeupdate', 'loadedmetadata', 'seeked'].forEach((type) => video.addEventListener(type, draw));
  ['play', 'pause'].forEach((type) => video.addEventListener(type, state));
  video.addEventListener('error', () => onError?.());
  video.src = src;
  return root;
}
