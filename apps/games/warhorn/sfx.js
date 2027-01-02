// Warhorn's sounds, made on the spot with the Web Audio API (no files).

let ctx = null;
let enabled = true;
const last = {};

export const setSound = (on) => (enabled = on);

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
/** Not more often than every `gap` ms: a hundred hits are one rattle. */
const often = (key, gap) => {
  const now = performance.now();
  if (now - (last[key] ?? -1e9) < gap) return false;
  last[key] = now;
  return true;
};
function tone(a, freq, start, length, { type = 'triangle', volume = 0.06, slide = 1 } = {}) {
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide !== 1) osc.frequency.exponentialRampToValueAtTime(freq * slide, t + length);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + Math.min(0.03, length / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + length + 0.05);
}
const make = (gap, play) => {
  const key = Symbol('sound');
  return (...args) => {
    if (gap && !often(key, gap)) return;
    const a = audio();
    if (a) play((...rest) => tone(a, ...rest), ...args);
  };
};

export const sfx = {
  /** The horn: a battle begins, a boss appears. */
  horn: make(0, (t, low = false) => {
    const f = low ? 110 : 174.6;
    for (const [k, v] of [[1, 0.06], [2, 0.03], [1.5, 0.025]]) (t(f * k, 0, 0.35, { type: 'sawtooth', volume: v }), t(f * 1.5 * k, 0.3, 0.9, { type: 'sawtooth', volume: v }));
  }),
  arrow: make(85, (t) => t(1500 + Math.random() * 500, 0, 0.05, { volume: 0.008, slide: 0.5 })),
  kill: make(45, (t) => t(260 + Math.random() * 120, 0, 0.09, { type: 'square', volume: 0.014, slide: 0.5 })),
  tick: make(60, (t, part = 0) => t(620 + part * 620, 0, 0.06, { volume: 0.025 })),
  full: make(0, (t) => [988, 1319].forEach((f, i) => t(f, i * 0.07, 0.22, { volume: 0.05 }))),
  gain: make(0, (t) => [523, 659, 784].forEach((f, i) => t(f, i * 0.05, 0.25, { volume: 0.06 }))),
  reward: make(0, (t) => [392, 587, 784, 1175].forEach((f, i) => t(f, i * 0.06, 0.35, { volume: 0.06 }))),
  lost: make(90, (t) => t(190, 0, 0.14, { type: 'sawtooth', volume: 0.035, slide: 0.5 })),
  blocked: make(90, (t) => t(900, 0, 0.1, { type: 'square', volume: 0.02, slide: 0.7 })),
  warning: make(300, (t) => [440, 440].forEach((f, i) => t(f, i * 0.14, 0.1, { type: 'square', volume: 0.025 }))),
  slam: make(120, (t) => t(95, 0, 0.45, { type: 'sawtooth', volume: 0.09, slide: 0.35 })),
  buy: make(0, (t) => [784, 1047].forEach((f, i) => t(f, i * 0.06, 0.2, { volume: 0.05 }))),
  won: make(0, (t) => [523, 659, 784, 1047, 1319].forEach((f, i) => t(f, i * 0.11, 0.6, { volume: 0.07 }))),
  defeat: make(0, (t) => [330, 262, 196].forEach((f, i) => t(f, i * 0.2, 0.55, { type: 'sawtooth', volume: 0.035 }))),
};
