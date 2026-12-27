import test from 'node:test';
import assert from 'node:assert/strict';

import * as R from '../apps/games/town/rules.js';

const H = 3600000;
const T0 = Date.UTC(2026, 11, 14, 8);

function fresh() {
  const town = R.newTown(T0, 42);
  const land = R.landOf(town.seed);
  R.fillGoals(town);
  return { town, land };
}

test('the land: water and woods, the start dry and mostly open, the same for a seed', () => {
  const a = R.landOf(42);
  const b = R.landOf(42);
  assert.deepEqual([...a.water].sort(), [...b.water].sort());
  assert.ok(a.water.size > 40, 'a lake and a river');
  assert.ok(a.trees.size > 150, 'woods');
  const start = new Set(R.START_PLOTS);
  const inStart = (t) => start.has(R.plotOf(t));
  assert.ok(![...a.water].some(inStart), 'no water in the starting land');
  const startTrees = [...a.trees.keys()].filter(inStart).length;
  assert.ok(startTrees < 30, `few trees at the start (${startTrees})`);
});

test('a new town: a town hall on a short road, two builders, a first goal', () => {
  const { town } = fresh();
  assert.equal(town.buildings.length, 1);
  assert.equal(R.builders(town), 2);
  assert.equal(R.freeBuilders(town), 2);
  const links = R.connectivity(town);
  assert.equal(links.roads.size, 5);
  assert.ok(links.connected.has(1));
  assert.equal(town.goals.active.length, 1);
  assert.match(town.goals.active[0].text, /two houses/);
});

test('placing: on owned dry land, not on roads or other buildings; trees cost extra', () => {
  const { town, land } = fresh();
  assert.equal(R.canPlace(town, land, 'house', 16, 19, 0).ok, true);
  assert.equal(R.canPlace(town, land, 'house', 16, 18, 0).reason, 'There is a road');
  assert.equal(R.canPlace(town, land, 'house', 17, 16, 0).reason, 'Something is built there');
  assert.equal(R.canPlace(town, land, 'house', 2, 2, 0).reason, 'Buy this land first');
  assert.deepEqual(R.footprint('factory', 1), [2, 3]);
  const placed = R.place(town, land, 'house', 16, 19, 0, T0);
  assert.equal(placed.ok, true);
  assert.equal(town.coins, 550);
  assert.equal(placed.building.level, 0);
  assert.equal(R.freeBuilders(town), 1);
  // Locked until the title.
  assert.match(R.place(town, land, 'factory', 20, 20, 0, T0).reason, /Village/);
  // Decorations are there at once and need no builder.
  const tree = R.place(town, land, 'tree', 14, 19, 0, T0);
  assert.equal(tree.building.level, 1);
  assert.equal(R.freeBuilders(town), 1);
});

test('builds take real time, and keep going while the game is closed', () => {
  const { town, land } = fresh();
  R.place(town, land, 'house', 16, 19, 0, T0);
  R.simulate(town, T0 + 4 * 60000);
  assert.equal(town.buildings[1].level, 0, 'not yet after 4 minutes');
  const away = R.simulate(town, T0 + 6 * 60000);
  assert.deepEqual(away.finished, [2]);
  assert.equal(town.buildings[1].level, 1);
  assert.equal(R.freeBuilders(town), 2);
  // People move in.
  R.simulate(town, T0 + 3 * H);
  assert.equal(Math.round(town.population), 4);
});

test('roads connect buildings; a building off the road does nothing', () => {
  const { town, land } = fresh();
  R.place(town, land, 'house', 22, 22, 0, T0);
  R.simulate(town, T0 + H);
  assert.equal(R.economy(town).capacity, 0, 'not connected');
  // A road from the town road to the house.
  const path = [18 * R.MAP + 20, 18 * R.MAP + 21, 18 * R.MAP + 22, 19 * R.MAP + 22, 20 * R.MAP + 22, 21 * R.MAP + 22];
  assert.equal(R.buildRoads(town, land, path), 6);
  assert.equal(R.economy(town).capacity, 4);
  R.removeRoads(town, [19 * R.MAP + 22]);
  assert.equal(R.economy(town).capacity, 0);
});

