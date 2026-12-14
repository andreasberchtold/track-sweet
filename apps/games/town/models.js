// Pocket Town: the buildings, made from simple shapes (no model files).
//
// Every model is a set of parts in a few shared materials, with the colour of
// each part stored per vertex. So the whole town can be drawn with a handful
// of meshes: the parts of all buildings are merged per material (see
// mergeTown()). One tile is one unit; a model stands on y = 0, centred on its
// footprint, with its front towards +z.
//
// Materials: solid (walls, roofs), window (glass that lights up at night),
// glass (shiny facades), lamp (bulbs that glow at night).

import * as THREE from '../lib/three/three.module.min.js';
import { BUILDINGS } from './rules.js';

// ---- shapes ----------------------------------------------------------------------

const tmpColor = new THREE.Color();
const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();

/** Collects parts: shape(geometry, colour, { at, rot, scale, mat }). */
export class Parts {
  constructor() {
    this.byMat = { solid: [], window: [], glass: [], lamp: [] };
  }

  /** Adds a geometry (which is used up) at a place, in a colour. */
  add(geometry, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, mat = 'solid' } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    tmpEuler.set(rx, ry, rz);
    tmpQuat.setFromEuler(tmpEuler);
    tmpMatrix.compose(new THREE.Vector3(x, y, z), tmpQuat, new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(tmpMatrix);
    tmpColor.set(color);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) colors.set([tmpColor.r, tmpColor.g, tmpColor.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(key)) g.deleteAttribute(key);
    this.byMat[mat].push(g);
    return this;
  }

  /** A box standing on y (its bottom), centred on x, z. */
  box(w, h, d, color, { x = 0, y = 0, z = 0, ry = 0, mat = 'solid' } = {}) {
    return this.add(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), color, { x, y, z, ry, mat });
  }

  cyl(rTop, rBottom, h, color, { x = 0, y = 0, z = 0, seg = 8, rx = 0, rz = 0, ry = 0, mat = 'solid' } = {}) {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, seg).translate(0, h / 2, 0), color, { x, y, z, rx, ry, rz, mat });
  }

  sphere(r, color, { x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, seg = 7, mat = 'solid' } = {}) {
    return this.add(new THREE.IcosahedronGeometry(r, seg > 6 ? 1 : 0), color, { x, y, z, sx, sy, sz, mat });
  }

  /** A gable roof: ridge along x, `w` long, `d` deep, `h` high, overhanging a little. */
  gable(w, d, h, color, { x = 0, y = 0, z = 0, ry = 0, over = 0.06 } = {}) {
    const shape = new THREE.Shape([new THREE.Vector2(-d / 2 - over, 0), new THREE.Vector2(d / 2 + over, 0), new THREE.Vector2(0, h)]);
    const g = new THREE.ExtrudeGeometry(shape, { depth: w + over * 2, bevelEnabled: false }).translate(0, 0, -(w + over * 2) / 2).rotateY(Math.PI / 2);
    return this.add(g, color, { x, y, z, ry });
  }

  /** A row of windows on one face of a box (w wide, facing +z at z). */
  windows(count, floors, { w, y0, floorH, z, x = 0, ry = 0, size = [0.12, 0.14], mat = 'window', color = '#9fc3e6' }) {
    for (let f = 0; f < floors; f += 1) {
      for (let i = 0; i < count; i += 1) {
        const px = -w / 2 + (w / count) * (i + 0.5);
        const [cx, cz] = rotate(px + x, z, ry);
        this.box(size[0], size[1], 0.02, color, { x: cx, y: y0 + f * floorH, z: cz, ry, mat });
      }
    }
    return this;
  }

  /** Windows on all four sides of a block (w × d), floors high. */
  windowsAround(w, d, floors, { y0 = 0.12, floorH = 0.2, per = 2, perSide = per, size, mat, color } = {}) {
    this.windows(per, floors, { w: w * 0.8, y0, floorH, z: d / 2 + 0.01, size, mat, color });
    this.windows(per, floors, { w: w * 0.8, y0, floorH, z: d / 2 + 0.01, ry: Math.PI, size, mat, color });
    this.windows(perSide, floors, { w: d * 0.8, y0, floorH, z: w / 2 + 0.01, ry: Math.PI / 2, size, mat, color });
    this.windows(perSide, floors, { w: d * 0.8, y0, floorH, z: w / 2 + 0.01, ry: -Math.PI / 2, size, mat, color });
    return this;
  }
}

/** A point turned about y (for parts placed on a turned face). */
function rotate(x, z, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [x * c + z * s, -x * s + z * c];
}

// ---- colours ------------------------------------------------------------------------

const WALLS = ['#f3e3c3', '#f6d6c8', '#dfe8f0', '#e9efd9', '#f4ead2', '#e8d9ef', '#fbe7b2', '#d9ece9'];
const ROOFS = ['#c8553d', '#8a5a44', '#5c6b7a', '#9b4d4d', '#6f5b4b', '#3f5f73'];
const BRIGHT = ['#e76f51', '#f4a261', '#2a9d8f', '#e9c46a', '#8ab17d', '#6d8fd6', '#d4789c'];
const pick = (list, seed, k = 0) => list[(((seed * 7 + k * 13) % list.length) + list.length) % list.length];

const TRIM = '#fffaf0';
const DOOR = '#6b4632';
const CONCRETE = '#c9c6bf';
const DARK = '#4b4f58';
const GREEN = '#6fae5a';
const LEAF = '#5c9e48';
const TRUNK = '#7a5a3a';

