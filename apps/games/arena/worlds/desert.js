// Desert Ruins: hot pale sky, sand dunes, broken sandstone columns and walls,
// cacti, and a shallow stream that runs into an oasis ringed by palms.
// Scorpions (fast), mummies (slow and tough) and cobras that spit from a
// distance; the Sand Pharaoh guards the gate to the peaks.

import { THREE, edgeRing, ground, instanced, mat, mesh, glow, particles, patch, scatter, seeded, setupScene, smooth, SAFE_RADIUS, buildTerrain, decorAvoid, textured, useLayout } from './common.js';

export const look = { stone: '#c9a87a', flame: '#ffcf6a' };

export const kinds = {
  scorpion: { name: 'Scorpion', hp: 17, damage: 5, speed: 4.2, radius: 0.65, aggro: 5, leash: 15, hitEvery: 0.8, xp: 3, gold: 2, height: 1.2, anim: 'scuttle', model: () => scorpion() },
  mummy: { name: 'Mummy', hp: 95, damage: 14, speed: 1.7, radius: 0.8, aggro: 6, leash: 15, hitEvery: 1.4, xp: 14, gold: 10, height: 2.4, heavy: true, anim: 'stomp', model: () => mummy() },
  cobra: {
    name: 'Cobra',
    hp: 22,
    damage: 7,
    speed: 2.2,
    radius: 0.6,
    aggro: 8,
    leash: 15,
    hitEvery: 1.2,
    xp: 6,
    gold: 4,
    height: 1.8,
    anim: 'sway',
    ranged: { range: 7.5, every: 2.4, speed: 9, colour: '#a6ff4a', size: 0.22 },
    model: () => cobra(),
  },
};

export const zoneKinds = [['scorpion', 'scorpion', 'cobra'], ['scorpion', 'cobra', 'mummy'], ['mummy', 'mummy', 'cobra']];

export const boss = {
  id: 'pharaoh',
  name: 'The Sand Pharaoh',
  hp: 70,
  damage: 13,
  speed: 1.9,
  radius: 1.4,
  aggro: 9,
  leash: 13,
  hitEvery: 1.4,
  xp: 10,
  gold: 6,
  height: 5,
  anim: 'stomp',
  model: () => pharaoh(),
  // Shoots and sweeps a sunbeam round the ring: the pillars are cover.
  kit: { moves: [{ type: 'volley', phase: 1 }, { type: 'slam', phase: 1 }, { type: 'sweep', phase: 1 }, { type: 'summon', phase: 2, count: 2 }, { type: 'rain', phase: 2, count: 5, shape: 'rock' }, { type: 'burst', phase: 3, count: 12 }], summon: 'scorpion', pool: { colour: '#e2b45a', slow: 0.5 } },
};

