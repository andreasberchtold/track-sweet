// Warhorn: one battle, as plain rules without graphics, so it can be tested
// (and balanced) by letting bots play it.
//
// The army marches up a road and can only move left and right. It shoots
// straight ahead on its own. Everything worth having stands on one side of
// the road, the horde comes down the other: shots that fill a recruiting
// gate are shots that do not stop the horde.
//
// Distances: x is across the road (-ROAD..ROAD), d is how far ahead of the
// army something is (0 = at the front row). The road comes towards the army,
// so d shrinks as it marches.

import { coinScale, isBigBoss } from './rules.js';

export const ROAD = 5.2; // half the width of the road
export const LANE = 2.6; // the middle of each side
const REACH = 3.9; // how far to the side the middle of the army can go
export const MARCH = 3.4; // units per second
export const RANGE = 24; // how far arrows fly
const ARROW = 36; // arrow speed
const SIDESTEP = 15; // how fast the army moves to the side
export const SIGHT = 52; // things appear this far ahead
export const SHOWN = 99; // soldiers drawn (and shooting); more count in their strength
const STEP = 26; // distance between two encounters
const SECONDS = STEP / MARCH;
const HOLD = 12.5; // how far away a boss stays at first
const SHOTS = 1.5; // shots per second without upgrades, as in rules.js

/** Weapons found in crates; each hits harder than the one before. */
export const WEAPONS = [
  { name: 'Short bow', damage: 1 },
  { name: 'Longbow', damage: 1.3 },
  { name: 'Crossbow', damage: 1.7 },
  { name: 'Fire bow', damage: 2.2 },
  { name: 'Storm bow', damage: 2.9 },
];

/** hp, bite (soldiers it takes) and price are shares of a normal one. */
export const KINDS = {
  grunt: { hp: 1, bite: 1, speed: 1.3, size: 0.42 },
  runner: { hp: 0.55, bite: 0.8, speed: 3.4, size: 0.36 },
  shield: { hp: 2.4, bite: 1.4, speed: 0.9, size: 0.46 },
  brute: { hp: 7, bite: 5, speed: 0.7, size: 0.85 },
};

