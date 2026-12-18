// Arena weapons. Staffs attack from a distance; melee weapons hit harder,
// strike several enemies per swing and block part of the damage you take,
// but you have to stand next to the enemy.
//
// How a weapon grows (pure rules here; combat in game.js, numbers in stats.js):
//   Upgrade   gold, +15 % damage per step. Up to +10 at first; a higher tier
//             raises the limit, and steps past +10 also need star shards.
//             Catching up is cheap: steps up to the level of your best other
//             weapon cost a quarter (and half the shards), so switching to a
//             new weapon does not throw away what you invested.
//   Tier      every world (and every New Game+ round) drops stronger copies
//             of the weapons: a copy of a higher tier lifts yours to it and
//             keeps its upgrades, mastery and rune. +8 % damage per tier.
//   Mastery   fighting with a weapon: +2 % damage per level (up to 10); at
//             mastery 3 you pick one of its two skills (switch any time),
//             which grows at mastery 6 and 10.
//   Rune      one socket per weapon: fire, frost, blood, ... in three grades;
//             three runes of a grade make one of the next.
// Every world has its own new weapon, and every boss can drop its own
// signature weapon. Each weapon has a role, so they stay easy to compare.

import { WORLDS } from './worlds/index.js';

export const MAX_UPGRADE = 10; // the limit at tier 1 (see upgradeCap)
export const MAX_MASTERY = 10;
export const SKILL_AT = 3; // mastery that unlocks the skill choice
export const MAX_TIER = 1 + (WORLDS.length - 1) + 5 * 9; // the volcano in the last New Game+ round
const WORLD_INDEX = Object.fromEntries(WORLDS.map((w, i) => [w.id, i]));

// type: staff (ranged) or melee. model: the 3D shape (models.js) and icon
// (icons.js). world: where it is found. signature: the boss that drops it.
export const WEAPONS = {
  spark: { name: 'Apprentice staff', type: 'staff', model: 'staff', color: '#c8bdff', world: 'forest', role: 'All-rounder: quick bolts from afar', source: 'Your first weapon' },
  twin: { name: 'Twin staff', type: 'staff', model: 'staff', color: '#7fe0ff', world: 'forest', role: 'Several enemies at once, from afar', source: 'Dropped by boars in the forest' },
  ember: { name: 'Ember staff', type: 'staff', model: 'staff', color: '#ff8a3d', world: 'forest', role: 'Fireballs for packed groups', source: 'Dropped by golems in the forest' },
  storm: { name: 'Storm staff', type: 'staff', model: 'staff', color: '#ffe14d', world: 'forest', role: 'Lightning that jumps through a group', source: 'Dropped by golems in the forest' },
  sword: { name: 'Iron sword', type: 'melee', model: 'sword', color: '#d4dbe6', world: 'forest', role: 'Duels: the most damage to one enemy, good guard', source: 'Sold by the merchant in the forest', price: 60 },
  axe: { name: 'War axe', type: 'melee', model: 'axe', color: '#e09a5a', world: 'forest', role: 'Wide swings for groups around you', source: 'Dropped by boars in the forest' },
  hammer: { name: 'Stone hammer', type: 'melee', model: 'hammer', color: '#b9ad94', world: 'forest', role: 'Slow blows that shake the ground and push back', source: 'Dropped by golems in the forest' },
  spear: { name: 'Desert spear', type: 'melee', model: 'spear', color: '#e8c872', world: 'desert', role: 'Long reach: hits a line of enemies', source: 'Dropped by mummies in the Desert Ruins' },
  frost: { name: 'Frost staff', type: 'staff', model: 'staff', color: '#a8ecff', world: 'frozen', role: 'Control: slows every enemy it hits', source: 'Dropped by yetis in the Frozen Peaks' },
  daggers: { name: 'Venom daggers', type: 'melee', model: 'daggers', color: '#9be36a', world: 'swamp', role: 'Very fast stabs that poison, dodge hits', source: 'Dropped by bog lurkers in the Haunted Swamp' },
  flail: { name: 'Ember flail', type: 'melee', model: 'flail', color: '#ff7a45', world: 'volcano', role: 'Spins and hits everything around you', source: 'Dropped by lava golems in the Volcanic Wastes' },
  briar: { name: "Thornback's briar", type: 'melee', model: 'sword', color: '#8fe06a', world: 'forest', signature: true, role: 'Quick cuts that make enemies bleed', source: 'Dropped by Thornback' },
  sunstaff: { name: "Pharaoh's sunstaff", type: 'staff', model: 'staff', color: '#ffd36b', world: 'desert', signature: true, role: 'A sunbeam through every enemy in a line', source: 'Dropped by the Sand Pharaoh' },
  glacier: { name: 'Glacier maul', type: 'melee', model: 'hammer', color: '#9fdcff', world: 'frozen', signature: true, role: 'Shockwaves that slow everything they hit', source: 'Dropped by the Frost Titan' },
  reaper: { name: 'Soul reaper', type: 'melee', model: 'scythe', color: '#8affc8', world: 'swamp', signature: true, role: 'Wide reaps that heal you', source: 'Dropped by the Bog Lich' },
  magma: { name: 'Magma staff', type: 'staff', model: 'staff', color: '#ff5a1f', world: 'volcano', signature: true, role: 'Huge fireballs that leave enemies burning', source: 'Dropped by the Magma Lord' },
};