/** A round tree (canopy of two blobs). */
function tree(p, x, z, s = 1, seed = 0) {
  p.cyl(0.03 * s, 0.045 * s, 0.22 * s, TRUNK, { x, z, seg: 5 });
  const leaf = pick(['#5c9e48', '#4f8f3f', '#6aab4f', '#7bb35a'], seed);
  p.sphere(0.17 * s, leaf, { x, y: 0.3 * s, z, seg: 7 });
  p.sphere(0.12 * s, leaf, { x: x + 0.07 * s, y: 0.4 * s, z: z - 0.03 * s, seg: 7 });
}

/** A little car (for driveways and car parks). */
function parkedCar(p, x, z, ry, color) {
  p.box(0.26, 0.07, 0.13, color, { x, y: 0.02, z, ry });
  const [cx, cz] = rotate(-0.02, 0, ry);
  p.box(0.14, 0.06, 0.11, '#dfe9f2', { x: x + cx, y: 0.09, z: z + cz, ry, mat: 'window' });
}

// ---- the buildings ----------------------------------------------------------------------

function house(p, level, seed) {
  const wall = pick(WALLS, seed);
  const roof = pick(ROOFS, seed, 1);
  if (level === 1) {
    p.box(0.62, 0.36, 0.5, wall, { z: -0.04 });
    p.gable(0.62, 0.5, 0.26, roof, { y: 0.36, z: -0.04 });
    p.box(0.1, 0.2, 0.02, DOOR, { z: 0.22 });
    p.windows(2, 1, { w: 0.5, y0: 0.13, floorH: 0, z: 0.215, size: [0.11, 0.11] });
    p.box(0.07, 0.16, 0.07, '#8d6e63', { x: 0.18, y: 0.5, z: -0.12 });
  } else if (level === 2) {
    p.box(0.7, 0.5, 0.55, wall, { z: -0.04 });
    p.gable(0.7, 0.55, 0.3, roof, { y: 0.5, z: -0.04 });
    p.box(0.22, 0.12, 0.14, roof, { x: -0.16, y: 0.58, z: 0.2 });
    p.box(0.11, 0.21, 0.02, DOOR, { x: 0.1, z: 0.245 });
    p.windows(2, 2, { w: 0.6, y0: 0.13, floorH: 0.2, z: 0.24, size: [0.1, 0.1] });
    p.box(0.08, 0.06, 0.08, '#d9d3c4', { x: 0.1, y: 0, z: 0.31 });
  } else {
    p.box(0.58, 0.56, 0.55, wall, { x: -0.08, z: -0.05 });
    p.gable(0.58, 0.55, 0.3, roof, { x: -0.08, y: 0.56, z: -0.05 });
    p.box(0.28, 0.26, 0.5, pick(WALLS, seed, 3), { x: 0.3, z: -0.03 });
    p.box(0.3, 0.04, 0.54, roof, { x: 0.3, y: 0.26, z: -0.03 });
    p.box(0.2, 0.17, 0.02, '#e9e6df', { x: 0.3, z: 0.225 });
    p.box(0.11, 0.21, 0.02, DOOR, { x: -0.02, z: 0.23 });
    p.windows(2, 2, { w: 0.5, y0: 0.13, floorH: 0.22, z: 0.225, x: -0.08, size: [0.1, 0.11] });
    parkedCar(p, 0.3, 0.38, 0, pick(BRIGHT, seed, 2));
  }
  tree(p, -0.36, 0.36, 0.7, seed);
}

function townhouses(p, level, seed) {
  const n = level === 3 ? 4 : 3;
  const floors = level + 1;
  const width = 1.84 / n;
  for (let i = 0; i < n; i += 1) {
    const x = -0.92 + width * (i + 0.5);
    const h = 0.18 * floors + 0.08 + (i % 2) * 0.05;
    const wall = pick(BRIGHT, seed + i, 1);
    p.box(width - 0.03, h, 0.56, wall, { x, z: -0.08 });
    p.gable(0.56, width - 0.03, 0.2, pick(ROOFS, seed + i), { x, y: h, z: -0.08, ry: Math.PI / 2, over: 0.02 });
    p.box(0.1, 0.19, 0.02, TRIM, { x: x - width * 0.2, z: 0.205 });
    p.windows(1, floors - 1, { w: 0.1, x: x + width * 0.15, y0: 0.08, floorH: 0.18, z: 0.205, size: [0.12, 0.12] });
    p.windows(2, 1, { w: width * 0.7, x, y0: 0.08 + (floors - 1) * 0.18, floorH: 0, z: 0.205, size: [0.08, 0.11] });
    p.box(0.08, 0.04, 0.08, CONCRETE, { x: x - width * 0.2, z: 0.25 });
  }
  p.box(1.9, 0.02, 0.18, '#8bbf6a', { z: 0.38 });
}

function apartments(p, level, seed) {
  const floors = level + 2;
  const fh = 0.22;
  const wall = pick(['#e9dcc9', '#d7dfe6', '#efe0d0', '#dfd6e8'], seed);
  const accent = pick(BRIGHT, seed, 2);
  p.box(1.5, floors * fh + 0.1, 1.2, wall, { z: -0.1 });
  p.box(1.56, 0.05, 1.26, DARK, { y: floors * fh + 0.1, z: -0.1 });
  p.windowsAround(1.5, 1.2, floors, { y0: 0.12, floorH: fh, per: 4, perSide: 3, size: [0.16, 0.13] });
  // Balconies on the front.
  for (let f = 1; f < floors; f += 1) {
    for (const x of [-0.45, 0.15]) {
      p.box(0.34, 0.02, 0.12, CONCRETE, { x: x + 0.15, y: f * fh + 0.04, z: 0.56 });
      p.box(0.34, 0.06, 0.01, accent, { x: x + 0.15, y: f * fh + 0.06, z: 0.62 });
    }
  }
  p.box(0.3, 0.24, 0.02, '#7a8a99', { y: 0, z: 0.505, mat: 'glass' });
  p.box(0.2, 0.1, 0.2, '#a7adb5', { x: 0.4, y: floors * fh + 0.15, z: -0.3 });
  p.box(0.14, 0.08, 0.14, '#a7adb5', { x: -0.4, y: floors * fh + 0.15, z: -0.4 });
  tree(p, -0.7, 0.72, 0.8, seed);
  tree(p, 0.72, 0.72, 0.7, seed + 1);
}

