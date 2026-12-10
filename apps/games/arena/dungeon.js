// The daily dungeon: the same for everyone all day long, a new one tomorrow.
// A short run (about five minutes): a chain of rooms joined by corridors, a
// camp in each, a treasure room off to the side, and a boss in the last room.
// The day decides which world's creatures live there and the twist (one
// rule that changes how it plays). Pure: the day, the twist, the layout and
// the records. The game builds and plays it (game.js, worlds/dungeon.js).

import { seeded } from './logic.js';
import { reachable } from './layout.js';

export const DUNGEON_ID = 'dungeon';
export const DUNGEON_BOSS_SHARE = 0.4; // of a world boss's gold and experience, since it can be fought every run
const EDGE = 70; // its outline: the walls inside it are what count
const HALF_WIDTH = 2.4; // of a corridor

export const TWISTS = [
  { id: 'swarm', name: 'Swarm', text: 'Twice as many enemies' },
  { id: 'frenzy', name: 'Frenzy', text: 'Enemies are 40 % faster' },
  { id: 'drought', name: 'No healing', text: 'Your health does not come back by itself' },
  { id: 'champions', name: 'Champions', text: 'Every enemy is an elite' },
  { id: 'glass', name: 'Glass cannon', text: 'You and the enemies deal double damage' },
  { id: 'darkness', name: 'Darkness', text: 'You only see what is close' },
];
export const twist = (id) => TWISTS.find((t) => t.id === id) ?? TWISTS[0];

