import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WORLD_RADIUS,
  enemyStats,
  formatTime,
  keepInWorld,
  keyDirection,
  nearestInRange,
  pickKind,
  playerStats,
  pushOut,
  spawnPoint,
  spawnRules,
  stickDirection,
  updateBest,
  xpToNext,
} from '../apps/games/arena/logic.js';

test('levels need more experience each time; the hero gets stronger', () => {
  assert.deepEqual([1, 2, 3, 5].map(xpToNext), [10, 28, 52, 112]);
  const one = playerStats(1);
  const five = playerStats(5);
  assert.equal(one.maxHp, 100);
  assert.equal(one.damage, 12);
  assert.ok(five.maxHp > one.maxHp && five.damage > one.damage && five.cooldown < one.cooldown);
  assert.equal(playerStats(40).cooldown, 0.35); // attacks never get faster than this
});

test('enemies get tougher over time; boars only after 45 seconds', () => {
  assert.equal(enemyStats('slime', 0).hp, 24);
  assert.equal(enemyStats('slime', 120).hp, 48);
  assert.equal(enemyStats('slime', 120).maxHp, 48);
  assert.equal(pickKind(10, () => 0), 'slime');
  assert.equal(pickKind(60, () => 0.1), 'boar');
  assert.equal(pickKind(60, () => 0.9), 'slime');
  assert.deepEqual(spawnRules(0), { interval: 1.6, maxAlive: 6 });
  assert.deepEqual(spawnRules(1000), { interval: 0.5, maxAlive: 45 });
});

test('the hero aims at the closest living enemy in range', () => {
  const enemies = [
    { x: 5, z: 0, hp: 10 },
    { x: 2, z: 2, hp: 0 }, // already defeated
    { x: 0, z: 3, hp: 10 },
    { x: 20, z: 1, hp: 10 }, // out of range
  ];
  assert.equal(nearestInRange({ x: 0, z: 0 }, enemies, 9), enemies[2]);
  assert.equal(nearestInRange({ x: 0, z: 0 }, enemies, 2), null);
});

test('enemies appear at a distance, inside the world', () => {
  let seed = 1;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 200; i += 1) {
    const center = { x: (rng() - 0.5) * 90, z: (rng() - 0.5) * 90 };
    keepInWorld(center);
    const p = spawnPoint(center, rng);
    const d = Math.hypot(p.x - center.x, p.z - center.z);
    assert.ok(d >= 15.9 && d <= 22.1, `distance ${d}`);
    assert.ok(Math.hypot(p.x, p.z) <= WORLD_RADIUS, 'outside the world');
  }
});

test('bodies stay in the world and out of trees', () => {
  assert.deepEqual(keepInWorld({ x: 100, z: 0 }, 1), { x: WORLD_RADIUS - 1, z: 0 });
  const p = pushOut({ x: 0.5, z: 0 }, 0.5, [{ x: 0, z: 0, r: 1 }]);
  assert.ok(Math.abs(p.x - 1.5) < 1e-9 && p.z === 0);
});

test('steering: physical keys and the touch stick', () => {
  assert.deepEqual(keyDirection(new Set()), { x: 0, z: 0 });
  assert.deepEqual(keyDirection(new Set(['KeyW'])), { x: 0, z: -1 });
  const diagonal = keyDirection(new Set(['ArrowRight', 'ArrowDown']));
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - 1) < 1e-9 && diagonal.x > 0 && diagonal.z > 0);
  assert.deepEqual(keyDirection(new Set(['KeyA', 'KeyD'])), { x: 0, z: 0 });
  assert.deepEqual(stickDirection(3, 2), { x: 0, z: 0 }); // a tiny wobble is ignored
  assert.deepEqual(stickDirection(0, -25), { x: 0, z: -0.5 });
  assert.deepEqual(stickDirection(200, 0), { x: 1, z: 0 });
});

test('best run and time format', () => {
  const first = updateBest(null, { level: 3, kills: 20, time: 95.7 });
  assert.deepEqual(first, { bestLevel: 3, bestKills: 20, bestTime: 95, runs: 1 });
  assert.deepEqual(updateBest(first, { level: 2, kills: 25, time: 60 }), { bestLevel: 3, bestKills: 25, bestTime: 95, runs: 2 });
  assert.equal(formatTime(65.4), '1:05');
  assert.equal(formatTime(5), '0:05');
});
