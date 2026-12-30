// Building blocks shared by the worlds: light and sky, the ground, instanced
// decorations (one draw call per kind of thing), particles (snow, embers,
// fireflies), portal gates, the boss arena and the merchant's stall.

import * as THREE from '../../lib/three/three.module.min.js';
import { SAFE_RADIUS, WORLD_RADIUS, circleEdge, seeded } from '../logic.js';
import { edgeOf } from '../layout.js';
import { texture, wind } from './textures.js';

export { THREE, seeded, SAFE_RADIUS, WORLD_RADIUS, texture };

// The outline of the world being built (worlds are built one at a time):
// the ground rises behind it, decorations stay inside, the edge wall follows it.
let edgeAt = circleEdge(64);
/** Call first in a world's build(): everything after follows its outline. */
export function useLayout(layout) {
  edgeAt = edgeOf(layout);
}

export const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...extra });

/**
 * Makes plants sway in the wind: the higher a vertex, the further it moves,
 * each plant a little out of step with its neighbours.
 */
export function sway(material, strength = 0.12) {
  material.customProgramCacheKey = () => `sway${strength}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = `uniform float uWind;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 plantAt = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
      #else
        vec2 plantAt = vec2(0.0);
      #endif
      float bend = max(0.0, position.y) * ${strength.toFixed(3)};
      transformed.x += sin(uWind * 1.7 + plantAt.x * 0.35 + plantAt.y * 0.2) * bend;
      transformed.z += cos(uWind * 1.3 + plantAt.y * 0.3) * bend * 0.6;`,
    );
  };
  return material;
}

/** A material with a drawn texture (textures.js) for detail and a little relief. */
export function textured(color, kind, repeat = 1, extra = {}) {
  const map = texture(kind, repeat);
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, map, ...extra });
}
export const glow = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });

export function mesh(geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/**
 * Sky, fog and light. options: { sky, fog: [near, far], hemi: [sky, ground,
 * intensity], sun: [colour, intensity], sunDir: [x, y, z] }.
 */
export function setupScene(scene, o) {
  scene.background = new THREE.Color(o.sky);
  scene.fog = new THREE.Fog(o.fogColor ?? o.sky, o.fog[0], o.fog[1]);
  scene.add(new THREE.HemisphereLight(o.hemi[0], o.hemi[1], o.hemi[2]));
  const sun = new THREE.DirectionalLight(o.sun[0], o.sun[1]);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  const c = sun.shadow.camera;
  c.left = c.bottom = -26; // covers what a zoomed-out camera sees
  c.right = c.top = 26;
  c.near = 1;
  c.far = 60;
  sun.shadow.bias = -0.0008;
  sun.userData.offset = new THREE.Vector3(...(o.sunDir ?? [12, 22, 8]));
  scene.add(sun, sun.target);
  return sun;
}

/**
 * The ground: flat where you can walk, rising into hills beyond the edge of
 * the world. colourAt(x, z, r, rng) returns a THREE.Color for each point.
 */
export function ground(scene, rng, colourAt, { hills = 1, roughness = 1, detail = null } = {}) {
  const size = 190;
  const geo = new THREE.PlaneGeometry(size, size, 110, 110);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colours = [];
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const beyond = r - edgeAt(Math.atan2(z, x)) - 3;
    if (beyond > 0) {
      const rise = beyond ** 1.25 * 0.35 * hills;
      pos.setY(i, rise * (0.7 + 0.3 * Math.sin(x * 0.3) * Math.cos(z * 0.27)));
    }
    const c = colourAt(x, z, r, rng);
    const lift = detail ? 1.12 : 1; // the detail texture darkens a little
    colours.push(c.r * lift, c.g * lift, c.b * lift);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geo.computeVertexNormals();
  // The detail texture repeats about every 5 m.
  const map = detail ? texture(detail, size / 5) : null;
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness, flatShading: true, map }));
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

/** Patches for ground colours: a smooth value between -1 and 1. */
export const patch = (x, z, scale = 1) => (Math.sin(x * 0.21 * scale) + Math.cos(z * 0.17 * scale) + Math.sin((x + z) * 0.09 * scale)) / 3;

export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Places for things in the walkable world, not too close to each other, to
 * the clearing or to `avoid` spots. Adds an obstacle for each one with an
 * `r` (walls you walk around). Returns [{ x, z, size, turn, shade, ... }].
 */
export function scatter(rng, count, { obstacles, avoid = [], minR = SAFE_RADIUS - 1, maxR = WORLD_RADIUS - 2, size = [0.8, 1.5], radius = 0.4, spacing = 1.5, solid = true }) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const angle = rng() * Math.PI * 2;
    const dist = minR + Math.sqrt(rng()) * (maxR - minR);
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const s = size[0] + rng() * (size[1] - size[0]);
    const r = radius * s;
    if (dist > edgeAt(angle) - (WORLD_RADIUS - maxR)) continue; // beyond the world's edge
    if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r + r)) continue;
    if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + spacing)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < r + spacing)) continue;
    out.push({ x, z, size: s, turn: rng() * Math.PI * 2, shade: rng(), tilt: rng() });
    if (solid) obstacles.push({ x, z, r });
  }
  return out;
}

/**
 * A ring of things just outside the world's edge (forest, dunes, cliffs).
 * `clear` leaves a gap: an item whose base (size × spread) comes within
 * `gap` of the spot is left out. Mountains and cliffs keep clear of the
 * gate this way, which would otherwise hide it from the camera.
 */
export function edgeRing(rng, count, from = 1.5, depth = 7, size = [1, 1.8], { clear = null, spread = 1, gap = 10 } = {}) {
  const items = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + rng() * 0.05;
    const dist = edgeAt(angle) + from + rng() * depth;
    return { x: Math.cos(angle) * dist, z: Math.sin(angle) * dist, size: size[0] + rng() * (size[1] - size[0]), turn: rng() * Math.PI * 2, shade: rng(), tilt: rng() };
  });
  return clear ? items.filter((it) => Math.hypot(it.x - clear.x, it.z - clear.z) >= it.size * spread + gap) : items;
}

/**
 * One instanced mesh for many copies of a shape. place(item, matrix-helpers)
 * returns { y, scale: [x,y,z], rot: [x,y,z], colour? } for each item.
 */
export function instanced(scene, geometry, material, items, place, { shadow = true, receive = false } = {}) {
  if (!items.length) return null;
  const m = new THREE.InstancedMesh(geometry, material, items.length);
  const matrix = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  items.forEach((item, i) => {
    const o = place(item);
    e.set(...(o.rot ?? [0, item.turn ?? 0, 0]));
    q.setFromEuler(e);
    p.set(o.x ?? item.x, o.y ?? 0, o.z ?? item.z);
    s.set(...(o.scale ?? [item.size, item.size, item.size]));
    matrix.compose(p, q, s);
    m.setMatrixAt(i, matrix);
    if (o.colour) m.setColorAt(i, o.colour);
  });
  m.castShadow = shadow;
  m.receiveShadow = receive;
  scene.add(m);
  return m;
}

/** Pine trees: one instanced mesh for the trunks, one for the two layers of needles. */
export function pines(scene, trees, shades = ['#3f7d3a', '#4f8f3e', '#356c35'], snow = null) {
  instanced(scene, new THREE.CylinderGeometry(0.18, 0.26, 1.2, 6).translate(0, 0.6, 0), textured('#6b4a2f', 'bark', [2, 1]), trees, () => ({}));
  const colours = shades.map((c) => new THREE.Color(c));
  const layers = trees.flatMap((t) => [0, 1].map((k) => ({ ...t, k })));
  instanced(scene, new THREE.ConeGeometry(1, 1.8, 7), sway(textured('#ffffff', 'leaves', [3, 2]), 0.05), layers, (l) => {
    const s = l.size * (1 - l.k * 0.3);
    return { y: (1.5 + l.k * 0.85) * l.size, scale: [s, s, s], colour: colours[Math.floor(l.shade * colours.length)] };
  });
  if (snow) {
    instanced(scene, new THREE.ConeGeometry(0.62, 0.7, 7), mat(snow), trees, (t) => ({ y: 2.95 * t.size, scale: [t.size, t.size, t.size] }), { shadow: false });
  }
}

/**
 * A pool of light on the ground (a soft additive disc): looks like a lamp
 * shining down, without the cost of a real light on every surface.
 */
export function glowPool(scene, x, z, colour, radius = 6, strength = 0.55) {
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: colour, map: dotTexture(), transparent: true, opacity: strength, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  pool.position.set(x, 0.06, z);
  scene.add(pool);
  return pool;
}

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  return t;
}

/**
 * Particles in a box that moves with the hero (snow falling, embers rising,
 * fireflies drifting). One draw call. Returns { update(dt, x, z) }.
 */
export function particles(scene, { count = 300, colour = '#ffffff', size = 0.2, area = 36, height = 14, fall = -1.5, drift = 0.4, opacity = 0.85, additive = false }) {
  const rng = seeded(99);
  const positions = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (rng() - 0.5) * area;
    positions[i * 3 + 1] = rng() * height;
    positions[i * 3 + 2] = (rng() - 0.5) * area;
    phase[i] = rng() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: colour,
    size,
    map: dotTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  scene.add(points);
  let t = 0;
  return {
    update(dt, cx, cz) {
      t += dt;
      points.position.set(cx, 0, cz);
      for (let i = 0; i < count; i += 1) {
        let y = positions[i * 3 + 1] + fall * dt;
        if (y < 0) y += height;
        if (y > height) y -= height;
        positions[i * 3 + 1] = y;
        positions[i * 3] += Math.sin(t * 0.7 + phase[i]) * drift * dt;
        positions[i * 3 + 2] += Math.cos(t * 0.6 + phase[i]) * drift * dt;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

// ---- portal gates -------------------------------------------------------------------

function swirlTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0.05)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(64, 64, 64, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.lineWidth = 5;
  for (let arm = 0; arm < 4; arm += 1) {
    g.beginPath();
    for (let k = 0; k < 40; k += 1) {
      const a = arm * (Math.PI / 2) + k * 0.12;
      const r = 6 + k * 1.4;
      const x = 64 + Math.cos(a) * r;
      const y = 64 + Math.sin(a) * r;
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  return new THREE.CanvasTexture(c);
}

/** A text sign that always faces the camera: a title and a smaller line. */
export function textSign(title, line, colour = '#ffffff', width = 3.6) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true }));
  sprite.scale.set(width, width / 4, 1);
  function draw(t, l, col = colour) {
    const g = c.getContext('2d');
    g.clearRect(0, 0, 512, 128);
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.font = '800 46px system-ui, sans-serif';
    g.lineWidth = 9;
    g.strokeStyle = 'rgba(20, 16, 34, 0.85)';
    g.strokeText(t, 256, 54);
    g.fillStyle = col;
    g.fillText(t, 256, 54);
    if (l) {
      g.font = '700 30px system-ui, sans-serif';
      g.lineWidth = 7;
      g.strokeText(l, 256, 102);
      g.fillStyle = '#ece9f7';
      g.fillText(l, 256, 102);
    }
    texture.needsUpdate = true;
  }
  draw(title, line);
  return { sprite, draw };
}

/**
 * A stone gate with a swirling portal. Open gates glow in the destination's
 * colour; sealed ones are filled with dark stone. Returns { group, update(dt),
 * setOpen(open, line), obstacles, sign }.
 */
export function portalGate({ x, z, facing = 0, colour, stone = '#8d8a96', title, line, open }) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = facing;
  const rock = mat(stone, { roughness: 0.95 });
  const pillarGeo = new THREE.BoxGeometry(0.6, 3.2, 0.7);
  group.add(mesh(pillarGeo, rock, -1.35, 1.6, 0), mesh(pillarGeo, rock, 1.35, 1.6, 0));
  group.add(mesh(new THREE.BoxGeometry(3.5, 0.5, 0.8), rock, 0, 3.35, 0));
  group.add(mesh(new THREE.BoxGeometry(0.9, 0.35, 0.9), rock, -1.35, 0.17, 0), mesh(new THREE.BoxGeometry(0.9, 0.35, 0.9), rock, 1.35, 0.17, 0));

  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.08, 40),
    new THREE.MeshBasicMaterial({ color: colour, map: swirlTexture(), transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  disc.position.y = 1.55;
  disc.scale.y = 1.35;
  const sealed = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.9, 0.25), mat('#3a3644', { roughness: 1 }));
  sealed.position.y = 1.5;
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.7, 32),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  group.add(disc, sealed, halo);

  const sign = textSign(title, line, colour);
  sign.sprite.position.set(x, 4.35, z);

  // The two pillars, in world coordinates.
  const cos = Math.cos(facing);
  const sin = Math.sin(facing);
  const obstacles = [-1.35, 1.35].map((px) => ({ x: x + px * cos, z: z - px * sin, r: 0.5 }));

  let t = 0;
  function setOpen(isOpen, newLine) {
    disc.visible = halo.visible = isOpen;
    sealed.visible = !isOpen;
    sign.draw(title, newLine, isOpen ? colour : '#b9b4c9');
  }
  setOpen(open, line);
  return {
    group,
    sign,
    obstacles,
    setOpen,
    get open() {
      return disc.visible;
    },
    update(dt) {
      t += dt;
      disc.rotation.z -= dt * 1.6;
      disc.material.opacity = 0.8 + Math.sin(t * 3) * 0.15;
      halo.material.opacity = 0.25 + Math.sin(t * 2) * 0.1;
    },
  };
}

/**
 * Standing stones around a boss's home, open towards the middle of the world
 * (the way in) and outwards (to the gate), with two fire bowls at the way in.
 * Returns obstacles.
 */
export function bossArena(scene, { x, z, angle }, { stone = '#7d7a86', flame = '#ffb347' } = {}, radius = 8) {
  const obstacles = [];
  const rock = mat(stone, { roughness: 0.95 });
  const geo = new THREE.BoxGeometry(0.9, 2.6, 0.6);
  const n = 18;
  for (let i = 0; i < n; i += 1) {
    const a = angle + (i / n) * Math.PI * 2 + Math.PI / n;
    const d = Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle)));
    if (d < 0.22 || d > Math.PI - 0.22) continue; // the two openings
    const sx = x + Math.cos(a) * (radius + 0.6);
    const sz = z + Math.sin(a) * (radius + 0.6);
    const m = mesh(geo, rock, sx, 1.2, sz);
    m.rotation.y = -a;
    m.rotation.z = (i % 3) * 0.06 - 0.06;
    m.receiveShadow = true;
    scene.add(m);
    obstacles.push({ x: sx, z: sz, r: 0.55 });
  }
  const bowlGeo = new THREE.CylinderGeometry(0.45, 0.3, 0.5, 8);
  const fireGeo = new THREE.ConeGeometry(0.32, 0.8, 6);
  const fire = glow(flame);
  for (const side of [-1, 1]) {
    const a = angle + Math.PI + side * 0.3; // either side of the way in
    const bx = x + Math.cos(a) * (radius + 1.4);
    const bz = z + Math.sin(a) * (radius + 1.4);
    scene.add(mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.1, 6), rock, bx, 0.55, bz), mesh(bowlGeo, rock, bx, 1.3, bz), mesh(fireGeo, fire, bx, 1.85, bz));
    obstacles.push({ x: bx, z: bz, r: 0.45 });
  }
  return obstacles;
}

/**
 * The natural features of a world's layout (layout.js): cliff ridges, the
 * boss's plateau, big rocks, the river with its bridge and the lake. Drawn
 * instanced, a few draw calls for everything. theme per world:
 * { cliff, cap (moss or snow on top, or null), shape: 'rock' | 'mesa' | 'spire',
 *   river: { colour, shore, glow? }, lake: { colour, shore, glow? }, bridge }.
 * Returns { obstacles, liquids: [materials] } (a world can animate them).
 */
export function buildTerrain(scene, layout, theme, rng) {
  const cliffs = [...layout.ridges.flat(), ...layout.plateau, ...layout.rocks].map((w) => ({
    x: w.x,
    z: w.z,
    r: w.r,
    h: w.h,
    rock: w.kind === 'rock',
    turn: rng() * Math.PI * 2,
    shade: rng(),
    tilt: rng(),
  }));
  if (theme.edge !== false) cliffs.push(...edgeWall(rng, theme.shape === 'spire'));
  // Nothing tall between the camera (it looks from the south, +z) and the
  // gate behind the boss: where the gate is on the near side of the world
  // (the volcano's), the plateau's back wall would hide it. Only the drawing
  // is lower; the walls still block.
  const gate = layout.gate;
  if (gate && Math.sin(gate.angle) > 0.5) {
    for (const c of cliffs) {
      const dz = c.z - gate.z;
      if (dz > 0.3 && dz < 14 && Math.abs(c.x - gate.x) < 3.5 + dz * 0.5) c.h = Math.min(c.h, 0.5 + dz * 0.45);
    }
  }
  const stone = textured(theme.cliff, 'stone', [2, 2], theme.shape === 'spire' ? { roughness: 0.45, metalness: 0.15 } : {});
  if (theme.shape === 'spire') {
    // Jagged black rock: a big cone and a smaller one leaning beside it.
    instanced(scene, new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0), stone, cliffs, (c) => ({
      scale: [c.r * 1.15, c.h * 1.5, c.r * 1.15],
      rot: [(c.shade - 0.5) * 0.15, c.turn, (c.tilt - 0.5) * 0.15],
    }));
    instanced(scene, new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0), stone, cliffs, (c) => ({
      x: c.x + Math.cos(c.turn) * c.r * 0.6,
      z: c.z + Math.sin(c.turn) * c.r * 0.6,
      scale: [c.r * 0.7, c.h * 0.9, c.r * 0.7],
      rot: [0.25, c.turn, 0.2],
    }));
  } else {
    // Rock faces: a tall chunk, a lower one beside it, a cap of moss, snow or
    // paler stone on top, and boulders at the foot.
    const sides = theme.shape === 'mesa' ? 6 : 7;
    instanced(scene, new THREE.CylinderGeometry(0.82, 1.08, 1, sides).translate(0, 0.5, 0), stone, cliffs, (c) => ({
      scale: [c.r * 1.12, c.h, c.r * 1.12],
      rot: [(c.shade - 0.5) * 0.08, c.turn, (c.tilt - 0.5) * 0.08],
    }));
    instanced(scene, new THREE.CylinderGeometry(0.8, 1.05, 1, sides).translate(0, 0.5, 0), stone, cliffs, (c) => ({
      x: c.x + Math.cos(c.turn) * c.r * 0.55,
      z: c.z + Math.sin(c.turn) * c.r * 0.55,
      scale: [c.r * 0.8, c.h * (0.55 + c.tilt * 0.25), c.r * 0.8],
      rot: [0, c.turn + 1, 0],
    }));
    if (theme.cap) {
      const capGeo = theme.shape === 'mesa' ? new THREE.CylinderGeometry(0.86, 0.86, 1, sides) : new THREE.DodecahedronGeometry(1, 0);
      instanced(scene, capGeo, mat(theme.cap), cliffs, (c) => ({
        y: c.h + (theme.shape === 'mesa' ? 0 : 0.02),
        scale: theme.shape === 'mesa' ? [c.r * 1.0, 0.35, c.r * 1.0] : [c.r * 0.98, 0.32, c.r * 0.98],
        rot: [0, c.turn, 0],
      }), { shadow: false });
    }
    if (theme.shape === 'mesa') {
      // A darker band of rock halfway up: layers of sandstone.
      instanced(scene, new THREE.CylinderGeometry(0.95, 0.95, 1, sides), mat(theme.band ?? theme.cliff), cliffs, (c) => ({ y: c.h * 0.45, scale: [c.r * 1.08, 0.4, c.r * 1.08], rot: [0, c.turn, 0] }), { shadow: false });
    }
  }
  const boulders = cliffs.filter((c, i) => i % 2 === 0);
  instanced(scene, new THREE.DodecahedronGeometry(1, 0), stone, boulders, (c) => ({
    x: c.x + Math.cos(c.turn + 2.4) * (c.r + 0.3),
    z: c.z + Math.sin(c.turn + 2.4) * (c.r + 0.3),
    y: 0.25,
    scale: [0.55 + c.shade * 0.3, 0.45, 0.6],
    rot: [c.tilt, c.turn, 0],
  }), { receive: true });

  // Water (or lava, or a chasm): overlapping discs on a wider bank.
  const liquids = [];
  // lift: the lake sits a hair above the river, so where they meet the two
  // surfaces (and their banks) do not flicker through each other.
  const pond = (pieces, look, lift = 0) => {
    if (!pieces.length) return;
    // Flowing: the pattern drifts (lava slowly, water faster); a canyon stays still.
    const still = (look.rough ?? 0) >= 1;
    const tex = texture(look.glow ? 'lava' : 'water', 1, still ? null : look.glow ? [0.01, 0.015] : [0.03, 0.05]);
    const liquid = look.glow
      ? new THREE.MeshStandardMaterial({ color: '#ffffff', map: tex, emissive: look.colour, emissiveMap: tex, emissiveIntensity: 1.1, roughness: 0.6 })
      : new THREE.MeshStandardMaterial({ color: look.colour, map: still ? texture('stone', 1) : tex, roughness: look.rough ?? 0.15, metalness: 0.1 });
    liquids.push(liquid);
    // One mesh of overlapping discs, its pattern laid out in world space (every
    // 6 m), so it runs on seamlessly from disc to disc.
    const discs = pieces.map((p) => new THREE.CircleGeometry(p.r * 1.3, 24).rotateX(-Math.PI / 2).translate(p.x, 0.05 + lift, p.z).toNonIndexed());
    const count = discs.reduce((n, g) => n + g.attributes.position.count, 0);
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    let at = 0;
    for (const g of discs) {
      const pa = g.attributes.position.array;
      position.set(pa, at * 3);
      normal.set(g.attributes.normal.array, at * 3);
      for (let i = 0; i < g.attributes.position.count; i += 1) {
        uv[(at + i) * 2] = pa[i * 3] / 7;
        uv[(at + i) * 2 + 1] = pa[i * 3 + 2] / 7;
      }
      at += g.attributes.position.count;
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const water = new THREE.Mesh(geo, liquid);
    water.receiveShadow = !look.glow;
    scene.add(water);
    const disc = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
    instanced(scene, disc, mat(look.shore), pieces, (p) => ({ y: 0.025 + lift / 2, scale: [p.r * 1.3 + 0.9, 1, p.r * 1.3 + 0.9], rot: [0, 0, 0] }), { shadow: false, receive: true });
  };
  pond(layout.river.pieces, theme.river);
  pond(layout.lake, theme.lake ?? theme.river, 0.03);
  // Stones along the banks.
  const water = [...layout.river.pieces, ...layout.lake];
  const bank = layout.river.pieces
    .filter((p, i) => i % 3 === 1 && !p.bridge && Math.hypot(p.x, p.z) < edgeAt(Math.atan2(p.z, p.x)))
    .map((p) => ({ x: p.x + Math.cos(p.x * 3) * (p.r * 1.3 + 0.5), z: p.z + Math.sin(p.x * 3) * (p.r * 1.3 + 0.5), seed: p }))
    .filter((b) => water.every((w) => Math.hypot(w.x - b.x, w.z - b.z) > w.r * 1.3 + 0.2)); // on the bank, never out in the water
  instanced(scene, new THREE.DodecahedronGeometry(1, 0), stone, bank, ({ seed: p }) => ({
    y: 0.15,
    scale: [0.5, 0.35, 0.45],
    rot: [p.z, p.x, 0],
  }), { shadow: false });

  // The bridge: planks across, two rails.
  const b = layout.river.bridge;
  if (b) {
    const wood = mat(theme.bridge ?? '#7a5233');
    const bridge = new THREE.Group();
    bridge.position.set(b.x, 0, b.z);
    bridge.rotation.y = b.angle; // local z runs along the river, x across it
    for (let i = 0; i < 9; i += 1) {
      const plank = mesh(new THREE.BoxGeometry(7.2, 0.14, 0.44), wood, 0, 0.12 + Math.sin((i / 8) * Math.PI) * 0.05, -1.95 + i * 0.49);
      plank.rotation.y = (i % 3) * 0.015 - 0.015;
      plank.receiveShadow = true;
      bridge.add(plank);
    }
    for (const z of [-2.15, 2.15]) {
      bridge.add(mesh(new THREE.BoxGeometry(7.2, 0.1, 0.12), wood, 0, 0.85, z));
      for (const x of [-3.4, -1.1, 1.1, 3.4]) bridge.add(mesh(new THREE.BoxGeometry(0.16, 0.85, 0.16), wood, x, 0.45, z));
    }
    scene.add(bridge);
  }

  return { obstacles: layout.walls.filter((w) => w.kind !== 'landmark').map((w) => ({ x: w.x, z: w.z, r: w.r })), liquids };
}

/**
 * The edge of the world: an unbroken wall of the world's rock right where
 * the hero stops, so the way is visibly blocked. Tall on the far side, low on
 * the side towards the camera (it looks from the south), so it never hides
 * the hero.
 */
function edgeWall(rng, spiky) {
  const pieces = [];
  let lump = rng() * 10;
  for (let a = 0; a < Math.PI * 2; a += 1.45 / edgeAt(a)) {
    const r = 1.3 + rng() * 0.45;
    const dist = edgeAt(a) + r * 0.72; // the rock face is where the hero stops
    const far = (1 - Math.sin(a)) / 2; // 1 opposite the camera, 0 next to it
    lump += 0.35;
    const wobble = (Math.sin(lump) + Math.sin(lump * 2.7) * 0.5) * 0.6;
    const h = Math.max(1, 1.2 + far * far * (spiky ? 3.2 : 4.2) + wobble + rng() * 0.8);
    pieces.push({ x: Math.cos(a) * dist, z: Math.sin(a) * dist, r, h, rock: false, turn: rng() * Math.PI * 2, shade: rng(), tilt: rng() });
  }
  return pieces;
}

/** Places decorations keep free: the passes, the chests, the boss's plateau, the gate and the landmark. */
export function decorAvoid(layout) {
  return [
    ...layout.passes.map((p) => ({ x: p.x, z: p.z, r: p.r + 0.5 })),
    ...layout.chests.map((c) => ({ x: c.x, z: c.z, r: 2.5 })),
    { x: layout.boss.x, z: layout.boss.z, r: 15.5 }, // the plateau (its cliffs are at 17)
    { x: layout.gate.x, z: layout.gate.z, r: 4 },
    ...(layout.landmark ? [{ x: layout.landmark.x, z: layout.landmark.z, r: layout.landmark.r + 3 }] : []),
  ];
}

/** The merchant's stall in the forest clearing: awning, counter, wares and the merchant. */
export function merchantStall({ x, z }) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = Math.atan2(x, z); // the counter faces the middle of the clearing
  const wood = mat('#7a5233');
  const postGeo = new THREE.CylinderGeometry(0.07, 0.08, 2.4, 6);
  for (const [px, pz] of [
    [-1.4, -0.6],
    [1.4, -0.6],
    [-1.4, 0.6],
    [1.4, 0.6],
  ])
    group.add(mesh(postGeo, wood, px, 1.2, pz));
  const stripes = ['#c8553d', '#f0e2b6'];
  for (let i = 0; i < 6; i += 1) {
    const s = mesh(new THREE.BoxGeometry(0.5, 0.06, 1.6), mat(stripes[i % 2]), -1.25 + i * 0.5, 2.45, 0);
    s.rotation.x = -0.18;
    group.add(s);
  }
  group.add(mesh(new THREE.BoxGeometry(2.6, 0.9, 0.7), wood, 0, 0.45, -0.75));
  const wares = ['#5aa9ff', '#c08bff', '#f2c14e', '#7fcf5a'];
  wares.forEach((c, i) => group.add(mesh(new THREE.IcosahedronGeometry(0.13, 0), glow(c), -0.9 + i * 0.6, 1.03, -0.75)));
  // The merchant: a round figure in a purple robe with a hood.
  const robe = mat('#5b3f8c');
  group.add(mesh(new THREE.ConeGeometry(0.45, 1.3, 8), robe, 0, 0.65, 0.2));
  group.add(mesh(new THREE.IcosahedronGeometry(0.26, 1), mat('#f0c49c'), 0, 1.45, 0.2));
  const hood = mesh(new THREE.SphereGeometry(0.31, 10, 8, 0, Math.PI * 2, 0, Math.PI / 1.8), robe, 0, 1.5, 0.17);
  group.add(hood);
  const sign = textSign('Merchant', 'Gear and new looks', '#f2c14e', 3);
  sign.sprite.position.set(x, 3.3, z);
  return { group, sign, obstacles: [{ x, z, r: 1.6 }] };
}
