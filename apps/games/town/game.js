// Pocket Town: a small modern town that grows in real time. Lay roads from
// the town hall, place homes, workplaces, power, water and services; each
// build takes real minutes or hours, and the town keeps working while the
// game is closed. Goals give rewards, land can be bought to grow.
//
// Rules: rules.js (tested in Node). The 3D view: scene.js and models.js.
// This file: the screen around it (bars, panels, placing, roads, land) and
// saving (collection "plays", id "town-save").

import * as THREE from '../lib/three/three.module.min.js';
import { h, icon, mount as mountNodes, ICONS as CORE_ICONS } from '../../../core/dom.js';
import {
  BUILDINGS,
  CATEGORIES,
  MAP,
  PLOT,
  PLOTS,
  ROAD_COST,
  SAVE_ID,
  TITLES,
  TREE_COST,
  GOODS_PRICE,
  affordable,
  buildRoads,
  builders,
  canPlace,
  canRoad,
  claimGoal,
  connectivity,
  demolish,
  economy,
  edgeTiles,
  fillGoals,
  footprint,
  freeBuilders,
  goalProgress,
  landOf,
  levelOf,
  maxLevel,
  move,
  moveCost,
  newTown,
  normalizeTown,
  occupancy,
  place,
  placeCost,
  plotOf,
  plotPrice,
  plotsForSale,
  removeRoads,
  rush,
  simulate,
  titleIndex,
  titleOf,
  unlocked,
  upgrade,
  buyPlot,
} from './rules.js';
import { createView } from './scene.js';
import { buildingParts, joinGeometries, townMaterials } from './models.js';
import { summary } from './summary.js';

export { summary };

const I = {
  back: 'M15 18l-6-6 6-6',
  coins: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM14.8 9.2c-.4-.9-1.5-1.4-2.8-1.4-1.6 0-2.8.8-2.8 2s1.2 1.7 2.8 2.1 2.8.9 2.8 2.1-1.2 2-2.8 2-2.5-.6-2.9-1.5M12 6.3v1.5M12 16.2v1.5',
  materials: 'M3 6h8v5H3zM13 6h8v5h-8zM8 13h8v5H8zM3 13h3v5H3zM18 13h3v5h-3z',
  goods: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M17 11a2.5 2.5 0 1 0 0-5M21 20c0-2.6-1.6-4.8-4-5.6',
  happy: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 14.5c1.8 2 5.2 2 7 0M9 9.5h.01M15 9.5h.01',
  sad: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 16c1.8-2 5.2-2 7 0M9 9.5h.01M15 9.5h.01',
  builder: 'M14.5 4.5l5 5M13 6l5 5-2.2 2.2-5-5zM10.8 8.2L4 15l2.4 2.4 6.8-6.8',
  goals: 'M5 21V4M5 4h11l-2 4 2 4H5',
  town: 'M4 20V10M10 20V4M16 20v-8M21 20H3',
  build: 'M3 11l9-7 9 7M5 10v10h14V10M12 12v6M9 15h6',
  road: 'M8 3L5 21M16 3l3 18M12 4v3M12 10v3M12 16v4',
  land: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  rotate: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  check: 'M5 12l5 5 9-10',
  close: 'M6 6l12 12M18 6L6 18',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  power: 'M13 2L4 14h7l-1 8 9-12h-7z',
  water: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  move: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  erase: 'M20 20H8.5L4 15.5a1.4 1.4 0 0 1 0-2L13.5 4a1.4 1.4 0 0 1 2 0L20 8.5a1.4 1.4 0 0 1 0 2L11 19.5',
  star: CORE_ICONS.star,
  noroad: 'M6 4l-3 16M18 4l3 16M4 4l16 16',
  focus: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
};

