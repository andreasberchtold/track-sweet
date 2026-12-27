// Pocket Town: the rules. Buildings, the economy, citizens, goals and land.
// No page or 3D code here, so all of it is tested in Node (tests/town.test.mjs).
//
// Time is real time: a build started now finishes at a clock time, and the
// town keeps working while the game is closed. simulate() brings a saved town
// up to the present.
//
// The map is a square of MAP × MAP tiles, cut into plots of PLOT × PLOT tiles
// that are bought one by one. A tile index is z * MAP + x.

export const MAP = 36;
export const PLOT = 6;
export const PLOTS = MAP / PLOT; // per side
export const ROAD_COST = 10;
export const TREE_COST = 5; // clearing a tree under a new road or building
export const SAVE_ID = 'town-save';
export const SAVE_VERSION = 1;

// ---- titles ---------------------------------------------------------------------

/** The town grows through titles with its population; each title unlocks buildings. */
export const TITLES = [
  { id: 'hamlet', name: 'Hamlet', population: 0 },
  { id: 'village', name: 'Village', population: 25 },
  { id: 'town', name: 'Town', population: 80 },
  { id: 'city', name: 'City', population: 250 },
  { id: 'metropolis', name: 'Metropolis', population: 600 },
];
export const titleIndex = (population) => TITLES.reduce((best, t, i) => (population >= t.population ? i : best), 0);
export const titleOf = (population) => TITLES[titleIndex(population)];

// ---- buildings -------------------------------------------------------------------

const min = 60;
const hour = 3600;

/**
 * The catalogue. Per level (index 0 = level 1): cost { coins, materials },
 * time (seconds), and what it does:
 *   residents (homes), jobs, materials / goods / coins per hour (workplaces),
 *   sells (goods per hour turned into coins, shops), power / water (supply),
 *   powerUse / waterUse, serves (residents a service covers).
 * size: [width, depth] in tiles before turning. unlock: a title id.
 */
