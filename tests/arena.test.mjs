import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SAFE_RADIUS,
  WORLD_RADIUS,
  bossStats,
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
  stickDirection,
  within,
  xpReward,
  xpToNext,
} from '../apps/games/arena/logic.js';
import { MAX_UPGRADE, rollDrop, upgradeCost, weaponEffect } from '../apps/games/arena/weapons.js';
import { ITEMS, RARITY_ORDER, SLOTS, bossLegendary, compareItem, gearBonus, price, rollBossDrop, rollEnemyDrop, sellValue, shopStock } from '../apps/games/arena/gear.js';
import { damagePerSecond, heroStats, upgradePreview } from '../apps/games/arena/stats.js';
import { BOSS_HOME, NEXT_GATE, WORLDS, forestGates, isUnlocked, nextWorld, unlockedWorlds, worldZones } from '../apps/games/arena/worlds/index.js';
import { exportFile, newSave, normalizeSave } from '../apps/games/arena/save.js';

const slime = { hp: 20, damage: 5, radius: 0.6, xp: 3, gold: 2 };
const golem = { hp: 110, damage: 15, radius: 1.1, xp: 16, gold: 12 };

test('hero and enemies grow together over 45 levels', () => {
  assert.deepEqual([1, 2, 3, 5].map(xpToNext), [10, 28, 52, 112]);
  assert.equal(playerStats(1).maxHp, 100);
  assert.equal(playerStats(1).damage, 12);
  for (const level of [1, 15, 30, 45]) {
    // Without gear, a light enemy of the same level takes 1 to 6 hits.
    const hits = enemyStats(slime, level).hp / playerStats(level).damage;
    assert.ok(hits > 1 && hits < 6, `level ${level}: ${hits}`);
  }
  const boss = bossStats(golem, 14);
  assert.equal(boss.hp, enemyStats(golem, 14).hp * 7);
  assert.ok(boss.slamDamage > boss.damage);
  assert.equal(xpReward(slime, 2, 2), 6);
  assert.equal(xpReward(slime, 2, 5), 2);
  assert.equal(xpReward(golem, 14, 14, true), 16 * 14 * 25);
  assert.equal(goldReward({ gold: 5 }, 5, () => 0.5), 10);
  assert.equal(goldReward({ gold: 5 }, 5, () => 0.5, 50), 15);
  assert.deepEqual([difficulty(1, 5), difficulty(5, 5), difficulty(7, 5), difficulty(10, 5)], ['easy', 'even', 'hard', 'deadly']);
});

test('worlds: in order, each opened by the boss before it', () => {
  assert.deepEqual(WORLDS.map((w) => w.id), ['forest', 'desert', 'frozen', 'swamp', 'volcano']);
  for (let i = 1; i < WORLDS.length; i += 1) assert.equal(WORLDS[i].levels[0], WORLDS[i - 1].levels[1] + 1);
  assert.equal(nextWorld('forest').id, 'desert');
  assert.equal(nextWorld('volcano'), null);
  assert.ok(isUnlocked('forest', {}));
  assert.ok(!isUnlocked('desert', {}));
  assert.ok(isUnlocked('desert', { forest: 1 }));
  assert.deepEqual(unlockedWorlds({ forest: 2, desert: 1 }), ['forest', 'desert', 'frozen']);
  const gates = forestGates();
  assert.equal(gates.length, 4);
  for (const g of gates) assert.ok(Math.abs(Math.hypot(g.x, g.z) - 7.2) < 0.05);
});

