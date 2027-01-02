// Warhorn: the figures and things, built from simple shapes with the colours
// in the corners (vertex colours), so a whole crowd is one draw call.
// Soldiers look up the road (-z), the horde looks down it (+z).

import * as THREE from '../lib/three/three.module.min.js';

const colour = new THREE.Color();

/** One geometry from [geometry, colour] parts. */
export function merge(parts) {
  const flat = parts.map(([g, c]) => {
    const one = g.index ? g.toNonIndexed() : g;
    return [one, c];
  });
  const total = flat.reduce((n, [g]) => n + g.attributes.position.count, 0);
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const color = new Float32Array(total * 3);
  let at = 0;
  for (const [g, c] of flat) {
    position.set(g.attributes.position.array, at * 3);
    normal.set(g.attributes.normal.array, at * 3);
    colour.set(c);
    for (let i = 0; i < g.attributes.position.count; i += 1) color.set([colour.r, colour.g, colour.b], (at + i) * 3);
    at += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return out;
}

const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const tube = (top, bottom, h, x = 0, y = 0, z = 0, n = 8) => new THREE.CylinderGeometry(top, bottom, h, n).translate(x, y, z);
const ball = (r, x = 0, y = 0, z = 0, n = 8) => new THREE.SphereGeometry(r, n, Math.max(4, n - 2)).translate(x, y, z);
const cone = (r, h, x = 0, y = 0, z = 0, n = 8) => new THREE.ConeGeometry(r, h, n).translate(x, y, z);

// ---- your army ------------------------------------------------------------------

const SKIN = '#e9b98c';
/** One look per weapon, seen mostly from behind: cape, hat and quiver change. */
const DRESS = [
  { cape: '#2f6fd6', hat: '#c9a063', trim: '#8a6a3c', kind: 'hood' },
  { cape: '#2a62c8', hat: '#2f8f83', trim: '#f0e2b6', kind: 'hood' },
  { cape: '#2456b4', hat: '#c3ccd6', trim: '#f2c14e', kind: 'cap' },
  { cape: '#2450a8', hat: '#dfe5ec', trim: '#ff8a3c', kind: 'plume' },
  { cape: '#3a3fb0', hat: '#f6d872', trim: '#b9a5ff', kind: 'plume' },
];
export function soldier(tier) {
  const c = DRESS[tier];
  const parts = [
    [box(0.1, 0.2, 0.12, -0.08, 0.1, 0), '#4a3b2f'],
    [box(0.1, 0.2, 0.12, 0.08, 0.1, 0), '#4a3b2f'],
    [tube(0.13, 0.19, 0.34, 0, 0.36, 0), '#e8ecf4'],
    [new THREE.CylinderGeometry(0.15, 0.25, 0.42, 7, 1, false, -1.15, 2.3).translate(0, 0.36, 0.035), c.cape],
    [ball(0.125, 0, 0.64, 0), SKIN],
    [tube(0.035, 0.045, 0.3, 0.07, 0.48, 0.2, 5).rotateZ(-0.25), c.trim],
    [new THREE.TorusGeometry(0.19, 0.018, 4, 8, Math.PI).rotateZ(-Math.PI / 2).rotateY(Math.PI / 2).translate(-0.16, 0.42, -0.16), c.trim],
  ];
  if (c.kind === 'hood') parts.push([cone(0.155, 0.24, 0, 0.75, 0.02), c.hat], [tube(0.15, 0.16, 0.06, 0, 0.66, 0.02), c.hat]);
  else {
    parts.push([new THREE.SphereGeometry(0.15, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.65, 0), c.hat], [tube(0.17, 0.17, 0.03, 0, 0.65, 0), c.trim]);
    if (c.kind === 'plume') parts.push([box(0.05, 0.16, 0.24, 0, 0.84, 0.04), c.trim]);
  }
  return merge(parts);
}
export const shieldGeometry = () => merge([[tube(0.2, 0.2, 0.05, 0, 0, 0, 10).rotateX(Math.PI / 2), '#2f6fd6'], [tube(0.07, 0.07, 0.08, 0, 0, 0, 8).rotateX(Math.PI / 2), '#f2c14e']]);
export const shadowGeometry = () => new THREE.CircleGeometry(0.24, 10).rotateX(-Math.PI / 2);

export function banner() {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(merge([[tube(0.03, 0.03, 2.1, 0, 1.05, 0, 6), '#7a5a34'], [ball(0.07, 0, 2.13, 0), '#f2c14e']]), figureMaterial());
  const geo = new THREE.PlaneGeometry(0.95, 0.62, 8, 3).translate(0.5, 1.72, 0);
  const flag = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.9 }));
  const rest = geo.attributes.position.array.slice();
  group.add(pole, flag);
  group.wave = (t) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i += 1) p.setZ(i, rest[i * 3 + 2] + Math.sin(t * 6 - rest[i * 3] * 5) * 0.11 * rest[i * 3]);
    p.needsUpdate = true;
  };
  for (const m of [pole, flag]) m.castShadow = true;
  return group;
}
/** A gold war horn on blue. */
function flagTexture() {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#2456b4';
  g.fillRect(0, 0, 192, 128);
  g.fillStyle = '#f2c14e';
  g.fillRect(0, 0, 192, 9);
  g.fillRect(0, 119, 192, 9);
  drawHorn(g, 96, 64, 46);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function drawHorn(g, x, y, r, fill = '#f2c14e') {
  g.save();
  g.translate(x, y);
  g.scale(r / 46, r / 46);
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(-44, -14);
  g.quadraticCurveTo(-26, 42, 24, 20);
  g.quadraticCurveTo(38, 12, 46, -24);
  g.lineTo(16, -34);
  g.quadraticCurveTo(14, -6, -4, 0);
  g.quadraticCurveTo(-24, 4, -36, -18);
  g.closePath();
  g.fill();
  g.restore();
}

export function catapult() {
  const group = new THREE.Group();
  const base = new THREE.Mesh(
    merge([
      [box(0.8, 0.12, 1.2, 0, 0.32, 0), '#8a5f35'],
      ...[[-0.45, -0.4], [0.45, -0.4], [-0.45, 0.4], [0.45, 0.4]].map(([x, z]) => [tube(0.24, 0.24, 0.1, 0, 0, 0, 10).rotateZ(Math.PI / 2).translate(x, 0.24, z), '#5d4023']),
      [box(0.08, 0.6, 0.1, -0.3, 0.65, -0.1), '#a87742'],
      [box(0.08, 0.6, 0.1, 0.3, 0.65, -0.1), '#a87742'],
      [box(0.7, 0.08, 0.1, 0, 0.95, -0.1), '#f2c14e'],
    ]),
    figureMaterial(),
  );
  const arm = new THREE.Mesh(merge([[box(0.09, 0.09, 1.2, 0, 0, 0.45), '#a87742'], [ball(0.15, 0, 0.1, 1.02), '#6d7480']]), figureMaterial());
  arm.position.set(0, 0.5, -0.1);
  for (const m of [base, arm]) m.castShadow = true;
  group.add(base, arm);
  group.arm = arm;
  return group;
}

// ---- the horde ------------------------------------------------------------------

export const HORDE = {
  grunt: () =>
    merge([
      [box(0.13, 0.18, 0.15, -0.11, 0.09, 0), '#3f2430'],
      [box(0.13, 0.18, 0.15, 0.11, 0.09, 0), '#3f2430'],
      [ball(0.25, 0, 0.36, 0), '#c23b46'],
      [tube(0.2, 0.25, 0.14, 0, 0.26, 0), '#5b3240'],
      [ball(0.19, 0, 0.66, 0.05), '#d8525a'],
      [cone(0.055, 0.22, -0.17, 0.84, 0.03, 5).rotateZ(0.12), '#f3e3c4'],
      [cone(0.055, 0.22, 0.17, 0.84, 0.03, 5).rotateZ(-0.12), '#f3e3c4'],
      [ball(0.04, -0.07, 0.69, 0.22, 5), '#fff3b0'],
      [ball(0.04, 0.07, 0.69, 0.22, 5), '#fff3b0'],
      [tube(0.05, 0.08, 0.42, 0.31, 0.5, 0.08, 6), '#7a5436'],
    ]),
  runner: () =>
    merge([
      [box(0.09, 0.22, 0.1, -0.09, 0.11, 0.08), '#5a2d12'],
      [box(0.09, 0.22, 0.1, 0.09, 0.11, -0.08), '#5a2d12'],
      [new THREE.SphereGeometry(0.19, 8, 6).scale(0.85, 0.85, 1.5).translate(0, 0.34, 0), '#f08a33'],
      [ball(0.15, 0, 0.5, 0.27), '#f6a04c'],
      [cone(0.05, 0.28, -0.12, 0.66, 0.16, 5).rotateX(-0.3), '#5a2d12'],
      [cone(0.05, 0.28, 0.12, 0.66, 0.16, 5).rotateX(-0.3), '#5a2d12'],
      [ball(0.035, -0.06, 0.54, 0.4, 5), '#ffffff'],
      [ball(0.035, 0.06, 0.54, 0.4, 5), '#ffffff'],
    ]),
  shield: () =>
    merge([
      [box(0.14, 0.18, 0.15, -0.12, 0.09, 0), '#2d2433'],
      [box(0.14, 0.18, 0.15, 0.12, 0.09, 0), '#2d2433'],
      [ball(0.27, 0, 0.38, -0.04), '#8d3a5e'],
      [ball(0.19, 0, 0.72, 0), '#a94a72'],
      [new THREE.SphereGeometry(0.215, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.73, 0), '#6f7684'],
      [cone(0.05, 0.16, 0, 1.0, 0, 5), '#aab1bd'],
      [box(0.58, 0.56, 0.07, 0, 0.42, 0.3), '#6b4a30'],
      [box(0.62, 0.07, 0.09, 0, 0.62, 0.3), '#aab1bd'],
      [box(0.62, 0.07, 0.09, 0, 0.22, 0.3), '#aab1bd'],
      [ball(0.09, 0, 0.42, 0.34, 6), '#d9dee6'],
    ]),
  brute: () =>
    merge([
      [box(0.3, 0.42, 0.32, -0.27, 0.21, 0), '#3b2a4a'],
      [box(0.3, 0.42, 0.32, 0.27, 0.21, 0), '#3b2a4a'],
      [new THREE.SphereGeometry(0.6, 10, 8).scale(1, 1.05, 0.85).translate(0, 0.95, 0), '#7a4fa0'],
      [tube(0.5, 0.56, 0.2, 0, 0.62, 0, 10), '#3b2a4a'],
      [ball(0.3, 0, 1.6, 0.14), '#9066b8'],
      [cone(0.09, 0.36, -0.3, 1.84, 0.1, 5).rotateZ(0.1), '#f3e3c4'],
      [cone(0.09, 0.36, 0.3, 1.84, 0.1, 5).rotateZ(-0.1), '#f3e3c4'],
      [ball(0.06, -0.11, 1.66, 0.41, 5), '#ffe36b'],
      [ball(0.06, 0.11, 1.66, 0.41, 5), '#ffe36b'],
      [tube(0.15, 0.2, 0.8, -0.68, 1.0, 0.1, 7), '#7a4fa0'],
      [tube(0.15, 0.2, 0.8, 0.68, 1.0, 0.1, 7), '#7a4fa0'],
      [tube(0.2, 0.1, 1.1, 0.78, 1.15, 0.38, 7), '#6b4a30'],
    ]),
};

// ---- the bosses -------------------------------------------------------------------

const BOSSES = {
  meadow: { body: '#8fa35a', dark: '#4e3a2a', head: '#a5ba6c', horn: '#f3e3c4', eye: '#fff3b0', arms: '#8fa35a', weapon: 'club', hat: 'horns' },
  dunes: { body: '#c98f4a', dark: '#5f3d22', head: '#e0b06c', horn: '#f6ead0', eye: '#ffffff', arms: '#b97c3c', weapon: 'hammer', hat: 'ram' },
  frost: { body: '#a8cfe6', dark: '#35557a', head: '#dff1fb', horn: '#eaf9ff', eye: '#3a7bff', arms: '#7fb0d4', weapon: 'staff', hat: 'crown' },
  ash: { body: '#3a2f38', dark: '#1d171d', head: '#4a3b45', horn: '#ff8a3c', eye: '#ffb13c', arms: '#4a3b45', weapon: 'sword', hat: 'spikes' },
};
/** A boss about 3.4 units tall; arms[0] holds the weapon. */
export function bossFigure(region) {
  const c = BOSSES[region];
  const group = new THREE.Group();
  const mat = figureMaterial();
  const glow = region === 'ash' ? '#ff7a2c' : c.dark;
  const body = new THREE.Mesh(
    merge([
      [box(0.55, 0.7, 0.6, -0.5, 0.35, 0), c.dark],
      [box(0.55, 0.7, 0.6, 0.5, 0.35, 0), c.dark],
      region === 'frost' ? [cone(1.25, 2.6, 0, 1.45, 0, 12), c.body] : [new THREE.SphereGeometry(1.1, 14, 10).scale(1, 1.05, 0.85).translate(0, 1.7, 0), c.body],
      [tube(0.92, 1.02, 0.3, 0, 1.05, 0, 12), glow],
      [box(0.42, 0.34, 0.12, 0, 1.06, 0.92), '#f2c14e'],
      [ball(0.42, -0.98, 2.35, 0, 8), c.dark],
      [ball(0.42, 0.98, 2.35, 0, 8), c.dark],
      [ball(0.56, 0, 2.95, 0.15, 12), c.head],
      [box(0.5, 0.1, 0.16, 0, 3.12, 0.62), c.dark],
      [ball(0.1, -0.2, 3.0, 0.64, 6), c.eye],
      [ball(0.1, 0.2, 3.0, 0.64, 6), c.eye],
      [box(0.34, 0.1, 0.1, 0, 2.7, 0.66), c.dark],
      ...hat(c),
    ]),
    mat,
  );
  const arms = [1, -1].map((side) => {
    const parts = [
      [tube(0.22, 0.28, 1.2, 0, -0.55, 0, 8), c.arms],
      [ball(0.3, 0, -1.2, 0.05, 8), c.head],
    ];
    if (side === 1) parts.push(...weapon(c));
    const arm = new THREE.Mesh(merge(parts), mat);
    arm.position.set(side * 1.1, 2.3, 0.05);
    arm.rotation.z = side * 0.22;
    return arm;
  });
  for (const m of [body, ...arms]) m.castShadow = true;
  group.add(body, ...arms);
  group.arms = arms;
  group.material = mat;
  return group;
}
function hat(c) {
  if (c.hat === 'ram') return [-1, 1].map((s) => [new THREE.TorusGeometry(0.34, 0.13, 6, 12, 4.6).rotateY(Math.PI / 2).translate(s * 0.62, 3.05, 0.05), c.horn]);
  if (c.hat === 'crown') return [-0.4, -0.2, 0, 0.2, 0.4].map((x, i) => [cone(0.1, 0.5 + (i % 2 ? 0 : 0.3), x, 3.65, 0.15, 5), c.horn]);
  if (c.hat === 'spikes') return [-0.5, -0.25, 0, 0.25, 0.5].map((x) => [cone(0.09, 0.6 - Math.abs(x) * 0.5, x, 3.6 - Math.abs(x) * 0.3, 0.05, 5), c.horn]);
  return [-1, 1].map((s) => [cone(0.15, 0.7, 0, 0.35, 0, 7).rotateZ(-s * 0.6).translate(s * 0.45, 3.3, 0.1), c.horn]);
}
function weapon(c) {
  if (c.weapon === 'hammer') return [[tube(0.08, 0.08, 2.2, 0, -1.2, 0.7, 6), '#6b4a30'], [box(0.95, 0.6, 0.6, 0, -0.1, 0.7), '#8b93a0']];
  if (c.weapon === 'staff') return [[tube(0.07, 0.07, 3, 0, -0.9, 0.4, 6), '#5d7fa8'], [new THREE.OctahedronGeometry(0.36).translate(0, 0.8, 0.4), '#8fe3ff']];
  if (c.weapon === 'sword') return [[tube(0.07, 0.07, 0.5, 0, -1.2, 0.3, 6), '#1d171d'], [box(0.7, 0.1, 0.16, 0, -0.95, 0.3), '#f2c14e'], [box(0.28, 2.1, 0.1, 0, 0.1, 0.3), '#ff8a3c']];
  return [[tube(0.36, 0.13, 2.1, 0, -0.5, 0.5, 8), '#6b4a30'], ...[-0.2, 0.15, 0.4].map((y, i) => [cone(0.09, 0.3, 0, 0, 0, 5).rotateZ(i % 2 ? 1.57 : -1.57).translate(i % 2 ? -0.4 : 0.4, y, 0.5), '#d9dee6'])];
}

// ---- crates and the roadside -------------------------------------------------------

export function crateGeometry() {
  const parts = [[box(2.3, 1.7, 1.3, 0, 0.85, 0), '#a9743f']];
  for (const x of [-1.08, 1.08]) parts.push([box(0.2, 1.78, 1.38, x, 0.87, 0), '#6f4a27']);
  for (const y of [0.1, 1.64]) parts.push([box(2.36, 0.18, 1.38, 0, y, 0), '#6f4a27']);
  parts.push([box(0.5, 0.3, 0.1, 0, 1.62, 0.72), '#f2c14e']);
  return merge(parts);
}

/** Things beside the road, by region: [geometry, how many, how big]. */
export function roadside(region) {
  if (region === 'dunes')
    return [
      [merge([[tube(0.22, 0.28, 1.8, 0, 0.9, 0), '#6f9a52'], [tube(0.13, 0.13, 0.6, 0.45, 1.25, 0), '#7fab5e'], [tube(0.12, 0.12, 0.4, 0.28, 1.0, 0).rotateZ(0), '#7fab5e'], [ball(0.23, 0, 1.8, 0), '#7fab5e']]), 26, [0.7, 1.5]],
      [merge([[new THREE.DodecahedronGeometry(0.7).scale(1.2, 0.7, 1).translate(0, 0.3, 0), '#c98f5a']]), 30, [0.5, 1.9]],
      [merge([[box(0.5, 2.6, 0.5, 0, 1.3, 0), '#d9b98a'], [box(0.7, 0.25, 0.7, 0, 2.6, 0), '#e8cda4'], [box(0.7, 0.25, 0.7, 0, 0.12, 0), '#e8cda4']]), 8, [0.7, 1.2]],
    ];
  if (region === 'frost')
    return [
      [merge([[tube(0.14, 0.2, 0.6, 0, 0.3, 0, 6), '#5a4636'], ...[0, 1, 2].flatMap((i) => [[cone(0.95 - i * 0.24, 0.95, 0, 0.95 + i * 0.58, 0, 8), '#3f7a73'], [cone(0.7 - i * 0.2, 0.5, 0, 1.24 + i * 0.58, 0, 8), '#f2f9ff']])]), 44, [0.8, 1.7]],
      [merge([[new THREE.OctahedronGeometry(0.6).scale(0.6, 1.7, 0.6).translate(0, 0.7, 0), '#9fd8f2']]), 20, [0.5, 1.4]],
    ];
  if (region === 'ash')
    return [
      [merge([[tube(0.08, 0.22, 2.1, 0, 1.05, 0, 6), '#2a2126'], [tube(0.04, 0.09, 1.0, 0, 0.5, 0, 5).rotateZ(-0.8).translate(0.05, 1.3, 0), '#2a2126'], [tube(0.04, 0.08, 0.8, 0, 0.4, 0, 5).rotateZ(0.9).translate(0, 1.6, 0), '#2a2126']]), 26, [0.8, 1.6]],
      [merge([[cone(0.7, 1.9, 0, 0.8, 0, 5), '#3b3036'], [cone(0.4, 1.0, 0.55, 0.4, 0.2, 5), '#4a3c42'], [ball(0.16, 0.2, 0.18, 0.6, 5), '#ff7a2c']]), 30, [0.6, 1.8]],
    ];
  return [
    [merge([[tube(0.15, 0.22, 0.9, 0, 0.45, 0, 6), '#7a5436'], [new THREE.IcosahedronGeometry(0.95, 1).translate(0, 1.7, 0), '#4f9a4a'], [new THREE.IcosahedronGeometry(0.62, 1).translate(0.45, 2.25, 0.1), '#66b057']]), 34, [0.7, 1.6]],
    [merge([[new THREE.IcosahedronGeometry(0.5, 1).scale(1.3, 0.75, 1).translate(0, 0.3, 0), '#5ca552'], [ball(0.07, 0.3, 0.6, 0.25, 5), '#ffe36b'], [ball(0.07, -0.25, 0.62, 0.2, 5), '#ff9db0']]), 40, [0.5, 1.2]],
    [merge([[new THREE.DodecahedronGeometry(0.5).scale(1.2, 0.7, 1).translate(0, 0.2, 0), '#a7aba4']]), 14, [0.5, 1.3]],
  ];
}
export const postGeometry = () => merge([[box(0.16, 0.62, 0.16, 0, 0.31, 0), '#8a6a44'], [box(0.2, 0.08, 0.2, 0, 0.64, 0), '#b18a5a']]);
export const stoneGeometry = () => merge([[new THREE.DodecahedronGeometry(0.16).scale(1.3, 0.5, 1).translate(0, 0.04, 0), '#ffffff']]);

export const figureMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, flatShading: false });
