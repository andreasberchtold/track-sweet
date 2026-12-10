// The daily dungeon's look: a cave of the day's world (moss, sandstone, ice,
// mire or black rock), rooms lit by torches, the rest in darkness. The
// layout comes from dungeon.js; the creatures from the day's world module.

import { THREE, buildTerrain, glow, glowPool, ground, instanced, mat, mesh, particles, seeded, setupScene, useLayout } from './common.js';

const THEMES = {
  forest: { sky: '#0e140d', ground: ['#3c4a30', '#4a5a38'], detail: 'mud', cliff: '#6f6a72', cap: '#4f7f3a', shape: 'rock', torch: '#ffb35a' },
  desert: { sky: '#140f09', ground: ['#8a7048', '#a08458'], detail: 'sand', cliff: '#b8915f', cap: null, shape: 'mesa', torch: '#ffc06a' },
  frozen: { sky: '#0b1018', ground: ['#9fb2c4', '#b8c8d6'], detail: 'snow', cliff: '#8299b0', cap: '#e8f2fa', shape: 'rock', torch: '#9fe6ff' },
  swamp: { sky: '#080d0a', ground: ['#2e3628', '#3a4432'], detail: 'mud', cliff: '#45443e', cap: '#2f4229', shape: 'rock', torch: '#7dffb0' },
  volcano: { sky: '#120806', ground: ['#2e2422', '#3a2c28'], detail: 'ash', cliff: '#221d22', cap: null, shape: 'spire', torch: '#ff7a2a' },
};

/** dark: the day's twist is Darkness (the light reaches less far). */
export function build(scene, layout, worldId, { dark = false } = {}) {
  useLayout(layout);
  const theme = THEMES[worldId] ?? THEMES.forest;
  const sun = setupScene(scene, { sky: theme.sky, fogColor: theme.sky, fog: dark ? [15, 27] : [18, 46], hemi: ['#8a86a0', '#1a1622', dark ? 0.45 : 0.75], sun: ['#ffe2b8', dark ? 0.35 : 0.6], sunDir: [10, 24, 6] });
  const rng = seeded(layout.walls.length * 7 + 3);
  const a = new THREE.Color(theme.ground[0]);
  const b = new THREE.Color(theme.ground[1]);
  const tmp = new THREE.Color();
  ground(scene, rng, (x, z, r, rand) => tmp.copy(a).lerp(b, rand()).clone(), { hills: 0, detail: theme.detail });

  const { obstacles } = buildTerrain(scene, { ...layout, ridges: [layout.walls] }, { cliff: theme.cliff, cap: theme.cap, shape: theme.shape, edge: false, river: { colour: '#000000', shore: '#000000' } }, rng);

  // Torches round every room: a post, a flame, and light on the floor.
  const torches = [];
  const rooms = [...layout.rooms, ...(layout.treasure ? [layout.treasure] : [])];
  for (const room of rooms) {
    const n = room.kind === 'boss' ? 6 : 3;
    for (let i = 0; i < n; i += 1) {
      const ang = (i / n) * Math.PI * 2 + rng() * 0.6;
      const x = room.x + Math.cos(ang) * (room.r - 0.9);
      const z = room.z + Math.sin(ang) * (room.r - 0.9);
      torches.push({ x, z, phase: rng() * 6 });
    }
  }
  const postGeo = new THREE.CylinderGeometry(0.08, 0.12, 1.6, 6).translate(0, 0.8, 0);
  instanced(scene, postGeo, mat('#4a3424'), torches, () => ({ rot: [0, 0, 0] }));
  const flames = torches.map((t) => {
    const flame = mesh(new THREE.ConeGeometry(0.16, 0.42, 7), glow(theme.torch), t.x, 1.8, t.z);
    scene.add(flame);
    const pool = glowPool(scene, t.x, t.z, theme.torch, dark ? 3.5 : 5, 0.5);
    return { flame, pool, phase: t.phase };
  });

  // Rubble along the walls.
  const rubble = [];
  for (const room of rooms) {
    for (let i = 0; i < 6; i += 1) {
      const ang = rng() * Math.PI * 2;
      const d = room.r - 0.6 - rng() * 1.2;
      rubble.push({ x: room.x + Math.cos(ang) * d, z: room.z + Math.sin(ang) * d, s: 0.25 + rng() * 0.35, turn: rng() * 6 });
    }
  }
  instanced(scene, new THREE.DodecahedronGeometry(1, 0), mat(theme.cliff), rubble, (r) => ({ y: r.s * 0.4, scale: [r.s, r.s * 0.7, r.s], rot: [r.turn, r.turn * 2, 0] }));

  const dust = particles(scene, { count: 90, colour: theme.torch, size: 0.07, fall: 0.15, drift: 0.5, opacity: 0.7, height: 4, area: 30, additive: true });
  let t = 0;
  return {
    sun,
    obstacles,
    heroLight: theme.torch,
    update(dt, hero) {
      t += dt;
      dust.update(dt, hero.x, hero.z);
      for (const f of flames) {
        const k = 0.85 + Math.sin(t * 9 + f.phase) * 0.08 + Math.sin(t * 23 + f.phase * 2) * 0.05;
        f.flame.scale.set(1, k * 1.1, 1);
        f.pool.material.opacity = 0.42 * k;
      }
    },
  };
}
