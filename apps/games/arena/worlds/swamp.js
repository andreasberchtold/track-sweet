// Haunted Swamp: night under a pale moon, green fog, dead trees, glowing
// mushrooms, dark pools and fireflies. A soft light follows the hero.
// Skeletons, bog lurkers (heavy) and ghosts that throw cold fire; the Bog
// Lich guards the gate to the volcano.

import { THREE, edgeRing, glow, ground, instanced, mat, mesh, particles, patch, scatter, seeded, setupScene, smooth, SAFE_RADIUS, buildTerrain, decorAvoid, textured, glowPool, useLayout } from './common.js';

export const look = { stone: '#5f6a66', flame: '#7dffb0', liquid: 'rgba(70, 120, 95, 0.85)' };

export const kinds = {
  skeleton: { name: 'Skeleton', hp: 24, damage: 6, speed: 2.9, radius: 0.55, aggro: 5.5, leash: 15, hitEvery: 1, xp: 4, gold: 3, height: 2, anim: 'shamble', model: () => skeleton() },
  lurker: { name: 'Bog lurker', hp: 110, damage: 15, speed: 1.8, radius: 1.05, aggro: 5, leash: 14, hitEvery: 1.5, xp: 15, gold: 11, height: 2, heavy: true, anim: 'squash', model: () => lurker() },
  ghost: {
    name: 'Ghost',
    hp: 20,
    damage: 8,
    speed: 2.5,
    radius: 0.55,
    aggro: 8.5,
    leash: 15,
    hitEvery: 1.2,
    xp: 6,
    gold: 4,
    height: 2.5,
    anim: 'float',
    ranged: { range: 8, every: 2.3, speed: 8, colour: '#9dffcf', size: 0.26 },
    model: () => ghost(),
  },
};

export const zoneKinds = [['skeleton', 'skeleton', 'ghost'], ['skeleton', 'ghost', 'lurker'], ['lurker', 'lurker', 'ghost']];

export const boss = {
  id: 'lich',
  name: 'The Bog Lich',
  hp: 65,
  damage: 13,
  speed: 2.1,
  radius: 1.3,
  aggro: 9,
  leash: 13,
  hitEvery: 1.3,
  xp: 10,
  gold: 6,
  height: 5.4,
  anim: 'float',
  model: () => lich(),
  // Ghostly orbs that follow you, skeletons out of the graves, and it never stays put.
  kit: { moves: [{ type: 'volley', phase: 1 }, { type: 'orbs', phase: 1, count: 2 }, { type: 'teleport', phase: 1 }, { type: 'summon', phase: 2, count: 3 }, { type: 'burst', phase: 2, count: 12 }, { type: 'orbs', phase: 3, count: 3 }, { type: 'nova', phase: 3 }], summon: 'skeleton', summonFrom: 'props', pool: { colour: '#7dffb0', burn: 0.3 } },
};

