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
  ATTACK_SLOW,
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
  playerStats,
  pushOut,
  within,
  xpReward,
  xpToNext,
} from './logic.js';
import { heroStats } from './stats.js';
import { WEAPONS, rollDrop, upgradeCost } from './weapons.js';
import { MAX_CYCLE, RARITIES, chestLoot, rollBossDrop, rollEnemyDrop, sellValue, item as getItem } from './gear.js';
import { SAVE_ID, exportFile, newSave, normalizeSave } from './save.js';
import { HOME_GATE, MERCHANT, WORLDS, campAvoid, forestGates, isUnlocked, layoutFor, nextWorld, worldInfo, worldZones } from './worlds/index.js';
import { ARENA_RADIUS } from './layout.js';
import { createBossFight } from './bossfight.js';
import { MAP_CELLS, createMap, explore, readExplored, writeExplored } from './minimap.js';
import { bossArena, merchantStall, portalGate } from './worlds/common.js';
import { resetMoving, tick as tickTextures } from './worlds/textures.js';
import { hero } from './herofigure.js';
import { DEFAULT_APPEARANCE } from './appearance.js';
import { appearanceChooser, heroFigure, keepScroll, splitLooks } from './looks.js';
import { DEFAULT_LOOK, bolt, campTimer, chestModel, enemyShot, healthBar, levelLabel, lightning, lootDrop, slashArc, splashRing } from './models.js';
import { createInput } from './input.js';
import { setSound, sfx } from './sfx.js';
import { renderHeroSheet } from './herosheet.js';
import { renderShop } from './shop.js';
import { renderSettings } from './settings.js';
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

