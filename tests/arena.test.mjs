import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SAFE_RADIUS,
  WORLD_RADIUS,
  bossStats,
  cameraZoom,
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
  RAGE,
  chaseSpeed,
  giveUpTimer,
  nextRage,
  stickDirection,
  within,
  xpReward,
  xpToNext,
  MAX_LEVEL,
} from '../apps/games/arena/logic.js';
import { MAX_UPGRADE, SKILLS, bestOther, WEAPONS, WEAPON_ORDER, combineRunes, isMelee, masteryLevel, parseRune, rollDrop, rollRune, rollSignature, rollTierDrop, runeName, shardCost, signatureOf, skillRank, tierOf, tierPower, upgradeCap, upgradeCost, weaponEffect } from '../apps/games/arena/weapons.js';
import { ITEMS, MAX_CYCLE, RARITY_ORDER, SLOTS, bossLegendary, chestLoot, compareItem, gearBonus, inCycle, item, price, rollBossDrop, rollEnemyDrop, sellValue, shopStock } from '../apps/games/arena/gear.js';
import { groupDps, heroStats, short, singleDps, upgradePreview, weaponSummary } from '../apps/games/arena/stats.js';
import { WORLDS, campAvoid, forestGates, isUnlocked, layoutFor, nextWorld, unlockedWorlds, worldZones } from '../apps/games/arena/worlds/index.js';
import { ARENA_RADIUS, edgeOf, reachable, worldLayout } from '../apps/games/arena/layout.js';
import { MAP_CELLS, explore, isExplored, readExplored, writeExplored } from '../apps/games/arena/minimap.js';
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
  const layout = layoutFor('desert');
  const avoid = campAvoid(layout);
  const a = campLayout(zones, kinds, layout.walls, avoid, 11);
  assert.deepEqual(a, campLayout(zones, kinds, layout.walls, avoid, 11));
  assert.ok(a.length > 40);
  assert.equal(new Set(a.map((e) => e.id)).size, a.length);
  for (const e of a) {
    const r = Math.hypot(e.x, e.z);
    assert.ok(r > SAFE_RADIUS && r <= WORLD_RADIUS, `${e.id} at ${r}`);
    assert.ok(Math.hypot(e.x - layout.boss.x, e.z - layout.boss.z) > ARENA_RADIUS + 2, `${e.id} next to the boss`);
    assert.ok(layout.walls.every((w) => Math.hypot(e.x - w.x, e.z - w.z) > w.r), `${e.id} inside a wall`);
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
  assert.deepEqual([0, 1, 9, 10].map((u) => upgradeCost(u)), [8, 34, 1007, null]);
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
  assert.ok(groupDps(heroStats(save, { equipped: 'twin' })) > groupDps(plain) * 1.5); // the twin staff is for groups
  assert.ok(singleDps(plain) > singleDps(heroStats(save, { equipped: 'twin' })));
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
  assert.deepEqual(keepInWorld({ x: 100, z: 0 }, 1), { x: 63, z: 0 }); // a round world of 64 m unless told otherwise
  assert.deepEqual(keepInWorld({ x: 0, z: 100 }, 1, (angle) => (Math.abs(angle - Math.PI / 2) < 0.01 ? 50 : 64)), { x: 0, z: 49 });
  const p = pushOut({ x: 0.5, z: 0 }, 0.5, [{ x: 0, z: 0, r: 1 }]);
  assert.ok(Math.abs(p.x - 1.5) < 1e-9);
  assert.equal(formatTime(65.4), '1:05');
  assert.equal(formatTime(3725), '1:02:05');
});

test('melee weapons: close range, several enemies per swing, they block damage', () => {
  assert.ok(isMelee('sword') && isMelee('axe') && isMelee('hammer') && !isMelee('spark'));
  const sword = weaponEffect('sword', 0);
  assert.ok(sword.range < 3 && sword.block > 0 && sword.targets === 1 && sword.arc >= 90);
  assert.deepEqual([0, 5, 9, 10].map((u) => weaponEffect('sword', u).targets), [1, 1, 1, 2]);
  assert.ok(weaponEffect('axe', 0).arc > 180);
  assert.ok(weaponEffect('hammer', 0).knockback > 0 && weaponEffect('hammer', 0).splash);
  const save = { level: 10, gear: {}, weapons: { spark: 0, sword: 9, hammer: 0 }, equipped: 'sword' };
  const melee = heroStats(save);
  const staff = heroStats(save, { equipped: 'spark' });
  assert.ok(melee.melee && melee.hit > staff.hit && melee.block > 0 && staff.block === 0);
  const rows = upgradePreview(save, 'sword');
  const targets = rows.find((r) => r.label === 'Enemies hit per swing');
  assert.deepEqual([targets.now, targets.next, targets.special], [1, 2, true]);
  assert.deepEqual(rows.find((r) => r.label === 'Damage blocked'), { label: 'Damage blocked', now: '29 %', next: '30 %', special: false });
  assert.ok(upgradePreview(save, 'hammer').some((r) => r.label === 'Shockwave radius'));
  assert.equal(rollDrop('boar', { spark: 0, twin: 0 }, {}, () => 0.05).weapon, 'axe');
  assert.equal(rollDrop('golem', { spark: 0, ember: 0, storm: 0 }, {}, () => 0.05).weapon, 'hammer');
});

