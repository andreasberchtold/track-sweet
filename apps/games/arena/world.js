// The scene: light, ground, trees and rocks. Trees and rocks are obstacles
// ({ x, z, r }) that the hero and the enemies walk around. They are drawn as
// instanced meshes (one draw call per kind), which keeps phones fast.
// The ground gets darker towards the outer, more dangerous rings.

import * as THREE from '../lib/three/three.module.min.js';
import { SAFE_RADIUS, WORLD_RADIUS, ZONES, seeded } from './logic.js';

const SKY = '#a9cbe0';

export function buildWorld(scene) {
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 28, 58);

  scene.add(new THREE.HemisphereLight('#dceeff', '#4d5b33', 1.6));
  const sun = new THREE.DirectionalLight('#fff1d6', 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const c = sun.shadow.camera;
  c.left = c.bottom = -18;
  c.right = c.top = 18;
  c.near = 1;
  c.far = 60;
  sun.shadow.bias = -0.0008;
  scene.add(sun, sun.target);

  const rng = seeded(7);
  scene.add(ground(rng));

  const obstacles = [];
  const trees = []; // { x, z, size, turn, shade }
  const rocks = []; // { x, z, size, rx, ry, rz, sz }
  const free = (x, z, r) => Math.hypot(x, z) > SAFE_RADIUS - 1 && obstacles.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r + 1.5);

  // Scattered trees and rocks in the field; more rocks further out.
  for (let i = 0; i < 90; i += 1) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * (WORLD_RADIUS - 3);
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const isTree = rng() < (dist > ZONES[2].from ? 0.35 : 0.7);
    const size = isTree ? 0.8 + rng() * 0.7 : 0.6 + rng() * 1.0;
    if (!free(x, z, size)) continue;
    if (isTree) {
      trees.push({ x, z, size, turn: rng() * Math.PI, shade: rng() });
      obstacles.push({ x, z, r: 0.35 * size + 0.1 });
    } else {
      rocks.push({ x, z, size, rx: rng(), ry: rng() * 3, rz: rng(), sz: 0.8 + rng() * 0.4 });
      obstacles.push({ x, z, r: 0.85 * size });
    }
  }
  // A ring of forest around the edge (not obstacles: the world ends before it).
  for (let i = 0; i < 100; i += 1) {
    const angle = (i / 100) * Math.PI * 2 + rng() * 0.05;
    const dist = WORLD_RADIUS + 1.5 + rng() * 6;
    trees.push({ x: Math.cos(angle) * dist, z: Math.sin(angle) * dist, size: 1 + rng() * 0.8, turn: rng() * Math.PI, shade: rng() });
  }

  scene.add(...forest(trees), stones(rocks));
  return { sun, obstacles };
}

function forest(trees) {
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.18, 0.26, 1.2, 6).translate(0, 0.6, 0),
    new THREE.MeshStandardMaterial({ color: '#6b4a2f', flatShading: true }),
    trees.length,
  );
  const cones = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1.8, 7),
    new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true }),
    trees.length * 2,
  );
  const shades = ['#3f7d3a', '#4f8f3e', '#356c35'].map((c) => new THREE.Color(c));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  trees.forEach((t, i) => {
    q.setFromAxisAngle(up, t.turn);
    m.compose(new THREE.Vector3(t.x, 0, t.z), q, new THREE.Vector3(t.size, t.size, t.size));
    trunks.setMatrixAt(i, m);
    const colour = shades[Math.floor(t.shade * shades.length)];
    for (let k = 0; k < 2; k += 1) {
      const s = t.size * (1 - k * 0.3);
      m.compose(new THREE.Vector3(t.x, (1.5 + k * 0.85) * t.size, t.z), q, new THREE.Vector3(s, s, s));
      cones.setMatrixAt(i * 2 + k, m);
      cones.setColorAt(i * 2 + k, colour);
    }
  });
  trunks.castShadow = cones.castShadow = true;
  return [trunks, cones];
}

function stones(rocks) {
  const mesh = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: '#8d8a96', flatShading: true, roughness: 0.9 }),
    Math.max(1, rocks.length),
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  rocks.forEach((r, i) => {
    q.setFromEuler(new THREE.Euler(r.rx, r.ry, r.rz));
    m.compose(new THREE.Vector3(r.x, r.size * 0.35, r.z), q, new THREE.Vector3(r.size, r.size * 0.7, r.size * r.sz));
    mesh.setMatrixAt(i, m);
  });
  mesh.count = rocks.length;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Grass with lighter and darker patches, a dirt clearing, darker rings outwards. */
function ground(rng) {
  const size = 140;
  const geo = new THREE.PlaneGeometry(size, size, 80, 80);
  geo.rotateX(-Math.PI / 2);
  const colours = [];
  const grass = new THREE.Color('#6f9a4c');
  const light = new THREE.Color('#86ad57');
  const deep = new THREE.Color('#4f7a3c');
  const dusk = new THREE.Color('#6b6e4c');
  const dirt = new THREE.Color('#a68a5b');
  const tmp = new THREE.Color();
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const patch = (Math.sin(x * 0.21) + Math.cos(z * 0.17) + Math.sin((x + z) * 0.09)) / 3;
    tmp.copy(grass).lerp(light, Math.max(0, patch) * 0.8 + rng() * 0.12);
    tmp.lerp(deep, smooth(ZONES[1].from - 3, ZONES[1].from + 3, r) * 0.6);
    tmp.lerp(dusk, smooth(ZONES[2].from - 3, ZONES[2].from + 3, r) * 0.7);
    if (r < SAFE_RADIUS) tmp.lerp(dirt, Math.min(1, (SAFE_RADIUS - r) / 3));
    colours.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  m.receiveShadow = true;
  return m;
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