test('camps: same every time, clear of the clearing, the boss and the gates', () => {
  const kinds = { slime, golem };
  const zones = worldZones('desert', [['slime'], ['slime', 'golem'], ['golem']], SAFE_RADIUS);
  assert.deepEqual(zones.map((z) => z.levels), [[13, 15], [16, 18], [19, 20]]);
  const avoid = [{ ...BOSS_HOME, r: 10 }, { ...NEXT_GATE, r: 6 }];
  const a = campLayout(zones, kinds, [], avoid, 11);
  assert.deepEqual(a, campLayout(zones, kinds, [], avoid, 11));
  assert.ok(a.length > 40);
  assert.equal(new Set(a.map((e) => e.id)).size, a.length);
  for (const e of a) {
    const r = Math.hypot(e.x, e.z);
    assert.ok(r > SAFE_RADIUS && r <= WORLD_RADIUS, `${e.id} at ${r}`);
    assert.ok(Math.hypot(e.x - BOSS_HOME.x, e.z - BOSS_HOME.z) > 7, `${e.id} next to the boss`);
    assert.ok(e.level >= 13 && e.level <= 20);
  }
  assert.ok(a.filter((e) => e.id.startsWith('2-')).every((e) => e.level >= 19 && e.kind === 'golem'));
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

test('staffs: up to +10, specials improve on some steps', () => {
  assert.equal(MAX_UPGRADE, 10);
  assert.deepEqual([0, 1, 2, 5, 8, 10].map((u) => weaponEffect('twin', u).targets), [2, 2, 3, 4, 5, 5]);
  assert.deepEqual([0, 2, 3, 6, 9, 10].map((u) => weaponEffect('storm', u).chains), [2, 2, 3, 4, 5, 5]);
  assert.ok(weaponEffect('ember', 10).splash.radius > weaponEffect('ember', 0).splash.radius);
  assert.ok(Math.abs(weaponEffect('spark', 10).damage - 2.5) < 1e-9);
  assert.deepEqual([0, 1, 9, 10].map(upgradeCost), [20, 86, 2518, null]);
  assert.equal(rollDrop('boar', { spark: 0 }, {}, () => 0.05).weapon, 'twin');
});

test('gear: a full catalog with fixed stats; better with rarity and world', () => {
  const items = Object.values(ITEMS);
  assert.equal(items.length, 5 * 4 * 3 + 5);
  for (const world of WORLDS.map((w) => w.id)) {
    for (const slot of SLOTS) {
      const r = ['common', 'rare', 'epic'].map((rarity) => ITEMS[`${world}-${slot}-${rarity}`]);
      const sums = r.map((i) => Object.values(i.stats).reduce((a, b) => a + b, 0));
      assert.ok(sums[0] < sums[1] && sums[1] < sums[2], `${world} ${slot}: ${sums}`);
      assert.equal(Object.keys(r[0].stats).length, 1);
      assert.equal(Object.keys(r[2].stats).length, 3);
    }
    assert.equal(bossLegendary(world).rarity, 'legendary');
  }
  const t1 = Object.values(ITEMS['forest-hat-epic'].stats).reduce((a, b) => a + b);
  const t5 = Object.values(ITEMS['volcano-hat-epic'].stats).reduce((a, b) => a + b);
  assert.ok(t5 > 4 * t1);
  assert.ok(RARITY_ORDER.every((r) => items.some((i) => i.rarity === r)));
  // Bonuses add up; move speed is capped.
  const bonus = gearBonus({ hat: 'forest-hat-rare', boots: 'frozen-boots-legendary' });
  assert.equal(bonus.power, ITEMS['forest-hat-rare'].stats.power);
  assert.ok(bonus.speed <= 40);
  const cmp = compareItem('forest-hat-epic', { hat: 'forest-hat-rare' });
  assert.ok(cmp.find((c) => c.stat === 'power').diff > 0);
  assert.equal(cmp.find((c) => c.stat === 'luck').now, 0);
});

test('gear: drops, boss legendaries with a growing chance, the shop', () => {
  assert.equal(rollEnemyDrop('forest', {}, () => 0.99), null);
  const seq = [0.01, 0.5, 0.3];
  let i = 0;
  assert.equal(rollEnemyDrop('desert', {}, () => seq[i++]), 'desert-robe-common');
  let misses = 0;
  let got = false;
  for (let k = 0; k < 10 && !got; k += 1) {
    const r = rollBossDrop('forest', misses, () => 0.95);
    assert.ok(/^forest-\w+-(rare|epic)$/.test(r.items[0]));
    got = r.items.length === 2;
    misses = r.misses;
  }
  assert.ok(got, 'the legendary comes at the latest when the chance reaches 100 %');
  assert.deepEqual(shopStock(['forest']).length, 8);
  assert.ok(shopStock(['forest', 'desert']).every((id) => !id.endsWith('epic') && !id.endsWith('legendary')));
  assert.ok(price('desert-hat-rare') > price('desert-hat-common') && price('desert-hat-common') > price('forest-hat-common'));
  assert.equal(sellValue('forest-hat-common'), Math.round(price('forest-hat-common') / 4));
});

test('hero stats: gear and upgrades in concrete numbers', () => {
  const save = { level: 10, gear: {}, weapons: { spark: 0, twin: 1, ember: 0, storm: 2 }, equipped: 'spark' };
  const plain = heroStats(save);
  const geared = heroStats({ ...save, gear: { hat: 'desert-hat-epic', robe: 'desert-robe-epic' } });
  assert.ok(geared.hit > plain.hit && geared.maxHp > plain.maxHp && geared.attacksPerSecond > plain.attacksPerSecond);
  const rows = upgradePreview(save, 'twin');
  const targets = rows.find((r) => r.label === 'Enemies hit at once');
  assert.deepEqual([targets.now, targets.next, targets.special], [2, 3, true]); // +1 to +2 adds a target
  const hit = rows.find((r) => r.label === 'Damage per hit');
  assert.ok(hit.next > hit.now);
  assert.ok(upgradePreview(save, 'storm').find((r) => r.label === 'Lightning jumps').special); // +2 to +3
  assert.equal(upgradePreview({ ...save, weapons: { spark: 10 } }, 'spark'), null);
  assert.ok(damagePerSecond(heroStats(save, { equipped: 'twin' })) > damagePerSecond(plain) * 0.9);
});

test('saves: version 1 is carried over; odd values are cleaned up', () => {
  const s = newSave();
  assert.deepEqual(normalizeSave(s), s);
  assert.deepEqual(normalizeSave(exportFile(s)), s);
  assert.equal(normalizeSave(null), null);
  assert.equal(normalizeSave({ hello: 1 }), null);
  assert.equal(normalizeSave({ ...s, version: 99 }), null);
  const old = normalizeSave({ version: 1, level: 7, gold: 50, player: { x: 12, z: 3 }, weapons: { spark: 3, ember: 1 }, equipped: 'ember' });
  assert.equal(old.world, 'forest');
  assert.deepEqual(old.gear, {});
  assert.deepEqual(old.player, { x: 12, z: 3, facing: 0 });
  assert.equal(old.equipped, 'ember');
  const messy = normalizeSave({
    level: '4',
    gold: -5,
    player: { x: 500, z: 0 },
    weapons: { spark: 99, laser: 3 },
    items: ['forest-hat-rare', 'forest-hat-rare', 'nope'],
    gear: { hat: 'forest-hat-rare', robe: 'forest-robe-epic' }, // the robe is not owned
    looks: { hat: 'none', boots: 'forest-hat-rare' },
    world: 'volcano', // not opened yet
    bosses: { forest: 2, mars: 1 },
  });
  assert.equal(messy.gold, 0);
  assert.equal(messy.player.x, 0); // moved to the clearing of the forest
  assert.equal(messy.world, 'forest');
  assert.deepEqual(messy.weapons, { spark: MAX_UPGRADE });
  assert.deepEqual(messy.items, ['forest-hat-rare']);
  assert.deepEqual(messy.gear, { hat: 'forest-hat-rare' });
  assert.deepEqual(messy.looks, { hat: 'none' });
  assert.deepEqual(messy.bosses, { forest: 2 });
  const desert = normalizeSave({ level: 15, world: 'desert', bosses: { forest: 1 }, player: { x: 4, z: 4 } });
  assert.equal(desert.world, 'desert');
  assert.equal(desert.player.x, 4);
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
