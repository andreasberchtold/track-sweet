// Arena save format. One save per player in the Drive file (collection
// "plays", id "arena-save"); the same object can be exported to a file and
// loaded again, for example to test a later part of the game.
//
// Anything read from outside goes through normalizeSave(), which fills in
// missing fields, drops what it does not know and brings older saves up to
// date (version 1 had no worlds and no equipment).

import { MAX_LEVEL, WORLD_RADIUS, playerStats } from './logic.js';
import { MAX_CYCLE, SLOTS, item as getItem } from './gear.js';
import { MAX_TIER, WEAPONS, isMelee, parseRune, skillOf, tierOf, upgradeCap } from './weapons.js';
import { WORLD_IDS, isUnlocked } from './worlds/index.js';
import { normalizeAppearance } from './appearance.js';
import { normalizePerks } from './perks.js';

export const SAVE_ID = 'arena-save';
export const SAVE_VERSION = 5;

export function newSave() {
  return {
    version: SAVE_VERSION,
    level: 1,
    xp: 0,
    gold: 0,
    kills: 0,
    playTime: 0,
    hp: playerStats(1).maxHp,
    world: 'forest',
    player: { x: 0, z: 0, facing: 0 },
    weapons: { spark: 0 }, // owned weapons and their upgrade level
    tiers: { spark: 1 }, // weapon -> tier (weapons.js)
    mastery: {}, // weapon -> mastery points
    skills: {}, // weapon -> the chosen skill's id
    sockets: {}, // weapon -> the rune in its socket
    runes: {}, // rune id ("fire2") -> how many in the bag
    shards: 0, // star shards, for upgrades past +10
    equipped: 'spark', // the weapon in hand
    second: null, // the weapon to switch to with one tap
    gear: {}, // slot -> item id
    items: [], // every item owned
    looks: {}, // slot -> item id whose look is shown instead, or "none" (hat and amulet)
    bosses: {}, // world -> times defeated
    misses: {}, // weapon drop rolls without luck (per weapon; "tier": stronger copies; "sig:<world>": signature weapons)
    bossMisses: {}, // world -> boss kills without the legendary
    cycle: 0, // New Game+ round: 0 the first time through
    chests: {}, // world -> ids of chests opened in this round
    maps: {}, // world -> explored map cells (see minimap.js), kept across rounds
    appearance: null, // the hero's body, skin, hair, ... (appearance.js); null until chosen
    perks: {}, // perk id -> rank 1..3 (perks.js); one choice every 5 levels
    dungeon: null, // daily dungeon records: { day, today, best, clears, chest } (dungeon.js)
  };
}

const num = (v, fallback, min = -Infinity, max = Infinity) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : fallback);

