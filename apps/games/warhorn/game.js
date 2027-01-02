// Warhorn: march up the road, and decide every few seconds: fill the
// recruiting gate on this side, or stop the horde on that one.
//
//   rules.js   upgrades, prices, regions, the saved game
//   battle.js  a battle as plain rules (and bots that play it, for the tests)
//   scene.js   the 3D view; models.js the figures; sfx.js the sounds
//
// This file is the screen around it: the camp between battles with its
// upgrades, steering, what is shown during a battle, pause and results.

import * as THREE from '../lib/three/three.module.min.js';
import { h, icon, mount as mountNodes } from '../../../core/dom.js';
import { short } from '../arena/format.js';
import { KINDS, WEAPONS, bot, createBattle, formation } from './battle.js';
import { ENDLESS_FROM, SAVE_ID, UPGRADES, buyUpgrade, finishBattle, isBigBoss, levelOf, newSave, normalizeSave, regionOf, stageBonus, statsOf, upgradeCost, upgradeValue } from './rules.js';
import { createScene } from './scene.js';
import { setSound, sfx } from './sfx.js';

export { summary } from './summary.js';

const TICK = 1 / 60;
const KEY_SPEED = 11;
const I = {
  back: 'M15 5l-7 7 7 7',
  pause: 'M8 5v14M16 5v14',
  sound: 'M4 10v4h4l5 4V6l-5 4zM17 9a4 4 0 0 1 0 6',
  mute: 'M4 10v4h4l5 4V6l-5 4zM17 10l4 4M21 10l-4 4',
  prev: 'M14 6l-6 6 6 6',
  next: 'M10 6l6 6-6 6',
  recruits: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-4 2.5-6 6-6s6 2 6 6M18 8v6M15 11h6',
  damage: 'M4 20L19 5M13 5h6v6M4 15v5h5',
  rate: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l3 2M9 2h6',
  recruiting: 'M4 9l12-5v14L4 13zM4 9v4M8 14l1.500 5h2.500M19 8v6',
  armour: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z',
  loot: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 8v8M9.500 10h4M9.500 14h5',
  drum: 'M4 8c0-2 16-2 16 0v8c0 2.500-16 2.500-16 0zM4 8c0 2 16 2 16 0M8 10l2 7M16 10l-2 7',
  shields: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z',
  catapult: 'M4 19h16M7 19l3-7 7-7M10 12l5 7M18 6a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3z',
};

