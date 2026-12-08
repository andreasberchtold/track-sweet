// Arena weapons: staffs that attack in different ways, upgraded with gold.
// Pure rules; the 3D effects are in game.js.

export const MAX_UPGRADE = 5;

export const WEAPONS = {
  spark: { name: 'Apprentice staff', color: '#c8bdff', source: 'Your first staff' },
  twin: { name: 'Twin staff', color: '#7fe0ff', source: 'Dropped by boars' },
  ember: { name: 'Ember staff', color: '#ff8a3d', source: 'Dropped by golems' },
  storm: { name: 'Storm staff', color: '#ffe14d', source: 'Dropped by golems' },
};

export const WEAPON_ORDER = ['spark', 'twin', 'ember', 'storm'];

/**
 * What a staff does at an upgrade level (0..5). Every upgrade adds 20 %
 * damage and improves the staff's special:
 *   damage    multiplies the hero's damage
 *   cooldown  seconds between attacks
 *   targets   enemies hit at once (twin)
 *   splash    radius and share of damage around the hit (ember)
 *   chains    extra enemies the lightning jumps to (storm)
 */
export function weaponEffect(id, upgrade = 0) {
  const u = Math.max(0, Math.min(MAX_UPGRADE, upgrade));
  const power = 1 + 0.2 * u;
  switch (id) {
    case 'twin':
      return { damage: 0.7 * power, cooldown: 0.85, targets: 2 + Math.floor((u + 1) / 2), splash: null, chains: 0 };
    case 'ember':
      return { damage: 1.2 * power, cooldown: 1.15, targets: 1, splash: { radius: 2 + 0.3 * u, share: 0.6 }, chains: 0 };
    case 'storm':
      return { damage: 0.9 * power, cooldown: 1.0, targets: 1, splash: null, chains: 2 + Math.floor(u / 2), chainRange: 4.5, falloff: 0.8 };
    default:
      return { damage: power, cooldown: 0.8 - 0.04 * u, targets: 1, splash: null, chains: 0 };
  }
}

/** One line on what the staff does now. */
export function describeWeapon(id, upgrade = 0) {
  const e = weaponEffect(id, upgrade);
  const dmg = `${Math.round(e.damage * 100)} % damage`;
  if (id === 'twin') return `Hits ${e.targets} enemies at once, ${dmg} each`;
  if (id === 'ember') return `Fireball, ${dmg}; ${Math.round(e.splash.share * 100)} % to all within ${e.splash.radius.toFixed(1)} m`;
  if (id === 'storm') return `Lightning that jumps to ${e.chains} more enemies, ${dmg}`;
  return `One bolt, ${dmg}, ${e.cooldown.toFixed(2)} s between attacks`;
}

/** Gold for the next upgrade, or null at the maximum. */
export function upgradeCost(upgrade) {
  return upgrade >= MAX_UPGRADE ? null : 15 * (upgrade + 1) ** 2;
}

/** Which enemies can drop which staff, and how likely. */
export const DROPS = {
  boar: [{ weapon: 'twin', chance: 0.1 }],
  golem: [
    { weapon: 'ember', chance: 0.12 },
    { weapon: 'storm', chance: 0.08 },
  ],
};

/**
 * Roll for a staff drop. Each miss raises that staff's chance by 4 points, so
 * nobody waits forever. Returns { weapon (or null), misses (updated copy) }.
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
