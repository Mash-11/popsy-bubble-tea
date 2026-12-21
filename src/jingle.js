// Jingle toggle. Plays /assets/audio/jingle.mp3 if present,
// otherwise a little synthesized "bubble pop" loop.
import { JINGLE_SRC } from './content.js';

export function initJingle(button) {
  let audio = null;
  let synth = null;
  let playing = false;
  let pausedByHide = false;
  let usingSynth = false;

  function set(on) {
    playing = on;
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Pause the Popsy jingle' : 'Play the Popsy jingle');
  }

  function useSynth() {
    usingSynth = true;
    synth ||= createSynth();
    synth.start();
  }

  // play() is called straight inside the click so browsers count it as a user gesture.
  button.addEventListener('click', () => {
    if (playing) {
      audio?.pause();
      synth?.stop();
      set(false);
      return;
    }
    set(true);
    if (!audio) {
      audio = new Audio(JINGLE_SRC);
      audio.loop = true;
      audio.volume = 0.7;
      audio.preload = 'auto';
      audio.addEventListener('error', () => { if (playing) useSynth(); }, { once: true });
    }
    const p = audio.play();
    if (p) p.catch((err) => { if (playing && err.name !== 'AbortError') useSynth(); });
  });

  // pause while the tab is in the background, resume when it comes back
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) { audio?.pause(); synth?.stop(); pausedByHide = true; }
    else if (!document.hidden && pausedByHide && playing) { pausedByHide = false; if (usingSynth) synth.start(); else audio?.play().catch(() => {}); }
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
