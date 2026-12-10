// The hero: a young mage in storybook proportions. Two parts change:
//   setAppearance({ body, skin, hair, hairColour, eyes, beard, ears, glasses })
//       the person (appearance.js), rebuilt when changed;
//   setLook({ hat, robe, boots, amulet })
//       what the gear looks like (colours, the hat, the amulet's gem).
// Facing +z, standing on y = 0. legL/legR swing from the hips (the boots peek
// out under the robe), hand holds the weapon, tip is where bolts start.

import * as THREE from '../lib/three/three.module.min.js';
import { DEFAULT_LOOK, hatModel, weaponModel } from './models.js';
import { DEFAULT_APPEARANCE } from './appearance.js';

const soft = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.68, ...extra });
const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });
const sphere = (r, s = 20) => new THREE.SphereGeometry(r, s, Math.round(s * 0.7));

function mesh(geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
function blob(parent, r, material, x, y, z, sx = 1, sy = 1, sz = 1, rot = null, segments = 16) {
  const m = mesh(sphere(r, segments), material, x, y, z);
  m.scale.set(sx, sy, sz);
  if (rot) m.rotation.set(...rot);
  parent.add(m);
  return m;
}
/**
 * Bakes the meshes under `roots` into one mesh per material, as children of
 * `parent`: a hundred small parts become a dozen draw calls.
 */
function mergeInto(parent, roots) {
  parent.updateMatrixWorld(true);
  const inverse = parent.matrixWorld.clone().invert();
  const byMaterial = new Map();
  const matrix = new THREE.Matrix4();
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(matrix.multiplyMatrices(inverse, o.matrixWorld));
      if (!byMaterial.has(o.material)) byMaterial.set(o.material, []);
      byMaterial.get(o.material).push(g);
      o.geometry.dispose();
    });
    root.parent?.remove(root);
  }
  for (const [material, parts] of byMaterial) {
    const count = parts.reduce((n, g) => n + g.attributes.position.count, 0);
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    let at = 0;
    for (const g of parts) {
      position.set(g.attributes.position.array, at * 3);
      normal.set(g.attributes.normal.array, at * 3);
      at += g.attributes.position.count;
      g.dispose();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = !material.transparent && material.type !== 'MeshBasicMaterial';
    parent.add(m);
  }
}

const shade = (hex, k) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

// The robe's outline, bottom to top: [radius, height 0..1 of the robe].
const PROFILE = [
  [0.44, 0],
  [0.4, 0.1],
  [0.31, 0.5],
  [0.28, 0.78],
  [0.25, 0.92],
  [0.15, 1],
  [0.001, 1.03],
];
const ROBE = { y0: 0.24, y1: 1.12 };
const robeY = (t) => ROBE.y0 + (ROBE.y1 - ROBE.y0) * t;
function robeR(t) {
  for (let i = 1; i < PROFILE.length; i += 1) {
    if (PROFILE[i][1] >= t) {
      const [r0, t0] = PROFILE[i - 1];
      const [r1, t1] = PROFILE[i];
      return r0 + ((t - t0) / (t1 - t0)) * (r1 - r0);
    }
  }
  return 0.25;
}
const robeCurve = (k = 1) => new THREE.SplineCurve(PROFILE.map(([r, t]) => new THREE.Vector2(r * k, robeY(t)))).getPoints(28);