export function build(scene, layout) {
  useLayout(layout);
  const sun = setupScene(scene, { sky: '#f1d4a0', fogColor: '#efcf98', fog: [30, 64], hemi: ['#fff3d6', '#c8a46a', 1.5], sun: ['#fff0c8', 2.9], sunDir: [16, 18, 4] });
  const rng = seeded(21);
  const sand = new THREE.Color('#e3c48c');
  const pale = new THREE.Color('#f0daa8');
  const red = new THREE.Color('#d39b62');
  const tile = new THREE.Color('#cbb48a');
  const tileDark = new THREE.Color('#b59d74');
  const tmp = new THREE.Color();
  const lush = new THREE.Color('#9aa45a'); // dry grass round the oasis
  const oasis = layout.lakeCentre;
  ground(
    scene,
    rng,
    (x, z, r) => {
      const ripple = Math.sin(x * 0.9 + Math.sin(z * 0.3) * 2) * 0.5 + 0.5;
      tmp.copy(sand).lerp(pale, ripple * 0.35 + Math.max(0, patch(x, z, 0.7)) * 0.3);
      tmp.lerp(red, smooth(26, 40, r) * 0.55);
      if (oasis) tmp.lerp(lush, (1 - smooth(8, 14, Math.hypot(x - oasis.x, z - oasis.z))) * 0.55);
      if (r < SAFE_RADIUS - 1.5) tmp.copy((Math.floor(x / 2) + Math.floor(z / 2)) % 2 ? tile : tileDark);
      return tmp;
    },
    { hills: 0.9, detail: 'sand' },
  );

  // Sandstone mesas, a shallow stream with a wooden bridge, and the oasis it feeds.
  const { obstacles } = buildTerrain(scene, layout, { cliff: '#c9a274', cap: '#e2c48e', band: '#b08758', shape: 'mesa', river: { colour: '#4f9c90', shore: '#b99461' }, lake: { colour: '#3d8f86', shore: '#8f9a52' }, bridge: '#8a6a44' }, rng);
  if (layout.landmark) temple(scene, layout.landmark);
  const avoid = decorAvoid(layout);
  const stone = textured('#cfae7c', 'stone');

  // Columns, some broken short.
  const columns = scatter(rng, 45, { obstacles, avoid, size: [0.8, 1.2], radius: 0.5, spacing: 2 });
  instanced(scene, new THREE.CylinderGeometry(0.42, 0.48, 1, 10).translate(0, 0.5, 0), stone, columns, (c) => ({ scale: [c.size, 1 + c.tilt * 3.2, c.size], rot: [0, c.turn, (c.shade - 0.5) * 0.1] }), { receive: true });
  instanced(scene, new THREE.BoxGeometry(1.2, 0.3, 1.2), stone, columns.filter((c) => c.tilt > 0.6), (c) => ({ y: 1 + c.tilt * 3.2 + 0.15, scale: [c.size, 1, c.size] }));
  // Wall pieces.
  const walls = scatter(rng, 26, { obstacles, avoid, size: [1, 1.6], radius: 1.1, spacing: 2.5 });
  instanced(scene, new THREE.BoxGeometry(2.6, 1, 0.7).translate(0, 0.5, 0), stone, walls, (w) => ({ scale: [w.size, 0.8 + w.tilt * 1.6, 1] }), { receive: true });
  // Cacti: a trunk and two arms.
  const cacti = scatter(rng, 60, { obstacles, avoid, size: [0.8, 1.3], radius: 0.35 });
  const green = mat('#5f8a3e');
  instanced(scene, new THREE.CylinderGeometry(0.22, 0.26, 2.4, 7).translate(0, 1.2, 0), green, cacti, () => ({}));
  instanced(scene, new THREE.CylinderGeometry(0.14, 0.14, 0.9, 6).translate(0, 0.45, 0), green, cacti.flatMap((c) => [{ ...c, side: 1 }, { ...c, side: -1 }]), (c) => {
    const cos = Math.cos(c.turn);
    const sin = Math.sin(c.turn);
    const off = 0.38 * c.size * c.side;
    return { x: c.x + off * cos, z: c.z - off * sin, y: (c.side > 0 ? 0.9 : 1.3) * c.size, scale: [c.size, c.size, c.size] };
  });
  if (oasis) oasisPlants(scene, layout, obstacles, rng);
  // Dunes beyond the edge, far enough out that none reaches into the world.
  instanced(scene, new THREE.SphereGeometry(1, 12, 8), mat('#dcb57c', { flatShading: false }), edgeRing(rng, 46, 9, 8, [3, 6], { clear: layout.gate, spread: 1.6 }), (d) => ({ y: -d.size * 0.55, scale: [d.size * 1.6, d.size, d.size] }), { shadow: false });
  // Torches in the clearing.
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * (SAFE_RADIUS - 1.2);
    const z = Math.sin(a) * (SAFE_RADIUS - 1.2);
    scene.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.4, 6), mat('#6a4a2a'), x, 0.7, z), mesh(new THREE.ConeGeometry(0.16, 0.4, 6), glow('#ffb347'), x, 1.6, z));
    obstacles.push({ x, z, r: 0.25 });
  }

  const dust = particles(scene, { count: 160, colour: '#f6e2b8', size: 0.16, fall: -0.15, drift: 1.4, opacity: 0.55 });
  return { sun, obstacles, update: (dt, hero) => dust.update(dt, hero.x, hero.z) };
}

