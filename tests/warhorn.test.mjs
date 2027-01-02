// Warhorn: the rules, and bots that play it. The bots check what the game is
// about: neither only recruiting nor only fighting gets you through.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../apps/games/warhorn/rules.js';
import * as B from '../apps/games/warhorn/battle.js';
import { summary } from '../apps/games/warhorn/summary.js';

const plain = R.statsOf(R.newSave());
/** Counts the wins of a bot over many roads of a stage, with `power` times the usual strength. */
function wins(stage, style, power = 1, n = 12) {
  let won = 0;
  for (let seed = 1; seed <= n; seed += 1) {
    if (B.autoplay({ stage, seed, stats: { ...plain, damage: power * B.toughness(stage) } }, style, { slow: 0.4 }).over === 'won') won += 1;
  }
  return won / n;
}

test('the formation never covers both sides of the road', () => {
  for (const n of [1, 2, 7, 30, 99, 5000]) {
    const { shown, cols, half } = B.formation(n);
    assert.equal(shown, Math.min(n, B.SHOWN));
    assert.ok(half < B.LANE, `${n} soldiers reach ${half}`);
    for (let i = 0; i < shown; i += 1) assert.ok(Math.abs(B.slot(i, shown, cols).x) <= half + 1e-9 && B.slot(i, shown, cols).d <= 0);
  }
});

test('deciding between gate and horde wins; only building or only fighting does not', () => {
  for (const stage of [4, 10, 23]) {
    const decide = wins(stage, 'decide', 1.1);
    assert.ok(decide >= 0.75, `stage ${stage}: deciding wins ${decide}`);
    for (const style of ['build', 'fight', 'middle']) {
      const won = wins(stage, style, 1.1);
      assert.ok(won <= decide - 0.5, `stage ${stage}: ${style} wins ${won}, deciding ${decide}`);
    }
  }
});

test('the first stage is kind, and strength matters later', () => {
  let won = 0;
  for (let seed = 1; seed <= 10; seed += 1) won += B.autoplay({ stage: 1, seed, stats: plain }, 'decide', { slow: 0.5 }).over === 'won' ? 1 : 0;
  assert.ok(won >= 9, `${won} of 10`);
  assert.equal(wins(12, 'decide', 0.6), 0);
  assert.equal(wins(12, 'decide', 1.6), 1);
});

test('the campaign can be played through with the coins it pays', () => {
  const save = R.newSave();
  let battles = 0;
  while (save.stage <= 45 && battles < 110) {
    const stage = save.stage;
    const battle = B.autoplay({ stage, stats: R.statsOf(save), seed: stage * 100 + battles }, 'decide', { slow: 0.4 });
    R.finishBattle(save, { stage, won: battle.over === 'won', coins: battle.coins, peak: battle.army.peak });
    battles += 1;
    for (;;) {
      const next = R.UPGRADES.map((u) => [R.upgradeCost(u.id, R.levelOf(save, u.id)) ?? Infinity, u.id]).sort((a, b) => a[0] - b[0])[0];
      if (!R.buyUpgrade(save, next[1])) break;
    }
  }
  assert.ok(save.stage > 45, `stuck at stage ${save.stage} after ${battles} battles`);
});

test('an endless march ends, and a stronger army gets further', () => {
  const far = (power) => {
    const battle = B.autoplay({ stage: R.ENDLESS_FROM, endless: true, seed: 3, stats: { ...plain, damage: power * B.toughness(R.ENDLESS_FROM) } }, 'decide', { limit: 1500 });
    assert.equal(battle.over, 'lost');
    return battle.distance;
  };
  assert.ok(far(3) > far(1) * 1.3);
});

/** A battle with only the given thing on the road. */
function only(stats, things, x = 0) {
  const battle = B.createBattle({ stage: 1, stats: { ...plain, ...stats }, seed: 1 });
  battle.step(1 / 60); // the first encounters appear
  battle.things.length = 0;
  battle.enemies.length = 0;
  for (const t of things) (t.type === 'enemy' ? battle.enemies : battle.things).push({ hit: 0, id: 900 + battle.things.length, ...t });
  battle.steer(x);
  battle.army.x = x;
  return battle;
}
const play = (battle, seconds) => {
  const events = [];
  for (let t = 0; t < seconds && !battle.over; t += 1 / 60) {
    battle.step(1 / 60);
    events.push(...battle.takeEvents());
  }
  return events;
};
const gate = (more) => ({ type: 'gate', kind: 'add', x: B.LANE, d: 12, value: 2, max: 20, step: 1, ...more });

test('gates: arrows fill them up to their top, and only the side you are on counts', () => {
  const battle = only({}, [gate()], B.LANE);
  const events = play(battle, 4);
  assert.equal(events.filter((e) => e.type === 'full').length, 1);
  assert.equal(battle.army.count, 30);
  const other = only({}, [gate()], -B.LANE);
  play(other, 4);
  assert.equal(other.army.count, 10);
  // Faster with the Herald.
  const at = (recruiting) => {
    const b = only({ recruiting }, [gate({ max: 500, d: 20 })], B.LANE);
    play(b, 2);
    return b.things[0].value;
  };
  assert.ok(at(2) > at(1) * 1.5);
});

test('gates: a red one costs soldiers, a multiplier counts the army', () => {
  const red = only({}, [gate({ value: -4, max: 10, step: 1e9 })], B.LANE);
  play(red, 4);
  assert.equal(red.army.count, 6);
  const times = only({}, [gate({ kind: 'times', value: 1.5, max: 1.5, step: Infinity })], B.LANE);
  play(times, 4);
  assert.equal(times.army.count, 15);
});

