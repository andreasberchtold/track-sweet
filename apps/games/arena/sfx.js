// Small sound effects made on the spot with the Web Audio API (no sound
// files to download). Quiet by design; turned off in the settings.

let ctx = null;
let enabled = true;

export function setSound(on) {
  enabled = on;
}

function audio() {
  if (!enabled) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** One soft tone: frequency in Hz, start offset and length in seconds. */
function tone(a, freq, start, length, { type = 'sine', volume = 0.08, slide = 0 } = {}) {
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, t + length);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

export const sfx = {
  /** Upgrading a staff: a rising, bright chime. */
  upgrade() {
    const a = audio();
    if (!a) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(a, f, i * 0.07, 0.5, { type: 'triangle', volume: 0.09 }));
    tone(a, 2093, 0.3, 0.6, { volume: 0.03 });
  },
  levelUp() {
    const a = audio();
    if (!a) return;
    [392, 523.25, 659.25, 783.99].forEach((f, i) => tone(a, f, i * 0.09, 0.45, { type: 'triangle', volume: 0.08 }));
  },
  pickup(rare = false) {
    const a = audio();
    if (!a) return;
    tone(a, rare ? 880 : 660, 0, 0.18, { type: 'triangle', volume: 0.07 });
    tone(a, rare ? 1318.5 : 990, 0.08, 0.25, { type: 'triangle', volume: 0.06 });
  },
  coins() {
    const a = audio();
    if (!a) return;
    tone(a, 1568, 0, 0.08, { type: 'square', volume: 0.02 });
    tone(a, 2093, 0.05, 0.12, { type: 'square', volume: 0.02 });
  },
  portal() {
    const a = audio();
    if (!a) return;
    tone(a, 180, 0, 0.9, { type: 'sine', volume: 0.1, slide: 4 });
    tone(a, 270, 0.1, 0.8, { type: 'triangle', volume: 0.05, slide: 3 });
  },
  /** A melee swing: a short whoosh. */
  swing() {
    const a = audio();
    if (!a) return;
    tone(a, 520, 0, 0.12, { type: 'sawtooth', volume: 0.025, slide: 0.35 });
  },
  hurt() {
    const a = audio();
    if (!a) return;
    tone(a, 160, 0, 0.15, { type: 'sawtooth', volume: 0.04, slide: 0.6 });
  },
  slam() {
    const a = audio();
    if (!a) return;
    tone(a, 90, 0, 0.4, { type: 'sawtooth', volume: 0.07, slide: 0.4 });
  },
  victory() {
    const a = audio();
    if (!a) return;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(a, f, i * 0.12, 0.7, { type: 'triangle', volume: 0.08 }));
  },
};
