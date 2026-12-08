// The scene: light, ground, trees and rocks. Trees and rocks are obstacles
// ({ x, z, r }) that the hero and the enemies walk around.

import * as THREE from '../lib/three/three.module.min.js';
import { WORLD_RADIUS } from './logic.js';

const SKY = '#a9cbe0';

/** A small seeded random generator, so the forest is the same every time. */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildWorld(scene) {
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 30, 62);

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
  const trunk = new THREE.MeshStandardMaterial({ color: '#6b4a2f', flatShading: true });
  const leaves = ['#3f7d3a', '#4f8f3e', '#356c35'].map((color) => new THREE.MeshStandardMaterial({ color, flatShading: true }));
  const stone = new THREE.MeshStandardMaterial({ color: '#8d8a96', flatShading: true, roughness: 0.9 });
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 1.2, 6);
  const coneGeo = new THREE.ConeGeometry(1, 1.8, 7);
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);

  const free = (x, z, r) => Math.hypot(x, z) > 7 && obstacles.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r + 1.5);

  // Scattered trees and rocks in the field.
  for (let i = 0; i < 70; i += 1) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * (WORLD_RADIUS - 3);
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const isTree = rng() < 0.65;
    const size = isTree ? 0.8 + rng() * 0.7 : 0.6 + rng() * 0.9;
    if (!free(x, z, size)) continue;
    scene.add(isTree ? tree(x, z, size, rng) : rock(x, z, size, rng));
    obstacles.push({ x, z, r: isTree ? 0.35 * size + 0.1 : 0.85 * size });
  }
  // A ring of forest around the edge.
  for (let i = 0; i < 90; i += 1) {
    const angle = (i / 90) * Math.PI * 2 + rng() * 0.05;
    const dist = WORLD_RADIUS + 1.5 + rng() * 6;
    scene.add(tree(Math.cos(angle) * dist, Math.sin(angle) * dist, 1 + rng() * 0.8, rng));
  }

  function tree(x, z, size, r) {
    const g = new THREE.Group();
    const t = new THREE.Mesh(trunkGeo, trunk);
    t.position.y = 0.6;
    g.add(t);
    const leaf = leaves[Math.floor(r() * leaves.length)];
    for (let k = 0; k < 2; k += 1) {
      const cone = new THREE.Mesh(coneGeo, leaf);
      cone.position.y = 1.5 + k * 0.85;
      cone.scale.setScalar(1 - k * 0.3);
      g.add(cone);
    }
    g.position.set(x, 0, z);
    g.scale.setScalar(size);
    g.rotation.y = r() * Math.PI;
    g.traverse((m) => (m.castShadow = true));
    return g;
  }

  function rock(x, z, size, r) {
    const m = new THREE.Mesh(rockGeo, stone);
    m.position.set(x, size * 0.35, z);
    m.scale.set(size, size * 0.7, size * (0.8 + r() * 0.4));
    m.rotation.set(r(), r() * 3, r());
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  return { sun, obstacles };
}

/** Grass with lighter and darker patches, and a dirt clearing in the middle. */
function ground(rng) {
  const size = 140;
  const geo = new THREE.PlaneGeometry(size, size, 70, 70);
  geo.rotateX(-Math.PI / 2);
  const colours = [];
  const grass = new THREE.Color('#6f9a4c');
  const light = new THREE.Color('#86ad57');
  const dirt = new THREE.Color('#a68a5b');
  const tmp = new THREE.Color();
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const patch = (Math.sin(x * 0.21) + Math.cos(z * 0.17) + Math.sin((x + z) * 0.09)) / 3;
    tmp.copy(grass).lerp(light, Math.max(0, patch) + rng() * 0.15);
    const middle = Math.hypot(x, z);
    if (middle < 6) tmp.lerp(dirt, Math.min(1, (6 - middle) / 3));
    colours.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  m.receiveShadow = true;
  return m;
}