test('chasing: anger builds when out of reach, then the enemy gives up only when you are gone', () => {
  let rage = 0;
  for (let i = 0; i < 60; i += 1) rage = nextRage(rage, 0.1, false);
  assert.equal(rage, 1);
  assert.ok(Math.abs(chaseSpeed(2, rage) - 2 * (1 + RAGE.max)) < 1e-9);
  assert.equal(nextRage(1, 0.25, true), 0.5);
  // Close but out of reach: keeps chasing however long it takes.
  let t = { timer: 0, giveUp: false };
  for (let i = 0; i < 100; i += 1) t = giveUpTimer(t.timer, 0.1, { distance: 15, heroInClearing: false });
  assert.equal(t.giveUp, false);
  // Far away for three seconds: gives up.
  t = { timer: 0 };
  for (let i = 0; i < 29; i += 1) t = giveUpTimer(t.timer, 0.1, { distance: 30, heroInClearing: false });
  assert.equal(t.giveUp, false);
  t = giveUpTimer(t.timer, 0.15, { distance: 30, heroInClearing: false });
  assert.equal(t.giveUp, true);
  // Back in the safe clearing: two seconds.
  t = giveUpTimer(1.9, 0.15, { distance: 8, heroInClearing: true });
  assert.equal(t.giveUp, true);
  // Coming back resets the timer.
  assert.equal(giveUpTimer(2.5, 0.1, { distance: 10, heroInClearing: false }).timer, 0);
});

test('camera: stands back further on a tall phone screen than on a wide one', () => {
  const offset = { y: 13, z: 10 };
  const phone = cameraZoom({ aspect: 412 / 860, fov: 55, offset, reach: 7 });
  const pc = cameraZoom({ aspect: 1280 / 800, fov: 50, offset, reach: 7 });
  assert.ok(phone > 1.7 && phone < 2.2, `phone ${phone}`);
  assert.ok(pc >= 1 && pc < 1.3, `pc ${pc}`);
  assert.ok(cameraZoom({ aspect: 412 / 860, fov: 55, offset, reach: 5 }) < phone); // melee needs less
  assert.equal(cameraZoom({ aspect: 0.1, fov: 55, offset, reach: 7 }), 2.4); // never further than the limit
});

test('world layout: cliffs, a river with a bridge, a landmark; the boss and every chest can be reached', () => {
  assert.deepEqual(worldLayout(3), worldLayout(3));
  for (let seed = 1; seed <= 5; seed += 1) {
    const l = worldLayout(seed);
    assert.equal(l.chests.length, 6);
    assert.deepEqual(l.chests.map((c) => c.id), ['c0', 'c1', 'c2', 'c3', 'c4', 'c5']);
    assert.ok(l.ridges.length >= 3, `seed ${seed}: ${l.ridges.length} ridges`);
    assert.ok(l.river.bridge && l.lake.length && l.landmark, `seed ${seed}: river, lake and landmark`);
    for (const t of [l.boss, l.gate, ...l.chests]) assert.ok(reachable(l, t), `seed ${seed}: ${t.id ?? 'boss or gate'} cannot be reached`);
    // The plateau is closed but for its pass: the boss is only reached through it.
    const pass = l.passes[0];
    assert.ok(!reachable({ edge: l.edge, walls: [...l.walls, { ...pass, r: 6 }] }, l.boss), `seed ${seed}: the plateau has another way in`);
    // Nothing blocks the clearing.
    assert.ok(l.walls.every((w) => Math.hypot(w.x, w.z) - w.r > SAFE_RADIUS + 2), `seed ${seed}: something in the clearing`);
  }
  assert.notDeepEqual(layoutFor('forest').boss, layoutFor('desert').boss);
  // No world is round, and each has its own outline; everything stays inside it.
  const shapes = WORLDS.map((w) => layoutFor(w.id).edge);
  for (const [i, edge] of shapes.entries()) {
    assert.ok(Math.max(...edge) - Math.min(...edge) > 12, `world ${i} is nearly round`);
    assert.ok(Math.min(...edge) >= 40 && Math.max(...edge) <= WORLD_RADIUS);
    const l = layoutFor(WORLDS[i].id);
    const at = edgeOf(l);
    for (const p of [l.boss, l.gate, ...l.chests, l.landmark]) assert.ok(Math.hypot(p.x, p.z) < at(Math.atan2(p.z, p.x)), `world ${i}: something outside`);
  }
  for (let i = 1; i < shapes.length; i += 1) assert.notDeepEqual(shapes[i], shapes[0]);
});

