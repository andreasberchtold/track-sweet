// Textures drawn in code (no image files): tileable patterns for the ground,
// rock, bark, leaves, water and lava. They are mostly light grey, so they
// add detail on top of the colours the worlds already use (vertex colours,
// material colours) instead of replacing them. The pixels are made once per
// page and cached; every world gets its own THREE textures, freed with it.
// Moving ones (water, lava) are scrolled by tick(dt).

import * as THREE from '../../lib/three/three.module.min.js';

const SIZE = 256;
const pixels = new Map(); // kind -> ImageData, so a second visit is instant
let moving = []; // [{ texture, speed: [u, v] }]
/** Seconds of wind, for swaying plants (see sway() in common.js). */
export const wind = { value: 0 };

// ---- noise that wraps around the edges (so the textures tile) ----------------------

function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function valueNoise(x, y, period, seed) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const s = (t) => t * t * (3 - 2 * t);
  const w = (v) => ((v % period) + period) % period;
  const a = hash(w(x0), w(y0), seed);
  const b = hash(w(x0 + 1), w(y0), seed);
  const c = hash(w(x0), w(y0 + 1), seed);
  const d = hash(w(x0 + 1), w(y0 + 1), seed);
  return a + (b - a) * s(fx) + (c - a) * s(fy) + (a - b - c + d) * s(fx) * s(fy);
}
/** Fractal noise 0..1 at u, v in 0..1, starting with `cells` cells across. */
function fbm(u, v, cells, octaves = 4, seed = 1) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let c = cells;
  for (let o = 0; o < octaves; o += 1) {
    sum += valueNoise(u * c, v * c, c, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
    c *= 2;
  }
  return sum / norm;
}
/** Cells (Voronoi): distance to the nearest point and the gap to the second (small gap = a crack). */
function cells(count, seed) {
  const pts = Array.from({ length: count }, (_, i) => [hash(i, 1, seed), hash(i, 2, seed)]);
  return (u, v) => {
    let d1 = 9;
    let d2 = 9;
    for (const [px, py] of pts) {
      let dx = Math.abs(u - px);
      let dy = Math.abs(v - py);
      dx = Math.min(dx, 1 - dx);
      dy = Math.min(dy, 1 - dy);
      const d = dx * dx + dy * dy;
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) d2 = d;
    }
    return [Math.sqrt(d1), Math.sqrt(d2) - Math.sqrt(d1)];
  };
}

/** Pixels from a function (u, v) -> [r, g, b] in 0..1. */
function paint(kind, fn) {
  if (pixels.has(kind)) return pixels.get(kind);
  const data = new ImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const [r, g, b] = fn(x / SIZE, y / SIZE, x, y);
      const i = (y * SIZE + x) * 4;
      data.data[i] = Math.max(0, Math.min(255, r * 255));
      data.data[i + 1] = Math.max(0, Math.min(255, g * 255));
      data.data[i + 2] = Math.max(0, Math.min(255, b * 255));
      data.data[i + 3] = 255;
    }
  }
  pixels.set(kind, data);
  return data;
}

/** Strokes drawn on top (grass blades, sparkles, pebbles): a canvas over the pixels. */
function canvasOf(data, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  g.putImageData(data, 0, 0);
  if (draw) {
    // Drawn three times over (shifted by a tile) so strokes across an edge wrap.
    for (const [ox, oy] of [
      [0, 0],
      [-SIZE, 0],
      [0, -SIZE],
      [-SIZE, -SIZE],
      [SIZE, 0],
      [0, SIZE],
    ]) {
      g.save();
      g.translate(ox, oy);
      draw(g);
      g.restore();
    }
  }
  return canvas;
}