test('crates: broken they pay, rammed they hurt', () => {
  const crate = (more) => ({ type: 'crate', x: B.LANE, d: 14, hp: 20, maxHp: 20, reward: 'weapon', amount: 0, ...more });
  const good = only({}, [crate()], B.LANE);
  play(good, 4.5);
  assert.equal(good.army.weapon, 1);
  assert.equal(good.army.count, 10);
  const bad = only({}, [crate({ hp: 1e9, maxHp: 1e9 })], B.LANE);
  play(bad, 4.5);
  assert.equal(bad.army.weapon, 0);
  assert.equal(bad.army.count, 7);
});

test('the horde comes after you, shields and armour help', () => {
  const foe = (i) => ({ type: 'enemy', kind: 'grunt', id: i, x: B.LANE, d: 8 + i * 0.5, hp: 1e9, maxHp: 1e9, bite: 1 });
  const four = [0, 1, 2, 3].map(foe);
  const battle = only({}, structuredClone(four), -B.LANE);
  play(battle, 5);
  assert.equal(battle.army.count, 6);
  const shielded = only({}, structuredClone(four), -B.LANE);
  shielded.army.shields = 3;
  play(shielded, 5);
  assert.equal(shielded.army.count, 9);
  assert.equal(shielded.army.shields, 0);
  const armoured = only({ armour: 1 }, structuredClone(four), -B.LANE);
  play(armoured, 5);
  assert.equal(armoured.army.count, 10);
});

test('a boss marks the strip it hits, and stepping aside saves the army', () => {
  const fight = (dodge) => {
    const battle = B.createBattle({ stage: 10, seed: 4, stats: { ...plain, recruits: 60, damage: 0.0001 } });
    while (!battle.boss) (battle.step(1 / 60), (battle.enemies.length = 0), (battle.things.length = 0));
    while (!battle.warnings.length) (battle.step(1 / 60), (battle.enemies.length = 0), (battle.things.length = 0));
    const before = battle.army.count;
    if (dodge) battle.steer(battle.warnings[0].x > 0 ? -3.9 : 3.9);
    while (battle.warnings.length && !battle.over) (battle.step(1 / 60), (battle.enemies.length = 0), (battle.things.length = 0));
    return before - battle.army.count;
  };
  assert.ok(fight(false) > 5);
  assert.equal(fight(true), 0);
});

test('a road is the same every time for the same seed, and ends after its encounters', () => {
  const read = () => {
    const road = B.createRoad(7, { seed: 42 });
    const list = [];
    for (let e = road.next(); e; e = road.next()) list.push(e);
    return list;
  };
  assert.deepEqual(read(), read());
  assert.equal(read().length, B.createRoad(7).length);
  assert.equal(read()[0].name, 'split');
});

test('upgrades: prices rise, coins are paid, the top is the top', () => {
  const save = { ...R.newSave(), coins: 1000 };
  for (const u of R.UPGRADES) {
    assert.ok(R.upgradeCost(u.id, 3) > R.upgradeCost(u.id, 0));
    assert.equal(R.upgradeCost(u.id, u.max), null);
    assert.ok(u.id === 'armour' ? u.value(u.max) < 0.5 : u.value(1) > u.value(0));
  }
  assert.equal(R.buyUpgrade(save, 'recruits'), true);
  assert.equal(save.coins, 970);
  assert.equal(R.statsOf(save).recruits, 12);
  save.coins = 5;
  assert.equal(R.buyUpgrade(save, 'recruits'), false);
  assert.equal(save.coins, 5);
});

test('the end of a battle: stages open, old ones pay less, records are kept', () => {
  const save = R.newSave();
  assert.deepEqual(R.finishBattle(save, { stage: 1, won: false, coins: 7.4, peak: 12 }), { bonus: 0, unlocked: false, record: false });
  assert.deepEqual([save.stage, save.coins, save.battles], [1, 7, 1]);
  const first = R.finishBattle(save, { stage: 1, won: true, coins: 10, peak: 40 });
  assert.equal(first.unlocked, true);
  assert.equal(save.stage, 2);
  const again = R.finishBattle(save, { stage: 1, won: true });
  assert.ok(again.bonus < first.bonus && !again.unlocked && save.stage === 2);
  assert.equal(save.bestArmy, 40);
  assert.equal(R.finishBattle(save, { distance: 321.7 }).record, true);
  assert.equal(R.finishBattle(save, { distance: 300 }).record, false);
  assert.equal(save.endless, 321);
  assert.equal(R.regionOf(10).id, 'meadow');
  assert.equal(R.regionOf(11).id, 'dunes');
  assert.equal(R.regionOf(41).id, 'meadow');
});

test('saved games are cleaned, and the card tells where you are', () => {
  assert.equal(R.normalizeSave(null), null);
  assert.equal(R.normalizeSave({ stage: 3, version: 99 }), null);
  const s = R.normalizeSave({ stage: '7', coins: -5, upgrades: { damage: 3, rate: 9999, nonsense: 4 }, battles: 9, endless: 50, extra: 1 });
  assert.deepEqual(s, { version: 1, stage: 7, coins: 0, upgrades: { damage: 3, rate: 25 }, battles: 9, wins: 0, bestArmy: 0, endless: 50 });
  const store = (save) => ({ get: () => save });
  assert.equal(summary({ store: store(null) }), 'Not played yet');
  assert.equal(summary({ store: store(s) }), 'Stage 7, Green Mile, endless record 50 m');
});