/**
 * Palms round the oasis, each leaning a little away from the water, with a
 * crown of arching fronds and coconuts right at the top of its trunk; reeds
 * along the water's edge.
 */
function oasisPlants(scene, layout, obstacles, rng) {
  const oasis = layout.lakeCentre;
  const wet = [...layout.lake, ...layout.river.pieces].map((p) => ({ x: p.x, z: p.z, r: p.r * 1.3 + 0.9 })); // water and its bank
  const inWater = (x, z, gap = 0) => wet.some((w) => Math.hypot(w.x - x, w.z - z) < w.r + gap);
  const palms = [];
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2 + rng() * 0.4;
    // From the middle of the water outwards to dry ground, then a step further.
    let d = 2;
    while (d < 16 && inWater(oasis.x + Math.cos(a) * d, oasis.z + Math.sin(a) * d)) d += 0.5;
    d += 0.6 + rng() * 1.6;
    const x = oasis.x + Math.cos(a) * d;
    const z = oasis.z + Math.sin(a) * d;
    if (d >= 17 || inWater(x, z, 0.3)) continue; // next to the stream
    if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.7)) continue;
    if (palms.some((p) => Math.hypot(p.x - x, p.z - z) < 2.2)) continue;
    const size = 0.9 + rng() * 0.35;
    const height = 3.9 * size;
    const lean = 0.12 + rng() * 0.18;
    const dir = -a; // see the trunk's rotation below: leans away from the water
    palms.push({ x, z, size, height, lean, dir, turn: rng() * Math.PI, top: { x: x + height * Math.sin(lean) * Math.cos(a), y: height * Math.cos(lean), z: z + height * Math.sin(lean) * Math.sin(a) } });
  }
  palms.forEach((p) => obstacles.push({ x: p.x, z: p.z, r: 0.35 }));
  // Trunk: tilted first (about z), then turned (about y), so its top is at p.top.
  instanced(scene, new THREE.CylinderGeometry(0.13, 0.22, 1, 7).translate(0, 0.5, 0), textured('#8d6b45', 'bark', [1, 3]), palms, (p) => ({ scale: [p.size, p.height, p.size], rot: [0, p.dir + Math.PI, p.lean] }));
  // A ring of rings on the trunk, for the scaly look.
  const rings = palms.flatMap((p) => [0.25, 0.45, 0.65, 0.85].map((f) => ({ ...p, f })));
  instanced(scene, new THREE.CylinderGeometry(0.2, 0.2, 0.1, 7), mat('#6f5236'), rings, (r) => ({
    x: r.x + (r.top.x - r.x) * r.f,
    y: r.top.y * r.f,
    z: r.z + (r.top.z - r.z) * r.f,
    scale: [r.size * (1.05 - r.f * 0.35), 1, r.size * (1.05 - r.f * 0.35)],
    rot: [0, r.dir + Math.PI, r.lean],
  }), { shadow: false });
  // Fronds: a rising stem, then a tapering leaf that arches down.
  const fronds = palms.flatMap((p) => Array.from({ length: 8 }, (_, k) => ({ ...p, yaw: p.turn + (k / 8) * Math.PI * 2 + (k % 2) * 0.2, droop: k % 2 })));
  const stem = new THREE.BoxGeometry(0.16, 0.06, 1.2).translate(0, 0, 0.6).rotateX(-0.35);
  const leaf = new THREE.ConeGeometry(0.34, 1.7, 4).rotateX(Math.PI / 2).scale(1, 0.25, 1).translate(0, 0, 0.85).rotateX(0.75).translate(0, Math.sin(0.35) * 1.2, Math.cos(0.35) * 1.2);
  const green = mat('#4e8a36');
  const darker = mat('#3f7430');
  for (const [geo, material] of [[stem, darker], [leaf, green]]) {
    instanced(scene, geo, material, fronds, (f) => ({
      x: f.top.x,
      y: f.top.y - 0.05,
      z: f.top.z,
      scale: [f.size, f.size, f.size * (f.droop ? 0.9 : 1.05)],
      rot: [0, f.yaw, 0],
    }));
  }
  // Coconuts under the crown.
  const nuts = palms.flatMap((p) => [0, 2.1, 4.2].map((k) => ({ ...p, k })));
  instanced(scene, new THREE.SphereGeometry(0.13, 7, 5), mat('#6b4a24'), nuts, (n) => ({
    x: n.top.x + Math.cos(n.k + n.turn) * 0.16 * n.size,
    y: n.top.y - 0.18 * n.size,
    z: n.top.z + Math.sin(n.k + n.turn) * 0.16 * n.size,
    scale: [n.size, n.size, n.size],
  }), { shadow: false });
  // Reeds in clumps at the water's edge.
  const reeds = [];
  for (const w of layout.lake) {
    for (let k = 0; k < 4; k += 1) {
      const a = rng() * Math.PI * 2;
      const d = w.r * 1.3 + 0.2 + rng() * 0.5;
      const x = w.x + Math.cos(a) * d;
      const z = w.z + Math.sin(a) * d;
      if (layout.lake.some((o) => o !== w && Math.hypot(o.x - x, o.z - z) < o.r * 1.3)) continue; // that is open water
      for (let n = 0; n < 5; n += 1) reeds.push({ x: x + (rng() - 0.5) * 0.6, z: z + (rng() - 0.5) * 0.6, size: 0.7 + rng() * 0.6, turn: rng() * Math.PI, tilt: rng() - 0.5 });
    }
  }
  instanced(scene, new THREE.ConeGeometry(0.05, 1.3, 4).translate(0, 0.65, 0), mat('#7c9440'), reeds, (r) => ({ rot: [r.tilt * 0.4, r.turn, r.tilt * 0.3] }), { shadow: false });
}