function tower(p, level, seed) {
  const floors = 6 + level * 3;
  const fh = 0.2;
  const tint = pick(['#7fa3c7', '#86b6b3', '#9aa7c9'], seed);
  p.box(1.6, 0.25, 1.6, CONCRETE, {});
  p.box(1.2, floors * fh, 1.2, tint, { y: 0.25, mat: 'glass' });
  for (let f = 0; f <= floors; f += 2) p.box(1.24, 0.03, 1.24, '#e6e8ea', { y: 0.25 + f * fh });
  for (const [x, z] of [
    [-0.6, -0.6],
    [0.6, -0.6],
    [-0.6, 0.6],
    [0.6, 0.6],
  ])
    p.box(0.06, floors * fh, 0.06, '#e6e8ea', { x, y: 0.25, z });
  p.windowsAround(1.2, 1.2, floors, { y0: 0.31, floorH: fh, per: 5, size: [0.16, 0.08], color: '#bcd3e6' });
  p.box(0.6, 0.25, 0.6, '#b7bcc3', { y: 0.25 + floors * fh });
  p.cyl(0.01, 0.01, 0.5, '#cfd4da', { y: 0.5 + floors * fh, seg: 4 });
  p.sphere(0.03, '#ff5a4f', { y: 1 + floors * fh, mat: 'lamp' });
}

function workshop(p, level, seed) {
  const wall = pick(['#b9a88f', '#a8b0a0', '#c2a98a'], seed);
  p.box(1.3, 0.45, 0.9, wall, { x: -0.15, z: -0.25 });
  // Saw-tooth roof.
  for (let i = 0; i < 3; i += 1) p.gable(0.9, 0.43, 0.16, '#7c8791', { x: -0.15 - 0.43 + i * 0.43, y: 0.45, z: -0.25, ry: Math.PI / 2, over: 0 });
  p.box(0.4, 0.32, 0.02, '#6f7780', { x: -0.15, z: 0.205 });
  p.windows(2, 1, { w: 1.1, x: -0.15, y0: 0.3, floorH: 0, z: 0.205, size: [0.14, 0.08] });
  // Yard: stacks of planks and crates.
  p.box(0.5, 0.02, 0.5, '#bdb39f', { x: 0.55, z: 0.45 });
  for (let i = 0; i < 3; i += 1) p.box(0.4, 0.04, 0.1, '#c7a067', { x: 0.55, y: 0.02 + i * 0.045, z: 0.35 });
  p.box(0.14, 0.14, 0.14, '#a77b4f', { x: 0.65, z: 0.6 });
  p.box(0.12, 0.12, 0.12, '#b98a5b', { x: 0.48, z: 0.62 });
  if (level >= 2) {
    p.box(0.5, 0.35, 0.7, '#a9a091', { x: 0.65, z: -0.35 });
    p.box(0.54, 0.04, 0.74, '#7c8791', { x: 0.65, y: 0.35, z: -0.35 });
  }
  if (level >= 3) {
    // A small gantry crane over the yard.
    for (const x of [0.3, 0.8]) p.box(0.04, 0.55, 0.04, '#f2b134', { x, z: 0.75 });
    p.box(0.56, 0.05, 0.05, '#f2b134', { x: 0.55, y: 0.55, z: 0.75 });
  }
  parkedCar(p, -0.6, 0.55, 0, '#e3b23c');
}

function shop(p, level, seed) {
  const wall = pick(['#f1e4d1', '#e6eef3', '#f4dede', '#e7f0de'], seed);
  const awning = pick(['#d64545', '#2a9d8f', '#f4a261', '#6d8fd6'], seed, 1);
  const h = level === 3 ? 0.62 : 0.4;
  p.box(0.72, h, 0.6, wall, { z: -0.08 });
  p.box(0.76, 0.05, 0.64, level === 3 ? DARK : '#b8b2a6', { y: h, z: -0.08 });
  p.box(0.6, 0.2, 0.02, '#cfe3ef', { y: 0.04, z: 0.225, mat: 'window' });
  // Striped awning.
  for (let i = 0; i < 5; i += 1) p.box(0.15, 0.02, 0.18, i % 2 ? '#fff6ee' : awning, { x: -0.3 + i * 0.15, y: 0.27, z: 0.3, ry: 0 });
  p.box(0.5, 0.08, 0.02, awning, { y: h - 0.12, z: 0.225 });
  if (level >= 2) {
    p.box(0.14, 0.08, 0.1, '#b98a5b', { x: -0.25, z: 0.38 });
    p.box(0.14, 0.08, 0.1, '#8bbf6a', { x: 0.25, z: 0.38 });
  }
  if (level === 3) p.windows(3, 1, { w: 0.6, y0: 0.42, floorH: 0, z: 0.225, size: [0.12, 0.1] });
}