export function hero() {
  const group = new THREE.Group();
  const robeMat = soft(DEFAULT_LOOK.robe.color);
  const underMat = soft(shade(DEFAULT_LOOK.robe.color, 0.62));
  const trimMat = soft(DEFAULT_LOOK.robe.trim, { roughness: 0.45, metalness: 0.25 });
  const bootMat = soft(DEFAULT_LOOK.boots.color);
  const leather = soft('#6a4228');
  const gold = soft('#e8b84a', { metalness: 0.6, roughness: 0.3 });
  const skinMat = soft(DEFAULT_APPEARANCE.skin);

  // ---- legs and boots (swing from the hips) ----
  const legs = [-1, 1].map((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.13, 0.5, 0);
    leg.add(mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.36, 10), soft('#2b2340'), 0, -0.2, 0));
    leg.add(mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.2, 12), bootMat, 0, -0.36, 0.01)); // the shaft
    const foot = blob(leg, 0.11, bootMat, 0, -0.44, 0.06, 0.92, 0.6, 1.45);
    foot.receiveShadow = true;
    blob(leg, 0.11, soft('#2a2022'), 0, -0.48, 0.06, 0.95, 0.22, 1.5); // the sole
    const cuff = mesh(new THREE.TorusGeometry(0.09, 0.022, 6, 16), trimMat, 0, -0.27, 0.01);
    cuff.rotation.x = Math.PI / 2;
    leg.add(cuff);
    group.add(leg);
    return leg;
  });

  // ---- the robe ----
  const robe = mesh(new THREE.LatheGeometry(robeCurve(), 36), robeMat);
  // A front panel of darker cloth between two trim lines, from the belt down.
  // (A lathe's angle 0 faces +z, the front.)
  const panelAngle = 0.42;
  const lower = (k) => robeCurve(k).filter((p) => p.y < robeY(0.53));
  const panel = mesh(new THREE.LatheGeometry(lower(1.012), 12, -panelAngle / 2, panelAngle), underMat);
  const lines = [-1, 1].map((s) => mesh(new THREE.LatheGeometry(lower(1.02), 3, s > 0 ? panelAngle / 2 : -panelAngle / 2 - 0.04, 0.04), trimMat));
  const hem = mesh(new THREE.TorusGeometry(0.44, 0.03, 8, 40), trimMat, 0, ROBE.y0 + 0.02, 0);
  hem.rotation.x = Math.PI / 2;
  const hem2 = mesh(new THREE.TorusGeometry(robeR(0.08) + 0.004, 0.012, 6, 40), trimMat, 0, robeY(0.08), 0);
  hem2.rotation.x = Math.PI / 2;
  const beltY = robeY(0.55);
  const beltR = robeR(0.55) + 0.012;
  const belt = mesh(new THREE.CylinderGeometry(beltR, beltR + 0.006, 0.075, 36, 1, true), leather);
  belt.position.y = beltY;
  belt.material.side = THREE.DoubleSide;
  const buckle = mesh(new THREE.TorusGeometry(0.04, 0.012, 6, 4), gold, 0, beltY, beltR + 0.01);
  buckle.rotation.z = Math.PI / 4;
  // A pouch on the left hip and a little bottle on the right.
  const pouch = new THREE.Group();
  pouch.add(mesh(new THREE.BoxGeometry(0.13, 0.13, 0.07), leather, 0, -0.06, 0), mesh(new THREE.BoxGeometry(0.14, 0.05, 0.08), soft('#7d5233'), 0, 0.0, 0.005), mesh(sphere(0.014, 8), gold, 0, -0.02, 0.045));
  pouch.position.set(-Math.sin(0.75) * (beltR + 0.03), beltY, Math.cos(0.75) * (beltR + 0.03));
  pouch.rotation.y = -0.75;
  const bottle = new THREE.Group();
  bottle.add(mesh(sphere(0.045, 12), soft('#7df0c8', { roughness: 0.15, transparent: true, opacity: 0.85 }), 0, -0.07, 0), mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.05, 8), soft('#7df0c8', { roughness: 0.15 }), 0, -0.02, 0), mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 8), leather, 0, 0.01, 0));
  bottle.position.set(Math.sin(0.9) * (beltR + 0.04), beltY, Math.cos(0.9) * (beltR + 0.04));
  // A folded collar, and a V of trim down to the chest.
  const capeTop = robeY(0.97);
  const collar = mesh(new THREE.TorusGeometry(0.12, 0.032, 8, 20), trimMat, 0, capeTop + 0.02, 0.005);
  collar.rotation.x = Math.PI / 2 - 0.25;
  const sleeveMat = robeMat.clone();
  sleeveMat.side = THREE.DoubleSide;
  const cape = { material: sleeveMat };
  const vee = [-1, 1].map((s) => {
    const v = mesh(new THREE.BoxGeometry(0.03, 0.2, 0.02), trimMat, s * 0.045, capeTop - 0.075, robeR(0.9) + 0.012);
    v.rotation.z = -s * 0.42;
    v.rotation.x = -0.35;
    return v;
  });
  group.add(robe, panel, ...lines, hem, hem2, belt, buckle, pouch, bottle, collar, ...vee);

  // ---- arms: wide sleeves with trim at the cuffs, round hands ----
  const sleeve = (side) => {
    const s = new THREE.Group();
    s.position.set(side * 0.27, 1.0, 0.02);
    s.rotation.z = side * 0.42;
    s.rotation.x = -0.12;
    s.add(mesh(new THREE.CylinderGeometry(0.075, 0.12, 0.42, 14, 1, true), robeMat, 0, -0.2, 0));
    s.children[0].material = cape.material;
    const c = mesh(new THREE.TorusGeometry(0.115, 0.022, 6, 18), trimMat, 0, -0.41, 0);
    c.rotation.x = Math.PI / 2;
    s.add(c);
    group.add(s);
  };
  sleeve(-1);
  sleeve(1);
  const handGeo = sphere(0.068, 14);
  const thumbGeo = sphere(0.03, 8);
  const leftHand = new THREE.Group();
  leftHand.position.set(-0.45, 0.62, 0.04);
  leftHand.add(mesh(handGeo, skinMat), mesh(thumbGeo, skinMat, 0.04, 0.03, 0.04));
  // The right hand holds the weapon; it swings (melee) or flicks (staffs).
  const hand = new THREE.Group();
  hand.position.set(0.45, 0.62, 0.1);
  hand.add(mesh(handGeo, skinMat), mesh(thumbGeo, skinMat, -0.04, 0.03, 0.04));
  const tip = new THREE.Object3D();
  group.add(leftHand, hand);
  const neck = mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.16, 12), skinMat, 0, 1.17, 0);
  group.add(neck);
  // Everything that does not move on its own: one mesh per material.
  const body = new THREE.Group();
  group.add(body);
  mergeInto(body, group.children.filter((c) => c !== body && !legs.includes(c) && c !== hand));
  for (const leg of legs) {
    const parts = [...leg.children];
    mergeInto(leg, parts);
  }

  // ---- amulet: a chain and a gem on the chest ----
  const amulet = new THREE.Group();
  const chain = mesh(new THREE.TorusGeometry(0.17, 0.007, 4, 24), gold, 0, capeTop - 0.06, 0.03);
  chain.rotation.x = Math.PI / 2 - 0.75;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), basic('#ffffff'));
  gem.position.set(0, capeTop - 0.22, robeR(0.8) + 0.05);
  const setting = mesh(new THREE.TorusGeometry(0.05, 0.01, 4, 12), gold, 0, capeTop - 0.22, robeR(0.8) + 0.045);
  amulet.add(chain, gem, setting);
  amulet.visible = false;
  group.add(amulet);

  // ---- the head (rebuilt when the appearance changes) ----
  const HEAD_Y = 1.45;
  let head = null;
  const hatHolder = new THREE.Group();
  group.add(hatHolder);

  function buildHead(app) {
    if (head) {
      group.remove(head);
      head.traverse((m) => m.isMesh && (m.geometry.dispose(), m.material !== skinMat && m.material.dispose()));
      head = null;
    }
    head = new THREE.Group();
    head.position.y = HEAD_Y;
    const female = app.body === 'f';
    const r = 0.29;
    const hairMat = soft(app.hairColour, { roughness: 0.55 });
    const skull = mesh(sphere(r, 32), skinMat);
    skull.scale.set(female ? 0.93 : 0.96, 1.06, 1);
    head.add(skull);

    // Ears.
    for (const s of [-1, 1]) {
      if (app.ears === 'elf') {
        const ear = mesh(new THREE.ConeGeometry(0.05, 0.26, 8), skinMat, s * 0.3, 0.05, -0.02);
        ear.rotation.z = -s * 1.1;
        ear.rotation.y = s * 0.3;
        head.add(ear);
      } else {
        blob(head, 0.06, skinMat, s * 0.27, -0.01, -0.01, 0.45, 0.95, 0.8);
      }
    }

    // Eyes: white, iris, pupil, highlight, a lid line; lashes for female.
    const eyeY = 0.0;
    const eyeZ = 0.255;
    const sx = 0.105;
    const white = soft('#fbf7f2', { roughness: 0.3 });
    const iris = soft(app.eyes, { roughness: 0.3 });
    const pupil = basic('#120d18');
    const lid = basic(shade(app.skin, 0.55));
    for (const s of [-1, 1]) {
      const e = blob(head, 0.046, white, s * sx, eyeY, eyeZ, 1, 1.15, 0.5, null, 16);
      e.rotation.y = s * 0.25;
      blob(head, 0.035, iris, s * (sx - 0.003), eyeY - 0.006, eyeZ + 0.019, 1, 1.15, 0.5, null, 14);
      blob(head, 0.019, pupil, s * (sx - 0.004), eyeY - 0.006, eyeZ + 0.031, 1, 1.12, 0.5, null, 10);
      blob(head, 0.01, basic('#ffffff'), s * (sx - 0.004) - 0.013, eyeY + 0.012, eyeZ + 0.037, 1, 1, 0.5, null, 8);
      const top = mesh(new THREE.TorusGeometry(0.047, 0.008, 4, 14, Math.PI * 0.9), lid, s * sx, eyeY + 0.006, eyeZ + 0.014);
      top.rotation.z = Math.PI * 0.05;
      top.rotation.y = s * 0.25;
      head.add(top);
      if (female) {
        const lash = mesh(new THREE.BoxGeometry(0.035, 0.011, 0.01), basic('#1a1218'), s * (sx + 0.05), eyeY + 0.05, eyeZ - 0.005);
        lash.rotation.z = s * 0.6;
        head.add(lash);
      }
      // Brows in the hair's colour (darker for very light hair).
      const browCol = new THREE.Color(app.hairColour).getHSL({}).l > 0.7 ? shade(app.hairColour, 0.75) : app.hairColour;
      const brow = mesh(new THREE.BoxGeometry(female ? 0.075 : 0.088, female ? 0.014 : 0.022, 0.018), soft(browCol), s * sx, eyeY + 0.085, eyeZ + 0.01);
      brow.rotation.z = -s * (female ? 0.16 : 0.06);
      brow.rotation.y = s * 0.25;
      head.add(brow);
      // Cheeks.
      const c = mesh(new THREE.CircleGeometry(0.04, 14), basic('#ff8a8a', { transparent: true, opacity: female ? 0.4 : 0.22 }), s * 0.16, -0.075, 0.238);
      c.rotation.y = s * 0.55;
      head.add(c);
    }
    // Nose and mouth.
    blob(head, 0.032, soft(shade(app.skin, 0.88)), 0, -0.045, 0.285, 0.9, 1, 0.8);
    const mouth = mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 14, Math.PI), basic(female ? '#b8506a' : '#7a3a40'), 0, -0.125, 0.262);
    mouth.rotation.z = Math.PI;
    head.add(mouth);

    // Facial hair.
    const beardMat = hairMat;
    if (app.beard === 'stubble') {
      const s = blob(head, r * 0.82, soft(shade(app.skin, 0.72), { transparent: true, opacity: 0.45 }), 0, -0.12, 0.05, 1.02, 0.72, 0.98, null, 24);
      s.renderOrder = 1;
    }
    if (app.beard === 'moustache' || app.beard === 'goatee' || app.beard === 'full') {
      for (const s of [-1, 1]) blob(head, 0.05, beardMat, s * 0.04, -0.085, 0.275, 1.25, 0.5, 0.6, [0, 0, s * -0.35]);
    }
    if (app.beard === 'goatee') blob(head, 0.06, beardMat, 0, -0.2, 0.22, 1, 1.15, 0.8);
    if (app.beard === 'full') {
      blob(head, 0.24, beardMat, 0, -0.17, 0.08, 1.1, 0.85, 0.9, null, 20);
      for (const s of [-1, 1]) blob(head, 0.1, beardMat, s * 0.2, -0.06, 0.05, 0.7, 1.4, 0.9);
    }

    // Glasses.
    if (app.glasses) {
      const rim = soft('#c9a64a', { metalness: 0.6, roughness: 0.3 });
      for (const s of [-1, 1]) {
        const g = mesh(new THREE.TorusGeometry(0.062, 0.009, 6, 20), rim, s * sx, eyeY, eyeZ + 0.045);
        head.add(g);
        const arm = mesh(new THREE.BoxGeometry(0.008, 0.008, 0.26), rim, s * 0.26, eyeY + 0.01, 0.12);
        head.add(arm);
      }
      head.add(mesh(new THREE.BoxGeometry(0.07, 0.01, 0.01), rim, 0, eyeY + 0.01, eyeZ + 0.05));
    }

    hair(head, app.hair, r, hairMat, female);
    group.add(head);
    mergeInto(head, [...head.children]);
  }

  /** Hair styles, built from rounded pieces around the head. */
  function hair(parent, style, r, m, female) {
    if (style === 'bald') return;
    const cap = mesh(new THREE.SphereGeometry(r * 1.07, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.5), m);
    cap.rotation.x = -0.34; // tipped back: the forehead shows
    cap.scale.set(female ? 0.97 : 1, 1.04, 1);
    parent.add(cap);
    blob(parent, r * 0.98, m, 0, -0.03, -0.1, 1.02, 1, 0.9); // the back of the head
    if (style === 'short' || style === 'spiky') {
      // Tousled chunks on top, a fringe swept to one side.
      for (let i = 0; i < 7; i += 1) {
        const a = -0.9 + i * 0.3;
        blob(parent, 0.11, m, Math.sin(a) * 0.17, 0.25 - Math.abs(a) * 0.05, Math.cos(a) * 0.14, 1.2, 0.6, 1, [0.6, a, 0.3]);
      }
      blob(parent, 0.1, m, 0.08, 0.2, 0.22, 1.5, 0.5, 0.8, [0.9, 0.3, 0.4]);
      if (style === 'spiky') {
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2;
          const spike = mesh(new THREE.ConeGeometry(0.075, 0.22, 7), m, Math.sin(a) * 0.14, 0.3, Math.cos(a) * 0.14 - 0.03);
          spike.rotation.set(Math.cos(a) * 0.85, 0, -Math.sin(a) * 0.85);
          parent.add(spike);
        }
      }
      // Sideburns.
      for (const s of [-1, 1]) blob(parent, 0.05, m, s * 0.255, -0.02, 0.06, 0.5, 1.2, 0.8);
      return;
    }
    // Longer styles: bangs across the forehead.
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 4 - 0.5) * 1.1;
      blob(parent, r * 0.36, m, Math.sin(a) * r * 0.9, r * 0.5 - Math.abs(a) * r * 0.22, Math.cos(a) * r * 0.82, 1, 0.75, 0.6, [0.5, a, 0]);
    }
    for (const s of [-1, 1]) blob(parent, 0.07, m, s * 0.26, -0.06, 0.08, 0.6, 1.5, 0.8); // locks beside the face
    if (style === 'ponytail') {
      blob(parent, 0.045, soft('#e0a23c'), 0, 0.2, -0.27);
      for (let k = 0; k < 5; k += 1) blob(parent, 0.095 - k * 0.012, m, 0, 0.17 - k * 0.11, -0.33 - k * 0.035 + k * k * 0.006, 1, 1.3, 1);
    } else if (style === 'bun') {
      blob(parent, 0.13, m, 0, 0.2, -0.22);
      parent.add(mesh(new THREE.TorusGeometry(0.1, 0.018, 6, 16), soft('#e0a23c'), 0, 0.17, -0.16).rotateX(-0.9));
    } else if (style === 'long') {
      blob(parent, 0.3, m, 0, -0.3, -0.12, 1, 1.55, 0.55);
      for (const s of [-1, 1]) blob(parent, 0.08, m, s * 0.24, -0.25, 0.04, 0.8, 2, 0.8);
    } else if (style === 'braids') {
      for (const s of [-1, 1]) {
        for (let k = 0; k < 5; k += 1) blob(parent, 0.065 - k * 0.005, m, s * (0.25 + k * 0.006), -0.12 - k * 0.1, -0.02 - k * 0.012, 1, 1.15, 1);
        blob(parent, 0.035, soft('#e0a23c'), s * 0.28, -0.62, -0.08);
      }
    }
  }

  let weapon = null;
  function setWeapon(type, colour) {
    if (weapon) {
      hand.remove(weapon);
      weapon.traverse((m) => m.isMesh && (m.geometry.dispose(), m.material.dispose()));
    }
    weapon = weaponModel(type, colour);
    weapon.scale.setScalar(0.92);
    weapon.add(tip);
    tip.position.copy(weapon.userData.tip);
    hand.add(weapon);
  }
  setWeapon('spark', '#c8bdff');

  let hat = null;
  function setLook(look) {
    const l = { ...DEFAULT_LOOK, ...look };
    robeMat.color.set(l.robe.color);
    cape.material.color.set(l.robe.color);
    underMat.color.set(shade(l.robe.color, 0.62));
    trimMat.color.set(l.robe.trim);
    bootMat.color.set(l.boots.color);
    for (const [m, on] of [
      [robeMat, l.robe.glow],
      [cape.material, l.robe.glow],
      [trimMat, l.robe.glow],
      [bootMat, l.boots.glow],
    ]) {
      m.emissive.set(on ? m.color : '#000000');
      m.emissiveIntensity = on ? 0.35 : 0;
    }
    amulet.visible = Boolean(l.amulet);
    if (l.amulet) {
      gem.material.color.set(l.amulet.gem);
      gem.scale.setScalar(l.amulet.glow ? 1.4 : 1);
    }
    if (hat) {
      hatHolder.remove(hat);
      hat.traverse((m) => m.isMesh && (m.geometry.dispose(), m.material.dispose()));
    }
    hat = l.hat ? hatModel(l.hat) : null;
    if (hat) {
      hatHolder.add(hat);
      const hood = l.hat.shape === 'hood';
      hatHolder.position.y = HEAD_Y + (hood ? 0.01 : 0.07);
      hatHolder.scale.setScalar(hood ? 0.98 : 1.12);
    }
  }

  let current = null;
  function setAppearance(app) {
    const a = { ...DEFAULT_APPEARANCE, ...app };
    const key = JSON.stringify(a);
    if (key === current) return;
    current = key;
    skinMat.color.set(a.skin);
    buildHead(a);
  }

  setAppearance(DEFAULT_APPEARANCE);
  setLook(DEFAULT_LOOK);
  return { group, legL: legs[0], legR: legs[1], hand, tip, setLook, setWeapon, setAppearance };
}
