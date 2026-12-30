// Volcanic Wastes: black rock under a red sky, glowing lava pools, obsidian
// spires and smoking vents, with embers rising. Ash hounds (fast), lava golems
// (heavy) and fire imps that throw fire; the Magma Lord is the last boss.

import { THREE, edgeRing, glow, ground, instanced, mat, mesh, particles, patch, scatter, seeded, setupScene, smooth, SAFE_RADIUS, buildTerrain, decorAvoid, textured, glowPool, useLayout } from './common.js';

export const look = { stone: '#4a4040', flame: '#ff7a2a', liquid: 'rgba(255, 106, 42, 0.85)' };

const ember = (extra = {}) => new THREE.MeshStandardMaterial({ color: '#ff8a3a', emissive: '#ff5a1a', emissiveIntensity: 1, flatShading: true, ...extra });

export const kinds = {
  hound: { name: 'Ash hound', hp: 19, damage: 6, speed: 4.4, radius: 0.7, aggro: 6, leash: 16, hitEvery: 0.9, xp: 4, gold: 3, height: 1.5, anim: 'trot', model: () => hound() },
  lavagolem: { name: 'Lava golem', hp: 115, damage: 16, speed: 1.7, radius: 1.1, aggro: 6.5, leash: 15, hitEvery: 1.5, xp: 16, gold: 12, height: 2.8, heavy: true, anim: 'stomp', model: () => lavaGolem() },
  imp: {
    name: 'Fire imp',
    hp: 21,
    damage: 8,
    speed: 3,
    radius: 0.5,
    aggro: 8.5,
    leash: 15,
    hitEvery: 1.1,
    xp: 6,
    gold: 4,
    height: 2.1,
    anim: 'float',
    ranged: { range: 8, every: 2, speed: 10, colour: '#ffb347', size: 0.26 },
    model: () => imp(),
  },
};

export const zoneKinds = [['hound', 'hound', 'imp'], ['hound', 'imp', 'lavagolem'], ['lavagolem', 'lavagolem', 'imp']];

export const boss = {
  id: 'magma',
  name: 'The Magma Lord',
  hp: 75,
  damage: 14,
  speed: 1.9,
  radius: 2.2,
  aggro: 9,
  leash: 13,
  hitEvery: 1.4,
  xp: 10,
  gold: 6,
  height: 7,
  anim: 'stomp',
  model: () => lavaGolem(2.5, true),
  // The vents erupt, meteors fall, and at the end the edge of the ring melts.
  kit: { moves: [{ type: 'slam', phase: 1 }, { type: 'charge', phase: 1 }, { type: 'eruption', phase: 1 }, { type: 'rain', phase: 2, count: 6, pool: true, shape: 'meteor' }, { type: 'burst', phase: 2, count: 14 }, { type: 'summon', phase: 2, count: 2 }, { type: 'lavaring', phase: 3 }, { type: 'nova', phase: 3 }], summon: 'imp', pool: { colour: '#ff6a2a', burn: 0.4 } },
};

