// Arena: the rules, without any 3D code (so they can be tested in Node).
//
// Positions are { x, z } on the ground plane, in world units (about a metre).
// Times are in seconds. The world is a circle: a safe clearing in the middle,
// then rings of camps that get harder further out.

export const WORLD_RADIUS = 72; // no world reaches further; each has its own outline (an edge, see layout.js)

/** An edge as a function of the angle: a circle, or a shape from radii sampled all the way round. */
export const circleEdge = (r) => () => r;
export function edgeFrom(samples) {
  const n = samples.length;
  return (angle) => {
    const t = ((((angle / (Math.PI * 2)) % 1) + 1) % 1) * n;
    const i = Math.floor(t);
    const f = t - i;
    return samples[i % n] + (samples[(i + 1) % n] - samples[i % n]) * f;
  };
}
const DEFAULT_EDGE = circleEdge(64);
export const SAFE_RADIUS = 10; // no enemies in the clearing
export const PLAYER_RADIUS = 0.45;
export const RESPAWN_TIME = 45;
export const BOSS_RESPAWN = 120;

/** A small seeded random generator, so the world is the same every time. */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- the hero -----------------------------------------------------------------

// The hero keeps levelling with New Game+: its last round's Magma Lord is level 453.
export const MAX_LEVEL = 500;

// How numbers grow per level. Up to level 50 (the first round) enemies get
// tougher a little faster than the hero, which gear and upgrades make up
// for. Past that everything grows more slowly (so numbers stay readable),
// and enemies only a little faster than the hero: each New Game+ round is
// somewhat harder, about as much as its stronger gear and weapon tiers help.
const KNEE = 49; // levels (from level 1) that grow at the early rate

/** early ** l for the first levels, then late ** (the rest). */
export function grow(l, early, late) {
  return early ** Math.min(l, KNEE) * late ** Math.max(0, l - KNEE);
}

/** Experience needed to go from `level` to the next one. */
export function xpToNext(level) {
  return Math.round(10 * level ** 1.5);
}

/** The hero's own numbers at a level (equipment and the staff add to these, see stats.js). */
export function playerStats(level) {
  const l = level - 1;
  return {
    maxHp: Math.round(100 * grow(l, 1.065, 1.035)),
    damage: 12 * grow(l, 1.11, 1.05),
    speed: 6,
    haste: Math.max(0.8, 1 - 0.005 * l), // multiplies the staff's time between attacks
  };
}

// ---- enemies --------------------------------------------------------------------
//
// Enemy kinds are described by each world (worlds/*.js) as plain objects:
//   { name, hp, damage, speed, radius, aggro, leash, hitEvery, xp, gold,
//     heavy?, ranged?: { range, every, speed } }
// aggro: how close you may come before it attacks; leash: how far from home
// it follows you before it gives up and walks back.

/** An enemy's numbers at its level: health grows a little faster than the hero's damage. */
export function enemyStats(kind, level) {
  const l = level - 1;
  const hp = Math.round(kind.hp * grow(l, 1.14, 1.061));
  return { ...kind, level, hp, maxHp: hp, damage: Math.round(kind.damage * grow(l, 1.075, 1.037)) };
}

/** A boss: many times the health, harder hits, and a slam you can see coming. */
export function bossStats(kind, level) {
  const s = enemyStats(kind, level);
  const hp = s.hp * 7;
  return { ...s, hp, maxHp: hp, damage: Math.round(s.damage * 1.6), slamDamage: Math.round(s.damage * 2.6), boss: true };
}


// ---- chasing ------------------------------------------------------------------------
//
// An enemy that is after you does not give up because it walked too far from
// home. Instead it gets angrier, and faster, the longer it cannot reach you,
// and you move slower right after each attack: shooting while running away
// works for a while, not forever. It gives up only when you are really gone
// (far away for a few seconds) or back in the safe clearing; it then walks
// home with the damage it has taken, can be attacked again on the way, and
// heals only once it is back at its camp.

export const RAGE = { build: 6, max: 1.2, cool: 2 }; // seconds to full anger, extra speed at full anger, cooling per second in reach
export const GIVE_UP = { distance: 24, after: 3, clearing: 2 }; // metres, seconds far away, seconds with the hero in the clearing
export const HOME_HEAL = 0.1; // share of health per second, only at home and calm

