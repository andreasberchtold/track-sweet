// Low-poly figures built from simple shapes (no model files to load).
// Each returns a THREE.Group standing on y = 0, facing +z, plus the parts
// that are animated.

import * as THREE from '../lib/three/three.module.min.js';

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, ...extra });

function mesh(geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

export const DEFAULT_LOOK = {
  hat: { shape: 'wizard', color: '#3d5bd6' },
  robe: { color: '#3d5bd6', trim: '#c58b3c' },
  boots: { color: '#2b2340' },
  amulet: null,
};

/**
 * The hero: a small mage with a staff; bolts leave from the staff's orb.
 * setLook({ hat, robe, boots, amulet }) dresses it (from equipped items or
 * chosen looks); a look with glow: true shines (legendary items).
 */
export function hero() {
  const group = new THREE.Group();
  const skin = mat('#f0c49c');
  const robeMat = mat(DEFAULT_LOOK.robe.color);
  const trimMat = mat(DEFAULT_LOOK.robe.trim);
  const bootMat = mat(DEFAULT_LOOK.boots.color);
  const pants = mat('#2b2340');

  const legGeo = new THREE.BoxGeometry(0.2, 0.5, 0.22);
  legGeo.translate(0, -0.25, 0); // swing from the hip
  const bootGeo = new THREE.BoxGeometry(0.24, 0.18, 0.32);
  bootGeo.translate(0, -0.44, 0.04);
  const legL = mesh(legGeo, pants, -0.14, 0.55, 0);
  const legR = mesh(legGeo, pants, 0.14, 0.55, 0);
  legL.add(mesh(bootGeo, bootMat));
  legR.add(mesh(bootGeo, bootMat));

  const body = mesh(new THREE.CapsuleGeometry(0.34, 0.45, 3, 8), robeMat, 0, 0.98, 0);
  const skirt = mesh(new THREE.ConeGeometry(0.46, 0.55, 10, 1, true), robeMat, 0, 0.62, 0);
  skirt.material.side = THREE.DoubleSide;
  const belt = mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.09, 10), trimMat, 0, 0.84, 0);
  const hem = mesh(new THREE.TorusGeometry(0.45, 0.035, 4, 14), trimMat, 0, 0.36, 0);
  hem.rotation.x = Math.PI / 2;
  const head = mesh(new THREE.IcosahedronGeometry(0.27, 1), skin, 0, 1.62, 0);
  const hatHolder = new THREE.Group();
  hatHolder.position.y = 1.62;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  gem.position.set(0, 1.18, 0.33);
  gem.visible = false;

  // The hand holds the weapon; it swings (melee) or flicks (staffs).
  const hand = new THREE.Group();
  hand.position.set(0.48, 0.95, 0.12);
  const tip = new THREE.Object3D(); // where bolts start

  group.add(legL, legR, body, skirt, belt, hem, head, hatHolder, gem, hand);

  let weapon = null;
  function setWeapon(type, colour) {
    if (weapon) {
      hand.remove(weapon);
      weapon.traverse((m) => m.isMesh && (m.geometry.dispose(), m.material.dispose()));
    }
    weapon = weaponModel(type, colour);
    weapon.add(tip);
    tip.position.copy(weapon.userData.tip);
    hand.add(weapon);
  }
  setWeapon('spark', '#c8bdff');

  let hat = null;
  function setLook(look) {
    const l = { ...DEFAULT_LOOK, ...look };
    robeMat.color.set(l.robe.color);
    trimMat.color.set(l.robe.trim);
    bootMat.color.set(l.boots.color);
    for (const [m, on] of [
      [robeMat, l.robe.glow],
      [trimMat, l.robe.glow],
      [bootMat, l.boots.glow],
    ]) {
      m.emissive.set(on ? m.color : '#000000');
      m.emissiveIntensity = on ? 0.35 : 0;
    }
    gem.visible = Boolean(l.amulet);
    if (l.amulet) {
      gem.material.color.set(l.amulet.gem);
      gem.scale.setScalar(l.amulet.glow ? 1.5 : 1);
    }
    if (hat) {
      hatHolder.remove(hat);
      hat.traverse((m) => m.isMesh && (m.geometry.dispose(), m.material.dispose()));
    }
    hat = l.hat ? hatModel(l.hat) : null;
    if (hat) hatHolder.add(hat);
  }
  setLook(DEFAULT_LOOK);
  return { group, legL, legR, hand, tip, setLook, setWeapon };
}