function factory(p, level, seed) {
  const brick = pick(['#a5543b', '#9b5a46', '#8f4c3a'], seed);
  p.box(2.2, 0.6, 1.2, brick, { x: -0.2, z: -0.25 });
  for (let i = 0; i < 4; i += 1) p.gable(1.2, 0.55, 0.18, '#6f7780', { x: -1.02 + i * 0.55, y: 0.6, z: -0.25, ry: Math.PI / 2, over: 0 });
  p.windows(6, 1, { w: 2, x: -0.2, y0: 0.32, floorH: 0, z: 0.355, size: [0.18, 0.16] });
  p.box(0.5, 0.36, 0.02, '#5e646b', { x: 0.55, z: 0.355 });
  // Chimneys (smoke is added by the town).
  for (let i = 0; i < level; i += 1) p.cyl(0.08, 0.1, 1.3, '#8a4b38', { x: -0.9 + i * 0.4, z: -0.6, seg: 8 });
  for (let i = 0; i < level; i += 1) p.cyl(0.085, 0.085, 0.06, '#e8e2d8', { x: -0.9 + i * 0.4, y: 1.15, z: -0.6, seg: 8 });
  p.box(0.6, 0.02, 0.5, '#9a9a96', { x: 1.15, z: 0.25 });
  p.box(0.34, 0.2, 0.16, '#3f6fb5', { x: 1.15, z: 0.25 });
  p.box(0.12, 0.14, 0.16, '#d8dde3', { x: 1.38, z: 0.25 });
}

function supermarket(p, level, seed) {
  const front = pick(['#2a9d8f', '#e76f51', '#3d6fb5'], seed);
  p.box(2.2, 0.48, 0.95, '#ece7df', { x: 0, z: -0.45 });
  p.box(2.26, 0.06, 1.01, '#9aa0a6', { y: 0.48, z: -0.45 });
  p.box(1.4, 0.28, 0.02, '#cfe3ef', { y: 0.04, z: 0.03, mat: 'window' });
  p.box(1.6, 0.12, 0.04, front, { y: 0.34, z: 0.04 });
  p.box(0.9, 0.08, 0.02, '#ffffff', { y: 0.36, z: 0.065, mat: 'lamp' });
  // Car park.
  p.box(2.3, 0.015, 0.8, '#7b7f86', { z: 0.55 });
  for (let i = 0; i < 6; i += 1) p.box(0.02, 0.018, 0.3, '#f2f2f2', { x: -1 + i * 0.4, z: 0.5 });
  const cars = 2 + level;
  for (let i = 0; i < cars; i += 1) parkedCar(p, -0.8 + i * 0.4, 0.5, Math.PI / 2, pick(BRIGHT, seed + i, 3));
  if (level >= 2) p.box(0.6, 0.35, 0.9, '#e2ddd4', { x: 1.3, z: -0.45 });
}

function office(p, level, seed) {
  const floors = 2 + level * 2;
  const fh = 0.22;
  const tint = pick(['#6f93b8', '#7aa7a1', '#8796b8'], seed);
  p.box(1.4, 0.16, 1.4, CONCRETE, {});
  p.box(1.2, floors * fh, 1.1, tint, { y: 0.16, mat: 'glass' });
  for (let f = 1; f <= floors; f += 1) p.box(1.24, 0.025, 1.14, '#eef0f2', { y: 0.16 + f * fh - 0.02 });
  p.windowsAround(1.2, 1.1, floors, { y0: 0.21, floorH: fh, per: 6, perSide: 5, size: [0.15, 0.12], color: '#c7daea' });
  p.box(0.5, 0.14, 0.4, '#b7bcc3', { y: 0.16 + floors * fh, z: -0.2 });
  p.box(0.4, 0.2, 0.02, '#d9e6f0', { y: 0.16, z: 0.56, mat: 'window' });
  tree(p, -0.6, 0.62, 0.6, seed);
  tree(p, 0.6, 0.62, 0.6, seed + 2);
}

/** The turbine's mast; the blades are added (and turned) by the town. */
function turbine(p, level) {
  const h = 1.1 + level * 0.35;
  p.cyl(0.03, 0.06, h, '#f2f3f5', { seg: 10 });
  p.box(0.1, 0.09, 0.2, '#e8eaed', { y: h, z: -0.02 });
  p.cyl(0.2, 0.22, 0.04, '#c9c6bf', { seg: 8 });
}
export const turbineHub = (level) => ({ y: 1.1 + level * 0.35 + 0.045, z: 0.09, radius: 0.42 + level * 0.1 });

function powerplant(p, level) {
  // Cooling towers: a curved shape turned round its axis.
  const towers = level >= 2 ? 2 : 1;
  const profile = [];
  for (let i = 0; i <= 8; i += 1) {
    const t = i / 8;
    profile.push(new THREE.Vector2(0.45 - Math.sin(t * Math.PI * 0.8) * 0.17 + t * 0.03, t * 1.3));
  }
  for (let i = 0; i < towers; i += 1) p.add(new THREE.LatheGeometry(profile, 14), '#d9d6cf', { x: -0.75 + i * 0.95, z: -0.65 });
  p.box(1.2, 0.55, 0.9, '#b7b2a8', { x: 0.6, z: 0.4 });
  p.box(1.24, 0.05, 0.94, '#7c8791', { x: 0.6, y: 0.55, z: 0.4 });
  p.windows(4, 1, { w: 1, x: 0.6, y0: 0.3, floorH: 0, z: 0.855, size: [0.14, 0.12] });
  p.cyl(0.07, 0.09, 1.6 + level * 0.2, '#c4c0b8', { x: 1, z: -0.2, seg: 8 });
  for (let i = 0; i < 3; i += 1) p.cyl(0.06, 0.06, 0.04, '#d64545', { x: 1, y: 0.5 + i * 0.45, z: -0.2, seg: 8 });
  p.box(0.9, 0.02, 0.6, '#8d918f', { x: -0.6, z: 0.65 });
  for (let i = 0; i < 3; i += 1) p.box(0.05, 0.45, 0.05, '#6f7780', { x: -0.95 + i * 0.35, z: 0.8 });
}
export const coolingTowers = (level) => (level >= 2 ? [[-0.75, -0.65], [0.2, -0.65]] : [[-0.75, -0.65]]);