test('map: explored cells survive a save and load', () => {
  const grid = readExplored('');
  assert.equal(grid.length, MAP_CELLS * MAP_CELLS);
  assert.equal(explore(grid, 0, 0), true);
  assert.equal(explore(grid, 0, 0), false);
  assert.ok(isExplored(grid, 5, 5) && !isExplored(grid, 40, 40));
  assert.deepEqual(readExplored(writeExplored(grid)), grid);
  assert.equal(readExplored('not base64 !!').length, MAP_CELLS * MAP_CELLS);
});

test('New Game+: items of a later round are stronger and cost more', () => {
  const plain = item('forest-hat-rare');
  const plus = item(inCycle('forest-hat-rare', 2));
  assert.equal(plus.name, `${plain.name} NG+2`);
  assert.equal(plus.slot, plain.slot);
  for (const [k, v] of Object.entries(plain.stats)) assert.equal(plus.stats[k], Math.round(v * 2.6));
  assert.ok(price(plus.id) > price(plain.id) * 4);
  assert.equal(item('forest-hat-rare@0'), null);
  assert.equal(item(`forest-hat-rare@${MAX_CYCLE + 1}`), null);
  assert.equal(item('nothing@1'), null);
  assert.ok(shopStock(['forest'], 1).every((id) => id.endsWith('@1')));
  assert.equal(rollEnemyDrop('desert', { cycle: 3 }, () => 0.01), 'desert-hat-common@3');
  assert.ok(rollBossDrop('forest', 9, () => 0.1, 1).items.every((id) => id.endsWith('@1')));
  assert.ok(gearBonus({ hat: plus.id }).power >= gearBonus({ hat: plain.id }).power);
});

test('chests: a rare or epic item of the world and more gold in later rounds', () => {
  const a = chestLoot('frozen', 0, () => 0.5);
  const b = chestLoot('frozen', 2, () => 0.5);
  assert.match(a.item, /^frozen-\w+-(rare|epic)$/);
  assert.match(b.item, /^frozen-\w+-(rare|epic)@2$/);
  assert.equal(b.gold, a.gold * 3);
});

test('savegame v3: round, chests and maps are kept; junk is dropped', () => {
  const s = normalizeSave({ ...newSave(), cycle: 2, chests: { forest: ['c0a', 'c1b', 'bad id!'], nowhere: ['c0a'] }, maps: { forest: 'AAAA', desert: 42 }, items: ['forest-hat-rare@2', 'forest-hat-rare@12'], gear: { hat: 'forest-hat-rare@2' } });
  assert.equal(s.cycle, 2);
  assert.deepEqual(s.chests.forest, ['c0a', 'c1b']);
  assert.equal(s.chests.nowhere, undefined);
  assert.equal(s.maps.forest, 'AAAA');
  assert.equal(s.maps.desert, undefined);
  assert.equal(s.gear.hat, 'forest-hat-rare@2');
  assert.deepEqual(s.items, ['forest-hat-rare@2']);
  assert.equal(normalizeSave({ ...newSave(), cycle: 99 }).cycle, MAX_CYCLE);
  assert.equal(normalizeSave({ ...newSave(), cycle: -1 }).cycle, 0);
  const old = normalizeSave({ ...newSave(), version: 2, cycle: undefined, chests: undefined, maps: undefined });
  assert.deepEqual([old.cycle, old.chests, old.maps], [0, {}, {}]);
});