export const WEAPON_ORDER = Object.keys(WEAPONS);

export const isMelee = (id) => WEAPONS[id]?.type === 'melee';

/** The boss's signature weapon of a world. */
export const signatureOf = (worldId) => WEAPON_ORDER.find((id) => WEAPONS[id].signature && WEAPONS[id].world === worldId) ?? null;

// ---- tiers and upgrades ------------------------------------------------------

/** The tier of weapons found in a world in a New Game+ round: forest 1 ... volcano 5, +5 per round. */
export function tierOf(worldId, cycle = 0) {
  return Math.min(MAX_TIER, 1 + (WORLD_INDEX[worldId] ?? 0) + 5 * cycle);
}

/** Damage factor of a tier. */
export const tierPower = (tier = 1) => 1.08 ** (Math.max(1, tier) - 1);

/** How far a weapon of a tier can be upgraded: +10, one more every three tiers. */
export const upgradeCap = (tier = 1) => MAX_UPGRADE + Math.floor((Math.max(1, tier) - 1) / 3);

/** The share of the price while catching up to your best other weapon. */
export const CATCH_UP = 0.25;

/** The highest upgrade among your other weapons (what a weapon can catch up to cheaply). */
export function bestOther(weapons, id) {
  return Math.max(0, ...Object.entries(weapons).filter(([w]) => w !== id).map(([, u]) => u));
}

/**
 * Gold for the next upgrade, or null at the limit. A higher tier costs more,
 * about as much more as enemies of that tier give; a step below `best` (your
 * best other weapon's level) costs a quarter. Fully upgrading a first weapon
 * takes some 350 kills of its tier, every further one about 90.
 */
export function upgradeCost(upgrade, tier = 1, best = 0) {
  if (upgrade >= upgradeCap(tier)) return null;
  const full = 8 * (upgrade + 1) ** 2.1 * (1 + 0.8 * (Math.max(1, tier) - 1));
  return Math.max(1, Math.round(upgrade < best ? full * CATCH_UP : full));
}

/** Star shards for the next upgrade: none up to +10, then 1, 2, 3, ...; half (rounded up) while catching up. */
export function shardCost(upgrade, best = 0) {
  const n = Math.max(0, upgrade - (MAX_UPGRADE - 1));
  return upgrade < best ? Math.ceil(n / 2) : n;
}

// ---- mastery -------------------------------------------------------------------

/** Mastery points for one defeated enemy. */
export const masteryGain = ({ boss = false, elite = false } = {}) => (boss ? 30 : elite ? 5 : 1);

/** Points needed in total for a mastery level: 50, 150, 300, ... 2750 for 10. */
export const masteryNeeded = (level) => 25 * level * (level + 1);

/** { level, into (points past the level), next (points for the next level, null at the top) }. */
export function masteryLevel(points = 0) {
  let level = 0;
  while (level < MAX_MASTERY && points >= masteryNeeded(level + 1)) level += 1;
  return { level, into: points - (level ? masteryNeeded(level) : 0), next: level < MAX_MASTERY ? masteryNeeded(level + 1) - (level ? masteryNeeded(level) : 0) : null };
}