/**
 * A weapon in the hero's hand (the hand is at the origin): a staff with a
 * glowing orb, or a sword, axe or hammer. userData.tip is where bolts start.
 */
export function weaponModel(id, colour) {
  const g = new THREE.Group();
  const wood = mat('#7a4f2c');
  const metal = mat(colour, { roughness: 0.35, metalness: 0.6 });
  if (id === 'sword') {
    g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.28, 6), mat('#4a3020'), 0, 0, 0));
    g.add(mesh(new THREE.BoxGeometry(0.32, 0.05, 0.08), mat('#c9a64a', { metalness: 0.5, roughness: 0.4 }), 0, 0.15, 0));
    const blade = mesh(new THREE.BoxGeometry(0.09, 0.95, 0.025), metal, 0, 0.64, 0);
    g.add(blade, mesh(new THREE.ConeGeometry(0.064, 0.14, 4), metal, 0, 1.18, 0).rotateY(Math.PI / 4));
    g.rotation.x = 0.35;
    g.userData.tip = new THREE.Vector3(0, 1.1, 0);
  } else if (id === 'axe') {
    g.add(mesh(new THREE.CylinderGeometry(0.04, 0.045, 1.25, 6), wood, 0, 0.35, 0));
    const head = mesh(new THREE.BoxGeometry(0.42, 0.34, 0.05), metal, 0.2, 0.85, 0);
    g.add(head, mesh(new THREE.BoxGeometry(0.1, 0.16, 0.08), mat('#5a5560'), -0.04, 0.85, 0));
    g.rotation.x = 0.3;
    g.userData.tip = new THREE.Vector3(0.3, 0.85, 0);
  } else if (id === 'hammer') {
    g.add(mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.2, 6), wood, 0, 0.3, 0));
    g.add(mesh(new THREE.BoxGeometry(0.46, 0.28, 0.28), metal, 0, 0.92, 0), mesh(new THREE.BoxGeometry(0.5, 0.06, 0.32), mat('#5a5560'), 0, 0.92, 0));
    g.rotation.x = 0.3;
    g.userData.tip = new THREE.Vector3(0, 0.92, 0);
  } else {
    g.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.5, 6), wood, 0, 0, 0));
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), new THREE.MeshBasicMaterial({ color: colour }));
    orb.position.y = 0.8;
    g.add(orb);
    g.userData.tip = new THREE.Vector3(0, 0.8, 0);
  }
  return g;
}

/** A swing: a fading crescent on the ground in front of the hero, `arc` degrees wide. */
export function slashArc(colour, radius, arc) {
  const a = (arc * Math.PI) / 180;
  const m = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.45, radius, 28, 1, Math.PI / 2 - a / 2, a),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.7;
  return m;
}