export const BUILDINGS = {
  townhall: {
    name: 'Town hall',
    category: 'civic',
    size: [3, 3],
    unlock: 'hamlet',
    unique: true,
    text: 'The heart of the town: roads start here. Each level adds a builder.',
    levels: [
      { cost: { coins: 0, materials: 0 }, time: 0, jobs: 4, power: 8, water: 8, coins: 10 },
      { cost: { coins: 1500, materials: 400 }, time: 3 * hour, jobs: 8, power: 12, water: 12, coins: 30, needs: 50 },
      { cost: { coins: 6000, materials: 1500 }, time: 8 * hour, jobs: 14, power: 16, water: 16, coins: 80, needs: 200 },
    ],
  },
  house: {
    name: 'House',
    category: 'homes',
    size: [1, 1],
    unlock: 'hamlet',
    text: 'A family home.',
    levels: [
      { cost: { coins: 50, materials: 0 }, time: 5 * min, residents: 4, powerUse: 1, waterUse: 1 },
      { cost: { coins: 120, materials: 20 }, time: 20 * min, residents: 6, powerUse: 1, waterUse: 2 },
      { cost: { coins: 260, materials: 60 }, time: hour, residents: 8, powerUse: 2, waterUse: 2 },
    ],
  },
  townhouses: {
    name: 'Townhouses',
    category: 'homes',
    size: [2, 1],
    unlock: 'village',
    text: 'A row of narrow, colourful houses.',
    levels: [
      { cost: { coins: 220, materials: 40 }, time: 30 * min, residents: 12, powerUse: 2, waterUse: 3 },
      { cost: { coins: 480, materials: 100 }, time: 1.5 * hour, residents: 16, powerUse: 3, waterUse: 4 },
      { cost: { coins: 950, materials: 220 }, time: 3 * hour, residents: 20, powerUse: 4, waterUse: 5 },
    ],
  },
  apartments: {
    name: 'Apartments',
    category: 'homes',
    size: [2, 2],
    unlock: 'town',
    text: 'Flats with balconies, many homes on little land.',
    levels: [
      { cost: { coins: 900, materials: 220 }, time: 2 * hour, residents: 30, powerUse: 5, waterUse: 7 },
      { cost: { coins: 1800, materials: 450 }, time: 4 * hour, residents: 40, powerUse: 7, waterUse: 9 },
      { cost: { coins: 3200, materials: 850 }, time: 6 * hour, residents: 52, powerUse: 9, waterUse: 12 },
    ],
  },
  tower: {
    name: 'Residential tower',
    category: 'homes',
    size: [2, 2],
    unlock: 'city',
    text: 'Glass and steel, homes for a whole neighbourhood.',
    levels: [
      { cost: { coins: 2800, materials: 800 }, time: 4 * hour, residents: 70, powerUse: 12, waterUse: 16 },
      { cost: { coins: 5200, materials: 1500 }, time: 6 * hour, residents: 90, powerUse: 15, waterUse: 20 },
      { cost: { coins: 9000, materials: 2600 }, time: 8 * hour, residents: 120, powerUse: 20, waterUse: 26 },
    ],
  },
  workshop: {
    name: 'Workshop',
    category: 'work',
    size: [2, 2],
    unlock: 'hamlet',
    text: 'Makes building materials.',
    levels: [
      { cost: { coins: 80, materials: 0 }, time: 10 * min, jobs: 6, materials: 12, powerUse: 2, waterUse: 1 },
      { cost: { coins: 260, materials: 40 }, time: 40 * min, jobs: 9, materials: 20, powerUse: 3, waterUse: 1 },
      { cost: { coins: 620, materials: 100 }, time: 2 * hour, jobs: 12, materials: 30, powerUse: 4, waterUse: 2 },
    ],
  },
  shop: {
    name: 'Corner shop',
    category: 'work',
    size: [1, 1],
    unlock: 'hamlet',
    text: 'Sells goods for coins.',
    levels: [
      { cost: { coins: 120, materials: 20 }, time: 15 * min, jobs: 3, sells: 4, powerUse: 1, waterUse: 1 },
      { cost: { coins: 300, materials: 60 }, time: 45 * min, jobs: 5, sells: 7, powerUse: 2, waterUse: 1 },
      { cost: { coins: 700, materials: 150 }, time: 2 * hour, jobs: 7, sells: 11, powerUse: 2, waterUse: 1 },
    ],
  },
  factory: {
    name: 'Factory',
    category: 'work',
    size: [3, 2],
    unlock: 'village',
    text: 'Makes goods for the shops.',
    levels: [
      { cost: { coins: 420, materials: 120 }, time: hour, jobs: 12, goods: 10, powerUse: 6, waterUse: 3 },
      { cost: { coins: 950, materials: 300 }, time: 3 * hour, jobs: 18, goods: 17, powerUse: 9, waterUse: 4 },
      { cost: { coins: 1900, materials: 600 }, time: 5 * hour, jobs: 24, goods: 26, powerUse: 12, waterUse: 5 },
    ],
  },
  supermarket: {
    name: 'Supermarket',
    category: 'work',
    size: [3, 2],
    unlock: 'town',
    text: 'Sells a lot of goods for coins.',
    levels: [
      { cost: { coins: 1200, materials: 300 }, time: 2 * hour, jobs: 14, sells: 18, powerUse: 6, waterUse: 2 },
      { cost: { coins: 2400, materials: 600 }, time: 4 * hour, jobs: 20, sells: 28, powerUse: 8, waterUse: 3 },
      { cost: { coins: 4200, materials: 1100 }, time: 6 * hour, jobs: 26, sells: 40, powerUse: 10, waterUse: 4 },
    ],
  },
  office: {
    name: 'Office',
    category: 'work',
    size: [2, 2],
    unlock: 'town',
    text: 'Brings in coins.',
    levels: [
      { cost: { coins: 1500, materials: 400 }, time: 2 * hour, jobs: 16, coins: 60, powerUse: 6, waterUse: 2 },
      { cost: { coins: 3000, materials: 800 }, time: 4 * hour, jobs: 24, coins: 100, powerUse: 8, waterUse: 3 },
      { cost: { coins: 5500, materials: 1500 }, time: 7 * hour, jobs: 32, coins: 160, powerUse: 10, waterUse: 4 },
    ],
  },
  turbine: {
    name: 'Wind turbine',
    category: 'utilities',
    size: [1, 1],
    unlock: 'hamlet',
    text: 'Clean power.',
    levels: [
      { cost: { coins: 70, materials: 0 }, time: 5 * min, power: 10 },
      { cost: { coins: 220, materials: 40 }, time: 30 * min, power: 16 },
      { cost: { coins: 520, materials: 100 }, time: 1.5 * hour, power: 24 },
    ],
  },
  powerplant: {
    name: 'Power plant',
    category: 'utilities',
    size: [3, 3],
    unlock: 'village',
    text: 'A lot of power.',
    levels: [
      { cost: { coins: 900, materials: 260 }, time: 2 * hour, jobs: 10, power: 70, waterUse: 4 },
      { cost: { coins: 2000, materials: 520 }, time: 4 * hour, jobs: 14, power: 110, waterUse: 6 },
      { cost: { coins: 4000, materials: 1000 }, time: 8 * hour, jobs: 18, power: 160, waterUse: 8 },
    ],
  },
  watertower: {
    name: 'Water tower',
    category: 'utilities',
    size: [1, 1],
    unlock: 'hamlet',
    text: 'Fresh water.',
    levels: [
      { cost: { coins: 70, materials: 0 }, time: 5 * min, water: 12 },
      { cost: { coins: 220, materials: 40 }, time: 30 * min, water: 20 },
      { cost: { coins: 520, materials: 100 }, time: 1.5 * hour, water: 30 },
    ],
  },
  waterworks: {
    name: 'Waterworks',
    category: 'utilities',
    size: [3, 2],
    unlock: 'town',
    text: 'A lot of fresh water.',
    levels: [
      { cost: { coins: 1000, materials: 300 }, time: 2 * hour, jobs: 8, water: 80, powerUse: 4 },
      { cost: { coins: 2200, materials: 600 }, time: 4 * hour, jobs: 12, water: 120, powerUse: 6 },
      { cost: { coins: 4200, materials: 1100 }, time: 8 * hour, jobs: 16, water: 170, powerUse: 8 },
    ],
  },
  park: {
    name: 'Park',
    category: 'services',
    service: 'leisure',
    size: [2, 2],
    unlock: 'hamlet',
    text: 'Trees, a pond and benches. Makes people happy.',
    levels: [
      { cost: { coins: 100, materials: 0 }, time: 10 * min, serves: 40, waterUse: 1 },
      { cost: { coins: 300, materials: 50 }, time: 40 * min, serves: 70, waterUse: 1 },
      { cost: { coins: 700, materials: 120 }, time: 2 * hour, serves: 110, waterUse: 2 },
    ],
  },
  school: {
    name: 'School',
    category: 'services',
    service: 'education',
    size: [3, 2],
    unlock: 'village',
    text: 'Education for the town.',
    levels: [
      { cost: { coins: 600, materials: 150 }, time: 1.5 * hour, jobs: 6, serves: 120, powerUse: 3, waterUse: 2 },
      { cost: { coins: 1300, materials: 320 }, time: 3 * hour, jobs: 9, serves: 220, powerUse: 4, waterUse: 3 },
      { cost: { coins: 2600, materials: 650 }, time: 6 * hour, jobs: 12, serves: 360, powerUse: 5, waterUse: 4 },
    ],
  },
  clinic: {
    name: 'Clinic',
    category: 'services',
    service: 'health',
    size: [2, 2],
    unlock: 'village',
    text: 'Doctors and nurses.',
    levels: [
      { cost: { coins: 600, materials: 150 }, time: 1.5 * hour, jobs: 6, serves: 110, powerUse: 3, waterUse: 3 },
      { cost: { coins: 1300, materials: 320 }, time: 3 * hour, jobs: 9, serves: 200, powerUse: 4, waterUse: 4 },
      { cost: { coins: 2600, materials: 650 }, time: 6 * hour, jobs: 12, serves: 330, powerUse: 5, waterUse: 5 },
    ],
  },
  police: {
    name: 'Police station',
    category: 'services',
    service: 'safety',
    size: [2, 2],
    unlock: 'town',
    text: 'Keeps the town safe.',
    levels: [
      { cost: { coins: 900, materials: 250 }, time: 2 * hour, jobs: 5, serves: 160, powerUse: 3, waterUse: 1 },
      { cost: { coins: 1900, materials: 500 }, time: 4 * hour, jobs: 8, serves: 280, powerUse: 4, waterUse: 2 },
      { cost: { coins: 3600, materials: 950 }, time: 6 * hour, jobs: 11, serves: 420, powerUse: 5, waterUse: 2 },
    ],
  },
  fire: {
    name: 'Fire station',
    category: 'services',
    service: 'safety',
    size: [2, 2],
    unlock: 'town',
    text: 'Puts out fires.',
    levels: [
      { cost: { coins: 900, materials: 250 }, time: 2 * hour, jobs: 5, serves: 160, powerUse: 3, waterUse: 2 },
      { cost: { coins: 1900, materials: 500 }, time: 4 * hour, jobs: 8, serves: 280, powerUse: 4, waterUse: 3 },
      { cost: { coins: 3600, materials: 950 }, time: 6 * hour, jobs: 11, serves: 420, powerUse: 5, waterUse: 3 },
    ],
  },
  // Decorations: ready at once, no builder, one level.
  tree: {
    name: 'Tree',
    category: 'decor',
    service: 'leisure',
    size: [1, 1],
    unlock: 'hamlet',
    instant: true,
    text: 'A little green.',
    levels: [{ cost: { coins: 15, materials: 0 }, time: 0, serves: 3 }],
  },
  flowers: {
    name: 'Flower bed',
    category: 'decor',
    service: 'leisure',
    size: [1, 1],
    unlock: 'hamlet',
    instant: true,
    text: 'Colour along the streets.',
    levels: [{ cost: { coins: 25, materials: 0 }, time: 0, serves: 5 }],
  },
  fountain: {
    name: 'Fountain',
    category: 'decor',
    service: 'leisure',
    size: [1, 1],
    unlock: 'village',
    instant: true,
    text: 'A meeting place.',
    levels: [{ cost: { coins: 180, materials: 40 }, time: 0, serves: 20, waterUse: 1 }],
  },
  statue: {
    name: 'Statue',
    category: 'decor',
    service: 'leisure',
    size: [1, 1],
    unlock: 'town',
    instant: true,
    text: 'Of the founder, of course.',
    levels: [{ cost: { coins: 400, materials: 100 }, time: 0, serves: 35 }],
  },
};