export function build(scene, layout) {
  useLayout(layout);
  const sun = setupScene(scene, { sky: '#1c2230', fogColor: '#253530', fog: [12, 42], hemi: ['#7a8cb0', '#1e2a1e', 1.05], sun: ['#a8c0ff', 1.05], sunDir: [-14, 20, -6] });
  const rng = seeded(41);
  const mud = new THREE.Color('#3a3a2a');
  const moss = new THREE.Color('#3f5a35');
  const pool = new THREE.Color('#1c2a28');
  const plank = new THREE.Color('#5a4630');
  const tmp = new THREE.Color();
  ground(
    scene,
    rng,
    (x, z, r) => {
      tmp.copy(mud).lerp(moss, Math.max(0, patch(x, z, 1.2)) + rng() * 0.1);
      tmp.lerp(pool, smooth(0.45, 0.7, patch(x - 30, z + 10, 0.9)) * 0.8);
      tmp.lerp(pool, smooth(32, 46, r) * 0.3);
      if (r < SAFE_RADIUS - 1.5) tmp.copy(plank).lerp(mud, (Math.floor(x * 1.2) % 2) * 0.25);
      return tmp;
    },
    { hills: 1.2, detail: 'mud' },
  );

  const { obstacles } = buildTerrain(scene, layout, { cliff: '#4b4a44', cap: '#34482d', shape: 'rock', river: { colour: '#3f7a5c', shore: '#1d2219', rough: 0.25 }, bridge: '#4a3a2c' }, rng);
  if (layout.landmark) ruinedTower(scene, layout.landmark);
  const avoid = decorAvoid(layout);
  // Dead trees: a crooked trunk and two bare branches.
  const trees = scatter(rng, 85, { obstacles, avoid, size: [0.9, 1.6], radius: 0.35 });
  const all = [...trees, ...edgeRing(rng, 80, 1.5, 6, [1.2, 2])];
  const bark = textured('#4a4038', 'bark', [1, 2]);
  instanced(scene, new THREE.CylinderGeometry(0.12, 0.3, 3, 5).translate(0, 1.5, 0), bark, all, (t) => ({ rot: [(t.tilt - 0.5) * 0.25, t.turn, (t.shade - 0.5) * 0.25] }));
  instanced(scene, new THREE.CylinderGeometry(0.04, 0.09, 1.4, 4).translate(0, 0.7, 0), bark, all.flatMap((t) => [{ ...t, b: 1 }, { ...t, b: -1 }]), (t) => ({ y: (1.8 + t.b * 0.3) * t.size, rot: [0, t.turn, t.b * 0.9] }));
  // Glowing mushrooms in clusters.
  const spots = scatter(rng, 70, { obstacles, avoid, size: [0.7, 1.3], radius: 0.3, solid: false });
  const shrooms = spots.flatMap((s) => [0, 1, 2].map((k) => ({ ...s, k, x: s.x + Math.cos(s.turn + k * 2) * 0.35, z: s.z + Math.sin(s.turn + k * 2) * 0.35 })));
  instanced(scene, new THREE.CylinderGeometry(0.04, 0.05, 0.35, 5).translate(0, 0.17, 0), mat('#d8d4c0'), shrooms, (m) => ({ scale: [m.size, m.size * (1 - m.k * 0.2), m.size] }), { shadow: false });
  const caps = [new THREE.Color('#5dffc8'), new THREE.Color('#b77bff'), new THREE.Color('#7df0ff')];
  instanced(scene, new THREE.SphereGeometry(0.16, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff' }), shrooms, (m) => ({ y: 0.34 * m.size * (1 - m.k * 0.2), scale: [m.size, m.size * 0.7, m.size], colour: caps[Math.floor(m.shade * 3)] }), { shadow: false });
  // Reeds.
  const reeds = scatter(rng, 100, { obstacles, avoid, size: [0.6, 1.2], radius: 0.2, solid: false, spacing: 0.5 });
  instanced(scene, new THREE.ConeGeometry(0.03, 1.2, 3).translate(0, 0.6, 0), mat('#6a7a3a'), reeds.flatMap((r) => [0, 1, 2, 3].map((k) => ({ ...r, x: r.x + (k % 2) * 0.15, z: r.z + Math.floor(k / 2) * 0.15, k }))), (r) => ({ rot: [(r.k - 1.5) * 0.12, 0, (r.tilt - 0.5) * 0.3] }), { shadow: false });
  // Lanterns around the clearing.
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const x = Math.cos(a) * (SAFE_RADIUS - 1);
    const z = Math.sin(a) * (SAFE_RADIUS - 1);
    scene.add(mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.8, 5), mat('#3a3028'), x, 0.9, z), mesh(new THREE.BoxGeometry(0.28, 0.32, 0.28), glow('#ffd27a'), x, 1.9, z));
    obstacles.push({ x, z, r: 0.25 });
  }
  // A big pale moon.
  const moon = new THREE.Mesh(new THREE.CircleGeometry(4, 32), new THREE.MeshBasicMaterial({ color: '#e8eeff', fog: false }));
  moon.position.set(-40, 34, -70);
  moon.lookAt(0, 0, 0);
  scene.add(moon);

  const flies = particles(scene, { count: 140, colour: '#d8ff7a', size: 0.22, fall: 0.15, drift: 1.2, opacity: 1, additive: true, height: 4 });
  return { sun, obstacles, heroLight: '#cfe0ff', update: (dt, hero) => flies.update(dt, hero.x, hero.z) };
}

