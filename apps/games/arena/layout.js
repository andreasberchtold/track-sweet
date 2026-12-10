// The shape of a world (pure, seeded: the same every time). Not a maze: open
// ground broken up by natural features, so there is something to find and
// some ways are clearly blocked.
//
//  - The outline: no world is a circle; each has its own (long, lobed, an
//    egg, ...), as radii all the way round (`edge`, see edgeOf()).
//  - Cliff ridges: long, bending walls of rock you have to walk around.
//  - A river (or chasm) from the edge of the world inwards, ending in a lake,
//    with one bridge: cross there or walk round the lake.
//  - Big rocks and one landmark per world (a giant tree, a temple, ...).
//  - The boss's plateau at the edge: cliffs all round, one pass in from the
//    side. The gate to the next world stands behind the boss.
//  - Six chests, tucked behind ridges, beside the landmark, the lake and the
//    far bank of the river.
//
// Everything that blocks is in `walls` ({ x, z, r, kind, h }), kind: 'cliff',
// 'water', 'rock' or 'landmark'. The other fields say what the pieces are for
// drawing: ridges, river (+ bridge), lake, rocks, landmark, boss, gate,
// chests and passes (the bridge and the boss's pass, kept free).

import { SAFE_RADIUS, WORLD_RADIUS, edgeFrom, seeded } from './logic.js';

export const ARENA_RADIUS = 11; // the boss's ring of stones
export const PLATEAU = 17; // radius of the cliffs round the boss
const EDGE_SAMPLES = 144;

// Each world's outline: about 58 m from the middle, with waves of its own
// ([how many round, how far in and out in metres]): gently uneven, long,
// three lobes, ragged, an egg.
const SHAPES = [
  [
    [2, 4],
    [3, 5],
    [5, 2],
  ],
  [
    [2, 13],
    [4, 2.5],
  ],
  [
    [3, 10],
    [6, 2],
  ],
  [
    [2, 5],
    [3, 4],
    [4, 5],
    [7, 2],
  ],
  [
    [1, 8],
    [2, 8],
    [3, 3],
  ],
];

/** The outline of world `seed` as radii at even angles all the way round. */
function outline(seed, rng) {
  const waves = SHAPES[(seed - 1) % SHAPES.length].map(([k, amp]) => [k, amp, rng() * Math.PI * 2]);
  const wobble = [7, 11].map((k) => [k, 0.6 + rng() * 0.5, rng() * Math.PI * 2]);
  return Array.from({ length: EDGE_SAMPLES }, (_, i) => {
    const a = (i / EDGE_SAMPLES) * Math.PI * 2;
    const r = 58 + [...waves, ...wobble].reduce((sum, [k, amp, phase]) => sum + amp * Math.sin(k * a + phase), 0);
    return Math.round(Math.max(40, Math.min(WORLD_RADIUS - 2, r)) * 100) / 100;
  });
}

/** The outline as a function of the angle (cached per layout). */
const edges = new WeakMap();
export function edgeOf(layout) {
  if (!edges.has(layout)) edges.set(layout, edgeFrom(layout.edge));
  return edges.get(layout);
}
const STEP = 1.5; // metres between cliff pieces
const TAU = Math.PI * 2;

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const polar = (angle, r) => ({ x: Math.cos(angle) * r, z: Math.sin(angle) * r });

export function worldLayout(seed = 1) {
  let layout = null;
  for (let variant = 0; variant < 40; variant += 1) {
    layout = attempt(seeded(seed * 7919 + 13 + variant * 101), outline(seed, seeded(seed * 31 + 7)));
    const targets = [layout.boss, layout.gate, ...layout.chests];
    // Everything can be reached, and the boss only through its pass.
    const closed = !reachable({ edge: layout.edge, walls: [...layout.walls, { ...layout.passes[0], r: 6 }] }, layout.boss);
    if (closed && targets.every((t) => reachable(layout, t))) return layout;
  }
  return layout;
}