// Materials are the slower resource: the prices above are trimmed to 70 %.
for (const k of Object.values(BUILDINGS)) for (const lv of k.levels) lv.cost.materials = Math.round((lv.cost.materials * 0.7) / 5) * 5;

export const CATEGORIES = [
  { id: 'homes', name: 'Homes' },
  { id: 'work', name: 'Work' },
  { id: 'utilities', name: 'Power & water' },
  { id: 'services', name: 'Services' },
  { id: 'decor', name: 'Decoration' },
];

export const SERVICES = [
  { id: 'leisure', name: 'Parks and leisure', weight: 15 },
  { id: 'education', name: 'Education', weight: 10 },
  { id: 'health', name: 'Health', weight: 10 },
  { id: 'safety', name: 'Safety', weight: 10 },
];

export const kind = (type) => BUILDINGS[type];
export const levelOf = (type, level) => BUILDINGS[type]?.levels[Math.max(0, Math.min(level, BUILDINGS[type].levels.length) - 1)];
export const maxLevel = (type) => BUILDINGS[type].levels.length;

/** Is a building type available yet (by title)? */
export function unlocked(type, population) {
  const want = TITLES.findIndex((t) => t.id === BUILDINGS[type].unlock);
  return titleIndex(population) >= want;
}

/** Footprint in tiles after turning (rot 1 and 3 swap width and depth). */
export function footprint(type, rot = 0) {
  const [w, d] = BUILDINGS[type].size;
  return rot % 2 ? [d, w] : [w, d];
}

export function tilesOf(b) {
  const out = [];
  for (let dz = 0; dz < b.d; dz += 1) for (let dx = 0; dx < b.w; dx += 1) out.push((b.z + dz) * MAP + b.x + dx);
  return out;
}

// ---- the land ----------------------------------------------------------------------

/** A small seeded random generator (mulberry32). */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const plotOf = (tile) => Math.floor(Math.floor(tile / MAP) / PLOT) * PLOTS + Math.floor((tile % MAP) / PLOT);
export const START_PLOTS = [2 * PLOTS + 2, 2 * PLOTS + 3, 3 * PLOTS + 2, 3 * PLOTS + 3];

/**
 * The land itself, the same for a seed: a lake, a river along one side and
 * woods. { water: Set of tiles, trees: Map tile -> 0..1 (size) }.
 * The starting plots stay dry, with only a few trees.
 */