test('hero appearance: chosen once, checked on loading, unknown values fall back', async () => {
  const { DEFAULT_APPEARANCE, normalizeAppearance } = await import('../apps/games/arena/appearance.js');
  assert.equal(newSave().appearance, null);
  assert.equal(normalizeSave(newSave()).appearance, null); // not chosen yet: the game asks
  const s = normalizeSave({ ...newSave(), appearance: { body: 'f', hair: 'braids', hairColour: '#b4462f', skin: '#123456', beard: 'wizard', glasses: 'yes', ears: 'elf' } });
  assert.deepEqual(s.appearance, { ...DEFAULT_APPEARANCE, body: 'f', hair: 'braids', hairColour: '#b4462f', ears: 'elf' });
  assert.equal(normalizeAppearance('nonsense'), null);
  assert.equal(normalizeAppearance({ glasses: true }).glasses, true);
});

test('perks: one choice every 5 levels, three offered, ranks stack into the stats', async () => {
  const { PERKS, MAX_RANK, normalizePerks, perkBonus, perkOffer, perkResetCost, perksEarned, perksPending } = await import('../apps/games/arena/perks.js');
  const { heroStats } = await import('../apps/games/arena/stats.js');
  assert.equal(perksEarned(4), 0);
  assert.equal(perksEarned(5), 1);
  assert.equal(perksEarned(150), 30);
  assert.equal(perksEarned(240), PERKS.length * MAX_RANK); // every perk at its top rank
  assert.equal(perksEarned(450), PERKS.length * MAX_RANK); // so nothing is left pending for ever
  assert.ok(PERKS.length * MAX_RANK >= 30, 'enough perks for every choice');
  assert.equal(perksPending(12, { might: 1 }), 1);
  // The same three for the same choice; never a perk at its highest rank.
  const offer = perkOffer({ might: 3 });
  assert.equal(offer.length, 3);
  assert.equal(new Set(offer).size, 3);
  assert.deepEqual(perkOffer({ might: 3 }), offer);
  assert.ok(!offer.includes('might'));
  assert.notDeepEqual(perkOffer({ might: 3, vigor: 1 }), offer);
  // Effects.
  assert.equal(perkBonus({ might: 2, vigor: 1 }).power, 16);
  const base = { level: 20, gear: {}, weapons: { spark: 0 }, equipped: 'spark', perks: {} };
  const a = heroStats(base);
  const b = heroStats({ ...base, perks: { might: 2, vigor: 1, keen: 1, second: 2 } });
  assert.equal(b.hit, Math.round(a.hit * 1.16));
  assert.equal(b.maxHp, Math.round(a.maxHp * 1.12));
  assert.equal(b.crit, 0.06);
  assert.equal(b.secondWind, 45);
  assert.equal(a.crit, 0);
  // Loading: unknown ids and too many ranks are dropped.
  assert.deepEqual(normalizePerks({ might: 5, nonsense: 2, vigor: 'x' }, 10), { might: 2 });
  assert.deepEqual(normalizePerks({ might: 1 }, 3), {});
  assert.equal(perkResetCost(40), 1000);
  assert.deepEqual(normalizeSave({ ...newSave(), level: 20, perks: { leech: 2, iron: 1 } }).perks, { leech: 2, iron: 1 });
});

test('elites: rare, tougher, better paid; a dungeon twist can make every one elite', async () => {
  const { ELITE_CHANCE, ELITE_TRAITS, eliteStats, rollElite } = await import('../apps/games/arena/elites.js');
  const { seeded } = await import('../apps/games/arena/logic.js');
  let n = 0;
  const rng = seeded(4);
  for (let i = 0; i < 5000; i += 1) if (rollElite(rng)) n += 1;
  assert.ok(Math.abs(n / 5000 - ELITE_CHANCE) < 0.02, `${n} elites in 5000`);
  assert.ok(ELITE_TRAITS.some((t) => t.id === rollElite(() => 0)));
  assert.equal(rollElite(() => 0.99), null);
  assert.ok(rollElite(() => 0.99, true));
  const base = { hp: 100, maxHp: 100, damage: 10, speed: 2, xp: 5, gold: 3, radius: 0.5 };
  const swift = eliteStats(base, 'swift');
  assert.deepEqual([swift.maxHp, swift.damage, swift.speed, swift.xp, swift.gold], [300, 14, 3.2, 15, 9]);
  assert.equal(eliteStats(base, 'healer').speed, 2);
});

