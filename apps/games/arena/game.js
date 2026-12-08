// Arena: explore a forest from a safe clearing. Enemies wait in camps, harder
// further out; they fight only when you come close or hit them, follow you
// a limited distance and then walk home. The hero attacks the nearest enemy
// in range on its own, with the equipped staff. Defeated enemies give
// experience and gold and come back after a while; some drop new staffs.
// Gold upgrades staffs in the menu. Progress and position are saved
// ("plays", id "arena-save"); the menu can export, load and reset it.
//
// Rules: logic.js, weapons.js, save.js. Figures: models.js. Scene: world.js.
// Steering: input.js. Menu: menu.js.

import * as THREE from '../lib/three/three.module.min.js';
import { h, mount as mountNodes } from '../../../core/dom.js';
import { downloadJSON } from '../../../core/util.js';
import {
  ATTACK_RANGE,
  PLAYER_RADIUS,
  RESPAWN_TIME,
  campLayout,
  chainTargets,
  difficulty,
  distance,
  enemyStats,
  goldReward,
  keepInWorld,
  nearestN,
  playerStats,
  pushOut,
  within,
  xpReward,
  xpToNext,
} from './logic.js';
import { WEAPONS, rollDrop, upgradeCost, weaponEffect } from './weapons.js';
import { SAVE_ID, exportFile, newSave, normalizeSave } from './save.js';
import { boar, bolt, campTimer, golem, healthBar, hero, levelLabel, lightning, slime, splashRing } from './models.js';
import { buildWorld } from './world.js';
import { createInput } from './input.js';
import { renderMenu } from './menu.js';
import { summary } from './summary.js';

export { summary };