const fmt = (n) => {
  const v = Math.floor(n);
  if (Math.abs(v) >= 100000) return `${Math.round(v / 1000)}k`;
  if (Math.abs(v) >= 10000) return `${(v / 1000).toFixed(1)}k`;
  return String(v);
};
/** "3 h 20 min", "12 min", "40 s". */
function duration(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m} min`;
  const hh = Math.floor(m / 60);
  return m % 60 ? `${hh} h ${m % 60} min` : `${hh} h`;
}
/** "12m", "3h 5m" for the little timers. */
function short(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
const AWAY_SUMMARY_AFTER = 10 * 60 * 1000;

/** What a level of a building does, in a few words. */
function effects(type, level) {
  const lv = levelOf(type, level);
  const out = [];
  if (lv.residents) out.push(`${lv.residents} residents`);
  if (lv.materials) out.push(`${lv.materials} materials/h`);
  if (lv.goods) out.push(`${lv.goods} goods/h`);
  if (lv.sells) out.push(`sells ${lv.sells} goods/h`);
  if (lv.coins && type !== 'townhall') out.push(`${lv.coins} coins/h`);
  if (lv.power) out.push(`${lv.power} power`);
  if (lv.water) out.push(`${lv.water} water`);
  if (lv.serves) out.push(`serves ${lv.serves}`);
  if (lv.jobs) out.push(`${lv.jobs} jobs`);
  return out;
}

export function mount({ root, store, leave }) {
  // ---- page -------------------------------------------------------------------
  const canvasHost = h('div', { class: 'tw-canvas' });
  const labels = h('div', { class: 'tw-labels' });
  const top = h('div', { class: 'tw-top' });
  const bottom = h('div', { class: 'tw-bottom' });
  const toasts = h('div', { class: 'tw-toasts', 'aria-live': 'polite' });
  const overlay = h('div', { class: 'tw-overlay', hidden: true });
  const frame = h('div', { class: 'tw-root' }, canvasHost, labels, top, bottom, toasts, overlay);
  mountNodes(root, frame);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    mountNodes(root, h('div', { class: 'tw-root tw-root--message' }, h('p', null, 'This browser cannot show 3D graphics (WebGL is turned off or not supported).'), h('button', { class: 'tw-btn', type: 'button', onclick: () => leave() }, '‹ Games')));
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  canvasHost.append(renderer.domElement);

  // ---- the town ------------------------------------------------------------------
  const now0 = Date.now();
  let town = normalizeTown(store.get('plays', SAVE_ID), now0);
  const isNew = !town;
  if (!town) town = newTown(now0);
  const land = landOf(town.seed);
  const awayFor = now0 - town.last;
  const away = simulate(town, now0);
  fillGoals(town);
  let links = connectivity(town);
  let econ = economy(town, town.population, links);

  const view = createView(renderer, { land, seed: town.seed });
  const hall = town.buildings.find((b) => b.type === 'townhall');
  view.focus(hall.x + 1.5, hall.z + 2.5);
  view.setTown(town);

  const size = { width: 1, height: 1 };
  function resize() {
    const r = canvasHost.getBoundingClientRect();
    if (!r.width || !r.height) return;
    size.width = r.width;
    size.height = r.height;
    renderer.setSize(r.width, r.height, false);
    view.resize(r.width, r.height);
  }
  const resizer = new ResizeObserver(resize);
  resizer.observe(canvasHost);
  resize();

  // ---- saving ---------------------------------------------------------------------
  let dirty = false;
  function save() {
    dirty = false;
    store.put('plays', structuredClone({ id: SAVE_ID, game: 'town', ...town }));
  }
  if (isNew || away.finished.length || awayFor > 60000) save();

  /** After any change: links, economy, the view and the bars. */
  function changed({ redraw = true } = {}) {
    links = connectivity(town);
    econ = economy(town, town.population, links);
    if (redraw) view.setTown(visibleTown());
    drawTop();
    save();
  }

  // ---- top bar --------------------------------------------------------------------
  const chip = (kind, path, label, onclick) => {
    const value = h('span', { class: 'tw-chip__value' });
    const el = h('button', { class: `tw-chip tw-chip--${kind}`, type: 'button', 'aria-label': label, onclick }, icon(path, 18), value);
    el.valueEl = value;
    return el;
  };
  const chips = {
    coins: chip('coins', I.coins, 'Coins', () => openTown()),
    materials: chip('materials', I.materials, 'Materials', () => openTown()),
    goods: chip('goods', I.goods, 'Goods', () => openTown()),
    people: chip('people', I.people, 'Residents', () => openTown()),
    builders: chip('builders', I.builder, 'Builders', () => openBuilders()),
  };
  const warn = h('button', { class: 'tw-chip tw-chip--warn', type: 'button', hidden: true, onclick: () => openTown() });
  const goalsBadge = h('span', { class: 'tw-badge', hidden: true });
  const titleName = h('span', { class: 'tw-title__name' });
  const titleSub = h('span', { class: 'tw-title__sub' });
  mountNodes(
    top,
    h(
      'div',
      { class: 'tw-row' },
      h('button', { class: 'tw-btn tw-btn--icon', type: 'button', 'aria-label': 'Back to the games', onclick: () => leave() }, icon(I.back)),
      h('div', { class: 'tw-title' }, titleName, titleSub),
      h('button', { class: 'tw-btn', type: 'button', onclick: () => openGoals() }, icon(I.goals, 18), 'Goals', goalsBadge),
      h('button', { class: 'tw-btn tw-btn--icon', type: 'button', 'aria-label': 'Your town', onclick: () => openTown() }, icon(I.town)),
    ),
    h('div', { class: 'tw-row tw-row--res' }, chips.coins, chips.materials, chips.goods, chips.people, chips.builders, warn),
  );
  const shown = {};
  function drawTop() {
    const people = Math.floor(town.population);
    const values = {
      coins: fmt(town.coins),
      materials: fmt(town.materials),
      goods: fmt(town.goods),
      people: `${people}`,
      builders: `${freeBuilders(town)}/${builders(town)}`,
    };
    for (const [k, v] of Object.entries(values)) {
      if (shown[k] === v) continue;
      chips[k].valueEl.textContent = v;
      shown[k] = v;
    }
    chips.people.setAttribute('aria-label', `${people} residents, ${Math.round(econ.happiness)} % happy`);
    chips.builders.setAttribute('aria-label', `${freeBuilders(town)} of ${builders(town)} builders free`);
    const title = titleOf(people).name;
    if (shown.title !== title) titleName.textContent = shown.title = title;
    const sub = people ? `${people} ${people === 1 ? 'resident' : 'residents'}, ${Math.round(econ.happiness)} % happy` : 'No residents yet';
    if (shown.sub !== sub) titleSub.textContent = shown.sub = sub;
    const ready = town.goals.active.filter((g) => goalProgress(town, g).done).length;
    goalsBadge.hidden = !ready;
    goalsBadge.textContent = String(ready);
    const problem = econ.power.share < 1 ? 'Not enough power' : econ.water.share < 1 ? 'Not enough water' : econ.unemployment > 0.25 ? 'Too few jobs' : '';
    warn.hidden = !problem;
    if (problem && warn.textContent !== problem) mountNodes(warn, icon(econ.power.share < 1 ? I.power : econ.water.share < 1 ? I.water : I.people, 16), problem);
  }
  function bump(kind) {
    const el = chips[kind];
    el.classList.remove('is-bump');
    void el.offsetWidth;
    el.classList.add('is-bump');
  }

  function toast(text) {
    const t = h('div', { class: 'tw-toast' }, text);
    toasts.append(t);
    setTimeout(() => t.remove(), 2700);
  }

  // ---- bottom: tools and modes ----------------------------------------------------------
  let mode = 'view'; // 'view' | 'place' | 'road' | 'land'
  let placing = null; // { type, x, z, rot, moving (the id of a building being moved) }
  // While a building is being moved, the view leaves it out: the ghost shows it.
  const visibleTown = () => (placing?.moving ? { ...town, buildings: town.buildings.filter((b) => b.id !== placing.moving) } : town);
  let roadErase = false;
  let paintPath = [];

  function drawBottom() {
    if (mode === 'view') {
      mountNodes(
        bottom,
        h(
          'div',
          { class: 'tw-tools' },
          h('button', { class: 'tw-tool', type: 'button', onclick: () => startRoads() }, icon(I.road, 24), 'Roads'),
          h('button', { class: 'tw-tool tw-tool--main', type: 'button', onclick: () => openBuild() }, icon(I.build, 26), 'Build'),
          h('button', { class: 'tw-tool', type: 'button', onclick: () => startLand() }, icon(I.land, 24), 'Land'),
        ),
      );
    } else if (mode === 'place') drawPlaceBar();
    else if (mode === 'road') drawRoadBar();
    else if (mode === 'land') {
      const price = plotPrice(town.plots);
      mountNodes(
        bottom,
        h(
          'div',
          { class: 'tw-bar' },
          h('p', { class: 'tw-bar__text' }, h('strong', null, 'Tap a yellow plot to buy it.'), ` Next plot: ${fmt(price.coins)} coins and ${fmt(price.materials)} materials.`),
          h('div', { class: 'tw-bar__buttons' }, h('button', { class: 'tw-btn tw-btn--primary', type: 'button', onclick: () => endMode() }, icon(I.check, 18), 'Done')),
        ),
      );
    }
  }

  function endMode() {
    const wasMoving = placing?.moving;
    mode = 'view';
    placing = null;
    if (wasMoving) view.setTown(town);
    paintPath = [];
    view.setGhost(null);
    view.setMarks([]);
    drawBottom();
  }

  // ---- placing a building ----
  function startPlacing(type) {
    const [w, d] = footprint(type, 0);
    // Start near the middle of the view, next to a connected road if possible.
    const cx = Math.floor(view.cam.x);
    const cz = Math.floor(view.cam.z);
    let best = null;
    for (let r = 0; r < 14 && !best; r += 1) {
      for (let dz = -r; dz <= r && !best; dz += 1) {
        for (let dx = -r; dx <= r && !best; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          for (const rot of w === d ? [0] : [0, 1]) {
            const [fw, fd] = footprint(type, rot);
            const x = cx + dx - Math.floor(fw / 2);
            const z = cz + dz - Math.floor(fd / 2);
            if (canPlace(town, land, type, x, z, rot).ok && touchesRoad({ x, z, w: fw, d: fd })) {
              best = { x, z, rot };
              break;
            }
          }
        }
      }
    }
    placing = { type, ...(best ?? { x: cx - Math.floor(w / 2), z: cz - Math.floor(d / 2), rot: 0 }) };
    mode = 'place';
    if (best) view.focus(best.x + w / 2, best.z + d / 2);
    updateGhost();
  }
  const touchesRoad = (b) => [...edgeTiles(b)].some((t) => links.roads.has(t));

  // ---- moving a building: the same ghost, for one that is already there ----
  function startMove(id) {
    const b = town.buildings.find((x) => x.id === id);
    if (!b) return;
    closePanel();
    placing = { type: b.type, x: b.x, z: b.z, rot: b.rot, moving: b.id, level: Math.max(1, b.level) };
    mode = 'place';
    view.setTown(visibleTown());
    updateGhost();
  }

  function placeCheck() {
    const [w, d] = footprint(placing.type, placing.rot);
    if (placing.moving) {
      const b = town.buildings.find((x) => x.id === placing.moving);
      const spot = canPlace(town, land, placing.type, placing.x, placing.z, placing.rot, placing.moving);
      const cost = moveCost(spot.trees?.length ?? 0);
      const same = b && b.x === placing.x && b.z === placing.z && b.rot === placing.rot;
      let reason = spot.ok ? '' : spot.reason;
      if (!reason && !affordable(town, cost)) reason = 'Not enough coins';
      // The town hall starts the road network, so any road next to it counts.
      const road = BUILDINGS[placing.type].instant || [...edgeTiles({ x: placing.x, z: placing.z, w, d })].some((t) => (placing.type === 'townhall' ? town.roads.includes(t) : links.roads.has(t)));
      return { ok: !reason && !same, same, reason, cost, road, w, d, trees: spot.trees?.length ?? 0 };
    }
    const spot = canPlace(town, land, placing.type, placing.x, placing.z, placing.rot);
    const cost = placeCost(placing.type, spot.trees?.length ?? 0);
    const instant = BUILDINGS[placing.type].instant;
    let reason = spot.ok ? '' : spot.reason;
    if (!reason && !affordable(town, cost)) reason = 'Not enough coins or materials';
    if (!reason && !instant && freeBuilders(town) < 1) reason = 'All builders are busy';
    const road = instant || touchesRoad({ x: placing.x, z: placing.z, w, d });
    return { ok: !reason, reason, cost, road, w, d, trees: spot.trees?.length ?? 0 };
  }

  function updateGhost() {
    const c = placeCheck();
    view.setGhost({ type: placing.type, x: placing.x, z: placing.z, w: c.w, d: c.d, rot: placing.rot, ok: c.ok || c.same, level: placing.level, id: placing.moving });
    drawPlaceBar(c);
  }

  function drawPlaceBar(c = placeCheck()) {
    const k = BUILDINGS[placing.type];
    const square = k.size[0] === k.size[1];
    if (placing.moving) {
      const note = c.same ? 'This is where it stands now.' : c.reason ? c.reason : !c.road ? 'Not next to a road here: it will only work once a road reaches it.' : c.trees ? `Clears ${c.trees} ${c.trees === 1 ? 'tree' : 'trees'}.` : 'Moving is free.';
      return mountNodes(
        bottom,
        h(
          'div',
          { class: 'tw-bar' },
          h('p', { class: 'tw-bar__text' }, h('strong', null, `Moving the ${k.name.toLowerCase()}`), ' · drag it or tap where it should go'),
          c.trees ? costLine(c.cost) : null,
          h('p', { class: `tw-bar__note${c.reason || (!c.same && !c.road) ? ' is-bad' : ''}` }, note),
          h(
            'div',
            { class: 'tw-bar__buttons' },
            h('button', { class: 'tw-btn', type: 'button', onclick: () => endMode() }, icon(I.close, 18), 'Cancel'),
            !square && h('button', { class: 'tw-btn', type: 'button', onclick: () => turnGhost() }, icon(I.rotate, 18), 'Turn'),
            h('button', { class: 'tw-btn tw-btn--primary', type: 'button', disabled: !c.ok, onclick: () => confirmPlace() }, icon(I.check, 18), 'Move here'),
          ),
        ),
      );
    }
    const note = !c.ok ? c.reason : !c.road ? 'Not next to a road yet: it will only work once a road reaches it.' : `${k.instant ? 'Ready at once' : `Takes ${duration(k.levels[0].time * 1000)}`}${c.trees ? `, clears ${c.trees} ${c.trees === 1 ? 'tree' : 'trees'}` : ''}.`;
    mountNodes(
      bottom,
      h(
        'div',
        { class: 'tw-bar' },
        h('p', { class: 'tw-bar__text' }, h('strong', null, k.name), ' · drag it or tap where it should go'),
        costLine(c.cost),
        h('p', { class: `tw-bar__note${!c.ok || !c.road ? ' is-bad' : ''}` }, note),
        h(
          'div',
          { class: 'tw-bar__buttons' },
          h('button', { class: 'tw-btn', type: 'button', onclick: () => endMode() }, icon(I.close, 18), 'Cancel'),
          !square && h('button', { class: 'tw-btn', type: 'button', onclick: () => turnGhost() }, icon(I.rotate, 18), 'Turn'),
          h('button', { class: 'tw-btn tw-btn--primary', type: 'button', disabled: !c.ok, onclick: () => confirmPlace() }, icon(I.check, 18), 'Build here'),
        ),
      ),
    );
  }

  function turnGhost() {
    const k = BUILDINGS[placing.type];
    if (k.size[0] === k.size[1]) return;
    // Turn about the middle of the footprint.
    const [w, d] = footprint(placing.type, placing.rot);
    const cx = placing.x + w / 2;
    const cz = placing.z + d / 2;
    placing.rot = (placing.rot + 1) % 2;
    const [w2, d2] = footprint(placing.type, placing.rot);
    placing.x = Math.round(cx - w2 / 2);
    placing.z = Math.round(cz - d2 / 2);
    updateGhost();
  }

  function moveGhostTo(tile, offset = null) {
    const [w, d] = footprint(placing.type, placing.rot);
    const tx = tile % MAP;
    const tz = Math.floor(tile / MAP);
    const x = Math.max(0, Math.min(MAP - w, tx - (offset ? offset.x : Math.floor(w / 2))));
    const z = Math.max(0, Math.min(MAP - d, tz - (offset ? offset.z : Math.floor(d / 2))));
    if (x === placing.x && z === placing.z) return;
    placing.x = x;
    placing.z = z;
    updateGhost();
  }

  function confirmPlace() {
    const k = BUILDINGS[placing.type];
    if (placing.moving) {
      const r = move(town, land, placing.moving, placing.x, placing.z, placing.rot);
      if (!r.ok) return toast(r.reason);
      toast(`${k.name} moved`);
      placing = null; // so the view shows it again
      changed();
      return endMode();
    }
    const r = place(town, land, placing.type, placing.x, placing.z, placing.rot, Date.now());
    if (!r.ok) return toast(r.reason);
    toast(k.instant ? `${k.name} placed` : `Building a ${k.name.toLowerCase()}: ready in ${duration(k.levels[0].time * 1000)}`);
    const keep = k.instant && affordable(town, placeCost(placing.type));
    changed();
    if (keep) updateGhost(); // decorations: place another
    else endMode();
  }

  // ---- roads ----
  function startRoads() {
    mode = 'road';
    roadErase = false;
    paintPath = [];
    view.setMarks([]);
    drawRoadBar();
  }
  function drawRoadBar() {
    const cost = paintCost(paintPath);
    mountNodes(
      bottom,
      h(
        'div',
        { class: 'tw-bar' },
        h('p', { class: 'tw-bar__text' }, roadErase ? h('strong', null, 'Drag over roads to remove them.') : [h('strong', null, 'Drag to lay a road.'), ` ${ROAD_COST} coins a tile${TREE_COST ? `, +${TREE_COST} for a tree` : ''}.`]),
        h('p', { class: 'tw-bar__note' }, paintPath.length ? (roadErase ? `${paintPath.length} tiles` : `${paintPath.filter((p) => p.ok).length} tiles, ${cost} coins`) : 'Buildings work when a road links them to the town hall.'),
        h(
          'div',
          { class: 'tw-bar__buttons' },
          h('button', { class: `tw-btn${roadErase ? ' tw-btn--danger' : ''}`, type: 'button', 'aria-pressed': String(roadErase), onclick: () => ((roadErase = !roadErase), drawRoadBar()) }, icon(I.erase, 18), roadErase ? 'Removing' : 'Remove'),
          h('button', { class: 'tw-btn tw-btn--primary', type: 'button', onclick: () => endMode() }, icon(I.check, 18), 'Done'),
        ),
      ),
    );
  }
  /** A straight line of tiles from a to b (along the longer direction). */
  function line(a, b) {
    const ax = a % MAP;
    const az = Math.floor(a / MAP);
    const bx = b % MAP;
    const bz = Math.floor(b / MAP);
    const out = [];
    if (Math.abs(bx - ax) >= Math.abs(bz - az)) for (let x = ax; x !== bx + Math.sign(bx - ax || 1); x += Math.sign(bx - ax || 1)) out.push(az * MAP + x);
    else for (let z = az; z !== bz + Math.sign(bz - az); z += Math.sign(bz - az)) out.push(z * MAP + ax);
    return out;
  }
  function paintPreview(from, to) {
    const tiles = line(from, to);
    const roads = new Set(town.roads);
    paintPath = tiles.map((t) => {
      if (roadErase) return { tile: t, ok: roads.has(t) };
      const c = canRoad(town, land, t);
      return { tile: t, ok: c.ok, tree: c.tree, there: roads.has(t) };
    });
    view.setMarks(paintPath.filter((p) => !p.there).map((p) => ({ tile: p.tile, kind: p.ok ? (roadErase ? 'bad' : 'ok') : roadErase ? 'sel' : 'bad' })));
    drawRoadBar();
  }
  const paintCost = (path) => path.filter((p) => p.ok && !roadErase).reduce((n, p) => n + ROAD_COST + (p.tree ? TREE_COST : 0), 0);
  function commitPaint() {
    const tiles = paintPath.filter((p) => p.ok).map((p) => p.tile);
    paintPath = [];
    view.setMarks([]);
    if (!tiles.length) return drawRoadBar();
    if (roadErase) {
      const n = removeRoads(town, tiles);
      toast(`${n} road ${n === 1 ? 'tile' : 'tiles'} removed`);
    } else {
      const before = town.coins;
      const n = buildRoads(town, land, tiles);
      if (!n) toast('Not enough coins');
      else toast(`${n} road ${n === 1 ? 'tile' : 'tiles'} laid for ${Math.round(before - town.coins)} coins`);
    }
    changed();
    drawRoadBar();
  }

  // ---- land ----
  function startLand() {
    mode = 'land';
    view.setMarks(plotsForSale(town.plots).map((plot) => ({ plot })));
    // See the whole town and around.
    view.cam.dist = Math.max(view.cam.dist, 30);
    view.zoom(1);
    drawBottom();
  }
  function offerPlot(plot) {
    const price = plotPrice(town.plots);
    const can = affordable(town, price);
    openPanel('Buy this land?', [
      h('p', null, `A plot of ${PLOT} × ${PLOT} tiles next to your town.`),
      costLine(price),
      h(
        'div',
        { class: 'tw-actions' },
        h(
          'button',
          {
            class: 'tw-btn tw-btn--primary',
            type: 'button',
            disabled: !can,
            onclick: () => {
              const r = buyPlot(town, plot);
              if (!r.ok) return toast(r.reason);
              closePanel();
              toast('The land is yours');
              changed();
              view.setMarks(plotsForSale(town.plots).map((p) => ({ plot: p })));
              drawBottom();
            },
          },
          can ? 'Buy' : 'Not enough coins or materials',
        ),
      ),
    ]);
  }

  // ---- labels over the town (timers, problems, prices) ----------------------------------
  const labelPool = new Map(); // key -> element
  function drawLabels() {
    const now = Date.now();
    const want = new Set();
    const put = (key, make, x, y, z, update) => {
      const p = view.project(x, y, z, size.width, size.height);
      if (!p.visible) return;
      want.add(key);
      let el = labelPool.get(key);
      if (!el) {
        el = make();
        labelPool.set(key, el);
        labels.append(el);
      }
      update?.(el);
      el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
    };
    for (const b of town.buildings) {
      const tall = b.level >= 1 ? 1 + Math.min(b.w, b.d) * 0.3 : 1.1;
      // A building being moved: its timer goes along with the ghost.
      const moving = placing?.moving === b.id;
      const [w, d] = moving ? footprint(placing.type, placing.rot) : [b.w, b.d];
      const cx = (moving ? placing.x : b.x) + w / 2;
      const cz = (moving ? placing.z : b.z) + d / 2;
      if (b.job) {
        put(
          `t${b.id}`,
          () => {
            const ring = h('span', { class: 'tw-timer__ring' });
            const text = h('span');
            const el = h('button', { class: 'tw-timer', type: 'button', onclick: () => openInfo(b.id) }, ring, text);
            el.ring = ring;
            el.text = text;
            return el;
          },
          cx,
          tall,
          cz,
          (el) => {
            const left = b.job.end - now;
            const p = Math.min(1, Math.max(0, (now - b.job.start) / Math.max(1, b.job.end - b.job.start)));
            el.ring.style.setProperty('--p', p.toFixed(3));
            const t = left > 0 ? short(left) : 'Done';
            if (el.text.textContent !== t) el.text.textContent = t;
            el.setAttribute('aria-label', `${BUILDINGS[b.type].name}: ${left > 0 ? `${duration(left)} left` : 'done'}`);
          },
        );
      } else if (b.level >= 1 && !moving && !links.connected.has(b.id)) {
        put(`f${b.id}`, () => h('span', { class: 'tw-flag', title: 'No road to the town hall' }, icon(I.noroad, 14)), cx, tall, cz);
      }
    }
    if (mode === 'land') {
      const price = plotPrice(town.plots);
      for (const plot of plotsForSale(town.plots)) {
        const key = `p${plot}:${price.coins}`; // a new price after a purchase: a new label
        put(key, () => h('span', { class: 'tw-saleprice' }, 'For sale', h('span', { class: 'tw-saleprice__cost' }, icon(I.coins, 13), fmt(price.coins), icon(I.materials, 13), fmt(price.materials))), (plot % PLOTS) * PLOT + PLOT / 2, 0.5, Math.floor(plot / PLOTS) * PLOT + PLOT / 2);
      }
    }
    for (const [key, el] of labelPool) {
      if (want.has(key)) continue;
      el.remove();
      labelPool.delete(key);
    }
  }

  // ---- panels ----------------------------------------------------------------------------
  let panelOpen = null;
  function openPanel(title, body, { tabs = null, wide = false } = {}) {
    panelOpen = title;
    const panel = h(
      'div',
      { class: `tw-panel${wide ? ' tw-panel--wide' : ''}`, role: 'dialog', 'aria-label': title },
      h('div', null, h('div', { class: 'tw-panel__head' }, h('h2', { class: 'tw-panel__title' }, title), h('button', { class: 'tw-btn tw-btn--icon tw-btn--quiet', type: 'button', 'aria-label': 'Close', onclick: () => closePanel() }, icon(I.close))), tabs),
      h('div', { class: 'tw-panel__body' }, body),
    );
    mountNodes(overlay, panel);
    overlay.hidden = false;
    panel.querySelector('.tw-panel__body button, .tw-tab[aria-selected="true"]')?.focus({ preventScroll: true });
    return panel;
  }
  function closePanel() {
    overlay.hidden = true;
    mountNodes(overlay);
    panelOpen = null;
  }
  overlay.addEventListener('pointerdown', (e) => {
    if (e.target === overlay) closePanel();
  });

  function costLine(cost, { time = null } = {}) {
    const coinsShort = town.coins < (cost.coins ?? 0);
    const matShort = town.materials < (cost.materials ?? 0);
    return h(
      'div',
      { class: 'tw-cost' },
      h('span', { class: `tw-cost__coins${coinsShort ? ' is-short' : ''}` }, icon(I.coins, 15), fmt(cost.coins ?? 0)),
      cost.materials ? h('span', { class: `tw-cost__materials${matShort ? ' is-short' : ''}` }, icon(I.materials, 15), fmt(cost.materials)) : null,
      time != null && h('span', { class: 'tw-cost__time' }, icon(I.clock, 15), time ? duration(time * 1000) : 'at once'),
    );
  }

  // Build menu, with little pictures of each building.
  let pictures = null;
  let buildTab = 'homes';
  function openBuild() {
    if (!pictures) pictures = drawPictures();
    const people = town.population;
    const tabs = h('div', { class: 'tw-tabs', role: 'tablist' });
    const body = h('div');
    const show = (cat) => {
      buildTab = cat;
      mountNodes(
        tabs,
        CATEGORIES.map((c) => h('button', { class: 'tw-tab', type: 'button', role: 'tab', 'aria-selected': String(c.id === cat), onclick: () => show(c.id) }, c.name)),
      );
      const types = Object.keys(BUILDINGS).filter((t) => BUILDINGS[t].category === cat);
      mountNodes(
        body,
        freeBuilders(town) < 1 && cat !== 'decor' ? h('p', { class: 'tw-status is-busy' }, icon(I.builder, 18), `All builders are busy. The next one is free in ${duration(Math.min(...town.buildings.filter((b) => b.job).map((b) => b.job.end)) - Date.now())}.`) : null,
        h(
          'div',
          { class: 'tw-cards' },
          types.map((type) => {
            const k = BUILDINGS[type];
            const open = unlocked(type, people);
            const lv = k.levels[0];
            const title = TITLES.find((t) => t.id === k.unlock);
            return h(
              'button',
              {
                class: `tw-card${open ? '' : ' is-locked'}`,
                type: 'button',
                disabled: !open,
                onclick: () => {
                  closePanel();
                  startPlacing(type);
                },
              },
              h('img', { class: 'tw-card__pic', src: pictures.get(type) ?? '', alt: '' }),
              h('span', { class: 'tw-card__name' }, k.name),
              open ? h('span', { class: 'tw-card__what' }, effects(type, 1).slice(0, 2).join(', ')) : h('span', { class: 'tw-lock' }, `${title.name}: ${title.population} residents`),
              costLine(lv.cost, { time: lv.time }),
            );
          }),
        ),
      );
    };
    show(buildTab);
    openPanel('Build', body, { tabs });
  }

  /** Small pictures of each building (made once, with a separate little renderer). */
  function drawPictures() {
    const out = new Map();
    let r;
    try {
      r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch {
      return out;
    }
    r.setSize(200, 150, false);
    r.setPixelRatio(1);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#ffffff', '#8fae7a', 1.3));
    const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
    sun.position.set(3, 6, 4);
    scene.add(sun);
    const mats = townMaterials();
    const camera = new THREE.PerspectiveCamera(30, 4 / 3, 0.1, 100);
    for (const type of Object.keys(BUILDINGS)) {
      const [w, d] = BUILDINGS[type].size;
      const parts = buildingParts({ id: 3, type, level: Math.min(2, maxLevel(type)), w, d, x: 0, z: 0, rot: 0 });
      const group = new THREE.Group();
      for (const [mat, list] of Object.entries(parts)) if (list.length) group.add(new THREE.Mesh(joinGeometries(list), mats[mat]));
      scene.add(group);
      const box = new THREE.Box3().setFromObject(group);
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const dist = sphere.radius / Math.sin((camera.fov * Math.PI) / 360) * 1.05;
      camera.position.set(sphere.center.x + dist * 0.55, sphere.center.y + dist * 0.55, sphere.center.z + dist * 0.65);
      camera.lookAt(sphere.center);
      r.render(scene, camera);
      out.set(type, r.domElement.toDataURL('image/png'));
      scene.remove(group);
      group.traverse((o) => o.geometry?.dispose());
    }
    for (const m of Object.values(mats)) m.dispose();
    r.dispose();
    r.forceContextLoss?.();
    return out;
  }

  // Information about one building.
  let demolishArmed = null;
  function openInfo(id) {
    const b = town.buildings.find((x) => x.id === id);
    if (!b) return closePanel();
    const k = BUILDINGS[b.type];
    const now = Date.now();
    const level = Math.max(1, b.level);
    const stars = h(
      'span',
      { class: 'tw-level', 'aria-label': `Level ${b.level} of ${k.levels.length}` },
      k.levels.map((_, i) => {
        const s = icon(I.star, 16, { filled: i < b.level });
        if (i >= b.level) s.classList.add('is-off');
        return s;
      }),
    );
    const parts = [];
    if (k.levels.length > 1) parts.push(stars);
    parts.push(h('p', { class: 'tw-muted' }, k.text));
    // Status.
    if (b.job) {
      const left = b.job.end - now;
      const p = Math.min(1, (now - b.job.start) / Math.max(1, b.job.end - b.job.start));
      parts.push(h('p', { class: 'tw-status is-busy' }, icon(I.builder, 18), b.level === 0 ? `Being built: ${duration(left)} left` : `Upgrading to level ${b.job.to}: ${duration(left)} left`));
      parts.push(h('div', { class: 'tw-progress', role: 'progressbar', 'aria-valuenow': String(Math.round(p * 100)), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('span', { style: { width: `${p * 100}%` } })));
    } else if (!links.connected.has(b.id)) {
      parts.push(h('p', { class: 'tw-status is-bad' }, icon(I.noroad, 18), 'No road to the town hall: it does nothing until a road links it.'));
    } else if (k.category === 'work' || (levelOf(b.type, level).jobs && b.type !== 'townhall')) {
      const staffed = Math.round(econ.staffing * 100);
      parts.push(h('p', { class: `tw-status${staffed < 60 || econ.power.share < 1 ? ' is-busy' : ''}` }, icon(I.people, 18), `Working, ${staffed} % staffed${econ.power.share < 1 ? `, short of power (${Math.round(econ.power.share * 100)} %)` : ''}.`));
    } else if (b.level >= 1) {
      parts.push(h('p', { class: 'tw-status' }, icon(I.check, 18), b.type === 'townhall' ? `${builders(town)} builders, ${freeBuilders(town)} free.` : 'Working.'));
    }
    if (b.level >= 1) parts.push(h('div', { class: 'tw-facts' }, effects(b.type, b.level).map((e) => fact(e))));
    // Actions.
    const actions = [];
    if (b.job) {
      actions.push(
        h(
          'button',
          {
            class: 'tw-btn tw-btn--primary',
            type: 'button',
            disabled: town.rush < 1,
            onclick: () => {
              if (!rush(town, b.id, Date.now()).ok) return;
              tick(true);
              openInfo(b.id);
            },
          },
          icon(I.bolt, 18, { filled: true }),
          town.rush ? `Finish now (1 of ${town.rush} speed-ups)` : 'No speed-ups (goals give them)',
        ),
      );
    } else if (b.level >= 1 && b.level < k.levels.length) {
      const next = k.levels[b.level];
      let reason = '';
      if (next.needs && town.population < next.needs) reason = `Needs ${next.needs} residents`;
      else if (!affordable(town, next.cost)) reason = 'Not enough coins or materials';
      else if (freeBuilders(town) < 1) reason = 'All builders are busy';
      actions.push(
        h('div', { class: 'tw-section-title' }, `Level ${b.level + 1}: ${effects(b.type, b.level + 1).slice(0, 3).join(', ')}`),
        costLine(next.cost, { time: next.time }),
        h(
          'button',
          {
            class: 'tw-btn tw-btn--primary',
            type: 'button',
            disabled: Boolean(reason),
            onclick: () => {
              const r = upgrade(town, b.id, Date.now());
              if (!r.ok) return toast(r.reason);
              toast(`Upgrading: ready in ${duration(next.time * 1000)}`);
              changed();
              openInfo(b.id);
            },
          },
          reason || `Upgrade to level ${b.level + 1}`,
        ),
      );
    }
    actions.push(h('button', { class: 'tw-btn', type: 'button', onclick: () => startMove(b.id) }, icon(I.move, 18), 'Move'));
    if (b.type !== 'townhall' && !b.job) {
      const lv = levelOf(b.type, level);
      const armed = demolishArmed === b.id;
      actions.push(
        h(
          'button',
          {
            class: 'tw-btn tw-btn--danger',
            type: 'button',
            onclick: () => {
              if (!armed) {
                demolishArmed = b.id;
                return openInfo(b.id);
              }
              demolishArmed = null;
              demolish(town, b.id);
              closePanel();
              toast(`${k.name} pulled down`);
              changed();
            },
          },
          icon(I.trash, 18),
          armed ? `Tap again: pull down (get back ${fmt(lv.cost.coins / 2)} coins)` : 'Pull down',
        ),
      );
    }
    if (demolishArmed !== b.id) demolishArmed = null;
    parts.push(h('div', { class: 'tw-actions' }, actions));
    openPanel(`${k.name}${b.level >= 1 && k.levels.length > 1 ? `, level ${b.level}` : ''}`, parts);
  }
  /** A number with its label under it: fact('12 residents') or fact('70 %', 'happy'). */
  const fact = (text, label = null) => {
    const [value, ...rest] = label == null ? text.split(' ') : [text, label];
    return h('div', { class: 'tw-fact' }, h('span', { class: 'tw-fact__value' }, value), ' ', h('span', { class: 'tw-fact__label' }, label ?? rest.join(' ')));
  };

  function openBuilders() {
    const busy = town.buildings.filter((b) => b.job).sort((a, b) => a.job.end - b.job.end);
    const now = Date.now();
    openPanel('Builders', [
      h('p', null, `${builders(town)} builders, ${freeBuilders(town)} free. The town hall gets one more at each level.`),
      busy.length
        ? h(
            'div',
            { class: 'tw-actions' },
            busy.map((b) =>
              h(
                'button',
                { class: 'tw-btn', type: 'button', onclick: () => (closePanel(), view.focus(b.x + b.w / 2, b.z + b.d / 2), openInfo(b.id)) },
                `${BUILDINGS[b.type].name}${b.level ? ` to level ${b.job.to}` : ''}`,
                h('span', { class: 'tw-btn__sub' }, ` · ${b.job.end <= now ? 'done' : duration(b.job.end - now)}`),
              ),
            ),
          )
        : h('p', { class: 'tw-muted' }, 'Nothing is being built. Tap Build to start something.'),
    ]);
  }

  // Goals.
  function openGoals() {
    fillGoals(town);
    const list = town.goals.active.map((g) => {
      const p = goalProgress(town, g);
      return h(
        'div',
        { class: `tw-goal${p.done ? ' is-done' : ''}` },
        h('span', { class: 'tw-goal__text' }, g.text),
        h('div', { class: 'tw-goal__row' }, h('div', { class: 'tw-progress', role: 'progressbar', 'aria-valuenow': String(p.have), 'aria-valuemax': String(p.need) }, h('span', { style: { width: `${(p.have / p.need) * 100}%` } })), h('span', { class: 'tw-goal__count' }, `${fmt(p.have)} / ${fmt(p.need)}`)),
        h(
          'div',
          { class: 'tw-goal__row' },
          h(
            'div',
            { class: 'tw-reward' },
            'Reward:',
            h('span', null, icon(I.coins, 14), fmt(g.reward.coins)),
            g.reward.materials ? h('span', null, icon(I.materials, 14), fmt(g.reward.materials)) : null,
            g.reward.rush ? h('span', null, icon(I.bolt, 14, { filled: true }), '1 speed-up') : null,
          ),
          p.done &&
            h(
              'button',
              {
                class: 'tw-btn tw-btn--primary',
                type: 'button',
                onclick: () => {
                  const r = claimGoal(town, g.id);
                  if (!r.ok) return;
                  toast(`+${r.reward.coins} coins${r.reward.materials ? `, +${r.reward.materials} materials` : ''}${r.reward.rush ? ', +1 speed-up' : ''}`);
                  bump('coins');
                  if (r.reward.materials) bump('materials');
                  changed({ redraw: g.kind === 'deliver' ? false : false });
                  openGoals();
                },
              },
              g.kind === 'deliver' ? 'Deliver' : 'Claim',
            ),
        ),
      );
    });
    openPanel('Goals', [h('p', { class: 'tw-muted' }, `${town.goals.done} goals reached so far. Every third goal gives a speed-up.`), ...list]);
  }

  // The town: people, happiness and what it is made of, supply and demand.
  function openTown() {
    const people = Math.floor(town.population);
    const ti = titleIndex(people);
    const next = TITLES[ti + 1];
    const meter = (label, have, need, bad) =>
      h('div', { class: `tw-meter${bad ? ' is-bad' : ''}` }, h('span', null, label), h('strong', null, `${fmt(have)} / ${fmt(need)}`), h('div', { class: 'tw-progress' }, h('span', { style: { width: `${need ? Math.min(100, (have / need) * 100) : 100}%` } })));
    const e = econ;
    openPanel(`${TITLES[ti].name} of ${people}`, [
      next ? h('div', null, meter(`${next.name} at ${next.population} residents`, people, next.population)) : h('p', null, 'The biggest your town can be called. Keep growing!'),
      h(
        'div',
        { class: 'tw-facts' },
        fact(`${people} residents`),
        fact(`${e.capacity} homes`),
        fact(`${Math.round(e.happiness)} %`, 'happy'),
        fact(`${Math.round(e.workforce)} workers`),
        fact(`${e.jobs} jobs`),
        fact(`${town.rush} speed-ups`),
      ),
      h('h3', { class: 'tw-section-title' }, 'Happiness'),
      h(
        'div',
        { class: 'tw-parts' },
        e.parts.map((p) => h('div', { class: 'tw-part' }, h('span', null, p.name), h('span', { class: `tw-part__value${p.value > 0 && p.id !== 'base' ? ' is-good' : p.value < 0 ? ' is-bad' : ''}` }, `${p.value > 0 ? '+' : ''}${p.value}`))),
      ),
      h('p', { class: 'tw-muted' }, 'Above 55 % people move in until the homes are full; below, some slowly move away. Services count when they cover all residents.'),
      h('h3', { class: 'tw-section-title' }, 'Power and water'),
      meter('Power used', e.power.use, e.power.supply, e.power.share < 1),
      meter('Water used', e.water.use, e.water.supply, e.water.share < 1),
      h('h3', { class: 'tw-section-title' }, 'Each hour'),
      h(
        'div',
        { class: 'tw-facts' },
        fact(`${fmt(e.perHour.coins + Math.min(e.perHour.sells, e.perHour.goods + town.goods) * GOODS_PRICE)} coins`),
        fact(`${fmt(e.perHour.materials)} materials`),
        fact(`${fmt(e.perHour.goods)} goods made`),
        fact(`${fmt(e.perHour.sells)} goods sold`),
      ),
    ]);
  }

  // While you were away.
  function openAway() {
    const finished = away.finished.map((id) => town.buildings.find((b) => b.id === id)).filter(Boolean);
    const row = (path, label, value) => h('div', { class: 'tw-fact' }, h('span', { class: 'tw-fact__value' }, `${value >= 0 ? '+' : ''}${fmt(value)}`), ' ', h('span', { class: 'tw-fact__label' }, label));
    openPanel(`Welcome back`, [
      h('p', null, `You were away ${duration(awayFor)}. Meanwhile:`),
      h('div', { class: 'tw-away' }, row(I.coins, 'coins', away.coins), row(I.materials, 'materials', away.materials), row(I.goods, 'goods', away.goods), row(I.people, 'residents', Math.round(away.population))),
      finished.length ? h('p', null, h('strong', null, 'Finished: '), finished.map((b) => `${BUILDINGS[b.type].name}${b.level > 1 ? ` (level ${b.level})` : ''}`).join(', '), '.') : null,
      freeBuilders(town) ? h('p', { class: 'tw-muted' }, `${freeBuilders(town)} ${freeBuilders(town) === 1 ? 'builder is' : 'builders are'} free.`) : null,
      h('div', { class: 'tw-actions' }, h('button', { class: 'tw-btn tw-btn--primary', type: 'button', onclick: () => closePanel() }, 'Back to town')),
    ]);
  }

  // ---- input: drag to look around, pinch to zoom and turn, tap to choose ----------------------
  const pointers = new Map();
  let gesture = null;
  const surface = canvasHost;
  const local = (e) => {
    const r = surface.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  surface.addEventListener('pointerdown', (e) => {
    surface.setPointerCapture?.(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, { ...p, sx: p.x, sy: p.y });
    if (pointers.size === 1) {
      const tile = view.tileAt(p.x, p.y, size.width, size.height);
      gesture = { kind: 'press', tile, button: e.button, x: p.x, y: p.y };
    } else if (pointers.size === 2) {
      if (gesture?.kind === 'paint') (paintPath = [], view.setMarks([]), drawRoadBar());
      const [a, b] = [...pointers.values()];
      gesture = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(b.y - a.y, b.x - a.x), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    }
  });
  surface.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const now = local(e);
    const dx = now.x - p.x;
    const dy = now.y - p.y;
    p.x = now.x;
    p.y = now.y;
    if (!gesture) return;
    if (gesture.kind === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (dist > 10) view.zoom(gesture.dist / dist);
      let turn = angle - gesture.angle;
      if (turn > Math.PI) turn -= Math.PI * 2;
      if (turn < -Math.PI) turn += Math.PI * 2;
      view.turn(-turn);
      view.pan(mid.x - gesture.mid.x, mid.y - gesture.mid.y, size.height);
      Object.assign(gesture, { dist, angle, mid });
      return;
    }
    if (gesture.kind === 'press') {
      if (Math.hypot(now.x - p.sx, now.y - p.sy) < 7) return;
      // Decide what this drag does.
      if (gesture.button === 2) gesture.kind = 'turn';
      else if (mode === 'road' && gesture.tile >= 0) gesture.kind = 'paint';
      else if (mode === 'place' && insideGhost(gesture.tile)) {
        gesture.kind = 'ghost';
        gesture.offset = { x: (gesture.tile % MAP) - placing.x, z: Math.floor(gesture.tile / MAP) - placing.z };
      } else gesture.kind = 'pan';
    }
    if (gesture.kind === 'pan') view.pan(dx, dy, size.height);
    else if (gesture.kind === 'turn') view.turn(-dx * 0.008);
    else if (gesture.kind === 'paint') {
      const tile = view.tileAt(now.x, now.y, size.width, size.height);
      if (tile >= 0 && tile !== gesture.last) {
        gesture.last = tile;
        paintPreview(gesture.tile, tile);
      }
    } else if (gesture.kind === 'ghost') {
      const tile = view.tileAt(now.x, now.y, size.width, size.height);
      if (tile >= 0) moveGhostTo(tile, gesture.offset);
    }
  });
  const release = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (gesture?.kind === 'pinch') {
      if (pointers.size === 0) gesture = null;
      else gesture = { kind: 'done' };
      return;
    }
    if (pointers.size) return;
    const g = gesture;
    gesture = null;
    if (!g) return;
    if (g.kind === 'press' && e.type === 'pointerup' && g.button !== 2) tap(g.tile);
    else if (g.kind === 'paint') commitPaint();
  };
  surface.addEventListener('pointerup', release);
  surface.addEventListener('pointercancel', release);
  surface.addEventListener('contextmenu', (e) => e.preventDefault());
  surface.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      view.zoom(Math.exp(e.deltaY * 0.0012));
    },
    { passive: false },
  );

  function insideGhost(tile) {
    if (!placing || tile < 0) return false;
    const [w, d] = footprint(placing.type, placing.rot);
    const x = tile % MAP;
    const z = Math.floor(tile / MAP);
    return x >= placing.x && x < placing.x + w && z >= placing.z && z < placing.z + d;
  }

  function tap(tile) {
    if (tile < 0) return;
    if (mode === 'place') return moveGhostTo(tile);
    if (mode === 'road') {
      paintPreview(tile, tile);
      return commitPaint();
    }
    if (mode === 'land') {
      const plot = plotOf(tile);
      if (plotsForSale(town.plots).includes(plot)) offerPlot(plot);
      else if (!town.plots.includes(plot)) toast('Buy the land next to yours first');
      return;
    }
    const id = occupancy(town).taken.get(tile);
    if (id != null) openInfo(id);
  }

  function onKey(e) {
    if (e.target.closest?.('input, textarea')) return;
    if (e.key === 'Escape') {
      if (panelOpen) closePanel();
      else if (mode !== 'view') endMode();
      return;
    }
    if (panelOpen) return;
    const step = 40;
    if (e.key === 'ArrowLeft') view.pan(step, 0, size.height);
    else if (e.key === 'ArrowRight') view.pan(-step, 0, size.height);
    else if (e.key === 'ArrowUp') view.pan(0, step, size.height);
    else if (e.key === 'ArrowDown') view.pan(0, -step, size.height);
    else if (e.key === 'q' || e.key === 'Q') view.turn(0.3);
    else if (e.key === 'e' || e.key === 'E') view.turn(-0.3);
    else if (e.key === '+' || e.key === '=') view.zoom(0.85);
    else if (e.key === '-') view.zoom(1.18);
    else if ((e.key === 'r' || e.key === 'R') && mode === 'place') turnGhost();
    else if (e.key === 'Enter' && mode === 'place') confirmPlace();
    else return;
    e.preventDefault();
  }
  window.addEventListener('keydown', onKey);

  // ---- time passing ---------------------------------------------------------------------------
  let sinceTick = 0;
  let sinceSave = 0;
  let siteKey = '';
  function tick(force = false) {
    const res = simulate(town, Date.now());
    if (res.finished.length) {
      for (const id of res.finished.slice(0, 2)) {
        const b = town.buildings.find((x) => x.id === id);
        if (b) toast(`${BUILDINGS[b.type].name} ${b.level > 1 ? `is now level ${b.level}` : 'is ready'}`);
      }
      changed();
    } else {
      econ = economy(town, town.population, links);
      drawTop();
      dirty = true;
    }
    // Building sites grow in steps.
    const key = town.buildings.filter((b) => b.job && b.level === 0).map((b) => `${b.id}:${Math.floor(Math.min(1, (Date.now() - b.job.start) / Math.max(1, b.job.end - b.job.start)) * 4)}`).join(',');
    if (key !== siteKey) {
      siteKey = key;
      if (!res.finished.length) view.setTown(visibleTown());
    }
    if (force) changed();
  }
  let last = performance.now();
  let raf = requestAnimationFrame(loop);
  function loop(t) {
    raf = requestAnimationFrame(loop);
    const dt = Math.max(0, Math.min(0.1, (t - last) / 1000)); // never backwards (a clock change)
    last = t;
    sinceTick += dt;
    sinceSave += dt;
    if (sinceTick >= 1) {
      sinceTick = 0;
      tick();
    }
    if (sinceSave >= 30 && dirty) {
      sinceSave = 0;
      save();
    }
    view.frame(dt);
    view.render();
    drawLabels();
  }

  const onHide = () => {
    if (document.visibilityState === 'hidden') save();
  };
  document.addEventListener('visibilitychange', onHide);

  drawTop();
  drawBottom();
  if (!isNew && awayFor > AWAY_SUMMARY_AFTER && (away.coins >= 1 || away.finished.length)) openAway();
  else if (isNew)
    openPanel('Welcome to Pocket Town', [
      h('p', null, 'This is your town hall, on a short road. Build homes, work and power next to roads that reach it, and your town will grow while you are away.'),
      h('p', { class: 'tw-muted' }, 'Builds take real time: a few minutes at first, hours later on. Come back a few times a day to start the next ones. Drag to look around, pinch or scroll to zoom, two fingers to turn.'),
      h('div', { class: 'tw-actions' }, h('button', { class: 'tw-btn tw-btn--primary', type: 'button', onclick: () => (closePanel(), openGoals()) }, 'See the first goal')),
    ]);

  // For the browser test.
  frame.town = {
    get town() {
      return town;
    },
    get mode() {
      return mode;
    },
    get placing() {
      return placing;
    },
    get econ() {
      return econ;
    },
    view,
    tick: () => tick(true),
    tileScreen: (tile) => view.project((tile % MAP) + 0.5, 0, Math.floor(tile / MAP) + 0.5, size.width, size.height),
    /** Moves the clock: everything due in `ms` happens now. */
    skip(ms) {
      town.last -= ms;
      for (const b of town.buildings) if (b.job) ((b.job.start -= ms), (b.job.end -= ms));
      tick(true);
    },
  };

  return () => {
    save();
    cancelAnimationFrame(raf);
    resizer.disconnect();
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onHide);
    view.dispose();
    renderer.dispose();
    renderer.forceContextLoss?.();
  };
}
