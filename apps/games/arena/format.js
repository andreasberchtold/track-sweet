// Big numbers short, so they still fit when the game gets far: 950, 12.4K,
// 3.1M, 7B, 2T, 4Qa (quadrillions). Used for damage, health, gold and prices.

const UNITS = [
  [1e15, 'Qa'],
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];

/** 9999 and below as they are, then K (thousands), M (millions), B (billions), T. */
export function short(n) {
  const x = Math.round(n);
  if (Math.abs(x) < 1e4) return String(x);
  for (let i = 0; i < UNITS.length; i += 1) {
    const [v, unit] = UNITS[i];
    if (Math.abs(x) < v) continue;
    const k = x / v;
    // 999,990,000 is 1B, not 1000M.
    if (Math.abs(Math.round(k)) >= 1000 && i > 0) return `${(x / UNITS[i - 1][0]).toFixed(1).replace(/\.0$/, '')}${UNITS[i - 1][1]}`;
    return `${Math.abs(k) < 100 ? k.toFixed(1).replace(/\.0$/, '') : Math.round(k)}${unit}`;
  }
  return String(x);
}