export function seeded(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where the soldiers stand: at most 9 abreast, so an army never covers both sides. */
export function formation(n) {
  const shown = Math.min(n, SHOWN);
  const cols = Math.max(1, Math.min(9, Math.ceil(Math.sqrt(shown * 0.95))));
  return { shown, cols, half: ((cols - 1) * 0.42) / 2 };
}
export function slot(i, shown, cols) {
  const row = Math.floor(i / cols);
  const inRow = Math.min(cols, shown - row * cols);
  return { x: ((i % cols) - (inRow - 1) / 2) * 0.42, d: -row * 0.46 };
}

// ---- what comes up the road ---------------------------------------------------

/** How much tougher everything is than in stage 1. */
/** The first stages are kinder. */
const EASY = [0.82, 0.9, 0.96];
export const toughness = (stage) => (EASY[stage - 1] ?? 1) * 1.1 ** Math.min(stage - 1, 40) * 1.065 ** Math.max(0, stage - 41);

/**
 * The road of a stage (or of an endless march): next() gives one encounter
 * after the other. It keeps a guess of how big an army usually is by then,
 * and gives each encounter a little more to shoot than there is time for.
 */
export function createRoad(stage, { endless = false, seed = stage } = {}) {
  const rng = seeded(seed * 7919 + (endless ? 17 : 3));
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const length = endless ? Infinity : Math.min(8, 4 + Math.floor((stage - 1) / 2));
  const tough = toughness(stage);
  let size = 10; // the army we expect
  let power = 1; // its weapons
  let index = 0;
  let last = '';
  let tier = 0;
  let side = rng() < 0.5 ? -1 : 1;

  // Endless: every encounter a little tougher than the one before, and the recruits come in smaller steps.
  const ramp = () => (endless ? 1.06 ** index : 1);
  const slower = () => (endless ? 1 / (1 + index * 0.16) : 1);
  const output = () => size * power * SHOTS * 0.85 * tough; // expected damage per second
  const kinds = () => {
    const list = ['grunt', 'grunt'];
    if (stage >= 3 || index > 6) list.push('runner');
    if (stage >= 6 || index > 9) list.push('shield');
    return list;
  };

  /** A horde on one side (or all over the road, side 0) worth `share` of the time. */
  function horde(at, where, share, { brutes = 0, kind = pick(kinds()) } = {}) {
    const late = ramp();
    const hp = output() * SECONDS * share * late;
    const bite = size * share * 1.35 * late;
    const weight = { grunt: 1, runner: 1.3, shield: 0.55 }[kind];
    const bodies = Math.round(Math.min(80, 12 + size * 0.42) * weight * Math.min(1.25, share * 2) * (where ? 1 : 1.2));
    const units = bodies + brutes * KINDS.brute.hp / KINDS[kind].hp;
    const unitHp = hp / units / KINDS[kind].hp;
    const unitBite = bite / (bodies * KINDS[kind].bite + brutes * KINDS.brute.bite);
    const out = [];
    for (let i = 0; i < bodies + brutes; i += 1) {
      const type = i < bodies ? kind : 'brute';
      const k = KINDS[type];
      const spread = where ? 1.9 : 4.2;
      out.push({
        type: 'enemy',
        kind: type,
        x: where * LANE + (rng() * 2 - 1) * spread,
        at: at + (type === 'brute' ? 1 + rng() * 2 : rng() * Math.min(9, 3 + bodies * 0.12)) + (kind === 'runner' ? 7 : 0),
        hp: Math.max(1, unitHp * k.hp),
        worth: endless ? 1.05 ** index : 1, // coins follow the toughness
        bite: unitBite * k.bite, // can be under 1: a chance to take a soldier
      });
    }
    return out;
  }
  function gate(at, where, { share = 0.52, gain = 0.8, start = 0.15, kind = 'add' } = {}) {
    const max = Math.round(size * gain * slower() + 3);
    const first = Math.round(max * start);
    const step = (output() * SECONDS * share) / (max - first);
    return { type: 'gate', kind, x: where * LANE, at, value: first, max, step };
  }
  const times = (at, where, factor) => ({ type: 'gate', kind: 'times', x: where * LANE, at, value: factor, max: factor, step: Infinity });
  const crate = (at, where, reward, share = 0.55, amount = 0) => ({ type: 'crate', x: where * LANE, at, hp: output() * SECONDS * share, reward, amount });
  const grows = (gain) => (size += Math.round(size * gain * slower() + 3) * 0.66);

  const ENCOUNTERS = {
    /** The heart of the game: recruits on one side, the horde on the other. */
    split(at) {
      const out = [gate(at, side), ...horde(at - 2, -side, 0.44)];
      grows(0.8);
      return out;
    },
    /** A better weapon in a crate, the horde on the other side. */
    weapon(at) {
      tier += 1;
      const out = [crate(at, side, 'weapon'), ...horde(at - 1, -side, 0.42)];
      power *= 1.2;
      return out;
    },
    /** A gate that costs soldiers unless it is shot up, beside a small safe one. */
    trap(at) {
      const big = gate(at, side, { start: -0.4, gain: 1, share: 0.75 });
      const small = gate(at, -side, { start: 0.5, gain: 0.2, share: 0.3 });
      const out = [big, small, ...horde(at + 5, 0, 0.26)];
      grows(0.7);
      return out;
    },
    /** Count: more now, or a share on top? */
    sums(at) {
      const factor = endless ? 1 + Math.round(40 * slower() + 5) / 100 : pick([1.3, 1.4, 1.5]);
      const out = [gate(at, side, { gain: 0.7, share: 0.5 }), times(at, -side, factor), ...horde(at + 4, 0, 0.24, { kind: 'grunt' })];
      grows(0.6);
      return out;
    },
    /** No choice but to fight. */
    flood(at) {
      return [...horde(at, 0, 0.66, { brutes: stage >= 5 || index > 7 ? 1 + Math.floor(rng() * 2) : 0 })];
    },
    /** Prisoners in a crate, big ones coming for you. */
    captives(at) {
      const out = [crate(at, side, 'soldiers', 0.55, Math.round(size * 0.75 * slower() + 3)), ...horde(at - 2, -side, 0.42, { brutes: stage >= 5 || index > 7 ? 2 : 0 })];
      grows(0.75);
      return out;
    },
    /** Something that lasts for the rest of the battle. */
    supply(at) {
      const reward = pick(stage >= 7 || endless ? ['drum', 'shields', 'catapult'] : ['drum', 'shields']);
      const out = [crate(at, side, reward, 0.5, reward === 'shields' ? Math.round(size * 0.45 + 4) : 0), ...horde(at - 1, -side, 0.42)];
      power *= 1.06;
      return out;
    },
  };

  function choose() {
    if (index === 0) return 'split';
    const list = ['split', 'split'];
    if (stage >= 2 || index > 2) list.push('flood');
    if (stage >= 2 || index > 2) list.push('captives');
    if (stage >= 3 || index > 3) list.push('sums');
    if (stage >= 4 || index > 3) list.push('trap');
    if (stage >= 5 || index > 4) list.push('supply');
    const weaponEvery = endless ? 5 : 3;
    if (tier < WEAPONS.length - 1 && index % weaponEvery === (stage === 1 ? 2 : 1)) return 'weapon';
    return pick(list.filter((x) => x !== last || x === 'split'));
  }

  return {
    length,
    /** The next encounter: a list of things with the distance they stand at; null when only the boss is left. */
    next() {
      if (index >= length) return null;
      const name = choose();
      const at = 34 + index * STEP;
      const things = ENCOUNTERS[name](at);
      last = name;
      index += 1;
      side = rng() < 0.7 ? -side : side;
      return { name, at, things };
    },
    /** The boss at the end (in an endless march: one every eight encounters). */
    boss() {
      const big = !endless && isBigBoss(stage);
      const late = ramp();
      return {
        type: 'boss',
        big,
        at: 34 + index * STEP + 6,
        worth: endless ? 1.05 ** index : 1,
        hp: output() * (big ? 15 : 9) * late,
        side,
        gain: Math.round(size * 0.22 + 2),
        step: (output() * 2.2) / (size * 0.22 + 2),
        minions: Math.min(16, 6 + Math.round(size * 0.05)),
        minionHp: (output() * 1.5) / 10,
        bite: (size * 0.3 * late) / 10,
      };
    },
    get index() {
      return index;
    },
  };
}

// ---- the battle ----------------------------------------------------------------

/**
 * stats: what the upgrades give (rules.js statsOf). step(dt) moves everything
 * on; what happened is in `events` until takeEvents() empties it.
 */
export function createBattle({ stage = 1, endless = false, stats, seed }) {
  const road = createRoad(stage, { endless, seed });
  const rng = seeded((seed ?? stage) * 31 + 5);
  const things = []; // gates and crates
  const enemies = [];
  const arrows = [];
  const warnings = []; // where the boss is about to strike: { x, half, time, total }
  let events = [];
  let id = 1;
  let boss = null;
  let nextAt = null; // the encounter that comes next
  let shotDebt = 0;
  let stoneIn = 2;
  const emit = (type, data) => events.push({ type, ...data });

  const army = { x: 0, target: 0, count: Math.round(stats.recruits), peak: Math.round(stats.recruits), weapon: 0, drum: 0, shields: 0, catapults: 0, lost: 0 };
  const battle = {
    stage,
    endless,
    army,
    things,
    enemies,
    arrows,
    warnings,
    time: 0,
    distance: 0,
    coins: 0,
    kills: 0,
    over: null, // 'won' or 'lost'
    get boss() {
      return boss;
    },
    /** 0..1 up to the boss. */
    get progress() {
      return endless ? 0 : Math.min(1, battle.distance / (34 + road.length * STEP));
    },
    /** Move the army's middle to x. */
    steer(x) {
      army.target = Math.max(-REACH, Math.min(REACH, x));
    },
    step,
    takeEvents() {
      const list = events;
      events = [];
      return list;
    },
  };
  queue();

  function queue() {
    const next = endless && road.index && road.index % 8 === 0 && !battle.bossDoneAt?.has(road.index) ? null : road.next();
    if (next) nextAt = { at: next.at, things: next.things };
    else {
      const b = road.boss();
      (battle.bossDoneAt ??= new Set()).add(road.index);
      nextAt = { at: b.at, boss: b };
    }
  }

  const damage = () => WEAPONS[army.weapon].damage * stats.damage * (army.count / Math.min(army.count, SHOWN));
  battle.damagePerSecond = () => army.count * WEAPONS[army.weapon].damage * stats.damage * stats.rate * (1 + 0.2 * army.drum);

  /** Soldiers fall: shields go first, armour saves some. */
  function lose(n, x = army.x) {
    let left = Math.max(0, n);
    const held = Math.min(army.shields, Math.ceil(left));
    army.shields -= held;
    left -= held;
    if (left <= 0) return emit('blocked', { x });
    // Whole soldiers: 2.4 is 2, and a third with a chance of 0.4. Armour saves each with its chance.
    const expected = left * (1 - stats.armour);
    let gone = Math.floor(expected) + (rng() < expected % 1 ? 1 : 0);
    gone = Math.min(gone, army.count);
    if (!gone) return;
    army.count -= gone;
    army.lost += gone;
    emit('lost', { n: gone, x });
    if (army.count <= 0) {
      battle.over = 'lost';
      emit('over', { won: false });
    }
  }
  function gain(n) {
    const count = Math.max(0, Math.round(n));
    if (!count) return;
    army.count += count;
    army.peak = Math.max(army.peak, army.count);
    emit('gain', { n: count });
  }

  function hurt(e, amount) {
    e.hp -= amount;
    e.hit = 0.12;
    if (e.hp > 0) return false;
    e.dead = true;
    battle.kills += 1;
    const coins = (e.kind === 'brute' ? 1.6 : 0.22) * coinScale(stage) * stats.loot * (e.worth ?? 1);
    battle.coins += coins;
    emit('kill', { x: e.x, d: e.d, kind: e.kind });
    return true;
  }

  function reward(c) {
    if (c.reward === 'weapon') army.weapon = Math.min(WEAPONS.length - 1, army.weapon + 1);
    if (c.reward === 'drum') army.drum += 1;
    if (c.reward === 'shields') army.shields += c.amount;
    if (c.reward === 'catapult') army.catapults += 1;
    emit('reward', { reward: c.reward, amount: c.amount, x: c.x, d: c.d });
    if (c.reward === 'soldiers') gain(c.amount);
  }

  function step(dt) {
    if (battle.over) return;
    battle.time += dt;
    const marching = !boss || boss.d > 20;
    const move = MARCH * dt; // the road keeps moving in a boss fight too: the boss walks backwards in front of the army
    if (marching || boss) battle.distance += move;

    // The army.
    const dx = army.target - army.x;
    army.x += Math.sign(dx) * Math.min(Math.abs(dx), SIDESTEP * dt);
    const { shown, cols, half } = formation(army.count);

    // New things come into sight.
    while (nextAt && nextAt.at - battle.distance < SIGHT) {
      if (nextAt.boss) {
        const b = nextAt.boss;
        boss = { ...b, d: b.at - battle.distance, x: 0, maxHp: b.hp, target: 0, act: null, wait: 3.2, supplyIn: 2, moves: 0, time: 0, hit: 0, size: b.big ? 1.9 : 1.35 };
        emit('boss', { big: b.big });
        nextAt = null;
      } else {
        for (const t of nextAt.things) {
          const thing = { ...t, id: (id += 1), d: t.at - battle.distance, hit: 0 };
          if (t.type === 'enemy') {
            thing.maxHp = t.hp;
            enemies.push(thing);
          } else {
            if (t.type === 'crate') thing.maxHp = t.hp;
            things.push(thing);
          }
        }
        queue();
      }
    }

    // Shooting: every shown soldier, one after the other, straight ahead.
    shotDebt += shown * stats.rate * (1 + 0.2 * army.drum) * dt;
    while (shotDebt >= 1) {
      shotDebt -= 1;
      const s = slot(Math.floor(rng() * shown), shown, cols);
      arrows.push({ x: army.x + s.x + (rng() - 0.5) * 0.16, d: s.d + 0.4, power: damage(), from: s.d });
    }

    // Catapults: a stone on the nearest crowd, whichever side it is on.
    if (army.catapults && (stoneIn -= dt) <= 0) {
      stoneIn = 2.4 / army.catapults;
      let best = null;
      for (const e of enemies) if (e.d > 3 && e.d < RANGE && (!best || e.d < best.d)) best = e;
      const at = best ?? (boss && boss.d < RANGE ? boss : null);
      if (at) {
        const force = battle.damagePerSecond() * 0.55;
        emit('stone', { x: at.x, d: at.d });
        for (const e of enemies) if (!e.dead && Math.hypot(e.x - at.x, e.d - at.d) < 1.9) hurt(e, force * 0.35);
        if (at === boss) hitBoss(force);
      }
    }

    moveArrows(dt);

    // Gates and crates.
    for (const t of things) {
      t.d -= move;
      t.hit = Math.max(0, t.hit - dt);
      if (t.d > 0 || t.done) continue;
      t.done = true;
      if (Math.abs(army.x - t.x) > LANE) continue; // passed on the other side
      if (t.type === 'gate') {
        emit('gate', { x: t.x, value: t.value, kind: t.kind });
        t.taken = true;
        if (t.kind === 'times') gain(army.count * (t.value - 1));
        else if (t.value >= 0) gain(t.value);
        else lose(-t.value);
      } else if (!t.broken) {
        // Ran into a crate: it breaks, and so do some soldiers.
        t.broken = true;
        emit('crash', { x: t.x });
        lose(Math.max(1, army.count * 0.3 * (t.hp / t.maxHp)));
      }
    }

    // The horde: comes down its side, then goes for the army.
    for (const e of enemies) {
      const k = KINDS[e.kind];
      e.hit = Math.max(0, e.hit - dt);
      e.d -= move + (e.d < RANGE + 14 ? k.speed * dt : 0);
      if (e.d < 13) {
        const to = army.x + Math.max(-half, Math.min(half, e.x - army.x));
        const gap = to - e.x;
        e.x += Math.sign(gap) * Math.min(Math.abs(gap), (e.kind === 'runner' ? 3.6 : 2.5) * dt);
      }
      if (e.d < 0.45 && Math.abs(e.x - army.x) < half + k.size + 0.35) {
        e.dead = true;
        emit('bite', { x: e.x, kind: e.kind });
        lose(e.bite, e.x);
        if (battle.over) return;
      } else if (e.d < -7) e.dead = true; // got past
    }

    if (boss) stepBoss(dt);
    sweep(enemies, (e) => e.dead);
    sweep(things, (t) => t.broken || t.d < -8);
  }

  function moveArrows(dt) {
    const fly = ARROW * dt;
    for (const a of arrows) {
      const from = a.d;
      a.d += fly;
      if (a.d - a.from > RANGE) {
        a.dead = true;
        continue;
      }
      // The nearest thing in its way; what strength is left flies on.
      for (let guard = 0; guard < 4 && !a.dead; guard += 1) {
        let best = null;
        let bestD = a.d + 0.3;
        for (const e of enemies) {
          if (e.dead || e.d > bestD || e.d < from - 0.6) continue;
          if (Math.abs(e.x - a.x) < KINDS[e.kind].size) (best = e), (bestD = e.d);
        }
        for (const t of things) {
          if (t.done || t.broken || t.d > bestD || t.d < from - 0.3) continue;
          if (Math.abs(t.x - a.x) < (t.type === 'gate' ? 2.4 : 1.25)) (best = t), (bestD = t.d);
        }
        if (boss && boss.hp > 0 && boss.d < bestD && boss.d > from - 1 && Math.abs(boss.x - a.x) < boss.size) (best = boss), (bestD = boss.d);
        if (!best) break;
        if (best === boss) {
          hitBoss(a.power);
          a.dead = true;
        } else if (best.type === 'enemy') {
          const before = best.hp;
          hurt(best, a.power);
          a.power -= before;
          if (a.power <= 0.05) a.dead = true;
        } else if (best.type === 'gate') {
          a.dead = true;
          best.hit = 0.12;
          if (best.kind === 'add' && best.value < best.max) {
            best.fill = (best.fill ?? 0) + (a.power * stats.recruiting) / best.step;
            const whole = Math.floor(best.fill);
            if (whole) {
              best.fill -= whole;
              best.value = Math.min(best.max, best.value + whole);
              if (best.value === best.max) emit('full', { x: best.x, d: best.d });
            }
          }
        } else {
          best.hp -= a.power;
          best.hit = 0.12;
          a.dead = true;
          if (best.hp <= 0) {
            best.broken = true;
            reward(best);
          }
        }
      }
    }
    sweep(arrows, (a) => a.dead);
  }

  // ---- the boss ----

  function hitBoss(amount) {
    if (boss.hp <= 0 || boss.d > RANGE + 2) return;
    boss.hp -= amount;
    boss.hit = 0.1;
    if (boss.hp > 0) return;
    boss.hp = 0;
    battle.coins += (boss.big ? 26 : 8) * coinScale(stage) * stats.loot * boss.worth;
    warnings.length = 0;
    emit('bossdown', { x: boss.x, d: boss.d, big: boss.big });
    for (const e of enemies) if (!e.dead) (e.dead = true), emit('kill', { x: e.x, d: e.d, kind: e.kind });
    if (endless) {
      boss = null;
      queue();
    } else {
      battle.over = 'won';
      emit('over', { won: true });
    }
  }

  function stepBoss(dt) {
    const b = boss;
    if (!b) return;
    b.hit = Math.max(0, b.hit - dt);
    // It comes up to fighting distance, then closer and closer: no waiting it out.
    if (b.d > HOLD && b.time === 0) {
      b.d -= (MARCH + 1.5) * dt;
      if (b.d > HOLD) return;
    }
    b.time += dt;
    const keep = Math.max(1, HOLD - Math.max(0, b.time - 8) * 0.35);
    if (!b.act || b.act.type !== 'charge') b.d += Math.sign(keep - b.d) * Math.min(Math.abs(keep - b.d), 6 * dt);
    if (b.d < 1.6 && b.act?.type !== 'charge') {
      b.crush = (b.crush ?? 0) - dt;
      if (b.crush <= 0) {
        b.crush = 0.6;
        emit('slam', { x: army.x });
        lose(Math.max(2, army.count * 0.2));
        if (battle.over) return;
      }
    }
    if (!b.act) b.x += Math.sign(b.target - b.x) * Math.min(Math.abs(b.target - b.x), 2.6 * dt);

    // Recruits keep coming, on the side where the boss is not going.
    b.supplyIn -= dt;
    if (b.supplyIn <= 0) {
      b.supplyIn = 6.5;
      b.side = -b.side;
      b.target = -b.side * LANE;
      things.push({ id: (id += 1), type: 'gate', kind: 'add', x: b.side * LANE, d: RANGE + 6, value: 1, max: b.gain, step: b.step, hit: 0 });
    }

    // Its attacks: shown on the ground first, so they can be dodged.
    if (b.act) return act(dt);
    b.wait -= dt;
    if (b.wait > 0) return;
    const moves = b.big || stage > 10 || endless ? ['slam', 'summon', 'charge', 'rain'] : stage > 3 ? ['slam', 'summon', 'charge'] : ['slam', 'summon'];
    const type = moves[(b.moves + (stage % moves.length)) % moves.length];
    b.moves += 1;
    b.act = { type, time: 0 };
    if (type === 'slam') warn(army.x, 1.7, 1.25);
    if (type === 'charge') (b.act.x = army.x), warn(army.x, 1.5, 1.35);
    if (type === 'rain') for (const x of [-4, -1.3, 1.3, 4].filter((_, i) => i !== (b.act.gap ??= Math.floor(rng() * 4)))) warn(x, 1.2, 1.6);
    if (type === 'summon') emit('summon', { x: b.x, d: b.d });
  }
  function warn(x, half, time) {
    warnings.push({ id: (id += 1), x, half, time, total: time });
    emit('warning', { x });
  }
  function act(dt) {
    const a = boss.act;
    a.time += dt;
    let struck = false;
    for (const w of warnings) {
      w.time -= dt;
      if (w.time > 0 || a.type === 'charge') continue;
      struck = true;
      strike(w, 0.26);
      if (battle.over) return;
    }
    if (a.type !== 'charge') sweep(warnings, (w) => w.time <= 0);
    if ((a.type === 'slam' || a.type === 'rain') && (struck || a.time > 3)) return done(a.type === 'rain' ? 2.4 : 1.9);
    if (a.type === 'summon' && a.time > 0.7) {
      for (let i = 0; i < boss.minions; i += 1) {
        const kind = i % 4 === 3 && stage >= 3 ? 'runner' : 'grunt';
        const hp = Math.max(1, boss.minionHp * KINDS[kind].hp);
        enemies.push({ id: (id += 1), type: 'enemy', kind, x: boss.x + (rng() * 2 - 1) * 2.2, d: boss.d + rng() * 3 - 1, hp, maxHp: hp, bite: boss.bite * KINDS[kind].bite, hit: 0 });
      }
      return done(3);
    }
    if (a.type === 'charge') {
      const aim = warnings[0];
      if (a.time < 1.35) {
        boss.x += (a.x - boss.x) * Math.min(1, dt * 6);
      } else if (!a.back) {
        boss.d -= 26 * dt;
        if (boss.d <= 0.8) {
          a.back = true;
          if (aim) strike(aim, 0.34);
          warnings.length = 0;
          if (battle.over) return;
        }
      } else {
        const home = Math.max(1, HOLD - Math.max(0, boss.time - 8) * 0.35);
        boss.d += 9 * dt;
        if (boss.d >= home) return done(1.6);
      }
    }
  }
  function done(wait) {
    boss.act = null;
    boss.wait = wait;
  }
  /** Hits the part of the army that stands in the marked strip. */
  function strike(w, share) {
    emit('slam', { x: w.x, half: w.half });
    const { half } = formation(army.count);
    const left = Math.max(army.x - half - 0.2, w.x - w.half);
    const right = Math.min(army.x + half + 0.2, w.x + w.half);
    const part = Math.max(0, right - left) / (half * 2 + 0.4);
    if (part > 0.05) lose(Math.max(1, army.count * share * part));
  }

  return battle;
}

function sweep(list, gone) {
  let n = 0;
  for (const x of list) if (!gone(x)) list[n++] = x;
  list.length = n;
}

// ---- bots, for the tests and for balancing ----------------------------------------

/**
 * Ways to play: 'build' only ever goes for gates and crates, 'fight' only for
 * the horde, 'middle' stays in the middle, 'decide' weighs the two.
 */
export function bot(style) {
  return (battle) => {
    const { army, things, enemies, warnings } = battle;
    if (style === 'middle') return 0;
    const prize = things.filter((t) => !t.done && t.d < RANGE + 4 && (t.type === 'crate' || t.kind === 'times' || t.max > 0)).sort((a, b) => a.d - b.d || worth(b) - worth(a))[0];
    const threat = enemies.filter((e) => e.d < RANGE).sort((a, b) => a.d - b.d)[0];
    const boss = battle.boss && battle.boss.d < RANGE ? battle.boss : null;
    if (style !== 'fight' && style !== 'build' && warnings.length) {
      const safe = [-3.9, -2.6, -1.3, 0, 1.3, 2.6, 3.9].filter((x) => warnings.every((w) => Math.abs(w.x - x) > w.half + 1.2));
      if (safe.length) return safe.sort((a, b) => Math.abs(a - army.x) - Math.abs(b - army.x))[0];
      return army.x;
    }
    if (style === 'build') return prize?.x ?? threat?.x ?? boss?.x ?? 0;
    if (style === 'fight') return threat?.x ?? boss?.x ?? army.x;
    // decide: kill what comes close, shoot up the prize the rest of the time, and be there when it arrives.
    const dps = battle.damagePerSecond() * 0.8;
    const need = enemies.filter((e) => e.d < RANGE).reduce((n, e) => n + e.hp, 0) / dps;
    const arrives = threat ? threat.d / (MARCH + KINDS[threat.kind].speed) : Infinity;
    if (prize && prize.type === 'gate' && prize.d < 3.4) return prize.x;
    if (prize && prize.type === 'crate' && prize.d < 3 && prize.hp > dps * 0.5) return -prize.x; // will not break in time: go round
    if (threat && need > arrives - 1.1) return threat.x;
    if (prize && (prize.type === 'crate' || prize.value < prize.max)) return prize.x;
    return threat?.x ?? boss?.x ?? prize?.x ?? 0;
  };
  function worth(t) {
    return t.type === 'crate' ? 50 : t.kind === 'times' ? 1 : t.max;
  }
}

/** Plays a whole battle with a bot; `slow` is its reaction time in seconds. */
export function autoplay(options, style = 'decide', { slow = 0.25, limit = 400 } = {}) {
  const battle = createBattle(options);
  const think = bot(style);
  let wait = 0;
  while (!battle.over && battle.time < limit) {
    if ((wait -= 1 / 30) <= 0) {
      battle.steer(think(battle));
      wait = slow;
    }
    battle.step(1 / 30);
    battle.takeEvents();
  }
  return battle;
}