export function landOf(seed) {
  const rng = seeded(seed * 7919 + 13);
  const water = new Set();
  const trees = new Map();
  const start = new Set(START_PLOTS);
  // The lake: a blob of circles in a corner plot area.
  const corner = Math.floor(rng() * 4);
  const cx = (corner % 2 ? MAP - 7 : 6) + (rng() - 0.5) * 3;
  const cz = (corner < 2 ? 6 : MAP - 7) + (rng() - 0.5) * 3;
  const blobs = Array.from({ length: 4 }, () => ({ x: cx + (rng() - 0.5) * 6, z: cz + (rng() - 0.5) * 6, r: 2.2 + rng() * 2 }));
  // A river along the opposite edge.
  const side = (corner + 2) % 4;
  for (let z = 0; z < MAP; z += 1) {
    for (let x = 0; x < MAP; x += 1) {
      const i = z * MAP + x;
      if (start.has(plotOf(i))) continue;
      if (blobs.some((b) => Math.hypot(b.x - x - 0.5, b.z - z - 0.5) < b.r)) water.add(i);
    }
  }
  const wobble = (t) => Math.sin(t * 0.35) * 1.2 + Math.sin(t * 0.9 + 1) * 0.6;
  for (let t = 0; t < MAP; t += 1) {
    const depth = 1.6 + wobble(t);
    for (let k = 0; k < MAP; k += 1) {
      if (k > depth) continue;
      const [x, z] = side === 0 ? [t, k] : side === 1 ? [MAP - 1 - k, t] : side === 2 ? [t, MAP - 1 - k] : [k, t];
      water.add(z * MAP + x);
    }
  }
  // Woods: noise-like clusters, thinner near the middle.
  const centres = Array.from({ length: 10 }, () => ({ x: rng() * MAP, z: rng() * MAP, r: 2.5 + rng() * 3.5 }));
  for (let z = 0; z < MAP; z += 1) {
    for (let x = 0; x < MAP; x += 1) {
      const i = z * MAP + x;
      if (water.has(i)) continue;
      const near = Math.max(...centres.map((c) => 1 - Math.hypot(c.x - x, c.z - z) / c.r));
      const inStart = start.has(plotOf(i));
      const chance = inStart ? Math.max(0, near) * 0.25 : 0.08 + Math.max(0, near) * 0.75;
      if (rng() < chance) trees.set(i, 0.6 + rng() * 0.5);
    }
  }
  return { water, trees };
}

/** Plots that can be bought: next to an owned plot (not diagonally). */
export function plotsForSale(owned) {
  const have = new Set(owned);
  const out = [];
  for (let p = 0; p < PLOTS * PLOTS; p += 1) {
    if (have.has(p)) continue;
    const px = p % PLOTS;
    const pz = Math.floor(p / PLOTS);
    const next = [
      [px - 1, pz],
      [px + 1, pz],
      [px, pz - 1],
      [px, pz + 1],
    ].some(([x, z]) => x >= 0 && z >= 0 && x < PLOTS && z < PLOTS && have.has(z * PLOTS + x));
    if (next) out.push(p);
  }
  return out;
}

/** The price of the next plot: it goes up with each one bought. */
export function plotPrice(owned) {
  const bought = owned.length - START_PLOTS.length;
  return { coins: Math.round((400 * 1.55 ** bought) / 10) * 10, materials: Math.round((60 * 1.45 ** bought) / 10) * 10 };
}

// ---- a new town ------------------------------------------------------------------------

export function newTown(now = Date.now(), seed = Math.floor(Math.random() * 1e9)) {
  const hall = { id: 1, type: 'townhall', x: 16, z: 15, w: 3, d: 3, rot: 0, level: 1, job: null };
  return {
    version: SAVE_VERSION,
    seed,
    created: now,
    last: now, // the town has been simulated up to here
    coins: 600,
    materials: 100,
    goods: 0,
    rush: 1, // speed-ups: finish a build at once
    population: 0,
    happiness: 50,
    plots: [...START_PLOTS],
    roads: [18 * MAP + 15, 18 * MAP + 16, 18 * MAP + 17, 18 * MAP + 18, 18 * MAP + 19],
    cleared: [], // tiles whose tree was cleared
    buildings: [hall],
    nextId: 2,
    goals: { active: [], done: 0, next: 0 },
    totals: { built: 0, upgraded: 0, coins: 0, goods: 0, materials: 0 },
  };
}

// ---- reading the town ------------------------------------------------------------------

/** Which tiles hold what: Map tile -> building id, plus the road set. */
export function occupancy(town) {
  const taken = new Map();
  for (const b of town.buildings) for (const t of tilesOf(b)) taken.set(t, b.id);
  return { taken, roads: new Set(town.roads) };
}

const neighbours = (i) => {
  const x = i % MAP;
  const z = Math.floor(i / MAP);
  const out = [];
  if (x > 0) out.push(i - 1);
  if (x < MAP - 1) out.push(i + 1);
  if (z > 0) out.push(i - MAP);
  if (z < MAP - 1) out.push(i + MAP);
  return out;
};
export { neighbours };

/** Tiles touching a building's sides (where a road gives it access). */
export function edgeTiles(b) {
  const inside = new Set(tilesOf(b));
  const out = new Set();
  for (const t of inside) for (const n of neighbours(t)) if (!inside.has(n)) out.add(n);
  return out;
}

/** Roads reachable from the town hall, and the buildings that touch them. */
export function connectivity(town) {
  const roads = new Set(town.roads);
  const hall = town.buildings.find((b) => b.type === 'townhall');
  const reached = new Set();
  const queue = [];
  const visit = (t) => {
    if (!roads.has(t) || reached.has(t)) return;
    reached.add(t);
    queue.push(t);
  };
  if (hall) edgeTiles(hall).forEach(visit);
  while (queue.length) neighbours(queue.pop()).forEach(visit);
  const connected = new Set();
  for (const b of town.buildings) {
    if (b.type === 'townhall' || BUILDINGS[b.type].category === 'decor') connected.add(b.id);
    else if ([...edgeTiles(b)].some((t) => reached.has(t))) connected.add(b.id);
  }
  return { roads: reached, connected };
}