function watertower(p, level) {
  const h = 0.7 + level * 0.15;
  for (const [x, z] of [
    [-0.2, -0.2],
    [0.2, -0.2],
    [-0.2, 0.2],
    [0.2, 0.2],
  ])
    p.box(0.04, h, 0.04, '#8c949c', { x, z });
  p.box(0.44, 0.03, 0.03, '#8c949c', { y: h * 0.45 });
  p.box(0.03, 0.03, 0.44, '#8c949c', { y: h * 0.45 });
  const r = 0.26 + level * 0.03;
  p.cyl(r, r * 0.9, 0.34, '#7fb3d5', { y: h, seg: 12 });
  p.add(new THREE.ConeGeometry(r * 1.05, 0.16, 12).translate(0, 0.08, 0), '#5d8fb0', { y: h + 0.34 });
  p.cyl(0.02, 0.02, 0.03, '#ff5a4f', { y: h + 0.5, mat: 'lamp' });
}

function waterworks(p, level) {
  p.box(0.8, 0.4, 0.6, '#d8d2c4', { x: -0.85, z: 0.3 });
  p.box(0.84, 0.04, 0.64, '#5d8fb0', { x: -0.85, y: 0.4, z: 0.3 });
  p.windows(3, 1, { w: 0.7, x: -0.85, y0: 0.2, floorH: 0, z: 0.605, size: [0.12, 0.1] });
  const tanks = 1 + level;
  for (let i = 0; i < tanks; i += 1) {
    const x = -0.1 + (i % 2) * 0.75;
    const z = i < 2 ? -0.45 : 0.4;
    p.cyl(0.32, 0.32, 0.12, '#bfc6cc', { x, z, seg: 16 });
    p.cyl(0.29, 0.29, 0.01, '#5aa7c9', { x, y: 0.12, z, seg: 16, mat: 'glass' });
  }
  for (let i = 0; i < 3; i += 1) p.cyl(0.03, 0.03, 0.9, '#6f7780', { x: -0.45, y: 0.1, z: -0.3 + i * 0.1, rz: Math.PI / 2, seg: 6 });
}

function park(p, level, seed) {
  p.box(1.9, 0.02, 1.9, '#86c06a', {});
  // Paths in a cross.
  p.box(1.9, 0.025, 0.2, '#e3d4b5', {});
  p.box(0.2, 0.025, 1.9, '#e3d4b5', {});
  // The pond.
  p.cyl(0.3, 0.3, 0.02, '#cdb997', { x: 0.5, z: -0.5, seg: 14 });
  p.cyl(0.26, 0.26, 0.03, '#5aa7c9', { x: 0.5, z: -0.5, seg: 14, mat: 'glass' });
  const spots = [
    [-0.6, -0.6],
    [-0.45, 0.55],
    [0.6, 0.55],
    [-0.75, -0.25],
    [0.75, 0.2],
    [-0.25, -0.75],
  ];
  const trees = 3 + level;
  for (let i = 0; i < Math.min(trees, spots.length); i += 1) tree(p, spots[i][0], spots[i][1], 1.1 + ((seed + i) % 3) * 0.15, seed + i);
  // Benches.
  for (const [x, z, ry] of [
    [-0.25, 0.2, 0],
    [0.25, -0.2, Math.PI],
  ]) {
    p.box(0.26, 0.03, 0.08, '#8d6e63', { x, y: 0.07, z, ry });
    p.box(0.26, 0.08, 0.02, '#8d6e63', { x, y: 0.08, z: z + (ry ? -0.04 : 0.04), ry });
  }
  if (level >= 2) {
    // A playground: slide and swing.
    p.box(0.04, 0.2, 0.04, '#e76f51', { x: 0.45, z: 0.25 });
    p.box(0.08, 0.02, 0.3, '#f4a261', { x: 0.45, y: 0.1, z: 0.38 });
    p.box(0.3, 0.02, 0.02, '#2a9d8f', { x: 0.75, y: 0.22, z: 0.75 });
  }
  if (level >= 3) {
    // A gazebo.
    p.cyl(0.24, 0.24, 0.04, '#f3efe6', { x: -0.55, z: -0.1, seg: 8 });
    for (let i = 0; i < 6; i += 1) p.cyl(0.015, 0.015, 0.25, '#f3efe6', { x: -0.55 + Math.cos(i) * 0.2, z: -0.1 + Math.sin(i) * 0.2, seg: 4 });
    p.add(new THREE.ConeGeometry(0.3, 0.16, 8).translate(0, 0.08, 0), '#c8553d', { x: -0.55, y: 0.29, z: -0.1 });
  }
  p.box(0.02, 0.4, 0.02, '#3d3f44', { x: -0.15, z: 0.15 });
  p.sphere(0.04, '#fff3c4', { x: -0.15, y: 0.42, z: 0.15, mat: 'lamp' });
}

