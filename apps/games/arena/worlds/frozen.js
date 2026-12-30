// Frozen Peaks: snow under a cold blue sky, snowy pines, glowing ice crystals
// and ice cliffs around the edge, with snow falling. Ice wolves (fast), yetis
// (heavy) and frost wisps that shoot ice; the Frost Titan guards the gate.

import { THREE, edgeRing, glow, ground, instanced, mat, mesh, particles, patch, pines, scatter, seeded, setupScene, smooth, SAFE_RADIUS, buildTerrain, decorAvoid, textured, glowPool, useLayout } from './common.js';

export const look = { stone: '#9fb3c8', flame: '#8fdcff' };

export const kinds = {
  wolf: { name: 'Ice wolf', hp: 18, damage: 6, speed: 4.4, radius: 0.7, aggro: 6, leash: 16, hitEvery: 0.9, xp: 4, gold: 3, height: 1.5, anim: 'trot', model: () => wolf() },
  yeti: { name: 'Yeti', hp: 105, damage: 15, speed: 2, radius: 1, aggro: 6.5, leash: 15, hitEvery: 1.4, xp: 15, gold: 11, height: 2.9, heavy: true, anim: 'stomp', model: () => yeti() },
  wisp: {
    name: 'Frost wisp',
    hp: 20,
    damage: 7,
    speed: 2.4,
    radius: 0.55,
    aggro: 8,
    leash: 15,
    hitEvery: 1.2,
    xp: 6,
    gold: 4,
    height: 2.4,
    anim: 'float',
    ranged: { range: 8, every: 2.2, speed: 10, colour: '#bff0ff', size: 0.24 },
    model: () => wisp(),
  },
};

export const zoneKinds = [['wolf', 'wolf', 'wisp'], ['wolf', 'wisp', 'yeti'], ['yeti', 'yeti', 'wisp']];

export const boss = {
  id: 'titan',
  name: 'The Frost Titan',
  hp: 70,
  damage: 13,
  speed: 2,
  radius: 2,
  aggro: 9,
  leash: 13,
  hitEvery: 1.4,
  xp: 10,
  gold: 6,
  height: 6.5,
  anim: 'stomp',
  model: () => titan(),
  // Frost breath (hide behind a crystal), falling icicles, and a charge that crystals stop.
  kit: { moves: [{ type: 'slam', phase: 1 }, { type: 'breath', phase: 1 }, { type: 'nova', phase: 1 }, { type: 'rain', phase: 2, count: 6, shape: 'icicle' }, { type: 'charge', phase: 2 }, { type: 'burst', phase: 3, count: 10 }], summon: 'wolf', pool: { colour: '#bff0ff', slow: 0.45, burn: 0.12 } },
};

