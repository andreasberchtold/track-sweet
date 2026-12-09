// A small round map in the corner: the world's rings, camps coloured by how
// hard they are for you, the boss, the gates, the merchant and the hero.

import { WORLD_RADIUS, difficulty } from './logic.js';

const COLOURS = { easy: '#9a94b0', even: '#ffffff', hard: '#ffb347', deadly: '#ff5c61' };

export function createMinimap(canvas) {
  const size = 132;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = canvas.height = size * ratio;
  const g = canvas.getContext('2d');
  g.scale(ratio, ratio);
  const c = size / 2;
  const k = (c - 6) / WORLD_RADIUS;
  const px = (x) => c + x * k;
  const pz = (z) => c + z * k;

  return function draw({ enemies, boss, gates, merchant, hero, level, tint }) {
    g.clearRect(0, 0, size, size);
    g.save();
    g.beginPath();
    g.arc(c, c, c - 2, 0, Math.PI * 2);
    g.fillStyle = 'rgba(20, 16, 34, 0.7)';
    g.fill();
    g.clip();
    g.strokeStyle = tint;
    g.globalAlpha = 0.35;
    g.lineWidth = 1;
    for (const r of [10, 20, 33, WORLD_RADIUS]) {
      g.beginPath();
      g.arc(c, c, r * k, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      g.fillStyle = COLOURS[difficulty(e.level, level)];
      g.fillRect(px(e.x) - 1.2, pz(e.z) - 1.2, 2.4, 2.4);
    }
    for (const gate of gates) {
      g.fillStyle = gate.open ? gate.colour : '#5a5568';
      g.fillRect(px(gate.x) - 3, pz(gate.z) - 3, 6, 6);
    }
    if (merchant) {
      g.fillStyle = '#f2c14e';
      g.beginPath();
      g.arc(px(merchant.x), pz(merchant.z), 3, 0, Math.PI * 2);
      g.fill();
    }
    if (boss && boss.state !== 'dead') {
      g.fillStyle = COLOURS[difficulty(boss.level, level)];
      g.beginPath();
      g.arc(px(boss.x), pz(boss.z), 4.5, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#140d33';
      g.lineWidth = 1.5;
      g.stroke();
    }
    // The hero: an arrow pointing where it faces.
    g.translate(px(hero.x), pz(hero.z));
    g.rotate(-hero.facing + Math.PI);
    g.beginPath();
    g.moveTo(0, -5.5);
    g.lineTo(4, 4);
    g.lineTo(0, 2);
    g.lineTo(-4, 4);
    g.closePath();
    g.fillStyle = '#8f7bff';
    g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.2;
    g.stroke();
    g.restore();
  };
}
