// Two short sounds for the open chat, made in the browser so there is nothing to download.
let audio;

// A browser stays silent until the person has touched the page.
export function unlockSound() {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch { /* no sound on this device */ }
}

function note(from, to, delay, length, volume) {
  const start = audio.currentTime + delay;
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  tone.frequency.setValueAtTime(from, start);
  tone.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  tone.connect(gain).connect(audio.destination);
  tone.start(start);
  tone.stop(start + length);
}

export function playSound(kind) {
  if (audio?.state !== 'running') return;
  if (kind === 'sent') note(440, 880, 0, 0.11, 0.12);
  else {
    note(660, 660, 0, 0.14, 0.14);
    note(990, 990, 0.09, 0.22, 0.12);
  }
}