/** The landmark: a stepped temple with a golden tip. */
function temple(scene, { x, z }) {
  const stone = mat('#d2b07e', { roughness: 0.95 });
  [[5.2, 0], [4, 1.1], [2.8, 2.2]].forEach(([w, y]) => {
    const step = mesh(new THREE.BoxGeometry(w, 1.1, w).translate(0, 0.55, 0), stone, x, y, z);
    step.rotation.y = 0.3;
    step.castShadow = step.receiveShadow = true;
    scene.add(step);
  });
  const shrine = mesh(new THREE.BoxGeometry(1.5, 1.4, 1.5).translate(0, 0.7, 0), mat('#b08758'), x, 3.3, z);
  shrine.rotation.y = 0.3;
  scene.add(shrine, mesh(new THREE.ConeGeometry(0.75, 1.1, 4), glow('#ffd25a'), x, 5.25, z));
  for (const side of [-1, 1]) {
    const ox = x + Math.cos(0.3) * side * 3.4;
    const oz = z - Math.sin(0.3) * side * 3.4;
    scene.add(mesh(new THREE.CylinderGeometry(0.28, 0.4, 4.2, 4).translate(0, 2.1, 0), stone, ox, 0, oz));
  }
}

// ---- figures --------------------------------------------------------------------------

function scorpion() {
  const group = new THREE.Group();
  const shell = mat('#b5652a');
  const dark = mat('#6a3418');
  const body = mesh(new THREE.BoxGeometry(0.7, 0.3, 1.0), shell, 0, 0.3, 0);
  group.add(body);
  // Tail: a curve of segments ending in a sting.
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 4) * Math.PI * 0.85;
    group.add(mesh(new THREE.SphereGeometry(0.14 - i * 0.012, 7, 5), shell, 0, 0.35 + Math.sin(a) * 0.7, -0.5 - Math.cos(a) * 0.15 + Math.sin(a) * 0.25 - i * 0.02));
  }
  const sting = mesh(new THREE.ConeGeometry(0.07, 0.25, 5), dark, 0, 0.95, 0.05);
  sting.rotation.x = 2.4;
  group.add(sting);
  for (const side of [-1, 1]) {
    group.add(mesh(new THREE.BoxGeometry(0.22, 0.14, 0.4), shell, side * 0.42, 0.3, 0.6));
    group.add(mesh(new THREE.BoxGeometry(0.16, 0.12, 0.22), dark, side * 0.5, 0.3, 0.88));
    for (let k = 0; k < 3; k += 1) {
      const leg = mesh(new THREE.BoxGeometry(0.4, 0.06, 0.06), dark, side * 0.5, 0.16, -0.25 + k * 0.25);
      leg.rotation.z = side * -0.5;
      group.add(leg);
    }
  }
  return { group, materials: [shell] };
}