function school(p, level) {
  const brick = '#c9694f';
  const floors = level >= 2 ? 2 : 1;
  const h = 0.3 * floors + 0.1;
  p.box(1.6, h, 0.6, brick, { x: -0.6, z: -0.6 });
  p.box(0.6, h, 1.0, brick, { x: 0.4, z: -0.4 });
  p.box(1.66, 0.05, 0.66, '#5c6b7a', { x: -0.6, y: h, z: -0.6 });
  p.box(0.66, 0.05, 1.06, '#5c6b7a', { x: 0.4, y: h, z: -0.4 });
  p.windows(5, floors, { w: 1.4, x: -0.6, y0: 0.14, floorH: 0.3, z: -0.295, size: [0.16, 0.16] });
  p.windows(2, floors, { w: 0.9, y0: 0.14, floorH: 0.3, z: 0.11, x: 0.4, size: [0.16, 0.16] });
  p.box(0.16, 0.22, 0.02, '#f2e6c9', { x: 0.4, z: 0.105 });
  // Clock tower over the door.
  p.box(0.2, 0.25, 0.2, '#e8dcc0', { x: 0.4, y: h, z: 0 });
  p.cyl(0.06, 0.06, 0.01, '#ffffff', { x: 0.4, y: h + 0.15, z: 0.105, rx: Math.PI / 2, seg: 10 });
  p.add(new THREE.ConeGeometry(0.16, 0.18, 4).translate(0, 0.09, 0), '#5c6b7a', { x: 0.4, y: h + 0.25, z: 0, ry: Math.PI / 4 });
  // A sports field with goals.
  p.box(1.4, 0.015, 0.7, '#5aa055', { x: -0.6, z: 0.35 });
  p.box(1.2, 0.018, 0.02, '#f5f5f5', { x: -0.6, z: 0.35 });
  for (const x of [-1.28, 0.08]) p.box(0.02, 0.1, 0.22, '#f5f5f5', { x, z: 0.35 });
}

function clinic(p, level) {
  const floors = level + 1;
  const h = floors * 0.24 + 0.1;
  p.box(1.4, h, 1.0, '#f4f6f7', { z: -0.25 });
  p.box(1.44, 0.04, 1.04, '#c9d3da', { y: h, z: -0.25 });
  p.windowsAround(1.4, 1.0, floors, { y0: 0.12, floorH: 0.24, per: 4, perSide: 3, size: [0.16, 0.13] });
  // Red cross on the front and the roof.
  p.box(0.22, 0.06, 0.02, '#d64545', { y: h - 0.16, z: 0.26 });
  p.box(0.06, 0.22, 0.02, '#d64545', { y: h - 0.24, z: 0.26 });
  p.box(0.4, 0.01, 0.12, '#d64545', { y: h + 0.04, z: -0.25 });
  p.box(0.12, 0.01, 0.4, '#d64545', { y: h + 0.04, z: -0.25 });
  p.box(0.5, 0.04, 0.3, '#d9dee2', { y: 0.2, z: 0.37 });
  p.box(0.3, 0.2, 0.02, '#cfe3ef', { z: 0.255, mat: 'window' });
  // Ambulance.
  p.box(0.3, 0.13, 0.15, '#ffffff', { x: 0.5, y: 0.02, z: 0.6 });
  p.box(0.3, 0.02, 0.152, '#d64545', { x: 0.5, y: 0.08, z: 0.6 });
  p.box(0.04, 0.02, 0.06, '#3d8bfd', { x: 0.45, y: 0.15, z: 0.6, mat: 'lamp' });
}

function station(p, level, kind) {
  const police = kind === 'police';
  const wall = police ? '#dfe5ee' : '#b8473a';
  const trim = police ? '#2f4f8f' : '#f1e2c6';
  const floors = level >= 2 ? 2 : 1;
  const h = floors * 0.28 + 0.1;
  p.box(1.5, h, 0.9, wall, { z: -0.3 });
  p.box(1.54, 0.05, 0.94, trim, { y: h, z: -0.3 });
  p.box(1.5, 0.06, 0.02, trim, { y: h - 0.14, z: 0.155 });
  if (police) {
    p.windows(4, floors, { w: 1.3, y0: 0.13, floorH: 0.28, z: 0.155, size: [0.16, 0.14] });
    p.box(0.16, 0.22, 0.02, '#2f4f8f', { z: 0.155 });
    for (let i = 0; i < Math.min(level + 1, 3); i += 1) {
      p.box(0.28, 0.08, 0.14, '#f5f7fa', { x: -0.5 + i * 0.4, y: 0.02, z: 0.5 });
      p.box(0.15, 0.06, 0.12, '#1f2f55', { x: -0.5 + i * 0.4, y: 0.1, z: 0.5 });
      p.box(0.06, 0.02, 0.04, '#3d8bfd', { x: -0.53 + i * 0.4, y: 0.16, z: 0.5, mat: 'lamp' });
      p.box(0.06, 0.02, 0.04, '#ff4d4d', { x: -0.47 + i * 0.4, y: 0.16, z: 0.5, mat: 'lamp' });
    }
  } else {
    // Garage doors and fire trucks.
    for (let i = 0; i < 3; i += 1) p.box(0.34, 0.3, 0.02, '#e9e2d6', { x: -0.45 + i * 0.45, z: 0.155 });
    if (floors > 1) p.windows(4, 1, { w: 1.3, y0: 0.42, floorH: 0, z: 0.155, size: [0.16, 0.14] });
    for (let i = 0; i < Math.min(level, 2); i += 1) {
      p.box(0.4, 0.14, 0.16, '#d63a2f', { x: -0.45 + i * 0.45, y: 0.02, z: 0.45 });
      p.box(0.36, 0.02, 0.04, '#e8e2d8', { x: -0.45 + i * 0.45, y: 0.17, z: 0.45 });
    }
    p.box(0.16, 0.7, 0.16, wall, { x: 0.65, z: -0.6 });
  }
}