/** Can a building of this type go here? { ok, reason, trees (tiles to clear) }. */
export function canPlace(town, land, type, x, z, rot, ignoreId = null) {
  const [w, d] = footprint(type, rot);
  if (x < 0 || z < 0 || x + w > MAP || z + d > MAP) return { ok: false, reason: 'Off the map' };
  const owned = new Set(town.plots);
  const { taken, roads } = occupancy(town);
  const cleared = new Set(town.cleared);
  const trees = [];
  for (let dz = 0; dz < d; dz += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      const t = (z + dz) * MAP + x + dx;
      if (!owned.has(plotOf(t))) return { ok: false, reason: 'Buy this land first' };
      if (land.water.has(t)) return { ok: false, reason: 'That is water' };
      if (roads.has(t)) return { ok: false, reason: 'There is a road' };
      const there = taken.get(t);
      if (there != null && there !== ignoreId) return { ok: false, reason: 'Something is built there' };
      if (land.trees.has(t) && !cleared.has(t)) trees.push(t);
    }
  }
  return { ok: true, trees };
}

/** Can a road go on this tile? */
export function canRoad(town, land, tile) {
  if (tile < 0 || tile >= MAP * MAP) return { ok: false };
  if (!new Set(town.plots).has(plotOf(tile))) return { ok: false, reason: 'Buy this land first' };
  if (land.water.has(tile)) return { ok: false, reason: 'That is water' };
  const { taken, roads } = occupancy(town);
  if (roads.has(tile)) return { ok: false, reason: 'Already a road' };
  if (taken.has(tile)) return { ok: false, reason: 'Something is built there' };
  const tree = land.trees.has(tile) && !town.cleared.includes(tile);
  return { ok: true, tree };
}

// ---- builders --------------------------------------------------------------------------

/** Builders: 2, plus one per town hall level above 1. */
export function builders(town) {
  const hall = town.buildings.find((b) => b.type === 'townhall');
  return 1 + (hall ? hall.level : 1);
}
export const busyBuilders = (town) => town.buildings.filter((b) => b.job).length;
export const freeBuilders = (town) => builders(town) - busyBuilders(town);

const has = (town, cost) => town.coins >= (cost.coins ?? 0) && town.materials >= (cost.materials ?? 0);
const pay = (town, cost) => {
  town.coins -= cost.coins ?? 0;
  town.materials -= cost.materials ?? 0;
};
export const affordable = has;

/** What a new building costs, with the trees under it cleared. */
export function placeCost(type, trees = 0) {
  const c = BUILDINGS[type].levels[0].cost;
  return { coins: c.coins + trees * TREE_COST, materials: c.materials };
}

/**
 * Places a new building (a builder starts on it, or it is there at once for
 * decorations). Returns { ok, reason, building } and changes the town.
 */
export function place(town, land, type, x, z, rot, now = Date.now()) {
  const k = BUILDINGS[type];
  if (!k || type === 'townhall') return { ok: false, reason: 'Unknown building' };
  if (!unlocked(type, town.population)) return { ok: false, reason: `Unlocks at ${TITLES.find((t) => t.id === k.unlock).name}` };
  const spot = canPlace(town, land, type, x, z, rot);
  if (!spot.ok) return spot;
  const cost = placeCost(type, spot.trees.length);
  if (!has(town, cost)) return { ok: false, reason: 'Not enough coins or materials' };
  if (!k.instant && freeBuilders(town) < 1) return { ok: false, reason: 'All builders are busy' };
  pay(town, cost);
  town.cleared.push(...spot.trees);
  const [w, d] = footprint(type, rot);
  const b = { id: town.nextId, type, x, z, w, d, rot, level: k.instant ? 1 : 0, job: k.instant ? null : { to: 1, start: now, end: now + k.levels[0].time * 1000 } };
  town.nextId += 1;
  town.buildings.push(b);
  return { ok: true, building: b };
}

/** Starts the next level of a building. */
export function upgrade(town, id, now = Date.now()) {
  const b = town.buildings.find((x) => x.id === id);
  if (!b) return { ok: false, reason: 'Not found' };
  const k = BUILDINGS[b.type];
  if (b.job) return { ok: false, reason: 'Already being built' };
  if (b.level >= k.levels.length) return { ok: false, reason: 'Highest level' };
  const next = k.levels[b.level];
  if (next.needs && town.population < next.needs) return { ok: false, reason: `Needs ${next.needs} residents` };
  if (!has(town, next.cost)) return { ok: false, reason: 'Not enough coins or materials' };
  if (freeBuilders(town) < 1) return { ok: false, reason: 'All builders are busy' };
  pay(town, next.cost);
  b.job = { to: b.level + 1, start: now, end: now + next.time * 1000 };
  return { ok: true, building: b };
}

/** Finishes a build at once with a speed-up. */
export function rush(town, id, now = Date.now()) {
  const b = town.buildings.find((x) => x.id === id);
  if (!b?.job || town.rush < 1) return { ok: false, reason: 'No speed-up' };
  town.rush -= 1;
  b.job.end = now;
  return { ok: true };
}

/** Lays roads on tiles (each must be allowed); returns how many were laid. */
export function buildRoads(town, land, tiles) {
  let laid = 0;
  for (const t of tiles) {
    const check = canRoad(town, land, t);
    if (!check.ok) continue;
    const cost = ROAD_COST + (check.tree ? TREE_COST : 0);
    if (town.coins < cost) break;
    town.coins -= cost;
    if (check.tree) town.cleared.push(t);
    town.roads.push(t);
    laid += 1;
  }
  return laid;
}