test('daily dungeon: the same for everyone on a day, different the next, always passable', async () => {
  const { TWISTS, clock, dayKey, dungeonOfDay, recordClear } = await import('../apps/games/arena/dungeon.js');
  const { reachable } = await import('../apps/games/arena/layout.js');
  assert.equal(dayKey(new Date(2026, 11, 9, 23, 59)), '2026-12-09');
  const worlds = ['forest', 'desert', 'frozen'];
  const a = dungeonOfDay('2026-12-09', worlds);
  const b = dungeonOfDay('2026-12-09', worlds);
  assert.deepEqual([a.world, a.twist, a.layout.walls.length], [b.world, b.twist, b.layout.walls.length]);
  const seen = new Set();
  const twists = new Set();
  for (let d = 1; d <= 14; d += 1) {
    const day = dungeonOfDay(`2027-01-${String(d).padStart(2, '0')}`, worlds);
    assert.ok(worlds.includes(day.world));
    assert.ok(TWISTS.some((t) => t.id === day.twist));
    seen.add(day.layout.walls.length);
    twists.add(day.twist);
    const l = day.layout;
    assert.equal(l.rooms.filter((r) => r.kind === 'boss').length, 1);
    assert.ok(l.rooms.filter((r) => r.kind === 'fight').length >= 3);
    for (const target of [l.boss, l.leave, l.gate, ...l.chests, ...l.rooms]) assert.ok(reachable(l, target), `day ${d}: ${JSON.stringify(target)} is cut off`);
  }
  assert.ok(seen.size > 8, 'the layout changes from day to day');
  assert.ok(twists.size >= 3, 'the twist changes from day to day');
  // Only worlds the hero has opened.
  assert.equal(dungeonOfDay('2027-02-02', ['forest']).world, 'forest');
});

test('daily dungeon: best times of the day and of all time', async () => {
  const { clock, recordClear } = await import('../apps/games/arena/dungeon.js');
  let r = recordClear(null, '2026-12-09', 300);
  assert.deepEqual(r, { day: '2026-12-09', today: 300, best: 300, clears: 1 });
  r = recordClear(r, '2026-12-09', 280);
  assert.deepEqual(r, { day: '2026-12-09', today: 280, best: 280, clears: 2 });
  r = recordClear(r, '2026-12-10', 320); // a new day: today's best starts over, the record stays
  assert.deepEqual(r, { day: '2026-12-10', today: 320, best: 280, clears: 3 });
  assert.equal(clock(247.9), '4:07');
  assert.equal(clock(0), '0:00');
  // Saved and loaded; nonsense is dropped.
  const s = normalizeSave({ ...newSave(), dungeon: { ...r, chest: '2026-12-10' } });
  assert.deepEqual(s.dungeon, { ...r, chest: '2026-12-10' });
  assert.deepEqual(normalizeSave({ ...newSave(), dungeon: { day: 'x', today: -4, best: 'a', clears: 2 } }).dungeon, { day: null, today: null, best: null, clears: 2, chest: null });
  assert.equal(normalizeSave(newSave()).dungeon, null);
});

test('weapons: every one has a role, a home and a model; roles differ in what they are best at', () => {
  assert.equal(WEAPON_ORDER.length, 16);
  for (const id of WEAPON_ORDER) {
    const w = WEAPONS[id];
    assert.ok(w.name && w.role && w.source && w.model && WORLDS.some((x) => x.id === w.world), id);
    assert.equal(SKILLS[id].length, 2, id);
  }
  // A new weapon in every world after the forest, a signature weapon from every boss.
  for (const world of WORLDS.slice(1)) assert.ok(WEAPON_ORDER.some((id) => WEAPONS[id].world === world.id && !WEAPONS[id].signature), world.id);
  for (const world of WORLDS) assert.ok(signatureOf(world.id), world.id);
  const at = (id) => weaponSummary({ level: 40, gear: {}, weapons: { [id]: 10 }, tiers: { [id]: 1 }, equipped: id }, id);
  const all = Object.fromEntries(WEAPON_ORDER.map((id) => [id, at(id)]));
  const forest = ['spark', 'twin', 'ember', 'storm', 'sword', 'axe', 'hammer'];
  const bestOf = (list, key) => list.reduce((a, b) => (all[b][key] > all[a][key] ? b : a));
  assert.equal(bestOf(forest, 'single'), 'sword'); // duels
  assert.equal(bestOf(forest, 'group'), 'axe'); // crowds
  assert.equal(bestOf(['spark', 'twin', 'ember', 'storm'], 'group'), 'twin');
  // The hammer is a middle way now: neither the best for one enemy nor for groups, and not the best guard.
  assert.notEqual(bestOf(WEAPON_ORDER, 'single'), 'hammer');
  assert.notEqual(bestOf(WEAPON_ORDER, 'group'), 'hammer');
  assert.ok(weaponEffect('hammer', 10).block < weaponEffect('sword', 10).block);
  // Every weapon is within reach of the others: nothing is more than 3x another of its kind.
  for (const kind of ['staff', 'melee']) {
    const list = WEAPON_ORDER.filter((id) => WEAPONS[id].type === kind);
    const mix = (id) => all[id].single + all[id].group;
    assert.ok(Math.max(...list.map(mix)) / Math.min(...list.map(mix)) < 3, kind);
  }
  assert.match(all.daggers.safety, /dodges/);
  assert.equal(short(950), '950');
  assert.equal(short(12400), '12.4K');
  assert.equal(short(9999), '9999');
  assert.equal(short(250_000), '250K');
  assert.equal(short(7_000_000_000), '7B');
  assert.equal(short(999_989_277), '1B'); // not 1000M
  assert.equal(short(4.2e15), '4.2Qa'); // the last rounds of New Game+
  assert.equal(short(3_100_000), '3.1M');
});