/** A hat, sitting on a head at y = 0 (the head's centre). */
export function hatModel({ shape, color, gem, glow }) {
  const g = new THREE.Group();
  const m = mat(color, glow ? { emissive: color, emissiveIntensity: 0.4 } : {});
  const add = (geo, x, y, z, material = m) => {
    const piece = mesh(geo, material, x, y, z);
    g.add(piece);
    return piece;
  };
  const gemMat = gem ? new THREE.MeshBasicMaterial({ color: gem }) : null;
  switch (shape) {
    case 'hood': {
      // A cowl open at the face (the gap points forward, +z), with a pointed tip at the back.
      m.side = THREE.DoubleSide;
      const h = add(new THREE.SphereGeometry(0.34, 14, 10, Math.PI / 2 + 0.75, Math.PI * 2 - 1.5, 0, Math.PI / 1.45), 0, 0.02, -0.02);
      h.scale.set(1.05, 1.12, 1.08);
      const tip = add(new THREE.ConeGeometry(0.13, 0.42, 6), 0, 0.12, -0.36);
      tip.rotation.x = -2.2;
      add(new THREE.TorusGeometry(0.3, 0.05, 5, 14, Math.PI * 1.3), 0, -0.24, 0.02).rotation.set(Math.PI / 2, 0, -Math.PI * 0.15 + Math.PI);
      break;
    }
    case 'turban': {
      for (let i = 0; i < 3; i += 1) add(new THREE.TorusGeometry(0.25 - i * 0.04, 0.09, 6, 14), 0, 0.14 + i * 0.1, 0).rotation.x = Math.PI / 2 + (i - 1) * 0.15;
      add(new THREE.SphereGeometry(0.18, 10, 6), 0, 0.22, 0);
      if (gemMat) add(new THREE.OctahedronGeometry(0.07, 0), 0, 0.2, 0.28, gemMat);
      break;
    }
    case 'furcap': {
      add(new THREE.CylinderGeometry(0.29, 0.31, 0.3, 12), 0, 0.2, 0);
      add(new THREE.TorusGeometry(0.31, 0.08, 6, 14), 0, 0.07, 0).rotation.x = Math.PI / 2;
      add(new THREE.SphereGeometry(0.1, 8, 6), 0, 0.42, 0);
      break;
    }
    case 'witch': {
      add(new THREE.CylinderGeometry(0.55, 0.55, 0.04, 16), 0, 0.15, 0);
      const c1 = add(new THREE.ConeGeometry(0.3, 0.45, 9), 0, 0.38, 0);
      const c2 = add(new THREE.ConeGeometry(0.17, 0.4, 8), 0.06, 0.72, -0.08);
      c1.rotation.x = -0.1;
      c2.rotation.set(-0.5, 0, -0.35);
      if (gemMat) add(new THREE.OctahedronGeometry(0.06, 0), 0, 0.22, 0.3, gemMat);
      break;
    }
    case 'circlet': {
      add(new THREE.TorusGeometry(0.28, 0.035, 6, 18), 0, 0.12, 0).rotation.x = Math.PI / 2 - 0.15;
      if (gemMat) add(new THREE.OctahedronGeometry(0.08, 0), 0, 0.17, 0.28, gemMat);
      break;
    }
    case 'crown': {
      add(new THREE.CylinderGeometry(0.29, 0.29, 0.14, 12, 1, true), 0, 0.2, 0).material.side = THREE.DoubleSide;
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        add(new THREE.ConeGeometry(0.06, 0.2, 4), Math.cos(a) * 0.27, 0.36, Math.sin(a) * 0.27);
      }
      if (gemMat) add(new THREE.OctahedronGeometry(0.08, 0), 0, 0.2, 0.3, gemMat);
      break;
    }
    case 'horned': {
      const helm = add(new THREE.SphereGeometry(0.31, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.04, 0);
      helm.scale.y = 1.1;
      for (const side of [-1, 1]) {
        const horn = add(new THREE.ConeGeometry(0.07, 0.42, 6), side * 0.33, 0.25, 0);
        horn.rotation.z = side * -0.75;
      }
      break;
    }
    default: {
      // The wizard's pointed hat.
      add(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 12), 0, 0.14, 0);
      add(new THREE.ConeGeometry(0.34, 0.6, 9), 0, 0.42, -0.03).rotation.x = -0.18;
      if (gemMat) add(new THREE.OctahedronGeometry(0.06, 0), 0, 0.26, 0.29, gemMat);
    }
  }
  return g;
}

/** Loot on the ground: a beam of light in the rarity's colour and a small spinning item. */
export function lootDrop(colour) {
  const group = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.3, 3.5, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  beam.position.y = 1.75;
  const item = new THREE.Mesh(new THREE.OctahedronGeometry(0.25, 0), new THREE.MeshBasicMaterial({ color: colour }));
  item.position.y = 0.6;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.65, 24),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(beam, item, ring);
  return { group, item, beam };
}

/** A red circle on the ground that fills up before a boss's slam lands. */
export function slamWarning(radius) {
  const group = new THREE.Group();
  const edge = new THREE.Mesh(
    new THREE.RingGeometry(radius - 0.12, radius, 40),
    new THREE.MeshBasicMaterial({ color: '#ff4a4a', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
  );
  const fill = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 40),
    new THREE.MeshBasicMaterial({ color: '#ff4a4a', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }),
  );
  edge.rotation.x = fill.rotation.x = -Math.PI / 2;
  edge.position.y = 0.07;
  fill.position.y = 0.06;
  group.add(edge, fill);
  return { group, fill };
}

/** An enemy's shot: a glowing ball. */
export function enemyShot(colour, size) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), new THREE.MeshBasicMaterial({ color: '#ffffff' })));
  group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(size * 1.9, 1), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.55, depthWrite: false })));
  return group;
}