/** Removes roads (no refund). */
export function removeRoads(town, tiles) {
  const drop = new Set(tiles);
  const before = town.roads.length;
  town.roads = town.roads.filter((t) => !drop.has(t));
  return before - town.roads.length;
}

/** What moving a building costs: nothing, apart from clearing the trees under its new spot. */
export const moveCost = (trees = 0) => ({ coins: trees * TREE_COST, materials: 0 });

/**
 * Moves a building, the town hall too, to another spot. It keeps its level and
 * anything being built goes on. Returns { ok, reason, building }.
 */
export function move(town, land, id, x, z, rot) {
  const b = town.buildings.find((y) => y.id === id);
  if (!b) return { ok: false, reason: 'Not found' };
  if (b.x === x && b.z === z && b.rot === rot) return { ok: false, reason: 'It is already here' };
  const spot = canPlace(town, land, b.type, x, z, rot, id);
  if (!spot.ok) return spot;
  const cost = moveCost(spot.trees.length);
  if (!has(town, cost)) return { ok: false, reason: 'Not enough coins' };
  pay(town, cost);
  // Trees never grow back where something stood.
  const cleared = new Set(town.cleared);
  for (const t of [...tilesOf(b), ...spot.trees]) if (land.trees.has(t) && !cleared.has(t)) (cleared.add(t), town.cleared.push(t));
  const [w, d] = footprint(b.type, rot);
  Object.assign(b, { x, z, w, d, rot });
  return { ok: true, building: b };
}

/** Pulls a building down; half of what its current level cost comes back. */
export function demolish(town, id) {
  const b = town.buildings.find((x) => x.id === id);
  if (!b || b.type === 'townhall') return { ok: false };
  const lv = levelOf(b.type, Math.max(1, b.level));
  town.coins += Math.floor((lv.cost.coins ?? 0) / 2);
  town.materials += Math.floor((lv.cost.materials ?? 0) / 2);
  town.buildings = town.buildings.filter((x) => x.id !== id);
  return { ok: true };
}

/** Buys a plot of land. */
export function buyPlot(town, plot) {
  if (!plotsForSale(town.plots).includes(plot)) return { ok: false, reason: 'Not next to your land' };
  const price = plotPrice(town.plots);
  if (!has(town, price)) return { ok: false, reason: 'Not enough coins or materials' };
  pay(town, price);
  town.plots.push(plot);
  return { ok: true };
}

// ---- the economy ------------------------------------------------------------------------

export const WORK_SHARE = 0.6; // of residents who work
export const TAX = 3; // coins per resident per hour, at 50 % happiness
export const GOODS_PRICE = 6; // coins a shop gets for one sold good

/**
 * Everything the buildings do together, for a population: capacity, jobs,
 * supply and demand, production per hour, happiness and its parts.
 */
export function economy(town, population = town.population, links = connectivity(town)) {
  const sum = { residents: 0, jobs: 0, power: 0, powerUse: 0, water: 0, waterUse: 0, materials: 0, goods: 0, sells: 0, coins: 0 };
  const serves = { leisure: 0, education: 0, health: 0, safety: 0 };
  const safety = { police: 0, fire: 0 };
  for (const b of town.buildings) {
    if (b.level < 1 || !links.connected.has(b.id)) continue;
    const lv = levelOf(b.type, b.level);
    for (const k of Object.keys(sum)) sum[k] += lv[k] ?? 0;
    const service = BUILDINGS[b.type].service;
    if (service === 'safety') safety[b.type] += lv.serves ?? 0;
    else if (service) serves[service] += lv.serves ?? 0;
  }
  const p = Math.max(population, 0);
  const power = sum.powerUse ? Math.min(1, sum.power / sum.powerUse) : 1;
  const water = sum.waterUse ? Math.min(1, sum.water / sum.waterUse) : 1;
  const workforce = p * WORK_SHARE;
  const staffing = sum.jobs ? Math.min(1, workforce / sum.jobs) : 0;
  const unemployment = workforce > 0 ? Math.max(0, 1 - sum.jobs / workforce) : 0;
  // Each service covers some residents; police and fire share "safety".
  const cover = (n) => (p > 0 ? Math.min(1, n / p) : 1);
  const coverage = {
    leisure: cover(serves.leisure),
    education: cover(serves.education),
    health: cover(serves.health),
    safety: (cover(safety.police) + cover(safety.fire)) / 2,
  };
  // Small places need fewer services: below 25 residents, education, health
  // and safety are not missed yet (nothing to build them with).
  const early = p < 25 ? 1 : p < 80 ? 0.5 : 0;
  const parts = [
    { id: 'base', name: 'A place to live', value: 45 },
    ...SERVICES.map((s) => ({ id: s.id, name: s.name, value: Math.round(s.weight * (s.id === 'leisure' ? coverage.leisure : Math.max(coverage[s.id], early))) })),
    { id: 'jobs', name: 'Jobs', value: -Math.round(30 * unemployment) },
    { id: 'power', name: 'Power', value: -Math.round(20 * (1 - power)) },
    { id: 'water', name: 'Water', value: -Math.round(20 * (1 - water)) },
  ];
  const happiness = Math.max(0, Math.min(100, parts.reduce((a, x) => a + x.value, 0)));
  // Work output: some even with few staff, less without full power.
  const output = (0.3 + 0.7 * staffing) * (0.4 + 0.6 * power);
  return {
    capacity: sum.residents,
    jobs: sum.jobs,
    workforce,
    staffing,
    unemployment,
    power: { supply: sum.power, use: sum.powerUse, share: power },
    water: { supply: sum.water, use: sum.waterUse, share: water },
    coverage,
    parts,
    happiness,
    perHour: {
      materials: sum.materials * output,
      goods: sum.goods * output,
      sells: sum.sells * output, // goods the shops can sell
      coins: sum.coins * output + p * TAX * (0.5 + happiness / 100),
    },
  };
}