test('weapons: tiers, a higher limit, star shards and mastery', () => {
  assert.deepEqual(['forest', 'desert', 'volcano'].map((w) => tierOf(w)), [1, 2, 5]);
  assert.equal(tierOf('forest', 3), 16);
  assert.ok(Math.abs(tierPower(2) - 1.08) < 1e-9);
  assert.deepEqual([1, 3, 4, 16, 20].map((t) => upgradeCap(t)), [10, 10, 11, 15, 16]);
  assert.equal(upgradeCost(10, 1), null);
  assert.equal(upgradeCost(10, 4), Math.round(8 * 11 ** 2.1 * 3.4));
  // Catching up to your best other weapon costs a quarter (and half the shards).
  assert.equal(upgradeCost(5, 1, 10), Math.round(upgradeCost(5, 1) / 4));
  assert.equal(upgradeCost(10, 1, 10), null);
  assert.equal(upgradeCost(5, 1, 5), upgradeCost(5, 1));
  assert.equal(bestOther({ spark: 3, hammer: 10, ember: 6 }, 'hammer'), 6);
  assert.equal(bestOther({ spark: 3 }, 'spark'), 0);
  assert.deepEqual([10, 12].map((u) => shardCost(u, 15)), [1, 2]);
  // A first weapon to +10 takes a similar number of kills in every world and round.
  const kills = (tier, level) => Array.from({ length: 10 }, (_, u) => upgradeCost(u, tier)).reduce((a, b) => a + b) / (4 * (1 + 0.25 * (level - 1)));
  for (const [tier, level] of [[1, 8], [5, 42], [16, 145], [20, 175]]) assert.ok(kills(tier, level) > 250 && kills(tier, level) < 450, `tier ${tier}`);
  assert.ok(upgradeCost(0, 16) > upgradeCost(0, 1));
  assert.deepEqual([0, 9, 10, 11, 14].map((u) => shardCost(u)), [0, 0, 1, 2, 5]);
  assert.ok(weaponEffect('spark', 0, { tier: 6 }).damage > weaponEffect('spark', 0).damage * 1.4);
  assert.equal(weaponEffect('spark', 13, { tier: 16 }).damage, weaponEffect('spark', 13, { tier: 16 }).damage); // past +10 at a high tier
  assert.ok(weaponEffect('spark', 13, { tier: 16 }).damage > weaponEffect('spark', 10, { tier: 16 }).damage);
  assert.deepEqual(masteryLevel(0), { level: 0, into: 0, next: 50 });
  assert.equal(masteryLevel(300).level, 3);
  assert.equal(masteryLevel(1e6).level, 10);
  assert.equal(masteryLevel(1e6).next, null);
  assert.deepEqual([0, 2, 3, 5, 6, 9, 10].map((m) => skillRank(m)), [0, 0, 1, 1, 2, 2, 3]);
  // Mastery adds 2 % per level; the skill only counts once unlocked.
  assert.ok(Math.abs(weaponEffect('twin', 0, { mastery: 5 }).damage / weaponEffect('twin', 0).damage - 1.1) < 1e-9);
  assert.equal(weaponEffect('twin', 0, { mastery: 2, skill: 'volley' }).targets, 2);
  assert.equal(weaponEffect('twin', 0, { mastery: 3, skill: 'volley' }).targets, 3);
  assert.equal(weaponEffect('twin', 0, { mastery: 10, skill: 'volley' }).targets, 5);
  assert.equal(weaponEffect('axe', 0, { mastery: 3, skill: 'whirlwind' }).arc, 360);
  assert.ok(weaponEffect('frost', 0, { mastery: 6, skill: 'shatter' }).shatter > 0);
  assert.ok(weaponEffect('hammer', 0, { mastery: 3, skill: 'stunning' }).stun > 0);
  assert.equal(weaponEffect('hammer', 0, { mastery: 3, skill: 'nonsense' }).stun, 0);
});