const CAMERA_OFFSET = new THREE.Vector3(0, 13, 10);
const AUTOSAVE_EVERY = 20; // seconds
const SHOW_LABEL_WITHIN = 13;
const SHOW_TIMER_WITHIN = 22;
const RESPAWN_CLEARANCE = 14; // enemies come back only when the hero is this far from their spot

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
  const floaters = h('div', { class: 'ar-floaters', 'aria-hidden': 'true' });
  const banner = h('div', { class: 'ar-banner', 'aria-live': 'polite' });
  const notice = h('div', { class: 'ar-notice', 'aria-live': 'polite' });
  const hint = h('div', { class: 'ar-hint' }, matchMedia('(pointer: coarse)').matches ? 'Drag anywhere to move' : 'Move with WASD or the arrow keys, or drag');
  const overlay = h('div', { class: 'ar-overlay', hidden: true });
  const stickKnob = h('span', { class: 'ar-stick__knob' });
  const stickBase = h('div', { class: 'ar-stick', hidden: true }, stickKnob);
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
        h('button', { class: 'ar-chip ar-chip--button ar-chip--icon', type: 'button', 'aria-label': 'Menu', onclick: () => openMenu() }, '☰'),
      ),
    ),
    h(
      'div',
      { class: 'ar-bars' },
      h('div', { class: 'ar-bar ar-bar--hp', role: 'img', 'aria-label': 'Health' }, hpFill, hpText),
      h('div', { class: 'ar-xprow' }, levelText, h('div', { class: 'ar-bar ar-bar--xp', role: 'img', 'aria-label': 'Experience' }, xpFill)),
    ),
  );
  const weaponPill = h('button', { class: 'ar-chip ar-chip--button ar-weaponpill', type: 'button', onclick: () => openMenu() }, weaponDot, weaponText);
  const frame = h('div', { class: 'ar-root' }, canvasHost, floaters, stickBase, hud, weaponPill, notice, banner, hint, overlay);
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

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 120);
  const { sun, obstacles } = buildWorld(scene);
  const player = hero();
  scene.add(player.group);

  function resize() {
    const { width, height } = canvasHost.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = camera.aspect < 1 ? 62 : 50; // portrait phones see less to the sides
    camera.updateProjectionMatrix();
  }
  const resizer = new ResizeObserver(resize);
  resizer.observe(canvasHost);
  resize();

  const input = createInput({ surface: frame, stickBase, stickKnob, onMenu: () => (menuOpen ? closeMenu() : openMenu()) });

  // ---- state ----------------------------------------------------------------
  let save = normalizeSave(store.get('plays', SAVE_ID)) ?? newSave();
  let menuOpen = false;
  let dead = false;
  let moved = false;
  let cooldown = 0.6;
  let walk = 0;
  let sinceSave = 0;
  let changed = false;
  const enemies = campLayout(obstacles).map(createEnemy);
  const camps = createCampTimers();
  const bolts = [];
  const effects = [];
  const pops = [];

  placeHero();

  function placeHero() {
    pushOut(save.player, PLAYER_RADIUS, obstacles);
    player.group.position.set(save.player.x, 0, save.player.z);
    camera.position.set(save.player.x, 0, save.player.z).add(CAMERA_OFFSET);
    camera.lookAt(save.player.x, 0.8, save.player.z);
    showWeapon();
    updateHud();
  }

  function persist() {
    store.put('plays', { id: SAVE_ID, game: 'arena', ...save, player: { ...save.player }, weapons: { ...save.weapons }, misses: { ...save.misses } });
    sinceSave = 0;
    changed = false;
  }

  // ---- loop -----------------------------------------------------------------
  let last = performance.now();
  let raf = requestAnimationFrame(loop);
  const tmp = new THREE.Vector3();

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!menuOpen && !dead) update(dt);
    render(dt);
  }

  function update(dt) {
    const stats = playerStats(save.level);
    const effect = weaponEffect(save.equipped, save.weapons[save.equipped]);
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
      me.x += dir.x * stats.speed * dt;
      me.z += dir.z * stats.speed * dt;
      pushOut(me, PLAYER_RADIUS, obstacles);
      keepInWorld(me, PLAYER_RADIUS);
      me.facing = turnTowards(me.facing, Math.atan2(dir.x, dir.z), dt * 12);
      walk += dt * 10 * Math.hypot(dir.x, dir.z);
      changed = true;
    }
    save.hp = Math.min(stats.maxHp, save.hp + stats.regen * dt);

    // Attack whatever is nearest and in range.
    cooldown -= dt;
    const targets = nearestN(me, enemies, ATTACK_RANGE, effect.targets);
    if (targets.length && cooldown <= 0) {
      cooldown = effect.cooldown * stats.haste;
      attack(targets, Math.max(1, Math.round(stats.damage * effect.damage)), effect);
    }
    if (targets.length && !moving) me.facing = turnTowards(me.facing, Math.atan2(targets[0].x - me.x, targets[0].z - me.z), dt * 10);

    for (const e of enemies) updateEnemy(e, dt);
    separate();

    // Bolts fly to their target (or to where it was).
    for (const b of [...bolts]) {
      if (b.target.hp > 0) b.aim.set(b.target.x, 0.6, b.target.z);
      tmp.subVectors(b.aim, b.mesh.position);
      const d = tmp.length();
      const step = b.speed * dt;
      if (d <= step + (b.target.hp > 0 ? b.target.radius * 0.6 : 0.1)) {
        land(b);
        scene.remove(b.mesh);
        dispose(b.mesh);
        bolts.splice(bolts.indexOf(b), 1);
      } else {
        b.mesh.position.addScaledVector(tmp, step / d);
      }
    }
    updateHud();
  }

  // ---- attacks --------------------------------------------------------------

  function attack(targets, damage, effect) {
    const colour = WEAPONS[save.equipped].color;
    player.staff.rotation.x = -0.6; // a little swing, eased back in render()
    const from = player.orb.getWorldPosition(new THREE.Vector3());
    if (effect.chains) {
      // Lightning: instant, jumps from enemy to enemy.
      const chain = chainTargets(targets[0], enemies, effect.chains, effect.chainRange);
      const points = [from, ...chain.map((e) => new THREE.Vector3(e.x, 0.8, e.z))];
      const line = lightning(points, colour);
      scene.add(line);
      effects.push({ mesh: line, age: 0, life: 0.18, kind: 'line' });
      chain.forEach((e, i) => hitEnemy(e, Math.max(1, Math.round(damage * effect.falloff ** i))));
      return;
    }
    for (const target of targets) {
      const mesh = bolt(colour, effect.splash ? 1.5 : 1);
      mesh.position.copy(from);
      scene.add(mesh);
      bolts.push({ mesh, target, damage, splash: effect.splash, speed: effect.splash ? 14 : 18, aim: new THREE.Vector3(target.x, 0.6, target.z) });
    }
  }

  function land(b) {
    const where = { x: b.aim.x, z: b.aim.z };
    if (b.target.hp > 0) hitEnemy(b.target, b.damage);
    if (b.splash) {
      for (const e of within(where, enemies, b.splash.radius)) if (e !== b.target) hitEnemy(e, Math.max(1, Math.round(b.damage * b.splash.share)));
      const ring = splashRing(WEAPONS[save.equipped].color, b.splash.radius);
      ring.position.x = where.x;
      ring.position.z = where.z;
      ring.scale.setScalar(0.3);
      scene.add(ring);
      effects.push({ mesh: ring, age: 0, life: 0.35, kind: 'ring' });
    }
  }

  function hitEnemy(e, damage) {
    if (e.hp <= 0) return;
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
    if (e.hp > 0 && e.state !== 'return') e.state = 'chase';
  }

  function defeat(e) {
    e.hp = 0;
    e.state = 'dead';
    e.dying = 0.0001;
    e.respawnIn = RESPAWN_TIME;
    e.bar.group.visible = e.label.sprite.visible = false;
    save.kills += 1;
    const gold = goldReward(e.kind, e.level);
    save.gold += gold;
    pop(`+${gold}`, e.x, e.height - 0.5, e.z, 'ar-pop--gold');
    gainXp(xpReward(e.kind, e.level, save.level));
    const drop = rollDrop(e.kind, save.weapons, save.misses);
    save.misses = drop.misses;
    if (drop.weapon) found(drop.weapon);
    changed = true;
  }

  function gainXp(amount) {
    save.xp += amount;
    let up = false;
    while (save.xp >= xpToNext(save.level)) {
      save.xp -= xpToNext(save.level);
      save.level += 1;
      up = true;
    }
    if (up) {
      save.hp = playerStats(save.level).maxHp;
      showBanner(`Level ${save.level}`);
      for (const e of enemies) e.rated = null; // level colours change
      persist();
    }
  }

  function found(id) {
    save.weapons[id] = 0;
    persist();
    showBanner(`Found: ${WEAPONS[id].name}`);
    mountNodes(
      notice,
      h(
        'div',
        { class: 'ar-notice__card' },
        h('span', { class: 'ar-weaponpill__dot', style: { background: WEAPONS[id].color } }),
        h('span', null, `${WEAPONS[id].name} found`),
        h(
          'button',
          {
            class: 'ar-btn ar-btn--small ar-btn--primary',
            type: 'button',
            onclick: () => {
              equip(id);
              notice.replaceChildren();
            },
          },
          'Equip',
        ),
      ),
    );
    clearTimeout(found.timer);
    found.timer = setTimeout(() => notice.replaceChildren(), 8000);
  }

  function equip(id) {
    if (save.weapons[id] === undefined) return;
    save.equipped = id;
    showWeapon();
    persist();
  }

  // ---- enemies --------------------------------------------------------------

  function createEnemy(spot) {
    const stats = enemyStats(spot.kind, spot.level);
    const model = spot.kind === 'boar' ? boar() : spot.kind === 'golem' ? golem() : slime(spot.level <= 3 ? '#7fcf5a' : '#4fb3a9');
    const bar = healthBar(spot.kind === 'slime' ? 0.9 : 1.3);
    const label = levelLabel();
    const height = { slime: 1.3, boar: 1.75, golem: 2.75 }[spot.kind];
    model.group.position.set(spot.x, 0, spot.z);
    model.group.rotation.y = Math.random() * Math.PI * 2;
    scene.add(model.group, bar.group, label.sprite);
    return {
      ...stats,
      id: spot.id,
      camp: spot.camp,
      homeX: spot.x,
      homeZ: spot.z,
      x: spot.x,
      z: spot.z,
      model,
      bar,
      label,
      height,
      state: 'idle',
      hitIn: 0.6,
      flash: 0,
      dying: 0,
      respawnIn: 0,
      bob: Math.random() * 6,
      facing: model.group.rotation.y,
      age: 1,
      rated: null,
    };
  }

  function updateEnemy(e, dt) {
    const me = save.player;
    if (e.state === 'dead') {
      if (e.dying) e.dying += dt;
      e.respawnIn -= dt;
      // Comes back at home, but not right in front of the hero.
      if (e.respawnIn <= 0 && Math.hypot(me.x - e.homeX, me.z - e.homeZ) > RESPAWN_CLEARANCE) {
        Object.assign(e, { x: e.homeX, z: e.homeZ, hp: e.maxHp, state: 'idle', dying: 0, age: 0, hitIn: 0.6 });
      }
      return;
    }
    e.flash = Math.max(0, e.flash - dt);
    e.hitIn -= dt;
    const d = distance(e, me);
    const fromHome = Math.hypot(e.x - e.homeX, e.z - e.homeZ);

    if (e.state === 'idle') {
      if (d < e.aggro) provoke(e);
      else {
        e.bob += dt * 2; // breathing in place
        return;
      }
    }
    if (e.state === 'chase' && fromHome > e.leash) e.state = 'return';

    if (e.state === 'chase') {
      const reach = e.radius + PLAYER_RADIUS;
      if (d > reach) step(e, me.x, me.z, Math.min(e.speed * dt, d - reach));
      else if (e.hitIn <= 0) {
        e.hitIn = e.hitEvery;
        hurtPlayer(e.damage);
      }
      e.facing = Math.atan2(me.x - e.x, me.z - e.z);
    } else if (e.state === 'return') {
      // Walks home and heals on the way; ignores the hero until it is back.
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.25 * dt);
      if (fromHome < 0.3) {
        e.state = 'idle';
        e.hp = e.maxHp;
      } else {
        step(e, e.homeX, e.homeZ, Math.min(e.speed * 1.4 * dt, fromHome));
        e.facing = Math.atan2(e.homeX - e.x, e.homeZ - e.z);
      }
    }
    pushOut(e, e.radius, obstacles);
    keepInWorld(e, e.radius);
    e.bob += dt * (e.kind === 'slime' ? 7 : 9);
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
        const d = Math.hypot(dx, dz);
        const min = (a.radius + b.radius) * 0.95;
        if (d < min && d > 1e-6) {
          const push = min - d;
          a.x -= (dx / d) * push * (b.state === 'idle' ? 1 : 0.5);
          a.z -= (dz / d) * push * (b.state === 'idle' ? 1 : 0.5);
        }
      }
    }
  }

  // ---- the hero gets hurt ---------------------------------------------------

  function hurtPlayer(damage) {
    save.hp -= damage;
    pop(`-${damage}`, save.player.x, 2.3, save.player.z, 'ar-pop--hurt');
    frame.classList.remove('is-hurt');
    void frame.offsetWidth;
    frame.classList.add('is-hurt');
    if (save.hp <= 0) defeated();
  }

  function defeated() {
    save.hp = 0;
    dead = true;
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
    dead = false;
    overlay.hidden = true;
    save.hp = playerStats(save.level).maxHp;
    save.player = { x: 0, z: 0, facing: 0 };
    for (const e of enemies) if (e.state === 'chase') e.state = 'return';
    placeHero();
    persist();
  }

  // ---- menu -----------------------------------------------------------------

  const fullscreenSupported = Boolean(document.fullscreenEnabled);

  function openMenu(message) {
    if (dead) return;
    menuOpen = true;
    input.clear();
    renderMenu(overlay, {
      save,
      message,
      fullscreen: { supported: fullscreenSupported, active: Boolean(document.fullscreenElement) },
      actions: {
        onContinue: closeMenu,
        onEquip: (id) => {
          equip(id);
          openMenu();
        },
        onUpgrade: (id) => {
          const cost = upgradeCost(save.weapons[id]);
          if (cost === null || save.gold < cost) return;
          save.gold -= cost;
          save.weapons[id] += 1;
          showWeapon();
          persist();
          openMenu(`${WEAPONS[id].name} is now +${save.weapons[id]}.`);
        },
        onFullscreen: async () => {
          try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
          } catch {
            // refused by the browser
          }
          openMenu();
        },
        onExport: () => {
          persist();
          downloadJSON(`arena-level-${save.level}-${new Date().toISOString().slice(0, 10)}.json`, exportFile(save));
        },
        onImport: async (file) => {
          let loaded = null;
          try {
            loaded = normalizeSave(JSON.parse(await file.text()));
          } catch {
            loaded = null;
          }
          if (!loaded) {
            openMenu('That file is not an Arena savegame.');
            return;
          }
          loadSave(loaded);
          openMenu(`Savegame loaded: level ${save.level}.`);
        },
        onReset: () => {
          loadSave(newSave());
          openMenu('Progress reset. A fresh start in the clearing.');
        },
        onLeave: () => exit(),
      },
    });
    overlay.hidden = false;
  }

  function closeMenu() {
    menuOpen = false;
    overlay.hidden = true;
    overlay.replaceChildren();
    last = performance.now();
  }

  function loadSave(next) {
    save = next;
    for (const e of enemies) {
      Object.assign(e, { x: e.homeX, z: e.homeZ, hp: e.maxHp, state: 'idle', dying: 0, age: 1, rated: null, respawnIn: 0 });
    }
    for (const b of bolts) {
      scene.remove(b.mesh);
      dispose(b.mesh);
    }
    bolts.length = 0;
    placeHero();
    persist();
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
    const moving = Math.hypot(dir.x, dir.z) > 0 && !menuOpen && !dead;
    const swing = Math.sin(walk) * 0.6;
    player.legL.rotation.x = moving ? swing : player.legL.rotation.x * 0.8;
    player.legR.rotation.x = moving ? -swing : player.legR.rotation.x * 0.8;
    p.position.y = moving ? Math.abs(Math.cos(walk)) * 0.06 : 0;
    player.staff.rotation.x *= 0.85;
    p.rotation.z = dead ? Math.min(Math.PI / 2, p.rotation.z + dt * 4) : 0;

    for (const e of enemies) drawEnemy(e, dt, me);
    drawCampTimers(me);
    for (const b of bolts) b.mesh.rotation.y += dt * 8;
    for (const fx of [...effects]) {
      fx.age += dt;
      const t = fx.age / fx.life;
      if (t >= 1) {
        scene.remove(fx.mesh);
        dispose(fx.mesh);
        effects.splice(effects.indexOf(fx), 1);
        continue;
      }
      if (fx.kind === 'ring') fx.mesh.scale.setScalar(0.3 + t * 0.7);
      fx.mesh.material.opacity = 1 - t;
    }

    // The camera follows smoothly; the sun's shadow box follows the hero.
    tmp.set(me.x, 0, me.z).add(CAMERA_OFFSET);
    camera.position.lerp(tmp, 1 - Math.exp(-dt * 6));
    camera.lookAt(camera.position.x - CAMERA_OFFSET.x, 0.8, camera.position.z - CAMERA_OFFSET.z);
    sun.position.set(me.x + 12, 22, me.z + 8);
    sun.target.position.set(me.x, 0, me.z);

    renderer.render(scene, camera);
    drawPops(dt);
  }

  function drawEnemy(e, dt, me) {
    const g = e.model.group;
    const d = distance(e, me);
    const gone = e.state === 'dead' && (!e.dying || e.dying > 0.35);
    g.visible = !gone && d < 42;
    if (!g.visible) {
      e.bar.group.visible = e.label.sprite.visible = false;
      return;
    }
    g.position.set(e.x, 0, e.z);
    g.rotation.y = e.facing;
    e.age += dt;
    const grow = Math.min(1, e.age / 0.3);
    if (e.state === 'dead') {
      const k = Math.max(0.01, 1 - e.dying / 0.35);
      g.scale.set(k * 1.2, k * 0.6, k * 1.2);
    } else if (e.kind === 'slime') {
      const squash = Math.sin(e.bob) * (e.state === 'idle' ? 0.05 : 0.12);
      g.scale.set(grow * (1 - squash * 0.5), grow * (1 + squash), grow * (1 - squash * 0.5));
    } else {
      g.scale.setScalar(grow);
      g.position.y = e.state === 'idle' ? 0 : Math.abs(Math.sin(e.bob)) * 0.05;
    }
    const f = e.flash > 0 ? 0.9 : 0;
    for (const m of e.model.materials) m.emissive.setRGB(f, f, f);

    const showInfo = e.state !== 'dead' && (d < SHOW_LABEL_WITHIN || e.state === 'chase');
    e.bar.group.visible = showInfo && e.hp < e.maxHp;
    e.label.sprite.visible = showInfo;
    if (showInfo) {
      const rating = difficulty(e.level, save.level);
      if (e.rated !== rating) {
        e.label.draw(e.level, rating);
        e.rated = rating;
      }
      e.label.sprite.position.set(e.x, e.height + (e.bar.group.visible ? 0.32 : 0.05), e.z);
      if (e.bar.group.visible) {
        e.bar.fill.scale.x = Math.max(0.001, e.hp / e.maxHp);
        e.bar.group.position.set(e.x, e.height, e.z);
        e.bar.group.quaternion.copy(camera.quaternion);
      }
    }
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
      scene.add(camp.timer.sprite);
    }
    return [...byCamp.values()];
  }

  /** "↻ 32 s" where defeated enemies of a camp will come back (the soonest one). */
  function drawCampTimers(me) {
    for (const camp of camps) {
      const waiting = camp.members.filter((e) => e.state === 'dead' && (!e.dying || e.dying > 0.35));
      const near = Math.hypot(me.x - camp.x, me.z - camp.z) < SHOW_TIMER_WITHIN;
      camp.timer.sprite.visible = waiting.length > 0 && near;
      if (!camp.timer.sprite.visible) continue;
      const soonest = Math.min(...waiting.map((e) => e.respawnIn));
      const blocked = waiting.some((e) => e.respawnIn <= 0 && Math.hypot(me.x - e.homeX, me.z - e.homeZ) <= RESPAWN_CLEARANCE);
      camp.timer.draw(soonest > 0 ? `↻ ${Math.ceil(soonest)} s` : blocked ? '↻ when you step away' : '↻ now');
    }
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
    const stats = playerStats(save.level);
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
    player.orb.material.color.set(WEAPONS[save.equipped].color);
  }

  function showBanner(text) {
    banner.textContent = text;
    banner.classList.remove('is-showing');
    void banner.offsetWidth;
    banner.classList.add('is-showing');
  }

  // Switching away saves and opens the menu (so the game waits).
  const onVisibility = () => {
    if (document.visibilityState !== 'hidden') return;
    persist();
    store.flush?.();
    if (!menuOpen && !dead) openMenu();
  };
  document.addEventListener('visibilitychange', onVisibility);

  frame.arena = { get save() { return save; }, enemies, camps, get menuOpen() { return menuOpen; } }; // for the browser test

  let cleanedUp = false;
  return () => {
    if (cleanedUp) return;
    cleanedUp = true;
    persist();
    cancelAnimationFrame(raf);
    clearTimeout(found.timer);
    document.removeEventListener('visibilitychange', onVisibility);
    resizer.disconnect();
    input.dispose();
    dispose(scene);
    renderer.dispose();
    renderer.forceContextLoss();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
}

/** Free the GPU memory of an object and everything in it. */
function dispose(object) {
  object.traverse((m) => {
    if (m.isMesh || m.isLine || m.isSprite) {
      m.geometry?.dispose();
      for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
        x.map?.dispose();
        x.dispose();
      }
    }
  });
}

/** Turn an angle towards another by at most `step` radians, the short way round. */
function turnTowards(from, to, step) {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= step ? to : from + Math.sign(diff) * step;
}
