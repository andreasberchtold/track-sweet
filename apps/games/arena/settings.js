// Settings (pauses the game): sound, map, full screen, savegames, reset and
// leaving. Nothing here changes the game itself; that is the Hero screen.

import { h, mount } from '../../../core/dom.js';
import { panelHead } from './ui.js';

/**
 * ctx: { message, settings: { sound, map, light }, fullscreen: { supported, active },
 * actions: { close, setSound(on), setMap(on), fullscreen(), exportSave(),
 * importSave(file), reset(), leave(), newGamePlus() },
 * newGamePlus: null or { round } when the last boss has been beaten this round;
 * finished: null or { round } when the last boss of the last round is beaten }
 */
export function renderSettings(container, { message, settings, fullscreen, newGamePlus, finished, actions }) {
  // actions.editHero(): choose the hero's body, skin, hair, ... again.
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
        actions.reset();
      },
    },
    'Reset progress',
  );
  const fileInput = h('input', {
    type: 'file',
    accept: '.json,application/json',
    hidden: true,
    onchange: () => fileInput.files[0] && actions.importSave(fileInput.files[0]),
  });
  const toggle = (label, on, set) =>
    h(
      'button',
      { class: 'ar-toggle', type: 'button', role: 'switch', 'aria-checked': String(on), onclick: () => set(!on) },
      h('span', null, label),
      h('span', { class: 'ar-toggle__track' }, h('span', { class: 'ar-toggle__knob' })),
    );

  mount(
    container,
    h(
      'div',
      { class: 'ar-panel ar-settings', role: 'dialog', 'aria-label': 'Settings' },
      panelHead({ title: 'Settings', onClose: actions.close }),
      h(
        'div',
        { class: 'ar-panel__body' },
        message && h('p', { class: 'ar-message', role: 'status' }, message),
        h('div', { class: 'ar-settings__group' }, toggle('Sound effects', settings.sound, actions.setSound), toggle('Map in the corner', settings.map, actions.setMap), toggle('Light mode', settings.light, actions.setLight)),
        fullscreen.supported && h('button', { class: 'ar-btn', type: 'button', onclick: actions.fullscreen }, fullscreen.active ? 'Leave full screen' : 'Full screen (hide the browser bars)'),
        newGamePlus &&
          h(
            'div',
            { class: 'ar-settings__ngplus' },
            h('h3', { class: 'ar-panel__sub' }, 'New Game+'),
            h('p', { class: 'ar-panel__note' }, `All five worlds again with enemies ${45 * newGamePlus.round} levels stronger and stronger gear. You keep your level, gold, weapons and equipment; bosses and chests come back.`),
            h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: actions.newGamePlus }, `Start New Game+ ${newGamePlus.round}`),
          ),
        finished &&
          h(
            'div',
            { class: 'ar-settings__ngplus' },
            h('h3', { class: 'ar-panel__sub' }, 'New Game+'),
            h('p', { class: 'ar-panel__note' }, `New Game+ ${finished.round} was the last round, and you have beaten all of it: you finished the game.`),
          ),
        h('h3', { class: 'ar-panel__sub' }, 'Your hero'),
        h('p', { class: 'ar-panel__note' }, 'Body, skin, hair, eyes, beard, ears and glasses, as chosen at the start.'),
        h('button', { class: 'ar-btn', type: 'button', onclick: actions.editHero }, 'Change your hero'),
        h('h3', { class: 'ar-panel__sub' }, 'Savegames'),
        h('p', { class: 'ar-panel__note' }, 'Progress is saved on its own. A savegame file holds everything; load one to jump to that point, for example to try a later world.'),
        h(
          'div',
          { class: 'ar-panel__buttons' },
          h('button', { class: 'ar-btn', type: 'button', onclick: actions.exportSave }, 'Export savegame'),
          h('button', { class: 'ar-btn', type: 'button', onclick: () => fileInput.click() }, 'Load savegame'),
          fileInput,
          resetButton,
        ),
        h('h3', { class: 'ar-panel__sub' }, 'Keys'),
        h('p', { class: 'ar-panel__note' }, 'WASD or arrow keys to move. I: Hero. M: map. E: talk to the merchant. Esc: settings or back.'),
        h('button', { class: 'ar-btn', type: 'button', onclick: actions.leave }, 'Leave to games'),
      ),
    ),
  );
  container.querySelector('.ar-close').focus({ preventScroll: true });
}
