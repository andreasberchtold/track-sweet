// Arena: run around a clearing in the woods; the hero attacks the nearest
// enemy on its own. Defeated enemies give experience; levels make the hero
// stronger. The best run is saved ("plays", id "arena-best").
//
// Rules are in logic.js, figures in models.js, the scene in world.js,
// steering in input.js.

import * as THREE from '../lib/three/three.module.min.js';
import { h, mount as mountNodes } from '../../../core/dom.js';
import {
  BOLT_SPEED,
  PLAYER_RADIUS,
  distance,
  enemyStats,
  formatTime,
  keepInWorld,
  nearestInRange,
  pickKind,
  playerStats,
  pushOut,
  spawnPoint,
  spawnRules,
  updateBest,
  xpToNext,
} from './logic.js';
import { boar, bolt, healthBar, hero, slime } from './models.js';
import { buildWorld } from './world.js';
import { createInput } from './input.js';
import { BEST_ID, summary } from './summary.js';

export { summary };

const CAMERA_OFFSET = new THREE.Vector3(0, 13, 10);

export function mount({ root, store }) {
  // ---- page -----------------------------------------------------------------
  const canvasHost = h('div', { class: 'ar-canvas' });
  const hpFill = h('span', { class: 'ar-bar__fill' });
  const hpText = h('span', { class: 'ar-bar__text' });
  const xpFill = h('span', { class: 'ar-bar__fill' });
  const levelText = h('span', { class: 'ar-level' });
  const killsText = h('span');
  const timeText = h('span');
  const pauseButton = h('button', { class: 'ar-pause', type: 'button', 'aria-label': 'Pause', onclick: () => togglePause() }, '❚❚');
  const floaters = h('div', { class: 'ar-floaters', 'aria-hidden': 'true' });
  const banner = h('div', { class: 'ar-banner', 'aria-live': 'polite' });
  const hint = h('div', { class: 'ar-hint' }, matchMedia('(pointer: coarse)').matches ? 'Drag anywhere to move' : 'Move with WASD or the arrow keys, or drag');
  const overlay = h('div', { class: 'ar-overlay', hidden: true });
  const stickKnob = h('span', { class: 'ar-stick__knob' });
  const stickBase = h('div', { class: 'ar-stick', hidden: true }, stickKnob);
  const hud = h(
    'div',
    { class: 'ar-hud' },
    h(
      'div',
      { class: 'ar-bars' },
      h('div', { class: 'ar-bar ar-bar--hp', role: 'img', 'aria-label': 'Health' }, hpFill, hpText),
      h('div', { class: 'ar-xprow' }, levelText, h('div', { class: 'ar-bar ar-bar--xp', role: 'img', 'aria-label': 'Experience' }, xpFill)),
    ),
    h('div', { class: 'ar-score' }, h('span', { class: 'ar-score__item' }, killsText), h('span', { class: 'ar-score__item' }, timeText), pauseButton),
  );
  const frame = h('div', { class: 'ar-root' }, canvasHost, floaters, stickBase, hud, banner, hint, overlay);
  mountNodes(root, frame);

  // Fill the screen below the game bar.
  function fitHeight() {
    const top = frame.getBoundingClientRect().top + window.scrollY;
    let height = Math.max(320, window.innerHeight - top - 12);
    frame.style.height = `${height}px`;
    // Whatever still sticks out below (page padding) comes off the game.
    const over = document.documentElement.scrollHeight - window.innerHeight;
    if (over > 0) frame.style.height = `${Math.max(320, (height -= over))}px`;
  }
  fitHeight();

  // ---- 3D -------------------------------------------------------------------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    mountNodes(root, h('p', { class: 'pa-muted' }, 'This browser cannot show 3D graphics (WebGL is turned off or not supported).'));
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
    fitHeight();
    const { width, height } = canvasHost.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Portrait phones see less to the sides: pull back a little.
    camera.fov = camera.aspect < 1 ? 60 : 50;
    camera.updateProjectionMatrix();
  }
  const resizer = new ResizeObserver(resize);
  resizer.observe(canvasHost);
  window.addEventListener('resize', resize);
  resize();

  const input = createInput({ surface: frame, stickBase, stickKnob, onPause: () => togglePause() });

  // ---- state ----------------------------------------------------------------
  let state;
  const enemies = [];
  const bolts = [];
  const pops = [];

  function newRun() {
    for (const e of enemies) removeEnemy(e);
    for (const b of bolts) {
      scene.remove(b.mesh);
      dispose(b.mesh);
    }
    enemies.length = bolts.length = 0;
    floaters.replaceChildren();
    pops.length = 0;
    state = {
      time: 0,
      level: 1,
      xp: 0,
      kills: 0,
      hp: playerStats(1).maxHp,
      cooldown: 0.5,
      spawnIn: 0.8,
      over: false,
      paused: false,
      moved: false,
      player: { x: 0, z: 0, facing: 0 },
      walk: 0,
    };
    player.group.position.set(0, 0, 0);
    camera.position.copy(CAMERA_OFFSET);
    camera.lookAt(0, 0.8, 0);
    overlay.hidden = true;
    hint.hidden = false;
    hud.hidden = false;
    updateHud();
  }

  // ---- loop -----------------------------------------------------------------
  let last = performance.now();
  let raf = requestAnimationFrame(loop);
  const tmp = new THREE.Vector3();

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const menuOpen = Boolean(document.querySelector('dialog[open]'));
    if (!state.over && !state.paused && !menuOpen) update(dt);
    render(dt);
  }

  function update(dt) {
    const s = state;
    const stats = playerStats(s.level);
    s.time += dt;

    // Move.
    const dir = input.direction();
    const moving = Math.hypot(dir.x, dir.z) > 0;
    if (moving) {
      if (!s.moved) {
        s.moved = true;
        hint.hidden = true;
      }
      s.player.x += dir.x * stats.speed * dt;
      s.player.z += dir.z * stats.speed * dt;
      pushOut(s.player, PLAYER_RADIUS, obstacles);
      keepInWorld(s.player, PLAYER_RADIUS);
      s.player.facing = turnTowards(s.player.facing, Math.atan2(dir.x, dir.z), dt * 12);
      s.walk += dt * 10 * Math.hypot(dir.x, dir.z);
    }
    s.hp = Math.min(stats.maxHp, s.hp + stats.regen * dt);

    // Spawn.
    s.spawnIn -= dt;
    const rules = spawnRules(s.time);
    if (s.spawnIn <= 0) {
      s.spawnIn = rules.interval;
      if (enemies.filter((e) => e.hp > 0).length < rules.maxAlive) addEnemy(pickKind(s.time), spawnPoint(s.player));
    }

    // Attack the nearest enemy in range.
    s.cooldown -= dt;
    const target = nearestInRange(s.player, enemies, stats.range);
    if (target && s.cooldown <= 0) {
      s.cooldown = stats.cooldown;
      fire(target, stats.damage);
    }
    if (target && !moving) s.player.facing = turnTowards(s.player.facing, Math.atan2(target.x - s.player.x, target.z - s.player.z), dt * 10);

    // Enemies walk towards the hero and hit on contact.
    for (const e of enemies) {
      if (e.hp <= 0) {
        e.dying += dt;
        continue;
      }
      e.hitIn -= dt;
      e.flash = Math.max(0, e.flash - dt);
      const d = distance(e, s.player);
      const reach = e.radius + PLAYER_RADIUS;
      if (d > reach) {
        const step = Math.min(e.speed * dt, d - reach);
        e.x += ((s.player.x - e.x) / d) * step;
        e.z += ((s.player.z - e.z) / d) * step;
      } else if (e.hitIn <= 0) {
        e.hitIn = 1;
        hurtPlayer(e.damage);
      }
      e.facing = Math.atan2(s.player.x - e.x, s.player.z - e.z);
      e.bob += dt * (e.kind === 'slime' ? 7 : 9);
    }
    separate();
    for (const e of enemies) {
      if (e.hp > 0) {
        pushOut(e, e.radius, obstacles);
        keepInWorld(e, e.radius);
      }
    }
    for (const e of enemies.filter((x) => x.hp <= 0 && x.dying > 0.35)) removeEnemy(e);

    // Bolts fly to their target (or where it was).
    for (const b of bolts) {
      if (b.target.hp > 0) b.aim.set(b.target.x, 0.6, b.target.z);
      tmp.subVectors(b.aim, b.mesh.position);
      const d = tmp.length();
      const step = BOLT_SPEED * dt;
      if (d <= step + (b.target.hp > 0 ? b.target.radius * 0.6 : 0.1)) {
        b.done = true;
        if (b.target.hp > 0) hitEnemy(b.target, b.damage);
      } else {
        b.mesh.position.addScaledVector(tmp, step / d);
      }
    }
    for (const b of bolts.filter((x) => x.done)) {
      scene.remove(b.mesh);
      dispose(b.mesh);
      bolts.splice(bolts.indexOf(b), 1);
    }
    updateHud();
  }

  function fire(target, damage) {
    const mesh = bolt();
    player.orb.getWorldPosition(mesh.position);
    scene.add(mesh);
    bolts.push({ mesh, target, damage, aim: new THREE.Vector3(target.x, 0.6, target.z), done: false });
    player.staff.rotation.x = -0.6; // a little swing, eased back in render()
  }

  function hitEnemy(e, damage) {
    e.hp -= damage;
    e.flash = 0.12;
    pop(`${damage}`, e.x, e.height, e.z, 'ar-pop--hit');
    if (e.hp <= 0) {
      e.dying = 0.0001;
      e.bar.group.visible = false;
      state.kills += 1;
      gainXp(e.xp);
    }
  }

  function gainXp(amount) {
    const s = state;
    s.xp += amount;
    while (s.xp >= xpToNext(s.level)) {
      s.xp -= xpToNext(s.level);
      s.level += 1;
      s.hp = playerStats(s.level).maxHp;
      showBanner(`Level ${s.level}`);
    }
  }

  function hurtPlayer(damage) {
    state.hp -= damage;
    pop(`-${damage}`, state.player.x, 2.3, state.player.z, 'ar-pop--hurt');
    frame.classList.remove('is-hurt');
    void frame.offsetWidth;
    frame.classList.add('is-hurt');
    if (state.hp <= 0) gameOver();
  }

  function gameOver() {
    state.hp = 0;
    state.over = true;
    input.clear();
    const before = store.get('plays', BEST_ID);
    const best = updateBest(before, state);
    store.put('plays', { id: BEST_ID, game: 'arena', ...best });
    const newBest = !before || state.level > before.bestLevel || state.kills > before.bestKills || Math.floor(state.time) > before.bestTime;
    mountNodes(
      overlay,
      h(
        'div',
        { class: 'ar-card' },
        h('h3', { class: 'ar-card__title' }, 'Defeated'),
        h('p', null, `Level ${state.level}, ${state.kills} enemies defeated, ${formatTime(state.time)} survived.`),
        h('p', { class: 'pa-muted' }, newBest ? 'A new best!' : `Best: level ${best.bestLevel}, ${best.bestKills} defeated, ${formatTime(best.bestTime)}.`),
        h('button', { class: 'pa-btn pa-btn--primary', type: 'button', onclick: newRun }, 'Play again'),
      ),
    );
    overlay.hidden = false;
    overlay.querySelector('button').focus();
  }

  function togglePause(force) {
    if (state.over) return;
    state.paused = force ?? !state.paused;
    input.clear();
    pauseButton.setAttribute('aria-label', state.paused ? 'Continue' : 'Pause');
    pauseButton.textContent = state.paused ? '▶' : '❚❚';
    if (state.paused) {
      mountNodes(
        overlay,
        h(
          'div',
          { class: 'ar-card' },
          h('h3', { class: 'ar-card__title' }, 'Paused'),
          h('button', { class: 'pa-btn pa-btn--primary', type: 'button', onclick: () => togglePause(false) }, 'Continue'),
        ),
      );
      overlay.hidden = false;
    } else {
      overlay.hidden = true;
    }
  }

  // ---- enemies --------------------------------------------------------------

  function addEnemy(kind, at) {
    const stats = enemyStats(kind, state.time);
    const model = kind === 'boar' ? boar() : slime();
    const bar = healthBar(kind === 'boar' ? 1.3 : 0.9);
    const height = kind === 'boar' ? 1.75 : 1.3;
    model.group.position.set(at.x, 0, at.z);
    model.group.scale.setScalar(0.01); // grows in
    scene.add(model.group, bar.group);
    enemies.push({ ...stats, ...at, model, bar, height, hitIn: 0.5, flash: 0, dying: 0, bob: Math.random() * 6, facing: 0, age: 0 });
  }

  function removeEnemy(e) {
    scene.remove(e.model.group, e.bar.group);
    dispose(e.model.group);
    dispose(e.bar.group);
    const i = enemies.indexOf(e);
    if (i >= 0) enemies.splice(i, 1);
  }

  /** Enemies push each other apart so they do not stack up. */
  function separate() {
    for (let i = 0; i < enemies.length; i += 1) {
      const a = enemies[i];
      if (a.hp <= 0) continue;
      for (let j = i + 1; j < enemies.length; j += 1) {
        const b = enemies[j];
        if (b.hp <= 0) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const min = (a.radius + b.radius) * 0.95;
        if (d < min && d > 1e-6) {
          const push = (min - d) / 2;
          a.x -= (dx / d) * push;
          a.z -= (dz / d) * push;
          b.x += (dx / d) * push;
          b.z += (dz / d) * push;
        }
      }
    }
  }

  // ---- drawing --------------------------------------------------------------

  function render(dt) {
    const s = state;
    const p = player.group;
    p.position.set(s.player.x, 0, s.player.z);
    p.rotation.y = s.player.facing;
    const swing = Math.sin(s.walk) * 0.6;
    const moving = s.moved && Math.hypot(input.direction().x, input.direction().z) > 0 && !s.paused && !s.over;
    player.legL.rotation.x = moving ? swing : player.legL.rotation.x * 0.8;
    player.legR.rotation.x = moving ? -swing : player.legR.rotation.x * 0.8;
    p.position.y = moving ? Math.abs(Math.cos(s.walk)) * 0.06 : 0;
    player.staff.rotation.x *= 0.85;
    player.orb.material.color.setHSL(0.7, 0.9, 0.82 + Math.sin(s.time * 6) * 0.06);
    if (s.over) p.rotation.z = Math.min(Math.PI / 2, p.rotation.z + dt * 4);
    else p.rotation.z = 0;

    for (const e of enemies) {
      const g = e.model.group;
      g.position.set(e.x, 0, e.z);
      g.rotation.y = e.facing;
      e.age += dt;
      const grow = Math.min(1, e.age / 0.3);
      if (e.hp <= 0) {
        const k = Math.max(0.01, 1 - e.dying / 0.35);
        g.scale.set(k * 1.2, k * 0.6, k * 1.2);
      } else if (e.kind === 'slime') {
        const squash = Math.sin(e.bob) * 0.12;
        g.scale.set(grow * (1 - squash * 0.5), grow * (1 + squash), grow * (1 - squash * 0.5));
      } else {
        g.scale.setScalar(grow);
        g.position.y = Math.abs(Math.sin(e.bob)) * 0.05;
      }
      for (const m of e.model.materials) m.emissive.setRGB(e.flash > 0 ? 0.9 : 0, e.flash > 0 ? 0.9 : 0, e.flash > 0 ? 0.9 : 0);
      if (e.hp > 0 && e.hp < e.maxHp) {
        e.bar.group.visible = true;
        e.bar.fill.scale.x = Math.max(0.001, e.hp / e.maxHp);
        e.bar.group.position.set(e.x, e.height, e.z);
        e.bar.group.quaternion.copy(camera.quaternion); // always faces the camera
      }
    }
    for (const b of bolts) b.mesh.rotation.y += dt * 8;

    // The camera follows smoothly; the sun's shadow box follows the hero.
    tmp.set(s.player.x, 0, s.player.z).add(CAMERA_OFFSET);
    camera.position.lerp(tmp, 1 - Math.exp(-dt * 6));
    camera.lookAt(camera.position.x - CAMERA_OFFSET.x, 0.8, camera.position.z - CAMERA_OFFSET.z);
    sun.position.set(s.player.x + 12, 22, s.player.z + 8);
    sun.target.position.set(s.player.x, 0, s.player.z);

    renderer.render(scene, camera);
    drawPops(dt);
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
      if (p.age > 0.8) {
        p.el.remove();
        pops.splice(pops.indexOf(p), 1);
        continue;
      }
      tmp.set(p.x, p.y + p.age * 1.2, p.z).project(camera);
      p.el.style.transform = `translate(${((tmp.x + 1) / 2) * width}px, ${((1 - tmp.y) / 2) * height}px) translate(-50%, -50%)`;
      p.el.style.opacity = String(1 - Math.max(0, p.age - 0.5) / 0.3);
    }
  }

  function updateHud() {
    const s = state;
    const stats = playerStats(s.level);
    hpFill.style.width = `${(Math.max(0, s.hp) / stats.maxHp) * 100}%`;
    hpText.textContent = `${Math.ceil(Math.max(0, s.hp))} / ${stats.maxHp}`;
    xpFill.style.width = `${(s.xp / xpToNext(s.level)) * 100}%`;
    levelText.textContent = `Lv ${s.level}`;
    killsText.textContent = `${s.kills} defeated`;
    timeText.textContent = formatTime(s.time);
  }

  function showBanner(text) {
    banner.textContent = text;
    banner.classList.remove('is-showing');
    void banner.offsetWidth;
    banner.classList.add('is-showing');
  }

  // Leaving the tab pauses the run.
  const onVisibility = () => {
    if (document.visibilityState === 'hidden' && !state.over) togglePause(true);
  };
  document.addEventListener('visibilitychange', onVisibility);

  newRun();
  frame.arena = { get state() { return state; }, enemies }; // for the browser test

  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('resize', resize);
    resizer.disconnect();
    input.dispose();
    dispose(scene);
    renderer.dispose();
    renderer.forceContextLoss();
  };
}

/** Free the GPU memory of an object and everything in it. */
function dispose(object) {
  object.traverse((m) => {
    if (m.isMesh) {
      m.geometry.dispose();
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
    }
  });
}

/** Turn an angle towards another by at most `step` radians, the short way round. */
function turnTowards(from, to, step) {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= step ? to : from + Math.sign(diff) * step;
}
