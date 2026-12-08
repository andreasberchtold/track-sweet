// Arena save format. One save per player in the Drive file (collection
// "plays", id "arena-save"); the same object can be exported to a file and
// loaded again, for example to test a later part of the game.
//
// Anything read from outside goes through normalizeSave(), which fills in
// missing fields and drops what it does not know.

import { WORLD_RADIUS, playerStats } from './logic.js';
import { MAX_UPGRADE, WEAPONS } from './weapons.js';

export const SAVE_ID = 'arena-save';
export const SAVE_VERSION = 1;

export function newSave() {
  return {
    version: SAVE_VERSION,
    level: 1,
    xp: 0,
    gold: 0,
    kills: 0,
    playTime: 0,
    hp: playerStats(1).maxHp,
    player: { x: 0, z: 0, facing: 0 },
    weapons: { spark: 0 }, // owned staffs and their upgrade level
    equipped: 'spark',
    misses: {}, // drop rolls without luck, per staff
  };
}

const num = (v, fallback, min = -Infinity, max = Infinity) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : fallback);

/** A clean save from anything (a stored entry, an imported file), or null if it is not an Arena save. */
export function normalizeSave(raw) {
  const data = raw && typeof raw === 'object' && raw.game === 'arena' && raw.save ? raw.save : raw;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (!('level' in data) || Number(data.version) > SAVE_VERSION) return null;
  const s = newSave();
  s.level = Math.round(num(data.level, 1, 1, 99));
  s.xp = num(data.xp, 0, 0);
  s.gold = Math.round(num(data.gold, 0, 0));
  s.kills = Math.round(num(data.kills, 0, 0));
  s.playTime = num(data.playTime, 0, 0);
  const maxHp = playerStats(s.level).maxHp;
  s.hp = num(data.hp, maxHp, 1, maxHp);
  const p = data.player ?? {};
  s.player = { x: num(p.x, 0), z: num(p.z, 0), facing: num(p.facing, 0) };
  const d = Math.hypot(s.player.x, s.player.z);
  if (d > WORLD_RADIUS) s.player = { x: (s.player.x / d) * WORLD_RADIUS, z: (s.player.z / d) * WORLD_RADIUS, facing: s.player.facing };
  s.weapons = { spark: 0 };
  for (const [id, upgrade] of Object.entries(data.weapons ?? {})) {
    if (WEAPONS[id]) s.weapons[id] = Math.round(num(upgrade, 0, 0, MAX_UPGRADE));
  }
  s.equipped = s.weapons[data.equipped] !== undefined ? data.equipped : 'spark';
  for (const [id, n] of Object.entries(data.misses ?? {})) {
    if (WEAPONS[id]) s.misses[id] = Math.round(num(n, 0, 0, 100));
  }
  return s;
}

/** The file content for "Export save". */
export function exportFile(save, savedAt = new Date().toISOString()) {
  return { game: 'arena', version: SAVE_VERSION, savedAt, save };
}