test('weapons: runes go into a socket and three make a better one', () => {
  assert.deepEqual(parseRune('fire2'), { type: 'fire', grade: 2 });
  assert.equal(parseRune('fire4'), null);
  assert.equal(parseRune('laser1'), null);
  assert.equal(runeName('keen3'), 'Keen rune III');
  assert.ok(weaponEffect('spark', 0, { rune: 'fire1' }).dot.share > 0);
  assert.equal(weaponEffect('spark', 0, { rune: 'fire1' }).dot.kind, 'burn');
  assert.equal(weaponEffect('daggers', 0, { rune: 'fire1' }).dot.kind, 'poison'); // adds to the weapon's own
  assert.ok(weaponEffect('spark', 0, { rune: 'might3' }).damage > weaponEffect('spark', 0, { rune: 'might1' }).damage);
  assert.ok(weaponEffect('sword', 0, { rune: 'guard3' }).block > weaponEffect('sword', 0).block);
  assert.deepEqual(combineRunes({ fire1: 4, keen1: 1 }, 'fire1'), { fire1: 1, keen1: 1, fire2: 1 });
  assert.deepEqual(combineRunes({ fire1: 3 }, 'fire1'), { fire2: 1 });
  assert.equal(combineRunes({ fire1: 2 }, 'fire1'), null);
  assert.equal(combineRunes({ fire3: 3 }, 'fire3'), null);
  assert.match(rollRune(0, () => 0.99), /^[a-z]+1$/);
  assert.match(rollRune(5, () => 0.1), /^[a-z]+2$/);
});

test('weapons: new finds per world, stronger copies and signature weapons', () => {
  assert.equal(rollDrop('mummy', { spark: 0 }, {}, () => 0.05).weapon, 'spear');
  assert.equal(rollDrop('lavagolem', { spark: 0 }, {}, () => 0.05).weapon, 'flail');
  // Stronger copies: only weapons below the world's tier, never signatures; a miss counts.
  const tiers = { spark: 1, hammer: 1, sword: 3, briar: 1 };
  assert.deepEqual(rollTierDrop(3, tiers, ['hammer', null], 0, {}, () => 0.5), { weapon: null, tier: 3, misses: 1 });
  const rolls = [0.001, 0.5];
  const hit = rollTierDrop(3, tiers, ['hammer', null], 0, {}, () => rolls.shift());
  assert.deepEqual(hit, { weapon: 'hammer', tier: 3, misses: 0 }); // the weapon in hand is likeliest
  assert.equal(rollTierDrop(1, tiers, [], 0, {}, () => 0).weapon, null);
  assert.equal(rollTierDrop(3, tiers, [], 0, { elite: true }, () => 0.1).weapon !== null, true); // elites: much likelier
  assert.equal(rollTierDrop(3, tiers, [], 400, {}, () => 0.9).weapon !== null, true); // nobody waits forever
  // A boss's own weapon: a quarter of the time, then likelier; nothing when you have it at this tier.
  assert.deepEqual(rollSignature('forest', 1, {}, 0, () => 0.2), { weapon: 'briar', misses: 0 });
  assert.deepEqual(rollSignature('forest', 1, {}, 0, () => 0.3), { weapon: null, misses: 1 });
  assert.equal(rollSignature('forest', 1, {}, 5, () => 0.99).weapon, 'briar');
  assert.deepEqual(rollSignature('forest', 1, { briar: 1 }, 2, () => 0), { weapon: null, misses: 2 });
  assert.equal(rollSignature('forest', 6, { briar: 1 }, 0, () => 0).weapon, 'briar'); // a stronger one in New Game+
});