function mummy(scale = 1, extras = false) {
  const group = new THREE.Group();
  const wrap = mat('#e6dac0');
  const shade = mat('#bfb08e');
  const body = mesh(new THREE.CylinderGeometry(0.42, 0.36, 1.3, 9), wrap, 0, 1.15, 0);
  group.add(body);
  for (let i = 0; i < 4; i += 1) group.add(mesh(new THREE.TorusGeometry(0.4 - i * 0.01, 0.035, 4, 12), shade, 0, 0.7 + i * 0.3, 0).rotateX(Math.PI / 2 + (i % 2 ? 0.2 : -0.15)));
  group.add(mesh(new THREE.IcosahedronGeometry(0.3, 1), wrap, 0, 2.05, 0));
  const eyes = glow('#7dd3ff');
  const eyeGeo = new THREE.BoxGeometry(0.08, 0.05, 0.04);
  group.add(mesh(eyeGeo, eyes, -0.1, 2.08, 0.27), mesh(eyeGeo, eyes, 0.1, 2.08, 0.27));
  for (const side of [-1, 1]) {
    const arm = mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.8, 6), wrap, side * 0.5, 1.5, 0.3);
    arm.rotation.x = Math.PI / 2.3;
    group.add(arm);
    group.add(mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.55, 6), wrap, side * 0.18, 0.28, 0));
  }
  if (extras) {
    const gold = mat('#e8c35a', { roughness: 0.4, metalness: 0.4 });
    const blue = mat('#2f5fb3');
    // The striped headdress and a broad collar.
    for (let i = 0; i < 5; i += 1) group.add(mesh(new THREE.BoxGeometry(0.78, 0.09, 0.5), i % 2 ? blue : gold, 0, 2.3 - i * 0.12, -0.05));
    for (const side of [-1, 1]) group.add(mesh(new THREE.BoxGeometry(0.16, 0.6, 0.3), gold, side * 0.36, 1.85, 0.05));
    group.add(mesh(new THREE.CylinderGeometry(0.55, 0.5, 0.14, 12), gold, 0, 1.75, 0));
    const staff = mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), gold, 0.75, 1.2, 0.45);
    group.add(staff, mesh(new THREE.TorusGeometry(0.16, 0.05, 6, 12), gold, 0.75, 2.4, 0.45));
  }
  group.scale.setScalar(scale);
  return { group, materials: [wrap] };
}

function cobra() {
  const group = new THREE.Group();
  const scales = mat('#c8a24a');
  const belly = mat('#efd9a0');
  group.add(mesh(new THREE.TorusGeometry(0.42, 0.16, 6, 14), scales, 0, 0.16, 0).rotateX(Math.PI / 2));
  const neck = mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.1, 7), scales, 0, 0.7, 0.2);
  neck.rotation.x = 0.15;
  const hood = mesh(new THREE.SphereGeometry(0.34, 10, 6), belly, 0, 1.3, 0.26);
  hood.scale.set(1, 1.1, 0.25);
  const head = mesh(new THREE.BoxGeometry(0.22, 0.14, 0.32), scales, 0, 1.42, 0.42);
  const eyes = glow('#ff4a2a');
  group.add(neck, hood, head, mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), eyes, -0.07, 1.47, 0.57), mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), eyes, 0.07, 1.47, 0.57));
  return { group, materials: [scales, belly] };
}

function pharaoh() {
  return mummy(2.1, true);
}