/** Anger after `dt` seconds: grows while the enemy cannot reach the hero, cools when it can. */
export function nextRage(rage, dt, inReach) {
  return inReach ? Math.max(0, rage - dt * RAGE.cool) : Math.min(1, rage + dt / RAGE.build);
}

/** How fast an angry enemy runs. */
export function chaseSpeed(speed, rage) {
  return speed * (1 + RAGE.max * rage);
}

/** Seconds the hero has been out of reach for, and whether the enemy gives up now. */
export function giveUpTimer(timer, dt, { distance: d, heroInClearing }) {
  const away = d > GIVE_UP.distance || heroInClearing;
  const t = away ? timer + dt : 0;
  return { timer: t, giveUp: away && t >= (heroInClearing ? GIVE_UP.clearing : GIVE_UP.after) };
}

/** Experience for defeating an enemy; much weaker enemies give little. */
export function xpReward(kind, enemyLevel, playerLevel, boss = false) {
  const full = kind.xp * enemyLevel * (boss ? 25 : 1);
  const below = playerLevel - enemyLevel;
  if (below >= 6) return Math.max(1, Math.round(full * 0.1));
  if (below >= 3) return Math.max(1, Math.round(full * 0.4));
  return full;
}

/** Gold for defeating an enemy: a little random, more for higher levels and with luck. */
export function goldReward(kind, level, rng = Math.random, luck = 0, boss = false) {
  const base = kind.gold * (1 + 0.25 * (level - 1)) * (boss ? 20 : 1) * (1 + luck / 100);
  return Math.max(1, Math.round(base * (0.8 + rng() * 0.4)));
}

/** How an enemy compares to the hero, for the colour of its level. */
export function difficulty(enemyLevel, playerLevel) {
  const d = enemyLevel - playerLevel;
  if (d <= -3) return 'easy';
  if (d <= 1) return 'even';
  if (d <= 3) return 'hard';
  return 'deadly';
}

/**
 * Where the enemies live: groups of 2 to 4 around camp spots, the same every
 * time (seeded). zones: [{ from, to, camps, levels: [lo, hi], kinds: [ids] }];
 * kinds: { id: kind } (for the radius); avoid: [{ x, z, r }] places to keep
 * free (the boss, gates); edge: the world's outline. Returns [{ id, kind,
 * level, x, z, camp }].
 */
