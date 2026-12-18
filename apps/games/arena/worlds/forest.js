// The Whispering Forest: the home world. Green grass, pines and rocks, a dirt
// clearing with the stone circle of gates and the merchant. Slimes near the
// middle, boars further out, golems at the edge; Thornback, a giant boar,
// guards the gate to the desert.

import { THREE, edgeRing, ground, instanced, mat, mesh, patch, pines, scatter, seeded, setupScene, smooth, SAFE_RADIUS, buildTerrain, decorAvoid, glow, textured, particles, sway, useLayout } from './common.js';

export const look = { stone: '#8d8a96', flame: '#ffb347', particles: null };

export const kinds = {
  slime: { name: 'Slime', hp: 20, damage: 5, speed: 2.6, radius: 0.6, aggro: 4.5, leash: 14, hitEvery: 1, xp: 3, gold: 2, height: 1.3, anim: 'squash', model: () => slime() },
  boar: { name: 'Boar', hp: 50, damage: 9, speed: 3.4, radius: 0.95, aggro: 6, leash: 16, hitEvery: 1.1, xp: 7, gold: 5, height: 1.75, anim: 'trot', model: () => boar() },
  golem: { name: 'Golem', hp: 110, damage: 15, speed: 1.7, radius: 1.1, aggro: 7, leash: 18, hitEvery: 1.5, xp: 16, gold: 12, height: 2.75, heavy: true, anim: 'stomp', model: () => golem() },
};

export const zoneKinds = [['slime'], ['boar', 'boar', 'slime'], ['golem', 'golem', 'boar']];

export const boss = {
  id: 'thornback',
  name: 'Thornback',
  hp: 60,
  damage: 12,
  speed: 2.6,
  radius: 2,
  aggro: 9,
  leash: 13,
  hitEvery: 1.3,
  xp: 10,
  gold: 6,
  height: 3.6,
  anim: 'trot',
  model: () => thornback(),
  // Charges a lot: lure it into a stump. Thorns burst from the ground around it.
  kit: { moves: [{ type: 'charge', phase: 1 }, { type: 'slam', phase: 1 }, { type: 'thorns', phase: 1, count: 3 }, { type: 'summon', phase: 2, count: 2 }, { type: 'charge', phase: 2 }, { type: 'nova', phase: 3 }, { type: 'thorns', phase: 3, count: 5 }], summon: 'slime', pool: null },
};

