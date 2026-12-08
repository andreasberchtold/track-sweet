// The in-game menu (pauses the game): the hero, the staffs (equip and
// upgrade), and the game itself (full screen, savegames, reset, leave).
// Built fresh each time something changes.

import { h, mount } from '../../../core/dom.js';
import { formatTime, xpToNext } from './logic.js';
import { MAX_UPGRADE, WEAPONS, WEAPON_ORDER, describeWeapon, upgradeCost } from './weapons.js';

/**
 * actions: onContinue, onEquip(id), onUpgrade(id), onFullscreen, onExport,
 * onImport(file), onReset, onLeave. message: a line to show (e.g. after loading).
 */
export function renderMenu(container, { save, actions, fullscreen, message }) {
  let resetArmed = false;
  const resetButton = h(
    'button',
    {
      class: 'ar-btn ar-btn--danger',
      type: 'button',
      onclick: () => {
        if (!resetArmed) {
          resetArmed = true;
          resetButton.textContent = 'Tap again to reset everything';
          setTimeout(() => {
            resetArmed = false;
            resetButton.textContent = 'Reset progress';
          }, 4000);
          return;
        }
        actions.onReset();
      },
    },
    'Reset progress',
  );
  const fileInput = h('input', {
    type: 'file',
    accept: '.json,application/json',
    hidden: true,
    onchange: () => fileInput.files[0] && actions.onImport(fileInput.files[0]),
  });

  const stat = (value, label) => h('div', { class: 'ar-stat' }, h('span', { class: 'ar-stat__value' }, String(value)), h('span', { class: 'ar-stat__label' }, label));

  const weapons = WEAPON_ORDER.map((id) => {
    const w = WEAPONS[id];
    const upgrade = save.weapons[id];
    const owned = upgrade !== undefined;
    if (!owned) {
      return h(
        'li',
        { class: 'ar-weapon is-locked' },
        h('span', { class: 'ar-weapon__dot', style: { background: w.color } }),
        h('div', { class: 'ar-weapon__text' }, h('span', { class: 'ar-weapon__name' }, w.name), h('span', { class: 'ar-weapon__desc' }, `Not found yet. ${w.source}.`)),
      );
    }
    const cost = upgradeCost(upgrade);
    const equipped = save.equipped === id;
    return h(
      'li',
      { class: `ar-weapon${equipped ? ' is-equipped' : ''}` },
      h('span', { class: 'ar-weapon__dot', style: { background: w.color } }),
      h(
        'div',
        { class: 'ar-weapon__text' },
        h('span', { class: 'ar-weapon__name' }, `${w.name}${upgrade ? ` +${upgrade}` : ''}`),
        h('span', { class: 'ar-weapon__desc' }, describeWeapon(id, upgrade)),
        h(
          'div',
          { class: 'ar-weapon__actions' },
          equipped
            ? h('span', { class: 'ar-tag' }, 'Equipped')
            : h('button', { class: 'ar-btn ar-btn--small', type: 'button', onclick: () => actions.onEquip(id) }, 'Equip'),
          cost === null
            ? h('span', { class: 'ar-tag' }, `+${MAX_UPGRADE}, fully upgraded`)
            : h(
                'button',
                {
                  class: 'ar-btn ar-btn--small ar-btn--gold',
                  type: 'button',
                  disabled: save.gold < cost,
                  'aria-label': `Upgrade ${w.name} for ${cost} gold`,
                  onclick: () => actions.onUpgrade(id),
                },
                `Upgrade to +${upgrade + 1}: ${cost} gold`,
              ),
        ),
      ),
    );
  });

  mount(
    container,
    h(
      'div',
      { class: 'ar-panel', role: 'dialog', 'aria-label': 'Game menu' },
      h(
        'div',
        { class: 'ar-panel__head' },
        h('h2', { class: 'ar-panel__title' }, 'Paused'),
        h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: actions.onContinue }, 'Continue'),
      ),
      message && h('p', { class: 'ar-message', role: 'status' }, message),
      h(
        'div',
        { class: 'ar-stats' },
        stat(save.level, 'Level'),
        stat(`${Math.floor(save.xp)}/${xpToNext(save.level)}`, 'XP'),
        stat(save.gold, 'Gold'),
        stat(save.kills, 'Defeated'),
        stat(formatTime(save.playTime), 'Played'),
      ),
      h('h3', { class: 'ar-panel__sub' }, 'Staffs'),
      h('ul', { class: 'ar-weapons' }, weapons),
      h('h3', { class: 'ar-panel__sub' }, 'Game'),
      h(
        'div',
        { class: 'ar-panel__buttons' },
        fullscreen.supported &&
          h('button', { class: 'ar-btn', type: 'button', onclick: actions.onFullscreen }, fullscreen.active ? 'Leave full screen' : 'Full screen'),
        h('button', { class: 'ar-btn', type: 'button', onclick: actions.onExport }, 'Export savegame'),
        h('button', { class: 'ar-btn', type: 'button', onclick: () => fileInput.click() }, 'Load savegame'),
        fileInput,
        resetButton,
        h('button', { class: 'ar-btn', type: 'button', onclick: actions.onLeave }, 'Leave to games'),
      ),
      h('p', { class: 'ar-panel__note' }, 'Progress is saved on its own. A savegame file holds everything; load one to jump to that point.'),
    ),
  );
  container.querySelector('.ar-btn--primary').focus();
}