/** The landmark: a ruined, crooked tower with a green light in its window. */
function ruinedTower(scene, { x, z }) {
  const stone = mat('#5a5850', { roughness: 0.95 });
  const tower = mesh(new THREE.CylinderGeometry(1.9, 2.3, 6, 10).translate(0, 3, 0), stone, x, 0, z);
  tower.rotation.z = 0.06;
  tower.castShadow = true;
  scene.add(tower);
  for (let i = 0; i < 10; i += 1) {
    if (i % 3 === 2) continue; // broken teeth
    const a = (i / 10) * Math.PI * 2;
    const tooth = mesh(new THREE.BoxGeometry(0.7, 0.8 + (i % 2) * 0.5, 0.5), stone, x + Math.cos(a) * 1.75 + 0.36, 6.3, z + Math.sin(a) * 1.75);
    tooth.rotation.y = -a;
    scene.add(tooth);
  }
  const pane = mesh(new THREE.PlaneGeometry(0.6, 1.1), glow('#7dffb0'), x + Math.cos(0.6) * 2.12, 4.2, z + Math.sin(0.6) * 2.12);
  pane.lookAt(x + Math.cos(0.6) * 5, 4.2, z + Math.sin(0.6) * 5);
  scene.add(pane, mesh(new THREE.CylinderGeometry(2.5, 2.6, 0.5, 10), mat('#34482d'), x, 0.1, z));
  for (let i = 0; i < 5; i += 1) scene.add(mesh(new THREE.DodecahedronGeometry(0.5 + (i % 2) * 0.3, 0), stone, x + Math.cos(i * 1.4) * 3.2, 0.3, z + Math.sin(i * 1.4) * 3.2));
  glowPool(scene, x, z, '#7dffb0', 6); // light from the landmark on the ground
}

// ---- figures --------------------------------------------------------------------------

function skeleton() {
  const group = new THREE.Group();
  const bone = mat('#e3dccb');
  const dark = mat('#8a8270');
  group.add(mesh(new THREE.IcosahedronGeometry(0.24, 1), bone, 0, 1.7, 0));
  const eyes = glow('#7dffb0');
  group.add(mesh(new THREE.BoxGeometry(0.07, 0.06, 0.03), eyes, -0.08, 1.72, 0.21), mesh(new THREE.BoxGeometry(0.07, 0.06, 0.03), eyes, 0.08, 1.72, 0.21));
  group.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 5), bone, 0, 1.15, 0));
  for (let i = 0; i < 4; i += 1) group.add(mesh(new THREE.TorusGeometry(0.2 - i * 0.02, 0.025, 4, 10, Math.PI * 1.4), bone, 0, 1.4 - i * 0.12, 0).rotateX(Math.PI / 2));
  for (const side of [-1, 1]) {
    const arm = mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.75, 4), bone, side * 0.28, 1.15, 0.12);
    arm.rotation.x = -0.6;
    group.add(arm, mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.75, 4), bone, side * 0.12, 0.38, 0));
  }
  group.add(mesh(new THREE.BoxGeometry(0.4, 0.12, 0.2), dark, 0, 0.75, 0));
  // A rusty sword.
  const sword = mesh(new THREE.BoxGeometry(0.06, 0.8, 0.02), mat('#8a7a6a'), 0.32, 1, 0.45);
  sword.rotation.x = 1.1;
  group.add(sword);
  return { group, materials: [bone] };
}