/** A clean save from anything (a stored entry, an imported file), or null if it is not an Arena save. */
export function normalizeSave(raw) {
  const data = raw && typeof raw === 'object' && raw.game === 'arena' && raw.save ? raw.save : raw;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (!('level' in data) || Number(data.version) > SAVE_VERSION) return null;
  const s = newSave();
  s.level = Math.round(num(data.level, 1, 1, MAX_LEVEL));
  s.xp = num(data.xp, 0, 0);
  s.gold = Math.round(num(data.gold, 0, 0));
  s.kills = Math.round(num(data.kills, 0, 0));
  s.playTime = num(data.playTime, 0, 0);

  // Weapons. Before version 5 there were no tiers: a weapon counts as found in
  // the forest of the round you are in, and its upgrades count as mastery.
  const cycle = Math.round(num(data.cycle, 0, 0, MAX_CYCLE));
  const v5 = (data.version ?? 1) >= 5;
  s.tiers = {};
  for (const [id, upgrade] of Object.entries(data.weapons ?? {})) {
    if (!WEAPONS[id]) continue;
    const tier = Math.round(num(v5 ? data.tiers?.[id] : tierOf('forest', cycle), 1, 1, MAX_TIER));
    s.tiers[id] = tier;
    s.weapons[id] = Math.round(num(upgrade, 0, 0, upgradeCap(tier)));
    const points = Math.round(num(v5 ? data.mastery?.[id] : s.weapons[id] * 30, 0, 0, 1e7));
    if (points) s.mastery[id] = points;
    if (skillOf(id, data.skills?.[id])) s.skills[id] = data.skills[id];
    if (parseRune(data.sockets?.[id])) s.sockets[id] = data.sockets[id];
  }
  s.tiers.spark ??= 1;
  s.equipped = s.weapons[data.equipped] !== undefined ? data.equipped : 'spark';
  s.second = s.weapons[data.second] !== undefined && data.second !== s.equipped ? data.second : null;
  if (!v5 && !s.second) {
    // The best-upgraded weapon of the other kind (staff or melee), to switch to.
    const other = Object.keys(s.weapons).filter((id) => isMelee(id) !== isMelee(s.equipped)).sort((a, b) => s.weapons[b] - s.weapons[a]);
    s.second = other[0] ?? null;
  }
  for (const [id, n] of Object.entries(data.misses ?? {})) {
    if (WEAPONS[id] || id === 'tier' || /^sig:\w+$/.test(id)) s.misses[id] = Math.round(num(n, 0, 0, 1000));
  }
  for (const [id, n] of Object.entries(data.runes ?? {})) {
    const count = Math.round(num(n, 0, 0, 999));
    if (parseRune(id) && count) s.runes[id] = count;
  }
  s.shards = Math.round(num(data.shards, 0, 0, 1e6));

  s.items = [...new Set((Array.isArray(data.items) ? data.items : []).filter((id) => getItem(id)))];
  for (const slot of SLOTS) {
    const id = data.gear?.[slot];
    if (getItem(id)?.slot === slot && s.items.includes(id)) s.gear[slot] = id;
    const look = data.looks?.[slot];
    if ((look === 'none' && (slot === 'hat' || slot === 'amulet')) || (getItem(look)?.slot === slot && s.items.includes(look))) s.looks[slot] = look;
  }
  for (const id of WORLD_IDS) {
    const n = Math.round(num(data.bosses?.[id], 0, 0, 1e6));
    if (n) s.bosses[id] = n;
    const m = Math.round(num(data.bossMisses?.[id], 0, 0, 100));
    if (m) s.bossMisses[id] = m;
  }

  s.appearance = normalizeAppearance(data.appearance);
  s.perks = normalizePerks(data.perks, s.level);
  s.cycle = Math.round(num(data.cycle, 0, 0, MAX_CYCLE));
  const dg = data.dungeon;
  if (dg && typeof dg === 'object') {
    const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    const time = (v) => (Number(v) > 0 ? Math.min(num(v, 0), 359999) : null);
    s.dungeon = { day: day(dg.day), today: time(dg.today), best: time(dg.best), clears: Math.round(num(dg.clears, 0, 0, 1e6)), chest: day(dg.chest) };
  }
  for (const id of WORLD_IDS) {
    const opened = data.chests?.[id];
    if (Array.isArray(opened)) s.chests[id] = [...new Set(opened.filter((c) => typeof c === 'string' && /^c\w{1,4}$/.test(c)))];
    // Maps from before version 4 were drawn for round worlds of another size: they start over.
    const map = (data.version ?? 1) >= 4 ? data.maps?.[id] : null;
    if (typeof map === 'string' && /^[A-Za-z0-9+/=]{0,400}$/.test(map)) s.maps[id] = map;
  }

  // Where the hero is: a world that is open, inside it.
  const wanted = data.world ?? 'forest'; // version 1 saves were always in the forest
  s.world = WORLD_IDS.includes(wanted) && isUnlocked(wanted, s.bosses) ? wanted : 'forest';
  const p = data.player ?? {};
  s.player = { x: num(p.x, 0), z: num(p.z, 0), facing: num(p.facing, 0) };
  if (s.world !== wanted) s.player = { x: 0, z: 0, facing: 0 }; // sent back to the forest's clearing
  const d = Math.hypot(s.player.x, s.player.z);
  if (d > WORLD_RADIUS) s.player = { x: (s.player.x / d) * WORLD_RADIUS, z: (s.player.z / d) * WORLD_RADIUS, facing: s.player.facing };

  // Health last: it depends on level and equipment (checked again by the game).
  s.hp = num(data.hp, playerStats(s.level).maxHp, 1);
  return s;
}

/** The file content for "Export savegame". */
export function exportFile(save, savedAt = new Date().toISOString()) {
  return { game: 'arena', version: SAVE_VERSION, savedAt, save };
}
