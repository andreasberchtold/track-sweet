// Warhorn: what does not change during a battle. Upgrades and their prices,
// the regions of the campaign, rewards, and the saved game. No graphics here
// (the start screen loads this file for the card line).

export const SAVE_ID = 'warhorn-save';
export const SAVE_VERSION = 1;

/** Ten stages each; after the last region they come round again, harder. */
export const REGIONS = [
  { id: 'meadow', name: 'Green Mile', boss: 'Grumbold', color: '#7fbf5a' },
  { id: 'dunes', name: 'Salt Dunes', boss: 'The Dune Ram', color: '#e3b35c' },
  { id: 'frost', name: 'Frost Pass', boss: 'Old Mother Rime', color: '#9ccbe8' },
  { id: 'ash', name: 'Ash Road', boss: 'The Cinder King', color: '#e0704a' },
];
export const STAGES_PER_REGION = 10;
export const MAX_STAGE = 999;

export const regionOf = (stage) => REGIONS[Math.floor((stage - 1) / STAGES_PER_REGION) % REGIONS.length];
/** The last stage of a region: its big boss. */
export const isBigBoss = (stage) => stage % STAGES_PER_REGION === 0;
/** Endless opens once the first five stages are won. */
export const ENDLESS_FROM = 6;

// ---- upgrades --------------------------------------------------------------

export const UPGRADES = [
  { id: 'recruits', name: 'Muster', text: 'Soldiers you start with', base: 30, grow: 1.3, max: 40, value: (l) => 10 + 2 * l, show: (v) => String(v) },
  { id: 'damage', name: 'Fletcher', text: 'Damage of every arrow', base: 30, grow: 1.13, max: 999, value: (l) => 1.08 ** l, show: (v) => `×${v.toFixed(2)}` },
  { id: 'rate', name: 'Drill', text: 'Shots per second', base: 45, grow: 1.28, max: 25, value: (l) => 1.5 * (1 + 0.04 * l), show: (v) => v.toFixed(2) },
  { id: 'recruiting', name: 'Herald', text: 'How fast gates fill up', base: 40, grow: 1.28, max: 25, value: (l) => 1 + 0.06 * l, show: (v) => `+${Math.round((v - 1) * 100)}%` },
  { id: 'armour', name: 'Armourer', text: 'Chance that a soldier survives a hit', base: 50, grow: 1.32, max: 20, value: (l) => 0.02 * l, show: (v) => `${Math.round(v * 100)}%` },
  { id: 'loot', name: 'Treasurer', text: 'Coins from battles', base: 60, grow: 1.35, max: 20, value: (l) => 1 + 0.08 * l, show: (v) => `+${Math.round((v - 1) * 100)}%` },
];
const byId = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export const levelOf = (save, id) => save.upgrades[id] ?? 0;
export const upgradeValue = (save, id) => byId[id].value(levelOf(save, id));
/** The price of the next level, or null at the top. */
export function upgradeCost(id, level) {
  const u = byId[id];
  if (level >= u.max) return null;
  const raw = u.base * u.grow ** level;
  return raw < 1000 ? Math.round(raw / 5) * 5 : Math.round(raw / 50) * 50;
}
/** Buys one level; false when there are not enough coins or it is at the top. */
export function buyUpgrade(save, id) {
  const cost = upgradeCost(id, levelOf(save, id));
  if (cost == null || save.coins < cost) return false;
  save.coins -= cost;
  save.upgrades[id] = levelOf(save, id) + 1;
  return true;
}
/** What a battle needs to know about the upgrades. */
export const statsOf = (save) => Object.fromEntries(UPGRADES.map((u) => [u.id, u.value(levelOf(save, u.id))]));

// ---- rewards ---------------------------------------------------------------

/** Coins grow with the stages, as the prices do with the levels. */
export const coinScale = (stage) => 1.09 ** (stage - 1);

/** Coins for winning a stage; a stage won before pays less. */
export function stageBonus(stage, loot = 1, again = false) {
  return Math.round(20 * coinScale(stage) * loot * (isBigBoss(stage) ? 2 : 1) * (again ? 0.4 : 1));
}

/** Writes the end of a battle into the save. Returns { bonus, unlocked, record }. */
export function finishBattle(save, { stage = null, won = false, coins = 0, peak = 0, distance = 0 }) {
  const again = stage != null && stage < save.stage;
  const bonus = won && stage != null ? stageBonus(stage, upgradeValue(save, 'loot'), again) : 0;
  save.coins += Math.round(coins) + bonus;
  save.battles += 1;
  if (won) save.wins += 1;
  save.bestArmy = Math.max(save.bestArmy, peak);
  let unlocked = false;
  let record = false;
  if (won && stage === save.stage && save.stage < MAX_STAGE) {
    save.stage += 1;
    unlocked = true;
  }
  if (stage == null && Math.floor(distance) > save.endless) {
    save.endless = Math.floor(distance);
    record = true;
  }
  return { bonus, unlocked, record };
}

// ---- the saved game ----------------------------------------------------------

export const newSave = () => ({ version: SAVE_VERSION, stage: 1, coins: 0, upgrades: {}, battles: 0, wins: 0, bestArmy: 0, endless: 0 });

const int = (v, fallback, min, max) => (Number.isFinite(Number(v)) ? Math.round(Math.min(max, Math.max(min, Number(v)))) : fallback);

/** A clean save from a stored entry, or null if there is none (or it is from a newer version). */
export function normalizeSave(raw) {
  if (!raw || typeof raw !== 'object' || !('stage' in raw) || Number(raw.version) > SAVE_VERSION) return null;
  const s = newSave();
  s.stage = int(raw.stage, 1, 1, MAX_STAGE);
  s.coins = int(raw.coins, 0, 0, 1e15);
  for (const u of UPGRADES) {
    const level = int(raw.upgrades?.[u.id], 0, 0, u.max);
    if (level) s.upgrades[u.id] = level;
  }
  for (const key of ['battles', 'wins', 'bestArmy', 'endless']) s[key] = int(raw[key], 0, 0, 1e12);
  return s;
}