function lurker() {
  const group = new THREE.Group();
  const skin = mat('#4f6a3a', { roughness: 0.5, flatShading: false });
  const belly = mat('#9aa86a', { flatShading: false });
  const body = mesh(new THREE.SphereGeometry(0.95, 14, 10), skin, 0, 0.75, 0);
  body.scale.set(1.15, 0.75, 1);
  group.add(body);
  const chin = mesh(new THREE.SphereGeometry(0.7, 12, 8), belly, 0, 0.55, 0.42);
  chin.scale.set(1.1, 0.6, 0.6);
  group.add(chin);
  const eyeball = mat('#f2e8b0', { flatShading: false });
  const pupil = glow('#ffb347');
  for (const side of [-1, 1]) {
    group.add(mesh(new THREE.SphereGeometry(0.22, 10, 8), eyeball, side * 0.42, 1.35, 0.45));
    group.add(mesh(new THREE.SphereGeometry(0.09, 8, 6), pupil, side * 0.42, 1.38, 0.64));
    group.add(mesh(new THREE.BoxGeometry(0.35, 0.3, 0.6), skin, side * 0.8, 0.2, 0.3));
  }
  return { group, materials: [skin] };
}

function ghost() {
  const group = new THREE.Group();
  const veil = new THREE.MeshStandardMaterial({ color: '#d8fff0', emissive: '#4ad8a0', emissiveIntensity: 0.6, transparent: true, opacity: 0.75, flatShading: true });
  const body = mesh(new THREE.ConeGeometry(0.5, 1.4, 9, 1, true), veil, 0, 1.3, 0);
  body.rotation.x = Math.PI;
  const head = mesh(new THREE.SphereGeometry(0.36, 12, 8), veil, 0, 1.9, 0);
  const eye = glow('#10221a');
  group.add(body, head, mesh(new THREE.SphereGeometry(0.07, 6, 4), eye, -0.12, 1.95, 0.31), mesh(new THREE.SphereGeometry(0.07, 6, 4), eye, 0.12, 1.95, 0.31), mesh(new THREE.SphereGeometry(0.09, 6, 4), eye, 0, 1.78, 0.32));
  return { group, materials: [veil] };
}

function lich() {
  const group = new THREE.Group();
  const robe = mat('#2a2238');
  const trim = glow('#7dffb0');
  group.add(mesh(new THREE.ConeGeometry(0.75, 2.2, 10), robe, 0, 1.4, 0));
  group.add(mesh(new THREE.TorusGeometry(0.7, 0.05, 4, 16), trim, 0, 0.35, 0).rotateX(Math.PI / 2));
  group.add(mesh(new THREE.IcosahedronGeometry(0.34, 1), mat('#e3dccb'), 0, 2.75, 0));
  const eyes = glow('#7dffb0');
  group.add(mesh(new THREE.BoxGeometry(0.1, 0.07, 0.04), eyes, -0.11, 2.78, 0.3), mesh(new THREE.BoxGeometry(0.1, 0.07, 0.04), eyes, 0.11, 2.78, 0.3));
  const gold = mat('#b8a04a', { metalness: 0.5, roughness: 0.4 });
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    group.add(mesh(new THREE.ConeGeometry(0.06, 0.3, 4), gold, Math.cos(a) * 0.28, 3.1, Math.sin(a) * 0.28));
  }
  const hood = mesh(new THREE.SphereGeometry(0.48, 10, 8, 0, Math.PI * 2, 0, Math.PI / 1.7), robe, 0, 2.78, -0.06);
  group.add(hood);
  for (const side of [-1, 1]) {
    const sleeve = mesh(new THREE.ConeGeometry(0.2, 0.9, 6), robe, side * 0.7, 2, 0.15);
    sleeve.rotation.z = side * 0.8;
    group.add(sleeve);
  }
  group.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 6), mat('#3a3028'), 1.1, 1.6, 0.3), mesh(new THREE.IcosahedronGeometry(0.22, 1), trim, 1.1, 3.2, 0.3));
  group.scale.setScalar(1.6);
  return { group, materials: [robe] };
}
