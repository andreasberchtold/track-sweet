// What is drawn over the 3D view: the bars, gold, buttons, the corner map,
// the boss's bar, banners and notices, damage numbers, arrows at the edge
// for enemies out of sight, and the fade between worlds. Only the page; the
// game says what to show (game.js).

import { h, mount } from '../../../core/dom.js';
import { short } from './format.js';

/**
 * actions: { exit, hero(slot?), settings, shop, map, swap }. Returns the elements
 * to put on the page (in order) and what can be shown.
 */
export function createHud(actions) {
  const hpFill = h('span', { class: 'ar-bar__fill' });
  const hpText = h('span', { class: 'ar-bar__text' });
  const xpFill = h('span', { class: 'ar-bar__fill' });
  const levelText = h('span', { class: 'ar-level' });
  const goldText = h('span');
  const heroBadge = h('span', { class: 'ar-herobtn__badge', hidden: true, 'aria-label': 'Perks to choose' });
  const weaponDot = h('span', { class: 'ar-weaponpill__dot' });
  const weaponText = h('span');
  const worldText = h('span', { class: 'ar-worldname' });
  const timerText = h('span', { class: 'ar-chip ar-timer', hidden: true, 'aria-label': 'Dungeon time' });
  const bossName = h('span', { class: 'ar-bossbar__name' });
  const bossFill = h('span', { class: 'ar-bar__fill' });
  const bossBar = h('div', { class: 'ar-bossbar', hidden: true }, bossName, h('div', { class: 'ar-bar ar-bar--boss' }, bossFill));
  const mapCanvas = h('canvas', {
    class: 'ar-minimap',
    role: 'button',
    tabindex: '0',
    'aria-label': 'Open the map',
    onclick: () => actions.map(),
    onkeydown: (e) => (e.key === 'Enter' || e.key === ' ') && actions.map(),
  });
  const floaters = h('div', { class: 'ar-floaters', 'aria-hidden': 'true' });
  const banner = h('div', { class: 'ar-banner', 'aria-live': 'polite' });
  const notice = h('div', { class: 'ar-notice', 'aria-live': 'polite' });
  const interact = h('button', { class: 'ar-chip ar-chip--button ar-interact', type: 'button', hidden: true, onclick: () => actions.shop() }, 'Trade with the merchant');
  const hint = h('div', { class: 'ar-hint' }, matchMedia('(pointer: coarse)').matches ? 'Drag anywhere to move' : 'Move with WASD or the arrow keys, or drag');
  const fadeText = h('span', { class: 'ar-fade__text' });
  const fade = h('div', { class: 'ar-fade' }, fadeText);
  const edges = h('div', { class: 'ar-edges', 'aria-hidden': 'true' });
  const weaponPill = h('button', { class: 'ar-chip ar-chip--button ar-weaponpill', type: 'button', onclick: () => actions.hero('staff') }, weaponDot, weaponText);
  // The second weapon: one tap (or Q) switches.
  const swapDot = h('span', { class: 'ar-weaponpill__dot' });
  const swapButton = h('button', { class: 'ar-chip ar-chip--button ar-swap', type: 'button', hidden: true, onclick: () => actions.swap() }, h('span', { class: 'ar-swap__arrows', 'aria-hidden': 'true' }, '⇄'), swapDot);
  const weaponRow = h('div', { class: 'ar-weaponrow' }, weaponPill, swapButton);
  const top = h(
    'div',
    { class: 'ar-hud' },
    h(
      'div',
      { class: 'ar-hud__row' },
      h('button', { class: 'ar-chip ar-chip--button', type: 'button', onclick: () => actions.exit() }, '‹ Games'),
      h(
        'div',
        { class: 'ar-hud__right' },
        h('span', { class: 'ar-chip ar-gold', 'aria-label': 'Gold' }, h('span', { class: 'ar-gold__coin' }), goldText),
        h('button', { class: 'ar-chip ar-chip--button ar-herobtn', type: 'button', onclick: () => actions.hero() }, h('span', { class: 'ar-herobtn__icon' }), 'Hero', heroBadge),
        h('button', { class: 'ar-chip ar-chip--button ar-chip--icon', type: 'button', 'aria-label': 'Settings', onclick: () => actions.settings() }, '⚙'),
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
        timerText,
      ),
      mapCanvas,
    ),
  );

  // Called every frame: the page is only touched when something changed.
  const shown = {};
  const setText = (el, key, value) => {
    if (shown[key] !== value) el.textContent = shown[key] = value;
  };
  const setWidth = (el, key, share) => {
    const value = `${(Math.round(Math.max(0, Math.min(1, share)) * 1000) / 10).toFixed(1)}%`;
    if (shown[key] !== value) el.style.width = shown[key] = value;
  };

  const pops = [];
  const markers = [];
  let noticeTimer = 0;

  return {
    mapCanvas,
    /** The elements, in page order: [behind the stick] and [in front of it]. */
    behind: [floaters, edges],
    front: [top, bossBar, weaponRow, interact, notice, banner, hint],
    last: [fade],

    stats({ hp, maxHp, xp, xpNeeded, level, gold, perks = 0 }) {
      if (shown.perks !== perks) {
        shown.perks = perks;
        heroBadge.hidden = !perks;
        heroBadge.textContent = String(perks);
      }
      setWidth(hpFill, 'hp', Math.max(0, hp) / maxHp);
      setText(hpText, 'hpText', `${short(Math.ceil(Math.max(0, hp)))} / ${short(maxHp)}`);
      setWidth(xpFill, 'xp', xp / xpNeeded);
      setText(levelText, 'level', `Lv ${level}`);
      setText(goldText, 'gold', short(gold));
    },
    weapon(name, colour) {
      weaponDot.style.background = colour;
      weaponText.textContent = name;
    },
    /** The weapon to switch to: { name, colour }, or null (the button hides). */
    second(w) {
      swapButton.hidden = !w;
      if (!w) return;
      swapDot.style.background = w.colour;
      swapButton.setAttribute('aria-label', `Switch to ${w.name}`);
      swapButton.title = `Switch to ${w.name} (Q)`;
    },
    world(name, colour) {
      worldText.textContent = name;
      worldText.style.color = colour;
    },
    /** The dungeon's clock: null hides it. */
    timer(text) {
      timerText.hidden = text == null;
      if (text != null) setText(timerText, 'timer', text);
    },
    get worldName() {
      return worldText.textContent;
    },
    /** The boss's bar: null hides it. */
    boss(b) {
      bossBar.hidden = !b;
      if (!b) return;
      setText(bossName, 'bossName', `${b.name}, level ${b.level}`);
      setWidth(bossFill, 'boss', Math.max(0, b.hp) / b.maxHp);
    },
    get bossShown() {
      return !bossBar.hidden;
    },
    merchant(near) {
      interact.hidden = !near;
    },
    get nearMerchant() {
      return !interact.hidden;
    },
    hideHint() {
      hint.hidden = true;
    },
    banner(text) {
      banner.textContent = text;
      banner.classList.remove('is-showing');
      void banner.offsetWidth; // restart the animation
      banner.classList.add('is-showing');
    },
    /** A card at the bottom for a few seconds (a find, a new gate). */
    notice(...children) {
      mount(notice, h('div', { class: 'ar-notice__card' }, ...children));
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => notice.replaceChildren(), 8000);
    },
    clearNotice() {
      clearTimeout(noticeTimer);
      notice.replaceChildren();
    },
    fade(on, name = '', colour = '') {
      if (on) {
        fadeText.textContent = name;
        fade.style.setProperty('--tint', colour);
      }
      fade.classList.toggle('is-on', on);
    },

    /** A number floating up from a point in the world (damage, gold). */
    pop(text, x, y, z, cls) {
      if (pops.length > 40) return;
      const el = h('span', { class: `ar-pop ${cls}` }, text);
      floaters.append(el);
      pops.push({ el, x, y, z, age: 0 });
    },
    /** project(x, y, z) -> { x, y } in pixels on the canvas. */
    drawPops(dt, project) {
      for (let i = pops.length - 1; i >= 0; i -= 1) {
        const p = pops[i];
        p.age += dt;
        if (p.age > 0.9) {
          p.el.remove();
          pops.splice(i, 1);
          continue;
        }
        const at = project(p.x, p.y + p.age * 1.2, p.z);
        p.el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`;
        p.el.style.opacity = String(1 - Math.max(0, p.age - 0.6) / 0.3);
      }
    },
    /** Arrows at the screen's edge: [{ x, y, angle, boss }] in pixels. */
    drawEdges(list) {
      list.forEach((m, i) => {
        let el = markers[i];
        if (!el) {
          el = h('span', { class: 'ar-edge' });
          markers.push(el);
          edges.append(el);
        }
        el.hidden = false;
        el.classList.toggle('is-boss', m.boss);
        el.style.transform = `translate(${m.x}px, ${m.y}px) translate(-50%, -50%) rotate(${m.angle}rad)`;
      });
      for (let i = list.length; i < markers.length; i += 1) markers[i].hidden = true;
    },
    clearPops() {
      for (const p of pops) p.el.remove();
      pops.length = 0;
    },
    dispose() {
      clearTimeout(noticeTimer);
    },
  };
}
