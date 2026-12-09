// The worlds of Arena, in the order they are reached. This list is small and
// loaded with the game; each world's scene, enemies and boss live in their own
// module (./forest.js, ...) and are only loaded when the hero goes there.
//
// Every world: a safe clearing in the middle (the arrival point), three rings
// of camps that get harder outwards, and a boss at the north edge who guards
// the portal to the next world. The forest's clearing has a stone circle with
// a gate to every world that has been opened, and the merchant.

export const WORLDS = [
  { id: 'forest', name: 'Whispering Forest', levels: [1, 12], boss: 'Thornback', bossLevel: 14, color: '#7fcf5a', load: () => import('./forest.js') },
  { id: 'desert', name: 'Desert Ruins', levels: [13, 20], boss: 'The Sand Pharaoh', bossLevel: 22, color: '#f2c14e', load: () => import('./desert.js') },
  { id: 'frozen', name: 'Frozen Peaks', levels: [21, 28], boss: 'The Frost Titan', bossLevel: 30, color: '#8fdcff', load: () => import('./frozen.js') },
  { id: 'swamp', name: 'Haunted Swamp', levels: [29, 36], boss: 'The Bog Lich', bossLevel: 38, color: '#7dffb0', load: () => import('./swamp.js') },
  { id: 'volcano', name: 'Volcanic Wastes', levels: [37, 45], boss: 'The Magma Lord', bossLevel: 48, color: '#ff6a2a', load: () => import('./volcano.js') },
];

export const WORLD_IDS = WORLDS.map((w) => w.id);

export function worldInfo(id) {
  return WORLDS.find((w) => w.id === id) ?? WORLDS[0];
}

/** The world after this one, or null after the last. */
export function nextWorld(id) {
  const i = WORLD_IDS.indexOf(id);
  return i >= 0 && i < WORLDS.length - 1 ? WORLDS[i + 1] : null;
}

/** A world is open once the boss of the world before it has been defeated. */
export function isUnlocked(id, bosses = {}) {
  const i = WORLD_IDS.indexOf(id);
  if (i <= 0) return i === 0;
  return Boolean(bosses[WORLD_IDS[i - 1]]);
}

export function unlockedWorlds(bosses = {}) {
  return WORLD_IDS.filter((id) => isUnlocked(id, bosses));
}

// Places shared by all worlds.
export const BOSS_HOME = { x: 0, z: -36 };
export const NEXT_GATE = { x: 0, z: -44.5 }; // behind the boss
export const HOME_GATE = { x: 5.2, z: -2.6 }; // in the clearing of every world but the forest, off the path north
export const MERCHANT = { x: -7.4, z: 0 }; // forest clearing, west (the camera looks from the south, so the hero stays in view)

/** The gates of the forest's stone circle (one per other world), around the clearing. */
export function forestGates() {
  return WORLDS.slice(1).map((w, i) => {
    const angle = Math.PI / 4 + (i * Math.PI) / 2; // the four diagonals
    return { world: w.id, x: Math.round(Math.cos(angle) * 7.2 * 100) / 100, z: Math.round(Math.sin(angle) * 7.2 * 100) / 100, facing: Math.atan2(-Math.cos(angle), -Math.sin(angle)) };
  });
}

/** The three rings of a world's camps, with level ranges from the world's range. */
export function worldZones(id, kinds, safeRadius) {
  const [lo, hi] = worldInfo(id).levels;
  const span = hi - lo;
  const a = lo + Math.round(span / 3);
  const b = lo + Math.round((2 * span) / 3);
  return [
    { from: safeRadius + 2, to: 20, camps: 11, levels: [lo, a], kinds: kinds[0] },
    { from: 20, to: 33, camps: 10, levels: [a + 1, b], kinds: kinds[1] },
    { from: 33, to: 46, camps: 8, levels: [b + 1, hi], kinds: kinds[2] },
  ];
}