export function build(scene, layout) {
  useLayout(layout);
  const sun = setupScene(scene, { sky: '#b9cde2', fogColor: '#cad9ea', fog: [22, 54], hemi: ['#eef6ff', '#8ea4bc', 1.6], sun: ['#e6f2ff', 1.9], sunDir: [-10, 20, 10] });
  const rng = seeded(31);
  const snow = new THREE.Color('#eef3f8');
  const blue = new THREE.Color('#cbd9e8');
  const ice = new THREE.Color('#b4dcef');
  const packed = new THREE.Color('#d9d4cc');
  const tmp = new THREE.Color();
  ground(
    scene,
    rng,
    (x, z, r) => {
      tmp.copy(snow).lerp(blue, Math.max(0, patch(x, z, 1.3)) * 0.7 + rng() * 0.08);
      if (patch(x + 40, z - 20, 0.8) > 0.62 && r > SAFE_RADIUS) tmp.copy(ice);
      tmp.lerp(blue, smooth(30, 44, r) * 0.4);
      if (r < SAFE_RADIUS - 1) tmp.lerp(packed, 0.75);
      return tmp;
    },
    { hills: 2.2, detail: 'snow' },
  );

  const { obstacles } = buildTerrain(scene, layout, { cliff: '#93a7bd', cap: '#f4f8fc', shape: 'rock', river: { colour: '#2f6f99', shore: '#cfe3f0' }, lake: { colour: '#b9dff2', shore: '#e8f2fa', rough: 0.05 }, bridge: '#6d5a4a' }, rng);
  if (layout.landmark) iceHeart(scene, layout.landmark);
  const avoid = decorAvoid(layout);
  const trees = scatter(rng, 80, { obstacles, avoid, size: [0.9, 1.6], radius: 0.4 });
  pines(scene, [...trees, ...edgeRing(rng, 70, 1.5, 4)], ['#2f5a4a', '#3a6656', '#284c40'], '#f4f8fc');
  const boulders = scatter(rng, 40, { obstacles, avoid, size: [0.7, 1.4], radius: 0.85 });
  instanced(scene, new THREE.DodecahedronGeometry(1, 0), textured('#9aa6b4', 'stone'), boulders, (b) => ({ y: b.size * 0.3, scale: [b.size, b.size * 0.65, b.size], rot: [b.tilt, b.turn, 0] }), { receive: true });
  instanced(scene, new THREE.DodecahedronGeometry(1, 0), mat('#f4f8fc'), boulders, (b) => ({ y: b.size * 0.62, scale: [b.size * 0.8, b.size * 0.25, b.size * 0.8], rot: [0, b.turn, 0] }), { shadow: false });
  // Ice crystals: clusters of glowing spikes.
  const crystals = scatter(rng, 45, { obstacles, avoid, size: [0.7, 1.4], radius: 0.6 });
  const spikes = crystals.flatMap((c) => [0, 1, 2].map((k) => ({ ...c, k })));
  instanced(scene, new THREE.OctahedronGeometry(0.4, 0), new THREE.MeshStandardMaterial({ color: '#9fe6ff', emissive: '#3aa8d8', emissiveIntensity: 0.6, roughness: 0.2, flatShading: true }), spikes, (s) => {
    const a = s.turn + s.k * 2.1;
    return { x: s.x + Math.cos(a) * 0.35 * s.k * 0.6, z: s.z + Math.sin(a) * 0.35 * s.k * 0.6, y: 0.9 * s.size, scale: [s.size * 0.7, s.size * (2.4 - s.k * 0.5), s.size * 0.7], rot: [(s.k - 1) * 0.3, a, (s.k - 1) * 0.25] };
  });
  // Ice cliffs beyond the edge.
  instanced(scene, new THREE.CylinderGeometry(0.6, 1, 1, 5), mat('#dce9f5'), edgeRing(rng, 40, 6, 6, [5, 10], { clear: layout.gate, spread: 1.2 }), (c) => ({ y: c.size * 0.4, scale: [c.size * 1.2, c.size * 1.8, c.size], rot: [0, c.turn, (c.tilt - 0.5) * 0.2] }), { shadow: false });
  // A campfire in the clearing.
  scene.add(mesh(new THREE.ConeGeometry(0.4, 0.9, 6), glow('#ffb347'), 3, 0.45, 2.5));
  for (let i = 0; i < 6; i += 1) scene.add(mesh(new THREE.DodecahedronGeometry(0.2, 0), mat('#6a6a72'), 3 + Math.cos(i) * 0.6, 0.1, 2.5 + Math.sin(i) * 0.6));
  obstacles.push({ x: 3, z: 2.5, r: 0.7 });

  const snowfall = particles(scene, { count: 500, colour: '#ffffff', size: 0.2, fall: -1.6, drift: 0.6, opacity: 0.9 });
  return { sun, obstacles, update: (dt, hero) => snowfall.update(dt, hero.x, hero.z) };
}