/** The skill's rank at a mastery level: 0 (locked), 1 from 3, 2 from 6, 3 at 10. */
export const skillRank = (mastery) => (mastery >= 10 ? 3 : mastery >= 6 ? 2 : mastery >= SKILL_AT ? 1 : 0);

// ---- what a weapon does --------------------------------------------------------

/**
 * The base numbers at an upgrade level (u):
 *   damage    multiplies the hero's damage
 *   cooldown  seconds between attacks (before attack speed bonuses)
 *   range     how far it reaches (staffs 9 m, melee 2 to 3.5 m)
 *   targets   enemies hit at once (staffs: bolts; melee: per swing, inside `arc`)
 *   arc       melee: the width of a swing in degrees (360: all around)
 *   splash    radius and share of damage around the hit
 *   chains    extra enemies lightning jumps to (chainRange, falloff per jump)
 *   pierce    staffs: enemies behind the target a bolt also hits (70 %)
 *   beam      staffs: hits every enemy in a line
 *   knockback metres enemies are pushed back
 *   block     share of damage taken that is blocked
 *   dodge     chance to avoid a hit completely
 *   slow      { factor, time }: enemies hit move slower
 *   dot       { share, time, kind }: burn, poison or bleed, `share` of the hit over `time` seconds
 *   stun      seconds enemies hit cannot move or attack (not bosses)
 *   shatter   extra damage to slowed enemies
 *   lifesteal share of the damage dealt that heals you
 *   crit      chance of a critical hit (double damage)
 */
function baseEffect(id, u) {
  const power = 1 + 0.15 * u;
  const e = { damage: power, cooldown: 1, range: 9, targets: 1, arc: 0, splash: null, chains: 0, chainRange: 0, falloff: 1, pierce: 0, beam: false, knockback: 0, block: 0, dodge: 0, slow: null, dot: null, stun: 0, shatter: 0, lifesteal: 0, crit: 0 };
  const melee = (more) => Object.assign(e, { range: 2.4, arc: 100 }, more);
  switch (id) {
    case 'twin':
      return Object.assign(e, { damage: 0.7 * power, cooldown: 0.85, targets: 2 + Math.floor((u + 1) / 3) });
    case 'ember':
      return Object.assign(e, { damage: 1.2 * power, cooldown: 1.15, splash: { radius: 2 + 0.15 * u, share: 0.5 + 0.02 * u } });
    case 'storm':
      return Object.assign(e, { damage: 0.9 * power, cooldown: 1.0, chains: 2 + Math.floor(u / 3), chainRange: 4.5, falloff: 0.8 });
    case 'frost':
      return Object.assign(e, { damage: 1.4 * power, cooldown: 1.0, slow: { factor: Math.min(0.6, 0.35 + 0.015 * u), time: 2 } });
    case 'sunstaff':
      return Object.assign(e, { damage: 1.25 * power, cooldown: 1.05, beam: true });
    case 'magma':
      return Object.assign(e, { damage: 1.45 * power, cooldown: 1.3, splash: { radius: 2.5 + 0.1 * u, share: 0.55 }, dot: { share: 0.4, time: 3, kind: 'burn' } });
    case 'sword':
      return melee({ damage: 1.25 * power, cooldown: 0.62 - 0.01 * u, arc: 90, targets: 1 + Math.floor(u / 10), block: 0.2 + 0.01 * u, crit: 0.05 });
    case 'axe':
      return melee({ damage: 1.1 * power, cooldown: 1.0, range: 2.6, arc: 200, targets: 3 + Math.floor(u / 3), block: 0.15 + 0.01 * u });
    case 'hammer':
      return melee({ damage: 2.3 * power, cooldown: 1.4, range: 2.3, arc: 70, splash: { radius: 2.2 + 0.1 * u, share: 0.5 }, knockback: 1.6, block: 0.1 + 0.01 * u });
    case 'spear':
      return melee({ damage: 1.4 * power, cooldown: 0.85, range: 3.5, arc: 30, targets: 3 + Math.floor(u / 4), block: 0.1 + 0.01 * u });
    case 'daggers':
      return melee({ damage: 0.5 * power, cooldown: 0.34 - 0.006 * u, range: 2.1, arc: 90, dot: { share: 0.5, time: 3, kind: 'poison' }, dodge: 0.1 + 0.005 * u });
    case 'flail':
      return melee({ damage: 1.2 * power, cooldown: 1.2, range: 2.8, arc: 360, targets: 5 + Math.floor(u / 3), knockback: 0.7, block: 0.12 + 0.01 * u });
    case 'briar':
      return melee({ damage: 1.1 * power, cooldown: 0.62 - 0.01 * u, arc: 100, targets: 1 + Math.floor(u / 10), dot: { share: 0.3, time: 3, kind: 'bleed' }, block: 0.15 + 0.01 * u });
    case 'glacier':
      return melee({ damage: 2.4 * power, cooldown: 1.5, range: 2.3, arc: 70, splash: { radius: 2.4 + 0.1 * u, share: 0.5 }, slow: { factor: 0.4, time: 2.5 }, knockback: 0.8, block: 0.15 + 0.01 * u });
    case 'reaper':
      return melee({ damage: 1.1 * power, cooldown: 1.05, range: 3.0, arc: 240, targets: 4 + Math.floor(u / 3), lifesteal: 0.02, block: 0.1 + 0.01 * u });
    default: // spark
      return Object.assign(e, { damage: power, cooldown: 0.8 - 0.025 * u });
  }
}

