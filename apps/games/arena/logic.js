// Arena: the rules, without any 3D code (so they can be tested in Node).
//
// Positions are { x, z } on the ground plane, in world units (about a metre).
// Times are in seconds.

export const WORLD_RADIUS = 48; // the playable circle
export const PLAYER_RADIUS = 0.45;
export const BOLT_SPEED = 18;

/** Experience needed to go from `level` to the next one. */
export function xpToNext(level) {
  return Math.round(10 * level ** 1.5);
}

/** The hero's numbers at a level. */
export function playerStats(level) {
  const l = level - 1;
  return {
    maxHp: 100 + 12 * l,
    damage: Math.round(12 * 1.15 ** l),
    cooldown: Math.max(0.35, 0.8 - 0.03 * l), // seconds between attacks
    range: 9,
    speed: 6,
    regen: 1 + 0.2 * l, // hit points per second
  };
}

/** Kinds of enemies; each appears once the run has lasted `fromTime`. */
export const ENEMY_KINDS = {
  slime: { hp: 24, speed: 2.4, damage: 6, xp: 3, radius: 0.6, fromTime: 0 },
  boar: { hp: 90, speed: 1.9, damage: 14, xp: 12, radius: 0.95, fromTime: 45 },
};

/** An enemy's numbers when it appears `time` seconds into the run: tougher the longer it lasts. */
export function enemyStats(kind, time) {
  const base = ENEMY_KINDS[kind];
  const toughness = 1 + time / 120;
  return { ...base, kind, hp: Math.round(base.hp * toughness), maxHp: Math.round(base.hp * toughness) };
}

/** How often enemies appear and how many may be around at once. */
export function spawnRules(time) {
  return {
    interval: Math.max(0.5, 1.6 - time * 0.01),
    maxAlive: Math.min(45, 6 + Math.floor(time / 8)),
  };
}

/** Which kind appears next: boars are one in five once they are unlocked. */
export function pickKind(time, rng = Math.random) {
  const open = Object.entries(ENEMY_KINDS).filter(([, k]) => time >= k.fromTime);
  if (open.length > 1 && rng() < 0.2) return open[open.length - 1][0];
  return open[0][0];
}

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** The closest living enemy within range, or null. */
export function nearestInRange(from, enemies, range) {
  let best = null;
  let bestDistance = range;
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    const d = distance(from, e);
    if (d <= bestDistance) {
      best = e;
      bestDistance = d;
    }
  }
  return best;
}

/** A point at `min`..`max` from `center`, inside the world. */
export function spawnPoint(center, rng = Math.random, min = 16, max = 22) {
  for (let tries = 0; tries < 12; tries += 1) {
    const angle = rng() * Math.PI * 2;
    const r = min + rng() * (max - min);
    const p = { x: center.x + Math.cos(angle) * r, z: center.z + Math.sin(angle) * r };
    if (Math.hypot(p.x, p.z) <= WORLD_RADIUS - 1) return p;
  }
  // Near the edge: come from the middle's side instead.
  const toMiddle = Math.atan2(-center.z, -center.x);
  return { x: center.x + Math.cos(toMiddle) * min, z: center.z + Math.sin(toMiddle) * min };
}

/** Keep a position inside the world circle. */
export function keepInWorld(p, radius = 0) {
  const limit = WORLD_RADIUS - radius;
  const d = Math.hypot(p.x, p.z);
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

/** "1:05" */
export function formatTime(seconds) {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The record after a run: best level, kills and time are kept separately. */
export function updateBest(best, run) {
  const b = best ?? { bestLevel: 0, bestKills: 0, bestTime: 0, runs: 0 };
  return {
    bestLevel: Math.max(b.bestLevel, run.level),
    bestKills: Math.max(b.bestKills, run.kills),
    bestTime: Math.max(b.bestTime, Math.floor(run.time)),
    runs: b.runs + 1,
  };
}
