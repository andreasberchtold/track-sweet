// Arena: an action RPG in five worlds. The hero attacks the nearest enemy in
// range on its own; you steer. Enemies wait in camps and fight when you come
// close or hit them. Each world's boss guards the gate to the next world.
// Defeated enemies give experience and gold and sometimes equipment; gold
// upgrades staffs and buys gear at the merchant.
//
// Only the world you are in is loaded: worlds/<id>.js is imported when you
// travel there and the previous world's scene is freed.
//
// Rules: logic.js, stats.js, weapons.js, gear.js, save.js, worlds/index.js.
// Figures: models.js and each world's file. Screens: herosheet.js (gear and
// upgrades), shop.js (merchant), settings.js. Steering: input.js.

import * as THREE from '../lib/three/three.module.min.js';
import { h, mount as mountNodes } from '../../../core/dom.js';
import { downloadJSON } from '../../../core/util.js';
import {
  BOSS_RESPAWN,
  HOME_HEAL,
  MAX_LEVEL,
  PLAYER_RADIUS,
  RESPAWN_TIME,
  SAFE_RADIUS,
  bossStats,
  cameraZoom,
  campLayout,
  chaseSpeed,
  chainTargets,
  difficulty,
  distance,
  enemyStats,
  giveUpTimer,
  goldReward,
  keepInWorld,
  nearestN,
  nextRage,
  pushOut,
  seeded,
  within,
  xpReward,
  xpToNext,
} from './logic.js';
import { heroStats } from './stats.js';
import { WEAPONS, bestOther, combineRunes, masteryGain, masteryLevel, rollDrop, rollRune, rollSignature, rollTierDrop, runeName, shardCost, skillOf, skillRank, tierOf, upgradeCap, upgradeCost } from './weapons.js';
import { MAX_CYCLE, RARITIES, chestLoot, rollBossDrop, rollEnemyDrop, sellValue, item as getItem } from './gear.js';
import { SAVE_ID, exportFile, newSave, normalizeSave } from './save.js';
import { DUNGEON_GATE, HOME_GATE, MERCHANT, WORLDS, campAvoid, forestGates, isUnlocked, layoutFor, nextWorld, unlockedWorlds, worldInfo, worldZones } from './worlds/index.js';
import { DUNGEON_BOSS_SHARE, DUNGEON_ID, clock, dayKey, dungeonOfDay, recordClear, twist as twistInfo } from './dungeon.js';
import { ARENA_RADIUS, edgeOf } from './layout.js';
import { createBossFight } from './bossfight.js';
import { short } from './format.js';
import { MAP_CELLS, createMap, explore, readExplored, writeExplored } from './minimap.js';
import { bossArena, merchantStall, portalGate } from './worlds/common.js';
import { buildArena } from './worlds/arenas.js';
import { resetMoving, tick as tickTextures } from './worlds/textures.js';
import { hero } from './herofigure.js';
import { DEFAULT_APPEARANCE } from './appearance.js';
import { appearanceChooser, heroFigure, keepScroll, splitLooks } from './looks.js';
import { DEFAULT_LOOK, bolt, campTimer, chestModel, enemyShot, healthBar, levelLabel, mergeMeshes, slamWarning, disposeObject as dispose, lightning, lootDrop, slashArc, splashRing } from './models.js';
import { createInput } from './input.js';
import { setSound, sfx } from './sfx.js';
import { renderHeroSheet } from './herosheet.js';
import { renderShop } from './shop.js';
import { renderSettings } from './settings.js';
import { createHud } from './hud.js';
import { ELITE, eliteStats, eliteTrait, rollElite } from './elites.js';
import { MAX_RANK, PERK_EVERY, perk as getPerk, perkOffer, perkResetCost, perkText, perksPending } from './perks.js';
import { panelHead } from './ui.js';
import { summary } from './summary.js';

export { summary };

const CAMERA_OFFSET = new THREE.Vector3(0, 13, 10);
const AUTOSAVE_EVERY = 20; // seconds
const SHOW_LABEL_WITHIN = 13;
const SHOW_TIMER_WITHIN = 22;
const RESPAWN_CLEARANCE = 14; // enemies come back only when the hero is this far from their spot
const ACTIVE_WITHIN = 40; // enemies further away are not updated or drawn
const PICKUP_RADIUS = 1.6;
const MAGNET_RADIUS = 4;
const STATUS_TINT = { stun: [0.55, 0.5, 0.1], slow: [0.12, 0.3, 0.7], burn: [0.6, 0.22, 0], poison: [0.2, 0.5, 0.08], bleed: [0.55, 0.02, 0.06] };
const NG_PLUS = 'ngplus'; // the gate behind the last boss: not a world
const FINALE = 'finale'; // where that gate stands in the last round: an arch that stays shut
const SWAP_PAUSE = 0.25; // seconds before the first attack with the other weapon

