// Pocket Town: the 3D view. The land (grass, water, woods), the roads with
// their lamps, the buildings (merged per material, see models.js), little
// cars driving around, smoke and turbines, and the sky and light following
// the real time of day.
//
// The view only draws: it is told what the town looks like (setTown) and
// reports where a tap landed (tileAt). One tile is one unit; tile (x, z)
// covers x..x+1, z..z+1.

import * as THREE from '../lib/three/three.module.min.js';
import { texture, tick as tickTextures, resetMoving } from '../arena/worlds/textures.js';
import { BUILDINGS, MAP, PLOT, PLOTS, connectivity, neighbours, plotOf, seeded } from './rules.js';
import { buildingParts, carParts, coolingTowers, joinGeometries, lampParts, townMaterials, turbineHub, woodTreeParts } from './models.js';

const PITCH = 0.92; // how steeply the camera looks down
const MIN_DIST = 7;
const MAX_DIST = 46;

// ---- sky and time of day ------------------------------------------------------------

const KEYS = [
  // hour, sky top, sky horizon, sun colour, sun strength, ambient strength
  [0, '#0b1230', '#1d2a55', '#7f95d6', 0.15, 0.35],
  [5, '#141c45', '#38416f', '#8fa0d8', 0.15, 0.38],
  [6.5, '#5d7fc4', '#f6b48a', '#ffb07a', 0.9, 0.55],
  [8.5, '#62a8ef', '#cfe6fb', '#fff1dc', 2.2, 0.85],
  [12, '#4f9ff0', '#d4ebfd', '#fffaf0', 2.6, 0.95],
  [16.5, '#5a9fe8', '#d8e7f7', '#fff0d8', 2.3, 0.9],
  [18.5, '#5b6fb4', '#f7a374', '#ff9a62', 1.1, 0.6],
  [20, '#1d2557', '#5b4b7a', '#8f8fd0', 0.25, 0.42],
  [24, '#0b1230', '#1d2a55', '#7f95d6', 0.15, 0.35],
];
const ca = new THREE.Color();
const cb = new THREE.Color();
function timeOfDay(hour) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= hour) i += 1;
  const [h0, t0, z0, s0, i0, a0] = KEYS[i];
  const [h1, t1, z1, s1, i1, a1] = KEYS[i + 1];
  const t = Math.min(1, Math.max(0, (hour - h0) / (h1 - h0)));
  const mix = (a, b) => ca.set(a).lerp(cb.set(b), t).clone();
  return { top: mix(t0, t1), horizon: mix(z0, z1), sun: mix(s0, s1), strength: i0 + (i1 - i0) * t, ambient: a0 + (a1 - a0) * t };
}
/** 0 in daylight, 1 at night (lights on), in between at dusk and dawn. */
export function nightOf(hour) {
  if (hour >= 7.5 && hour <= 17.5) return 0;
  if (hour >= 20 || hour <= 5.5) return 1;
  if (hour < 7.5) return (7.5 - hour) / 2;
  return (hour - 17.5) / 2.5;
}

function skyDome() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vPos; void main() { vPos = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying vec3 vPos; void main() { float t = smoothstep(-0.05, 0.6, vPos.y); gl_FragColor = vec4(mix(horizon, top, t), 1.0); }',
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(160, 24, 12), material);
  dome.renderOrder = -1;
  return dome;
}

// ---- the view --------------------------------------------------------------------------

