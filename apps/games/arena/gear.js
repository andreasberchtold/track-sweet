// Arena equipment: hats, robes, boots and amulets. Every item has a fixed
// rarity, fixed stats and its own look on the hero. Items come from the five
// worlds (better ones further on), from enemies, bosses and the merchant.
//
// Stats are percentages added on top of the hero's own numbers:
//   health, power (damage), haste (attack speed), speed (move speed, at most
//   +40 % in total), regen (health back per second) and luck (gold, and the
//   chance of drops).

export const SLOTS = ['hat', 'robe', 'boots', 'amulet'];
export const SLOT_NAMES = { staff: 'Staff', hat: 'Hat', robe: 'Robe', boots: 'Boots', amulet: 'Amulet' };

export const RARITIES = {
  common: { name: 'Common', color: '#cfc9de', mult: 1 },
  rare: { name: 'Rare', color: '#5aa9ff', mult: 1.6 },
  epic: { name: 'Epic', color: '#c08bff', mult: 2.3 },
  legendary: { name: 'Legendary', color: '#ffa53a', mult: 3.2 },
};
export const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];

export const STATS = {
  health: 'Health',
  power: 'Power',
  haste: 'Attack speed',
  speed: 'Move speed',
  regen: 'Regeneration',
  luck: 'Luck',
};
export const SPEED_CAP = 40;

/** Which stats each slot gives, the first one the strongest. */
const SLOT_STATS = {
  hat: ['power', 'haste', 'luck'],
  robe: ['health', 'regen', 'power'],
  boots: ['speed', 'health', 'haste'],
  amulet: ['luck', 'power', 'regen'],
};
const WEIGHTS = { common: [1], rare: [0.65, 0.35], epic: [0.5, 0.3, 0.2], legendary: [0.5, 0.3, 0.2] };
const BUDGET = 6; // percent per world tier at common rarity

export const WORLD_TIER = { forest: 1, desert: 2, frozen: 3, swamp: 4, volcano: 5 };