/** The landmark: a giant cluster of glowing ice crystals on a snow mound. */
function iceHeart(scene, { x, z }) {
  const mound = mesh(new THREE.SphereGeometry(3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#eef5fb'), x, -0.6, z);
  mound.scale.y = 0.55;
  scene.add(mound);
  const ice = new THREE.MeshStandardMaterial({ color: '#a8ecff', emissive: '#3aa8d8', emissiveIntensity: 0.7, roughness: 0.15, flatShading: true, transparent: true, opacity: 0.88 });
  [[0, 0, 7.5, 0], [1.3, 0.5, 5, 0.35], [-1.2, 0.7, 5.6, -0.3], [0.4, -1.4, 4.4, 0.25], [-0.6, -0.9, 3.4, -0.4], [1.6, -0.8, 3, 0.5]].forEach(([dx, dz, h, lean]) => {
    const spike = mesh(new THREE.OctahedronGeometry(1, 0), ice, x + dx, h * 0.45, z + dz);
    spike.scale.set(0.75, h * 0.55, 0.75);
    spike.rotation.set(lean, dx, -lean * 0.8);
    spike.castShadow = true;
    scene.add(spike);
  });
  glowPool(scene, x, z, '#7fdcff', 7); // light from the landmark on the ground
}

// ---- figures --------------------------------------------------------------------------

function wolf() {
  const group = new THREE.Group();
  const fur = mat('#c9d3de');
  const dark = mat('#7b8796');
  group.add(mesh(new THREE.BoxGeometry(0.6, 0.55, 1.3), fur, 0, 0.75, 0));
  group.add(mesh(new THREE.BoxGeometry(0.45, 0.42, 0.55), fur, 0, 0.98, 0.78));
  group.add(mesh(new THREE.BoxGeometry(0.24, 0.2, 0.3), dark, 0, 0.9, 1.12));
  for (const side of [-1, 1]) group.add(mesh(new THREE.ConeGeometry(0.09, 0.24, 4), dark, side * 0.15, 1.27, 0.7));
  const tail = mesh(new THREE.ConeGeometry(0.12, 0.7, 5), fur, 0, 0.95, -0.8);
  tail.rotation.x = -1.1;
  group.add(tail);
  const legGeo = new THREE.BoxGeometry(0.16, 0.5, 0.16);
  for (const [x, z] of [
    [-0.2, 0.45],
    [0.2, 0.45],
    [-0.2, -0.45],
    [0.2, -0.45],
  ])
    group.add(mesh(legGeo, dark, x, 0.25, z));
  const eyes = glow('#7fdcff');
  group.add(mesh(new THREE.BoxGeometry(0.06, 0.04, 0.03), eyes, -0.11, 1.05, 1.06), mesh(new THREE.BoxGeometry(0.06, 0.04, 0.03), eyes, 0.11, 1.05, 1.06));
  return { group, materials: [fur] };
}

function yeti(scale = 1, crown = false) {
  const group = new THREE.Group();
  const fur = mat('#eef2f6');
  const face = mat('#7f9ab8');
  const body = mesh(new THREE.IcosahedronGeometry(0.85, 1), fur, 0, 1.35, 0);
  body.scale.set(1, 1.15, 0.85);
  group.add(body);
  group.add(mesh(new THREE.IcosahedronGeometry(0.42, 1), fur, 0, 2.4, 0.1));
  group.add(mesh(new THREE.BoxGeometry(0.42, 0.3, 0.12), face, 0, 2.38, 0.45));
  const eyes = glow('#2a4a8a');
  group.add(mesh(new THREE.BoxGeometry(0.07, 0.05, 0.03), eyes, -0.1, 2.44, 0.52), mesh(new THREE.BoxGeometry(0.07, 0.05, 0.03), eyes, 0.1, 2.44, 0.52));
  for (const side of [-1, 1]) {
    const arm = mesh(new THREE.CylinderGeometry(0.22, 0.18, 1.2, 7), fur, side * 0.95, 1.35, 0.1);
    arm.rotation.z = side * 0.2;
    group.add(arm, mesh(new THREE.IcosahedronGeometry(0.26, 0), crown ? mat('#9fe6ff', { emissive: '#3aa8d8', emissiveIntensity: 0.5 }) : face, side * 1.05, 0.72, 0.12));
    group.add(mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.6, 7), fur, side * 0.35, 0.3, 0));
  }
  if (crown) {
    const iceMat = new THREE.MeshStandardMaterial({ color: '#bff0ff', emissive: '#3aa8d8', emissiveIntensity: 0.7, roughness: 0.2, flatShading: true });
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      const s = mesh(new THREE.OctahedronGeometry(0.12, 0), iceMat, Math.cos(a) * 0.3, 2.85, 0.1 + Math.sin(a) * 0.3);
      s.scale.y = 2.4;
      group.add(s);
    }
  }
  group.scale.setScalar(scale);
  return { group, materials: [fur] };
}

function wisp() {
  const group = new THREE.Group();
  const coreMat = new THREE.MeshStandardMaterial({ color: '#cff4ff', emissive: '#5cc8f0', emissiveIntensity: 0.9, roughness: 0.2, flatShading: true });
  const core = mesh(new THREE.OctahedronGeometry(0.35, 0), coreMat, 0, 1.6, 0);
  core.scale.y = 1.5;
  group.add(core);
  const shard = new THREE.MeshStandardMaterial({ color: '#e6f8ff', emissive: '#5cc8f0', emissiveIntensity: 0.4, flatShading: true });
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2;
    group.add(mesh(new THREE.OctahedronGeometry(0.12, 0), shard, Math.cos(a) * 0.6, 1.6, Math.sin(a) * 0.6));
  }
  return { group, materials: [coreMat] };
}

function titan() {
  return yeti(2.2, true);
}