export function mount({ root, store, leave }) {
  // ---- page -----------------------------------------------------------------
  const canvasHost = h('div', { class: 'ar-canvas' });
  const hpFill = h('span', { class: 'ar-bar__fill' });
  const hpText = h('span', { class: 'ar-bar__text' });
  const xpFill = h('span', { class: 'ar-bar__fill' });
  const levelText = h('span', { class: 'ar-level' });
  const goldText = h('span');
  const weaponDot = h('span', { class: 'ar-weaponpill__dot' });
  const weaponText = h('span');
  const worldText = h('span', { class: 'ar-worldname' });
  const bossName = h('span', { class: 'ar-bossbar__name' });
  const bossFill = h('span', { class: 'ar-bar__fill' });
  const bossBar = h('div', { class: 'ar-bossbar', hidden: true }, bossName, h('div', { class: 'ar-bar ar-bar--boss' }, bossFill));
  const mapCanvas = h('canvas', { class: 'ar-minimap', role: 'button', tabindex: '0', 'aria-label': 'Open the map', onclick: () => openMap(), onkeydown: (e) => (e.key === 'Enter' || e.key === ' ') && openMap() });
  const floaters = h('div', { class: 'ar-floaters', 'aria-hidden': 'true' });
  const banner = h('div', { class: 'ar-banner', 'aria-live': 'polite' });
  const notice = h('div', { class: 'ar-notice', 'aria-live': 'polite' });
  const interact = h('button', { class: 'ar-chip ar-chip--button ar-interact', type: 'button', hidden: true, onclick: () => openShop() }, 'Trade with the merchant');
  const hint = h('div', { class: 'ar-hint' }, matchMedia('(pointer: coarse)').matches ? 'Drag anywhere to move' : 'Move with WASD or the arrow keys, or drag');
  const fade = h('div', { class: 'ar-fade' }, h('span', { class: 'ar-fade__text' }));
  const overlay = h('div', { class: 'ar-overlay', hidden: true });
  const stickKnob = h('span', { class: 'ar-stick__knob' });
  const stickBase = h('div', { class: 'ar-stick', hidden: true }, stickKnob);
  const heroButton = h('button', { class: 'ar-chip ar-chip--button ar-herobtn', type: 'button', onclick: () => openHero() }, h('span', { class: 'ar-herobtn__icon' }), 'Hero');
  const hud = h(
    'div',
    { class: 'ar-hud' },
    h(
      'div',
      { class: 'ar-hud__row' },
      h('button', { class: 'ar-chip ar-chip--button', type: 'button', onclick: () => exit() }, '‹ Games'),
      h(
        'div',
        { class: 'ar-hud__right' },
        h('span', { class: 'ar-chip ar-gold', 'aria-label': 'Gold' }, h('span', { class: 'ar-gold__coin' }), goldText),
        heroButton,
        h('button', { class: 'ar-chip ar-chip--button ar-chip--icon', type: 'button', 'aria-label': 'Settings', onclick: () => openSettings() }, '⚙'),
      ),
    ),
    h(
      'div',
      { class: 'ar-hud__row ar-hud__row--top' },
      h(
        'div',
        { class: 'ar-bars' },
        h('div', { class: 'ar-bar ar-bar--hp', role: 'img', 'aria-label': 'Health' }, hpFill, hpText),
        h('div', { class: 'ar-xprow' }, levelText, h('div', { class: 'ar-bar ar-bar--xp', role: 'img', 'aria-label': 'Experience' }, xpFill)),
        worldText,
      ),
      mapCanvas,
    ),
  );
  const weaponPill = h('button', { class: 'ar-chip ar-chip--button ar-weaponpill', type: 'button', onclick: () => openHero('staff') }, weaponDot, weaponText);
  const edges = h('div', { class: 'ar-edges', 'aria-hidden': 'true' });
  const frame = h('div', { class: 'ar-root' }, canvasHost, floaters, edges, stickBase, hud, bossBar, weaponPill, interact, notice, banner, hint, overlay, fade);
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  canvasHost.append(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 140);
  const player = hero();
  const drawMap = createMap(mapCanvas, 108);

  function resize() {
    const { width, height } = canvasHost.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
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
  let panelCleanup = null; // frees what a screen holds (the merchant's 3D figure)
  let slowFor = 0; // seconds the hero is still slowed after attacking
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
  let explored = new Uint8Array(MAP_CELLS * MAP_CELLS); // this world's uncovered map cells
  let exploreIn = 0;
  let poolSlow = { factor: 1, left: 0 }; // a boss's pool slowing the hero
  const pops = [];

  function refreshStats() {
    stats = heroStats(save);
    reach = stats.melee ? 5 : 7; // the edge arrows point at what is still further out
    fitCamera();
    save.hp = Math.min(save.hp, stats.maxHp);
    showWeapon();
    player.setAppearance(save.appearance ?? DEFAULT_APPEARANCE);
    player.setLook(currentLook());
    updateHud();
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
    store.put('plays', {
      id: SAVE_ID,
      game: 'arena',
      ...save,
      player: { ...save.player },
      weapons: { ...save.weapons },
      gear: { ...save.gear },
      items: [...save.items],
      looks: { ...save.looks },
      appearance: save.appearance && { ...save.appearance },
      bosses: { ...save.bosses },
      misses: { ...save.misses },
      bossMisses: { ...save.bossMisses },
    });
    sinceSave = 0;
    changed = false;
  }

  // ---- worlds ---------------------------------------------------------------

  /** Travel to a world: fade out, load its module, free the old scene, build the new one. */
  async function loadWorld(id, arrival = null) {
    loading = true;
    input.clear();
    const info = worldInfo(id);
    fade.querySelector('.ar-fade__text').textContent = info.name;
    fade.style.setProperty('--tint', info.color);
    fade.classList.add('is-on');
    await new Promise((r) => setTimeout(r, world ? 350 : 0));
    const module = await info.load();
    if (disposed) return;
    unloadWorld();

    const scene = new THREE.Scene();
    const layout = layoutFor(id);
    const built = module.build(scene, layout);
    const obstacles = built.obstacles;
    obstacles.push(...bossArena(scene, { x: layout.boss.x, z: layout.boss.z, angle: layout.boss.entry + Math.PI }, module.look, ARENA_RADIUS)); // the way in faces the pass
    const chests = layout.chests.map((c) => {
      const model = chestModel();
      model.group.position.set(c.x, 0, c.z);
      model.group.rotation.y = Math.atan2(-c.x, -c.z); // facing the middle of the world
      scene.add(model.group);
      obstacles.push({ x: c.x, z: c.z, r: 0.6 });
      const opened = (save.chests[id] ?? []).includes(c.id);
      if (opened) openLid(model);
      return { ...c, model, opened };
    });
    const gates = buildGates(scene, id, module.look, obstacles);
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
    world = { id, info, module, layout, chests, scene, sun: built.sun, obstacles, update: built.update, gates, merchant, heroLight, fog: { near: scene.fog.near, far: scene.fog.far } };
    explored = readExplored(save.maps[id]);

    // Enemies of this world, in their camps, and its boss.
    const zones = worldZones(id, module.zoneKinds, SAFE_RADIUS);
    const lift = levelLift();
    enemies = campLayout(zones, module.kinds, obstacles, campAvoid(layout), 11 + WORLDS.findIndex((w) => w.id === id) * 7).map((spot) => createEnemy({ ...spot, level: spot.level + lift }, module.kinds[spot.kind]));
    boss = createEnemy({ id: 'boss', camp: 'boss', kind: module.boss.id, level: info.bossLevel + lift, x: layout.boss.x, z: layout.boss.z }, module.boss, true);
    enemies.push(boss);
    fight = createBossFight({
      THREE,
      scene,
      boss,
      center: layout.boss,
      radius: ARENA_RADIUS,
      kit: module.boss.kit,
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
    camps = createCampTimers();

    save.world = id;
    if (arrival) save.player = { ...arrival };
    pushOut(save.player, PLAYER_RADIUS, obstacles);
    keepInWorld(save.player, PLAYER_RADIUS);
    player.group.position.set(save.player.x, 0, save.player.z);
    zoom = baseZoom;
    camera.position.set(save.player.x, 0, save.player.z).addScaledVector(CAMERA_OFFSET, zoom);
    camera.lookAt(save.player.x, 0.8, save.player.z);
    worldText.textContent = save.cycle ? `${info.name} NG+${save.cycle}` : info.name;
    worldText.style.color = info.color;
    refreshStats();
    persist();
    loading = false;
    last = performance.now();
    fade.classList.remove('is-on');
    if (arrival) showBanner(info.name);
  }

  function unloadWorld() {
    fight?.dispose();
    fight = null;
    resetMoving();
    bossBar.hidden = true;
    for (const list of [bolts, shots, effects, loot]) {
      for (const x of list) dispose(x.mesh ?? x.group);
      list.length = 0;
    }
    floaters.replaceChildren();
    pops.length = 0;
    if (!world) return;
    world.scene.remove(player.group);
    dispose(world.scene);
    world = null;
    enemies = [];
    boss = null;
    camps = [];
  }

  function buildGates(scene, id, look, obstacles) {
    const gates = [];
    const add = (spec) => {
      const gate = portalGate({ ...spec, stone: look.stone });
      scene.add(gate.group, gate.sign.sprite);
      obstacles.push(...gate.obstacles);
      // Keep the gate object itself: its "open" changes when a boss falls.
      Object.assign(gate, { x: spec.x, z: spec.z, to: spec.to, colour: spec.colour });
      gates.push(gate);
    };
    const next = nextWorld(id);
    if (next) {
      const gate = layoutFor(id).gate;
      add({ x: gate.x, z: gate.z, facing: Math.atan2(gate.x, gate.z), to: next.id, colour: next.color, title: next.name, line: gateLine(next.id), open: isUnlocked(next.id, save.bosses) });
    }
    if (id === 'forest') {
      for (const g of forestGates()) {
        const w = worldInfo(g.world);
        add({ x: g.x, z: g.z, facing: Math.atan2(g.x, g.z), to: w.id, colour: w.color, title: w.name, line: gateLine(w.id), open: isUnlocked(w.id, save.bosses) });
      }
    } else {
      const home = worldInfo('forest');
      add({ x: HOME_GATE.x, z: HOME_GATE.z, facing: Math.atan2(HOME_GATE.x, HOME_GATE.z), to: 'forest', colour: home.color, title: home.name, line: 'Home: the merchant and all gates', open: true });
    }
    return gates;
  }

  function gateLine(id) {
    const w = worldInfo(id);
    if (isUnlocked(id, save.bosses)) return `Levels ${w.levels[0] + levelLift()} to ${w.levels[1] + levelLift()}`;
    const before = WORLDS[WORLDS.indexOf(w) - 1];
    return `Defeat ${before.boss.replace(/^The /, 'the ')} to open`;
  }

  /** Where the hero comes out: in the forest, in front of the gate of the world left; elsewhere in the clearing. */
  function arrivalIn(to, from) {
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
      if (Math.hypot(save.player.x - gate.x, save.player.z - gate.z) < 0.95) {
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
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!world) return;
    if (!panel && !loading) update(dt);
    render(dt);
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
        hint.hidden = true;
      }
      // Right after an attack the hero is slower: no endless shooting while running away.
      const speed = stats.speed * (slowFor > 0 ? ATTACK_SLOW.factor : 1) * (poolSlow.left > 0 ? poolSlow.factor : 1);
      me.x += dir.x * speed * dt;
      me.z += dir.z * speed * dt;
      pushOut(me, PLAYER_RADIUS, world.obstacles);
      keepInWorld(me, PLAYER_RADIUS);
      me.facing = turnTowards(me.facing, Math.atan2(dir.x, dir.z), dt * 12);
      walk += dt * 10 * Math.hypot(dir.x, dir.z);
      changed = true;
      checkGates();
      if (loading) return;
    }
    save.hp = Math.min(stats.maxHp, save.hp + stats.regen * dt);
    poolSlow.left -= dt;

    // Stepping into the boss's ring starts the fight and seals the ring.
    if (boss.hp > 0 && !fight.active && distance(me, world.layout.boss) < ARENA_RADIUS - 0.8) {
      fight.start();
      bossBar.hidden = false;
    }
    if (fight.active) fight.confine(me, PLAYER_RADIUS + 0.3); // the sealed ring holds the hero in
    // Chests open when you walk up to them.
    for (const chest of world.chests) if (!chest.opened && distance(me, chest) < 1.7) openChest(chest);
    // Uncover the map around the hero.
    exploreIn -= dt;
    if (exploreIn <= 0) {
      exploreIn = 0.4;
      if (explore(explored, me.x, me.z)) save.maps[world.id] = writeExplored(explored);
    }

    // Attack whatever is nearest and in reach.
    cooldown -= dt;
    slowFor -= dt;
    swingT = Math.max(0, swingT - dt);
    const targets = stats.melee ? nearestN(me, enemies.filter((e) => distance(me, e) <= stats.range + e.radius), Infinity, 1) : nearestN(me, enemies, stats.range, stats.targets);
    if (targets.length && cooldown <= 0) {
      cooldown = stats.cooldown;
      slowFor = ATTACK_SLOW.time;
      if (stats.melee) swing(targets[0]);
      else attack(targets);
    }
    if (targets.length && !moving) me.facing = turnTowards(me.facing, Math.atan2(targets[0].x - me.x, targets[0].z - me.z), dt * 10);

    for (const e of enemies) updateEnemy(e, dt);
    separate();
    updateBolts(dt);
    updateShots(dt);
    fight.update(dt);
    tickTextures(dt);
    if (!fight.active && boss.hp > 0 && !bossBar.hidden) bossBar.hidden = true;
    updateLoot(dt);

    // The merchant: a button when close enough.
    const nearMerchant = world.merchant && Math.hypot(me.x - MERCHANT.x, me.z - MERCHANT.z) < 3.3;
    interact.hidden = !nearMerchant;
    updateHud();
  }

  // ---- attacks --------------------------------------------------------------

  function attack(targets) {
    const colour = WEAPONS[save.equipped].color;
    player.hand.rotation.x = -0.6; // a little flick, eased back in render()
    const from = player.tip.getWorldPosition(new THREE.Vector3());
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
      bolts.push({ mesh, target, damage: stats.hit, splash: stats.splash, speed: stats.splash ? 14 : 18, aim: new THREE.Vector3(target.x, 0.6, target.z) });
    }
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

  function hitEnemy(e, raw) {
    if (e.hp <= 0) return;
    if (e.boss && !fight.active) {
      // Only inside its ring: step in to fight it.
      if (!e.immuneShown || performance.now() - e.immuneShown > 1200) {
        e.immuneShown = performance.now();
        pop('Step into the ring', e.x, e.height, e.z, 'ar-pop--gold');
      }
      return;
    }
    const damage = e.dazed > 0 ? Math.round(raw * 1.5) : raw; // a dazed boss takes more
    e.hp -= damage;
    e.flash = 0.12;
    pop(`${damage}`, e.x, e.height, e.z, 'ar-pop--hit');
    provoke(e);
    if (e.hp <= 0) defeat(e);
  }

  /** Being hit wakes the enemy and the rest of its camp. */
  function provoke(e) {
    for (const other of enemies) {
      if (other.camp === e.camp && other.hp > 0 && other.state === 'idle') other.state = 'chase';
    }
    if (e.hp > 0) e.state = 'chase';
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
        keepInWorld(e, e.radius);
      }
    }
  }

  function defeat(e) {
    e.hp = 0;
    e.state = 'dead';
    e.dying = 0.0001;
    e.respawnIn = e.boss ? BOSS_RESPAWN : RESPAWN_TIME;
    e.bar.group.visible = e.label.sprite.visible = false;
    save.kills += 1;
    const gold = goldReward(e, e.level, Math.random, stats.luck, e.boss);
    save.gold += gold;
    pop(`+${gold}`, e.x, e.height - 0.5, e.z, 'ar-pop--gold');
    sfx.coins();
    gainXp(xpReward(e, e.level, save.level, e.boss));
    if (e.boss) {
      bossDefeated(e);
    } else if (!e.summoned) {
      const drop = rollDrop(e.kindId, save.weapons, save.misses);
      save.misses = drop.misses;
      if (drop.weapon) foundStaff(drop.weapon);
      const item = rollEnemyDrop(world.id, { heavy: e.heavy, luck: stats.luck, cycle: save.cycle });
      if (item) dropLoot(item, e.x, e.z);
    }
    changed = true;
  }

  function bossDefeated(e) {
    const first = !save.bosses[world.id];
    save.bosses[world.id] = (save.bosses[world.id] ?? 0) + 1;
    const drop = rollBossDrop(world.id, save.bossMisses[world.id] ?? 0, Math.random, save.cycle);
    save.bossMisses[world.id] = drop.misses;
    drop.items.forEach((id, i) => dropLoot(id, e.x + (i - 0.5) * 1.6, e.z + 1));
    bossBar.hidden = true;
    sfx.victory();
    const next = nextWorld(world.id);
    if (first && next) {
      for (const g of world.gates) if (g.to === next.id) g.setOpen(true, gateLine(next.id));
      showBanner(`${e.name} defeated!`);
      setTimeout(() => showNotice(h('span', null, `The gate to the ${next.name} is open.`)), 1800);
    } else {
      showBanner(`${e.name} defeated!`);
      if (first && !next && save.cycle < MAX_CYCLE) setTimeout(() => offerNewGamePlus(), 2600);
    }
    persist();
  }

  /** After the last boss: the same worlds again, with stronger enemies and stronger loot. */
  function offerNewGamePlus() {
    if (panel || !openPanel('ngplus')) return;
    const round = save.cycle + 1;
    mountNodes(
      overlay,
      h(
        'div',
        { class: 'ar-panel ar-panel--small', role: 'dialog', 'aria-label': 'New Game+' },
        h('h2', { class: 'ar-panel__title' }, 'All bosses defeated!'),
        h('p', null, `Start New Game+ ${round}: back to the forest, where every enemy is ${45 * round} levels stronger and drops stronger gear. You keep your level, gold, weapons and equipment.`),
        h('div', { class: 'ar-panel__buttons' }, h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: startNewGamePlus }, `Start New Game+ ${round}`), h('button', { class: 'ar-btn', type: 'button', onclick: closePanel }, 'Not yet')),
        h('p', { class: 'ar-panel__note' }, 'You can also start it later in the settings.'),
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
    (save.chests[world.id] ??= []).push(chest.id);
    const loot = chestLoot(world.id, save.cycle);
    save.gold += loot.gold;
    pop(`+${loot.gold}`, chest.x, 1.8, chest.z, 'ar-pop--gold');
    dropLoot(loot.item, chest.x + Math.sin(chest.model.group.rotation.y) * 1.4, chest.z + Math.cos(chest.model.group.rotation.y) * 1.4);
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
    save.xp += amount;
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
      pop(`${item.name}: sold for ${value}`, save.player.x, 2.6, save.player.z, 'ar-pop--gold');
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

  function foundStaff(id) {
    save.weapons[id] = 0;
    persist();
    showBanner(`Found: ${WEAPONS[id].name}`);
    sfx.pickup(true);
    showNotice(
      h('span', { class: 'ar-notice__dot', style: { background: WEAPONS[id].color } }),
      h('span', null, `${WEAPONS[id].name} found`),
      h(
        'button',
        {
          class: 'ar-btn ar-btn--small ar-btn--primary',
          type: 'button',
          onclick: () => {
            equipStaff(id);
            notice.replaceChildren();
          },
        },
        'Equip',
      ),
    );
  }

  function showNotice(...children) {
    mountNodes(notice, h('div', { class: 'ar-notice__card' }, ...children));
    clearTimeout(showNotice.timer);
    showNotice.timer = setTimeout(() => notice.replaceChildren(), 8000);
  }

  // ---- enemies --------------------------------------------------------------

  function createEnemy(spot, kind, isBoss = false) {
    const stats = isBoss ? bossStats(kind, spot.level) : enemyStats(kind, spot.level);
    const model = kind.model();
    const holder = new THREE.Group();
    holder.add(model.group);
    const bar = healthBar(isBoss ? 2.2 : kind.heavy ? 1.3 : 0.9);
    const label = levelLabel();
    holder.position.set(spot.x, 0, spot.z);
    holder.rotation.y = isBoss ? 0 : Math.random() * Math.PI * 2;
    world.scene.add(holder, bar.group, label.sprite);
    return {
      ...stats,
      kindId: spot.kind,
      id: spot.id,
      camp: spot.camp,
      boss: isBoss,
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

    if (e.state === 'chase' && !e.boss && !e.summoned) {
      // Gives up only when the hero is really gone, or safe in the clearing.
      const heroInClearing = Math.hypot(me.x, me.z) < SAFE_RADIUS - 0.5;
      const g = giveUpTimer(e.giveUp, dt, { distance: d, heroInClearing });
      e.giveUp = g.timer;
      if (g.giveUp) {
        e.state = 'return';
        e.rage = 0;
        if (e.boss) bossBar.hidden = true;
      }
    }

    if (e.state === 'chase') {
      const reach = e.radius + PLAYER_RADIUS;
      const keepAway = e.ranged ? e.ranged.range * 0.85 : 0;
      const stop = Math.max(reach, keepAway);
      e.rage = nextRage(e.rage, dt, d <= stop + 0.3);
      if (e.busy > 0) {
        // In the middle of a move (charging, dazed, casting): no walking.
      } else if (d > stop) {
        step(e, me.x, me.z, Math.min(chaseSpeed(e.speed, e.boss ? 0 : e.rage) * dt, d - stop));
        // The clearing is safe: enemies stop at its edge.
        const r = Math.hypot(e.x, e.z);
        const edge = SAFE_RADIUS + e.radius;
        if (r < edge) {
          e.x *= edge / Math.max(r, 0.01);
          e.z *= edge / Math.max(r, 0.01);
        }
      } else if (!e.ranged && e.hitIn <= 0) {
        e.hitIn = e.hitEvery;
        hurtPlayer(e.damage);
      }
      if (e.ranged) {
        e.shootIn -= dt;
        if (e.shootIn <= 0 && d < e.ranged.range + 1) {
          e.shootIn = e.ranged.every;
          shoot(e);
        }
        if (d <= reach && e.hitIn <= 0) {
          e.hitIn = e.hitEvery;
          hurtPlayer(e.damage);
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
    keepInWorld(e, e.radius);
    if ((e.boss || e.summoned) && fight.active) fight.confine(e, e.boss ? e.radius * 0.6 : e.radius);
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

  function hurtPlayer(raw) {
    if (panel || loading) return;
    const damage = Math.max(1, Math.round(raw * (1 - stats.block))); // melee weapons block part of it
    save.hp -= damage;
    pop(`-${damage}`, save.player.x, 2.3, save.player.z, 'ar-pop--hurt');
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
        h('p', null, 'You wake up in the clearing. Nothing is lost.'),
        h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: revive }, 'Back to the clearing'),
      ),
    );
    overlay.hidden = false;
    overlay.querySelector('button').focus();
  }

  function revive() {
    closePanel();
    save.hp = stats.maxHp;
    save.player = { x: 0, z: 0, facing: Math.PI };
    for (const e of enemies) if (e.state === 'chase') e.state = 'return';
    fight.reset();
    for (const s of [...shots]) remove(shots, s);
    bossBar.hidden = true;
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
    if (code === 'KeyE' && !interact.hidden) return openShop(), true;
    if (code === 'KeyM') return openMap(), true;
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
  }

  function setAppearance(next) {
    save.appearance = { ...next };
    player.setAppearance(save.appearance);
    persist();
  }

  /** Choosing the hero, the first time a game starts (and once for saves from before heroes could be chosen). */
  function chooseHero() {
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
          panelHead({ title: 'Your hero', meta: 'Choose how your hero looks. You can change it any time under Hero → Looks.', onClose: closePanel }),
          h('div', { class: 'ar-panel__body ar-panel__body--split' }, splitLooks(figure.element(), appearanceChooser(save, { setAppearance, redraw: draw }))),
          h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: closePanel }, 'Start the adventure'),
        ),
      );
      restore();
    };
    draw();
    persist();
  }

  function setLook(slot, id) {
    if (id === null) delete save.looks[slot];
    else save.looks[slot] = id;
    player.setLook(currentLook());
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
        setAppearance,
        look: () => currentLook(),
        upgrade(staff) {
          const cost = save.weapons[staff] === undefined ? null : upgradeCost(save.weapons[staff]);
          if (cost === null || save.gold < cost) return false;
          save.gold -= cost;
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
    panelCleanup = renderShop(overlay, {
      save,
      actions: {
        close: closePanel,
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
          sfx.coins();
          persist();
          updateHud();
          return true;
        },
        setLook,
        setAppearance,
        equip(slot, id) {
          save.gear[slot] = id;
          refreshStats();
          persist();
        },
        look: () => currentLook(),
      },
    });
  }

  function openSettings(message) {
    if (!panel && !openPanel('settings')) return;
    panel = 'settings';
    renderSettings(overlay, {
      message,
      settings: { sound: settings.sound, map: settings.map },
      fullscreen: { supported: Boolean(document.fullscreenEnabled), active: Boolean(document.fullscreenElement) },
      newGamePlus: save.bosses.volcano && save.cycle < MAX_CYCLE ? { round: save.cycle + 1 } : null,
      actions: {
        close: closePanel,
        newGamePlus: () => startNewGamePlus(),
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
    if (save.weapons[id] === undefined) return;
    save.equipped = id;
    refreshStats();
    persist();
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
    if (!panel) world.update?.(dt, me);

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
    drawPops(dt);
    drawEdgeMarkers(me);
    if (boss && !bossBar.hidden) {
      bossName.textContent = `${boss.name}, level ${boss.level}`;
      bossFill.style.width = `${(Math.max(0, boss.hp) / boss.maxHp) * 100}%`;
    }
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
    const tint = e.flash > 0 ? 'flash' : e.rage > 0.15 ? 'rage' : null;
    for (const m of e.model.materials) {
      if (!m.emissive || (!tint && !m.userData.tinted)) continue;
      if (!m.userData.base) m.userData.base = { color: m.emissive.clone(), intensity: m.emissiveIntensity };
      if (tint === 'flash') m.emissive.setRGB(0.9, 0.9, 0.9);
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
        panelHead({ title: worldText.textContent, meta: 'Walk around to fill in the map. Gold: chests not yet opened.', onClose: closePanel }),
        canvas,
      ),
    );
    createMap(canvas, size)(mapView(false, 66));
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
  const markers = [];
  function drawEdgeMarkers(me) {
    const { width, height } = canvasHost.getBoundingClientRect();
    const list = panel || loading ? [] : enemies.filter((e) => e.state === 'chase' && distance(e, me) < 30).slice(0, 10);
    let used = 0;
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
      const x = width / 2 + dx * k * (width / 2 - inset);
      const y = height / 2 + dy * k * (height / 2 - inset);
      let el = markers[used];
      if (!el) {
        el = h('span', { class: 'ar-edge' });
        markers.push(el);
        edges.append(el);
      }
      el.hidden = false;
      el.classList.toggle('is-boss', Boolean(e.boss));
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${Math.atan2(dy, dx)}rad)`;
      used += 1;
    }
    for (let i = used; i < markers.length; i += 1) markers[i].hidden = true;
  }

  // Damage numbers float up from where the hit landed.
  function pop(text, x, y, z, cls) {
    if (pops.length > 40) return;
    const el = h('span', { class: `ar-pop ${cls}` }, text);
    floaters.append(el);
    pops.push({ el, x, y, z, age: 0 });
  }

  function drawPops(dt) {
    const { width, height } = canvasHost.getBoundingClientRect();
    for (const p of [...pops]) {
      p.age += dt;
      if (p.age > 0.9) {
        p.el.remove();
        pops.splice(pops.indexOf(p), 1);
        continue;
      }
      tmp.set(p.x, p.y + p.age * 1.2, p.z).project(camera);
      p.el.style.transform = `translate(${((tmp.x + 1) / 2) * width}px, ${((1 - tmp.y) / 2) * height}px) translate(-50%, -50%)`;
      p.el.style.opacity = String(1 - Math.max(0, p.age - 0.6) / 0.3);
    }
  }

  function updateHud() {
    hpFill.style.width = `${(Math.max(0, save.hp) / stats.maxHp) * 100}%`;
    hpText.textContent = `${Math.ceil(Math.max(0, save.hp))} / ${stats.maxHp}`;
    xpFill.style.width = `${Math.min(100, (save.xp / xpToNext(save.level)) * 100)}%`;
    levelText.textContent = `Lv ${save.level}`;
    goldText.textContent = String(save.gold);
  }

  function showWeapon() {
    const upgrade = save.weapons[save.equipped];
    weaponDot.style.background = WEAPONS[save.equipped].color;
    weaponText.textContent = `${WEAPONS[save.equipped].name}${upgrade ? ` +${upgrade}` : ''}`;
    if (shownWeapon !== save.equipped) {
      player.setWeapon(save.equipped, WEAPONS[save.equipped].color);
      shownWeapon = save.equipped;
    }
  }

  function showBanner(text) {
    banner.textContent = text;
    banner.classList.remove('is-showing');
    void banner.offsetWidth;
    banner.classList.add('is-showing');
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
      return fight && { active: fight.active, phase: fight.phase, adds: fight.adds.length };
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
    openMap: () => openMap(),
    get zoom() {
      return zoom;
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
    clearTimeout(showNotice.timer);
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
function dispose(object) {
  object?.traverse((m) => {
    if (m.isMesh || m.isLine || m.isSprite || m.isPoints) {
      m.geometry?.dispose();
      for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
        for (const key of ['map', 'bumpMap', 'emissiveMap']) x?.[key]?.dispose();
        x?.dispose();
      }
    }
  });
}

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
