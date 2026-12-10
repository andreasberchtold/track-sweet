// Desert Ruins: hot pale sky, sand dunes, broken sandstone columns and walls,
// cacti and an oasis. Scorpions (fast), mummies (slow and tough) and cobras
// that spit from a distance; the Sand Pharaoh guards the gate to the peaks.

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
  kit: { moves: [{ type: 'volley', phase: 1 }, { type: 'slam', phase: 1 }, { type: 'summon', phase: 2, count: 2 }, { type: 'burst', phase: 3, count: 12 }], summon: 'scorpion', pool: { colour: '#e2b45a', slow: 0.5 } },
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
  ground(
    scene,
    rng,
    (x, z, r) => {
      const ripple = Math.sin(x * 0.9 + Math.sin(z * 0.3) * 2) * 0.5 + 0.5;
      tmp.copy(sand).lerp(pale, ripple * 0.35 + Math.max(0, patch(x, z, 0.7)) * 0.3);
      tmp.lerp(red, smooth(26, 40, r) * 0.55);
      if (r < SAFE_RADIUS - 1.5) tmp.copy((Math.floor(x / 2) + Math.floor(z / 2)) % 2 ? tile : tileDark);
      return tmp;
    },
    { hills: 0.9, detail: 'sand' },
  );

  // Sandstone mesas, a dry canyon with a rope bridge, and the oasis at its end.
  const { obstacles } = buildTerrain(scene, layout, { cliff: '#c9a274', cap: '#e2c48e', band: '#b08758', shape: 'mesa', river: { colour: '#3a2818', shore: '#a37b4c', rough: 1 }, lake: { colour: '#3fa7b8', shore: '#d9c38c' }, bridge: '#8a6a44' }, rng);
  if (layout.landmark) temple(scene, layout.landmark);
  const oasis = layout.lakeCentre;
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
  // Palms round the oasis (the water itself is part of the terrain).
  const palms = [0, 1, 2, 3, 4, 5]
    .map((i) => ({ x: oasis.x + Math.cos(i * 1.1 + 0.4) * 6.8, z: oasis.z + Math.sin(i * 1.1 + 0.4) * 6.8, size: 1 + (i % 2) * 0.25, turn: i, shade: 0, tilt: 0 }))
    .filter((p) => obstacles.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > o.r + 0.6));
  palms.forEach((p) => obstacles.push({ x: p.x, z: p.z, r: 0.3 }));
  instanced(scene, new THREE.CylinderGeometry(0.13, 0.2, 3.6, 6).translate(0, 1.8, 0), mat('#8a6a44'), palms, (p) => ({ rot: [0.12, p.turn, 0.08] }));
  const leaves = palms.flatMap((p) => [0, 1, 2, 3, 4, 5].map((k) => ({ ...p, k })));
  instanced(scene, new THREE.BoxGeometry(0.35, 0.05, 1.8).translate(0, 0, 0.9), mat('#4f8a3a'), leaves, (l) => ({
    y: 3.6 * l.size,
    x: l.x + 0.4,
    rot: [0.45, l.k * (Math.PI / 3), 0],
    scale: [l.size, l.size, l.size],
  }));
  // Dunes beyond the edge.
  instanced(scene, new THREE.SphereGeometry(1, 12, 8), mat('#dcb57c', { flatShading: false }), edgeRing(rng, 46, 2, 8, [4, 8]), (d) => ({ y: -d.size * 0.55, scale: [d.size * 1.6, d.size, d.size] }), { shadow: false });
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