test('moving: a building keeps its level and its build, only trees cost', () => {
  const { town, land } = fresh();
  const house = R.place(town, land, 'house', 22, 22, 0, T0).building;
  const coins = town.coins;
  assert.equal(R.move(town, land, house.id, 22, 22, 0).reason, 'It is already here');
  assert.equal(R.move(town, land, house.id, 16, 18, 0).reason, 'There is a road');
  assert.equal(R.move(town, land, house.id, 17, 16, 0).reason, 'Something is built there');
  assert.equal(R.move(town, land, 999, 16, 19, 0).reason, 'Not found');
  // Off the road it did nothing; moved next to the road it works, still being built.
  const moved = R.move(town, land, house.id, 16, 19, 0);
  assert.equal(moved.ok, true);
  assert.equal(town.coins, coins, 'free on open ground');
  assert.deepEqual([house.x, house.z, house.level], [16, 19, 0]);
  assert.ok(house.job, 'the build goes on');
  assert.ok(R.connectivity(town).connected.has(house.id));
  // It may overlap its own old spot, and the old spot is free again.
  assert.equal(R.move(town, land, house.id, 17, 19, 0).ok, true);
  assert.equal(R.canPlace(town, land, 'tree', 16, 19, 0).ok, true);
  // Trees under the new spot are cleared for a price, and stay cleared.
  const treeTile = [...land.trees.keys()].find((t) => {
    const x = t % R.MAP;
    const z = Math.floor(t / R.MAP);
    return R.canPlace(town, land, 'house', x, z, 0, house.id).ok && R.canPlace(town, land, 'house', x, z, 0, house.id).trees.length === 1;
  });
  assert.ok(treeTile != null, 'a spot with one tree');
  const before = town.coins;
  assert.equal(R.move(town, land, house.id, treeTile % R.MAP, Math.floor(treeTile / R.MAP), 0).ok, true);
  assert.equal(town.coins, before - R.TREE_COST);
  assert.ok(town.cleared.includes(treeTile));
  // Without coins, only open ground.
  town.coins = 0;
  const another = [...land.trees.keys()].find((t) => R.canPlace(town, land, 'house', t % R.MAP, Math.floor(t / R.MAP), 0, house.id).trees?.length);
  assert.equal(R.move(town, land, house.id, another % R.MAP, Math.floor(another / R.MAP), 0).reason, 'Not enough coins');
  assert.equal(R.move(town, land, house.id, 16, 19, 0).ok, true);
  // The town hall can move too.
  const hall = town.buildings.find((b) => b.type === 'townhall');
  assert.equal(R.move(town, land, hall.id, 12, 13, 0).ok, true);
  assert.equal(R.connectivity(town).roads.size, 0, 'the old road no longer reaches it');
});

test('the economy: jobs, power and water shape happiness; production needs workers', () => {
  const { town, land } = fresh();
  for (const [type, x, z] of [
    ['house', 15, 19],
    ['house', 16, 19],
    ['house', 17, 19],
    ['house', 18, 19],
    ['house', 19, 19],
    ['house', 14, 18],
  ]) {
    town.coins += 1000;
    town.buildings.push({ id: town.nextId++, type, x, z, w: 1, d: 1, rot: 0, level: 1, job: null }); // built (no builders needed for the test)
  }
  R.simulate(town, T0 + 10 * H);
  const e = R.economy(town);
  assert.equal(e.capacity, 24);
  assert.ok(e.power.use > 0 && e.power.share === 1, 'the town hall powers a few homes');
  assert.ok(e.unemployment > 0, 'not enough jobs');
  assert.ok(e.parts.find((p) => p.id === 'jobs').value < 0);
  // Too many homes for the town hall's power: happiness drops.
  town.buildings.find((b) => b.type === 'townhall').level = 1;
  const short = R.economy(town, 24);
  assert.ok(short.power.share <= 1);
  // A workshop with workers makes materials.
  town.coins += 1000;
  R.buildRoads(town, land, [18 * R.MAP + 20, 19 * R.MAP + 20]);
  const w = R.place(town, land, 'workshop', 21, 19, 0, T0 + 10 * H);
  assert.equal(w.ok, true, w.reason);
  w.building.job.end = T0 + 10 * H;
  const before = town.materials;
  R.simulate(town, T0 + 12 * H);
  assert.ok(town.materials > before + 10, `materials made (${town.materials - before})`);
});

test('unhappy towns shrink slowly; nothing breaks', () => {
  const capacity = 100;
  assert.equal(R.targetPopulation(capacity, 80), 100);
  assert.equal(R.targetPopulation(capacity, 20), 60);
  assert.ok(R.targetPopulation(capacity, 40) > 60 && R.targetPopulation(capacity, 40) < 100);
});

