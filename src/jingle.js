// Jingle toggle. Plays /assets/audio/jingle.mp3 if present,
// otherwise a little synthesized "bubble pop" loop.
import { JINGLE_SRC } from './content.js';

export function initJingle(button) {
  let audio = null;
  let synth = null;
  let playing = false;
  let hasFile = null;

  async function checkFile() {
    if (hasFile !== null) return hasFile;
    try {
      const r = await fetch(JINGLE_SRC, { method: 'HEAD' });
      hasFile = r.ok && (r.headers.get('content-type') || '').startsWith('audio');
    } catch { hasFile = false; }
    return hasFile;
  }

  function set(on) {
    playing = on;
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Pause the Popsy jingle' : 'Play the Popsy jingle');
    try { localStorage.setItem('popsy-jingle', on ? '1' : '0'); } catch { /* private mode */ }
  }

  button.addEventListener('click', async () => {
    if (playing) {
      audio?.pause();
      synth?.stop();
      set(false);
      return;
    }
    set(true);
    if (await checkFile()) {
      audio ||= Object.assign(new Audio(JINGLE_SRC), { loop: true, volume: 0.6 });
      audio.play().catch(() => set(false));
    } else {
      synth ||= createSynth();
      synth.start();
    }
  });

  // pause when the tab is hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) { audio?.pause(); synth?.stop(); set(false); }
  });
}

function createSynth() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.value = 0.18;
  master.connect(ctx.destination);
  let timer = null;
  let step = 0;
  const bpm = 112;
  const sixteenth = 60 / bpm / 4;
  // A bouncy pentatonic riff in C major.
  const melody = [72, null, 76, 79, null, 76, 81, null, 79, null, 76, 72, null, 74, 76, null];
  const bass = [48, null, null, null, 55, null, null, null, 53, null, null, null, 55, null, 52, null];
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);

  function note(freq, time, dur, type, vol) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, time);
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    o.connect(g).connect(master);
    o.start(time);
    o.stop(time + dur + 0.05);
  }
  function pop(time) {
    // the "bubble": a fast upward pitch sweep
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(300, time);
    o.frequency.exponentialRampToValueAtTime(1400, time + 0.06);
    g.gain.setValueAtTime(0.25, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
    o.connect(g).connect(master);
    o.start(time);
    o.stop(time + 0.1);
  }

  let next = 0;
  function schedule() {
    while (next < ctx.currentTime + 0.12) {
      const i = step % 16;
      if (melody[i]) note(hz(melody[i]), next, sixteenth * 1.8, 'triangle', 0.35);
      if (bass[i]) note(hz(bass[i]), next, sixteenth * 3.5, 'sine', 0.5);
      if (i % 4 === 2) pop(next);
      next += sixteenth;
      step++;
    }
  }
  return {
    start() {
      ctx.resume();
      next = ctx.currentTime + 0.05;
      clearInterval(timer);
      timer = setInterval(schedule, 25);
    },
    stop() { clearInterval(timer); },
  };
}