/** Today as "2026-12-10" (the player's own calendar day). */
export function dayKey(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/**
 * The dungeon of a day: { key, world (whose creatures), twist, layout }.
 * worlds: the ids the hero has opened (the day picks one of them).
 */
export function dungeonOfDay(key, worlds) {
  const seed = hash(key);
  const rng = seeded(seed);
  const world = worlds[Math.floor(rng() * worlds.length)] ?? 'forest';
  const t = TWISTS[Math.floor(rng() * TWISTS.length)].id;
  return { key, world, twist: t, layout: dungeonLayout(seed) };
}

const TAU = Math.PI * 2;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Distance from p to the segment a-b. */
function toSegment(p, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

/**
 * Rooms and corridors, walled in. Returns the same shape as a world's
 * layout (layout.js), so the map and the game treat it the same, plus
 * rooms (start, fights, treasure, boss) and where the ways out are.
 */
export function dungeonLayout(seed) {
  for (let variant = 0; variant < 30; variant += 1) {
    const layout = attempt(seeded(seed * 13 + 7 + variant * 977));
    if (layout && [layout.boss, ...layout.chests].every((t) => reachable(layout, t))) return layout;
  }
  return attempt(seeded(seed), true);
}

function attempt(rng, loose = false) {
  const rooms = [{ x: 0, z: 0, r: 7, kind: 'start' }];
  let dir = rng() * TAU;
  for (let i = 1; i <= 5; i += 1) {
    const last = i === 5;
    const prev = rooms[rooms.length - 1];
    let room = null;
    for (let tries = 0; tries < 80 && !room; tries += 1) {
      // Onwards in roughly the same direction; if that leads out, any way.
      const a = tries < 25 ? dir + (rng() - 0.5) * 1.8 : rng() * TAU;
      const r = last ? 13.5 : 7.5 + rng() * 2.5;
      const d = prev.r + r + 4 + rng() * 4;
      const p = { x: prev.x + Math.cos(a) * d, z: prev.z + Math.sin(a) * d, r, kind: last ? 'boss' : 'fight' };
      if (Math.hypot(p.x, p.z) + r > EDGE - 6) continue;
      if (rooms.some((q) => dist(q, p) < q.r + r + (loose ? 2 : 5))) continue;
      room = p;
      dir = a;
    }
    if (!room) return null;
    rooms.push(room);
  }
  const corridors = rooms.slice(1).map((room, i) => [rooms[i], room]);
  // A treasure room off to the side of a middle room.
  let treasure = null;
  for (let tries = 0; tries < 40 && !treasure; tries += 1) {
    const from = rooms[2 + Math.floor(rng() * 2)];
    const a = rng() * TAU;
    const r = 5.5;
    const d = from.r + r + 5 + rng() * 3;
    const p = { x: from.x + Math.cos(a) * d, z: from.z + Math.sin(a) * d, r, kind: 'treasure' };
    if (Math.hypot(p.x, p.z) + r > EDGE - 6) continue;
    if (rooms.some((q) => q !== from && dist(q, p) < q.r + r + 4)) continue;
    if (corridors.some(([a1, b1]) => toSegment(p, a1, b1) < r + HALF_WIDTH + 2)) continue;
    treasure = p;
    corridors.push([from, p]);
  }
  if (!treasure && !loose) return null;
  const all = treasure ? [...rooms, treasure] : rooms;

  // Walls: rock all along the edge of the rooms and corridors, two layers thick.
  const open = (x, z) => all.some((q) => Math.hypot(x - q.x, z - q.z) <= q.r) || corridors.some(([a, b]) => toSegment({ x, z }, a, b) <= HALF_WIDTH);
  const FINE = 0.8;
  const N = Math.ceil((2 * EDGE) / FINE);
  const grid = new Uint8Array(N * N);
  for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) grid[j * N + i] = open(-EDGE + (i + 0.5) * FINE, -EDGE + (j + 0.5) * FINE) ? 1 : 0;
  const nearestOpen = (x, z, within) => {
    const i0 = Math.floor((x + EDGE) / FINE);
    const j0 = Math.floor((z + EDGE) / FINE);
    const k = Math.ceil(within / FINE);
    let best = Infinity;
    for (let j = Math.max(0, j0 - k); j <= Math.min(N - 1, j0 + k); j += 1) {
      for (let i = Math.max(0, i0 - k); i <= Math.min(N - 1, i0 + k); i += 1) {
        if (!grid[j * N + i]) continue;
        best = Math.min(best, Math.hypot(-EDGE + (i + 0.5) * FINE - x, -EDGE + (j + 0.5) * FINE - z));
      }
    }
    return best;
  };
  const walls = [];
  const STEP = 1.6;
  for (let z = -EDGE + STEP / 2; z < EDGE; z += STEP) {
    for (let x = -EDGE + STEP / 2; x < EDGE; x += STEP) {
      if (Math.hypot(x, z) > EDGE - 1) continue;
      const d = nearestOpen(x, z, 3.6);
      if (d < 0.95 || d > 3.6) continue;
      walls.push({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, r: 1.15, kind: 'cliff', h: 3.2 + rng() * 2.2 });
    }
  }

  const start = rooms[0];
  const first = rooms[1];
  const bossRoom = rooms[rooms.length - 1];
  const before = rooms[rooms.length - 2];
  const toFirst = Math.atan2(first.z - start.z, first.x - start.x);
  const entry = Math.atan2(before.z - bossRoom.z, before.x - bossRoom.x); // the way into the boss room
  return {
    kind: 'dungeon',
    edge: Array(144).fill(EDGE),
    rooms,
    treasure,
    corridors: corridors.map(([a, b]) => [
      { x: a.x, z: a.z },
      { x: b.x, z: b.z },
    ]),
    walls,
    ridges: [],
    plateau: [],
    rocks: [],
    river: { pieces: [], bridge: null },
    lake: [],
    lakeCentre: null,
    landmark: null,
    // The hero comes in at the start room's middle, looking down the first corridor.
    arrival: { x: 0, z: 0, facing: Math.atan2(Math.cos(toFirst), Math.sin(toFirst)) },
    leave: { x: -Math.cos(toFirst) * 4.6, z: -Math.sin(toFirst) * 4.6, facing: Math.atan2(Math.cos(toFirst), Math.sin(toFirst)) },
    boss: { x: bossRoom.x, z: bossRoom.z, angle: entry + Math.PI, entry },
    gate: { x: bossRoom.x - Math.cos(entry) * 8, z: bossRoom.z - Math.sin(entry) * 8, angle: entry + Math.PI }, // the way out, after the boss
    chests: treasure ? [{ id: 'c0', x: treasure.x, z: treasure.z }] : [],
    passes: [],
    safe: 0,
  };
}

/**
 * The records after a clear in `seconds`: { day, today (best of the day),
 * best (ever), clears }. Old records of another day only keep `best`.
 */
export function recordClear(records, key, seconds) {
  const r = records ?? {};
  const today = r.day === key && r.today ? Math.min(r.today, seconds) : seconds;
  return { day: key, today, best: r.best ? Math.min(r.best, seconds) : seconds, clears: (r.clears ?? 0) + 1 };
}

/** "4:07" */
export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
