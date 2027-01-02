// Warhorn: the 3D view. It only draws: update(battle, dt) shows a battle as
// it is (battle.js), play(events) adds what just happened (arrows, dust,
// shaking). Across the road is x; up the road is -z, so d ahead is z = -d.

import * as THREE from '../lib/three/three.module.min.js';
import { texture, tick as tickTextures } from '../arena/worlds/textures.js';
import { short } from '../arena/format.js';
import { KINDS, LANE, ROAD, SHOWN, WEAPONS, formation, seeded, slot } from './battle.js';
import { HORDE, banner, bossFigure, catapult, crateGeometry, figureMaterial, postGeometry, roadside, shadowGeometry, shieldGeometry, soldier, stoneGeometry } from './models.js';

const LOOKS = {
  meadow: { sky: '#a9d8f5', fog: '#cfe8f2', ground: '#86b95f', tex: 'grass', road: '#d6bd8c', stones: '#f3ead2', sun: '#fff3d8', light: 2.4, hemi: '#ffffff', under: '#7ca35e' },
  dunes: { sky: '#f4cf98', fog: '#f5dcb2', ground: '#e5bd78', tex: 'sand', road: '#c9955a', stones: '#fbe9c8', sun: '#ffe2b0', light: 2.6, hemi: '#fff3dc', under: '#c99a5c' },
  frost: { sky: '#b9d6ee', fog: '#dceaf5', ground: '#eef5fb', tex: 'snow', road: '#a9b9c9', stones: '#ffffff', sun: '#fff6ec', light: 2.1, hemi: '#eaf4ff', under: '#9fb6cc' },
  ash: { sky: '#5a3a3f', fog: '#7b4f4a', ground: '#57484a', tex: 'ash', road: '#8a6a5c', stones: '#d9a27a', sun: '#ffb98a', light: 2.3, hemi: '#d9b3a8', under: '#4a3236' },
};
const LOOP = 84; // the roadside repeats after this distance
const BEHIND = 18;
const DUST = 240;

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e3 = new THREE.Euler();
const v3 = new THREE.Vector3();
const s3 = new THREE.Vector3();
const tint = new THREE.Color();