const LABEL_COLOURS = { easy: '#b9b4c9', even: '#ffffff', hard: '#ffb347', deadly: '#ff5c61' };

/** "Lv 5" above an enemy, coloured by how it compares to the hero. */
export function levelLabel() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 48;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
  sprite.scale.set(1.0, 0.375, 1);
  sprite.visible = false;
  function draw(level, rating) {
    const c = canvas.getContext('2d');
    c.clearRect(0, 0, 128, 48);
    c.font = '800 34px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 7;
    c.strokeStyle = 'rgba(20, 16, 34, 0.9)';
    c.strokeText(`Lv ${level}`, 64, 26);
    c.fillStyle = LABEL_COLOURS[rating];
    c.fillText(`Lv ${level}`, 64, 26);
    texture.needsUpdate = true;
  }
  return { sprite, draw };
}

/** A quiet text sign near the ground, for the respawn countdown of a camp. */
export function campTimer() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 48;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true, opacity: 0.8 }));
  sprite.scale.set(2.4, 0.45, 1);
  sprite.visible = false;
  let shown = '';
  function draw(text) {
    if (text === shown) return;
    shown = text;
    const c = canvas.getContext('2d');
    c.clearRect(0, 0, 256, 48);
    c.font = '700 26px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 6;
    c.strokeStyle = 'rgba(20, 16, 34, 0.75)';
    c.strokeText(text, 128, 25);
    c.fillStyle = '#e9e6f5';
    c.fillText(text, 128, 25);
    texture.needsUpdate = true;
  }
  return { sprite, draw };
}

/** An expanding ring on the ground where a fireball lands. */
export function splashRing(color, radius) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.7, radius, 32),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.06;
  return m;
}

/** A jagged lightning line through the given points (THREE.Vector3). */
export function lightning(points, color) {
  const jagged = [];
  points.forEach((p, i) => {
    jagged.push(p.clone());
    const next = points[i + 1];
    if (!next) return;
    for (let k = 1; k < 4; k += 1) {
      const q = p.clone().lerp(next, k / 4);
      q.x += (Math.random() - 0.5) * 0.5;
      q.y += (Math.random() - 0.5) * 0.4;
      q.z += (Math.random() - 0.5) * 0.5;
      jagged.push(q);
    }
  });
  const geometry = new THREE.BufferGeometry().setFromPoints(jagged);
  return new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 }));
}

/** A health bar that floats above an enemy; turn it to the camera each frame. */
export function healthBar(width = 1) {
  const group = new THREE.Group();
  const back = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.06, 0.16), new THREE.MeshBasicMaterial({ color: '#1b1630' }));
  const fillGeo = new THREE.PlaneGeometry(width, 0.1);
  fillGeo.translate(width / 2, 0, 0); // scale from the left end
  const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: '#e5484d' }));
  fill.position.set(-width / 2, 0, 0.01);
  group.add(back, fill);
  group.visible = false;
  return { group, fill };
}

/** A magic bolt: a bright core in a soft glow in the staff's colour. */
export function bolt(color = '#9d8cff', size = 1) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.14 * size, 1), new THREE.MeshBasicMaterial({ color: '#ffffff' })));
  group.add(
    new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.3 * size, 1),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false }),
    ),
  );
  return group;
}

/** A treasure chest: wooden box with gold bands; a gold glint above while it is closed. */
export function chestModel() {
  const group = new THREE.Group();
  const wood = mat('#7a4a28');
  const gold = mat('#e2b347', { metalness: 0.5, roughness: 0.35 });
  group.add(mesh(new THREE.BoxGeometry(1.1, 0.55, 0.7), wood, 0, 0.28, 0));
  for (const x of [-0.4, 0.4]) group.add(mesh(new THREE.BoxGeometry(0.08, 0.57, 0.72), gold, x, 0.28, 0));
  const lid = new THREE.Group();
  lid.position.set(0, 0.55, -0.35); // hinged at the back
  const top = mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.1, 10, 1, false, 0, Math.PI), wood, 0, 0, 0.35);
  top.rotation.z = Math.PI / 2;
  lid.add(top, mesh(new THREE.BoxGeometry(0.16, 0.12, 0.08), gold, 0, 0.02, 0.72));
  group.add(lid);
  const glint = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: '#ffe38a' }));
  glint.position.y = 1.5;
  group.add(glint);
  return { group, lid, glint };
}