export function build(scene, layout) {
  useLayout(layout);
  const sun = setupScene(scene, { sky: '#4a1d14', fogColor: '#5a2416', fog: [20, 58], hemi: ['#ffc09a', '#3a2a2a', 1.9], sun: ['#ffd0a0', 2.4], sunDir: [8, 18, 14] });
  const rng = seeded(51);
  const basalt = new THREE.Color('#3d3636');
  const ash = new THREE.Color('#615858');
  const scorch = new THREE.Color('#5a2a1a');
  const slab = new THREE.Color('#3a3434');
  const tmp = new THREE.Color();
  ground(
    scene,
    rng,
    (x, z, r) => {
      tmp.copy(basalt).lerp(ash, Math.max(0, patch(x, z, 1.1)) * 0.8 + rng() * 0.1);
      tmp.lerp(scorch, smooth(24, 44, r) * 0.5);
      if (r < SAFE_RADIUS - 1.5) tmp.copy(slab).lerp(ash, ((Math.floor(x / 1.5) + Math.floor(z / 1.5)) % 2) * 0.3);
      return tmp;
    },
    { hills: 3, detail: 'ash' },
  );

  const { obstacles, liquids } = buildTerrain(scene, layout, { cliff: '#221d22', shape: 'spire', river: { colour: '#ff5a1a', shore: '#151212', glow: true }, bridge: '#3a3434' }, rng);
  if (layout.landmark) emberCrater(scene, layout.landmark);
  const avoid = decorAvoid(layout);
  // Lava pools: glowing discs you walk around, with a dark rim.
  const pools = scatter(rng, 26, { obstacles, avoid, size: [1.4, 2.6], radius: 1, spacing: 3 });
  const lavaMat = ember({ emissiveIntensity: 1.2, roughness: 0.6 });
  instanced(scene, new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), lavaMat, pools, (p) => ({ y: 0.05, scale: [p.size, 1, p.size * (0.8 + p.tilt * 0.4)] }), { shadow: false });
  instanced(scene, new THREE.TorusGeometry(1, 0.12, 4, 20).rotateX(Math.PI / 2), mat('#1a1616'), pools, (p) => ({ y: 0.06, scale: [p.size, 1, p.size * (0.8 + p.tilt * 0.4)] }), { shadow: false });
  // Obsidian spires.
  const spires = scatter(rng, 70, { obstacles, avoid, size: [0.7, 1.6], radius: 0.55 });
  instanced(scene, new THREE.ConeGeometry(0.6, 2.6, 5).translate(0, 1.3, 0), textured('#1e1a22', 'stone', 1, { roughness: 0.35, metalness: 0.2 }), spires, (s) => ({ scale: [s.size, s.size * (0.8 + s.tilt), s.size], rot: [(s.shade - 0.5) * 0.3, s.turn, (s.tilt - 0.5) * 0.3] }));
  // Vents: a black cone with a glowing mouth.
  const vents = scatter(rng, 20, { obstacles, avoid, size: [0.9, 1.3], radius: 0.8 });
  instanced(scene, new THREE.CylinderGeometry(0.35, 0.9, 0.8, 7).translate(0, 0.4, 0), mat('#241f1f'), vents, () => ({}));
  instanced(scene, new THREE.CircleGeometry(0.34, 10).rotateX(-Math.PI / 2), glow('#ffb347'), vents, (v) => ({ y: 0.81 * v.size }), { shadow: false });
  // Black mountains beyond the edge.
  instanced(scene, new THREE.ConeGeometry(1, 1, 6), mat('#1a1414'), edgeRing(rng, 34, 6, 8, [7, 13], { clear: layout.gate, spread: 1.3 }), (m) => ({ y: m.size * 0.45, scale: [m.size * 1.3, m.size * 1.6, m.size * 1.3], rot: [0, m.turn, 0] }), { shadow: false });
  // Braziers in the clearing.
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * (SAFE_RADIUS - 1.2);
    const z = Math.sin(a) * (SAFE_RADIUS - 1.2);
    scene.add(mesh(new THREE.CylinderGeometry(0.4, 0.25, 0.7, 7), mat('#2a2424'), x, 0.35, z), mesh(new THREE.ConeGeometry(0.3, 0.7, 6), glow('#ff9a3a'), x, 1, z));
    obstacles.push({ x, z, r: 0.45 });
  }

  const embers = particles(scene, { count: 260, colour: '#ff9a4a', size: 0.18, fall: 1.1, drift: 0.8, opacity: 1, additive: true });
  let t = 0;
  return {
    sun,
    obstacles,
    update: (dt, hero) => {
      t += dt;
      embers.update(dt, hero.x, hero.z);
      lavaMat.emissiveIntensity = 1.05 + Math.sin(t * 1.7) * 0.2;
      for (const m of liquids) m.emissiveIntensity = 1 + Math.sin(t * 1.3) * 0.25;
    },
  };
}

/** The landmark: a small crater, glowing inside, with sparks rising. */
function emberCrater(scene, { x, z }) {
  const rock = mat('#2a2222', { roughness: 0.9 });
  const cone = mesh(new THREE.CylinderGeometry(1.3, 3.2, 3, 10, 1, true).translate(0, 1.5, 0), rock, x, 0, z);
  cone.material.side = THREE.DoubleSide;
  cone.castShadow = true;
  scene.add(cone);
  scene.add(mesh(new THREE.CircleGeometry(1.25, 16).rotateX(-Math.PI / 2), glow('#ff7a2a'), x, 2.6, z));
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2;
    scene.add(mesh(new THREE.ConeGeometry(0.35, 1.2, 5), mat('#ff5a1a', { emissive: '#ff3a0a', emissiveIntensity: 0.8 }), x + Math.cos(a) * 2.4, 0.5, z + Math.sin(a) * 2.4));
  }
  glowPool(scene, x, z, '#ff6a2a', 7); // light from the landmark on the ground
}

// ---- figures --------------------------------------------------------------------------