/** Where the population is heading: full homes when happy, fewer when not. */
export function targetPopulation(capacity, happiness) {
  if (happiness >= 55) return capacity;
  return capacity * Math.max(0.6, 0.6 + ((happiness - 20) / 35) * 0.4);
}

/**
 * Brings the town forward to `now`: finishes builds, produces, sells, and
 * lets people move in and out. Returns what changed:
 * { coins, materials, goods, population, finished: [building ids], seconds }.
 */
export function simulate(town, now = Date.now()) {
  const start = { coins: town.coins, materials: town.materials, goods: town.goods, population: town.population };
  const finished = [];
  let t = town.last;
  const total = Math.max(0, now - t) / 1000;
  // Steps of a minute, longer for a long time away (at most ~1500 steps).
  const step = Math.max(60, total / 1500) * 1000;
  let links = connectivity(town);
  while (t < now) {
    const next = Math.min(now, t + step);
    // Builds done within this step.
    for (const b of town.buildings) {
      if (b.job && b.job.end <= next) {
        b.level = b.job.to;
        b.job = null;
        finished.push(b.id);
        if (b.level === 1) town.totals.built += 1;
        else town.totals.upgraded += 1;
        links = connectivity(town);
      }
    }
    const h = (next - t) / 3600000;
    const e = economy(town, town.population, links);
    town.materials += e.perHour.materials * h;
    town.goods += e.perHour.goods * h;
    const sold = Math.min(town.goods, e.perHour.sells * h);
    town.goods -= sold;
    town.coins += e.perHour.coins * h + sold * GOODS_PRICE;
    town.totals.coins += e.perHour.coins * h + sold * GOODS_PRICE;
    town.totals.materials += e.perHour.materials * h;
    town.totals.goods += e.perHour.goods * h;
    // People move in quickly and out slowly.
    const target = targetPopulation(e.capacity, e.happiness);
    if (town.population < target) town.population = Math.min(target, town.population + (4 + e.capacity * 0.25) * h);
    else if (town.population > target) town.population = Math.max(target, town.population - Math.max(1, town.population * 0.05) * h);
    town.happiness = e.happiness;
    t = next;
  }
  town.last = Math.max(town.last, now);
  return {
    seconds: total,
    coins: town.coins - start.coins,
    materials: town.materials - start.materials,
    goods: town.goods - start.goods,
    population: town.population - start.population,
    finished,
  };
}

// ---- goals ------------------------------------------------------------------------------

/** The first goals, in order: they teach the game. */
const INTRO = [
  { kind: 'build', type: 'house', count: 2, text: 'Build two houses next to the road' },
  { kind: 'build', type: 'workshop', count: 1, text: 'Build a workshop for materials' },
  { kind: 'build', type: 'turbine', count: 1, text: 'Build a wind turbine' },
  { kind: 'build', type: 'watertower', count: 1, text: 'Build a water tower' },
  { kind: 'build', type: 'park', count: 1, text: 'Build a park' },
  { kind: 'population', count: 25, text: 'Reach 25 residents (a village)' },
];

const count = (town, type, level = 1) => town.buildings.filter((b) => b.type === type && b.level >= level).length;

/** How far a goal is: { have, need, done }. */
export function goalProgress(town, goal) {
  let have = 0;
  if (goal.kind === 'build') have = count(town, goal.type);
  else if (goal.kind === 'upgrade') have = count(town, goal.type, goal.level);
  else if (goal.kind === 'population') have = Math.floor(town.population);
  else if (goal.kind === 'happiness') have = Math.round(town.happiness);
  else if (goal.kind === 'deliver') have = Math.floor(town[goal.resource]);
  else if (goal.kind === 'plots') have = town.plots.length - START_PLOTS.length;
  return { have: Math.min(have, goal.count), need: goal.count, done: have >= goal.count };
}

function reward(town, n, rng) {
  const scale = 1 + town.population / 40;
  return {
    coins: Math.round((80 + rng() * 60) * scale / 10) * 10,
    materials: Math.round((15 + rng() * 15) * scale / 5) * 5,
    rush: n % 3 === 2 ? 1 : 0, // every third goal gives a speed-up
  };
}

