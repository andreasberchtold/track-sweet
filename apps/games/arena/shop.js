// The merchant in the forest clearing: buy common and rare equipment from
// the worlds you have opened, and a sword.

import { h, mount } from '../../../core/dom.js';
import { RARITIES, SLOT_NAMES, STATS, compareItem, price, shopStock, item as getItem } from './gear.js';
import { WORLDS, unlockedWorlds } from './worlds/index.js';
import { lookColour, slotIcon } from './icons.js';
import { WEAPONS, tierOf } from './weapons.js';
import { keepScroll } from './looks.js';
import { perkResetCost } from './perks.js';
import { panelHead } from './ui.js';
import { short } from './format.js';

/** ctx: { save, actions: { close, buy(id, price) -> bool, buyWeapon(id, price) -> bool, equip(slot, id), resetPerks() -> bool } } */
export function renderShop(container, ctx) {
  const { save, actions } = ctx;
  let message = null;
  let drawn = false;

  function draw() {
    const restore = keepScroll(container);
    mount(
      container,
      h(
        'div',
        { class: 'ar-panel ar-panel--wide ar-shop', role: 'dialog', 'aria-label': 'Merchant' },
        panelHead({ title: 'Merchant', meta: 'Gear from every world you have opened, and a sword.', gold: save.gold, onClose: actions.close }),
        h('div', { class: 'ar-panel__body' }, message && h('p', { class: 'ar-message', role: 'status' }, message), buyList(), perkReset()),
      ),
    );
    if (drawn) restore();
    drawn = true;
    container.querySelector('.ar-close').focus({ preventScroll: true });
  }

  // Clearing all perks to choose them again (asks twice).
  let confirmReset = false;
  function perkReset() {
    const count = Object.values(save.perks).reduce((n, r) => n + r, 0);
    if (!count) return null;
    const cost = perkResetCost(save.level);
    return h(
      'section',
      { class: 'ar-shop__reset' },
      h('h3', { class: 'ar-panel__sub' }, 'Choose your perks again'),
      h('p', { class: 'ar-panel__note' }, `Clears your ${count} perk${count > 1 ? 's' : ''}; you choose them again right after.`),
      h(
        'button',
        {
          class: `ar-btn${confirmReset ? ' ar-btn--danger' : ''}`,
          type: 'button',
          disabled: save.gold < cost,
          onclick: () => {
            if (!confirmReset) {
              confirmReset = true;
              return draw();
            }
            confirmReset = false;
            if (actions.resetPerks()) {
              message = 'Perks cleared. Choose them again from the Hero screen.';
              actions.close();
              actions.choosePerk?.();
              return;
            }
            draw();
          },
        },
        confirmReset ? `Tap again: clear perks for ${short(cost)} gold` : `Clear perks for ${short(cost)} gold`,
      ),
    );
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
                      short(cost),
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
          h('div', { class: 'ar-item__text' }, h('span', { class: 'ar-item__name' }, w.name), h('span', { class: 'ar-item__desc' }, `${w.role}. Melee: you have to get close. Tier ${tierOf('forest', save.cycle)}.`)),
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

  draw();
}