function hound() {
  const group = new THREE.Group();
  const hide = mat('#2e2828');
  const glowMat = ember();
  group.add(mesh(new THREE.BoxGeometry(0.6, 0.55, 1.3), hide, 0, 0.75, 0));
  group.add(mesh(new THREE.BoxGeometry(0.46, 0.42, 0.55), hide, 0, 0.98, 0.78));
  for (let i = 0; i < 3; i += 1) group.add(mesh(new THREE.BoxGeometry(0.62, 0.08, 0.12), glowMat, 0, 0.9, -0.3 + i * 0.3));
  for (const side of [-1, 1]) group.add(mesh(new THREE.ConeGeometry(0.08, 0.3, 4), hide, side * 0.15, 1.3, 0.7));
  const legGeo = new THREE.BoxGeometry(0.16, 0.5, 0.16);
  for (const [x, z] of [
    [-0.2, 0.45],
    [0.2, 0.45],
    [-0.2, -0.45],
    [0.2, -0.45],
  ])
    group.add(mesh(legGeo, hide, x, 0.25, z));
  const eyes = glow('#ffd23a');
  group.add(mesh(new THREE.BoxGeometry(0.07, 0.04, 0.03), eyes, -0.11, 1.05, 1.06), mesh(new THREE.BoxGeometry(0.07, 0.04, 0.03), eyes, 0.11, 1.05, 1.06));
  const tail = mesh(new THREE.ConeGeometry(0.08, 0.6, 4), glowMat, 0, 1, -0.8);
  tail.rotation.x = -1.2;
  group.add(tail);
  return { group, materials: [hide] };
}

function lavaGolem(scale = 1, lord = false) {
  const group = new THREE.Group();
  const rock = mat('#2a2424', { roughness: 0.95 });
  const core = ember();
  const piece = (r, x, y, z, m = rock) => {
    const p = mesh(new THREE.DodecahedronGeometry(r, 0), m, x, y, z);
    p.rotation.set(x * 2, y, z * 3);
    return p;
  };
  const body = piece(0.78, 0, 1.25, 0);
  body.scale.set(1, 1.1, 0.85);
  group.add(body, mesh(new THREE.IcosahedronGeometry(0.4, 0), core, 0, 1.3, 0.42));
  group.add(piece(0.38, 0, 2.15, 0.15), piece(0.38, -0.98, 1.2, 0.1), piece(0.38, 0.98, 1.2, 0.1), piece(0.32, -0.38, 0.35, 0), piece(0.32, 0.38, 0.35, 0));
  group.add(mesh(new THREE.IcosahedronGeometry(0.2, 0), core, -1.05, 0.78, 0.25), mesh(new THREE.IcosahedronGeometry(0.2, 0), core, 1.05, 0.78, 0.25));
  const eyes = glow('#ffe14d');
  group.add(mesh(new THREE.BoxGeometry(0.1, 0.06, 0.05), eyes, -0.13, 2.18, 0.5), mesh(new THREE.BoxGeometry(0.1, 0.06, 0.05), eyes, 0.13, 2.18, 0.5));
  if (lord) {
    for (const side of [-1, 1]) {
      const horn = mesh(new THREE.ConeGeometry(0.1, 0.7, 5), mat('#1a1414'), side * 0.32, 2.55, 0.1);
      horn.rotation.z = side * -0.5;
      group.add(horn);
    }
    for (let i = 0; i < 4; i += 1) group.add(mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), core, -0.3 + i * 0.2, 1.4 + (i % 2) * 0.3, 0.6));
  }
  group.scale.setScalar(scale);
  return { group, materials: [rock] };
}

function imp() {
  const group = new THREE.Group();
  const skin = mat('#b8322a');
  const dark = mat('#4a1a1a');
  group.add(mesh(new THREE.IcosahedronGeometry(0.32, 1), skin, 0, 1.45, 0));
  group.add(mesh(new THREE.IcosahedronGeometry(0.22, 1), skin, 0, 1.9, 0.05));
  for (const side of [-1, 1]) {
    const horn = mesh(new THREE.ConeGeometry(0.05, 0.22, 4), dark, side * 0.12, 2.1, 0.02);
    horn.rotation.z = side * -0.4;
    group.add(horn);
    const wing = mesh(new THREE.ConeGeometry(0.35, 0.05, 3), dark, side * 0.45, 1.6, -0.15);
    wing.rotation.set(0, 0, side * 1.2);
    wing.scale.set(1, 1, 1.6);
    group.add(wing);
  }
  const eyes = glow('#ffe14d');
  group.add(mesh(new THREE.BoxGeometry(0.06, 0.04, 0.03), eyes, -0.07, 1.93, 0.21), mesh(new THREE.BoxGeometry(0.06, 0.04, 0.03), eyes, 0.07, 1.93, 0.21));
  group.add(mesh(new THREE.IcosahedronGeometry(0.12, 0), ember(), 0.3, 1.5, 0.25));
  return { group, materials: [skin] };
}