export function createScene(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 190);
  const hemi = new THREE.HemisphereLight('#ffffff', '#7ca35e', 1.25);
  const sun = new THREE.DirectionalLight('#ffffff', 2.4);
  sun.position.set(-9, 17, 8);
  sun.target.position.set(0, 0, -8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 24, bottom: -14, near: 1, far: 60 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);

  const figures = figureMaterial();
  const dynamic = new THREE.Group(); // gates, crates, the boss
  scene.add(dynamic);

  const instanced = (geo, mat, n, { shadow = true, front = false } = {}) => {
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = shadow;
    mesh.count = 0;
    if (front) mesh.renderOrder = 2;
    scene.add(mesh);
    return mesh;
  };

  // ---- the army ----
  const armies = WEAPONS.map((_, i) => instanced(soldier(i), figures, SHOWN));
  const shields = instanced(shieldGeometry(), figures, 8);
  const shadows = instanced(shadowGeometry(), new THREE.MeshBasicMaterial({ color: '#1a1420', transparent: true, opacity: 0.22, depthWrite: false }), SHOWN + 200, { shadow: false });
  const men = Array.from({ length: SHOWN }, () => ({ x: 0, z: 0, s: 0 }));
  const flag = banner();
  scene.add(flag);
  const engines = [];

  // ---- the horde ----
  const horde = Object.fromEntries(
    Object.entries(HORDE).map(([kind, make]) => {
      const mesh = instanced(make(), figures, 180);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(180 * 3).fill(1), 3);
      return [kind, mesh];
    }),
  );

  // ---- arrows, stones, dust ----
  const arrowMat = new THREE.MeshBasicMaterial({ color: '#fff0b8' });
  const arrowMesh = instanced(new THREE.BoxGeometry(0.06, 0.06, 0.85), arrowMat, 500, { shadow: false });
  const ARROWS = [['#fff6d6', 1], ['#d5ffe9', 1.15], ['#ffe08a', 1.35], ['#ff9a3c', 1.8], ['#c9a8ff', 2]];
  const dustMesh = instanced(new THREE.TetrahedronGeometry(0.13), new THREE.MeshStandardMaterial({ roughness: 1 }), DUST, { shadow: false });
  dustMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(DUST * 3).fill(1), 3);
  const dust = Array.from({ length: DUST }, () => ({ life: 0 }));
  let dustAt = 0;
  const stoneMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3), new THREE.MeshStandardMaterial({ color: '#6d7480' }));
  const stones = [];
  const rings = [];

  // ---- the road and what stands beside it ----
  let land = null;
  let region = null;
  function setRegion(id) {
    if (region === id) return;
    region = id;
    if (land) (scene.remove(land.group), free(land.group));
    const look = LOOKS[id];
    scene.background = new THREE.Color(look.sky);
    scene.fog = new THREE.Fog(look.fog, 40, 92);
    hemi.color.set(look.hemi);
    hemi.groundColor.set(look.under);
    sun.color.set(look.sun);
    sun.intensity = look.light;
    const group = new THREE.Group();
    const length = 130;
    const groundTex = texture(look.tex, [30, length / 6]);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, length).rotateX(-Math.PI / 2).translate(0, -0.03, BEHIND - length / 2), new THREE.MeshStandardMaterial({ color: look.ground, map: groundTex, roughness: 1 }));
    const roadTex = texture('sand', [2, length / 5.5]);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD * 2 + 0.7, length).rotateX(-Math.PI / 2).translate(0, 0, BEHIND - length / 2), new THREE.MeshStandardMaterial({ color: look.road, map: roadTex, roughness: 1 }));
    for (const m of [ground, road]) (m.receiveShadow = true), group.add(m);

    const rng = seeded(id.length * 97 + id.charCodeAt(0));
    const rows = [];
    const put = (geo, items, shadow = true) => {
      const mesh = new THREE.InstancedMesh(geo, figures, items.length);
      mesh.castShadow = shadow;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      rows.push({ mesh, items });
      group.add(mesh);
    };
    for (const [geo, n, [min, max]] of roadside(id)) {
      put(geo, Array.from({ length: n }, (_, i) => {
        const size = min + rng() * (max - min);
        return { x: (i % 2 ? 1 : -1) * (ROAD + 1.5 + size + rng() ** 1.5 * 24), z: rng() * LOOP, size, turn: rng() * 6.3 };
      }));
    }
    const posts = [];
    for (let z = 0; z < LOOP; z += 3.5) for (const s of [-1, 1]) posts.push({ x: s * (ROAD + 0.42), z, size: 1, turn: 0 });
    put(postGeometry(), posts);
    // A line of pale stones down the middle: this side or that side.
    const middle = [];
    for (let z = 0; z < LOOP; z += 1.4) middle.push({ x: (rng() - 0.5) * 0.12, z, size: 0.8 + rng() * 0.5, turn: rng() * 6 });
    const line = new THREE.InstancedMesh(stoneGeometry(), new THREE.MeshStandardMaterial({ color: look.stones, roughness: 1 }), middle.length);
    line.frustumCulled = false;
    rows.push({ mesh: line, items: middle });
    group.add(line);
    scene.add(group);
    land = { group, groundTex, roadTex, rows, length };
  }
  function rollLand(distance) {
    land.groundTex.offset.y = (distance * (land.length / 6)) / land.length;
    land.roadTex.offset.y = (distance * (land.length / 5.5)) / land.length;
    for (const { mesh, items } of land.rows) {
      items.forEach((it, i) => {
        const z = BEHIND - ((((it.z - distance) % LOOP) + LOOP) % LOOP);
        q.setFromEuler(e3.set(0, it.turn, 0));
        mesh.setMatrixAt(i, m4.compose(v3.set(it.x, 0, z), q, s3.setScalar(it.size)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ---- gates and crates: made when they come into sight ----
  const shown = new Map(); // thing id -> { group, ... }
  const crateGeo = crateGeometry();
  const postGeo = new THREE.CylinderGeometry(0.13, 0.16, 3, 8).translate(0, 1.5, 0);
  const panelGeo = new THREE.PlaneGeometry(4.5, 2.5);
  const GATE = { good: ['#1f9fc9', '#0f5f86'], bad: ['#d8434b', '#7f1d2a'], full: ['#f0ab1e', '#9a5f00'], times: ['#8a5cf0', '#4a2aa0'] };

  function label(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return { canvas, g: canvas.getContext('2d'), map };
  }
  const font = (px) => `800 ${px}px Bahnschrift, 'Roboto Condensed', 'Avenir Next Condensed', 'Arial Narrow', system-ui, sans-serif`;
  const gateState = (t) => (t.kind === 'times' ? 'times' : t.value < 0 ? 'bad' : t.value >= t.max ? 'full' : 'good');

  function makeGate(t) {
    const group = new THREE.Group();
    const text = label(360, 200);
    const panel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ map: text.map, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    panel.position.y = 1.6;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.5 });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, mat);
      post.position.x = s * 2.3;
      post.castShadow = true;
      group.add(post);
    }
    group.add(panel);
    return { group, text, mat, panel, drawn: null, kind: 'gate' };
  }
  function drawGate(view, t) {
    const state = gateState(t);
    const key = `${state}${t.value}`;
    if (view.drawn === key) return;
    view.drawn = key;
    const { g, canvas, map } = view.text;
    const [light, dark] = GATE[state];
    view.mat.color.set(light);
    const { width: w, height: hgt } = canvas;
    g.clearRect(0, 0, w, hgt);
    g.globalAlpha = 0.72;
    g.fillStyle = light;
    g.fillRect(0, 0, w, hgt);
    g.globalAlpha = 1;
    g.fillStyle = dark;
    g.fillRect(0, 0, w, 10);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const value = t.kind === 'times' ? `×${t.value.toFixed(2).replace(/0$/, '')}` : `${t.value < 0 ? '−' : '+'}${short(Math.abs(t.value))}`;
    g.font = font(value.length > 4 ? 100 : 124);
    g.lineWidth = 16;
    g.strokeStyle = dark;
    g.strokeText(value, w / 2, 92);
    g.fillStyle = '#ffffff';
    g.fillText(value, w / 2, 92);
    if (t.kind === 'add') {
      // How full it is: shooting past the top is wasted.
      g.fillStyle = dark;
      g.fillRect(24, 164, w - 48, 20);
      g.fillStyle = '#ffffff';
      const part = Math.max(0, Math.min(1, (t.value - Math.min(0, t.low ?? 0)) / (t.max - Math.min(0, t.low ?? 0))));
      g.fillRect(28, 168, (w - 56) * part, 12);
    }
    map.needsUpdate = true;
  }

  const REWARD = { weapon: (b) => WEAPONS[Math.min(WEAPONS.length - 1, b.army.weapon + 1)].name, soldiers: (b, t) => `+${short(t.amount)} soldiers`, drum: () => 'War drum', shields: (b, t) => `${short(t.amount)} shields`, catapult: () => 'Catapult' };
  function makeCrate(t, battle) {
    const group = new THREE.Group();
    const box = new THREE.Mesh(crateGeo, figures);
    box.castShadow = true;
    const number = label(256, 128);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.95), new THREE.MeshBasicMaterial({ map: number.map, transparent: true }));
    face.position.set(0, 0.85, 0.72);
    const name = label(512, 112);
    const { g, canvas, map } = name;
    g.fillStyle = '#2b2036';
    g.beginPath();
    g.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 30);
    g.fill();
    g.fillStyle = '#ffe08a';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = font(66);
    g.fillText(REWARD[t.reward](battle, t), canvas.width / 2, canvas.height / 2 + 4, canvas.width - 40);
    map.needsUpdate = true;
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true }));
    sign.scale.set(3.7, 0.81, 1);
    sign.position.set(0, 2.65, 0);
    group.add(box, face, sign);
    return { group, text: number, box, drawn: null, kind: 'crate' };
  }
  function drawCrate(view, t) {
    const value = short(Math.max(1, Math.ceil(t.hp)));
    if (view.drawn === value) return;
    view.drawn = value;
    const { g, canvas, map } = view.text;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.font = font(value.length > 4 ? 78 : 104);
    g.lineWidth = 16;
    g.strokeStyle = '#3b2412';
    g.strokeText(value, canvas.width / 2, canvas.height / 2 + 6);
    g.fillStyle = '#ffffff';
    g.fillText(value, canvas.width / 2, canvas.height / 2 + 6);
    map.needsUpdate = true;
  }

  // ---- the boss and the strips it marks ----
  let boss = null;
  const strips = Array.from({ length: 4 }, () => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 34).rotateX(-Math.PI / 2).translate(0, 0.05, -9), new THREE.MeshBasicMaterial({ color: '#ff2f3c', transparent: true, opacity: 0.3, depthWrite: false }));
    mesh.visible = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    return mesh;
  });

  let shake = 0;
  let time = 0;
  let cheer = 0;
  let calm = false; // less motion
  let aimed = null;
  const canvasSize = { width: 1, height: 1 };
  let depth = 0; // how far back the army reaches

  const view = {
    scene,
    camera,
    setRegion,
    resize(width, height) {
      Object.assign(canvasSize, { width, height });
      camera.aspect = width / height;
      // Far enough back that the whole road is on the screen.
      const half = Math.tan(((camera.fov / 2) * Math.PI) / 180) * camera.aspect;
      const back = Math.max(21, (ROAD + 0.9) / half + 4);
      camera.userData.back = back;
      camera.updateProjectionMatrix();
      if (scene.fog) fitFog();
    },
    setCalm(on) {
      calm = on;
    },
    /** In camp: put the army at this place on the screen (0..1), beside the panels; null in battle. */
    aim(at) {
      aimed = at;
      if (!at) camera.clearViewOffset();
    },
    /** Where something is on the screen, in parts of its size (0..1). */
    project(x, y, d) {
      v3.set(x, y, -d).project(camera);
      return { x: (v3.x + 1) / 2, y: (1 - v3.y) / 2 };
    },
    /** How far one screen width reaches across the road, at the army. */
    unitsAcross() {
      const a = view.project(-1, 0, 0).x;
      const b = view.project(1, 0, 0).x;
      return 2 / (b - a);
    },
    reset() {
      for (const [, s] of shown) drop(s);
      shown.clear();
      for (const m of men) m.s = 0;
      for (const d of dust) d.life = 0;
      for (const s of stones) scene.remove(s.mesh);
      stones.length = 0;
      for (const r of rings) (scene.remove(r.mesh), r.mesh.geometry.dispose(), r.mesh.material.dispose());
      rings.length = 0;
      for (const c of engines) (scene.remove(c), free(c));
      engines.length = 0;
      if (boss) (dynamic.remove(boss), free(boss));
      boss = null;
      cheer = 0;
      shake = 0;
      for (const s of strips) s.visible = false;
    },
    update,
    play,
    dispose() {
      view.reset();
      scene.traverse((o) => {
        o.geometry?.dispose();
        for (const mat of [o.material].flat().filter(Boolean)) (mat.map?.dispose(), mat.dispose());
        if (o.isInstancedMesh) o.dispose();
      });
    },
  };

  function fitFog() {
    const back = camera.userData.back ?? 20;
    scene.fog.near = back + 20;
    scene.fog.far = back + 54;
  }
  function drop(s) {
    dynamic.remove(s.group);
    s.group.traverse((o) => {
      if (o.isSprite || (o.isMesh && o.material !== figures)) {
        o.material.map?.dispose();
        o.material.dispose();
        if (o.geometry && ![crateGeo, postGeo, panelGeo].includes(o.geometry) && !o.isSprite) o.geometry.dispose();
      }
    });
  }

  function update(battle, dt) {
    time += dt;
    tickTextures(dt);
    const { army } = battle;
    rollLand(battle.distance);
    fitFog();

    // Soldiers run to their places, so the crowd flows when it grows or shrinks.
    const { shown: n, cols, half } = formation(army.count);
    const moving = battle.over ? 0 : 1;
    const ease = Math.min(1, dt * 9);
    let blobs = 0;
    const mesh = armies[army.weapon];
    for (const a of armies) a.count = 0;
    for (let i = 0; i < n; i += 1) {
      const man = men[i];
      const to = slot(i, n, cols);
      if (man.s <= 0) (man.x = army.x + to.x * 1.5), (man.z = -to.d + 1.5), (man.s = 0.01);
      man.x += (army.x + to.x - man.x) * Math.min(1, ease * (1.6 - (i / SHOWN) * 0.6));
      man.z += (-to.d - man.z) * ease;
      man.s = Math.min(1, man.s + dt * 5);
      const beat = time * 11 + i * 1.7;
      const hop = battle.over === 'won' ? Math.abs(Math.sin(time * 7 + i)) * 0.4 * cheer : Math.abs(Math.sin(beat)) * 0.07 * moving;
      q.setFromEuler(e3.set(0.06 * moving, (army.x - man.x + to.x) * -0.5, Math.sin(beat) * 0.06 * moving));
      mesh.setMatrixAt(i, m4.compose(v3.set(man.x, hop, man.z), q, s3.setScalar(man.s * 1.12)));
      shadows.setMatrixAt(blobs++, m4.compose(v3.set(man.x, 0.025, man.z), q.identity(), s3.setScalar(man.s)));
    }
    for (let i = n; i < SHOWN; i += 1) men[i].s = 0;
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (battle.over === 'won') cheer = Math.min(1, cheer + dt * 2);

    flag.visible = army.count > 0;
    flag.position.x += (army.x - 0.1 - flag.position.x) * ease;
    flag.position.z = Math.min(3, (n / cols) * 0.46) + 0.35;
    flag.wave(time);

    shields.count = Math.min(8, Math.ceil(army.shields / 3), cols);
    for (let i = 0; i < shields.count; i += 1) shields.setMatrixAt(i, m4.compose(v3.set(army.x + (i - (shields.count - 1) / 2) * 0.46, 0.42 + Math.abs(Math.sin(time * 9 + i)) * 0.05, -0.34), q.identity(), s3.setScalar(1)));
    shields.instanceMatrix.needsUpdate = true;

    while (engines.length < army.catapults) (engines.push(catapult()), scene.add(engines.at(-1)));
    engines.forEach((c, i) => {
      const side = i % 2 ? -1 : 1;
      c.position.x += (Math.max(-ROAD + 0.5, Math.min(ROAD - 0.5, army.x + side * (half + 0.95))) - c.position.x) * ease;
      c.position.z = 1.6 + Math.floor(i / 2) * 1.5;
      c.kick = Math.max(0, (c.kick ?? 0) - dt * 2.2);
      c.arm.rotation.x = 0.25 - c.kick * 1.3;
    });

    // The horde.
    for (const m of Object.values(horde)) m.count = 0;
    for (const e of battle.enemies) {
      const m = horde[e.kind];
      if (m.count >= 180) continue;
      const i = m.count++;
      const k = KINDS[e.kind];
      const beat = time * (e.kind === 'runner' ? 15 : e.kind === 'brute' ? 6 : 10) + e.id;
      const size = e.kind === 'brute' ? 1.05 : 1.12;
      const squash = e.hit > 0 ? 1.14 : 1;
      q.setFromEuler(e3.set(0, e.d < 13 ? (battle.army.x - e.x) * 0.06 : 0, Math.sin(beat) * 0.1));
      m.setMatrixAt(i, m4.compose(v3.set(e.x, Math.abs(Math.sin(beat)) * 0.09, -e.d), q, s3.set(size * squash, size / squash, size * squash)));
      m.setColorAt(i, e.hit > 0 ? tint.setRGB(2.2, 2, 1.8) : tint.setRGB(1, 1, 1));
      if (blobs < SHOWN + 200) shadows.setMatrixAt(blobs++, m4.compose(v3.set(e.x, 0.025, -e.d), q.identity(), s3.setScalar(k.size * 2.3)));
    }
    for (const m of Object.values(horde)) {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
    shadows.count = blobs;
    shadows.instanceMatrix.needsUpdate = true;

    // Arrows.
    const [hue, thick] = ARROWS[army.weapon];
    arrowMat.color.set(hue);
    arrowMesh.count = Math.min(500, battle.arrows.length);
    for (let i = 0; i < arrowMesh.count; i += 1) {
      const a = battle.arrows[i];
      const far = (a.d - a.from) / 24;
      arrowMesh.setMatrixAt(i, m4.compose(v3.set(a.x, 0.5 + Math.sin(Math.min(1, far) * Math.PI) * 0.35, -a.d), q.identity(), s3.set(thick, thick, 1)));
    }
    arrowMesh.instanceMatrix.needsUpdate = true;

    // Gates and crates.
    const seen = new Set();
    for (const t of battle.things) {
      if (t.taken) continue;
      seen.add(t.id);
      let s = shown.get(t.id);
      if (!s) {
        if (t.type === 'gate') t.low = Math.min(0, t.value);
        s = t.type === 'gate' ? makeGate(t) : makeCrate(t, battle);
        shown.set(t.id, s);
        dynamic.add(s.group);
      }
      s.group.position.set(t.x, 0, -t.d);
      if (s.kind === 'gate') {
        drawGate(s, t);
        const pop = t.hit > 0 ? 1 + t.hit * 0.35 : 1;
        s.panel.scale.set(pop, pop, 1);
      } else {
        drawCrate(s, t);
        s.group.rotation.z = t.hit > 0 ? Math.sin(time * 70) * 0.025 : 0;
      }
    }
    for (const [id, s] of shown) if (!seen.has(id)) (drop(s), shown.delete(id));

    // The boss.
    const b = battle.boss;
    if (b && !boss) {
      boss = bossFigure(region);
      boss.scale.setScalar(b.big ? 1.5 : 1.08);
      dynamic.add(boss);
    }
    if (boss && !b) (dynamic.remove(boss), free(boss), (boss = null));
    if (b && boss) {
      const down = b.hp <= 0;
      boss.fall = down ? Math.min(1, (boss.fall ?? 0) + dt * 1.8) : 0;
      boss.position.set(b.x, Math.abs(Math.sin(time * 4)) * 0.1 * (down ? 0 : 1), -b.d);
      boss.rotation.x = -boss.fall * 1.45;
      boss.rotation.y = (army.x - b.x) * 0.04;
      boss.material.emissive.setRGB(...(b.hit > 0 ? [0.07, 0.045, 0.03] : [0, 0, 0]));
      const act = b.act;
      const raise = act && act.type !== 'charge' ? Math.min(1, act.time * 1.6) : 0;
      const swing = Math.sin(time * 4) * 0.25;
      boss.arms[0].rotation.x = raise ? -2.6 * raise : swing;
      boss.arms[1].rotation.x = act?.type === 'summon' || act?.type === 'rain' ? -2.6 * raise : -swing;
    }
    strips.forEach((s, i) => {
      const w = battle.warnings[i];
      s.visible = Boolean(w);
      if (!w) return;
      s.position.x = w.x;
      s.scale.x = w.half * 2;
      const t = 1 - w.time / w.total;
      s.material.opacity = 0.16 + t * 0.36 + Math.sin(time * 22) * 0.05;
    });

    moveDust(dt);
    moveStones(dt);

    // The camera leans a little with the army.
    const back = camera.userData.back ?? 20;
    const pitch = camera.aspect < 0.8 ? 0.77 : 0.7;
    depth += (Math.ceil(n / cols) * 0.46 - depth) * Math.min(1, dt * 2);
    const ahead = camera.aspect < 0.8 ? 8.6 - depth * 0.45 : 5.4 - depth * 0.5;
    shake = Math.max(0, shake - dt * 2.4);
    const jolt = calm ? 0 : shake * shake * 0.5;
    const lean = camera.aspect < 0.8 ? 0 : army.x * 0.12;
    camera.position.set(lean + Math.sin(time * 61) * jolt, Math.sin(pitch) * back + Math.sin(time * 47) * jolt, Math.cos(pitch) * back - ahead);
    camera.lookAt(lean, 0, -ahead);
    if (aimed) {
      camera.clearViewOffset();
      camera.updateMatrixWorld();
      const at = view.project(army.x * 0.3, 0.3, -depth / 2);
      // The real size: setViewOffset also sets the camera's aspect from it.
      const { width: w, height: hgt } = canvasSize;
      camera.setViewOffset(w, hgt, (at.x - aimed.x) * w, (at.y - aimed.y) * hgt, w, hgt);
    }
  }

  // ---- effects ----

  function puff(x, d, hue, n = 5, force = 1) {
    for (let i = 0; i < (calm ? Math.ceil(n / 2) : n); i += 1) {
      const p = dust[(dustAt = (dustAt + 1) % DUST)];
      const a = Math.random() * 6.3;
      const v = (1 + Math.random() * 2.4) * force;
      Object.assign(p, { x, y: 0.3 + Math.random() * 0.4, z: -d, vx: Math.cos(a) * v, vy: 2 + Math.random() * 3 * force, vz: Math.sin(a) * v, life: 0.5 + Math.random() * 0.3, size: (0.7 + Math.random() * 0.9) * force, hue });
    }
  }
  function moveDust(dt) {
    let n = 0;
    for (const p of dust) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vy -= 13 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.05, p.y + p.vy * dt);
      p.z += p.vz * dt;
      q.setFromEuler(e3.set(p.life * 9, p.life * 7, 0));
      dustMesh.setMatrixAt(n, m4.compose(v3.set(p.x, p.y, p.z), q, s3.setScalar(p.size * Math.min(1, p.life * 3.5))));
      dustMesh.setColorAt(n, tint.set(p.hue));
      n += 1;
    }
    dustMesh.count = n;
    dustMesh.instanceMatrix.needsUpdate = true;
    dustMesh.instanceColor.needsUpdate = true;
  }
  function ring(x, d, hue, size) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: hue, transparent: true, opacity: 0.8, depthWrite: false }));
    mesh.position.set(x, 0.08, -d);
    scene.add(mesh);
    rings.push({ mesh, life: 0.4, size });
  }
  function moveStones(dt) {
    for (let i = stones.length - 1; i >= 0; i -= 1) {
      const s = stones[i];
      s.t += dt / 0.45;
      if (s.t >= 1) {
        scene.remove(s.mesh);
        stones.splice(i, 1);
        puff(s.to.x, s.to.d, '#cdbb9a', 12, 1.3);
        ring(s.to.x, s.to.d, '#fff0c8', 2);
        continue;
      }
      s.mesh.position.set(s.x + (s.to.x - s.x) * s.t, 1 + Math.sin(s.t * Math.PI) * 4.5, 1.5 + (-s.to.d - 1.5) * s.t);
      s.mesh.rotation.x += dt * 9;
    }
    for (let i = rings.length - 1; i >= 0; i -= 1) {
      const r = rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mesh.material.dispose();
        rings.splice(i, 1);
        continue;
      }
      const t = 1 - r.life / 0.4;
      r.mesh.scale.setScalar(0.3 + t * r.size);
      r.mesh.material.opacity = 0.8 * (1 - t);
    }
  }

  const BLOOD = { grunt: '#d8525a', runner: '#f08a33', shield: '#a94a72', brute: '#9066b8' };
  function play(events, battle) {
    for (const ev of events) {
      if (ev.type === 'kill') puff(ev.x, ev.d, BLOOD[ev.kind], ev.kind === 'brute' ? 14 : 4, ev.kind === 'brute' ? 1.4 : 0.8);
      if (ev.type === 'bite') puff(ev.x, 0.3, '#4f86e8', 3, 0.8);
      if (ev.type === 'gain') ring(battle.army.x, 0, '#9fe8ff', 3);
      if (ev.type === 'reward') (puff(ev.x, ev.d, '#a9743f', 18, 1.5), ring(ev.x, ev.d, '#ffe08a', 3.2));
      if (ev.type === 'crash') (puff(ev.x, 0.5, '#a9743f', 18, 1.5), (shake = 0.8));
      if (ev.type === 'full') ring(ev.x, ev.d, '#ffd35a', 3.4);
      if (ev.type === 'slam') (puff(ev.x, 0, '#b9a483', 20, 1.6), ring(ev.x, 0, '#ff6b5c', 3.6), (shake = 1));
      if (ev.type === 'bossdown') (puff(ev.x, ev.d, '#ffd35a', 60, 2.2), ring(ev.x, ev.d, '#ffd35a', 7), (shake = 1.1));
      if (ev.type === 'stone') {
        const mesh = stoneMesh.clone();
        scene.add(mesh);
        const from = engines[Math.floor(Math.random() * engines.length)];
        if (from) from.kick = 1;
        stones.push({ mesh, x: from?.position.x ?? battle.army.x, to: { x: ev.x, d: ev.d }, t: 0 });
      }
    }
  }

  setRegion('meadow');
  return view;
}

function free(group) {
  group.traverse((o) => {
    o.geometry?.dispose();
    if (o.isInstancedMesh) o.dispose();
    if (o.material && !o.isInstancedMesh) (o.material.map?.dispose(), o.material.dispose());
  });
}