const PATTERNS = {
  grass: () => {
    const data = paint('grass', (u, v) => {
      const n = fbm(u, v, 6, 4, 3);
      const k = 0.72 + n * 0.32;
      return [k * 0.97, k, k * 0.95];
    });
    const rnd = seeded(5);
    return canvasOf(data, (g) => {
      g.lineWidth = 1.4;
      for (let i = 0; i < 700; i += 1) {
        const x = rnd() * SIZE;
        const y = rnd() * SIZE;
        const light = rnd() < 0.5;
        g.strokeStyle = light ? 'rgba(255,255,235,0.35)' : 'rgba(40,60,20,0.28)';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (rnd() - 0.5) * 4, y - 4 - rnd() * 5);
        g.stroke();
      }
    });
  },
  sand: () =>
    canvasOf(
      paint('sand', (u, v, x, y) => {
        const ripple = Math.sin((v + fbm(u, v, 3, 2, 8) * 0.25) * Math.PI * 2 * 9) * 0.5 + 0.5;
        const grain = hash(x, y, 4) * 0.08;
        const k = 0.84 + ripple * 0.08 + grain + fbm(u, v, 5, 3, 9) * 0.06;
        return [k, k * 0.98, k * 0.94];
      }),
    ),
  snow: () => {
    const data = paint('snow', (u, v) => {
      const k = 0.88 + fbm(u, v, 4, 4, 11) * 0.12;
      return [k * 0.97, k * 0.99, k];
    });
    const rnd = seeded(12);
    return canvasOf(data, (g) => {
      for (let i = 0; i < 160; i += 1) {
        g.fillStyle = `rgba(255,255,255,${0.6 + rnd() * 0.4})`;
        g.fillRect(rnd() * SIZE, rnd() * SIZE, 1.5, 1.5);
      }
    });
  },
  mud: () => {
    const c = cells(18, 21);
    return canvasOf(
      paint('mud', (u, v) => {
        const n = fbm(u, v, 5, 4, 22);
        const [d] = c(u, v);
        const puddle = d < 0.06 ? 0.75 : 1;
        const k = (0.74 + n * 0.3) * puddle;
        return [k * 0.95, k, k * 0.92];
      }),
    );
  },
  ash: () => {
    const c = cells(26, 31);
    return canvasOf(
      paint('ash', (u, v) => {
        const [, gap] = c(u, v);
        const crack = gap < 0.012 ? 0.5 : 1;
        const k = (0.78 + fbm(u, v, 6, 4, 32) * 0.26) * crack;
        return [k, k * 0.96, k * 0.94];
      }),
    );
  },
  stone: () => {
    const c = cells(14, 41);
    return canvasOf(
      paint('stone', (u, v) => {
        const strata = Math.sin((v * 7 + fbm(u, v, 4, 2, 42) * 1.6) * Math.PI * 2) * 0.5 + 0.5;
        const [, gap] = c(u, v);
        const crack = gap < 0.01 ? 0.6 : 1;
        const k = (0.72 + fbm(u, v, 8, 4, 43) * 0.22 + strata * 0.08) * crack;
        return [k, k, k];
      }),
    );
  },
  bark: () =>
    canvasOf(
      paint('bark', (u, v) => {
        const streak = fbm(u * 6, v * 0.6, 4, 3, 51);
        const k = 0.62 + streak * 0.4;
        return [k, k * 0.95, k * 0.9];
      }),
    ),
  leaves: () => {
    const c = cells(40, 61);
    return canvasOf(
      paint('leaves', (u, v) => {
        const [d] = c(u, v);
        const k = 0.74 + Math.min(1, d * 9) * 0.26 + fbm(u, v, 6, 2, 62) * 0.06;
        return [k * 0.96, k, k * 0.94];
      }),
    );
  },
  water: () => {
    // Soft light ripples (two layers of cells, blurred by noise), no hard tiles.
    const a = cells(12, 71);
    const b = cells(20, 73);
    return canvasOf(
      paint('water', (u, v) => {
        const wu = u + (fbm(u, v, 3, 2, 74) - 0.5) * 0.08;
        const wv = v + (fbm(u, v, 3, 2, 75) - 0.5) * 0.08;
        const l1 = Math.max(0, 1 - a(wu, wv)[1] / 0.022) ** 2;
        const l2 = Math.max(0, 1 - b(wv, wu)[1] / 0.018) ** 2;
        const k = 0.8 + (l1 + l2 * 0.6) * 0.32 + fbm(u, v, 4, 3, 72) * 0.1;
        return [k, k, k];
      }),
    );
  },
  lava: () => {
    const c = cells(20, 81);
    return canvasOf(
      paint('lava', (u, v) => {
        const wu = u + (fbm(u, v, 3, 2, 83) - 0.5) * 0.12;
        const wv = v + (fbm(u, v, 3, 2, 84) - 0.5) * 0.12;
        const [, gap] = c(wu, wv);
        const hot = Math.max(0, 1 - gap / 0.03) ** 1.5;
        const n = fbm(u, v, 5, 3, 82);
        // Dark crust plates, glowing in the cracks and a little in the middle.
        const glowing = Math.max(hot, n * 0.55);
        return [0.28 + glowing * 0.72, 0.08 + glowing * 0.5, 0.04 + hot * 0.12];
      }),
    );
  },
};

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A texture of a kind ('grass', 'sand', 'snow', 'mud', 'ash', 'stone',
 * 'bark', 'leaves', 'water', 'lava'), repeated `repeat` times across the
 * geometry's UVs. flow: [u, v] per second to make it move.
 */
export function texture(kind, repeat = 1, flow = null) {
  const t = new THREE.CanvasTexture(PATTERNS[kind]());
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...(Array.isArray(repeat) ? repeat : [repeat, repeat]));
  t.colorSpace = kind === 'lava' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  if (flow) moving.push({ texture: t, speed: flow });
  return t;
}

/** Scroll the moving textures (water, lava) and move the wind on. */
export function tick(dt) {
  wind.value += dt;
  for (const m of moving) {
    m.texture.offset.x = (m.texture.offset.x + m.speed[0] * dt) % 1;
    m.texture.offset.y = (m.texture.offset.y + m.speed[1] * dt) % 1;
  }
}

/** Forget the moving textures of a world that is being freed. */
export function resetMoving() {
  moving = [];
}