const addDot = (e, share, kind) => (e.dot = e.dot ? { ...e.dot, share: e.dot.share + share } : { share, time: 3, kind });
const addSlow = (e, factor, time = 2) => (e.slow = { factor: Math.min(0.75, (e.slow?.factor ?? 0) + factor), time: Math.max(time, e.slow?.time ?? 0) });

// Two skills per weapon, one is active. r: rank 1..3.
const at = (r, a, b, c) => [a, b, c][r - 1];
export const SKILLS = {
  spark: [
    { id: 'rapid', name: 'Rapid fire', text: (r) => `+${at(r, 12, 20, 28)} % attacks per second`, apply: (e, r) => (e.cooldown /= 1 + at(r, 12, 20, 28) / 100) },
    { id: 'pierce', name: 'Piercing bolts', text: (r) => `Bolts fly on and hit ${at(r, 1, 2, 3)} more ${r === 1 ? 'enemy' : 'enemies'} behind`, apply: (e, r) => (e.pierce += r) },
  ],
  twin: [
    { id: 'volley', name: 'Volley', text: (r) => `+${r} ${r === 1 ? 'bolt' : 'bolts'} at once`, apply: (e, r) => (e.targets += r) },
    { id: 'chill', name: 'Frost bolts', text: (r) => `Bolts slow enemies by ${at(r, 20, 30, 40)} %`, apply: (e, r) => addSlow(e, at(r, 20, 30, 40) / 100) },
  ],
  ember: [
    { id: 'inferno', name: 'Inferno', text: (r) => `+${at(r, 20, 35, 50)} % blast size`, apply: (e, r) => (e.splash = { ...e.splash, radius: e.splash.radius * (1 + at(r, 20, 35, 50) / 100) }) },
    { id: 'wildfire', name: 'Wildfire', text: (r) => `Everything hit burns for ${at(r, 40, 60, 80)} % of the hit`, apply: (e, r) => addDot(e, at(r, 40, 60, 80) / 100, 'burn') },
  ],
  storm: [
    { id: 'overcharge', name: 'Overcharge', text: (r) => `+${r} lightning ${r === 1 ? 'jump' : 'jumps'}`, apply: (e, r) => (e.chains += r) },
    { id: 'conductor', name: 'Conductor', text: (r) => `Jumps lose ${at(r, 10, 5, 0)} % instead of 20 %, and reach further`, apply: (e, r) => Object.assign(e, { falloff: at(r, 0.9, 0.95, 1), chainRange: e.chainRange + 1 }) },
  ],
  frost: [
    { id: 'deepfreeze', name: 'Deep freeze', text: (r) => `Slows ${at(r, 10, 18, 25)} % more and stops enemies for ${at(r, 0.2, 0.3, 0.4)} s`, apply: (e, r) => (addSlow(e, at(r, 10, 18, 25) / 100), (e.stun += at(r, 0.2, 0.3, 0.4))) },
    { id: 'shatter', name: 'Shatter', text: (r) => `+${at(r, 25, 40, 60)} % damage to slowed enemies`, apply: (e, r) => (e.shatter += at(r, 25, 40, 60) / 100) },
  ],
  sunstaff: [
    { id: 'blind', name: 'Blinding light', text: (r) => `Stops enemies hit for ${at(r, 0.3, 0.5, 0.7)} s`, apply: (e, r) => (e.stun += at(r, 0.3, 0.5, 0.7)) },
    { id: 'scorch', name: 'Scorch', text: (r) => `Everything hit burns for ${at(r, 30, 50, 70)} % of the hit`, apply: (e, r) => addDot(e, at(r, 30, 50, 70) / 100, 'burn') },
  ],
  magma: [
    { id: 'eruption', name: 'Eruption', text: (r) => `Blasts hit +${at(r, 10, 20, 30)} % harder around the target`, apply: (e, r) => (e.splash = { ...e.splash, share: e.splash.share + at(r, 10, 20, 30) / 100 }) },
    { id: 'molten', name: 'Molten core', text: (r) => `Burning lasts longer: +${at(r, 40, 70, 100)} % burn damage`, apply: (e, r) => addDot(e, at(r, 0.16, 0.28, 0.4), 'burn') },
  ],
  sword: [
    { id: 'duelist', name: 'Duelist', text: (r) => `+${at(r, 10, 15, 20)} % chance of a critical hit`, apply: (e, r) => (e.crit += at(r, 10, 15, 20) / 100) },
    { id: 'guard', name: 'Guard', text: (r) => `Blocks ${at(r, 8, 12, 16)} % more damage`, apply: (e, r) => (e.block += at(r, 8, 12, 16) / 100) },
  ],
  axe: [
    { id: 'whirlwind', name: 'Whirlwind', text: (r) => `Swings all the way round, +${r} ${r === 1 ? 'enemy' : 'enemies'} per swing`, apply: (e, r) => Object.assign(e, { arc: 360, targets: e.targets + r }) },
    { id: 'bloodletting', name: 'Bloodletting', text: (r) => `Heals you for ${at(r, 2, 3, 4)} % of the damage you deal`, apply: (e, r) => (e.lifesteal += at(r, 2, 3, 4) / 100) },
  ],
  hammer: [
    { id: 'earthquake', name: 'Earthquake', text: (r) => `+${at(r, 25, 40, 60)} % shockwave size`, apply: (e, r) => (e.splash = { ...e.splash, radius: e.splash.radius * (1 + at(r, 25, 40, 60) / 100) }) },
    { id: 'stunning', name: 'Stunning blows', text: (r) => `Stops enemies hit for ${at(r, 0.5, 0.8, 1.1)} s`, apply: (e, r) => (e.stun += at(r, 0.5, 0.8, 1.1)) },
  ],
  spear: [
    { id: 'reach', name: 'Long shaft', text: (r) => `+${at(r, 0.5, 0.8, 1.1)} m reach`, apply: (e, r) => (e.range += at(r, 0.5, 0.8, 1.1)) },
    { id: 'bleed', name: 'Barbed tip', text: (r) => `Enemies hit bleed for ${at(r, 40, 60, 80)} % of the hit`, apply: (e, r) => addDot(e, at(r, 40, 60, 80) / 100, 'bleed') },
  ],
  daggers: [
    { id: 'venom', name: 'Venom', text: (r) => `+${at(r, 40, 70, 100)} % poison damage`, apply: (e, r) => addDot(e, at(r, 0.2, 0.35, 0.5), 'poison') },
    { id: 'evasion', name: 'Evasion', text: (r) => `+${at(r, 8, 12, 16)} % chance to dodge a hit`, apply: (e, r) => (e.dodge += at(r, 8, 12, 16) / 100) },
  ],
  flail: [
    { id: 'momentum', name: 'Momentum', text: (r) => `+${at(r, 10, 17, 25)} % attacks per second`, apply: (e, r) => (e.cooldown /= 1 + at(r, 10, 17, 25) / 100) },
    { id: 'molten', name: 'Molten chains', text: (r) => `Everything hit burns for ${at(r, 30, 50, 70)} % of the hit`, apply: (e, r) => addDot(e, at(r, 30, 50, 70) / 100, 'burn') },
  ],
  briar: [
    { id: 'thornguard', name: 'Thorned guard', text: (r) => `Blocks ${at(r, 8, 12, 16)} % more damage`, apply: (e, r) => (e.block += at(r, 8, 12, 16) / 100) },
    { id: 'deepcuts', name: 'Deep cuts', text: (r) => `+${at(r, 40, 70, 100)} % bleeding damage`, apply: (e, r) => addDot(e, at(r, 0.12, 0.21, 0.3), 'bleed') },
  ],
  glacier: [
    { id: 'avalanche', name: 'Avalanche', text: (r) => `+${at(r, 25, 40, 60)} % shockwave size`, apply: (e, r) => (e.splash = { ...e.splash, radius: e.splash.radius * (1 + at(r, 25, 40, 60) / 100) }) },
    { id: 'frostbite', name: 'Frostbite', text: (r) => `+${at(r, 25, 40, 60)} % damage to slowed enemies`, apply: (e, r) => (e.shatter += at(r, 25, 40, 60) / 100) },
  ],
  reaper: [
    { id: 'harvest', name: 'Soul harvest', text: (r) => `Heals you for ${at(r, 1, 2, 3)} % more of the damage you deal`, apply: (e, r) => (e.lifesteal += at(r, 1, 2, 3) / 100) },
    { id: 'deathreach', name: 'Long blade', text: (r) => `+${at(r, 0.5, 0.8, 1.1)} m reach`, apply: (e, r) => (e.range += at(r, 0.5, 0.8, 1.1)) },
  ],
};