function attempt(rng, edge) {
  const edgeAt = edgeFrom(edge);
  const walls = [];
  const clear = (p, gap, kinds = null) => walls.every((w) => (kinds && !kinds.includes(w.kind)) || dist(w, p) >= w.r + gap);
  const wave = (k) => {
    const a = rng() * TAU;
    const b = rng() * TAU;
    return (t) => (Math.sin(t * k + a) + Math.sin(t * k * 2.3 + b) * 0.5) / 1.5; // smooth -1..1
  };
  const inside = (p, margin = 0.5) => Math.hypot(p.x, p.z) < edgeAt(Math.atan2(p.z, p.x)) - margin;

  // The boss's plateau: a ring of cliffs round the boss, open on one side,
  // in a part of the world that reaches far out (the best of a few tries).
  let bossAngle = rng() * TAU;
  for (let i = 0; i < 6; i += 1) {
    const a = rng() * TAU;
    if (edgeAt(a) > edgeAt(bossAngle)) bossAngle = a;
  }
  const reach = edgeAt(bossAngle);
  const boss = { ...polar(bossAngle, reach - PLATEAU), angle: bossAngle };
  const gate = { ...polar(bossAngle, reach - 1.5), angle: bossAngle };
  const side = rng() < 0.5 ? -1 : 1;
  const toCentre = bossAngle + Math.PI;
  const entry = toCentre + side * (1.15 + rng() * 0.35); // the pass: in from the side, not straight on
  boss.entry = entry;
  const height = wave(0.9);
  const plateau = [];
  const n = Math.round((TAU * PLATEAU) / STEP);
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * TAU;
    if (Math.abs(Math.atan2(Math.sin(a - entry), Math.cos(a - entry))) < 0.32) continue;
    const p = { x: boss.x + Math.cos(a) * PLATEAU, z: boss.z + Math.sin(a) * PLATEAU };
    if (!inside(p, -3)) continue; // past the edge: the edge closes it (pieces a little past it overlap the wall)
    const piece = { ...p, r: 1.35, kind: 'cliff', h: 4.6 + height(i * 0.4) * 1.4 };
    walls.push(piece);
    plateau.push(piece);
  }
  const pass = { x: boss.x + Math.cos(entry) * PLATEAU, z: boss.z + Math.sin(entry) * PLATEAU, r: 5 };

  // The river: from the edge of the world inwards, bending, into a lake.
  const riverAngle = bossAngle + (rng() < 0.5 ? -1 : 1) * (1.9 + rng() * 0.9);
  const bend = wave(0.11);
  const riverEnd = 21 + rng() * 4;
  const bridgeR = 37 + rng() * 6;
  const river = { pieces: [], bridge: null };
  let previous = null;
  for (let r = edgeAt(riverAngle) + 2; r >= riverEnd; r -= 1.2) {
    const p = polar(riverAngle + bend(r) * (9 / r), r);
    const piece = { ...p, r: 1.6, kind: 'water', h: 0 };
    if (Math.abs(r - bridgeR) < 3.2) {
      if (!river.bridge && previous) {
        const along = Math.atan2(p.x - previous.x, p.z - previous.z);
        river.bridge = { x: p.x, z: p.z, angle: along };
      }
      river.pieces.push({ ...piece, bridge: true });
      previous = p;
      continue;
    }
    river.pieces.push(piece);
    if (inside(p, -1)) walls.push(piece);
    previous = p;
  }
  const end = previous;
  const lake = [];
  const lakeCentre = { x: end.x * 0.95, z: end.z * 0.95 };
  for (let i = 0; i < 6; i += 1) {
    const a = rng() * TAU;
    const d = i === 0 ? 0 : 1.5 + rng() * 2.2;
    const blob = { x: lakeCentre.x + Math.cos(a) * d, z: lakeCentre.z + Math.sin(a) * d, r: 2.4 + rng() * 1.4, kind: 'water', h: 0 };
    if (Math.hypot(blob.x, blob.z) - blob.r < SAFE_RADIUS + 3) continue;
    lake.push(blob);
    walls.push(blob);
  }
  const passes = [pass, { ...river.bridge, r: 4.5 }];

  // The landmark: somewhere in the middle distance, away from the boss and the river.
  let landmark = null;
  for (let tries = 0; tries < 80 && !landmark; tries += 1) {
    const p = { ...polar(rng() * TAU, 28 + rng() * 14), r: 3, kind: 'landmark', h: 0 };
    if (inside(p, 8) && dist(p, boss) > PLATEAU + 12 && clear(p, 8)) landmark = p;
  }
  if (landmark) walls.push(landmark);

  // Cliff ridges: long and bending, mostly across the way out.
  const ridges = [];
  for (let tries = 0; tries < 60 && ridges.length < 6; tries += 1) {
    const start = polar(rng() * TAU, 19 + rng() * 34);
    let heading = Math.atan2(start.x, start.z) + (rng() < 0.5 ? -1 : 1) * (Math.PI / 2 + (rng() - 0.5) * 1.2);
    const length = 14 + rng() * 18;
    const thick = wave(0.5);
    const tall = wave(0.35);
    const turn = (rng() - 0.5) * 0.12;
    const ridge = [];
    let p = { ...start };
    for (let s = 0; s < length; s += STEP) {
      const piece = { ...p, r: 1.3 + (thick(s) + 1) * 0.35, kind: 'cliff', h: 3 + (tall(s) + 1) * 1.8 };
      const fine =
        Math.hypot(p.x, p.z) > SAFE_RADIUS + 6 &&
        dist(p, boss) > PLATEAU + 5 &&
        passes.every((q) => dist(p, q) > q.r + 3) &&
        clear(piece, 4.2) &&
        ridges.every((other) => other.every((o) => dist(o, piece) > o.r + piece.r + 4.2));
      if (!fine) break;
      if (inside(p, -piece.r)) ridge.push(piece);
      heading += turn + (rng() - 0.5) * 0.18;
      p = { x: p.x + Math.sin(heading) * STEP, z: p.z + Math.cos(heading) * STEP };
    }
    if (ridge.length < 8) continue;
    ridges.push(ridge);
    walls.push(...ridge);
  }

  // Big rocks and mesas, standing free.
  const rocks = [];
  for (let tries = 0; tries < 60 && rocks.length < 8; tries += 1) {
    const p = { ...polar(rng() * TAU, 17 + rng() * 42), r: 1.8 + rng() * 1.6, kind: 'rock', h: 2 + rng() * 2.5 };
    if (inside(p, p.r + 3) && dist(p, boss) > PLATEAU + 4 && passes.every((q) => dist(p, q) > q.r + p.r + 2) && clear(p, p.r + 3.5)) {
      rocks.push(p);
      walls.push(p);
    }
  }

  // Chests, each somewhere a little out of the way.
  const chests = [];
  const place = (id, around, away) => {
    for (let k = 0; k < 14; k += 1) {
      const a = Math.atan2(around.z, around.x) + (k % 2 ? 1 : -1) * Math.floor((k + 1) / 2) * 0.12;
      const r = Math.hypot(around.x, around.z) + away;
      const p = { id, ...polar(a, r) };
      if (inside(p, 2) && Math.hypot(p.x, p.z) > SAFE_RADIUS + 3 && clear(p, 1.6) && chests.every((c) => dist(c, p) > 6) && passes.every((q) => dist(p, q) > q.r)) {
        chests.push(p);
        return;
      }
    }
  };
  ridges.slice(0, 3).forEach((ridge, i) => {
    const mid = ridge[Math.floor(ridge.length / 2)];
    place(`c${i}`, mid, mid.r + 2.4); // on the far side of the ridge
  });
  if (landmark) place('c3', landmark, landmark.r + 2.2);
  if (lake.length) place('c4', lakeCentre, 7.5);
  const far = river.pieces.find((p) => Math.hypot(p.x, p.z) < 56) ?? river.pieces[0];
  place('c5', { x: far.x + Math.cos(riverAngle + Math.PI / 2) * 4, z: far.z + Math.sin(riverAngle + Math.PI / 2) * 4 }, 0);
  // Any that found no nook: somewhere free in the outer half of the world.
  for (let i = 0; chests.length < 6 && i < 200; i += 1) {
    const used = new Set(chests.map((c) => c.id));
    const id = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5'].find((x) => !used.has(x));
    place(id, polar(rng() * TAU, 30 + rng() * 26), 0);
  }
  chests.sort((a, b) => a.id.localeCompare(b.id));

  return { edge, walls, ridges, plateau, river, lake, lakeCentre, rocks, landmark, boss, gate, chests, passes, safe: SAFE_RADIUS };
}