function townhall(p, level) {
  const stone = '#efe6d2';
  const roof = '#56708a';
  const w = level >= 2 ? 2.7 : 1.8;
  p.box(w + 0.2, 0.08, 2.1, '#d8ceb8', { z: -0.25 });
  p.box(w, 0.6, 1.6, stone, { y: 0.08, z: -0.4 });
  p.box(w + 0.06, 0.05, 1.66, '#d8ceb8', { y: 0.68, z: -0.4 });
  p.gable(w, 1.6, 0.35, roof, { y: 0.73, z: -0.4 });
  // Portico: steps, columns and a pediment.
  for (let i = 0; i < 3; i += 1) p.box(1.0 - i * 0.08, 0.03, 0.2 - i * 0.04, '#e9e1cf', { y: i * 0.03, z: 0.68 - i * 0.04 });
  for (let i = 0; i < 4; i += 1) p.cyl(0.04, 0.045, 0.58, '#fbf7ee', { x: -0.33 + i * 0.22, y: 0.08, z: 0.52, seg: 8 });
  p.box(0.9, 0.06, 0.36, stone, { y: 0.66, z: 0.5 });
  p.gable(0.36, 0.92, 0.18, stone, { y: 0.72, z: 0.5, ry: Math.PI / 2, over: 0.02 });
  p.box(0.22, 0.32, 0.02, DOOR, { y: 0.08, z: 0.405 });
  p.windows(level >= 2 ? 8 : 5, 2, { w: w - 0.2, y0: 0.22, floorH: 0.24, z: 0.405, size: [0.1, 0.14] });
  // Clock tower with a dome.
  const th = 0.5 + level * 0.15;
  p.box(0.42, th, 0.42, stone, { y: 0.73, z: -0.45 });
  p.cyl(0.11, 0.11, 0.01, '#ffffff', { y: 0.73 + th - 0.2, z: -0.235, rx: Math.PI / 2, seg: 12 });
  p.cyl(0.11, 0.11, 0.012, '#2c2c2c', { y: 0.73 + th - 0.2, z: -0.232, rx: Math.PI / 2, seg: 12 });
  p.cyl(0.1, 0.1, 0.013, '#ffffff', { y: 0.73 + th - 0.2, z: -0.229, rx: Math.PI / 2, seg: 12 });
  p.add(new THREE.SphereGeometry(0.24, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#c99a3a', { y: 0.73 + th, z: -0.45 });
  p.cyl(0.008, 0.008, 0.3, '#5b5b5b', { y: 0.97 + th, z: -0.45, seg: 4 });
  p.box(0.16, 0.1, 0.005, '#d64545', { x: 0.08, y: 1.15 + th, z: -0.45 });
  // Square in front: flower beds.
  for (const x of [-0.9, 0.9]) {
    p.box(0.3, 0.06, 0.3, '#8d8478', { x, z: 0.75 });
    for (let i = 0; i < 4; i += 1) p.sphere(0.05, pick(['#e76f51', '#f4d35e', '#d4789c', '#ffffff'], i), { x: x - 0.08 + (i % 2) * 0.16, y: 0.08, z: 0.68 + Math.floor(i / 2) * 0.14, seg: 5 });
  }
}

function flowers(p, seed) {
  p.box(0.7, 0.07, 0.7, '#8d8478', {});
  p.box(0.62, 0.075, 0.62, '#6b4f3a', {});
  for (let i = 0; i < 12; i += 1) {
    const x = -0.24 + (i % 4) * 0.16;
    const z = -0.22 + Math.floor(i / 4) * 0.22;
    p.cyl(0.006, 0.006, 0.06, '#4f8f3f', { x, y: 0.07, z, seg: 3 });
    p.sphere(0.045, pick(['#e76f51', '#f4d35e', '#d4789c', '#ffffff', '#9b5de5'], seed + i), { x, y: 0.14, z, seg: 5 });
  }
}

function fountain(p) {
  p.cyl(0.38, 0.4, 0.1, '#d8d2c4', { seg: 14 });
  p.cyl(0.33, 0.33, 0.02, '#5aa7c9', { y: 0.08, seg: 14, mat: 'glass' });
  p.cyl(0.05, 0.07, 0.3, '#d8d2c4', { seg: 8 });
  p.cyl(0.14, 0.1, 0.05, '#d8d2c4', { y: 0.3, seg: 10 });
  p.cyl(0.11, 0.11, 0.01, '#7cc3e0', { y: 0.35, seg: 10, mat: 'glass' });
}

function statue(p) {
  p.box(0.36, 0.3, 0.36, '#d8d2c4', {});
  p.box(0.42, 0.05, 0.42, '#c9c2b2', { y: 0.3 });
  const bronze = '#8c6a3f';
  p.box(0.08, 0.18, 0.07, bronze, { x: -0.04, y: 0.35 });
  p.box(0.08, 0.18, 0.07, bronze, { x: 0.05, y: 0.35 });
  p.box(0.2, 0.22, 0.1, bronze, { y: 0.53 });
  p.sphere(0.07, bronze, { y: 0.82, seg: 7 });
  p.box(0.05, 0.22, 0.05, bronze, { x: 0.13, y: 0.6, z: 0.02 });
  p.box(0.04, 0.04, 0.04, bronze, { x: 0.13, y: 0.85, z: 0.02 });
}

const MAKERS = {
  townhall: (p, l) => townhall(p, l),
  house,
  townhouses,
  apartments,
  tower,
  workshop,
  shop,
  factory,
  supermarket,
  office,
  turbine: (p, l) => turbine(p, l),
  powerplant: (p, l) => powerplant(p, l),
  watertower: (p, l) => watertower(p, l),
  waterworks: (p, l) => waterworks(p, l),
  park,
  school: (p, l) => school(p, l),
  clinic: (p, l) => clinic(p, l),
  police: (p, l) => station(p, l, 'police'),
  fire: (p, l) => station(p, l, 'fire'),
  tree: (p, l, seed) => {
    tree(p, 0, 0, 1.8, seed);
    tree(p, 0.22, 0.2, 1.1, seed + 1);
  },
  flowers: (p, l, seed) => flowers(p, seed),
  fountain: (p) => fountain(p),
  statue: (p) => statue(p),
};

/** A building site: a fenced patch, scaffolding, and a crane on big plots. */
function site(p, w, d, progress) {
  p.box(w - 0.1, 0.02, d - 0.1, '#b59b74', {});
  // Fence.
  for (const [fw, fd, x, z] of [
    [w - 0.1, 0.02, 0, d / 2 - 0.05],
    [w - 0.1, 0.02, 0, -d / 2 + 0.05],
    [0.02, d - 0.1, w / 2 - 0.05, 0],
    [0.02, d - 0.1, -w / 2 + 0.05, 0],
  ])
    p.box(fw, 0.12, fd, '#f2b134', { x, z });
  // The walls going up.
  const h = 0.1 + progress * 0.5 * Math.min(w, d);
  p.box(w * 0.6, h, d * 0.55, '#cfc8bb', {});
  // Scaffolding poles round them.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box(0.025, h + 0.15, 0.025, '#8c949c', { x: (sx * w * 0.6) / 2 + sx * 0.05, z: (sz * d * 0.55) / 2 + sz * 0.05 });
  p.box(w * 0.6 + 0.12, 0.02, 0.06, '#c7a067', { y: h * 0.6, z: (d * 0.55) / 2 + 0.05 });
  // Crane.
  if (w * d >= 4) {
    const ch = 1.2 + Math.max(w, d) * 0.3;
    p.box(0.06, ch, 0.06, '#f2b134', { x: -w / 2 + 0.25, z: -d / 2 + 0.25 });
    p.box(Math.max(w, d) * 0.8, 0.05, 0.05, '#f2b134', { x: -w / 2 + 0.25 + Math.max(w, d) * 0.3, y: ch, z: -d / 2 + 0.25 });
    p.box(0.12, 0.08, 0.1, '#5e646b', { x: -w / 2 + 0.05, y: ch - 0.04, z: -d / 2 + 0.25 });
  } else {
    p.box(0.1, 0.08, 0.1, '#c7a067', { x: w / 2 - 0.2, z: d / 2 - 0.2 });
  }
}

/**
 * The parts of a building: { solid, window, glass, lamp } geometries in the
 * building's own space (centre of the footprint, front +z).
 * progress: 0..1 for a site (level 0).
 */
export function buildingParts(b, progress = 0) {
  const p = new Parts();
  if (b.level < 1) site(p, ...BUILDINGS[b.type].size, progress); // made unturned, like the finished model
  else MAKERS[b.type](p, b.level, b.id);
  return p.byMat;
}

/** The shared materials of the town (vertex colours; windows and lamps glow at night). */
export function townMaterials() {
  return {
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }),
    window: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1, emissive: new THREE.Color('#ffcf7a'), emissiveIntensity: 0 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.35 }),
    lamp: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: new THREE.Color('#fff1c2'), emissiveIntensity: 0.15 }),
  };
}

