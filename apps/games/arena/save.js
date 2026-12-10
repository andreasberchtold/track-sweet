// Arena save format. One save per player in the Drive file (collection
// "plays", id "arena-save"); the same object can be exported to a file and
// loaded again, for example to test a later part of the game.
//
// Anything read from outside goes through normalizeSave(), which fills in
// missing fields, drops what it does not know and brings older saves up to
// date (version 1 had no worlds and no equipment).

import { MAX_LEVEL, WORLD_RADIUS, playerStats } from './logic.js';
import { MAX_CYCLE, SLOTS, item as getItem } from './gear.js';
import { MAX_UPGRADE, WEAPONS } from './weapons.js';
import { WORLD_IDS, isUnlocked } from './worlds/index.js';
import { normalizeAppearance } from './appearance.js';
import { normalizePerks } from './perks.js';

export const SAVE_ID = 'arena-save';
export const SAVE_VERSION = 4;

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
    weapons: { spark: 0 }, // owned staffs and their upgrade level
    equipped: 'spark', // the staff in hand
    gear: {}, // slot -> item id
    items: [], // every item owned
    looks: {}, // slot -> item id whose look is shown instead, or "none" (hat and amulet)
    bosses: {}, // world -> times defeated
    misses: {}, // staff drop rolls without luck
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

  for (const [id, upgrade] of Object.entries(data.weapons ?? {})) {
    if (WEAPONS[id]) s.weapons[id] = Math.round(num(upgrade, 0, 0, MAX_UPGRADE));
  }
  s.equipped = s.weapons[data.equipped] !== undefined ? data.equipped : 'spark';
  for (const [id, n] of Object.entries(data.misses ?? {})) {
    if (WEAPONS[id]) s.misses[id] = Math.round(num(n, 0, 0, 100));
  }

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