export function mount({ root, store, leave }) {
  let save = normalizeSave(store.get('plays', SAVE_ID)) ?? newSave();
  let stage = save.stage;
  let screen = 'camp'; // camp, battle, paused, result
  let battle = null;
  let owed = 0; // time not yet played (fixed steps)
  let disposed = false;
  let endIn = 0;
  setSound(store.setting('warhornSound', true));

  // ---- the frame ----
  const host = h('div', { class: 'wh-canvas' });
  const badge = h('div', { class: 'wh-badge', hidden: true });
  const floaters = h('div', { class: 'wh-floaters', 'aria-hidden': 'true' });
  const hud = h('div', { class: 'wh-hud' });
  const camp = h('div', { class: 'wh-camp' });
  const overlay = h('div', { class: 'wh-overlay', hidden: true });
  const live = h('p', { class: 'wh-live', role: 'status' });
  const frame = h('div', { class: 'wh-root' }, host, badge, floaters, hud, camp, overlay, live);
  mountNodes(root, frame);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    mountNodes(root, h('div', { class: 'wh-root wh-root--message' }, h('p', null, 'This browser cannot show 3D graphics (WebGL is turned off or not supported).'), h('button', { class: 'wh-btn', type: 'button', onclick: () => leave() }, '‹ Games')));
    return null;
  }
  const maxRatio = Math.min(window.devicePixelRatio || 1, 1.75);
  let ratio = maxRatio;
  renderer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.append(renderer.domElement);
  const view = createScene(renderer);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  view.setCalm(still.matches);
  const size = { width: 1, height: 1 };
  function resize() {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height) return;
    Object.assign(size, { width, height });
    renderer.setSize(width, height, false);
    view.resize(width, height);
    if (screen === 'camp') aimCamp();
    if (battle) (view.update(battle, 0), renderer.render(view.scene, view.camera)); // the new size cleared the picture
  }
  const resizer = new ResizeObserver(resize);
  resizer.observe(host);
  resize();

  const persist = () => store.put('plays', structuredClone({ id: SAVE_ID, game: 'warhorn', ...save }));

  // ---- the camp: between battles ----------------------------------------------

  /** The army on the march behind the camp screen: no enemies, nothing to win. */
  const parade = () => ({ army: { x: 0, count: statsOf(save).recruits, weapon: 0, shields: 0, catapults: 0 }, things: [], enemies: [], arrows: [], warnings: [], boss: null, distance: 0, over: null, parade: true });

  function openCamp() {
    screen = 'camp';
    endIn = 0;
    battle = parade();
    view.reset();
    view.setRegion(regionOf(stage).id);
    overlay.hidden = true;
    badge.hidden = true;
    hud.replaceChildren();
    floaters.replaceChildren();
    drawCamp();
  }

  function drawCamp() {
    const focus = document.activeElement?.dataset?.key;
    const scroll = camp.querySelector('.wh-upgrades')?.scrollTop ?? 0;
    battle.army.count = upgradeValue(save, 'recruits');
    const region = regionOf(stage);
    const open = stage <= save.stage;
    const again = stage < save.stage;
    camp.hidden = false;
    mountNodes(
      camp,
      h(
        'div',
        { class: 'wh-top' },
        h('button', { class: 'wh-chip wh-chip--button', type: 'button', onclick: () => leave() }, icon(I.back, 18), 'Games'),
        h('span', { class: 'wh-chip wh-chip--coins', 'aria-label': `${save.coins} coins` }, coin(), short(save.coins)),
        soundButton(),
      ),
      h(
        'div',
        { class: 'wh-stage' },
        h('button', { class: 'wh-round', type: 'button', 'aria-label': 'Stage before', dataset: { key: 'prev' }, disabled: stage <= 1, onclick: () => pickStage(stage - 1) }, icon(I.prev, 22)),
        h(
          'div',
          { class: 'wh-stage__text' },
          h('h2', { class: 'wh-stage__number' }, `Stage ${stage}`),
          h('p', { class: 'wh-stage__name' }, region.name),
          h('p', { class: 'wh-stage__note' }, isBigBoss(stage) ? `${region.boss} waits at the end` : again ? 'Won before: a smaller reward' : `Reward ${short(stageBonus(stage, upgradeValue(save, 'loot')))} coins`),
        ),
        h('button', { class: 'wh-round', type: 'button', 'aria-label': 'Next stage', dataset: { key: 'next' }, disabled: stage >= save.stage, onclick: () => pickStage(stage + 1) }, icon(I.next, 22)),
      ),
      h(
        'div',
        { class: 'wh-dock' },
        h('ul', { class: 'wh-upgrades', 'aria-label': 'Upgrades' }, UPGRADES.map(upgradeCard)),
        h(
          'div',
          { class: 'wh-go' },
          h('button', { class: 'wh-btn wh-btn--go', type: 'button', dataset: { key: 'march' }, disabled: !open, onclick: () => startBattle() }, 'March'),
          save.stage >= ENDLESS_FROM
            ? h('button', { class: 'wh-btn wh-btn--endless', type: 'button', dataset: { key: 'endless' }, onclick: () => startBattle({ endless: true }) }, 'Endless', h('small', null, save.endless ? `Record ${short(save.endless)} m` : 'How far can you get?'))
            : h('p', { class: 'wh-locked' }, `Win stage ${ENDLESS_FROM - 1} to open the endless march`),
        ),
      ),
    );
    camp.querySelector('.wh-upgrades').scrollTop = scroll;
    aimCamp();
    if (focus) camp.querySelector(`[data-key="${focus}"]`)?.focus();
  }
  /** The army marches where the panels leave room. */
  function aimCamp() {
    const dock = camp.querySelector('.wh-dock')?.getBoundingClientRect();
    const title = camp.querySelector('.wh-stage')?.getBoundingClientRect();
    const box = frame.getBoundingClientRect();
    if (!dock || !box.width) return;
    const beside = dock.left - box.left > 100;
    view.aim(beside ? { x: (dock.left - box.left) / 2 / box.width, y: 0.76 } : { x: 0.5, y: ((title.bottom + dock.top) / 2 - box.top + 8) / box.height });
  }
  function pickStage(n) {
    stage = Math.max(1, Math.min(save.stage, n));
    view.setRegion(regionOf(stage).id);
    drawCamp();
  }
  function upgradeCard(u) {
    const level = levelOf(save, u.id);
    const cost = upgradeCost(u.id, level);
    const now = u.show(u.value(level));
    const then = cost == null ? null : u.show(u.value(level + 1));
    const buy = () => {
      if (!buyUpgrade(save, u.id)) return;
      sfx.buy();
      persist();
      drawCamp();
      live.textContent = `${u.name} is now level ${levelOf(save, u.id)}`;
    };
    return h(
      'li',
      { class: 'wh-upgrade' },
      h('span', { class: 'wh-upgrade__icon' }, icon(I[u.id], 20)),
      h('span', { class: 'wh-upgrade__name' }, u.name, h('small', null, `${level}`)),
      h('span', { class: 'wh-upgrade__text' }, u.text),
      h('span', { class: 'wh-upgrade__value' }, now, then && h('em', null, ` to ${then}`)),
      cost == null
        ? h('span', { class: 'wh-upgrade__max' }, 'Complete')
        : h('button', { class: 'wh-price', type: 'button', dataset: { key: `buy-${u.id}` }, disabled: save.coins < cost, 'aria-label': `${u.name}: ${now} to ${then} for ${cost} coins`, onclick: buy }, coin(), short(cost)),
    );
  }
  const coin = () => h('span', { class: 'wh-coin', 'aria-hidden': 'true' });
  function soundButton() {
    const on = store.setting('warhornSound', true);
    return h(
      'button',
      {
        class: 'wh-chip wh-chip--button wh-chip--icon',
        type: 'button',
        'aria-label': 'Sound',
        'aria-pressed': String(on),
        onclick: (event) => {
          const next = !store.setting('warhornSound', true);
          store.setSetting('warhornSound', next);
          setSound(next);
          event.currentTarget.replaceWith(soundButton());
          if (next) sfx.buy();
        },
      },
      icon(on ? I.sound : I.mute, 20),
    );
  }

  // ---- a battle ------------------------------------------------------------------

  let ui = null; // the parts of the battle display that change
  function startBattle({ endless = false } = {}) {
    view.reset();
    view.aim(null);
    view.setRegion(endless ? ['meadow', 'dunes', 'frost', 'ash'][Math.floor(Math.random() * 4)] : regionOf(stage).id);
    battle = createBattle({ stage: endless ? ENDLESS_FROM : stage, endless, stats: statsOf(save), seed: endless ? Math.floor(Math.random() * 1e6) : stage * 100 + (save.battles % 7) });
    battle.stageNumber = endless ? null : stage;
    screen = 'battle';
    owed = 0;
    endIn = 0;
    lastLost = 0;
    keys.clear();
    camp.hidden = true;
    camp.replaceChildren();
    overlay.hidden = true;
    badge.hidden = false;
    floaters.replaceChildren();
    drawHud();
    sfx.horn();
    if (!save.battles && !endless) hint();
  }
  function drawHud() {
    ui = {
      fill: h('span', { class: 'wh-progress__fill' }),
      coins: h('span', null, '0'),
      distance: h('span', { class: 'wh-distance' }, '0 m'),
      bossFill: h('span', { class: 'wh-boss__fill' }),
      boss: null,
      perks: h('div', { class: 'wh-perks' }),
      perksKey: '',
      count: h('b', null, ''),
      weapon: h('small', null, ''),
    };
    const region = regionOf(battle.stage);
    ui.boss = h('div', { class: 'wh-boss', hidden: true }, h('span', { class: 'wh-boss__name' }, battle.endless ? 'A warlord' : isBigBoss(battle.stage) ? region.boss : `Captain of the ${region.name}`), h('span', { class: 'wh-boss__bar' }, ui.bossFill));
    mountNodes(
      hud,
      h(
        'div',
        { class: 'wh-top' },
        h('button', { class: 'wh-chip wh-chip--button wh-chip--icon', type: 'button', 'aria-label': 'Pause', onclick: () => pause() }, icon(I.pause, 20)),
        battle.endless ? h('div', { class: 'wh-progress wh-progress--endless' }, ui.distance) : h('div', { class: 'wh-progress' }, h('span', { class: 'wh-progress__label' }, `Stage ${battle.stage}`), h('span', { class: 'wh-progress__bar' }, ui.fill)),
        h('span', { class: 'wh-chip wh-chip--coins' }, coin(), ui.coins),
      ),
      ui.boss,
      ui.perks,
    );
    mountNodes(badge, ui.count, ui.weapon);
  }
  function hint() {
    const el = h('div', { class: 'wh-hint' }, h('strong', null, 'Drag left and right'), h('span', null, 'Fill the gate with soldiers, or stop the horde?'));
    hud.append(el);
    setTimeout(() => el.remove(), 9000);
  }

  let lastLost = 0;
  function float(text, kind, x, d = 0) {
    if (floaters.childElementCount > 14) return;
    const at = view.project(x, 1.4, d);
    const el = h('span', { class: `wh-float wh-float--${kind}`, style: { left: `${at.x * 100}%`, top: `${at.y * 100}%` } }, text);
    el.addEventListener('animationend', () => el.remove());
    floaters.append(el);
  }
  let losses = 0;
  function react(events) {
    for (const ev of events) {
      if (ev.type === 'kill') sfx.kill();
      if (ev.type === 'gain') (float(`+${short(ev.n)}`, 'gain', battle.army.x), sfx.gain());
      if (ev.type === 'lost') (losses += ev.n), sfx.lost();
      if (ev.type === 'blocked') sfx.blocked();
      if (ev.type === 'full') (float('Full', 'full', ev.x, ev.d), sfx.full());
      if (ev.type === 'reward') {
        if (ev.reward !== 'soldiers') float({ weapon: WEAPONS[battle.army.weapon].name, drum: 'War drum', shields: `${short(ev.amount)} shields`, catapult: 'Catapult' }[ev.reward], 'full', ev.x, ev.d);
        sfx.reward();
      }
      if (ev.type === 'warning') sfx.warning();
      if (ev.type === 'slam' || ev.type === 'crash') (sfx.slam(), buzz(25));
      if (ev.type === 'boss') ((ui.boss.hidden = false), sfx.horn(true));
      if (ev.type === 'bossdown') (sfx.slam(), battle.endless && ((ui.boss.hidden = true), float('Warlord down', 'full', ev.x, 6)));
      if (ev.type === 'over') {
        endIn = ev.won ? 2 : 1.3;
        badge.hidden = !ev.won;
        if (ev.won) sfx.won();
        else (sfx.defeat(), buzz([40, 60, 80]));
      }
    }
    if (losses && battle.time - lastLost > 0.28) {
      float(`−${short(losses)}`, 'lost', battle.army.x);
      losses = 0;
      lastLost = battle.time;
    }
  }
  function buzz(pattern) {
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // not allowed here
    }
  }
  function refreshHud() {
    const { army } = battle;
    ui.count.textContent = short(army.count);
    ui.weapon.textContent = WEAPONS[army.weapon].name;
    const { shown, cols } = formation(army.count);
    const at = view.project(army.x, 0, -Math.ceil(shown / cols) * 0.46 - 0.4);
    badge.style.transform = `translate(-50%, 0) translate(${(at.x * size.width).toFixed(1)}px, ${Math.min(size.height - 64, at.y * size.height).toFixed(1)}px)`;
    ui.coins.textContent = short(battle.coins);
    if (battle.endless) ui.distance.textContent = `${Math.floor(battle.distance)} m`;
    else ui.fill.style.transform = `scaleX(${battle.progress})`;
    if (battle.boss) ui.bossFill.style.transform = `scaleX(${Math.max(0, battle.boss.hp / battle.boss.maxHp)})`;
    const key = `${army.drum}|${army.shields}|${army.catapults}`;
    if (key !== ui.perksKey) {
      ui.perksKey = key;
      const perk = (name, d, text) => h('span', { class: 'wh-perk', 'aria-label': `${name} ${text}` }, icon(d, 18), text);
      mountNodes(ui.perks, army.drum ? perk('War drum', I.drum, `+${army.drum * 20}%`) : null, army.shields ? perk('Shields', I.shields, short(army.shields)) : null, army.catapults ? perk('Catapults', I.catapult, String(army.catapults)) : null);
    }
  }

  // ---- pause and results -----------------------------------------------------------

  function pause() {
    if (screen !== 'battle' || battle.over) return;
    screen = 'paused';
    endDrag();
    panel('Paused', [
      h('p', { class: 'wh-panel__text' }, 'If you go back to camp now, this battle counts as lost. You keep the coins you have collected.'),
      h('div', { class: 'wh-panel__buttons' }, h('button', { class: 'wh-btn wh-btn--go', type: 'button', onclick: resume }, 'Carry on'), h('button', { class: 'wh-btn', type: 'button', onclick: () => giveUp() }, 'Back to camp'), soundButton()),
    ]);
  }
  function resume() {
    if (screen !== 'paused') return;
    overlay.hidden = true;
    screen = 'battle';
    keys.clear();
  }
  function giveUp() {
    settle(false);
    openCamp();
  }
  function panel(title, children) {
    mountNodes(overlay, h('div', { class: 'wh-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h2', { class: 'wh-panel__title' }, title), ...children));
    overlay.hidden = false;
    overlay.querySelector('.wh-btn--go')?.focus({ preventScroll: true });
  }
  /** Writes the battle into the save, once. */
  function settle(won) {
    if (battle.settled) return battle.settled;
    battle.settled = finishBattle(save, { stage: battle.endless ? null : battle.stage, won, coins: battle.coins, peak: battle.army.peak, distance: battle.distance });
    persist();
    return battle.settled;
  }
  function showResult() {
    const won = battle.over === 'won';
    const { bonus, unlocked, record } = settle(won);
    screen = 'result';
    const fought = battle;
    const row = (name, value) => h('div', { class: 'wh-row' }, h('dt', null, name), h('dd', null, value));
    const title = fought.endless ? (record ? 'A new record' : 'The march ends here') : won ? `Stage ${fought.stage} won` : 'Your army has fallen';
    const affordable = UPGRADES.some((u) => (upgradeCost(u.id, levelOf(save, u.id)) ?? Infinity) <= save.coins);
    const next = won && unlocked ? fought.stage + 1 : fought.stage;
    const go = () => {
      stage = Math.min(save.stage, next);
      startBattle({ endless: fought.endless });
    };
    const toCamp = () => {
      if (!fought.endless) stage = Math.min(save.stage, next);
      openCamp();
    };
    const goButton = h('button', { class: `wh-btn${won || !affordable ? ' wh-btn--go' : ''}`, type: 'button', onclick: go }, fought.endless ? 'March again' : won && unlocked ? 'Next stage' : won ? 'Play it again' : 'Try again');
    const campButton = h('button', { class: `wh-btn${won || !affordable ? '' : ' wh-btn--go'}`, type: 'button', onclick: toCamp }, affordable ? 'Spend coins' : 'Back to camp');
    panel(title, [
      h(
        'dl',
        { class: 'wh-rows' },
        fought.endless && row('Distance', `${short(Math.floor(fought.distance))} m`),
        fought.endless && row('Record', `${short(save.endless)} m`),
        !fought.endless && !won && row('Distance', fought.boss ? `The captain had ${Math.ceil((fought.boss.hp / fought.boss.maxHp) * 100)}% left` : `${Math.round(fought.progress * 100)}% of the road`),
        won && row('Soldiers left', short(fought.army.count)),
        row('Biggest army', short(fought.army.peak)),
        row('Enemies beaten', short(fought.kills)),
        row('Coins', h('span', { class: 'wh-row__coins' }, coin(), short(Math.round(fought.coins) + bonus))),
      ),
      h('div', { class: 'wh-panel__buttons' }, won || !affordable ? [goButton, campButton] : [campButton, goButton]),
    ]);
  }

  // ---- steering ---------------------------------------------------------------------

  const keys = new Set();
  let drag = null;
  const LEFT = /^(ArrowLeft|KeyA)$/;
  const RIGHT = /^(ArrowRight|KeyD)$/;
  function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      if (screen === 'battle') pause();
      else if (screen === 'paused') resume();
      else if (screen === 'result') openCamp();
      else leave();
      return;
    }
    if (event.code === 'KeyP' && screen === 'battle') return pause();
    if (screen === 'battle' && (LEFT.test(event.code) || RIGHT.test(event.code))) {
      event.preventDefault();
      keys.add(event.code);
    }
  }
  const onKeyUp = (event) => keys.delete(event.code);
  function onPointerDown(event) {
    if (screen !== 'battle' || drag || event.button > 0 || event.target.closest('button')) return;
    drag = { id: event.pointerId, x: event.clientX, from: battle.army.target, scale: (view.unitsAcross() / size.width) * 1.2 };
    frame.setPointerCapture?.(event.pointerId);
  }
  function onPointerMove(event) {
    if (!drag || event.pointerId !== drag.id || screen !== 'battle') return;
    battle.steer(drag.from + (event.clientX - drag.x) * drag.scale);
    // At the edge of the road, turning round works at once.
    const over = drag.from + (event.clientX - drag.x) * drag.scale - battle.army.target;
    if (over) drag.from -= over;
  }
  function endDrag(event) {
    if (event && drag && event.pointerId !== drag.id) return;
    drag = null;
  }
  const onBlur = () => (keys.clear(), pause());
  const onVisibility = () => document.visibilityState === 'hidden' && pause();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibility);
  frame.addEventListener('pointerdown', onPointerDown);
  frame.addEventListener('pointermove', onPointerMove);
  frame.addEventListener('pointerup', endDrag);
  frame.addEventListener('pointercancel', endDrag);

  // ---- the loop -----------------------------------------------------------------------

  let pilot = null; // a bot steers (tests)
  function advance(dt) {
    owed = Math.min(owed + dt, TICK * 5);
    while (owed >= TICK) {
      owed -= TICK;
      const way = [...keys].reduce((n, k) => n + (LEFT.test(k) ? -1 : 1), 0);
      if (way) battle.steer(battle.army.target + way * KEY_SPEED * TICK);
      if (pilot) battle.steer(pilot(battle));
      battle.step(TICK);
    }
  }
  let previous = performance.now();
  let handle = requestAnimationFrame(tick);
  const pace = { time: 0, frames: 0, smooth: 0 };
  function tick(now) {
    if (disposed) return;
    handle = requestAnimationFrame(tick);
    const passed = (now - previous) / 1000;
    if (screen === 'camp' && passed < 0.03) return; // the camp is calm: half the frames do
    previous = now;
    const dt = Math.min(0.1, passed);
    if (screen === 'battle') adapt(passed); // before drawing: a new size clears the picture
    draw(dt);
  }
  function draw(dt) {
    if (screen === 'battle') {
      advance(dt);
      const events = battle.takeEvents();
      view.play(events, battle);
      react(events);
      if (battle.arrows.length) sfx.arrow();
      refreshHud();
      if (battle.over && (endIn -= dt) <= 0) showResult();
    } else if (screen === 'camp' && !still.matches) {
      battle.distance += dt * 2.2;
      battle.army.x = Math.sin(battle.distance * 0.12) * 1.6;
    }
    view.update(battle, screen === 'paused' ? 0 : dt);
    renderer.render(view.scene, view.camera);
  }
  /** Softer when frames come too slowly, sharper again when there is room. */
  function adapt(passed) {
    if (passed > 0.25) return;
    pace.time += passed;
    pace.frames += 1;
    if (pace.time < 1) return;
    const fps = pace.frames / pace.time;
    pace.time = pace.frames = 0;
    pace.smooth = fps > 56 ? pace.smooth + 1 : 0;
    const next = fps < 45 && ratio > 1 ? Math.max(1, ratio - 0.25) : pace.smooth >= 5 && ratio < maxRatio ? Math.min(maxRatio, ratio + 0.25) : ratio;
    if (next === ratio) return;
    ratio = next;
    pace.smooth = 0;
    renderer.setPixelRatio(ratio);
    resize();
  }

  // A newer save from another device, while in camp.
  const unsubscribe = store.subscribe(() => {
    const stored = normalizeSave(store.get('plays', SAVE_ID));
    if (!stored || screen !== 'camp' || JSON.stringify(stored) === JSON.stringify(normalizeSave(save))) return;
    const atTop = stage === save.stage;
    save = stored;
    stage = atTop ? save.stage : Math.min(stage, save.stage);
    drawCamp();
  });

  openCamp();

  // For the browser tests.
  frame.warhorn = {
    get battle() {
      return battle;
    },
    get save() {
      return save;
    },
    get screen() {
      return screen;
    },
    get stage() {
      return stage;
    },
    renderer,
    view,
    kinds: KINDS,
    pilot(style) {
      pilot = style ? bot(style) : null;
    },
    /** Play on `seconds` at once. */
    skip(seconds) {
      for (let t = 0; t < seconds && !battle.over; t += TICK) {
        if (pilot) battle.steer(pilot(battle));
        battle.step(TICK);
        if (battle.arrows.length > 4000) break;
      }
    },
    open: openCamp,
    pick: (n) => pickStage(n),
  };

  return () => {
    disposed = true;
    if (battle && !battle.parade && !battle.settled) settle(battle.over === 'won');
    cancelAnimationFrame(handle);
    unsubscribe?.();
    resizer.disconnect();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVisibility);
    view.dispose();
    renderer.dispose();
  };
}