/** Joins many geometries (with colours) into one. */
export function joinGeometries(list) {
  const count = list.reduce((n, g) => n + g.attributes.position.count, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  let at = 0;
  for (const g of list) {
    position.set(g.attributes.position.array, at * 3);
    normal.set(g.attributes.normal.array, at * 3);
    color.set(g.attributes.color.array, at * 3);
    at += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(color, 3));
  out.computeBoundingSphere();
  return out;
}

/** A car for the streets (one geometry with colours; lights glow at night). */
export function carParts(color) {
  const p = new Parts();
  p.box(0.24, 0.06, 0.12, color, { y: 0.02 });
  p.box(0.13, 0.055, 0.105, '#cfe0ee', { x: -0.015, y: 0.08, mat: 'window' });
  p.box(0.01, 0.025, 0.03, '#fff6d8', { x: 0.12, y: 0.05, z: 0.035, mat: 'lamp' });
  p.box(0.01, 0.025, 0.03, '#fff6d8', { x: 0.12, y: 0.05, z: -0.035, mat: 'lamp' });
  for (const [x, z] of [
    [0.07, 0.06],
    [-0.07, 0.06],
    [0.07, -0.06],
    [-0.07, -0.06],
  ])
    p.box(0.05, 0.035, 0.02, '#262626', { x, z });
  return p.byMat;
}

/** A street lamp. */
export function lampParts() {
  const p = new Parts();
  p.box(0.018, 0.34, 0.018, '#3d3f44', {});
  p.box(0.09, 0.015, 0.02, '#3d3f44', { x: 0.035, y: 0.33 });
  p.box(0.05, 0.02, 0.04, '#fff6d8', { x: 0.07, y: 0.315, mat: 'lamp' });
  return p.byMat;
}

/** A tree of the woods (round or pointed). */
export function woodTreeParts(seed) {
  const p = new Parts();
  if (seed % 3 === 0) {
    p.cyl(0.035, 0.05, 0.16, TRUNK, { seg: 5 });
    const g = pick(['#3f7d4a', '#356d41', '#4a8a52'], seed);
    p.add(new THREE.ConeGeometry(0.24, 0.42, 7).translate(0, 0.21, 0), g, { y: 0.12 });
    p.add(new THREE.ConeGeometry(0.18, 0.34, 7).translate(0, 0.17, 0), g, { y: 0.34 });
  } else tree(p, 0, 0, 1.4, seed);
  return p.byMat;
}
