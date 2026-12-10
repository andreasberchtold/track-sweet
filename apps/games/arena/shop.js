// The merchant in the forest clearing: buy common and rare equipment from
// the worlds you have opened, and change how your gear looks (any item you
// own can lend its look to a slot, whatever you wear for its stats).

import { h, mount } from '../../../core/dom.js';
import { RARITIES, SLOTS, SLOT_NAMES, STATS, compareItem, price, shopStock, item as getItem } from './gear.js';
import { WORLDS, unlockedWorlds } from './worlds/index.js';
import { lookColour, slotIcon } from './icons.js';
import { WEAPONS } from './weapons.js';
import { createPreview } from './preview.js';
import { panelHead, tabs } from './ui.js';

/** ctx: { save, actions: { close, buy(id, price) -> bool, buyWeapon(id, price) -> bool, setLook(slot, id|null|'none'), equip(slot, id), look() -> current look } } */
export function renderShop(container, ctx) {
  const { save, actions } = ctx;
  let tab = 'buy';
  let message = null;

  function draw() {
    mount(
      container,
      h(
        'div',
        { class: 'ar-panel ar-panel--wide ar-shop', role: 'dialog', 'aria-label': 'Merchant' },
        panelHead({
          title: 'Merchant',
          meta: tab === 'buy' ? 'Gear from every world you have opened, and a sword.' : 'Wear one item, show another. Looks cost nothing.',
          gold: save.gold,
          onClose: close,
        }),
        tabs(
          [
            ['buy', 'Buy'],
            ['looks', 'Looks'],
          ],
          tab,
          (t) => {
            tab = t;
            message = null;
            if (t !== 'looks') {
              preview?.dispose();
              preview = null;
            }
            draw();
          },
          'Merchant',
        ),
        h('div', { class: 'ar-panel__body' }, message && h('p', { class: 'ar-message', role: 'status' }, message), tab === 'buy' ? buyList() : looks()),
      ),
    );
    container.querySelector('.ar-close').focus({ preventScroll: true });
  }

  function close() {
    preview?.dispose();
    preview = null;
    actions.close();
  }

  function buyList() {
    const open = unlockedWorlds(save.bosses);
    const stock = shopStock(open, save.cycle ?? 0);
    const groups = WORLDS.filter((w) => open.includes(w.id)).map((w) =>
      h(
        'section',
        { class: 'ar-shop__world' },
        h('h3', { class: 'ar-panel__sub', style: { color: w.color } }, w.name),
        h(
          'ul',
          { class: 'ar-list' },
          stock
            .filter((id) => getItem(id).world === w.id)
            .map((id) => {
              const item = getItem(id);
              const r = RARITIES[item.rarity];
              const cost = price(id);
              const owned = save.items.includes(id);
              const diffs = compareItem(id, save.gear);
              return h(
                'li',
                { class: 'ar-item', style: { '--rarity': r.color } },
                h('span', { class: 'ar-item__icon' }, slotIcon(item.slot, lookColour(item), item.look.trim, 28)),
                h(
                  'div',
                  { class: 'ar-item__text' },
                  h('span', { class: 'ar-item__name', style: { color: r.color } }, item.name),
                  h('span', { class: 'ar-item__desc' }, `${r.name} ${SLOT_NAMES[item.slot].toLowerCase()}`),
                  h(
                    'span',
                    { class: 'ar-diffs' },
                    diffs.map((d) => h('span', { class: `ar-diff ${d.diff > 0 ? 'is-up' : d.diff < 0 ? 'is-down' : ''}` }, `${STATS[d.stat]} ${d.diff > 0 ? '+' : d.diff < 0 ? '−' : '±'}${Math.abs(d.diff)} %`)),
                  ),
                ),
                owned
                  ? save.gear[item.slot] === id
                    ? h('span', { class: 'ar-tag' }, 'Equipped')
                    : h('button', { class: 'ar-btn ar-btn--small', type: 'button', onclick: () => (actions.equip(item.slot, id), (message = `${item.name} equipped.`), draw()) }, 'Equip')
                  : h(
                      'button',
                      {
                        class: 'ar-btn ar-btn--small ar-btn--gold',
                        type: 'button',
                        disabled: save.gold < cost,
                        'aria-label': `Buy ${item.name} for ${cost} gold`,
                        onclick: () => {
                          if (actions.buy(id, cost)) {
                            message = `Bought: ${item.name}. Equip it here or in the Hero screen.`;
                            draw();
                          }
                        },
                      },
                      h('span', { class: 'ar-gold__coin' }),
                      `${cost}`,
                    ),
              );
            }),
        ),
      ),
    );
    const sealed = WORLDS.filter((w) => !open.includes(w.id));
    const weapons = Object.entries(WEAPONS)
      .filter(([, w]) => w.price)
      .map(([id, w]) =>
        h(
          'li',
          { class: 'ar-item' },
          h('span', { class: 'ar-item__icon' }, slotIcon(id, w.color, undefined, 28)),
          h('div', { class: 'ar-item__text' }, h('span', { class: 'ar-item__name' }, w.name), h('span', { class: 'ar-item__desc' }, 'Melee: hits hard and blocks part of the damage, but you have to get close.')),
          save.weapons[id] !== undefined
            ? h('span', { class: 'ar-tag' }, 'Owned')
            : h(
                'button',
                {
                  class: 'ar-btn ar-btn--small ar-btn--gold',
                  type: 'button',
                  disabled: save.gold < w.price,
                  'aria-label': `Buy ${w.name} for ${w.price} gold`,
                  onclick: () => {
                    if (actions.buyWeapon(id, w.price)) {
                      message = `Bought: ${w.name}. Equip it in the Hero screen under Weapon.`;
                      draw();
                    }
                  },
                },
                h('span', { class: 'ar-gold__coin' }),
                `${w.price}`,
              ),
        ),
      );
    return h(
      'div',
      { class: 'ar-shop__buy' },
      h('section', { class: 'ar-shop__world' }, h('h3', { class: 'ar-panel__sub' }, 'Weapons'), h('ul', { class: 'ar-list' }, weapons)),
      groups,
      sealed.length ? h('p', { class: 'ar-panel__note' }, `More wares once you reach the ${sealed.map((w) => w.name).join(', ')}. Epic and legendary gear only drops from enemies and bosses.`) : null,
    );
  }

  // The 3D figure lives across redraws (its canvas keeps its WebGL context when moved).
  let preview = null;
  function figure() {
    preview ??= createPreview();
    preview.update(actions.look(), save.equipped, WEAPONS[save.equipped].color);
    return preview.element;
  }

  function looks() {
    return h(
      'div',
      { class: 'ar-looks' },
      figure(),
      SLOTS.map((slot) => {
        const owned = save.items.filter((id) => getItem(id).slot === slot);
        const chosen = save.looks[slot] ?? null;
        const option = (value, label, icon) =>
          h(
            'button',
            {
              class: `ar-look${chosen === value ? ' is-on' : ''}`,
              type: 'button',
              'aria-pressed': String(chosen === value),
              onclick: () => {
                actions.setLook(slot, value);
                draw();
              },
            },
            icon,
            h('span', null, label),
          );
        return h(
          'section',
          { class: 'ar-looks__slot' },
          h('h3', { class: 'ar-panel__sub' }, SLOT_NAMES[slot]),
          h(
            'div',
            { class: 'ar-looks__options' },
            option(null, 'As equipped', slotIcon(slot, lookColour(getItem(save.gear[slot])) ?? '#6a6480', getItem(save.gear[slot])?.look.trim, 26)),
            slot === 'hat' && option('none', 'No hat', slotIcon('empty', undefined, undefined, 26)),
            owned.map((id) => option(id, getItem(id).name, slotIcon(slot, lookColour(getItem(id)), getItem(id).look.trim, 26))),
          ),
          owned.length ? null : h('p', { class: 'ar-panel__note' }, `Find or buy ${SLOT_NAMES[slot].toLowerCase()}s to unlock their looks.`),
        );
      }),
    );
  }

  draw();
  return () => {
    preview?.dispose();
    preview = null;
  };
}
