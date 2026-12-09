// Arena weapons. Staffs attack from a distance; melee weapons (sword, axe,
// hammer) hit harder, strike several enemies per swing and block part of
// the damage you take, but you have to stand next to the enemy.
// All are upgraded with gold up to +10: every step adds 15 % damage, some
// steps also improve the weapon's special. Pure rules; 3D is in game.js.

export const MAX_UPGRADE = 10;

export const WEAPONS = {
  spark: { name: 'Apprentice staff', type: 'staff', color: '#c8bdff', source: 'Your first weapon' },
  twin: { name: 'Twin staff', type: 'staff', color: '#7fe0ff', source: 'Dropped by boars in the forest' },
  ember: { name: 'Ember staff', type: 'staff', color: '#ff8a3d', source: 'Dropped by golems in the forest' },
  storm: { name: 'Storm staff', type: 'staff', color: '#ffe14d', source: 'Dropped by golems in the forest' },
  sword: { name: 'Iron sword', type: 'melee', color: '#d4dbe6', source: 'Sold by the merchant in the forest', price: 60 },
  axe: { name: 'War axe', type: 'melee', color: '#e09a5a', source: 'Dropped by boars in the forest' },
  hammer: { name: 'Stone hammer', type: 'melee', color: '#b9ad94', source: 'Dropped by golems in the forest' },
};

export const WEAPON_ORDER = ['spark', 'twin', 'ember', 'storm', 'sword', 'axe', 'hammer'];

export const isMelee = (id) => WEAPONS[id]?.type === 'melee';

/**
 * What a weapon does at an upgrade level (0..10):
 *   damage    multiplies the hero's damage
 *   cooldown  seconds between attacks (before attack speed bonuses)
 *   range     how far it reaches (staffs 9 m, melee about 2.5 m)
 *   targets   enemies hit at once (twin staff; melee: per swing, inside `arc`)
 *   arc       melee: the width of a swing in degrees
 *   splash    radius and share of damage around the hit (ember staff, hammer)
 *   chains    extra enemies the lightning jumps to (storm staff)
 *   knockback metres enemies are pushed back (hammer)
 *   block     share of damage taken that is blocked (melee)
 */
export function weaponEffect(id, upgrade = 0) {
  const u = Math.max(0, Math.min(MAX_UPGRADE, upgrade));
  const power = 1 + 0.15 * u;
  const base = { range: 9, targets: 1, arc: 0, splash: null, chains: 0, knockback: 0, block: 0 };
  switch (id) {
    case 'twin':
      return { ...base, damage: 0.7 * power, cooldown: 0.85, targets: 2 + Math.floor((u + 1) / 3) };
    case 'ember':
      return { ...base, damage: 1.2 * power, cooldown: 1.15, splash: { radius: 2 + 0.15 * u, share: 0.5 + 0.02 * u } };
    case 'storm':
      return { ...base, damage: 0.9 * power, cooldown: 1.0, chains: 2 + Math.floor(u / 3), chainRange: 4.5, falloff: 0.8 };
    case 'sword':
      return { ...base, damage: 1.15 * power, cooldown: 0.7 - 0.012 * u, range: 2.4, arc: 110, targets: 2 + Math.floor(u / 4), block: 0.15 + 0.01 * u };
    case 'axe':
      return { ...base, damage: 1.0 * power, cooldown: 1.0, range: 2.6, arc: 200, targets: 3 + Math.floor(u / 3), block: 0.2 + 0.01 * u };
    case 'hammer':
      return { ...base, damage: 1.9 * power, cooldown: 1.35, range: 2.3, arc: 70, splash: { radius: 2.2 + 0.1 * u, share: 0.5 }, knockback: 1.6, block: 0.25 + 0.01 * u };
    default:
      return { ...base, damage: power, cooldown: 0.8 - 0.025 * u };
  }
}

/** What the weapon's special is, in one line. */
export function describeWeapon(id) {
  return {
    spark: 'Quick single bolts',
    twin: 'Shoots at several enemies at once',
    ember: 'Fireballs that burn everything around the hit',
    storm: 'Lightning that jumps from enemy to enemy',
    sword: 'Quick swings that hit the enemies in front of you',
    axe: 'Wide swings that hit everything around you',
    hammer: 'Heavy blows that shake the ground and push enemies back',
  }[id];
}

/** Gold for the next upgrade, or null at the maximum. */
export function upgradeCost(upgrade) {
  return upgrade >= MAX_UPGRADE ? null : Math.round(20 * (upgrade + 1) ** 2.1);
}

/** Which enemies can drop which weapon, and how likely. */
export const DROPS = {
  boar: [
    { weapon: 'twin', chance: 0.1 },
    { weapon: 'axe', chance: 0.08 },
  ],
  golem: [
    { weapon: 'ember', chance: 0.12 },
    { weapon: 'storm', chance: 0.08 },
    { weapon: 'hammer', chance: 0.1 },
  ],
};

/**
 * Roll for a weapon drop. Each miss raises that weapon's chance by 4 points,
 * so nobody waits forever. Returns { weapon (or null), misses (updated copy) }.
 */
export function rollDrop(kind, owned, misses = {}, rng = Math.random) {
  const next = { ...misses };
  for (const { weapon, chance } of DROPS[kind] ?? []) {
    if (owned[weapon] !== undefined) continue;
    if (rng() < Math.min(1, chance + (next[weapon] ?? 0) * 0.04)) {
      next[weapon] = 0;
      return { weapon, misses: next };
    }
    next[weapon] = (next[weapon] ?? 0) + 1;
  }
  return { weapon: null, misses: next };
}