export function mount({ root, store, leave }) {
  // ---- page -----------------------------------------------------------------
  const canvasHost = h('div', { class: 'ar-canvas' });
  const overlay = h('div', { class: 'ar-overlay', hidden: true });
  const stickKnob = h('span', { class: 'ar-stick__knob' });
  const stickBase = h('div', { class: 'ar-stick', hidden: true }, stickKnob);
  const ui = createHud({ exit: () => exit(), hero: (slot) => openHero(slot), settings: () => openSettings(), shop: () => openShop(), map: () => openMap(), swap: () => !panel && !loading && swapWeapons() });
  const mapCanvas = ui.mapCanvas;
  const frame = h('div', { class: 'ar-root' }, canvasHost, ...ui.behind, stickBase, ...ui.front, overlay, ...ui.last);
  mountNodes(root, frame);

  // ---- 3D -------------------------------------------------------------------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    mountNodes(
      root,
      h(
        'div',
        { class: 'ar-root ar-root--message' },
        h('p', null, 'This browser cannot show 3D graphics (WebGL is turned off or not supported).'),
        h('button', { class: 'ar-btn', type: 'button', onclick: () => leave() }, '‹ Games'),
      ),
    );
    return null;
  }
  // Sharpness follows the device: starts at the screen's pixel ratio (up to
  // 1.75) and steps down when frames come too slowly, up again when there is
  // room (see adaptQuality()).
  const maxRatio = Math.min(window.devicePixelRatio || 1, 1.75);
  let pixelRatio = maxRatio;
  let stillDrawn = false; // a screen is open and the world behind it has been drawn once
  renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  canvasHost.append(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 140);
  const player = hero();
  const drawMap = createMap(mapCanvas, 108);

  const view = { width: 1, height: 1 }; // the canvas in CSS pixels (read once per resize, not per frame)
  function resize() {
    const { width, height } = canvasHost.getBoundingClientRect();
    if (!width || !height) return;
    view.width = width;
    view.height = height;
    renderer.setSize(width, height, false);
    stillDrawn = false;
    camera.aspect = width / height;
    camera.fov = camera.aspect < 1 ? 55 : 50;
    camera.updateProjectionMatrix();
    fitCamera();
  }

  // The camera stands back far enough that the weapon's reach is on screen:
  // further on a tall phone screen, and further with a staff than with a sword.
  let baseZoom = 1;
  let reach = 8;
  function fitCamera() {
    baseZoom = cameraZoom({ aspect: camera.aspect, fov: camera.fov, offset: { y: CAMERA_OFFSET.y, z: CAMERA_OFFSET.z }, reach });
  }
  const resizer = new ResizeObserver(resize);
  resizer.observe(canvasHost);
  resize();

  // ---- settings (kept apart from progress) -----------------------------------
  const settings = {
    get sound() {
      return store.setting('arenaSound', true);
    },
    get map() {
      return store.setting('arenaMap', true);
    },
  };
  setSound(settings.sound);
  mapCanvas.hidden = !settings.map;

  const input = createInput({ surface: frame, stickBase, stickKnob, onCommand });

  // ---- state ----------------------------------------------------------------
  let save = normalizeSave(store.get('plays', SAVE_ID)) ?? newSave();
  let stats = heroStats(save);
  let panel = null; // 'hero' | 'shop' | 'settings' | 'dead' while a screen is open
  let loading = true;
  let moved = false;
  let cooldown = 0.6;
  let walk = 0;
  let sinceSave = 0;
  let changed = false;
  let celebrateOnClose = null;
  let offerAfterPanel = false; // the New Game+ question waits for another screen to close
  let panelCleanup = null; // frees what a screen holds (the merchant's 3D figure)
  let swingT = 0; // time left of the current melee swing
  let shownWeapon = null;
  let zoom = 1; // how far the camera stands back (fitted to the screen; more in a boss fight)
  const cameraOffset = new THREE.Vector3();
  let world = null; // { id, info, module, scene, sun, obstacles, update, gates, merchant, heroLight }
  let enemies = [];
  let boss = null;
  let camps = [];
  const bolts = [];
  const shots = [];
  const effects = [];
  const loot = [];
  let fight = null; // the boss fight of this world (bossfight.js)
  const blasts = []; // explosive elites, about to go off
  let explored = new Uint8Array(MAP_CELLS * MAP_CELLS); // this world's uncovered map cells
  let exploreIn = 0;
  let poolSlow = { factor: 1, left: 0 }; // a boss's pool slowing the hero

  function refreshStats() {
    stats = heroStats(save);
    reach = stats.melee ? 5 : 7; // the edge arrows point at what is still further out
    fitCamera();
    save.hp = Math.min(save.hp, stats.maxHp);
    showWeapon();
    player.setAppearance(save.appearance ?? DEFAULT_APPEARANCE);
    player.setLook(currentLook());
    updateHud();
    stillDrawn = false; // the hero behind an open screen may look different now
  }

  function currentLook() {
    const look = { ...DEFAULT_LOOK, amulet: null };
    for (const slot of ['hat', 'robe', 'boots', 'amulet']) {
      const shown = save.looks[slot] ?? save.gear[slot];
      if (shown === 'none') look[slot] = null;
      else if (getItem(shown)) look[slot] = getItem(shown).look;
    }
    return look;
  }

  function persist() {
    // A deep copy: the store keeps its own, the game goes on changing this one.
    const where = world?.day ? { world: 'forest', player: arrivalIn('forest', DUNGEON_ID) } : {}; // a saved game never starts inside the dungeon
    store.put('plays', structuredClone({ id: SAVE_ID, game: 'arena', ...save, ...where }));
    sinceSave = 0;
    changed = false;
  }

  // ---- worlds ---------------------------------------------------------------

  /** Travel to a world: fade out, load its module, free the old scene, build the new one. */
  async function loadWorld(id, arrival = null) {
    loading = true;
    input.clear();
    // The daily dungeon: today's layout, with the creatures of the day's world.
    const day = id === DUNGEON_ID ? todaysDungeon() : null;
    const info = day ? { ...worldInfo(day.world), id: DUNGEON_ID, name: 'Daily dungeon', color: '#ffb35a' } : worldInfo(id);
    ui.fade(true, info.name, info.color);
    await new Promise((r) => setTimeout(r, world ? 350 : 0));
    const module = await worldInfo(day ? day.world : id).load();
    const look = day ? await import('./worlds/dungeon.js') : null;
    if (disposed) return;
    unloadWorld();

    const scene = new THREE.Scene();
    const layout = day ? day.layout : layoutFor(id);
    const built = day ? look.build(scene, layout, day.world, { dark: day.twist === 'darkness' }) : module.build(scene, layout);
    const obstacles = built.obstacles;
    obstacles.push(...bossArena(scene, { x: layout.boss.x, z: layout.boss.z, angle: layout.boss.entry + Math.PI }, module.look, ARENA_RADIUS)); // the way in faces the pass
    // Inside the ring: the world's floor and props, which are cover (and obstacles until smashed).
    const arena = buildArena(scene, day ? day.world : id, layout.boss, layout.boss.entry, ARENA_RADIUS);
    obstacles.push(...arena.props);
    const chests = layout.chests.map((c) => {
      const model = chestModel();
      model.group.position.set(c.x, 0, c.z);
      model.group.rotation.y = Math.atan2(-c.x, -c.z); // facing the middle of the world
      scene.add(model.group);
      obstacles.push({ x: c.x, z: c.z, r: 0.6 });
      const opened = day ? save.dungeon?.chest === day.key : (save.chests[id] ?? []).includes(c.id); // the dungeon's chest: once a day
      if (opened) openLid(model);
      return { ...c, model, opened };
    });
    const gates = buildGates(scene, id, module.look, obstacles, layout);
    let merchant = null;
    if (id === 'forest') {
      merchant = merchantStall(MERCHANT);
      scene.add(merchant.group, merchant.sign.sprite);
      obstacles.push(...merchant.obstacles);
    }
    let heroLight = null;
    if (built.heroLight) {
      heroLight = new THREE.PointLight(built.heroLight, 18, 11, 1.6);
      scene.add(heroLight);
    }
    scene.add(player.group);
    world = { id, info, module, layout, edge: edgeOf(layout), chests, day, twist: day?.twist ?? null, allElite: day?.twist === 'champions', loot: day?.world ?? id, safe: day ? 0 : SAFE_RADIUS, scene, sun: built.sun, obstacles, arena, update: built.update, gates, merchant, heroLight, fog: { near: scene.fog.near, far: scene.fog.far } };
    explored = readExplored(day ? '' : save.maps[id]);

    // Enemies of this world, in their camps, and its boss.
    if (day) {
      enemies = dungeonEnemies(day, module);
      boss = createEnemy({ id: 'boss', camp: 'boss', kind: module.boss.id, level: save.level + 3, x: layout.boss.x, z: layout.boss.z }, module.boss, true);
      run = { key: day.key, time: 0, done: false };
    } else {
      const zones = worldZones(id, module.zoneKinds, SAFE_RADIUS);
      const lift = levelLift();
      enemies = campLayout(zones, module.kinds, obstacles, campAvoid(layout), 11 + WORLDS.findIndex((w) => w.id === id) * 7, edgeOf(layout)).map((spot) => createEnemy({ ...spot, level: spot.level + lift }, module.kinds[spot.kind]));
      boss = createEnemy({ id: 'boss', camp: 'boss', kind: module.boss.id, level: info.bossLevel + lift, x: layout.boss.x, z: layout.boss.z }, module.boss, true);
      run = null;
    }
    enemies.push(boss);
    fight = createBossFight({
      THREE,
      scene,
      boss,
      center: layout.boss,
      radius: ARENA_RADIUS,
      kit: module.boss.kit,
      props: arena.props,
      breakProp: (prop) => {
        arena.breakProp(prop);
        if (obstacles.includes(prop)) obstacles.splice(obstacles.indexOf(prop), 1);
      },
      restoreProps: () => {
        arena.restore();
        for (const prop of arena.props) if (!obstacles.includes(prop)) obstacles.push(prop);
      },
      colour: module.look.flame,
      hero: () => save.player,
      hurt: (damage) => hurtPlayer(damage),
      slowHero: (factor, seconds) => (poolSlow = { factor, left: seconds }),
      spawn: (kindId, x, z, level) => spawnAdd(kindId, x, z, level),
      removeEnemy: (e) => removeEnemy(e),
      shoot: (o) => fireShot({ ...o, colour: module.boss.shot ?? module.look.flame, size: 0.32, y: 1.4 }),
      banner: (text) => showBanner(text),
      shake: () => shake(),
      ring: (where, colour, r, life) => addRing(where, colour, r, life),
      sfx,
    });
    camps = day ? [] : createCampTimers(); // nothing comes back in the dungeon

    save.world = day ? 'forest' : id; // a saved game never starts inside the dungeon
    if (arrival) save.player = { ...arrival };
    pushOut(save.player, PLAYER_RADIUS, obstacles);
    keepInWorld(save.player, PLAYER_RADIUS, edgeOf(layout));
    player.group.position.set(save.player.x, 0, save.player.z);
    zoom = baseZoom;
    camera.position.set(save.player.x, 0, save.player.z).addScaledVector(CAMERA_OFFSET, zoom);
    camera.lookAt(save.player.x, 0.8, save.player.z);
    ui.world(day ? `Daily dungeon: ${twistInfo(day.twist).name}` : save.cycle ? `${info.name} NG+${save.cycle}` : info.name, info.color);
    ui.timer(day ? clock(0) : null);
    refreshStats();
    persist();
    loading = false;
    last = performance.now();
    ui.fade(false);
    if (day) {
      showBanner(`${worldInfo(day.world).name} dungeon`);
      showNotice(h('span', null, h('strong', null, `${twistInfo(day.twist).name}: `), `${twistInfo(day.twist).text.toLowerCase()}. Beat the boss in the last room, fast!`));
    } else if (arrival) showBanner(info.name);
  }

  // ---- the daily dungeon ----------------------------------------------------

  let run = null; // { key, time, done } while in the dungeon

  // Open once Thornback has fallen, and for good: New Game+ (which starts the
  // bosses again) keeps it open, with every world's creatures.
  const dungeonOpen = () => Boolean(save.bosses.forest) || save.cycle > 0;

  function todaysDungeon() {
    return dungeonOfDay(dayKey(), save.cycle > 0 ? WORLDS.map((w) => w.id) : unlockedWorlds(save.bosses));
  }

  /** The line on the portal's sign: today's twist and today's best time. */
  function dungeonLine() {
    const today = todaysDungeon();
    const best = save.dungeon?.day === today.key && save.dungeon.today ? `, best ${clock(save.dungeon.today)}` : '';
    return `Today: ${twistInfo(today.twist).name}${best}`;
  }

  /** A camp in every fight room: more and stronger further in; the twist can double them. */
  function dungeonEnemies(day, module) {
    const rng = seeded(day.layout.walls.length * 31 + 17);
    const out = [];
    const fights = day.layout.rooms.filter((r) => r.kind === 'fight');
    fights.forEach((room, i) => {
      const band = module.zoneKinds[Math.min(module.zoneKinds.length - 1, Math.floor((i * module.zoneKinds.length) / fights.length))];
      const count = (3 + Math.floor(rng() * 2) + Math.floor(i / 2)) * (day.twist === 'swarm' ? 2 : 1);
      for (let k = 0; k < count; k += 1) {
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(rng()) * (room.r - 1.8);
        const kind = band[Math.floor(rng() * band.length)];
        const e = createEnemy({ id: `d${i}-${k}`, camp: `room-${i}`, kind, level: Math.max(1, save.level - 1 + Math.floor(i / 2)), x: room.x + Math.cos(a) * d, z: room.z + Math.sin(a) * d }, module.kinds[kind]);
        if (day.twist === 'frenzy') e.speed *= 1.4;
        out.push(e);
      }
    });
    return out;
  }

  /** The boss of the dungeon is down: the time, the records, the rewards, and the way out opens. */
  function dungeonCleared(e) {
    run.done = true;
    const before = save.dungeon ?? {};
    const records = recordClear(before, run.key, run.time);
    save.dungeon = { ...records, chest: before.chest ?? null };
    const newBest = !before.best || run.time < before.best;
    const newToday = before.day !== run.key || !before.today || run.time < before.today;
    // Two finds of the day's world, rare or better.
    for (let i = 0; i < 2; i += 1) dropLoot(chestLoot(world.loot, save.cycle).item, e.x + (i - 0.5) * 1.8, e.z + 1.2);
    gainShards(2 + save.cycle, e);
    gainRune(rollRune(save.cycle), e);
    for (const g of world.gates) if (g.exit) g.setOpen(true, 'Back to the forest');
    ui.boss(null);
    sfx.victory();
    persist();
    setTimeout(() => {
      if (panel || disposed || !openPanel('dungeon-done')) return;
      const row = (label, value, mark) => h('div', { class: `ar-statrow${mark ? ' is-record' : ''}` }, h('span', null, label), h('strong', null, value), h('span', null, mark ? 'New!' : ''));
      mountNodes(
        overlay,
        h(
          'div',
          { class: 'ar-panel ar-panel--small ar-dungeondone', role: 'dialog', 'aria-label': 'Dungeon cleared' },
          h('h2', { class: 'ar-panel__title' }, 'Dungeon cleared!'),
          h('p', { class: 'ar-dungeondone__time' }, clock(run.time)),
          row('Best today', clock(records.today), newToday && before.day === run.key),
          row('Best ever', clock(records.best), newBest && Boolean(before.best)),
          row('Twist', twistInfo(world.twist).name),
          h('p', { class: 'ar-panel__note' }, 'Your finds are by the boss. A gate back to the forest has opened. Tomorrow brings a new dungeon.'),
          h('div', { class: 'ar-panel__buttons' }, h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: () => (closePanel(), loadWorld('forest', arrivalIn('forest', DUNGEON_ID))) }, 'Back to the forest'), h('button', { class: 'ar-btn', type: 'button', onclick: closePanel }, 'Collect my finds')),
        ),
      );
    }, 1400);
  }

  function unloadWorld() {
    fight?.dispose();
    fight = null;
    clearBlasts();
    resetMoving();
    ui.boss(null);
    for (const list of [bolts, shots, effects, loot]) {
      for (const x of list) dispose(x.mesh ?? x.group);
      list.length = 0;
    }
    ui.clearPops();
    if (!world) return;
    world.scene.remove(player.group);
    dispose(world.scene);
    world = null;
    enemies = [];
    boss = null;
    camps = [];
  }

  function buildGates(scene, id, look, obstacles, layout) {
    const gates = [];
    const add = (spec) => {
      const gate = portalGate({ ...spec, stone: look.stone });
      scene.add(gate.group, gate.sign.sprite);
      obstacles.push(...gate.obstacles);
      // Keep the gate object itself: its "open" changes when a boss falls.
      Object.assign(gate, { x: spec.x, z: spec.z, to: spec.to, colour: spec.colour, exit: Boolean(spec.exit) });
      gates.push(gate);
    };
    if (id === DUNGEON_ID) {
      const home = worldInfo('forest');
      const { leave, gate } = layout;
      add({ x: leave.x, z: leave.z, facing: leave.facing, to: 'forest', colour: home.color, title: 'Leave the dungeon', line: 'The run ends', open: true });
      add({ x: gate.x, z: gate.z, facing: Math.atan2(Math.cos(gate.angle), Math.sin(gate.angle)), to: 'forest', colour: home.color, title: 'Way out', line: 'Opens when the boss is down', open: false, exit: true });
      return gates;
    }
    const next = nextWorld(id);
    if (next) {
      const gate = layoutFor(id).gate;
      add({ x: gate.x, z: gate.z, facing: Math.atan2(gate.x, gate.z), to: next.id, colour: next.color, title: next.name, line: gateLine(next.id), open: isUnlocked(next.id, save.bosses) });
    } else if (save.cycle < MAX_CYCLE) {
      // Behind the last boss: the way into the next New Game+ round.
      const gate = layoutFor(id).gate;
      add({ x: gate.x, z: gate.z, facing: Math.atan2(gate.x, gate.z), to: NG_PLUS, colour: '#ffd35a', title: `New Game+ ${save.cycle + 1}`, line: save.bosses[id] ? `Enemies ${45 * (save.cycle + 1)} levels stronger` : `Defeat ${worldInfo(id).boss.replace(/^The /, 'the ')} to open`, open: Boolean(save.bosses[id]) });
    } else {
      // The last round: an arch that never opens, so nobody waits for a portal.
      const gate = layoutFor(id).gate;
      add({ x: gate.x, z: gate.z, facing: Math.atan2(gate.x, gate.z), to: FINALE, colour: '#ffd35a', title: 'The last round', line: finaleLine(), open: false });
    }
    if (id === 'forest') {
      for (const g of forestGates()) {
        const w = worldInfo(g.world);
        add({ x: g.x, z: g.z, facing: Math.atan2(g.x, g.z), to: w.id, colour: w.color, title: w.name, line: gateLine(w.id), open: isUnlocked(w.id, save.bosses) });
      }
      // The daily dungeon, once the forest's boss is beaten.
      const opened = dungeonOpen();
      add({ x: DUNGEON_GATE.x, z: DUNGEON_GATE.z, facing: 0, to: DUNGEON_ID, colour: '#ffb35a', title: 'Daily dungeon', line: opened ? dungeonLine() : 'Defeat Thornback to open', open: opened });
    } else {
      const home = worldInfo('forest');
      add({ x: HOME_GATE.x, z: HOME_GATE.z, facing: Math.atan2(HOME_GATE.x, HOME_GATE.z), to: 'forest', colour: home.color, title: home.name, line: 'Home: the merchant and all gates', open: true });
    }
    return gates;
  }

  /** The arch behind the last boss in the last round. */
  function finaleLine() {
    return save.bosses.volcano ? 'You finished the game' : `Defeat ${worldInfo('volcano').boss.replace(/^The /, 'the ')} to finish the game`;
  }

  function gateLine(id) {
    const w = worldInfo(id);
    if (isUnlocked(id, save.bosses)) return `Levels ${w.levels[0] + levelLift()} to ${w.levels[1] + levelLift()}`;
    const before = WORLDS[WORLDS.indexOf(w) - 1];
    return `Defeat ${before.boss.replace(/^The /, 'the ')} to open`;
  }

  /** Where the hero comes out: in the forest, in front of the gate of the world left; elsewhere in the clearing. */
  function arrivalIn(to, from) {
    if (to === DUNGEON_ID) return { ...todaysDungeon().layout.arrival };
    if (to === 'forest' && from === DUNGEON_ID) return { x: DUNGEON_GATE.x, z: DUNGEON_GATE.z - 1.8, facing: Math.PI };
    if (to === 'forest') {
      const g = forestGates().find((x) => x.world === from);
      if (g) return { x: g.x * 0.62, z: g.z * 0.62, facing: Math.atan2(g.x, g.z) + Math.PI };
      return { x: 0, z: 0, facing: Math.PI };
    }
    return { x: -1.5, z: 1.5, facing: Math.PI };
  }

  function checkGates() {
    for (const gate of world.gates) {
      if (!gate.open) continue;
      const d = Math.hypot(save.player.x - gate.x, save.player.z - gate.z);
      if (gate.to === NG_PLUS) {
        // Asks first; asks again only after stepping out and back in.
        if (d < 0.95 && gate.armed !== false) {
          gate.armed = false;
          offerNewGamePlus();
        } else if (d > 2.5) gate.armed = true;
        continue;
      }
      if (d < 0.95) {
        sfx.portal();
        loadWorld(gate.to, arrivalIn(gate.to, world.id));
        return;
      }
    }
  }

  // ---- loop -----------------------------------------------------------------
  let last = performance.now();
  let raf = requestAnimationFrame(loop);
  let frameCount = 0;
  let disposed = false;
  const tmp = new THREE.Vector3();

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const frameTime = (now - last) / 1000;
    const dt = Math.min(0.05, frameTime);
    last = now;
    if (!world) return;
    if (panel || loading) {
      // Paused: nothing moves, so the world is drawn once and left (the 3D
      // figure in a screen has the GPU to itself).
      if (!stillDrawn || loading) render(dt);
      stillDrawn = !loading;
      return;
    }
    stillDrawn = false;
    update(dt);
    render(dt);
    adaptQuality(frameTime);
  }

  // Frames over the last second: below about 45 per second the picture gets a
  // little softer (down to 1 pixel per CSS pixel); after five smooth seconds
  // it gets sharper again.
  let quality = { time: 0, frames: 0, smooth: 0 };
  function adaptQuality(frameTime) {
    if (frameTime > 0.25) return; // a hiccup (tab switch, loading), not the speed
    quality.time += frameTime;
    quality.frames += 1;
    if (quality.time < 1) return;
    const fps = quality.frames / quality.time;
    quality = { time: 0, frames: 0, smooth: fps > 56 ? quality.smooth + 1 : 0 };
    let next = pixelRatio;
    if (fps < 45 && pixelRatio > 1) next = Math.max(1, pixelRatio - 0.25);
    else if (quality.smooth >= 5 && pixelRatio < maxRatio) next = Math.min(maxRatio, pixelRatio + 0.25);
    if (next !== pixelRatio) {
      pixelRatio = next;
      quality.smooth = 0;
      renderer.setPixelRatio(pixelRatio);
      resize();
    }
  }

  function update(dt) {
    const me = save.player;
    save.playTime += dt;
    sinceSave += dt;
    if (sinceSave > AUTOSAVE_EVERY && changed) persist();

    // Move.
    const dir = input.direction();
    const moving = Math.hypot(dir.x, dir.z) > 0;
    if (moving) {
      if (!moved) {
        moved = true;
        ui.hideHint();
      }
      const speed = stats.speed * (poolSlow.left > 0 ? poolSlow.factor : 1); // a boss's pool slows
      me.x += dir.x * speed * dt;
      me.z += dir.z * speed * dt;
      pushOut(me, PLAYER_RADIUS, world.obstacles);
      keepInWorld(me, PLAYER_RADIUS, world.edge);
      me.facing = turnTowards(me.facing, Math.atan2(dir.x, dir.z), dt * 12);
      walk += dt * 10 * Math.hypot(dir.x, dir.z);
      changed = true;
      checkGates();
      if (loading) return;
    }
    if (world.twist !== 'drought') save.hp = Math.min(stats.maxHp, save.hp + stats.regen * dt); // the twist "No healing"
    if (run && !run.done) {
      run.time += dt;
      ui.timer(clock(run.time));
    }
    poolSlow.left -= dt;

    // Stepping into the boss's ring starts the fight and seals the ring.
    if (boss.hp > 0 && !fight.active && distance(me, world.layout.boss) < ARENA_RADIUS - 0.8) {
      fight.start();
      ui.boss(boss);
    }
    if (fight.active) fight.confine(me, PLAYER_RADIUS + 0.3); // the sealed ring holds the hero in
    // Chests open when you walk up to them.
    for (const chest of world.chests) if (!chest.opened && distance(me, chest) < 1.7) openChest(chest);
    // Uncover the map around the hero.
    exploreIn -= dt;
    if (exploreIn <= 0) {
      exploreIn = 0.4;
      if (explore(explored, me.x, me.z) && !world.day) save.maps[world.id] = writeExplored(explored); // the dungeon changes daily: its map is not kept
    }

    // Attack whatever is nearest and in reach.
    cooldown -= dt;
    swingT = Math.max(0, swingT - dt);
    const targets = stats.melee ? nearestN(me, enemies.filter((e) => distance(me, e) <= stats.range + e.radius), Infinity, 1) : nearestN(me, enemies, stats.range, stats.targets);
    if (targets.length && cooldown <= 0) {
      cooldown = stats.cooldown;
      if (stats.melee) swing(targets[0]);
      else attack(targets);
    }
    if (targets.length && !moving) me.facing = turnTowards(me.facing, Math.atan2(targets[0].x - me.x, targets[0].z - me.z), dt * 10);

    for (const e of enemies) updateEnemy(e, dt);
    separate();
    updateBolts(dt);
    updateShots(dt);
    fight.update(dt);
    updateBlasts(dt);
    tickTextures(dt);
    if (!fight.active && boss.hp > 0 && ui.bossShown) ui.boss(null);
    updateLoot(dt);

    // The merchant: a button when close enough.
    const nearMerchant = world.merchant && Math.hypot(me.x - MERCHANT.x, me.z - MERCHANT.z) < 3.3;
    ui.merchant(nearMerchant);
    updateHud();
  }

  // ---- attacks --------------------------------------------------------------

  function attack(targets) {
    const colour = WEAPONS[save.equipped].color;
    player.hand.rotation.x = -0.6; // a little flick, eased back in render()
    const from = player.tip.getWorldPosition(new THREE.Vector3());
    if (stats.beam) {
      // A sunbeam: every enemy on the line from the hero through the target, to the end of the range.
      const me = save.player;
      const dx = targets[0].x - me.x;
      const dz = targets[0].z - me.z;
      const d = Math.hypot(dx, dz) || 1;
      const end = new THREE.Vector3(me.x + (dx / d) * stats.range, 0.8, me.z + (dz / d) * stats.range);
      const line = lightning([from, end], colour);
      world.scene.add(line);
      effects.push({ mesh: line, age: 0, life: 0.2, kind: 'line' });
      for (const e of onLine(me, dx / d, dz / d, 0, stats.range, 0.9)) hitEnemy(e, stats.hit);
      return;
    }
    if (stats.chains) {
      const chain = chainTargets(targets[0], enemies, stats.chains, stats.chainRange);
      const line = lightning([from, ...chain.map((e) => new THREE.Vector3(e.x, 0.8, e.z))], colour);
      world.scene.add(line);
      effects.push({ mesh: line, age: 0, life: 0.18, kind: 'line' });
      chain.forEach((e, i) => hitEnemy(e, Math.max(1, Math.round(stats.hit * stats.falloff ** i))));
      return;
    }
    for (const target of targets) {
      const mesh = bolt(colour, stats.splash ? 1.5 : 1);
      mesh.position.copy(from);
      world.scene.add(mesh);
      bolts.push({ mesh, target, damage: stats.hit, splash: stats.splash, pierce: stats.pierce, from: { x: save.player.x, z: save.player.z }, speed: stats.splash ? 14 : 18, aim: new THREE.Vector3(target.x, 0.6, target.z) });
    }
  }

  /** Living enemies near a line: from `p` along the unit direction (dx, dz), between `from` and `to` metres, within `width` (plus their size). Nearest first. */
  function onLine(p, dx, dz, from, to, width) {
    return enemies
      .filter((e) => e.hp > 0)
      .map((e) => ({ e, t: (e.x - p.x) * dx + (e.z - p.z) * dz, off: Math.abs((e.x - p.x) * dz - (e.z - p.z) * dx) }))
      .filter((o) => o.t >= from && o.t <= to && o.off <= width + o.e.radius * 0.5)
      .sort((a, b) => a.t - b.t)
      .map((o) => o.e);
  }

  function updateBolts(dt) {
    for (const b of [...bolts]) {
      if (b.target.hp > 0) b.aim.set(b.target.x, 0.6, b.target.z);
      tmp.subVectors(b.aim, b.mesh.position);
      const d = tmp.length();
      const step = b.speed * dt;
      if (d <= step + (b.target.hp > 0 ? b.target.radius * 0.6 : 0.1)) {
        land(b);
        remove(bolts, b);
      } else {
        b.mesh.position.addScaledVector(tmp, step / d);
      }
    }
  }

  function land(b) {
    const where = { x: b.aim.x, z: b.aim.z };
    if (b.target.hp > 0) hitEnemy(b.target, b.damage);
    if (b.pierce) {
      // Piercing bolts fly on through the enemies behind the target.
      const dx = where.x - b.from.x;
      const dz = where.z - b.from.z;
      const d = Math.hypot(dx, dz) || 1;
      const behind = onLine(b.from, dx / d, dz / d, d + 0.1, d + 5, 0.8).filter((e) => e !== b.target).slice(0, b.pierce);
      for (const e of behind) hitEnemy(e, Math.max(1, Math.round(b.damage * 0.7)));
      if (behind.length) {
        const last = behind[behind.length - 1];
        const line = lightning([new THREE.Vector3(where.x, 0.6, where.z), new THREE.Vector3(last.x, 0.6, last.z)], WEAPONS[save.equipped].color);
        world.scene.add(line);
        effects.push({ mesh: line, age: 0, life: 0.15, kind: 'line' });
      }
    }
    if (b.splash) {
      for (const e of within(where, enemies, b.splash.radius)) if (e !== b.target) hitEnemy(e, Math.max(1, Math.round(b.damage * b.splash.share)));
      addRing(where, WEAPONS[save.equipped].color, b.splash.radius, 0.35);
    }
  }

  function addRing(where, colour, radius, life) {
    const ring = splashRing(colour, radius);
    ring.position.x = where.x;
    ring.position.z = where.z;
    ring.scale.setScalar(0.3);
    world.scene.add(ring);
    effects.push({ mesh: ring, age: 0, life, kind: 'ring' });
  }

  function hitEnemy(e, raw, plain = false) {
    if (e.hp <= 0) return;
    if (plain) {
      // Thorns, burning, poison, bleeding: no crits or bonuses, no immunity check.
      const damage = Math.max(1, Math.round(raw));
      e.hp -= damage;
      if (plain === true) e.flash = 0.12;
      pop(short(damage), e.x, e.height, e.z, plain === true ? 'ar-pop--hit' : `ar-pop--dot ar-pop--${plain}`);
      if (e.hp <= 0) defeat(e);
      return;
    }
    if (e.boss && !fight.active) {
      // Only inside its ring: step in to fight it.
      if (!e.immuneShown || performance.now() - e.immuneShown > 1200) {
        e.immuneShown = performance.now();
        pop('Step into the ring', e.x, e.height, e.z, 'ar-pop--gold');
      }
      return;
    }
    let damage = raw;
    if (e.dazed > 0) damage *= 1.5; // a dazed boss takes more
    if ((e.boss || e.elite) && stats.slayer) damage *= 1 + stats.slayer; // perk: Giant slayer
    if (stats.shatter && e.slowLeft > 0) damage *= 1 + stats.shatter; // weapon: shatter / frostbite
    if (e.elite === 'armoured') damage *= ELITE.armour;
    if (world.twist === 'glass') damage *= 2; // dungeon twist: Glass cannon
    const crit = stats.crit > 0 && Math.random() < stats.crit; // perk: Keen eye
    if (crit) damage *= 2;
    damage = Math.max(1, Math.round(damage));
    e.hp -= damage;
    e.flash = 0.12;
    pop(crit ? `${short(damage)}!` : short(damage), e.x, e.height, e.z, crit ? 'ar-pop--crit' : 'ar-pop--hit');
    afflict(e, damage);
    provoke(e);
    if (e.hp <= 0) defeat(e);
  }

  /** What the weapon does to an enemy it hits besides damage: slow, stop, burn/poison/bleed, and healing the hero. */
  function afflict(e, damage) {
    if (stats.slow) {
      e.slowLeft = stats.slow.time;
      e.slowFactor = e.boss ? stats.slow.factor / 2 : stats.slow.factor; // bosses shrug off half
    }
    if (stats.stun && !e.boss) e.stunLeft = Math.max(e.stunLeft ?? 0, stats.stun);
    if (stats.dot) {
      // Damage over time adds up: what is left of the last one plus this one, over the full time again.
      const left = e.dot ? e.dot.dps * e.dot.left : 0;
      const total = left + damage * stats.dot.share;
      e.dot = { dps: total / stats.dot.time, left: stats.dot.time, kind: stats.dot.kind, tick: e.dot?.tick ?? 0.5, owed: e.dot?.owed ?? 0 };
    }
    if (stats.lifesteal && save.hp > 0) save.hp = Math.min(stats.maxHp, save.hp + damage * stats.lifesteal);
  }

  /** Burning, poison and bleeding tick twice a second; slows and stops wear off. */
  function updateAfflictions(e, dt) {
    if (e.slowLeft > 0) e.slowLeft -= dt;
    if (e.stunLeft > 0) e.stunLeft -= dt;
    if (!e.dot) return;
    if (e.boss && !fight.active) {
      e.dot = null;
      return;
    }
    const step = Math.min(dt, e.dot.left);
    e.dot.left -= dt;
    e.dot.owed += e.dot.dps * step;
    e.dot.tick -= dt;
    if (e.dot.tick <= 0 || e.dot.left <= 0) {
      e.dot.tick = 0.5;
      const kind = e.dot.kind;
      const owed = e.dot.owed;
      e.dot.owed = 0;
      if (e.dot.left <= 0) e.dot = null;
      if (owed >= 0.5) hitEnemy(e, owed, kind);
    }
  }

  /** Being hit wakes the enemy and the rest of its camp. */
  function provoke(e) {
    for (const other of enemies) {
      if (other.camp === e.camp && other.hp > 0 && other.state === 'idle') {
        other.state = 'chase';
        announce(other);
      }
    }
    if (e.hp > 0 && e.state !== 'chase') {
      e.state = 'chase';
      announce(e);
    }
  }

  /** Explosive elites: a red circle fills, then it goes off. */
  function updateBlasts(dt) {
    for (const b of [...blasts]) {
      b.left -= dt;
      b.warn.fill.scale.setScalar(Math.max(0.05, 1 - b.left / ELITE.blast.delay));
      if (b.left > 0) continue;
      b.warn.group.parent?.remove(b.warn.group);
      dispose(b.warn.group);
      blasts.splice(blasts.indexOf(b), 1);
      addRing(b, '#ffa040', ELITE.blast.radius, 0.45);
      shake();
      sfx.slam?.();
      if (distance(save.player, b) < ELITE.blast.radius + PLAYER_RADIUS) hurtPlayer(b.damage);
    }
  }

  function clearBlasts() {
    for (const b of blasts) {
      b.warn.group.parent?.remove(b.warn.group);
      dispose(b.warn.group);
    }
    blasts.length = 0;
  }

  /** An elite says what it is when the fight starts. */
  function announce(e) {
    if (!e.elite || e.announced) return;
    e.announced = true;
    pop(`★ ${eliteTrait(e.elite).name}`, e.x, e.height + 0.6, e.z, 'ar-pop--elite');
  }

  /** A melee swing: the target and others in front of the hero inside the arc; the hammer also shakes the ground. */
  function swing(target) {
    const me = save.player;
    const face = Math.atan2(target.x - me.x, target.z - me.z);
    me.facing = face;
    swingT = 0.28;
    const half = (stats.arc * Math.PI) / 360;
    const inArc = enemies
      .filter((e) => e.hp > 0 && e !== target && distance(me, e) <= stats.range + e.radius)
      .filter((e) => Math.abs(angleDiff(Math.atan2(e.x - me.x, e.z - me.z), face)) <= half)
      .sort((a, b) => distance(me, a) - distance(me, b))
      .slice(0, stats.targets - 1);
    const hit = [target, ...inArc];
    const colour = WEAPONS[save.equipped].color;
    const arc = slashArc(colour, stats.range + 0.6, Math.max(stats.arc, 60));
    const holder = new THREE.Group();
    holder.add(arc);
    holder.position.set(me.x, 0, me.z);
    holder.rotation.y = face + Math.PI;
    world.scene.add(holder);
    effects.push({ mesh: holder, fade: arc.material, age: 0, life: 0.22, kind: 'slash' });
    sfx.swing();
    const shaken = stats.splash ? within(target, enemies, stats.splash.radius).filter((e) => !hit.includes(e)) : [];
    for (const e of hit) hitEnemy(e, stats.hit);
    if (stats.splash) {
      for (const e of shaken) hitEnemy(e, Math.max(1, Math.round(stats.hit * stats.splash.share)));
      addRing(target, colour, stats.splash.radius, 0.35);
      shake();
    }
    if (stats.knockback) {
      for (const e of [...hit, ...shaken]) {
        if (e.hp <= 0 || e.boss) continue;
        const d = distance(me, e) || 1;
        e.x += ((e.x - me.x) / d) * stats.knockback;
        e.z += ((e.z - me.z) / d) * stats.knockback;
        pushOut(e, e.radius, world.obstacles);
        keepInWorld(e, e.radius, world.edge);
      }
    }
  }

  function defeat(e) {
    e.hp = 0;
    e.dot = null;
    e.slowLeft = e.stunLeft = 0;
    e.state = 'dead';
    e.dying = 0.0001;
    e.respawnIn = world.day ? Infinity : e.boss ? BOSS_RESPAWN : RESPAWN_TIME;
    e.bar.group.visible = e.label.sprite.visible = false;
    save.kills += 1;
    const share = e.boss && world.day ? DUNGEON_BOSS_SHARE : 1; // the dungeon's boss can be fought every run: a smaller reward
    const gold = Math.round(goldReward(e, e.level, Math.random, stats.luck, e.boss) * (1 + stats.goldFind) * share);
    save.gold += gold;
    pop(`+${short(gold)}`, e.x, e.height - 0.5, e.z, 'ar-pop--gold');
    sfx.coins();
    gainXp(Math.round(xpReward(e, e.level, save.level, e.boss) * share));
    if (stats.leech) save.hp = Math.min(stats.maxHp, save.hp + stats.maxHp * stats.leech); // perk: Bloodthirst
    if (!e.summoned) gainMastery(masteryGain({ boss: e.boss, elite: Boolean(e.elite) }));
    if (e.boss) {
      if (world.day) dungeonCleared(e);
      else bossDefeated(e);
    } else if (!e.summoned) {
      const tier = tierOf(world.loot ?? world.id, save.cycle);
      const drop = rollDrop(e.kindId, save.weapons, save.misses);
      save.misses = drop.misses;
      if (drop.weapon) foundWeapon(drop.weapon, tier);
      else {
        // A stronger copy of a weapon you have: lifts it to this world's tier.
        const copy = rollTierDrop(tier, save.tiers, [save.equipped, save.second], save.misses.tier ?? 0, { elite: Boolean(e.elite) });
        save.misses.tier = copy.misses;
        if (copy.weapon) foundWeapon(copy.weapon, copy.tier);
      }
      if (e.elite) {
        if (Math.random() < 0.25) gainShards(1, e);
        if (Math.random() < 0.12) gainRune(rollRune(save.cycle), e);
      }
      // An elite always leaves something, often rare or better.
      const item = e.elite
        ? Math.random() < 0.5
          ? chestLoot(world.loot ?? world.id, save.cycle).item
          : (rollEnemyDrop(world.loot ?? world.id, { heavy: true, luck: stats.luck + 60, cycle: save.cycle }) ?? chestLoot(world.loot ?? world.id, save.cycle).item)
        : rollEnemyDrop(world.loot ?? world.id, { heavy: e.heavy, luck: stats.luck, cycle: save.cycle });
      if (item) dropLoot(item, e.x, e.z);
    }
    if (e.elite === 'splitting') {
      for (let i = 0; i < ELITE.split.count; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const copy = createEnemy({ id: `${e.id}-split-${i}-${Math.random().toString(36).slice(2, 6)}`, camp: e.camp, kind: e.kindId, level: Math.max(1, e.level - ELITE.split.levelDown), x: e.x + Math.cos(a) * 1.2, z: e.z + Math.sin(a) * 1.2 }, world.module.kinds[e.kindId], false, { elite: false, scale: ELITE.split.scale });
        copy.summoned = true; // no loot, gone after
        copy.state = 'chase';
        copy.age = 0;
        enemies.push(copy);
      }
    }
    if (e.elite === 'explosive') {
      const warn = slamWarning(ELITE.blast.radius);
      warn.group.position.set(e.x, 0, e.z);
      world.scene.add(warn.group);
      blasts.push({ x: e.x, z: e.z, left: ELITE.blast.delay, damage: e.damage * ELITE.blast.damage, warn });
    }
    changed = true;
  }

  function bossDefeated(e) {
    const first = !save.bosses[world.id];
    const dungeonWasOpen = dungeonOpen();
    save.bosses[world.id] = (save.bosses[world.id] ?? 0) + 1;
    const drop = rollBossDrop(world.id, save.bossMisses[world.id] ?? 0, Math.random, save.cycle);
    save.bossMisses[world.id] = drop.misses;
    drop.items.forEach((id, i) => dropLoot(id, e.x + (i - 0.5) * 1.6, e.z + 1));
    ui.boss(null);
    sfx.victory();
    gainShards(3 + save.cycle, e);
    gainRune(rollRune(save.cycle), e);
    const next = nextWorld(world.id);
    // Its own weapon: a quarter of the time at first, likelier with every try.
    const tier = tierOf(world.id, save.cycle);
    const sig = rollSignature(world.id, tier, save.tiers, save.misses[`sig:${world.id}`] ?? 0);
    save.misses[`sig:${world.id}`] = sig.misses;
    if (sig.weapon) setTimeout(() => world && foundWeapon(sig.weapon, tier), first && next ? 4500 : 2200);
    if (first && next) {
      for (const g of world.gates) if (g.to === next.id) g.setOpen(true, gateLine(next.id));
      // Thornback opens the daily dungeon too, right away (its portal is in this clearing).
      const dungeonNow = !dungeonWasOpen && dungeonOpen();
      if (dungeonNow) for (const g of world.gates) if (g.to === DUNGEON_ID) g.setOpen(true, dungeonLine());
      showBanner(`${e.name} defeated!`);
      setTimeout(() => showNotice(h('span', null, dungeonNow ? `The gate to the ${next.name} is open, and so is the portal to the daily dungeon, south of the clearing.` : `The gate to the ${next.name} is open.`)), 1800);
    } else {
      showBanner(`${e.name} defeated!`);
      if (!next && save.cycle < MAX_CYCLE) {
        for (const g of world.gates) if (g.to === NG_PLUS) g.setOpen(true, `Enemies ${45 * (save.cycle + 1)} levels stronger`);
        if (first) setTimeout(() => offerNewGamePlus(), 2600);
      } else if (!next) {
        for (const g of world.gates) if (g.to === FINALE) g.setOpen(false, finaleLine());
        if (first) setTimeout(() => offerNewGamePlus(), 2600);
      }
    }
    persist();
  }

  /** After the last boss: the same worlds again, with stronger enemies and stronger loot. */
  function offerNewGamePlus() {
    if (!world) return;
    if (panel) {
      // Another screen is open (a perk to choose after the boss's experience): ask once it closes.
      offerAfterPanel = true;
      return;
    }
    if (save.cycle >= MAX_CYCLE) return showFinale();
    if (!openPanel('ngplus')) return;
    const round = save.cycle + 1;
    mountNodes(
      overlay,
      h(
        'div',
        { class: 'ar-panel ar-panel--small', role: 'dialog', 'aria-label': 'New Game+' },
        h('h2', { class: 'ar-panel__title' }, 'All bosses defeated!'),
        h('p', null, `Start New Game+ ${round}: back to the forest, where every enemy is ${45 * round} levels stronger and drops stronger gear. You keep your level, gold, weapons and equipment.`),
        h('div', { class: 'ar-panel__buttons' }, h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: startNewGamePlus }, `Start New Game+ ${round}`), h('button', { class: 'ar-btn', type: 'button', onclick: closePanel }, 'Not yet')),
        h('p', { class: 'ar-panel__note' }, 'Later: through the golden portal behind the boss, or in the settings.'),
      ),
    );
  }

  /** The last boss of the last round is down: the game is finished. */
  function showFinale() {
    if (!openPanel('finale')) return;
    sfx.victory();
    mountNodes(
      overlay,
      h(
        'div',
        { class: 'ar-panel ar-panel--small', role: 'dialog', 'aria-label': 'You finished Arena' },
        h('h2', { class: 'ar-panel__title' }, 'You finished Arena!'),
        h('p', null, `New Game+ ${MAX_CYCLE} was the last round, and every boss in it is beaten. There is no portal further: this is the end of the road.`),
        h('p', null, 'You can keep playing: the worlds, the daily dungeon, your gear and your weapons stay as they are.'),
        h('div', { class: 'ar-panel__buttons' }, h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: closePanel }, 'Keep playing')),
      ),
    );
  }

  async function startNewGamePlus() {
    if (save.cycle >= MAX_CYCLE) return;
    closePanel();
    save.cycle += 1;
    save.bosses = {};
    save.bossMisses = {};
    save.chests = {};
    save.hp = stats.maxHp;
    await loadWorld('forest', { x: 0, z: 0, facing: Math.PI });
    showBanner(`New Game+ ${save.cycle}`);
  }

  /** New Game+ lifts every enemy by 45 levels per round. */
  function levelLift() {
    return 45 * (save.cycle ?? 0);
  }

  function openLid(model) {
    model.lid.rotation.x = -1.9;
    model.glint.visible = false;
  }

  function openChest(chest) {
    chest.opened = true;
    openLid(chest.model);
    if (world.day) save.dungeon = { ...(save.dungeon ?? {}), chest: world.day.key };
    else (save.chests[world.id] ??= []).push(chest.id);
    const loot = chestLoot(world.loot, save.cycle);
    loot.gold = Math.round(loot.gold * (1 + stats.goldFind));
    save.gold += loot.gold;
    pop(`+${short(loot.gold)}`, chest.x, 1.8, chest.z, 'ar-pop--gold');
    dropLoot(loot.item, chest.x + Math.sin(chest.model.group.rotation.y) * 1.4, chest.z + Math.cos(chest.model.group.rotation.y) * 1.4);
    if (Math.random() < 0.4) gainShards(1, chest);
    if (Math.random() < 0.2) gainRune(rollRune(save.cycle), chest);
    showBanner('Treasure chest!');
    sfx.pickup(true);
    persist();
  }

  function shake() {
    frame.classList.remove('is-shaking');
    void frame.offsetWidth;
    frame.classList.add('is-shaking');
  }

  function gainXp(amount) {
    save.xp += Math.round(amount * (1 + stats.xpFind)); // perk: Scholar
    let up = false;
    while (save.xp >= xpToNext(save.level) && save.level < MAX_LEVEL) {
      save.xp -= xpToNext(save.level);
      save.level += 1;
      up = true;
    }
    if (up) {
      refreshStats();
      save.hp = stats.maxHp;
      showBanner(`Level ${save.level}`);
      sfx.levelUp();
      for (const e of enemies) e.rated = null; // level colours change
      persist();
      // Every 5 levels: a perk to choose (a moment after the banner).
      if (perksPending(save.level, save.perks) > 0 && save.level % PERK_EVERY === 0) setTimeout(() => !panel && !disposed && choosePerk(), 1400);
    }
  }

  // ---- loot -----------------------------------------------------------------

  function dropLoot(id, x, z) {
    const item = getItem(id);
    const drop = lootDrop(RARITIES[item.rarity].color);
    drop.group.position.set(x, 0, z);
    world.scene.add(drop.group);
    loot.push({ id, x, z, group: drop.group, item: drop.item, age: 0 });
  }

  function updateLoot(dt) {
    const me = save.player;
    for (const l of [...loot]) {
      l.age += dt;
      l.item.rotation.y += dt * 2;
      l.item.position.y = 0.6 + Math.sin(l.age * 3) * 0.12;
      const d = Math.hypot(me.x - l.x, me.z - l.z);
      if (d < MAGNET_RADIUS && l.age > 0.4) {
        const k = Math.min(1, (dt * 8) / Math.max(d, 0.01));
        l.x += (me.x - l.x) * k;
        l.z += (me.z - l.z) * k;
        l.group.position.set(l.x, 0, l.z);
      }
      if (d < PICKUP_RADIUS && l.age > 0.4) {
        pickUp(l.id);
        remove(loot, l);
      } else if (l.age > 120) {
        remove(loot, l);
      }
    }
  }

  function pickUp(id) {
    const item = getItem(id);
    if (save.items.includes(id)) {
      const value = sellValue(id);
      save.gold += value;
      pop(`${item.name}: sold for ${short(value)}`, save.player.x, 2.6, save.player.z, 'ar-pop--gold');
      sfx.coins();
    } else {
      save.items.push(id);
      sfx.pickup(item.rarity !== 'common');
      if (item.rarity === 'epic' || item.rarity === 'legendary') showBanner(`${RARITIES[item.rarity].name}: ${item.name}`);
      showNotice(
        h('span', { class: 'ar-notice__dot', style: { background: RARITIES[item.rarity].color } }),
        h('span', null, item.name),
        h('button', { class: 'ar-btn ar-btn--small ar-btn--primary', type: 'button', onclick: () => openHero(item.slot, id) }, 'Look'),
      );
    }
    persist();
  }

  /** A weapon found: new, or a stronger copy that lifts yours to its tier (upgrades, mastery and rune stay). */
  function foundWeapon(id, tier) {
    const w = WEAPONS[id];
    const had = save.weapons[id] !== undefined;
    if (had && (save.tiers[id] ?? 1) >= tier) return;
    const before = save.tiers[id] ?? 1;
    save.tiers[id] = tier;
    if (!had) {
      save.weapons[id] = 0;
      if (!save.second && id !== save.equipped) save.second = id; // ready to switch to
    }
    refreshStats();
    persist();
    showBanner(had ? `${w.name}: tier ${tier}` : `Found: ${w.name}${w.signature ? ' (signature)' : ''}`);
    sfx.pickup(true);
    const look = h('button', { class: 'ar-btn ar-btn--small', type: 'button', onclick: () => (ui.clearNotice(), openHero('staff', id)) }, 'Look');
    if (had) {
      showNotice(
        h('span', { class: 'ar-notice__dot', style: { background: w.color } }),
        h('span', null, `${w.name} is now tier ${tier}: +${Math.round((1.08 ** (tier - before) - 1) * 100)} % damage, upgrades up to +${upgradeCap(tier)}`),
        look,
      );
      return;
    }
    showNotice(
      h('span', { class: 'ar-notice__dot', style: { background: w.color } }),
      h('span', null, `${w.name} found (tier ${tier})`),
      look,
      save.equipped === id
        ? null
        : h(
            'button',
            {
              class: 'ar-btn ar-btn--small ar-btn--primary',
              type: 'button',
              onclick: () => {
                equipStaff(id);
                ui.clearNotice();
              },
            },
            'Equip',
          ),
    );
  }

  /** Mastery of the weapon in hand; a new level says so, and mastery 3, 6 and 10 bring the skill. */
  function gainMastery(points) {
    const id = save.equipped;
    const before = masteryLevel(save.mastery[id] ?? 0).level;
    save.mastery[id] = (save.mastery[id] ?? 0) + points;
    const after = masteryLevel(save.mastery[id]).level;
    if (after === before) return;
    refreshStats();
    const rank = skillRank(after);
    const unlocked = rank > skillRank(before);
    const skill = skillOf(id, save.skills[id]);
    setTimeout(() => showBanner(`${WEAPONS[id].name}: mastery ${after}`), 900);
    if (unlocked)
      showNotice(
        h('span', { class: 'ar-notice__dot', style: { background: WEAPONS[id].color } }),
        h('span', null, skill ? `${skill.name} grows to rank ${rank}` : `Mastery ${after}: choose a skill for the ${WEAPONS[id].name}`),
        h('button', { class: 'ar-btn ar-btn--small ar-btn--primary', type: 'button', onclick: () => (ui.clearNotice(), openHero('staff', id)) }, skill ? 'Look' : 'Choose'),
      );
    persist();
  }

  function gainShards(n, at) {
    save.shards += n;
    pop(`+${n} star ${n === 1 ? 'shard' : 'shards'}`, at.x, 2.8, at.z, 'ar-pop--shard');
    changed = true;
  }

  function gainRune(id, at) {
    save.runes[id] = (save.runes[id] ?? 0) + 1;
    pop(runeName(id), at.x, 3.3, at.z, 'ar-pop--rune');
    changed = true;
  }

  const showNotice = (...children) => ui.notice(...children);
  const showBanner = (text) => ui.banner(text);
  const pop = (text, x, y, z, cls) => ui.pop(text, x, y, z, cls);

  // ---- enemies --------------------------------------------------------------

  /** options: { elite: false (never) | a trait id | undefined (by chance) }. */
  function createEnemy(spot, kind, isBoss = false, options = {}) {
    const elite = isBoss || options.elite === false ? null : (options.elite ?? rollElite(Math.random, world.allElite));
    let stats = isBoss ? bossStats(kind, spot.level) : enemyStats(kind, spot.level);
    if (elite) stats = eliteStats(stats, elite);
    const model = kind.model();
    mergeMeshes(model.group, [...model.group.children]); // a few draw calls per enemy instead of a dozen
    const holder = new THREE.Group();
    holder.add(model.group);
    if (elite) {
      // Bigger, with a glowing ring in its trait's colour.
      model.group.scale.multiplyScalar(ELITE.scale);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(stats.radius * 1.05, stats.radius * 1.3, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: eliteTrait(elite).colour, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      ring.position.y = 0.06;
      holder.add(ring);
    }
    if (options.scale) model.group.scale.multiplyScalar(options.scale);
    const bar = healthBar(isBoss ? 2.2 : kind.heavy || elite ? 1.3 : 0.9);
    const label = levelLabel(Boolean(elite));
    holder.position.set(spot.x, 0, spot.z);
    holder.rotation.y = isBoss ? 0 : Math.random() * Math.PI * 2;
    world.scene.add(holder, bar.group, label.sprite);
    return {
      ...stats,
      kindId: spot.kind,
      id: spot.id,
      camp: spot.camp,
      boss: isBoss,
      elite,
      healIn: 1,
      homeX: spot.x,
      homeZ: spot.z,
      x: spot.x,
      z: spot.z,
      holder,
      model,
      bar,
      label,
      state: 'idle',
      hitIn: 0.6,
      shootIn: 1,
      rage: 0,
      giveUp: 0,
      flash: 0,
      dying: 0,
      respawnIn: 0,
      bob: Math.random() * 6,
      facing: holder.rotation.y,
      age: 1,
      rated: null,
    };
  }

  /** A minion called by a boss: fights inside the ring, gives no loot, vanishes after. */
  function spawnAdd(kindId, x, z, level) {
    const kind = world.module.kinds[kindId];
    if (!kind) return null;
    const e = createEnemy({ id: `add-${Math.random().toString(36).slice(2, 7)}`, camp: 'boss-adds', kind: kindId, level, x, z }, kind);
    e.summoned = true;
    e.state = 'chase';
    e.age = 0;
    enemies.push(e);
    return e;
  }

  function removeEnemy(e) {
    const i = enemies.indexOf(e);
    if (i >= 0) enemies.splice(i, 1);
    for (const obj of [e.holder, e.bar.group, e.label.sprite]) {
      obj.parent?.remove(obj);
      dispose(obj);
    }
  }

  function updateEnemy(e, dt) {
    const me = save.player;
    if (e.state === 'dead') {
      if (e.dying) e.dying += dt;
      e.respawnIn -= dt;
      if (e.respawnIn <= 0 && Math.hypot(me.x - e.homeX, me.z - e.homeZ) > RESPAWN_CLEARANCE) {
        Object.assign(e, { x: e.homeX, z: e.homeZ, hp: e.maxHp, state: 'idle', dying: 0, age: 0, hitIn: 0.6, rage: 0, giveUp: 0 });
      }
      if (e.summoned && e.dying > 0.4) removeEnemy(e);
      return;
    }
    updateAfflictions(e, dt);
    if (e.hp <= 0) return;
    if (e.boss && !fight.active) {
      // Waits in its ring until the hero steps in (see update()).
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * HOME_HEAL * dt);
      e.state = 'idle';
      e.bob += dt * 2;
      return;
    }
    const d = distance(e, me);
    if (e.state === 'idle' && d > ACTIVE_WITHIN) return;
    e.flash = Math.max(0, e.flash - dt);
    e.hitIn -= dt;
    const fromHome = Math.hypot(e.x - e.homeX, e.z - e.homeZ);

    if (e.state === 'idle') {
      // Calm at home: heals slowly, wakes up when the hero comes close.
      if (e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * HOME_HEAL * dt);
      if (d < e.aggro) provoke(e);
      else {
        e.bob += dt * 2;
        return;
      }
    }
    if (e.state === 'return' && d < e.aggro) provoke(e); // walking home, but still watching

    if (e.elite === 'healer' && e.state === 'chase') {
      // Heals its camp mates (and itself) every second.
      e.healIn -= dt;
      if (e.healIn <= 0) {
        e.healIn = ELITE.heal.every;
        for (const o of enemies) {
          if (o.camp !== e.camp || o.hp <= 0 || o.hp >= o.maxHp || distance(o, e) > ELITE.heal.radius) continue;
          o.hp = Math.min(o.maxHp, o.hp + o.maxHp * ELITE.heal.share);
          pop('+', o.x, o.height, o.z, 'ar-pop--heal');
        }
      }
    }
    if (e.state === 'chase' && !e.boss && !e.summoned) {
      // Gives up only when the hero is really gone, or safe in the clearing.
      const heroInClearing = Math.hypot(me.x, me.z) < world.safe - 0.5;
      const g = giveUpTimer(e.giveUp, dt, { distance: d, heroInClearing });
      e.giveUp = g.timer;
      if (g.giveUp) {
        e.state = 'return';
        e.rage = 0;
        if (e.boss) ui.boss(null);
      }
    }

    if (e.state === 'chase') {
      const reach = e.radius + PLAYER_RADIUS;
      const keepAway = e.ranged ? e.ranged.range * 0.85 : 0;
      const stop = Math.max(reach, keepAway);
      e.rage = nextRage(e.rage, dt, d <= stop + 0.3);
      const stunned = e.stunLeft > 0;
      const slowed = e.slowLeft > 0 ? 1 - e.slowFactor : 1;
      if (e.busy > 0 || stunned) {
        // In the middle of a move (charging, dazed, casting) or stopped by a weapon: no walking.
      } else if (d > stop) {
        step(e, me.x, me.z, Math.min(chaseSpeed(e.speed, e.boss ? 0 : e.rage) * slowed * dt, d - stop));
        // The clearing is safe: enemies stop at its edge.
        const r = Math.hypot(e.x, e.z);
        const edge = world.safe + e.radius;
        if (world.safe && r < edge) {
          e.x *= edge / Math.max(r, 0.01);
          e.z *= edge / Math.max(r, 0.01);
        }
      } else if (!e.ranged && e.hitIn <= 0) {
        e.hitIn = e.hitEvery;
        hurtPlayer(e.damage, e);
      }
      if (e.ranged && !stunned) {
        e.shootIn -= dt;
        if (e.shootIn <= 0 && d < e.ranged.range + 1) {
          e.shootIn = e.ranged.every;
          shoot(e);
        }
        if (d <= reach && e.hitIn <= 0) {
          e.hitIn = e.hitEvery;
          hurtPlayer(e.damage, e);
        }
      }
      if (!e.busy) e.facing = Math.atan2(me.x - e.x, me.z - e.z);
    } else if (e.state === 'return') {
      // Walks home with the damage it has taken; heals only once it is back (see idle).
      if (fromHome < 0.3) {
        e.state = 'idle';
      } else {
        step(e, e.homeX, e.homeZ, Math.min(e.speed * dt, fromHome));
        e.facing = Math.atan2(e.homeX - e.x, e.homeZ - e.z);
      }
    }
    pushOut(e, e.radius, world.obstacles);
    keepInWorld(e, e.radius, world.edge);
    if ((e.boss || e.camp === 'boss-adds') && fight.active) fight.confine(e, e.boss ? e.radius * 0.6 : e.radius);
    e.bob += dt * 8;
  }

  function step(e, tx, tz, amount) {
    const d = Math.hypot(tx - e.x, tz - e.z);
    if (d < 1e-6) return;
    e.x += ((tx - e.x) / d) * amount;
    e.z += ((tz - e.z) / d) * amount;
  }

  /** Moving enemies push each other apart so they do not stack up. */
  function separate() {
    const active = enemies.filter((e) => e.state === 'chase' || e.state === 'return');
    for (const a of active) {
      for (const b of enemies) {
        if (a === b || b.state === 'dead') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        if (Math.abs(dx) > 3 || Math.abs(dz) > 3) continue;
        const d = Math.hypot(dx, dz);
        const min = (a.radius + b.radius) * 0.95;
        if (d < min && d > 1e-6) {
          const push = (min - d) * (b.state === 'idle' ? 1 : 0.5);
          a.x -= (dx / d) * push;
          a.z -= (dz / d) * push;
        }
      }
    }
  }

  // Enemy shots fly straight at where the hero was: keep moving to dodge them.
  function shoot(e) {
    const r = e.ranged;
    const dx = save.player.x - e.x;
    const dz = save.player.z - e.z;
    const d = Math.hypot(dx, dz) || 1;
    fireShot({ x: e.x, z: e.z, dx: dx / d, dz: dz / d, speed: r.speed, colour: r.colour, size: r.size, damage: e.damage, range: r.range + 3, y: e.height * 0.55 });
  }

  function fireShot({ x, z, dx, dz, speed, colour, size, damage, range, y = 1 }) {
    const mesh = enemyShot(colour, size);
    mesh.position.set(x, y, z);
    world.scene.add(mesh);
    shots.push({ mesh, vx: dx * speed, vz: dz * speed, left: range / speed, damage });
  }

  function updateShots(dt) {
    const me = save.player;
    for (const s of [...shots]) {
      s.left -= dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.y += dt * 6;
      const p = s.mesh.position;
      if (Math.hypot(p.x - me.x, p.z - me.z) < PLAYER_RADIUS + 0.25) {
        hurtPlayer(s.damage);
        remove(shots, s);
      } else if (s.left <= 0 || world.obstacles.some((o) => Math.abs(o.x - p.x) < o.r && Math.abs(o.z - p.z) < o.r)) {
        remove(shots, s);
      }
    }
  }

  // ---- the hero gets hurt ---------------------------------------------------

  let secondWindAt = -Infinity;
  function hurtPlayer(raw, from = null) {
    if (panel || loading) return;
    if (stats.dodge && Math.random() < stats.dodge) {
      pop('Dodged', save.player.x, 2.3, save.player.z, 'ar-pop--heal');
      return;
    }
    const damage = Math.max(1, Math.round(raw * (1 - stats.block) * (1 - stats.armour) * (world.twist === 'glass' ? 2 : 1))); // melee weapons block part of it; perk: Iron skin; dungeon twist: Glass cannon
    save.hp -= damage;
    if (from?.elite === 'vampiric' && from.hp > 0) from.hp = Math.min(from.maxHp, from.hp + damage * ELITE.leech);
    if (from && stats.thorns && from.hp > 0) hitEnemy(from, damage * stats.thorns, true); // perk: Thorns
    if (stats.secondWind && save.hp > 0 && save.hp < stats.maxHp * 0.3 && save.playTime - secondWindAt >= stats.secondWind) {
      // perk: Second wind
      secondWindAt = save.playTime;
      save.hp += stats.maxHp * 0.3;
      pop('Second wind!', save.player.x, 2.8, save.player.z, 'ar-pop--gold');
    }
    pop(`-${short(damage)}`, save.player.x, 2.3, save.player.z, 'ar-pop--hurt');
    sfx.hurt();
    frame.classList.remove('is-hurt');
    void frame.offsetWidth;
    frame.classList.add('is-hurt');
    if (save.hp <= 0) defeated();
  }

  function defeated() {
    save.hp = 0;
    panel = 'dead';
    input.clear();
    mountNodes(
      overlay,
      h(
        'div',
        { class: 'ar-panel ar-panel--small' },
        h('h2', { class: 'ar-panel__title' }, 'Defeated'),
        h('p', null, world.day ? 'The dungeon run is over. You wake up in the forest; your finds are kept.' : 'You wake up in the clearing. Nothing is lost.'),
        h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: revive }, 'Back to the clearing'),
      ),
    );
    overlay.hidden = false;
    overlay.querySelector('button').focus();
  }

  function revive() {
    closePanel();
    if (world.day) {
      save.hp = stats.maxHp;
      fight.reset();
      clearBlasts();
      ui.boss(null);
      loadWorld('forest', arrivalIn('forest', DUNGEON_ID));
      return;
    }
    save.hp = stats.maxHp;
    save.player = { x: 0, z: 0, facing: Math.PI };
    for (const e of enemies) if (e.state === 'chase') e.state = 'return';
    fight.reset();
    clearBlasts();
    for (const s of [...shots]) remove(shots, s);
    ui.boss(null);
    camera.position.set(0, 0, 0).addScaledVector(CAMERA_OFFSET, zoom);
    persist();
  }

  // ---- screens --------------------------------------------------------------

  function onCommand(code) {
    if (code === 'Escape') {
      if (panel && panel !== 'dead') closePanel();
      else if (!panel) openSettings();
      return true;
    }
    if (panel) return false;
    if (code === 'KeyP') return openSettings(), true;
    if (code === 'KeyI' || code === 'KeyH') return openHero(), true;
    if (code === 'KeyE' && ui.nearMerchant) return openShop(), true;
    if (code === 'KeyM') return openMap(), true;
    if (code === 'KeyQ') return swapWeapons(), true;
    return false;
  }

  function openPanel(name) {
    if (loading || panel === 'dead') return false;
    panel = name;
    input.clear();
    overlay.hidden = false;
    return true;
  }

  // A tap beside a screen closes it (not the "Defeated" message).
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay && panel && panel !== 'dead') closePanel();
  });

  function closePanel() {
    panelCleanup?.();
    panelCleanup = null;
    panel = null;
    overlay.hidden = true;
    overlay.replaceChildren();
    last = performance.now();
    if (celebrateOnClose) {
      celebrate(celebrateOnClose);
      celebrateOnClose = null;
    }
    if (offerAfterPanel) {
      offerAfterPanel = false;
      setTimeout(() => offerNewGamePlus(), 500);
    }
  }

  function setAppearance(next) {
    save.appearance = { ...next };
    player.setAppearance(save.appearance);
    stillDrawn = false;
    persist();
  }

  /**
   * Choosing the hero: the first time a game starts (and once for saves from
   * before heroes could be chosen), or again from the settings.
   */
  function chooseHero(again = false) {
    if (again) closePanel();
    if (panel || !openPanel('hero-new')) return;
    save.appearance ??= { ...DEFAULT_APPEARANCE };
    const figure = heroFigure(save, () => currentLook());
    panelCleanup = () => figure.dispose();
    const draw = () => {
      const restore = keepScroll(overlay);
      mountNodes(
        overlay,
        h(
          'div',
          { class: 'ar-panel ar-panel--wide ar-creator', role: 'dialog', 'aria-label': 'Your hero' },
          panelHead({ title: 'Your hero', meta: again ? 'Change how your hero looks.' : 'Choose how your hero looks. You can change it later in the settings.', onClose: closePanel }),
          h('div', { class: 'ar-panel__body ar-panel__body--split' }, splitLooks(figure.element(), appearanceChooser(save, { setAppearance, redraw: draw }))),
          h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: closePanel }, again ? 'Done' : 'Start the adventure'),
        ),
      );
      restore();
    };
    draw();
    persist();
  }

  /** One of three perks (every 5 levels). Can be put off: the Hero button shows how many are waiting. */
  function choosePerk() {
    if (disposed || perksPending(save.level, save.perks) === 0) return;
    if (panel && panel !== 'perk') closePanel();
    if (!panel && !openPanel('perk')) return;
    const offer = perkOffer(save.perks, save.cycle);
    const waiting = perksPending(save.level, save.perks);
    const take = (id) => {
      save.perks[id] = (save.perks[id] ?? 0) + 1;
      refreshStats();
      persist();
      sfx.levelUp();
      if (perksPending(save.level, save.perks) > 0) {
        panel = null;
        choosePerk();
      } else {
        closePanel();
        showBanner(`${getPerk(id).name}${save.perks[id] > 1 ? ` ${'I'.repeat(save.perks[id])}` : ''}`);
      }
    };
    mountNodes(
      overlay,
      h(
        'div',
        { class: 'ar-panel ar-panel--wide ar-perks', role: 'dialog', 'aria-label': 'Choose a perk' },
        panelHead({ title: 'Choose a perk', meta: `${waiting > 1 ? `${waiting} choices waiting. ` : ''}Each perk has ${MAX_RANK} ranks.`, onClose: closePanel }),
        h(
          'div',
          { class: 'ar-perks__cards' },
          offer.map((id) => {
            const p = getPerk(id);
            const rank = save.perks[id] ?? 0; // taken so far; this choice adds one
            return h(
              'button',
              { class: 'ar-perk', type: 'button', onclick: () => take(id) },
              h('span', { class: 'ar-perk__name' }, p.name),
              // Filled: ranks you have. Outlined and glowing: the one this choice adds. Dim: still to come.
              h('span', { class: 'ar-perk__rank', role: 'img', 'aria-label': `Rank ${rank + 1} of ${MAX_RANK}` }, Array.from({ length: MAX_RANK }, (_, i) => h('span', { class: `ar-perk__pip${i < rank ? ' is-on' : ''}${i === rank ? ' is-new' : ''}` }))),
              h('span', { class: 'ar-perk__text' }, perkText(id, rank + 1)),
              rank > 0 && h('span', { class: 'ar-perk__was' }, `Now: ${perkText(id, rank)}`),
            );
          }),
        ),
        h('button', { class: 'ar-btn ar-btn--link', type: 'button', onclick: closePanel }, 'Choose later'),
      ),
    );
  }

  function resetPerks() {
    const cost = perkResetCost(save.level);
    if (save.gold < cost || !Object.keys(save.perks).length) return false;
    save.gold -= cost;
    save.perks = {};
    refreshStats();
    save.hp = Math.min(save.hp, stats.maxHp);
    persist();
    return true;
  }

  function setLook(slot, id) {
    if (id === null) delete save.looks[slot];
    else save.looks[slot] = id;
    player.setLook(currentLook());
    stillDrawn = false;
    persist();
  }

  function openHero(slot = null, highlight = null) {
    if (!panel && !openPanel('hero')) return;
    panel = 'hero';
    panelCleanup?.();
    panelCleanup = renderHeroSheet(overlay, {
      save,
      slot,
      highlight,
      actions: {
        close: closePanel,
        equip(slotName, id) {
          if (id === null) delete save.gear[slotName];
          else if (save.items.includes(id)) save.gear[slotName] = id;
          refreshStats();
          persist();
        },
        equipStaff,
        setLook,
        choosePerk: () => choosePerk(),
        look: () => currentLook(),
        setSecond(id) {
          if (save.weapons[id] === undefined || id === save.equipped) return;
          save.second = id;
          persist();
        },
        setSkill(id, skill) {
          if (!skillOf(id, skill) || !skillRank(masteryLevel(save.mastery[id] ?? 0).level)) return;
          save.skills[id] = skill;
          refreshStats();
          persist();
        },
        /** Put a rune from the bag into a weapon's socket (null: take it out); the old one goes back to the bag. */
        socket(id, rune) {
          if (save.weapons[id] === undefined || (rune && !save.runes[rune])) return;
          const old = save.sockets[id];
          if (old) save.runes[old] = (save.runes[old] ?? 0) + 1;
          delete save.sockets[id];
          if (rune) {
            save.sockets[id] = rune;
            save.runes[rune] -= 1;
            if (!save.runes[rune]) delete save.runes[rune];
          }
          refreshStats();
          persist();
        },
        combine(rune) {
          const next = combineRunes(save.runes, rune);
          if (!next) return false;
          save.runes = next;
          sfx.upgrade();
          persist();
          return true;
        },
        upgrade(staff) {
          const u = save.weapons[staff];
          const best = bestOther(save.weapons, staff);
          const cost = u === undefined ? null : upgradeCost(u, save.tiers[staff], best);
          const shards = u === undefined ? 0 : shardCost(u, best);
          if (cost === null || save.gold < cost || save.shards < shards) return false;
          save.gold -= cost;
          save.shards -= shards;
          save.weapons[staff] += 1;
          refreshStats();
          persist();
          sfx.upgrade();
          celebrateOnClose = staff;
          return true;
        },
      },
    });
  }

  function openShop() {
    if (!openPanel('shop')) return;
    renderShop(overlay, {
      save,
      actions: {
        close: closePanel,
        resetPerks,
        choosePerk: () => choosePerk(),
        buy(id, price) {
          if (save.items.includes(id) || save.gold < price) return false;
          save.gold -= price;
          save.items.push(id);
          sfx.coins();
          persist();
          updateHud();
          return true;
        },
        buyWeapon(id, price) {
          if (save.weapons[id] !== undefined || save.gold < price) return false;
          save.gold -= price;
          save.weapons[id] = 0;
          save.tiers[id] = tierOf('forest', save.cycle);
          if (!save.second) save.second = id;
          sfx.coins();
          persist();
          updateHud();
          return true;
        },
        equip(slot, id) {
          save.gear[slot] = id;
          refreshStats();
          persist();
        },
      },
    });
  }

  function openSettings(message) {
    if (!panel && !openPanel('settings')) return;
    panel = 'settings';
    renderSettings(overlay, {
      message,
      settings: { sound: settings.sound, map: settings.map, light: store.setting('light-arena', false) === true },
      fullscreen: { supported: Boolean(document.fullscreenEnabled), active: Boolean(document.fullscreenElement) },
      newGamePlus: save.bosses.volcano && save.cycle < MAX_CYCLE ? { round: save.cycle + 1 } : null,
      finished: Boolean(save.bosses.volcano) && save.cycle >= MAX_CYCLE ? { round: MAX_CYCLE } : null,
      actions: {
        close: closePanel,
        newGamePlus: () => startNewGamePlus(),
        editHero: () => chooseHero(true),
        setSound(on) {
          store.setSetting('arenaSound', on);
          setSound(on);
          openSettings();
        },
        setMap(on) {
          store.setSetting('arenaMap', on);
          mapCanvas.hidden = !on;
          openSettings();
        },
        setLight(on) {
          store.setSetting('light-arena', on); // the same switch as in the Games menu
          window.dispatchEvent(new Event('games:theme'));
          openSettings();
        },
        async fullscreen() {
          try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
          } catch {
            // refused by the browser
          }
          openSettings();
        },
        exportSave() {
          persist();
          downloadJSON(`arena-level-${save.level}-${new Date().toISOString().slice(0, 10)}.json`, exportFile(save));
        },
        async importSave(file) {
          let loaded = null;
          try {
            loaded = normalizeSave(JSON.parse(await file.text()));
          } catch {
            loaded = null;
          }
          if (!loaded) {
            openSettings('That file is not an Arena savegame.');
            return;
          }
          await replaceSave(loaded);
          openSettings(`Savegame loaded: level ${save.level} in the ${worldInfo(save.world).name}.`);
        },
        async reset() {
          await replaceSave(newSave());
          openSettings('Progress reset. A fresh start in the forest.');
        },
        leave: () => exit(),
      },
    });
  }

  async function replaceSave(next) {
    save = next;
    stats = heroStats(save);
    save.hp = Math.min(save.hp, stats.maxHp);
    const keep = panel;
    panel = null;
    overlay.hidden = true;
    await loadWorld(save.world, null);
    panel = keep;
    overlay.hidden = false;
  }

  function equipStaff(id) {
    if (save.weapons[id] === undefined || id === save.equipped) return;
    if (id === save.second) save.second = save.equipped; // the two in hand change places
    save.equipped = id;
    refreshStats();
    persist();
  }

  /** One tap: the second weapon in hand, the first one ready to switch back to. */
  function swapWeapons() {
    if (!save.second || save.weapons[save.second] === undefined) {
      openHero('staff');
      return;
    }
    [save.equipped, save.second] = [save.second, save.equipped];
    refreshStats();
    cooldown = Math.max(cooldown, SWAP_PAUSE);
    sfx.swing();
    changed = true;
  }

  /** A burst of light around the hero after an upgrade, in the staff's colour. */
  function celebrate(staff) {
    const me = save.player;
    for (let i = 0; i < 3; i += 1) {
      setTimeout(() => world && addRing(me, WEAPONS[staff].color, 1.2 + i * 0.9, 0.6), i * 120);
    }
    showBanner(`${WEAPONS[staff].name} +${save.weapons[staff]}`);
  }

  function exit() {
    persist();
    leave();
  }

  // ---- drawing --------------------------------------------------------------

  function render(dt) {
    const me = save.player;
    const p = player.group;
    p.position.set(me.x, 0, me.z);
    p.rotation.y = me.facing;
    const dir = input.direction();
    const moving = Math.hypot(dir.x, dir.z) > 0 && !panel && !loading;
    const swing = Math.sin(walk) * 0.6;
    player.legL.rotation.x = moving ? swing : player.legL.rotation.x * 0.8;
    player.legR.rotation.x = moving ? -swing : player.legR.rotation.x * 0.8;
    p.position.y = moving ? Math.abs(Math.cos(walk)) * 0.06 : 0;
    if (swingT > 0) {
      // A melee swing: the weapon sweeps from the right across the front.
      const t = 1 - swingT / 0.28;
      player.hand.rotation.set(-0.4 - 1.3 * Math.sin(Math.PI * t), 1.1 - 2.4 * t, 0);
    } else {
      player.hand.rotation.x *= 0.85;
      player.hand.rotation.y *= 0.8;
    }
    p.rotation.z = panel === 'dead' ? Math.min(Math.PI / 2, p.rotation.z + dt * 4) : 0;
    if (world.heroLight) world.heroLight.position.set(me.x, 3, me.z + 1);

    for (const e of enemies) drawEnemy(e, dt, me);
    drawCampTimers(me);
    for (const b of bolts) b.mesh.rotation.y += dt * 8;
    for (const g of world.gates) g.update(dt);
    for (const fx of [...effects]) {
      fx.age += dt;
      const t = fx.age / fx.life;
      if (t >= 1) {
        remove(effects, fx);
        continue;
      }
      if (fx.kind === 'ring') fx.mesh.scale.setScalar(0.3 + t * 0.7);
      if (fx.kind === 'slash') fx.mesh.scale.setScalar(0.85 + t * 0.25);
      (fx.fade ?? fx.mesh.material).opacity = (fx.kind === 'slash' ? 0.75 : 1) * (1 - t);
    }
    if (!panel) {
      world.update?.(dt, me);
      world.arena.update(dt);
    }

    // The camera follows smoothly; the sun's shadow box follows the hero.
    const bossFight = fight?.active;
    zoom += (Math.min(2.8, baseZoom * (bossFight ? 1.25 : 1)) - zoom) * (1 - Math.exp(-dt * 2));
    cameraOffset.copy(CAMERA_OFFSET).multiplyScalar(zoom);
    // The fog starts counting from the camera: move it back as the camera does.
    const extra = (zoom - 1) * CAMERA_OFFSET.length();
    world.scene.fog.near = world.fog.near + extra;
    world.scene.fog.far = world.fog.far + extra;
    tmp.set(me.x, 0, me.z).add(cameraOffset);
    camera.position.lerp(tmp, 1 - Math.exp(-dt * 6));
    camera.lookAt(camera.position.x - cameraOffset.x, 0.8, camera.position.z - cameraOffset.z);
    const off = world.sun.userData.offset;
    world.sun.position.set(me.x + off.x, off.y, me.z + off.z);
    world.sun.target.position.set(me.x, 0, me.z);

    renderer.render(world.scene, camera);
    ui.drawPops(dt, toScreen);
    drawEdgeMarkers(me);
    if (boss && ui.bossShown) ui.boss(boss);
    frameCount += 1;
    if (settings.map && frameCount % 6 === 0) {
      drawMap(mapView(true, 30));
    }
  }

  function drawEnemy(e, dt, me) {
    const g = e.holder;
    const d = distance(e, me);
    const gone = e.state === 'dead' && (!e.dying || e.dying > 0.35);
    g.visible = !gone && d < ACTIVE_WITHIN + 2;
    if (!g.visible) {
      e.bar.group.visible = e.label.sprite.visible = false;
      return;
    }
    g.position.set(e.x, 0, e.z);
    g.rotation.y = e.facing;
    e.age += dt;
    const grow = Math.min(1, e.age / 0.3);
    const active = e.state !== 'idle';
    if (e.state === 'dead') {
      const k = Math.max(0.01, 1 - e.dying / 0.35);
      g.scale.set(k * 1.2, k * 0.6, k * 1.2);
    } else if (e.anim === 'squash') {
      const squash = Math.sin(e.bob) * (active ? 0.12 : 0.05);
      g.scale.set(grow * (1 - squash * 0.5), grow * (1 + squash), grow * (1 - squash * 0.5));
    } else if (e.anim === 'float') {
      g.scale.setScalar(grow);
      g.position.y = 0.25 + Math.sin(e.bob * 0.5) * 0.18;
    } else {
      g.scale.setScalar(grow);
      g.position.y = active ? Math.abs(Math.sin(e.bob)) * (e.anim === 'scuttle' ? 0.04 : 0.07) : 0;
      if (e.anim === 'sway') g.rotation.z = Math.sin(e.bob * 0.4) * 0.08;
    }
    // White flash when hit; a red glow that grows with anger.
    // Slowed, stopped, burning, poisoned or bleeding enemies glow in that colour.
    const tint = e.flash > 0 ? 'flash' : e.stunLeft > 0 ? 'stun' : e.slowLeft > 0 ? 'slow' : e.dot ? e.dot.kind : e.rage > 0.15 ? 'rage' : null;
    for (const m of e.model.materials) {
      if (!m.emissive || (!tint && !m.userData.tinted)) continue;
      if (!m.userData.base) m.userData.base = { color: m.emissive.clone(), intensity: m.emissiveIntensity };
      if (tint === 'flash') m.emissive.setRGB(0.9, 0.9, 0.9);
      else if (STATUS_TINT[tint]) m.emissive.setRGB(...STATUS_TINT[tint]);
      else if (tint === 'rage') m.emissive.setRGB(0.75 * e.rage, 0.05 * e.rage, 0);
      else m.emissive.copy(m.userData.base.color);
      m.emissiveIntensity = tint ? 1 : m.userData.base.intensity;
      m.userData.tinted = Boolean(tint);
    }

    const showInfo = e.state !== 'dead' && (d < SHOW_LABEL_WITHIN + (e.boss ? 8 : 0) || e.state === 'chase');
    e.bar.group.visible = showInfo && e.hp < e.maxHp;
    e.label.sprite.visible = showInfo;
    if (showInfo) {
      const rating = difficulty(e.level, save.level);
      if (e.rated !== rating) {
        e.label.draw(e.level, rating);
        e.rated = rating;
      }
      // Labels grow a little when the camera stands further back, so they stay readable.
      const k = zoom ** 0.7;
      e.label.sprite.scale.set(k, 0.375 * k, 1);
      e.bar.group.scale.setScalar(k);
      e.label.sprite.position.set(e.x, e.height + (e.bar.group.visible ? 0.32 * k : 0.05), e.z);
      if (e.bar.group.visible) {
        e.bar.fill.scale.x = Math.max(0.001, e.hp / e.maxHp);
        e.bar.group.position.set(e.x, e.height, e.z);
        e.bar.group.quaternion.copy(camera.quaternion);
      }
    }
  }

  function mapView(follow, radius) {
    return { grid: explored, layout: world.layout, enemies: enemies.filter((e) => !e.boss), boss, gates: world.gates, chests: world.chests, merchant: world.merchant ? MERCHANT : null, hero: save.player, level: save.level, tint: world.info.color, liquid: world.module.look.liquid, follow, radius };
  }

  /** The big map: the whole world as far as it is explored. */
  function openMap() {
    if (!openPanel('map')) return;
    const size = Math.max(200, Math.min(overlay.clientWidth - 60, overlay.clientHeight - 150, 560));
    const canvas = h('canvas', { class: 'ar-bigmap', style: { width: `${size}px`, height: `${size}px` }, role: 'img', 'aria-label': `Map of the ${world.info.name}` });
    mountNodes(
      overlay,
      h(
        'div',
        { class: 'ar-panel ar-mappanel', role: 'dialog', 'aria-label': 'Map' },
        panelHead({ title: ui.worldName, meta: 'Walk around to fill in the map. Gold: chests not yet opened.', onClose: closePanel }),
        canvas,
      ),
    );
    createMap(canvas, size)(mapView(false, 72));
  }

  // ---- respawn countdown per camp -------------------------------------------

  function createCampTimers() {
    const byCamp = new Map();
    for (const e of enemies) {
      if (!byCamp.has(e.camp)) byCamp.set(e.camp, { members: [], x: 0, z: 0 });
      byCamp.get(e.camp).members.push(e);
    }
    for (const camp of byCamp.values()) {
      camp.x = camp.members.reduce((sum, e) => sum + e.homeX, 0) / camp.members.length;
      camp.z = camp.members.reduce((sum, e) => sum + e.homeZ, 0) / camp.members.length;
      camp.timer = campTimer();
      camp.timer.sprite.position.set(camp.x, 0.5, camp.z);
      world.scene.add(camp.timer.sprite);
    }
    return [...byCamp.values()];
  }

  /** "↻ 32 s" where defeated enemies of a camp will come back (the soonest one). */
  function drawCampTimers(me) {
    for (const camp of camps) {
      const near = Math.hypot(me.x - camp.x, me.z - camp.z) < SHOW_TIMER_WITHIN;
      const waiting = near ? camp.members.filter((e) => e.state === 'dead' && (!e.dying || e.dying > 0.35)) : [];
      camp.timer.sprite.visible = waiting.length > 0;
      if (!camp.timer.sprite.visible) continue;
      const soonest = Math.min(...waiting.map((e) => e.respawnIn));
      const blocked = waiting.some((e) => e.respawnIn <= 0 && Math.hypot(me.x - e.homeX, me.z - e.homeZ) <= RESPAWN_CLEARANCE);
      camp.timer.sprite.scale.set(2.4 * zoom ** 0.7, 0.45 * zoom ** 0.7, 1);
      camp.timer.draw(soonest > 0 ? `↻ ${Math.ceil(soonest)} s` : blocked ? '↻ when you step away' : '↻ now');
    }
  }

  // Enemies that are after the hero but off screen: a small arrow at the edge points at them.
  function drawEdgeMarkers(me) {
    const { width, height } = view;
    const list = panel || loading ? [] : enemies.filter((e) => e.state === 'chase' && distance(e, me) < 30).slice(0, 10);
    const arrows = [];
    for (const e of list) {
      tmp.set(e.x, 1, e.z).project(camera);
      const inside = tmp.z < 1 && Math.abs(tmp.x) < 0.97 && Math.abs(tmp.y) < 0.97;
      if (inside) continue;
      // Direction from the screen centre (points behind the camera flipped).
      let dx = tmp.x;
      let dy = -tmp.y;
      if (tmp.z > 1) {
        dx = -dx;
        dy = -dy;
      }
      const k = 1 / Math.max(Math.abs(dx), Math.abs(dy), 1e-6);
      const inset = 22;
      arrows.push({ x: width / 2 + dx * k * (width / 2 - inset), y: height / 2 + dy * k * (height / 2 - inset), angle: Math.atan2(dy, dx), boss: Boolean(e.boss) });
    }
    ui.drawEdges(arrows);
  }

  /** A point in the world in pixels on the canvas. */
  function toScreen(x, y, z) {
    tmp.set(x, y, z).project(camera);
    return { x: ((tmp.x + 1) / 2) * view.width, y: ((1 - tmp.y) / 2) * view.height };
  }

  function updateHud() {
    ui.stats({ hp: save.hp, maxHp: stats.maxHp, xp: save.xp, xpNeeded: xpToNext(save.level), level: save.level, gold: save.gold, perks: perksPending(save.level, save.perks) });
  }

  function showWeapon() {
    const w = WEAPONS[save.equipped];
    const upgrade = save.weapons[save.equipped];
    ui.weapon(`${w.name}${upgrade ? ` +${upgrade}` : ''}`, w.color);
    const second = save.second && WEAPONS[save.second];
    ui.second(second ? { name: second.name, colour: second.color } : null);
    if (shownWeapon !== save.equipped) {
      player.setWeapon(w.model, w.color);
      shownWeapon = save.equipped;
    }
  }

  function remove(list, x) {
    const i = list.indexOf(x);
    if (i >= 0) list.splice(i, 1);
    const obj = x.mesh ?? x.group;
    obj.parent?.remove(obj);
    dispose(obj);
  }

  // Switching away saves and opens the settings (so the game waits).
  const onVisibility = () => {
    if (document.visibilityState !== 'hidden') return;
    persist();
    store.flush?.();
    if (!panel && !loading) openSettings();
  };
  document.addEventListener('visibilitychange', onVisibility);

  loadWorld(save.world, null).then(() => {
    if (!save.appearance) chooseHero();
  });

  // For the browser test.
  frame.arena = {
    get save() {
      return save;
    },
    get enemies() {
      return enemies;
    },
    get boss() {
      return boss;
    },
    get camps() {
      return camps;
    },
    get world() {
      return world?.id;
    },
    get loading() {
      return loading;
    },
    get panel() {
      return panel;
    },
    get stats() {
      return stats;
    },
    get loot() {
      return loot.map((l) => l.id);
    },
    get sceneSize() {
      let n = 0;
      world?.scene.traverse(() => (n += 1));
      return n;
    },
    get fight() {
      return fight && { active: fight.active, phase: fight.phase, adds: fight.adds.length, lastMove: fight.lastMove, busyWith: fight.busyWith, perform: (type) => fight.perform(type), props: world.arena.props.map((p) => ({ x: p.x, z: p.z, kind: p.kind, broken: p.broken })) };
    },
    get chests() {
      return world?.chests.map((c) => ({ id: c.id, x: c.x, z: c.z, opened: c.opened }));
    },
    get layout() {
      return world?.layout;
    },
    get obstacles() {
      return world?.obstacles;
    },
    newGamePlus: () => startNewGamePlus(),
    revealMap: () => explored.fill(1),
    refresh: () => (refreshStats(), (save.hp = stats.maxHp)),
    spawn(kindId, x, z, level, elite) {
      const e = createEnemy({ id: `test-${Math.random().toString(36).slice(2, 7)}`, camp: `test-${kindId}`, kind: kindId, level, x, z }, world.module.kinds[kindId], false, { elite });
      enemies.push(e);
      return e.id;
    },
    openMap: () => openMap(),
    get run() {
      return run && { ...run, twist: world.twist, dungeonWorld: world.day?.world };
    },
    get dungeonGate() {
      return world?.gates.find((g) => g.to === DUNGEON_ID) ?? null;
    },
    get gates() {
      return world?.gates.map((g) => ({ to: g.to, open: g.open, x: g.x, z: g.z })) ?? [];
    },
    get zoom() {
      return zoom;
    },
    get pixelRatio() {
      return pixelRatio;
    },
    get drawCalls() {
      return renderer.info.render.calls;
    },
    dropLoot: (id) => dropLoot(id, save.player.x + 2.5, save.player.z),
    travel: (id) => loadWorld(id, arrivalIn(id, world.id)),
  };

  let cleanedUp = false;
  return () => {
    if (cleanedUp) return;
    cleanedUp = true;
    disposed = true;
    if (world) persist();
    cancelAnimationFrame(raf);
    ui.dispose();
    document.removeEventListener('visibilitychange', onVisibility);
    resizer.disconnect();
    input.dispose();
    unloadWorld();
    dispose(player.group);
    renderer.dispose();
    renderer.forceContextLoss();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
}

/** Free the GPU memory of an object and everything in it. */
/** The signed difference between two angles, between -π and π. */
function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Turn an angle towards another by at most `step` radians, the short way round. */
function turnTowards(from, to, step) {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= step ? to : from + Math.sign(diff) * step;
}