// Looks: hat { shape, color, gem? }, robe { color, trim }, boots { color }, amulet { gem }.
// Hat shapes: wizard, hood, turban, furcap, witch, circlet, crown, horned.
const TABLE = {
  forest: {
    hat: [
      ['Felt hat', { shape: 'wizard', color: '#6b5a3c' }],
      ['Ranger hood', { shape: 'hood', color: '#3f6e3a' }],
      ['Grove circlet', { shape: 'circlet', color: '#5fbf5a', gem: '#a6ff7a' }],
    ],
    robe: [
      ['Linen robe', { color: '#cbbf9e', trim: '#8a7a55' }],
      ['Ranger robe', { color: '#4a7a3f', trim: '#2f4f2a' }],
      ['Druid robe', { color: '#2f6b4f', trim: '#c9a64a' }],
    ],
    boots: [
      ['Bark boots', { color: '#6b4a2f' }],
      ['Ranger boots', { color: '#3d5a32' }],
      ['Mossweave boots', { color: '#2f6b4f' }],
    ],
    amulet: [
      ['Acorn charm', { gem: '#b07a3c' }],
      ['Leaf pendant', { gem: '#7fcf5a' }],
      ['Heartwood amulet', { gem: '#d0503c' }],
    ],
    legendary: ['hat', 'Crown of the Old Grove', { shape: 'crown', color: '#c9a64a', gem: '#8cff6a' }],
  },
  desert: {
    hat: [
      ['Linen wrap', { shape: 'turban', color: '#e6d6b0' }],
      ['Nomad turban', { shape: 'turban', color: '#c8553d', gem: '#f2c14e' }],
      ['Sunpriest circlet', { shape: 'circlet', color: '#e8c35a', gem: '#ff7a3a' }],
    ],
    robe: [
      ['Desert robe', { color: '#d9c49a', trim: '#a6865a' }],
      ['Nomad robe', { color: '#c8553d', trim: '#e6d6b0' }],
      ['Sunpriest robe', { color: '#f0e2b6', trim: '#d4a52a' }],
    ],
    boots: [
      ['Sand boots', { color: '#b08a5a' }],
      ['Strider boots', { color: '#8a4a32' }],
      ['Scarab boots', { color: '#2a6e8a' }],
    ],
    amulet: [
      ['Scarab charm', { gem: '#2a9d8f' }],
      ['Sun disc', { gem: '#f2c14e' }],
      ['Eye of the Dunes', { gem: '#3a7bd5' }],
    ],
    legendary: ['robe', "Pharaoh's wraps", { color: '#f5f0e1', trim: '#d4a52a' }],
  },
  frozen: {
    hat: [
      ['Wool cap', { shape: 'furcap', color: '#8aa3c7' }],
      ['Fur hat', { shape: 'furcap', color: '#d8d4cc' }],
      ['Frost circlet', { shape: 'circlet', color: '#bfe9ff', gem: '#7fd3ff' }],
    ],
    robe: [
      ['Padded coat', { color: '#5b7aa6', trim: '#d8d4cc' }],
      ['Fur-lined robe', { color: '#3d5a8a', trim: '#eeeeee' }],
      ['Glacier robe', { color: '#7fb8e0', trim: '#ffffff' }],
    ],
    boots: [
      ['Fur boots', { color: '#8a7a6a' }],
      ['Snowtreads', { color: '#d8d4cc' }],
      ['Icewalkers', { color: '#6fb7e0' }],
    ],
    amulet: [
      ['Snowflake charm', { gem: '#dff4ff' }],
      ['Frost shard', { gem: '#7fd3ff' }],
      ['Heart of winter', { gem: '#3d8bff' }],
    ],
    legendary: ['boots', 'Titan-step boots', { color: '#bfe9ff' }],
  },
  swamp: {
    hat: [
      ['Reed hat', { shape: 'witch', color: '#4a5a3a' }],
      ['Witch hat', { shape: 'witch', color: '#3a2a4a', gem: '#7dffb0' }],
      ['Bone helm', { shape: 'horned', color: '#d8d0b8' }],
    ],
    robe: [
      ['Bog robe', { color: '#4a5a3a', trim: '#2a3324' }],
      ['Witch robe', { color: '#3a2a4a', trim: '#7dffb0' }],
      ['Grave shroud', { color: '#5a5a6a', trim: '#b8ffd8' }],
    ],
    boots: [
      ['Wading boots', { color: '#3a4a2a' }],
      ['Bogstriders', { color: '#2a3a3a' }],
      ['Ghostwalk boots', { color: '#8a9aa8' }],
    ],
    amulet: [
      ['Frog charm', { gem: '#6fbf4a' }],
      ['Wisp lantern', { gem: '#7dffb0' }],
      ['Soul gem', { gem: '#b77bff' }],
    ],
    legendary: ['amulet', "Lich's eye", { gem: '#7dffb0' }],
  },
  volcano: {
    hat: [
      ['Ash hood', { shape: 'hood', color: '#4a4040' }],
      ['Flame circlet', { shape: 'circlet', color: '#ff7a2a', gem: '#ffd23a' }],
      ['Horned helm', { shape: 'horned', color: '#2a2222' }],
    ],
    robe: [
      ['Ash robe', { color: '#4a4040', trim: '#ff7a2a' }],
      ['Ember robe', { color: '#8a2a1a', trim: '#ffb347' }],
      ['Obsidian robe', { color: '#1e1a22', trim: '#ff5a2a' }],
    ],
    boots: [
      ['Cinder boots', { color: '#3a2a2a' }],
      ['Lavastriders', { color: '#8a2a1a' }],
      ['Obsidian greaves', { color: '#1e1a22' }],
    ],
    amulet: [
      ['Ember charm', { gem: '#ff7a2a' }],
      ['Lava stone', { gem: '#ff4a1a' }],
      ['Phoenix feather', { gem: '#ffd23a' }],
    ],
    legendary: ['hat', 'Magma crown', { shape: 'crown', color: '#2a1a1a', gem: '#ff5a1a' }],
  },
};

function statsFor(slot, rarity, tier) {
  const total = BUDGET * tier * RARITIES[rarity].mult;
  const stats = {};
  WEIGHTS[rarity].forEach((w, i) => {
    stats[SLOT_STATS[slot][i]] = Math.max(1, Math.round(total * w));
  });
  return stats;
}

/** Every item there is, by id ("forest-hat-rare"). */
export const ITEMS = {};
for (const [world, slots] of Object.entries(TABLE)) {
  const tier = WORLD_TIER[world];
  for (const slot of SLOTS) {
    ['common', 'rare', 'epic'].forEach((rarity, i) => {
      const [name, look] = slots[slot][i];
      const id = `${world}-${slot}-${rarity}`;
      ITEMS[id] = { id, name, slot, rarity, world, tier, look, stats: statsFor(slot, rarity, tier) };
    });
  }
  const [slot, name, look] = slots.legendary;
  const id = `${world}-${slot}-legendary`;
  ITEMS[id] = { id, name, slot, rarity: 'legendary', world, tier, look: { ...look, glow: true }, stats: statsFor(slot, 'legendary', tier), boss: true };
}

// ---- New Game+ ---------------------------------------------------------------------
//
// After the last boss the worlds start over with stronger enemies. Items found
// in a later round are stronger versions of the same items: the id gets the
// round ("forest-hat-rare@1"), the stats are 80 % higher per round, the look
// stays the same.

export const MAX_CYCLE = 9;
const cycled = new Map();

