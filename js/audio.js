// Sons générés en direct (aucun fichier audio à charger)
let ctx = null;
let master = null;
let musicOn = true;
let musicTimer = null;
let musicGain = null;

export function unlockAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function noiseBuffer(sec) {
  const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function tone(freq, t, dur, type = 'sine', vol = 0.2, dest = master) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function bell(freq, t, vol = 0.15) {
  tone(freq, t, 0.9, 'sine', vol);
  tone(freq * 2.76, t, 0.4, 'sine', vol * 0.35);
  tone(freq * 5.4, t, 0.2, 'sine', vol * 0.15);
}

export function sfx(name, amount = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  switch (name) {
    case 'join': bell(880, t); bell(1320, t + 0.08); break;
    case 'click': tone(660, t, 0.08, 'triangle', 0.1); break;
    case 'throw': {
      const s = ctx.createBufferSource();
      s.buffer = noiseBuffer(0.4);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 600;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      s.connect(f).connect(g).connect(master); s.start(t);
      break;
    }
    case 'pins': {
      const n = Math.max(1, Math.round(amount * 10));
      for (let i = 0; i < n; i++) {
        const tt = t + Math.random() * 0.25;
        const s = ctx.createBufferSource();
        s.buffer = noiseBuffer(0.15);
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 2500; f.Q.value = 3;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.35, tt); g.gain.exponentialRampToValueAtTime(0.001, tt + 0.12);
        s.connect(f).connect(g).connect(master); s.start(tt);
        tone(400 + Math.random() * 600, tt, 0.1, 'square', 0.03);
      }
      break;
    }
    case 'strike': {
      const notes = [523, 659, 784, 1047, 1319, 1568];
      notes.forEach((n, i) => bell(n, t + i * 0.08, 0.18));
      sleighBells(t, 1.2);
      break;
    }
    case 'spare': [659, 784, 988].forEach((n, i) => bell(n, t + i * 0.1, 0.16)); break;
    case 'hit': {
      const s = ctx.createBufferSource();
      s.buffer = noiseBuffer(0.12);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 900 + amount * 600; f.Q.value = 1.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      s.connect(f).connect(g).connect(master); s.start(t);
      tone(260 + amount * 120, t, 0.08, 'triangle', 0.15);
      break;
    }
    case 'oops': [523, 466, 415, 349].forEach((n, i) => tone(n, t + i * 0.18, 0.25, 'square', 0.06)); break;
    case 'boing': {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(700, t + 0.12); o.frequency.exponentialRampToValueAtTime(250, t + 0.35);
      g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.45);
      tone(900 + Math.random() * 400, t + 0.05, 0.3, 'triangle', 0.08);
      break;
    }
    case 'gutter': tone(180, t, 0.5, 'sawtooth', 0.08); tone(140, t + 0.25, 0.6, 'sawtooth', 0.08); break;
    case 'win': {
      const m = [523, 523, 659, 784, 659, 784, 1047];
      m.forEach((n, i) => bell(n, t + i * 0.14, 0.18));
      sleighBells(t, 1.5);
      break;
    }
  }
}

function sleighBells(t, dur) {
  for (let k = 0; k < dur * 14; k++) {
    const tt = t + k / 14 + Math.random() * 0.02;
    const s = ctx.createBufferSource();
    s.buffer = noiseBuffer(0.08);
    const f = ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = 6000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, tt); g.gain.exponentialRampToValueAtTime(0.001, tt + 0.07);
    s.connect(f).connect(g).connect(master); s.start(tt);
  }
}

// Grondement de la boule qui roule
let rollNode = null;
export function rollStart() {
  if (!ctx || rollNode) return;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(2); s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 220;
  const g = ctx.createGain(); g.gain.value = 0;
  g.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 0.2);
  s.connect(f).connect(g).connect(master); s.start();
  rollNode = { s, g };
}
export function rollStop() {
  if (!rollNode) return;
  const { s, g } = rollNode;
  g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3);
  s.stop(ctx.currentTime + 0.35);
  rollNode = null;
}

// Petite musique d'ambiance : "Jingle Bells" (domaine public), très douce
const E = 659, G = 784, C = 523, D = 587, F = 698, A3 = 440;
const MELODY = [
  [E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4],
  [F, 1], [F, 1], [F, 1.5], [F, 0.5], [F, 1], [E, 1], [E, 1], [E, 0.5], [E, 0.5],
  [E, 1], [D, 1], [D, 1], [E, 1], [D, 2], [G, 2],
  [E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4],
  [F, 1], [F, 1], [F, 1.5], [F, 0.5], [F, 1], [E, 1], [E, 1], [E, 0.5], [E, 0.5],
  [G, 1], [G, 1], [F, 1], [D, 1], [C, 4],
];
export function startMusic() {
  if (!ctx || musicTimer || !musicOn) return;
  const beat = 0.27;
  const play = () => {
    let t = ctx.currentTime + 0.1;
    const g = ctx.createGain(); g.gain.value = 0.35; g.connect(master);
    for (const [f, d] of MELODY) {
      tone(f, t, d * beat * 0.9, 'triangle', 0.05, g);
      t += d * beat;
    }
    const total = MELODY.reduce((s, m) => s + m[1], 0) * beat;
    for (let b = 0; b < total / beat; b += 2) tone(C / 2 * (b % 8 < 4 ? 1 : 0.75), ctx.currentTime + 0.1 + b * beat, beat * 1.6, 'sine', 0.05, g);
    musicTimer = setTimeout(() => { musicTimer = null; if (musicOn) play(); }, (total + 4) * 1000);
    musicGain = g;
  };
  play();
}
export function toggleMusic() {
  musicOn = !musicOn;
  if (!musicOn && musicTimer) { clearTimeout(musicTimer); musicTimer = null; }
  if (!musicOn && musicGain) musicGain.gain.value = 0;
  if (musicOn) startMusic();
  return musicOn;
}