export function build(scene, layout) {
  useLayout(layout);
  const sun = setupScene(scene, { sky: '#a9cbe0', fog: [28, 60], hemi: ['#dceeff', '#4d5b33', 1.6], sun: ['#fff1d6', 2.4] });
  const rng = seeded(7);
  const grass = new THREE.Color('#6f9a4c');
  const light = new THREE.Color('#86ad57');
  const deep = new THREE.Color('#4f7a3c');
  const dusk = new THREE.Color('#6b6e4c');
  const dirt = new THREE.Color('#a68a5b');
  const tmp = new THREE.Color();
  ground(scene, rng, (x, z, r) => {
    tmp.copy(grass).lerp(light, Math.max(0, patch(x, z)) * 0.8 + rng() * 0.12);
    tmp.lerp(deep, smooth(17, 23, r) * 0.6);
    tmp.lerp(dusk, smooth(30, 36, r) * 0.7);
    if (r < SAFE_RADIUS) tmp.lerp(dirt, Math.min(1, (SAFE_RADIUS - r) / 3));
    return tmp;
  }, { detail: 'grass' });

  const { obstacles } = buildTerrain(scene, layout, { cliff: '#8a8794', cap: '#5f8f3f', shape: 'rock', river: { colour: '#4a9ac4', shore: '#7a6a48' }, bridge: '#7a5233' }, rng);
  if (layout.landmark) elderOak(scene, layout.landmark);
  const avoid = decorAvoid(layout);
  const trees = scatter(rng, 110, { obstacles, avoid, size: [0.8, 1.5], radius: 0.4 });
  const rocks = scatter(rng, 55, { obstacles, avoid, size: [0.6, 1.5], radius: 0.85 });
  const border = edgeRing(rng, 110);
  pines(scene, [...trees, ...border]);
  instanced(scene, new THREE.DodecahedronGeometry(1, 0), textured('#8d8a96', 'stone'), rocks, (r) => ({
    y: r.size * 0.35,
    scale: [r.size, r.size * 0.7, r.size * (0.8 + r.tilt * 0.4)],
    rot: [r.tilt, r.turn, r.shade],
  }), { receive: true });
  // Grass tufts and flowers that sway in the wind, and pollen in the air.
  const tufts = scatter(rng, 1800, { obstacles, avoid, minR: SAFE_RADIUS + 0.5, size: [0.7, 1.3], radius: 0.15, spacing: 0.25, solid: false });
  const blades = tufts.flatMap((t) => [0, 1, 2, 3].map((k) => ({ ...t, k })));
  const grassShades = ['#5e9a3a', '#6fae45', '#4d8432'].map((c) => new THREE.Color(c));
  instanced(scene, new THREE.ConeGeometry(0.045, 0.5, 3).translate(0, 0.25, 0), sway(mat('#ffffff'), 0.35), blades, (b) => {
    const a = b.turn + b.k * 1.6;
    return { x: b.x + Math.cos(a) * 0.09, z: b.z + Math.sin(a) * 0.09, scale: [b.size, b.size * (0.7 + b.k * 0.15), b.size], rot: [Math.cos(a) * 0.35, a, Math.sin(a) * 0.35], colour: grassShades[b.k % 3] };
  }, { shadow: false });
  const blooms = scatter(rng, 380, { obstacles, avoid, minR: SAFE_RADIUS + 0.5, size: [0.8, 1.2], radius: 0.12, spacing: 0.4, solid: false });
  const petals = ['#ffffff', '#ffd25a', '#ff8ab0', '#b38bff', '#7fc7ff'].map((c) => new THREE.Color(c));
  instanced(scene, new THREE.CylinderGeometry(0.012, 0.012, 0.32, 3).translate(0, 0.16, 0), sway(mat('#4d8432'), 0.3), blooms, (f) => ({ scale: [f.size, f.size, f.size] }), { shadow: false });
  instanced(scene, new THREE.IcosahedronGeometry(0.06, 0).translate(0, 0.33, 0), sway(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }), 0.3), blooms, (f) => ({ scale: [f.size, f.size * 0.6, f.size], colour: petals[Math.floor(f.shade * petals.length)] }), { shadow: false });
  const pollen = particles(scene, { count: 120, colour: '#fff6c8', size: 0.1, fall: 0.12, drift: 0.7, opacity: 0.85, height: 5 });
  return { sun, obstacles, update: (dt, hero) => pollen.update(dt, hero.x, hero.z) };
}

/** The landmark: an ancient oak, far bigger than anything else in the forest. */
function elderOak(scene, { x, z }) {
  const bark = mat('#5e4430');
  const trunk = mesh(new THREE.CylinderGeometry(1.15, 1.8, 6.5, 9).translate(0, 3.25, 0), bark, x, 0, z);
  trunk.castShadow = true;
  scene.add(trunk);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const root = mesh(new THREE.ConeGeometry(0.55, 3, 5).rotateZ(Math.PI / 2).translate(1.4, 0.3, 0), bark, x, 0, z);
    root.rotation.y = -a;
    scene.add(root);
  }
  const leaves = [mat('#3f7d3a'), mat('#4f8f3e'), mat('#5a9a44')];
  [[0, 8.4, 0, 4], [2.4, 7.4, 1.1, 3], [-2.3, 7.6, -0.8, 3.1], [0.6, 7.2, -2.5, 2.8], [-0.9, 7.3, 2.4, 2.7]].forEach(([dx, y, dz, r], i) => {
    const crown = mesh(new THREE.IcosahedronGeometry(r, 1), leaves[i % 3], x + dx, y, z + dz);
    crown.castShadow = true;
    scene.add(crown);
  });
  // A ring of glowing mushrooms between the roots.
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2;
    scene.add(mesh(new THREE.SphereGeometry(0.18, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), glow('#ffe39a'), x + Math.cos(a) * 3.2, 0.12, z + Math.sin(a) * 3.2));
  }
}

