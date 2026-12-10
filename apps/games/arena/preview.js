// A small 3D view of the hero (Hero screen, merchant, choosing a hero): drag to turn it
// around; it turns slowly by itself when left alone. It has its own little
// renderer and is freed when the tab or the screen closes.

import * as THREE from '../lib/three/three.module.min.js';
import { hero } from './herofigure.js';

export function createPreview() {
  const canvas = document.createElement('canvas');
  canvas.className = 'ar-preview__canvas';
  canvas.setAttribute('aria-label', 'Your hero. Drag to turn around.');
  canvas.setAttribute('role', 'img');
  const element = document.createElement('div');
  element.className = 'ar-preview';
  element.append(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#e8e4ff', '#3a3058', 2.2));
  const key = new THREE.DirectionalLight('#fff4e0', 2.2);
  key.position.set(2, 4, 3);
  const rim = new THREE.DirectionalLight('#9d8cff', 1.6);
  rim.position.set(-3, 2.5, -3);
  scene.add(key, rim);
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.16, 32), new THREE.MeshStandardMaterial({ color: '#2a2342', roughness: 0.6 }));
  pedestal.position.y = -0.08;
  scene.add(pedestal);
  const figure = hero();
  scene.add(figure.group);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  camera.position.set(0, 1.55, 4.3);
  camera.lookAt(0, 1.05, 0);

  let angle = 0.5;
  let drag = null;
  let idleFor = 10;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { id: e.pointerId, x: e.clientX };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    angle += (e.clientX - drag.x) * 0.012;
    drag.x = e.clientX;
    idleFor = 0;
  });
  const end = () => (drag = null);
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  const resizer = new ResizeObserver(() => {
    const { width, height } = element.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  });
  resizer.observe(element);

  let last = performance.now();
  let raf = requestAnimationFrame(function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    idleFor += dt;
    if (!drag && idleFor > 2.5) angle += dt * 0.5;
    figure.group.rotation.y = angle;
    renderer.render(scene, camera);
  });

  return {
    element,
    update(look, weapon, colour, appearance) {
      if (appearance) figure.setAppearance(appearance);
      figure.setLook(look);
      figure.setWeapon(weapon, colour);
    },
    dispose() {
      cancelAnimationFrame(raf);
      resizer.disconnect();
      scene.traverse((m) => {
        if (m.isMesh) {
          m.geometry.dispose();
          m.material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      element.remove();
    },
  };
}