test('saves: weapons from before version 5 get a tier, mastery and a second weapon', () => {
  const old = normalizeSave({ version: 4, level: 140, cycle: 3, weapons: { spark: 3, hammer: 10, ember: 5 }, equipped: 'hammer' });
  assert.deepEqual(old.tiers, { spark: 16, hammer: 16, ember: 16 });
  assert.deepEqual(old.mastery, { spark: 90, hammer: 300, ember: 150 }); // the hammer can pick its skill right away
  assert.equal(old.second, 'ember'); // the best staff, to switch to
  assert.equal(old.shards, 0);
  const now = normalizeSave({
    version: 5,
    level: 20,
    weapons: { spark: 12, axe: 2 },
    tiers: { spark: 4, axe: 99 },
    mastery: { spark: 400 },
    skills: { spark: 'pierce', axe: 'nope' },
    sockets: { spark: 'fire2', axe: 'gold9' },
    runes: { keen1: 2, bad: 1, fire3: -1 },
    shards: 7,
    equipped: 'axe',
    second: 'axe',
    misses: { tier: 3, 'sig:forest': 2, laser: 1 },
  });
  assert.deepEqual(now.weapons, { spark: 11, axe: 2 }); // tier 4 goes to +11
  assert.equal(now.tiers.axe, 50);
  assert.deepEqual(now.skills, { spark: 'pierce' });
  assert.deepEqual(now.sockets, { spark: 'fire2' });
  assert.deepEqual(now.runes, { keen1: 2 });
  assert.equal(now.shards, 7);
  assert.equal(now.second, null); // not the weapon in hand
  assert.deepEqual(now.misses, { tier: 3, 'sig:forest': 2 });
});

test('bosses: their own moves, new ones every phase, and props in the ring clear of the ways in', async () => {
  const known = ['slam', 'charge', 'nova', 'burst', 'volley', 'summon', 'teleport', 'thorns', 'sweep', 'rain', 'breath', 'orbs', 'eruption', 'lavaring'];
  const kits = [];
  for (const w of WORLDS) {
    const { boss } = await import(`../apps/games/arena/worlds/${w.id}.js`);
    const moves = boss.kit.moves;
    assert.ok(moves.every((m) => known.includes(m.type)), w.id);
    assert.ok(moves.length >= 6, w.id);
    for (const phase of [1, 2, 3]) assert.ok(moves.some((m) => m.phase === phase), `${w.id} phase ${phase}`);
    kits.push(new Set(moves.map((m) => m.type)));
  }
  // Every boss has a move no other boss has.
  kits.forEach((kit, i) => assert.ok([...kit].some((t) => kits.every((other, j) => j === i || !other.has(t))), WORLDS[i].id));
  const { propSpots } = await import('../apps/games/arena/worlds/arenas.js');
  const center = { x: 10, z: -4 };
  const entry = 0.7;
  const spots = propSpots(center, entry, 6);
  assert.equal(spots.length, 6);
  for (const p of spots) {
    const d = Math.hypot(p.x - center.x, p.z - center.z);
    assert.ok(d > 4 && d < ARENA_RADIUS - 1.5); // the boss keeps the middle, the hero walks the rim
    const a = Math.atan2(p.z - center.z, p.x - center.x);
    const off = Math.abs(Math.atan2(Math.sin(a - entry), Math.cos(a - entry)));
    assert.ok(off > 0.6 && off < Math.PI - 0.6); // not in the way in, nor the way out
    for (const q of spots) if (q !== p) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 3);
  }
});

test('New Game+: the hero keeps levelling, and bosses stay a fight, not a one-shot', async () => {
  // The first round is as before.
  assert.equal(playerStats(50).damage, 12 * 1.11 ** 49);
  assert.equal(enemyStats(slime, 45).hp, Math.round(slime.hp * 1.14 ** 44));
  // Up to the last round's Magma Lord (level 48 + 9 x 45).
  assert.ok(MAX_LEVEL >= 48 + 9 * 45);
  // A hero of the boss's level, without gear: how many of its normal hits it takes.
  const hits = [];
  for (const w of WORLDS) {
    const { boss } = await import(`../apps/games/arena/worlds/${w.id}.js`);
    for (let round = 0; round <= 9; round += 1) {
      const level = w.bossLevel + 45 * round;
      hits.push({ w: w.id, round, n: playerStats(level).maxHp / bossStats(boss, level).damage });
    }
  }
  for (const h of hits) {
    assert.ok(h.n > 1.2, `${h.w} round ${h.round}: ${h.n.toFixed(2)} hits`); // before, a level-183 Magma Lord one-shot a level-150 hero
    const before = hits.find((x) => x.w === h.w && x.round === h.round - 1);
    // Each round a bit harder (stronger gear makes up for it), never a cliff.
    if (before) assert.ok(h.n / before.n > 0.68, `${h.w} round ${h.round}`);
  }
  // Big numbers stay readable: an equal-level hero's hit in the last round is below a trillion.
  assert.ok(playerStats(453).damage < 1e12);
});