// ---- figures --------------------------------------------------------------------------

function slime(color = '#7fcf5a') {
  const group = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(0.6, 14, 10), mat(color, { roughness: 0.35, flatShading: false }), 0, 0.42, 0);
  body.scale.y = 0.75;
  const eye = new THREE.MeshBasicMaterial({ color: '#1b1630' });
  const eyeGeo = new THREE.SphereGeometry(0.08, 8, 6);
  group.add(body, mesh(eyeGeo, eye, -0.2, 0.55, 0.48), mesh(eyeGeo, eye, 0.2, 0.55, 0.48));
  return { group, materials: [body.material] };
}

function boar(hideColour = '#8c4a32', scale = 1) {
  const group = new THREE.Group();
  const hide = mat(hideColour);
  const body = mesh(new THREE.BoxGeometry(1.0, 0.8, 1.5), hide, 0, 0.75, 0);
  const head = mesh(new THREE.BoxGeometry(0.7, 0.6, 0.6), hide, 0, 0.8, 0.95);
  const snout = mesh(new THREE.BoxGeometry(0.4, 0.3, 0.2), mat('#c98a74'), 0, 0.7, 1.3);
  const tusk = mat('#f3ead7');
  const tuskGeo = new THREE.ConeGeometry(0.06, 0.3, 5);
  const tuskL = mesh(tuskGeo, tusk, -0.25, 0.65, 1.3);
  const tuskR = mesh(tuskGeo, tusk, 0.25, 0.65, 1.3);
  tuskL.rotation.x = tuskR.rotation.x = -1.1;
  const legGeo = new THREE.BoxGeometry(0.22, 0.4, 0.22);
  const legMat = mat('#5a2f22');
  const legs = [
    [-0.35, 0.5],
    [0.35, 0.5],
    [-0.35, -0.5],
    [0.35, -0.5],
  ].map(([x, z]) => mesh(legGeo, legMat, x, 0.2, z));
  group.add(body, head, snout, tuskL, tuskR, ...legs);
  group.scale.setScalar(scale);
  return { group, materials: [hide] };
}

function golem() {
  const group = new THREE.Group();
  const stone = mat('#7d7a86', { roughness: 0.95 });
  const dark = mat('#5d5a66', { roughness: 0.95 });
  const rock = (r, x, y, z, m = stone) => {
    const piece = mesh(new THREE.DodecahedronGeometry(r, 0), m, x, y, z);
    piece.rotation.set(x * 2, y, z * 3);
    return piece;
  };
  const body = rock(0.75, 0, 1.25, 0);
  body.scale.set(1, 1.1, 0.85);
  group.add(body, rock(0.38, 0, 2.15, 0.15, dark), rock(0.36, -0.95, 1.2, 0.1, dark), rock(0.36, 0.95, 1.2, 0.1, dark), rock(0.32, -0.38, 0.35, 0), rock(0.32, 0.38, 0.35, 0));
  const eyes = new THREE.MeshBasicMaterial({ color: '#ffb347' });
  const eyeGeo = new THREE.BoxGeometry(0.1, 0.06, 0.05);
  group.add(mesh(eyeGeo, eyes, -0.13, 2.18, 0.5), mesh(eyeGeo, eyes, 0.13, 2.18, 0.5));
  return { group, materials: [stone, dark] };
}

/** Thornback: a giant dark boar with a ridge of thorns. */
function thornback() {
  const b = boar('#4a2a22', 2.1);
  const thorn = mat('#d8c9a8');
  const geo = new THREE.ConeGeometry(0.09, 0.45, 5);
  for (let i = 0; i < 6; i += 1) {
    const t = mesh(geo, thorn, 0, 1.25, -0.6 + i * 0.25);
    t.rotation.x = -0.4;
    b.group.add(t);
  }
  const eyes = new THREE.MeshBasicMaterial({ color: '#ff5c3a' });
  const eyeGeo = new THREE.BoxGeometry(0.1, 0.07, 0.05);
  b.group.add(mesh(eyeGeo, eyes, -0.22, 0.95, 1.26), mesh(eyeGeo, eyes, 0.22, 0.95, 1.26));
  return b;
}