/** The skill of a weapon by id, or null. */
export const skillOf = (weapon, skillId) => SKILLS[weapon]?.find((s) => s.id === skillId) ?? null;

// ---- runes ---------------------------------------------------------------------

export const MAX_GRADE = 3;
export const RUNES = {
  fire: { name: 'Fire rune', color: '#ff7a3d', text: (g) => `Hits burn for ${at(g, 20, 35, 50)} % of the hit`, apply: (e, g) => addDot(e, at(g, 20, 35, 50) / 100, e.dot?.kind ?? 'burn') },
  frost: { name: 'Frost rune', color: '#9fe2ff', text: (g) => `Hits slow enemies by ${at(g, 15, 22, 30)} %`, apply: (e, g) => addSlow(e, at(g, 15, 22, 30) / 100, 1.5) },
  blood: { name: 'Blood rune', color: '#ff4f6d', text: (g) => `Heals you for ${at(g, 1, 1.5, 2.5)} % of the damage you deal`, apply: (e, g) => (e.lifesteal += at(g, 1, 1.5, 2.5) / 100) },
  swift: { name: 'Swift rune', color: '#7dffb0', text: (g) => `+${at(g, 8, 12, 18)} % attacks per second`, apply: (e, g) => (e.cooldown /= 1 + at(g, 8, 12, 18) / 100) },
  might: { name: 'Might rune', color: '#ffd35a', text: (g) => `+${at(g, 8, 12, 18)} % damage`, apply: (e, g) => (e.damage *= 1 + at(g, 8, 12, 18) / 100) },
  keen: { name: 'Keen rune', color: '#d9b8ff', text: (g) => `+${at(g, 5, 8, 12)} % chance of a critical hit`, apply: (e, g) => (e.crit += at(g, 5, 8, 12) / 100) },
  guard: { name: 'Guard rune', color: '#b9c6d6', text: (g) => `Blocks ${at(g, 5, 8, 12)} % more damage`, apply: (e, g) => (e.block += at(g, 5, 8, 12) / 100) },
};
export const RUNE_TYPES = Object.keys(RUNES);
const ROMAN = ['', 'I', 'II', 'III'];