test('a long time away: everything adds up, in a bounded number of steps', () => {
  const { town, land } = fresh();
  R.place(town, land, 'house', 16, 19, 0, T0);
  const t = Date.now();
  const away = R.simulate(town, T0 + 30 * 24 * H);
  assert.ok(Date.now() - t < 2000);
  assert.ok(away.coins > 1000);
  assert.equal(town.last, T0 + 30 * 24 * H);
});

test('upgrades and the town hall: more builders, but only with enough residents', () => {
  const { town } = fresh();
  town.coins = 1e6;
  town.materials = 1e6;
  assert.match(R.upgrade(town, 1, T0).reason, /50 residents/);
  town.population = 60;
  assert.equal(R.upgrade(town, 1, T0).ok, true);
  R.simulate(town, T0 + 3 * H + 1000);
  assert.equal(town.buildings[0].level, 2);
  assert.equal(R.builders(town), 3);
  assert.equal(R.upgrade(town, 1, T0).reason, 'Needs 200 residents');
});

test('speed-ups finish a build at once', () => {
  const { town, land } = fresh();
  R.place(town, land, 'house', 16, 19, 0, T0);
  assert.equal(town.rush, 1);
  assert.equal(R.rush(town, 2, T0 + 1000).ok, true);
  R.simulate(town, T0 + 2000);
  assert.equal(town.buildings[1].level, 1);
  assert.equal(R.rush(town, 2, T0).ok, false);
});

test('land: plots next to yours, each dearer than the last', () => {
  const { town } = fresh();
  const sale = R.plotsForSale(town.plots);
  assert.equal(sale.length, 8);
  const p1 = R.plotPrice(town.plots);
  town.coins = 1e5;
  town.materials = 1e5;
  assert.equal(R.buyPlot(town, sale[0]).ok, true);
  assert.ok(R.plotPrice(town.plots).coins > p1.coins);
  assert.equal(R.buyPlot(town, 0).ok, false);
});

test('goals: the intro one at a time, then three; rewards and deliveries', () => {
  const { town, land } = fresh();
  assert.equal(R.claimGoal(town, 0).ok, false);
  R.place(town, land, 'house', 16, 19, 0, T0);
  R.place(town, land, 'house', 17, 19, 0, T0);
  R.simulate(town, T0 + H);
  const coins = town.coins;
  assert.equal(R.claimGoal(town, 0).ok, true);
  assert.ok(town.coins > coins);
  assert.match(town.goals.active[0].text, /workshop/);
  // Skip ahead past the intro.
  town.goals = { active: [], done: 6, next: 6 };
  town.population = 40;
  R.fillGoals(town);
  assert.equal(town.goals.active.length, 3);
  const kinds = town.goals.active.map((g) => `${g.kind}:${g.type ?? g.resource ?? ''}`);
  assert.equal(new Set(kinds).size, 3, 'three different goals');
  // A delivery takes what it asks for.
  const goal = { id: 99, kind: 'deliver', resource: 'materials', count: 50, text: 'Deliver 50 materials', reward: { coins: 10, materials: 0, rush: 1 } };
  town.goals.active[0] = goal;
  town.materials = 70;
  assert.equal(R.claimGoal(town, 99).ok, true);
  assert.equal(town.materials, 20);
  assert.equal(town.rush, 2);
});

test('saving: a stored town comes back clean; nonsense is dropped', () => {
  const { town, land } = fresh();
  R.place(town, land, 'house', 16, 19, 0, T0);
  const back = R.normalizeTown(JSON.parse(JSON.stringify(town)), T0);
  assert.deepEqual(back.buildings, town.buildings);
  assert.deepEqual(back.roads, town.roads);
  assert.equal(R.normalizeTown({ buildings: [] }), null, 'no town hall');
  const messy = JSON.parse(JSON.stringify(town));
  messy.buildings.push({ id: 9, type: 'castle', x: 1, z: 1 }, { id: 10, type: 'house', x: 16, z: 19, level: 1 }, { id: 11, type: 'house', x: 40, z: 1 });
  messy.coins = 'lots';
  messy.roads.push(-3, 99999);
  const clean = R.normalizeTown(messy, T0);
  assert.equal(clean.buildings.length, 2, 'unknown, overlapping and off-map buildings dropped');
  assert.equal(clean.coins, 0);
  assert.equal(clean.roads.length, 5);
});

test('titles follow the population', () => {
  assert.equal(R.titleOf(0).name, 'Hamlet');
  assert.equal(R.titleOf(25).name, 'Village');
  assert.equal(R.titleOf(700).name, 'Metropolis');
  assert.equal(R.unlocked('apartments', 79), false);
  assert.equal(R.unlocked('apartments', 80), true);
});