/** A new goal suited to the town (deterministic for a town and goal number). */
export function makeGoal(town, n) {
  const rng = seeded(town.seed + n * 101);
  if (n < INTRO.length) return { id: n, ...INTRO[n], reward: reward(town, n, rng) };
  const p = town.population;
  const open = Object.keys(BUILDINGS).filter((t) => t !== 'townhall' && unlocked(t, p) && BUILDINGS[t].category !== 'decor');
  const options = [];
  const pick = (list) => list[Math.floor(rng() * list.length)];
  // Build one more of something (new things first).
  const fresh = open.filter((t) => !count(town, t));
  const type = fresh.length && rng() < 0.7 ? pick(fresh) : pick(open);
  options.push({ kind: 'build', type, count: count(town, type) + 1, text: `Build ${count(town, type) ? 'another' : 'a'} ${BUILDINGS[type].name.toLowerCase()}` });
  // Upgrade something there is.
  const upgradable = town.buildings.filter((b) => b.level >= 1 && b.level < maxLevel(b.type) && b.type !== 'townhall' && !BUILDINGS[b.type].instant);
  if (upgradable.length) {
    const b = pick(upgradable);
    options.push({ kind: 'upgrade', type: b.type, level: b.level + 1, count: count(town, b.type, b.level + 1) + 1, text: `Upgrade a ${BUILDINGS[b.type].name.toLowerCase()} to level ${b.level + 1}` });
  }
  // Grow.
  const nextPop = Math.max(10, Math.ceil((p * 1.25 + 10) / 5) * 5);
  options.push({ kind: 'population', count: nextPop, text: `Reach ${nextPop} residents` });
  if (p >= 15) {
    const want = Math.min(90, Math.max(60, Math.round(town.happiness / 5) * 5 + 5));
    options.push({ kind: 'happiness', count: want, text: `Reach ${want} % happiness` });
  }
  // Deliver goods or materials (handed over when claimed).
  if (count(town, 'factory')) {
    const n2 = Math.round((20 + p * 0.4) / 5) * 5;
    options.push({ kind: 'deliver', resource: 'goods', count: n2, text: `Deliver ${n2} goods` });
  }
  const m = Math.round((30 + p * 0.6) / 5) * 5;
  options.push({ kind: 'deliver', resource: 'materials', count: m, text: `Deliver ${m} materials` });
  if (plotsForSale(town.plots).length) options.push({ kind: 'plots', count: town.plots.length - START_PLOTS.length + 1, text: 'Buy a plot of land' });
  // Not the same as an active goal.
  const active = town.goals.active.map((g) => `${g.kind}:${g.type ?? g.resource ?? ''}`);
  const choices = options.filter((g) => !active.includes(`${g.kind}:${g.type ?? g.resource ?? ''}`));
  const goal = pick(choices.length ? choices : options);
  const r = reward(town, n, rng);
  if (goal.kind === 'deliver') r.coins += goal.count * (goal.resource === 'goods' ? GOODS_PRICE * 2 : 3);
  return { id: n, ...goal, reward: r };
}

/** Keeps three goals open (only the intro goals one at a time). */
export function fillGoals(town) {
  const want = town.goals.next < INTRO.length ? 1 : 3;
  while (town.goals.active.length < want) {
    town.goals.active.push(makeGoal(town, town.goals.next));
    town.goals.next += 1;
    if (town.goals.next === INTRO.length) break; // intro done: the next fill brings three
  }
}

/** Claims a finished goal: its reward (and for deliveries, the goods go). */
export function claimGoal(town, id) {
  const goal = town.goals.active.find((g) => g.id === id);
  if (!goal || !goalProgress(town, goal).done) return { ok: false };
  if (goal.kind === 'deliver') town[goal.resource] -= goal.count;
  town.coins += goal.reward.coins;
  town.materials += goal.reward.materials;
  town.rush += goal.reward.rush;
  town.goals.active = town.goals.active.filter((g) => g !== goal);
  town.goals.done += 1;
  fillGoals(town);
  return { ok: true, reward: goal.reward };
}

// ---- saving ------------------------------------------------------------------------------

const num = (v, fallback, lo = 0, hi = Infinity) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : fallback);
const tile = (v) => Number.isInteger(v) && v >= 0 && v < MAP * MAP;

/** A clean town from storage, or null if it is not one. */
export function normalizeTown(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.buildings) || Number(raw.version) > SAVE_VERSION) return null;
  const t = newTown(num(raw.created, now), Math.round(num(raw.seed, 1)));
  t.last = Math.min(num(raw.last, now), now + 60000);
  for (const k of ['coins', 'materials', 'goods', 'population']) t[k] = num(raw[k], 0);
  t.rush = Math.round(num(raw.rush, 0, 0, 999));
  t.happiness = num(raw.happiness, 50, 0, 100);
  if (Array.isArray(raw.plots)) t.plots = [...new Set([...START_PLOTS, ...raw.plots.filter((p) => Number.isInteger(p) && p >= 0 && p < PLOTS * PLOTS)])];
  if (Array.isArray(raw.roads)) t.roads = [...new Set(raw.roads.filter(tile))];
  if (Array.isArray(raw.cleared)) t.cleared = [...new Set(raw.cleared.filter(tile))];
  const ids = new Set();
  const used = new Set(t.roads);
  t.buildings = [];
  for (const b of raw.buildings) {
    if (!b || !BUILDINGS[b.type] || ids.has(b.id) || !Number.isInteger(b.id)) continue;
    const rot = [0, 1, 2, 3].includes(b.rot) ? b.rot : 0;
    const [w, d] = footprint(b.type, rot);
    const x = Math.round(num(b.x, -1, -1, MAP));
    const z = Math.round(num(b.z, -1, -1, MAP));
    if (x < 0 || z < 0 || x + w > MAP || z + d > MAP) continue;
    const clean = { id: b.id, type: b.type, x, z, w, d, rot, level: Math.round(num(b.level, 0, 0, maxLevel(b.type))), job: null };
    if (tilesOf(clean).some((i) => used.has(i))) continue;
    if (b.job && Number.isFinite(b.job.end) && b.job.to === clean.level + 1) clean.job = { to: b.job.to, start: num(b.job.start, now), end: b.job.end };
    if (clean.level === 0 && !clean.job) continue; // a building site with nothing going on
    tilesOf(clean).forEach((i) => used.add(i));
    ids.add(b.id);
    t.buildings.push(clean);
  }
  if (!t.buildings.some((b) => b.type === 'townhall')) return null;
  t.nextId = Math.max(num(raw.nextId, 2), ...t.buildings.map((b) => b.id + 1));
  if (raw.goals && Array.isArray(raw.goals.active)) {
    t.goals = { active: raw.goals.active.filter((g) => g && typeof g.text === 'string' && g.reward).slice(0, 3), done: Math.round(num(raw.goals.done, 0)), next: Math.round(num(raw.goals.next, 0)) };
  }
  if (raw.totals) for (const k of Object.keys(t.totals)) t.totals[k] = num(raw.totals[k], 0);
  return t;
}
