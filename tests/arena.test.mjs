import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SAFE_RADIUS,
  WORLD_RADIUS,
  campLayout,
  chainTargets,
  difficulty,
  enemyStats,
  formatTime,
  goldReward,
  keepInWorld,
  keyDirection,
  nearestInRange,
  nearestN,
  playerStats,
  pushOut,
  seeded,
  stickDirection,
  within,
  xpReward,
  xpToNext,
} from '../apps/games/arena/logic.js';
import { MAX_UPGRADE, describeWeapon, rollDrop, upgradeCost, weaponEffect } from '../apps/games/arena/weapons.js';
import { exportFile, newSave, normalizeSave } from '../apps/games/arena/save.js';

test('levels need more experience each time; the hero gets stronger', () => {
  assert.deepEqual([1, 2, 3, 5].map(xpToNext), [10, 28, 52, 112]);
  const one = playerStats(1);
  const five = playerStats(5);
  assert.equal(one.maxHp, 100);
  assert.equal(one.damage, 12);
  assert.ok(five.maxHp > one.maxHp && five.damage > one.damage && five.haste < one.haste);
  assert.equal(playerStats(60).haste, 0.7);
});

test('enemies: stronger with level; weak ones give little experience', () => {
  assert.equal(enemyStats('slime', 1).hp, 20);
  assert.ok(enemyStats('golem', 10).hp > enemyStats('golem', 8).hp);
  assert.equal(xpReward('slime', 2, 2), 6);
  assert.equal(xpReward('slime', 2, 5), 2); // three levels below: 40 %
  assert.equal(xpReward('slime', 2, 9), 1);
  const g = goldReward('boar', 5, () => 0.5);
  assert.equal(g, 10);
  assert.deepEqual([difficulty(1, 5), difficulty(5, 5), difficulty(7, 5), difficulty(10, 5)], ['easy', 'even', 'hard', 'deadly']);
});

test('camps: the same every time, none in the clearing, harder further out', () => {
  const a = campLayout([], 11);
  const b = campLayout([], 11);
  assert.deepEqual(a, b);
  assert.ok(a.length > 40);
  assert.equal(new Set(a.map((e) => e.id)).size, a.length);
  for (const e of a) {
    const r = Math.hypot(e.x, e.z);
    assert.ok(r > SAFE_RADIUS && r <= WORLD_RADIUS, `${e.id} at ${r}`);
  }
  const zone = (n) => a.filter((e) => e.id.startsWith(`${n}-`));
  assert.ok(zone(0).every((e) => e.kind === 'slime' && e.level <= 3 && Math.hypot(e.x, e.z) < 22));
  assert.ok(zone(1).every((e) => e.level >= 4 && e.level <= 7));
  assert.ok(zone(2).every((e) => e.level >= 8 && Math.hypot(e.x, e.z) > 30));
  assert.ok(zone(0).length && zone(1).length && zone(2).length);
  // Obstacles push camp members out of trees.
  const tree = { x: a[0].x + 0.3, z: a[0].z, r: 1 };
  const moved = campLayout([tree], 11)[0];
  assert.ok(Math.hypot(moved.x - tree.x, moved.z - tree.z) >= 1 + 0.6 - 1e-9);
});

test('targets: nearest, several, splash and chains', () => {
  const e = (x, z, hp = 10) => ({ x, z, hp, radius: 0.5 });
  const list = [e(5, 0), e(2, 2, 0), e(0, 3), e(20, 1), e(0, 6)];
  assert.equal(nearestInRange({ x: 0, z: 0 }, list, 9), list[2]);
  assert.equal(nearestInRange({ x: 0, z: 0 }, list, 2), null);
  assert.deepEqual(nearestN({ x: 0, z: 0 }, list, 9, 2), [list[2], list[0]]);
  assert.deepEqual(within({ x: 0, z: 4 }, list, 1.4), [list[2]]);
  assert.deepEqual(chainTargets(list[2], list, 5, 4.5), [list[2], list[4]]);
});

test('weapons: each staff has its special; upgrades cost more each time', () => {
  assert.equal(weaponEffect('spark', 0).targets, 1);
  assert.deepEqual([0, 1, 3, 5].map((u) => weaponEffect('twin', u).targets), [2, 3, 4, 5]);
  assert.ok(weaponEffect('ember', 5).splash.radius > weaponEffect('ember', 0).splash.radius);
  assert.equal(weaponEffect('storm', 4).chains, 4);
  assert.ok(Math.abs(weaponEffect('spark', 5).damage - 2) < 1e-9);
  assert.deepEqual([0, 1, 4, MAX_UPGRADE].map(upgradeCost), [15, 60, 375, null]);
  assert.match(describeWeapon('twin', 1), /^Hits 3 enemies at once/);
});

test('drops: unowned staffs only, and misses raise the chance', () => {
  assert.deepEqual(rollDrop('slime', { spark: 0 }, {}, () => 0), { weapon: null, misses: {} });
  assert.equal(rollDrop('boar', { spark: 0 }, {}, () => 0.05).weapon, 'twin');
  assert.equal(rollDrop('boar', { spark: 0, twin: 0 }, {}, () => 0).weapon, null);
  let misses = {};
  let got = null;
  for (let i = 0; i < 40 && !got; i += 1) ({ weapon: got, misses } = rollDrop('boar', { spark: 0 }, misses, () => 0.99));
  assert.equal(got, 'twin'); // at the latest when the chance reaches 100 %
  const rng = seeded(3);
  assert.ok(rng() >= 0 && rng() < 1);
});

test('saves: cleaned up on load, exported with a wrapper', () => {
  const s = newSave();
  assert.deepEqual(normalizeSave(s), s);
  assert.deepEqual(normalizeSave(exportFile(s)), s);
  assert.equal(normalizeSave(null), null);
  assert.equal(normalizeSave({ hello: 1 }), null);
  assert.equal(normalizeSave({ ...s, version: 99 }), null);
  const messy = normalizeSave({
    level: '4',
    gold: -5,
    hp: 9999,
    player: { x: 500, z: 0 },
    weapons: { spark: 9, ember: 2, laser: 3 },
    equipped: 'storm',
    misses: { ember: 3, nope: 1 },
  });
  assert.equal(messy.level, 4);
  assert.equal(messy.gold, 0);
  assert.equal(messy.hp, playerStats(4).maxHp);
  assert.equal(messy.player.x, WORLD_RADIUS);
  assert.deepEqual(messy.weapons, { spark: MAX_UPGRADE, ember: 2 });
  assert.equal(messy.equipped, 'spark'); // storm is not owned
  assert.deepEqual(messy.misses, { ember: 3 });
});

test('steering and helpers', () => {
  assert.deepEqual(keyDirection(new Set(['KeyW'])), { x: 0, z: -1 });
  assert.deepEqual(keyDirection(new Set(['KeyA', 'KeyD'])), { x: 0, z: 0 });
  assert.deepEqual(stickDirection(3, 2), { x: 0, z: 0 });
  assert.deepEqual(stickDirection(0, -25), { x: 0, z: -0.5 });
  assert.deepEqual(keepInWorld({ x: 100, z: 0 }, 1), { x: WORLD_RADIUS - 1, z: 0 });
  const p = pushOut({ x: 0.5, z: 0 }, 0.5, [{ x: 0, z: 0, r: 1 }]);
  assert.ok(Math.abs(p.x - 1.5) < 1e-9);
  assert.equal(formatTime(65.4), '1:05');
  assert.equal(formatTime(3725), '1:02:05');
});