export function createView(renderer, { land, seed }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.3, 400);
  const mats = townMaterials();
  const disposables = [];
  const keep = (x) => (disposables.push(x), x);

  // Light.
  const sky = skyDome();
  scene.add(sky);
  scene.fog = new THREE.Fog('#cfe6fb', 45, 120);
  const hemi = new THREE.HemisphereLight('#ffffff', '#6d8f5a', 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff4e0', 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  // ---- ground and water ----
  const owned = new Set();
  const groundGeo = new THREE.PlaneGeometry(MAP + 40, MAP + 40, MAP + 40, MAP + 40).rotateX(-Math.PI / 2).translate(MAP / 2, 0, MAP / 2);
  const groundColors = new Float32Array(groundGeo.attributes.position.count * 3);
  groundGeo.setAttribute('color', new THREE.BufferAttribute(groundColors, 3));
  const grassTex = keep(texture('grass', (MAP + 40) / 4));
  const groundMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: grassTex }));
  const ground = new THREE.Mesh(keep(groundGeo), groundMat);
  ground.receiveShadow = true;
  scene.add(ground);
  const rng = seeded(seed + 5);
  const noise = Array.from({ length: (MAP + 41) * (MAP + 41) }, () => rng());
  const waterNear = (x, z) => {
    // Distance (in tiles, up to 2) to the nearest water tile.
    let best = 3;
    for (let dz = -2; dz <= 2; dz += 1) for (let dx = -2; dx <= 2; dx += 1) if (isWater(x + dx, z + dz)) best = Math.min(best, Math.hypot(dx, dz));
    return best;
  };
  const isWater = (x, z) => (x < 0 || z < 0 || x >= MAP || z >= MAP ? edgeWater(x, z) : land.water.has(z * MAP + x));
  // Outside the map: water continues where the river runs off the edge.
  const edgeWater = (x, z) => land.water.has(Math.min(MAP - 1, Math.max(0, z)) * MAP + Math.min(MAP - 1, Math.max(0, x)));
  function paintGround() {
    const pos = groundGeo.attributes.position;
    const grass = new THREE.Color('#7fb35f');
    const grass2 = new THREE.Color('#93c06c');
    const wild = new THREE.Color('#6a9a55');
    const sand = new THREE.Color('#e2d3a3');
    const bed = new THREE.Color('#7d8f73');
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // A vertex is a tile corner: look at the four tiles around it.
      const tiles = [
        [Math.floor(x - 0.5), Math.floor(z - 0.5)],
        [Math.floor(x - 0.5), Math.floor(z + 0.5)],
        [Math.floor(x + 0.5), Math.floor(z - 0.5)],
        [Math.floor(x + 0.5), Math.floor(z + 0.5)],
      ];
      const wet = tiles.filter(([tx, tz]) => isWater(tx, tz)).length;
      const n = noise[i % noise.length];
      const mine = tiles.some(([tx, tz]) => tx >= 0 && tz >= 0 && tx < MAP && tz < MAP && owned.has(plotOf(tz * MAP + tx)));
      c.copy(mine ? grass : wild).lerp(grass2, n * 0.45);
      if (!mine) c.multiplyScalar(0.9);
      const shore = wet ? 1 : Math.max(0, 1 - (waterNear(Math.round(x - 0.5), Math.round(z - 0.5)) - 1) / 1.2);
      if (shore > 0) c.lerp(sand, Math.min(1, shore) * 0.85);
      if (wet === 4) c.copy(bed);
      pos.setY(i, wet === 4 ? -0.45 : wet ? -0.18 : 0);
      groundColors.set([c.r, c.g, c.b], i * 3);
    }
    pos.needsUpdate = true;
    groundGeo.attributes.color.needsUpdate = true;
    groundGeo.computeVertexNormals();
  }
  const waterTex = keep(texture('water', (MAP + 40) / 2.5, [0.02, 0.01]));
  const water = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(MAP + 40, MAP + 40).rotateX(-Math.PI / 2).translate(MAP / 2, -0.12, MAP / 2)),
    keep(new THREE.MeshStandardMaterial({ color: '#4f9fc4', map: waterTex, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.88 })),
  );
  water.receiveShadow = true;
  scene.add(water);

  // Plot borders of the land you own (a soft light line), and plots for sale.
  const borderMat = keep(new THREE.LineBasicMaterial({ color: '#fffbe6', transparent: true, opacity: 0.55 }));
  let borders = null;
  function drawBorders() {
    if (borders) (scene.remove(borders), borders.geometry.dispose());
    const pts = [];
    const has = (px, pz) => px >= 0 && pz >= 0 && px < PLOTS && pz < PLOTS && owned.has(pz * PLOTS + px);
    for (const p of owned) {
      const px = p % PLOTS;
      const pz = Math.floor(p / PLOTS);
      const x0 = px * PLOT;
      const z0 = pz * PLOT;
      if (!has(px, pz - 1)) pts.push(x0, 0.03, z0, x0 + PLOT, 0.03, z0);
      if (!has(px, pz + 1)) pts.push(x0, 0.03, z0 + PLOT, x0 + PLOT, 0.03, z0 + PLOT);
      if (!has(px - 1, pz)) pts.push(x0, 0.03, z0, x0, 0.03, z0 + PLOT);
      if (!has(px + 1, pz)) pts.push(x0 + PLOT, 0.03, z0, x0 + PLOT, 0.03, z0 + PLOT);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    borders = new THREE.LineSegments(g, borderMat);
    scene.add(borders);
  }

  // ---- woods ----
  const treeVariants = [0, 1, 2].map((v) => woodTreeParts(v * 3 + (v === 0 ? 0 : 1)));
  const treeMeshes = [];
  function drawTrees(hidden) {
    for (const m of treeMeshes) (scene.remove(m), m.dispose());
    treeMeshes.length = 0;
    const byVariant = [[], [], []];
    for (const [tile, size] of land.trees) {
      if (hidden.has(tile)) continue;
      byVariant[tile % 3].push([tile, size]);
    }
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    byVariant.forEach((list, v) => {
      if (!list.length) return;
      for (const [key, geos] of Object.entries(treeVariants[v])) {
        if (!geos.length) continue;
        const geo = keep(joinGeometries(geos));
        const inst = new THREE.InstancedMesh(geo, mats[key], list.length);
        list.forEach(([tile, size], i) => {
          const x = (tile % MAP) + 0.5 + (noise[tile] - 0.5) * 0.3;
          const z = Math.floor(tile / MAP) + 0.5 + (noise[tile + 1] - 0.5) * 0.3;
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), noise[tile + 2] * Math.PI * 2);
          const s = 0.8 + size * 0.6;
          m4.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s, s));
          inst.setMatrixAt(i, m4);
        });
        inst.castShadow = true;
        inst.receiveShadow = true;
        scene.add(inst);
        treeMeshes.push(inst);
      }
    });
  }

  // ---- roads ----
  const roadGroup = new THREE.Group();
  scene.add(roadGroup);
  const asphaltMat = keep(new THREE.MeshStandardMaterial({ color: '#5d6166', roughness: 0.9, map: keep(texture('stone', 6)) }));
  const lineMat = keep(new THREE.MeshStandardMaterial({ color: '#f4efe2', roughness: 0.7 }));
  const kerbMat = keep(new THREE.MeshStandardMaterial({ color: '#d4d0c6', roughness: 0.9 }));
  const lampGeos = lampParts();
  let lampMeshes = [];
  // Pools of light under the street lamps at night.
  const poolMat = keep(new THREE.MeshBasicMaterial({ map: keep(smokeTexture('255,214,140')), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  const poolGeo = keep(new THREE.PlaneGeometry(1.6, 1.6).rotateX(-Math.PI / 2));
  function drawRoads(roads) {
    for (const c of [...roadGroup.children]) (roadGroup.remove(c), c.geometry.dispose?.());
    for (const m of lampMeshes) (scene.remove(m), m.dispose());
    lampMeshes = [];
    if (!roads.size) return;
    const asphalt = [];
    const lines = [];
    const kerbs = [];
    const lamps = [];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const t of roads) {
      const x = (t % MAP) + 0.5;
      const z = Math.floor(t / MAP) + 0.5;
      asphalt.push(new THREE.BoxGeometry(1, 0.04, 1).translate(x, 0.0, z));
      const linked = dirs.map(([dx, dz]) => {
        const nx = (t % MAP) + dx;
        const nz = Math.floor(t / MAP) + dz;
        return nx >= 0 && nz >= 0 && nx < MAP && nz < MAP && roads.has(nz * MAP + nx);
      });
      const count = linked.filter(Boolean).length;
      // Dashes in the middle, towards each linked side (not on crossings).
      if (count <= 2) {
        dirs.forEach(([dx, dz], k) => {
          if (!linked[k]) return;
          lines.push(new THREE.BoxGeometry(dx ? 0.22 : 0.05, 0.01, dz ? 0.22 : 0.05).translate(x + dx * 0.3, 0.025, z + dz * 0.3));
        });
      }
      // Kerbs on open sides.
      dirs.forEach(([dx, dz], k) => {
        if (linked[k]) return;
        kerbs.push(new THREE.BoxGeometry(dx ? 0.1 : 1, 0.06, dz ? 0.1 : 1).translate(x + dx * 0.45, 0.01, z + dz * 0.45));
      });
      // A lamp on some tiles, on an open side.
      if ((t * 7) % 3 === 0) {
        const k = linked.findIndex((v) => !v);
        if (k >= 0) lamps.push({ x: x + dirs[k][0] * 0.44, z: z + dirs[k][1] * 0.44, ry: Math.atan2(dirs[k][1], -dirs[k][0]) });
      }
    }
    for (const [list, mat, shadow] of [
      [asphalt, asphaltMat, false],
      [lines, lineMat, false],
      [kerbs, kerbMat, true],
    ]) {
      if (!list.length) continue;
      const geo = mergePlain(list);
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      m.castShadow = shadow;
      roadGroup.add(m);
    }
    if (lamps.length) {
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      for (const [key, geos] of Object.entries(lampGeos)) {
        if (!geos.length) continue;
        const inst = new THREE.InstancedMesh(keep(joinGeometries(geos)), mats[key], lamps.length);
        lamps.forEach((l, i) => {
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), l.ry);
          m4.compose(new THREE.Vector3(l.x, 0, l.z), q, new THREE.Vector3(1, 1, 1));
          inst.setMatrixAt(i, m4);
        });
        inst.castShadow = key === 'solid';
        scene.add(inst);
        lampMeshes.push(inst);
      }
      const pools = new THREE.InstancedMesh(poolGeo, poolMat, lamps.length);
      lamps.forEach((l, i) => {
        m4.makeTranslation(l.x + Math.cos(l.ry) * 0.12, 0.035, l.z - Math.sin(l.ry) * 0.12);
        pools.setMatrixAt(i, m4);
      });
      pools.renderOrder = 2;
      scene.add(pools);
      lampMeshes.push(pools);
    }
  }

  // ---- buildings ----
  const partsCache = new Map(); // building key -> parts in its own space
  let buildingMeshes = [];
  const extras = new THREE.Group(); // turbine blades, smoke
  scene.add(extras);
  const bladeMat = keep(new THREE.MeshStandardMaterial({ color: '#f7f8fa', roughness: 0.6, flatShading: true }));
  const smokeTex = keep(smokeTexture());
  const smokeMat = keep(new THREE.SpriteMaterial({ map: smokeTex, color: '#ffffff', transparent: true, depthWrite: false, opacity: 0.6 }));
  let spinners = [];
  let smokers = [];
  const placed = new Map(); // building id -> { x, z, ry } in world space

  /** Which way a building faces: towards the road next to its front, if any. */
  function facing(b, roads) {
    // Sides: 0 +z, 1 +x, 2 -z, 3 -x.
    const square = b.w === b.d;
    const options = square ? [0, 1, 2, 3] : b.rot % 2 === 0 ? [0, 2] : [1, 3];
    const touches = (k) => {
      for (let i = 0; i < (k % 2 ? b.d : b.w); i += 1) {
        const t = k === 0 ? (b.z + b.d) * MAP + b.x + i : k === 2 ? (b.z - 1) * MAP + b.x + i : k === 1 ? (b.z + i) * MAP + b.x + b.w : (b.z + i) * MAP + b.x - 1;
        if (roads.has(t)) return true;
      }
      return false;
    };
    return options.find(touches) ?? options[0];
  }

  function drawBuildings(town, now) {
    for (const m of buildingMeshes) (scene.remove(m), m.geometry.dispose());
    buildingMeshes = [];
    for (const c of [...extras.children]) extras.remove(c);
    spinners = [];
    smokers = [];
    placed.clear();
    const roads = new Set(town.roads);
    const byMat = { solid: [], window: [], glass: [], lamp: [] };
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const seen = new Set();
    for (const b of town.buildings) {
      const progress = b.job && b.level === 0 ? Math.min(1, (now - b.job.start) / Math.max(1, b.job.end - b.job.start)) : 0;
      const key = `${b.id}:${b.type}:${b.level}:${b.w}x${b.d}:${b.level === 0 ? Math.floor(progress * 4) : ''}`;
      seen.add(key);
      if (!partsCache.has(key)) partsCache.set(key, buildingParts(b, progress));
      const parts = partsCache.get(key);
      const k = facing(b, roads);
      // The model is made facing +z for its own size; turn it a quarter for sides ±x.
      const ry = [0, Math.PI / 2, Math.PI, -Math.PI / 2][k];
      const cx = b.x + b.w / 2;
      const cz = b.z + b.d / 2;
      placed.set(b.id, { x: cx, z: cz, ry });
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
      m4.compose(new THREE.Vector3(cx, 0.02, cz), q, new THREE.Vector3(1, 1, 1));
      // Non-square models are made w × d with w along x; when turned a
      // quarter, the footprint is d × w, which is how it was placed.
      for (const [mat, list] of Object.entries(parts)) for (const g of list) byMat[mat].push(g.clone().applyMatrix4(m4));
      if (b.level >= 1 && b.type === 'turbine') spinners.push(addBlades(b, m4));
      if (b.level >= 1 && b.type === 'factory') for (let i = 0; i < b.level; i += 1) smokers.push(addSmoke(m4, -0.9 + i * 0.4, 1.25, -0.6, 0.6));
      if (b.level >= 1 && b.type === 'powerplant') for (const [x, z] of coolingTowers(b.level)) smokers.push(addSmoke(m4, x, 1.35, z, 1.4));
    }
    for (const key of partsCache.keys()) if (!seen.has(key)) partsCache.delete(key); // a building that changed or went
    for (const [mat, list] of Object.entries(byMat)) {
      if (!list.length) continue;
      const m = new THREE.Mesh(joinGeometries(list), mats[mat]);
      list.forEach((g) => g.dispose());
      m.castShadow = mat !== 'lamp';
      m.receiveShadow = true;
      scene.add(m);
      buildingMeshes.push(m);
    }
  }

  function addBlades(b, m4) {
    const hub = turbineHub(b.level);
    const blades = new THREE.Group();
    for (let i = 0; i < 3; i += 1) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, hub.radius, 0.015).translate(0, hub.radius / 2, 0), bladeMat);
      blade.rotation.z = (i * Math.PI * 2) / 3;
      blade.castShadow = true;
      blades.add(blade);
    }
    const holder = new THREE.Group();
    holder.applyMatrix4(m4);
    blades.position.set(0, hub.y, hub.z);
    holder.add(blades);
    extras.add(holder);
    return { blades, speed: 1.6 + (b.id % 3) * 0.3 };
  }

  function addSmoke(m4, x, y, z, size) {
    const at = new THREE.Vector3(x, y, z).applyMatrix4(m4);
    const puffs = [];
    for (let i = 0; i < 5; i += 1) {
      const s = new THREE.Sprite(smokeMat);
      s.position.copy(at);
      extras.add(s);
      puffs.push({ s, t: i / 5 });
    }
    return { at, puffs, size };
  }

  // ---- cars ----
  const carColors = ['#e63946', '#f1faee', '#457b9d', '#f4a261', '#2a9d8f', '#ffd166', '#6c757d', '#1d3557'];
  const carGeos = carParts('#ffffff');
  let carMeshes = [];
  let cars = [];
  let roadSet = new Set();
  let carRoads = new Set(); // the roads that reach the town hall
  function setCars(count) {
    for (const m of carMeshes) (scene.remove(m), m.dispose());
    carMeshes = [];
    cars = [];
    const tiles = [...carRoads];
    if (!tiles.length || !count) return;
    for (const [key, geos] of Object.entries(carGeos)) {
      if (!geos.length) continue;
      const inst = new THREE.InstancedMesh(keep(joinGeometries(geos)), mats[key], count);
      inst.castShadow = key === 'solid';
      inst.frustumCulled = false;
      if (key === 'solid') for (let i = 0; i < count; i += 1) inst.setColorAt(i, new THREE.Color(carColors[i % carColors.length]));
      scene.add(inst);
      carMeshes.push(inst);
    }
    const r = seeded(count * 31 + tiles.length);
    for (let i = 0; i < count; i += 1) {
      const from = tiles[Math.floor(r() * tiles.length)];
      cars.push({ from, to: nextTile(from, -1, r), t: r(), speed: 0.8 + r() * 0.5, r });
    }
  }
  function nextTile(at, came, r) {
    const options = neighbours(at).filter((n) => carRoads.has(n) && n !== came);
    if (!options.length) return carRoads.has(came) ? came : at;
    return options[Math.floor(r() * options.length)];
  }
  const carM4 = new THREE.Matrix4();
  const carQ = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  function moveCars(dt) {
    if (!cars.length) return;
    cars.forEach((c, i) => {
      c.t += dt * c.speed;
      while (c.t >= 1) {
        c.t -= 1;
        const came = c.from;
        c.from = c.to;
        c.to = nextTile(c.from, came, c.r);
      }
      const ax = (c.from % MAP) + 0.5;
      const az = Math.floor(c.from / MAP) + 0.5;
      const bx = (c.to % MAP) + 0.5;
      const bz = Math.floor(c.to / MAP) + 0.5;
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      // Keep to the right-hand side of the road.
      const ox = (-dz / len) * 0.2;
      const oz = (dx / len) * 0.2;
      const x = ax + dx * c.t - ox;
      const z = az + dz * c.t - oz;
      c.x = x;
      c.z = z;
      carQ.setFromAxisAngle(up, Math.atan2(-dz, dx));
      carM4.compose(new THREE.Vector3(x, 0.02, z), carQ, new THREE.Vector3(1, 1, 1));
      for (const m of carMeshes) m.setMatrixAt(i, carM4);
    });
    for (const m of carMeshes) m.instanceMatrix.needsUpdate = true;
  }

  // ---- placement ghost and highlights ----
  const ghostMats = {
    solid: keep(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.6, roughness: 0.8 })),
    window: keep(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.6 })),
    glass: keep(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.6 })),
    lamp: keep(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.6 })),
  };
  const ghost = new THREE.Group();
  const ghostTiles = new THREE.Group();
  scene.add(ghost, ghostTiles);
  const tileMat = { ok: keep(new THREE.MeshBasicMaterial({ color: '#5be37d', transparent: true, opacity: 0.45, depthWrite: false })), bad: keep(new THREE.MeshBasicMaterial({ color: '#ff5d5d', transparent: true, opacity: 0.45, depthWrite: false })), sel: keep(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false })), sale: keep(new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.28, depthWrite: false })) };
  const marks = new THREE.Group();
  scene.add(marks);
  const tileGeo = keep(new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2));

  function clearGroup(g) {
    for (const c of [...g.children]) {
      g.remove(c);
      if (c.geometry && c.geometry !== tileGeo) c.geometry.dispose();
    }
  }

  /** Shows a building about to be placed: { type, x, z, w, d, rot, ok }. */
  function setGhost(spec) {
    clearGroup(ghost);
    clearGroup(ghostTiles);
    if (!spec) return;
    const b = { id: spec.id ?? 7, type: spec.type, level: spec.level ?? 1, w: spec.w, d: spec.d, x: spec.x, z: spec.z, rot: spec.rot };
    const parts = buildingParts(b);
    const k = facing(b, roadSet);
    const ry = [0, Math.PI / 2, Math.PI, -Math.PI / 2][k];
    for (const [mat, list] of Object.entries(parts)) {
      if (!list.length) continue;
      const m = new THREE.Mesh(joinGeometries(list), ghostMats[mat]);
      list.forEach((g) => g.dispose());
      ghost.add(m);
    }
    ghost.position.set(spec.x + spec.w / 2, 0.04, spec.z + spec.d / 2);
    ghost.rotation.y = ry;
    for (let dz = 0; dz < spec.d; dz += 1) {
      for (let dx = 0; dx < spec.w; dx += 1) {
        const t = new THREE.Mesh(tileGeo, spec.ok ? tileMat.ok : tileMat.bad);
        t.position.set(spec.x + dx + 0.5, 0.06, spec.z + dz + 0.5);
        ghostTiles.add(t);
      }
    }
  }

  /** Marks tiles: [{ tile, kind: 'ok' | 'bad' | 'sel' | 'sale' }]. Plots for sale: { plot }. */
  function setMarks(list) {
    clearGroup(marks);
    for (const m of list) {
      if (m.plot != null) {
        const px = m.plot % PLOTS;
        const pz = Math.floor(m.plot / PLOTS);
        const t = new THREE.Mesh(new THREE.PlaneGeometry(PLOT - 0.2, PLOT - 0.2).rotateX(-Math.PI / 2), tileMat.sale);
        t.position.set(px * PLOT + PLOT / 2, 0.06, pz * PLOT + PLOT / 2);
        marks.add(t);
        continue;
      }
      const t = new THREE.Mesh(tileGeo, tileMat[m.kind]);
      t.position.set((m.tile % MAP) + 0.5, 0.05, Math.floor(m.tile / MAP) + 0.5);
      marks.add(t);
    }
  }

  // ---- camera ----
  const cam = { x: 17.5, z: 17, yaw: 0.6, dist: 18 };
  function placeCamera() {
    cam.dist = Math.min(MAX_DIST, Math.max(MIN_DIST, cam.dist));
    cam.x = Math.min(MAP + 2, Math.max(-2, cam.x));
    cam.z = Math.min(MAP + 2, Math.max(-2, cam.z));
    const h = Math.sin(PITCH) * cam.dist;
    const r = Math.cos(PITCH) * cam.dist;
    camera.position.set(cam.x + Math.sin(cam.yaw) * r, h, cam.z + Math.cos(cam.yaw) * r);
    camera.lookAt(cam.x, 0, cam.z);
    // Shadows cover what is in view.
    const span = Math.min(40, 8 + cam.dist * 0.9);
    const s = sun.shadow.camera;
    s.left = -span;
    s.right = span;
    s.top = span;
    s.bottom = -span;
    s.near = 1;
    s.far = 120;
    s.updateProjectionMatrix();
  }
  placeCamera();

  /** Moves the view by a drag of (dx, dy) screen pixels. */
  function pan(dx, dy, height) {
    const perPixel = (2 * Math.tan((camera.fov * Math.PI) / 360) * cam.dist) / height;
    const right = new THREE.Vector3(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
    const forward = new THREE.Vector3(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
    cam.x -= (right.x * dx - forward.x * dy / Math.sin(PITCH)) * perPixel;
    cam.z -= (right.z * dx - forward.z * dy / Math.sin(PITCH)) * perPixel;
    placeCamera();
  }
  const zoom = (factor) => ((cam.dist *= factor), placeCamera());
  const turn = (by) => ((cam.yaw += by), placeCamera());
  const focus = (x, z) => ((cam.x = x), (cam.z = z), placeCamera());

  // ---- picking ----
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  /** The tile under a point of the canvas (CSS pixels), or -1. */
  function tileAt(px, py, width, height) {
    ray.setFromCamera(new THREE.Vector2((px / width) * 2 - 1, -(py / height) * 2 + 1), camera);
    if (!ray.ray.intersectPlane(plane, hit)) return -1;
    const x = Math.floor(hit.x);
    const z = Math.floor(hit.z);
    if (x < 0 || z < 0 || x >= MAP || z >= MAP) return -1;
    return z * MAP + x;
  }
  const v = new THREE.Vector3();
  /** Where a point of the world is on the canvas (CSS pixels), and whether it is in front. */
  function project(x, y, z, width, height) {
    v.set(x, y, z).project(camera);
    return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, visible: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
  }

  // ---- the town ----
  function setTown(town, now = Date.now()) {
    const plotsChanged = town.plots.length !== owned.size || town.plots.some((p) => !owned.has(p));
    if (plotsChanged) {
      owned.clear();
      town.plots.forEach((p) => owned.add(p));
      paintGround();
      drawBorders();
    }
    const links = connectivity(town);
    const newRoads = new Set(town.roads);
    const roadsChanged = newRoads.size !== roadSet.size || [...newRoads].some((t) => !roadSet.has(t));
    roadSet = newRoads;
    if (roadsChanged) drawRoads(roadSet);
    const hidden = new Set(town.cleared);
    for (const b of town.buildings) for (let dz = 0; dz < b.d; dz += 1) for (let dx = 0; dx < b.w; dx += 1) hidden.add((b.z + dz) * MAP + b.x + dx);
    for (const t of roadSet) hidden.add(t);
    const treeKey = [...hidden].filter((t) => land.trees.has(t)).sort().join(',');
    if (treeKey !== lastTreeKey) (drawTrees(hidden), (lastTreeKey = treeKey));
    drawBuildings(town, now);
    // Cars: more with more people, on the roads that reach the town hall.
    const want = links.roads.size < 3 ? 0 : Math.min(36, Math.round(Math.min(links.roads.size / 2.5, 2 + town.population / 6)));
    if (want !== cars.length || roadsChanged) {
      carRoads = links.roads;
      setCars(want);
    }
  }
  let lastTreeKey = null;

  // ---- each frame ----
  let clockHour = -1;
  let night = 0;
  function setHour(hour) {
    clockHour = hour;
    const tod = timeOfDay(hour);
    night = nightOf(hour);
    sky.material.uniforms.top.value.copy(tod.top);
    sky.material.uniforms.horizon.value.copy(tod.horizon);
    scene.fog.color.copy(tod.horizon);
    hemi.intensity = tod.ambient;
    hemi.color.copy(tod.horizon).lerp(new THREE.Color('#ffffff'), 0.6);
    hemi.groundColor.set(night > 0.5 ? '#29304a' : '#6d8f5a');
    sun.color.copy(tod.sun);
    sun.intensity = tod.strength;
    mats.window.emissiveIntensity = night * 1.1;
    mats.lamp.emissiveIntensity = 0.15 + night * 1.6;
    poolMat.opacity = night * 0.55;
    smokeMat.color.set(night > 0.5 ? '#8a8fa3' : '#ffffff');
  }
  function frame(dt, now = new Date()) {
    const hour = now.getHours() + now.getMinutes() / 60;
    if (Math.abs(hour - clockHour) > 1 / 60) setHour(hour);
    // The sun goes round with the hour (from the east in the morning); at night the moon is up.
    const day = Math.min(1, Math.max(0, (hour - 6) / 12));
    const angle = night > 0.6 ? 0.9 : Math.PI * day;
    const elev = night > 0.6 ? 0.9 : Math.max(0.25, Math.sin(Math.PI * day));
    sun.position.set(cam.x + Math.cos(angle) * 30, 12 + elev * 30, cam.z - 14 + Math.sin(angle) * 6);
    sun.target.position.set(cam.x, 0, cam.z);
    sky.position.copy(camera.position);
    tickTextures(dt);
    moveCars(dt);
    for (const s of spinners) s.blades.rotation.z -= dt * s.speed;
    for (const sm of smokers) {
      for (const p of sm.puffs) {
        p.t = (p.t + dt * 0.18) % 1;
        p.s.position.set(sm.at.x + p.t * 0.5, sm.at.y + p.t * 1.6, sm.at.z - p.t * 0.2);
        const size = sm.size * (0.25 + p.t * 0.9);
        p.s.scale.set(size, size, size);
      }
    }
    smokeMat.opacity = 0.55 * (1 - night * 0.5);
  }

  function resize(width, height) {
    camera.aspect = width / height;
    camera.fov = camera.aspect < 0.8 ? 50 : 40;
    camera.updateProjectionMatrix();
    placeCamera();
  }

  function render() {
    renderer.render(scene, camera);
  }

  function dispose() {
    resetMoving();
    scene.traverse((o) => {
      if (o.isMesh || o.isLineSegments || o.isInstancedMesh) o.geometry?.dispose();
    });
    for (const m of Object.values(mats)) m.dispose();
    for (const d of disposables) d.dispose?.();
    for (const m of treeMeshes) m.dispose();
  }

  return {
    scene,
    camera,
    cam,
    get placed() {
      return placed;
    },
    get night() {
      return night;
    },
    /** For tests: where the cars are going (tiles). */
    get cars() {
      return cars.map((c) => ({ from: c.from, to: c.to, t: c.t, x: c.x, z: c.z, road: carRoads.has(c.from) && carRoads.has(c.to) }));
    },
    setTown,
    setGhost,
    setMarks,
    pan,
    zoom,
    turn,
    focus,
    tileAt,
    project,
    frame,
    resize,
    render,
    dispose,
  };
}

/** Plain geometries (positions and normals) merged into one. */
function mergePlain(list) {
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const count = flat.reduce((n, g) => n + g.attributes.position.count, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  let at = 0;
  for (const g of flat) {
    position.set(g.attributes.position.array, at * 3);
    normal.set(g.attributes.normal.array, at * 3);
    // World-space uvs, so the asphalt texture runs on across tiles.
    for (let i = 0; i < g.attributes.position.count; i += 1) {
      uv[(at + i) * 2] = g.attributes.position.getX(i) / 2;
      uv[(at + i) * 2 + 1] = g.attributes.position.getZ(i) / 2;
    }
    at += g.attributes.position.count;
    g.dispose();
  }
  for (const g of list) g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

/** A soft round puff for smoke and steam (or a pool of light, in another colour). */
function smokeTexture(rgb = '255,255,255') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, `rgba(${rgb},0.9)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export { BUILDINGS };
