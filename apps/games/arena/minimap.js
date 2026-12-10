// The map. Only explored parts of a world are shown: the hero uncovers what
// is within about 12 m (a grid of 4 m cells, saved per world). The small map
// in the corner shows about 30 m around the hero; the big map shows the whole
// world as far as it is known.

import { WORLD_RADIUS, difficulty } from './logic.js';

export const MAP_CELLS = 32;
const CELL = (2 * WORLD_RADIUS) / MAP_CELLS;
const COLOURS = { easy: '#9a94b0', even: '#ffffff', hard: '#ffb347', deadly: '#ff5c61' };

const cellOf = (x, z) => {
  const cx = Math.floor((x + WORLD_RADIUS) / CELL);
  const cz = Math.floor((z + WORLD_RADIUS) / CELL);
  return cx < 0 || cz < 0 || cx >= MAP_CELLS || cz >= MAP_CELLS ? -1 : cz * MAP_CELLS + cx;
};

/** The explored cells from their saved form (base64 of one bit per cell). */
export function readExplored(text) {
  const grid = new Uint8Array(MAP_CELLS * MAP_CELLS);
  if (!text) return grid;
  try {
    const bytes = atob(text);
    for (let i = 0; i < grid.length; i += 1) grid[i] = (bytes.charCodeAt(i >> 3) >> (i & 7)) & 1;
  } catch {
    // unreadable: start unexplored
  }
  return grid;
}

export function writeExplored(grid) {
  const bytes = new Uint8Array(grid.length / 8);
  grid.forEach((v, i) => {
    if (v) bytes[i >> 3] |= 1 << (i & 7);
  });
  return btoa(String.fromCharCode(...bytes));
}

/** Uncover the cells around a point; true if anything new was uncovered. */
export function explore(grid, x, z, radius = 12) {
  let changed = false;
  for (let dz = -radius; dz <= radius; dz += CELL / 2) {
    for (let dx = -radius; dx <= radius; dx += CELL / 2) {
      if (dx * dx + dz * dz > radius * radius) continue;
      const c = cellOf(x + dx, z + dz);
      if (c >= 0 && !grid[c]) {
        grid[c] = 1;
        changed = true;
      }
    }
  }
  return changed;
}

export const isExplored = (grid, x, z) => grid[cellOf(x, z)] === 1;

/**
 * A map drawer for a canvas of `size` CSS pixels. draw(view) with view:
 * { grid, layout, enemies, boss, gates, chests, merchant, hero, level, tint,
 *   follow (true: centred on the hero), radius (metres shown from the centre) }.
 */
export function createMap(canvas, size) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = canvas.height = size * ratio;
  const g = canvas.getContext('2d');
  g.scale(ratio, ratio);
  const c = size / 2;

  return function draw(v) {
    const centre = v.follow ? v.hero : { x: 0, z: 0 };
    const k = (c - 4) / v.radius;
    const px = (x) => c + (x - centre.x) * k;
    const pz = (z) => c + (z - centre.z) * k;
    const known = (x, z) => isExplored(v.grid, x, z);
    g.clearRect(0, 0, size, size);
    g.save();
    g.beginPath();
    g.arc(c, c, c - 1, 0, Math.PI * 2);
    g.fillStyle = 'rgba(12, 10, 22, 0.82)';
    g.fill();
    g.clip();
    // The world's outline: explored ground is filled inside it only.
    const outline = new Path2D();
    v.layout.edge.forEach((r, i) => {
      const a = (i / v.layout.edge.length) * Math.PI * 2;
      outline[i ? 'lineTo' : 'moveTo'](px(Math.cos(a) * r), pz(Math.sin(a) * r));
    });
    outline.closePath();
    g.save();
    g.clip(outline);
    g.fillStyle = 'rgba(255, 255, 255, 0.11)';
    g.beginPath(); // one path, filled once: no seams where cells overlap
    for (let i = 0; i < v.grid.length; i += 1) {
      if (!v.grid[i]) continue;
      const x = -WORLD_RADIUS + (i % MAP_CELLS) * CELL;
      const z = -WORLD_RADIUS + Math.floor(i / MAP_CELLS) * CELL;
      g.rect(px(x) - 0.5, pz(z) - 0.5, CELL * k + 1, CELL * k + 1);
    }
    g.fill();
    g.restore();
    g.strokeStyle = v.tint;
    g.globalAlpha = 0.7;
    g.lineWidth = 1.5;
    g.stroke(outline);
    g.globalAlpha = 1;
    // Water first, then cliffs, rocks and the landmark on top.
    const FILL = { water: v.liquid ?? 'rgba(90, 170, 230, 0.75)', cliff: 'rgba(214, 206, 238, 0.85)', rock: 'rgba(170, 164, 190, 0.85)', landmark: v.tint };
    for (const kind of ['water', 'cliff', 'rock', 'landmark']) {
      g.fillStyle = FILL[kind];
      g.beginPath();
      for (const p of v.layout.walls) {
        if (p.kind !== kind || !known(p.x, p.z)) continue;
        const r = Math.max(0.9, p.r * k);
        g.moveTo(px(p.x) + r, pz(p.z));
        g.arc(px(p.x), pz(p.z), r, 0, Math.PI * 2);
      }
      g.fill();
    }
    const bridge = v.layout.river.bridge;
    if (bridge && known(bridge.x, bridge.z)) {
      g.save();
      g.translate(px(bridge.x), pz(bridge.z));
      g.rotate(-bridge.angle);
      g.fillStyle = '#b8895a';
      g.fillRect(-3.6 * k, -2 * k, 7.2 * k, 4 * k);
      g.restore();
    }
    for (const e of v.enemies) {
      if (e.state === 'dead' || !known(e.x, e.z)) continue;
      g.fillStyle = COLOURS[difficulty(e.level, v.level)];
      g.fillRect(px(e.x) - 1.2, pz(e.z) - 1.2, 2.4, 2.4);
    }
    for (const chest of v.chests) {
      if (chest.opened || !known(chest.x, chest.z)) continue;
      g.fillStyle = '#ffd25a';
      g.fillRect(px(chest.x) - 2.5, pz(chest.z) - 2, 5, 4);
    }
    for (const gate of v.gates) {
      if (!known(gate.x, gate.z)) continue;
      g.fillStyle = gate.open ? gate.colour : '#5a5568';
      g.fillRect(px(gate.x) - 3, pz(gate.z) - 3, 6, 6);
    }
    if (v.merchant) {
      g.fillStyle = '#f2c14e';
      g.beginPath();
      g.arc(px(v.merchant.x), pz(v.merchant.z), 3, 0, Math.PI * 2);
      g.fill();
    }
    if (v.boss && v.boss.state !== 'dead' && known(v.boss.homeX, v.boss.homeZ)) {
      g.fillStyle = COLOURS[difficulty(v.boss.level, v.level)];
      g.beginPath();
      g.arc(px(v.boss.x), pz(v.boss.z), 4.5, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#140d33';
      g.lineWidth = 1.5;
      g.stroke();
    }
    // The hero: an arrow pointing where it faces.
    g.translate(px(v.hero.x), pz(v.hero.z));
    g.rotate(-v.hero.facing + Math.PI);
    g.beginPath();
    g.moveTo(0, -5.5);
    g.lineTo(4, 4);
    g.lineTo(0, 2);
    g.lineTo(-4, 4);
    g.closePath();
    g.fillStyle = '#8f7bff';
    g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.2;
    g.stroke();
    g.restore();
  };
}