/** "fire2" -> { type: 'fire', grade: 2 }, or null. */
export function parseRune(id) {
  const m = /^([a-z]+)([1-3])$/.exec(id ?? '');
  return m && RUNES[m[1]] ? { type: m[1], grade: Number(m[2]) } : null;
}

export const runeId = (type, grade) => `${type}${grade}`;

/** "Fire rune II". */
export function runeName(id) {
  const r = parseRune(id);
  return r ? `${RUNES[r.type].name} ${ROMAN[r.grade]}` : '';
}

export function runeText(id) {
  const r = parseRune(id);
  return r ? RUNES[r.type].text(r.grade) : '';
}

/** Three runes of a grade make one of the next: the new inventory, or null if not possible. */
export function combineRunes(runes, id) {
  const r = parseRune(id);
  if (!r || r.grade >= MAX_GRADE || (runes[id] ?? 0) < 3) return null;
  const next = { ...runes, [id]: runes[id] - 3 };
  if (!next[id]) delete next[id];
  const up = runeId(r.type, r.grade + 1);
  next[up] = (next[up] ?? 0) + 1;
  return next;
}

// ---- putting it together ---------------------------------------------------------

/**
 * What a weapon does: options { tier, mastery (level), skill (id), rune (id) }.
 * Returns the fields described at baseEffect(), with tier, mastery, the
 * skill (if unlocked) and the rune worked in.
 */
