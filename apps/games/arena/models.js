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

/** A magic bolt: a bright core in a soft glow. */
export function bolt() {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 1), new THREE.MeshBasicMaterial({ color: '#ffffff' })));
  group.add(
    new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.3, 1),
      new THREE.MeshBasicMaterial({ color: '#9d8cff', transparent: true, opacity: 0.45, depthWrite: false }),
    ),
  );
  return group;
}