export function campLayout(zones, kinds, obstacles = [], avoid = [], seed = 11, edge = DEFAULT_EDGE) {
  const rng = seeded(seed);
  const spots = [];
  const out = [];
  zones.forEach((zone, zi) => {
    for (let c = 0; c < zone.camps; c += 1) {
      let center = null;
      for (let tries = 0; tries < 40 && !center; tries += 1) {
        const angle = rng() * Math.PI * 2;
        const r = zone.from + 1.5 + rng() * (zone.to - zone.from - 3);
        const p = { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
        if (r < edge(angle) - 4 && spots.every((s) => distance(s, p) > 8) && avoid.every((a) => distance(a, p) > a.r)) center = p;
      }
      if (!center) continue;
      spots.push(center);
      const t = (Math.hypot(center.x, center.z) - zone.from) / (zone.to - zone.from);
      const level = Math.round(zone.levels[0] + Math.min(1, Math.max(0, t)) * (zone.levels[1] - zone.levels[0]));
      const kind = zone.kinds[Math.floor(rng() * zone.kinds.length)];
      const radius = kinds[kind]?.radius ?? 0.8;
      const size = 2 + Math.floor(rng() * 3);
      for (let m = 0; m < size; m += 1) {
        const a = (m / size) * Math.PI * 2 + rng();
        const p = { x: center.x + Math.cos(a) * 1.8, z: center.z + Math.sin(a) * 1.8 };
        pushOut(p, radius, obstacles);
        keepInWorld(p, radius, edge);
        out.push({ id: `${zi}-${c}-${m}`, kind, level, x: p.x, z: p.z, camp: `${zi}-${c}` });
      }
    }
  });
  return out;
}

// ---- geometry -------------------------------------------------------------------

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

const alive = (e) => e.hp > 0;

/** The closest living enemy within range, or null. */
export function nearestInRange(from, enemies, range) {
  return nearestN(from, enemies, range, 1)[0] ?? null;
}

/** Up to n living enemies within range, closest first. */
export function nearestN(from, enemies, range, n) {
  return enemies
    .filter((e) => alive(e) && distance(from, e) <= range)
    .sort((a, b) => distance(from, a) - distance(from, b))
    .slice(0, n);
}

/** Living enemies within a radius of a point (for splash damage). */
export function within(point, enemies, radius) {
  return enemies.filter((e) => alive(e) && distance(point, e) <= radius + (e.radius ?? 0));
}

/** A chain from the first target to the nearest not-yet-hit enemy, `jumps` times. */
export function chainTargets(first, enemies, jumps, range) {
  const chain = [first];
  let current = first;
  for (let i = 0; i < jumps; i += 1) {
    const next = nearestN(current, enemies.filter((e) => !chain.includes(e)), range, 1)[0];
    if (!next) break;
    chain.push(next);
    current = next;
  }
  return chain;
}

/** Keep a position inside the world (its edge: a function of the angle). */
export function keepInWorld(p, radius = 0, edge = DEFAULT_EDGE) {
  const d = Math.hypot(p.x, p.z);
  const limit = edge(Math.atan2(p.z, p.x)) - radius;
  if (d > limit) {
    p.x *= limit / d;
    p.z *= limit / d;
  }
  return p;
}

/** Push a round body out of round obstacles [{ x, z, r }]. */
export function pushOut(p, radius, obstacles) {
  for (const o of obstacles) {
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    const d = Math.hypot(dx, dz);
    const min = radius + o.r;
    if (d < min && d > 1e-6) {
      p.x = o.x + (dx / d) * min;
      p.z = o.z + (dz / d) * min;
    }
  }
  return p;
}

// ---- steering -------------------------------------------------------------------

/**
 * Direction from the keyboard: pressed is a Set of KeyboardEvent.code values.
 * Codes are physical keys, so WASD works on QWERTZ and QWERTY alike.
 * Returns { x, z } with length 0 or 1 (screen up is -z).
 */
export function keyDirection(pressed) {
  const x = (pressed.has('KeyD') || pressed.has('ArrowRight') ? 1 : 0) - (pressed.has('KeyA') || pressed.has('ArrowLeft') ? 1 : 0);
  const z = (pressed.has('KeyS') || pressed.has('ArrowDown') ? 1 : 0) - (pressed.has('KeyW') || pressed.has('ArrowUp') ? 1 : 0);
  const length = Math.hypot(x, z);
  return length ? { x: x / length, z: z / length } : { x: 0, z: 0 };
}

/**
 * Direction from a drag on the touch stick: dx/dy in pixels from where the
 * finger went down. Small movements are ignored; full speed at `max` pixels.
 */
export function stickDirection(dx, dy, max = 50, deadZone = 0.15) {
  const length = Math.hypot(dx, dy);
  const strength = Math.min(1, length / max);
  if (strength < deadZone) return { x: 0, z: 0 };
  return { x: (dx / length) * strength, z: (dy / length) * strength };
}

/** "1:05", or "2:03:09" past an hour. */
export function formatTime(seconds) {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`;
}

// ---- camera ---------------------------------------------------------------------------

/**
 * How far to pull the camera back (1 = the standard distance) so that
 * `reach` metres around the hero are on screen: to the left and right and
 * towards the bottom (the top always shows more, the camera looks down at an
 * angle). offset is the camera's standard position relative to the hero
 * ({ y: height, z: distance behind }); fov the vertical field of view in
 * degrees; aspect width / height. A margin keeps the edge free for the HUD.
 */
export function cameraZoom({ aspect, fov, offset, reach, margin = 0.9, min = 1, max = 2.4 }) {
  const half = (fov * Math.PI) / 360;
  const pitch = Math.atan2(offset.y, offset.z); // how steeply the camera looks down
  const dist = Math.hypot(offset.y, offset.z);
  const fits = (z) => {
    const side = dist * z * Math.tan(half) * aspect * margin; // half the width at the hero
    const down = pitch + half; // the lowest ray
    const bottom = down >= Math.PI / 2 ? Infinity : (offset.z * z - (offset.y * z) / Math.tan(down)) * margin;
    return Math.min(side, bottom) >= reach;
  };
  for (let z = min; z <= max; z += 0.02) if (fits(z)) return Math.round(z * 100) / 100;
  return max;
}