export function weaponEffect(id, upgrade = 0, { tier = 1, mastery = 0, skill = null, rune = null } = {}) {
  const u = Math.max(0, Math.min(upgradeCap(tier), upgrade));
  const e = baseEffect(id, u);
  e.damage *= tierPower(tier) * (1 + 0.02 * Math.min(MAX_MASTERY, mastery));
  const rank = skillRank(mastery);
  const s = rank ? skillOf(id, skill) : null;
  if (s) s.apply(e, rank);
  const r = parseRune(rune);
  if (r) RUNES[r.type].apply(e, r.grade);
  e.block = Math.min(0.6, e.block);
  e.dodge = Math.min(0.4, e.dodge);
  return e;
}

// ---- drops -----------------------------------------------------------------------

/** Which enemies can drop which weapon the first time, and how likely. */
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
  mummy: [{ weapon: 'spear', chance: 0.1 }],
  yeti: [{ weapon: 'frost', chance: 0.1 }],
  lurker: [{ weapon: 'daggers', chance: 0.1 }],
  lavagolem: [{ weapon: 'flail', chance: 0.1 }],
};

/**
 * Roll for a new weapon. Each miss raises that weapon's chance by 4 points,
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

/**
 * A stronger copy of a weapon you own (not signatures: their boss drops
 * those). Only weapons below the world's tier can be lifted; the ones in
 * your hands are likelier. tiers: id -> tier; held: [equipped, second].
 * Returns { weapon (or null), tier, misses (number) }.
 */
export function rollTierDrop(worldTier, tiers, held = [], misses = 0, { elite = false } = {}, rng = Math.random) {
  const below = Object.keys(tiers).filter((id) => WEAPONS[id] && !WEAPONS[id].signature && tiers[id] < worldTier);
  if (!below.length) return { weapon: null, tier: worldTier, misses: 0 };
  const chance = (elite ? 0.15 : 0.012) + misses * 0.003;
  if (rng() >= chance) return { weapon: null, tier: worldTier, misses: misses + 1 };
  const weight = (id) => (id === held[0] ? 4 : id === held[1] ? 2 : 1);
  let pick = rng() * below.reduce((n, id) => n + weight(id), 0);
  const weapon = below.find((id) => (pick -= weight(id)) < 0) ?? below[0];
  return { weapon, tier: worldTier, misses: 0 };
}

/**
 * A boss's signature weapon: 25 % at first, +15 points per miss. Nothing to
 * roll when you already have it at this tier or higher.
 */
export function rollSignature(worldId, tier, tiers, misses = 0, rng = Math.random) {
  const id = signatureOf(worldId);
  if (!id || (tiers[id] ?? 0) >= tier) return { weapon: null, misses };
  if (rng() < 0.25 + misses * 0.15) return { weapon: id, misses: 0 };
  return { weapon: null, misses: misses + 1 };
}

/** A rune found: a random type, grade 1, sometimes 2 in later New Game+ rounds. */
export function rollRune(cycle = 0, rng = Math.random) {
  const type = RUNE_TYPES[Math.floor(rng() * RUNE_TYPES.length)];
  return runeId(type, rng() < Math.min(0.5, 0.1 * cycle) ? 2 : 1);
}
