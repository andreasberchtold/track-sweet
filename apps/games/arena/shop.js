// The merchant in the forest clearing: buy common and rare equipment from
// the worlds you have opened, and change how your gear looks (any item you
// own can lend its look to a slot, whatever you wear for its stats).

import { h, mount } from '../../../core/dom.js';
import { ITEMS, RARITIES, SLOTS, SLOT_NAMES, STATS, compareItem, price, shopStock } from './gear.js';
import { WORLDS, unlockedWorlds } from './worlds/index.js';
import { lookColour, slotIcon } from './icons.js';

/** ctx: { save, actions: { close, buy(id, price) -> bool, setLook(slot, id|null|'none'), equip(slot, id), preview(on) } } */
export function renderShop(container, ctx) {
  const { save, actions } = ctx;
  let tab = 'buy';
  let message = null;

  function draw() {
    actions.preview?.(tab === 'looks');
    container.classList.toggle('is-docked', tab === 'looks');
    mount(
      container,
      h(
        'div',
        { class: `ar-panel ar-panel--wide ar-shop${tab === 'looks' ? ' ar-panel--docked' : ''}`, role: 'dialog', 'aria-label': 'Merchant' },
        h(
          'div',
          { class: 'ar-panel__head' },
          h('div', null, h('h2', { class: 'ar-panel__title' }, 'Merchant'), h('p', { class: 'ar-panel__meta' }, tab === 'buy' ? 'Common and rare gear from every world you have opened.' : 'Wear one item, show another: looks cost nothing.')),
          h('span', { class: 'ar-chip ar-gold' }, h('span', { class: 'ar-gold__coin' }), String(save.gold)),
          h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: close }, 'Back to the game'),
        ),
        h(
          'div',
          { class: 'ar-tabs', role: 'tablist' },
          [
            ['buy', 'Buy gear'],
            ['looks', 'Looks'],
          ].map(([id, label]) =>
            h(
              'button',
              {
                class: `ar-tab${tab === id ? ' is-on' : ''}`,
                type: 'button',
                role: 'tab',
                'aria-selected': String(tab === id),
                onclick: () => {
                  tab = id;
                  message = null;
                  draw();
                },
              },
              label,
            ),
          ),
        ),
        message && h('p', { class: 'ar-message', role: 'status' }, message),
        tab === 'buy' ? buyList() : looks(),
      ),
    );
    container.querySelector('.ar-btn--primary').focus({ preventScroll: true });
  }

  function close() {
    actions.preview?.(false);
    container.classList.remove('is-docked');
    actions.close();
  }

  function buyList() {
    const open = unlockedWorlds(save.bosses);
    const stock = shopStock(open);
    const groups = WORLDS.filter((w) => open.includes(w.id)).map((w) =>
      h(
        'section',
        { class: 'ar-shop__world' },
        h('h3', { class: 'ar-panel__sub', style: { color: w.color } }, w.name),
        h(
          'ul',
          { class: 'ar-list' },
          stock
            .filter((id) => ITEMS[id].world === w.id)
            .map((id) => {
              const item = ITEMS[id];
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
    return h(
      'div',
      { class: 'ar-shop__buy' },
      groups,
      sealed.length ? h('p', { class: 'ar-panel__note' }, `More wares once you reach the ${sealed.map((w) => w.name).join(', ')}. Epic and legendary gear only drops from enemies and bosses.`) : null,
    );
  }

  function looks() {
    return h(
      'div',
      { class: 'ar-looks' },
      SLOTS.map((slot) => {
        const owned = save.items.filter((id) => ITEMS[id].slot === slot);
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
            option(null, 'As equipped', slotIcon(slot, lookColour(ITEMS[save.gear[slot]]) ?? '#6a6480', ITEMS[save.gear[slot]]?.look.trim, 26)),
            slot === 'hat' && option('none', 'No hat', slotIcon('empty', undefined, undefined, 26)),
            owned.map((id) => option(id, ITEMS[id].name, slotIcon(slot, lookColour(ITEMS[id]), ITEMS[id].look.trim, 26))),
          ),
          owned.length ? null : h('p', { class: 'ar-panel__note' }, `Find or buy ${SLOT_NAMES[slot].toLowerCase()}s to unlock their looks.`),
        );
      }),
    );
  }

  draw();
}