/**
 * Can you walk from the clearing to a point (or to within a metre of it)? A
 * grid search around everything that blocks; the tests use it to make sure
 * nothing is locked away.
 */
export function reachable(layout, target, cell = 0.75, hero = 0.45) {
  const R = WORLD_RADIUS;
  const edgeAt = layout.edge ? edgeFrom(layout.edge) : () => 64;
  const size = Math.ceil((2 * R) / cell);
  const at = (gx, gz) => gz * size + gx;
  const blocked = new Uint8Array(size * size);
  for (let gz = 0; gz < size; gz += 1) {
    for (let gx = 0; gx < size; gx += 1) {
      const x = -R + (gx + 0.5) * cell;
      const z = -R + (gz + 0.5) * cell;
      if (Math.hypot(x, z) > edgeAt(Math.atan2(z, x)) - hero) blocked[at(gx, gz)] = 1;
    }
  }
  for (const w of layout.walls) {
    const span = w.r + hero;
    const g0 = Math.max(0, Math.floor((w.x - span + R) / cell));
    const g1 = Math.min(size - 1, Math.floor((w.x + span + R) / cell));
    const h0 = Math.max(0, Math.floor((w.z - span + R) / cell));
    const h1 = Math.min(size - 1, Math.floor((w.z + span + R) / cell));
    for (let gz = h0; gz <= h1; gz += 1) {
      for (let gx = g0; gx <= g1; gx += 1) {
        if (Math.hypot(-R + (gx + 0.5) * cell - w.x, -R + (gz + 0.5) * cell - w.z) < span) blocked[at(gx, gz)] = 1;
      }
    }
  }
  const start = at(Math.floor(R / cell), Math.floor(R / cell));
  const seen = new Uint8Array(size * size);
  const queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const c = queue.pop();
    const gx = c % size;
    const gz = Math.floor(c / size);
    if (Math.hypot(-R + (gx + 0.5) * cell - target.x, -R + (gz + 0.5) * cell - target.z) <= 1) return true;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = gx + dx;
      const nz = gz + dz;
      if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
      const n = at(nx, nz);
      if (seen[n] || blocked[n]) continue;
      seen[n] = 1;
      queue.push(n);
    }
  }
  return false;
}
