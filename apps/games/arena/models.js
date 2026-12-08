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

/** The hero: a small mage with a staff; bolts leave from the staff's orb. */
export function hero() {
  const group = new THREE.Group();
  const tunic = mat('#3d5bd6');
  const skin = mat('#f0c49c');
  const dark = mat('#2b2340');

  const legGeo = new THREE.BoxGeometry(0.2, 0.5, 0.22);
  legGeo.translate(0, -0.25, 0); // swing from the hip
  const legL = mesh(legGeo, dark, -0.14, 0.55, 0);
  const legR = mesh(legGeo, dark, 0.14, 0.55, 0);

  const body = mesh(new THREE.CapsuleGeometry(0.34, 0.45, 3, 8), tunic, 0, 0.98, 0);
  const belt = mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 8), mat('#c58b3c'), 0, 0.82, 0);
  const head = mesh(new THREE.IcosahedronGeometry(0.27, 1), skin, 0, 1.62, 0);
  const hat = mesh(new THREE.ConeGeometry(0.34, 0.6, 7), tunic, 0, 2.0, -0.03);
  hat.rotation.x = -0.18;
  const brim = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 10), tunic, 0, 1.76, 0);

  const staff = new THREE.Group();
  staff.position.set(0.48, 0.95, 0.12);
  staff.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.5, 6), mat('#7a4f2c'), 0, 0, 0));
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), new THREE.MeshBasicMaterial({ color: '#c8bdff' }));
  orb.position.y = 0.8;
  staff.add(orb);

  group.add(legL, legR, body, belt, head, hat, brim, staff);
  return { group, legL, legR, staff, orb };
}

/** A slime: a squashed jelly with eyes that bobs along. */
export function slime(color = '#7fcf5a') {
  const group = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(0.6, 14, 10), mat(color, { roughness: 0.35, flatShading: false }), 0, 0.42, 0);
  body.scale.y = 0.75;
  const eye = new THREE.MeshBasicMaterial({ color: '#1b1630' });
  const eyeGeo = new THREE.SphereGeometry(0.08, 8, 6);
  group.add(body, mesh(eyeGeo, eye, -0.2, 0.55, 0.48), mesh(eyeGeo, eye, 0.2, 0.55, 0.48));
  return { group, body, materials: [body.material] };
}

/** A boar: a heavy block with tusks. */
export function boar() {
  const group = new THREE.Group();
  const hide = mat('#8c4a32');
  const body = mesh(new THREE.BoxGeometry(1.0, 0.8, 1.5), hide, 0, 0.75, 0);
  const head = mesh(new THREE.BoxGeometry(0.7, 0.6, 0.6), hide, 0, 0.8, 0.95);
  const snout = mesh(new THREE.BoxGeometry(0.4, 0.3, 0.2), mat('#c98a74'), 0, 0.7, 1.3);
  const tusk = mat('#f3ead7');
  const tuskGeo = new THREE.ConeGeometry(0.06, 0.3, 5);
  const tuskL = mesh(tuskGeo, tusk, -0.25, 0.65, 1.3);
  const tuskR = mesh(tuskGeo, tusk, 0.25, 0.65, 1.3);
  tuskL.rotation.x = tuskR.rotation.x = -1.1;
  const legGeo = new THREE.BoxGeometry(0.22, 0.4, 0.22);
  const legs = [
    [-0.35, 0.5],
    [0.35, 0.5],
    [-0.35, -0.5],
    [0.35, -0.5],
  ].map(([x, z]) => mesh(legGeo, mat('#5a2f22'), x, 0.2, z));
  group.add(body, head, snout, tuskL, tuskR, ...legs);
  return { group, body, materials: [hide] };
}

/** A golem: stacked stones with glowing eyes. */
export function golem() {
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
  const head = rock(0.38, 0, 2.15, 0.15, dark);
  const armL = rock(0.36, -0.95, 1.2, 0.1, dark);
  const armR = rock(0.36, 0.95, 1.2, 0.1, dark);
  const legL = rock(0.32, -0.38, 0.35, 0);
  const legR = rock(0.32, 0.38, 0.35, 0);
  const eyes = new THREE.MeshBasicMaterial({ color: '#ffb347' });
  const eyeGeo = new THREE.BoxGeometry(0.1, 0.06, 0.05);
  const eyeL = new THREE.Mesh(eyeGeo, eyes);
  const eyeR = new THREE.Mesh(eyeGeo, eyes);
  eyeL.position.set(-0.13, 2.18, 0.5);
  eyeR.position.set(0.13, 2.18, 0.5);
  group.add(body, head, armL, armR, legL, legR, eyeL, eyeR);
  return { group, body, materials: [stone, dark] };
}

/** A staff lying on the ground, waiting to be picked up. */
export function staffPickup(color) {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  spin.position.y = 0.7;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.3, 6), mat('#7a4f2c'));
  shaft.rotation.z = Math.PI / 2.6;
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 1), new THREE.MeshBasicMaterial({ color }));
  orb.position.set(0.48, 0.34, 0);
  spin.add(shaft, orb);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.75, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(spin, ring);
  return { group, spin, ring };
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