/** The item for an id, also "id@round" for New Game+; null if there is none. */
export function item(id) {
  if (typeof id !== 'string') return null;
  if (ITEMS[id]) return ITEMS[id];
  if (cycled.has(id)) return cycled.get(id);
  const [base, round] = id.split('@');
  const c = Number(round);
  if (!ITEMS[base] || !Number.isInteger(c) || c < 1 || c > MAX_CYCLE) return null;
  const b = ITEMS[base];
  const stats = Object.fromEntries(Object.entries(b.stats).map(([k, v]) => [k, Math.round(v * (1 + 0.8 * c))]));
  const result = { ...b, id, base, cycle: c, name: `${b.name} NG+${c}`, stats };
  cycled.set(id, result);
  return result;
}

/** The id of an item in a round (round 0 is the plain id). */
export function inCycle(id, cycle = 0) {
  return cycle > 0 ? `${id}@${cycle}` : id;
}

/** The legendary item a world's boss can drop. */
export function bossLegendary(world) {
  return Object.values(ITEMS).find((i) => i.world === world && i.rarity === 'legendary');
}

/** The sum of the stats of the equipped items: { health: 12, power: 30, ... }. */
export function gearBonus(equipped) {
  const total = Object.fromEntries(Object.keys(STATS).map((k) => [k, 0]));
  for (const id of Object.values(equipped ?? {})) {
    const it = item(id);
    if (!it) continue;
    for (const [k, v] of Object.entries(it.stats)) total[k] += v;
  }
  total.speed = Math.min(SPEED_CAP, total.speed);
  return total;
}

/** "+12 % Power, +6 % Attack speed" */
export function describeStats(stats) {
  return Object.entries(stats)
    .map(([k, v]) => `+${v} % ${STATS[k]}`)
    .join(', ');
}

/** How an item compares to what is equipped in its slot: [{ stat, now, then, diff }]. */
export function compareItem(id, equipped) {
  const it = item(id);
  const current = item(equipped?.[it.slot]);
  const keys = [...new Set([...Object.keys(it.stats), ...Object.keys(current?.stats ?? {})])];
  return keys.map((stat) => {
    const now = current?.stats[stat] ?? 0;
    const then = it.stats[stat] ?? 0;
    return { stat, now, then, diff: then - now };
  });
}

// ---- getting items --------------------------------------------------------------

/** What the merchant asks for an item (only common and rare are for sale). */
export function price(id) {
  const it = item(id);
  const base = Math.round(25 * it.tier ** 1.7 * (1 + 2 * (it.cycle ?? 0)));
  return { common: base, rare: base * 3, epic: base * 8, legendary: base * 20 }[it.rarity];
}

/** What a second copy is worth: it is sold on the spot. */
export function sellValue(id) {
  return Math.max(1, Math.round(price(id) / 4));
}

/** Items the merchant offers: common and rare ones from the worlds you can reach, in the current round. */
export function shopStock(unlockedWorlds, cycle = 0) {
  return Object.values(ITEMS)
    .filter((i) => unlockedWorlds.includes(i.world) && (i.rarity === 'common' || i.rarity === 'rare'))
    .sort((a, b) => a.tier - b.tier || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot) || RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity))
    .map((i) => inCycle(i.id, cycle));
}

/**
 * Does a normal enemy drop an item? About one in twenty (heavier kinds and
 * luck raise it). Returns an item id of the world, or null.
 */
export function rollEnemyDrop(world, { heavy = false, luck = 0, cycle = 0 } = {}, rng = Math.random) {
  const chance = 0.05 * (heavy ? 1.6 : 1) * (1 + luck / 100);
  if (rng() >= chance) return null;
  const r = rng();
  const rarity = r < 0.68 ? 'common' : r < 0.94 ? 'rare' : 'epic';
  const slot = SLOTS[Math.floor(rng() * SLOTS.length)];
  return inCycle(`${world}-${slot}-${rarity}`, cycle);
}

/**
 * A boss always drops a rare or epic item, and its legendary with a chance
 * that grows each time it does not come (20 % + 10 % per miss).
 * Returns { items: [ids], misses }.
 */
export function rollBossDrop(world, misses = 0, rng = Math.random, cycle = 0) {
  const slot = SLOTS[Math.floor(rng() * SLOTS.length)];
  const items = [inCycle(`${world}-${slot}-${rng() < 0.5 ? 'rare' : 'epic'}`, cycle)];
  if (rng() < 0.2 + 0.1 * misses) {
    items.push(inCycle(bossLegendary(world).id, cycle));
    return { items, misses: 0 };
  }
  return { items, misses: misses + 1 };
}

/** What a chest holds: a rare or epic item of the world and a heap of gold. */
export function chestLoot(world, cycle = 0, rng = Math.random) {
  const slot = SLOTS[Math.floor(rng() * SLOTS.length)];
  const rarity = rng() < 0.7 ? 'rare' : 'epic';
  const tier = WORLD_TIER[world];
  return { item: inCycle(`${world}-${slot}-${rarity}`, cycle), gold: Math.round(40 * tier ** 1.5 * (1 + cycle) * (0.8 + rng() * 0.4)) };
}
