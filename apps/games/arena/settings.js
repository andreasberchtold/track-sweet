// Settings (pauses the game): sound, map, full screen, savegames, reset and
// leaving. Nothing here changes the game itself; that is the Hero screen.

import { h, mount } from '../../../core/dom.js';

/**
 * ctx: { message, settings: { sound, map }, fullscreen: { supported, active },
 * actions: { close, setSound(on), setMap(on), fullscreen(), exportSave(),
 * importSave(file), reset(), leave() } }
 */
export function renderSettings(container, { message, settings, fullscreen, actions }) {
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
      h(
        'div',
        { class: 'ar-panel__head' },
        h('h2', { class: 'ar-panel__title' }, 'Settings'),
        h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: actions.close }, 'Back to the game'),
      ),
      message && h('p', { class: 'ar-message', role: 'status' }, message),
      h('div', { class: 'ar-settings__group' }, toggle('Sound effects', settings.sound, actions.setSound), toggle('Map in the corner', settings.map, actions.setMap)),
      fullscreen.supported && h('button', { class: 'ar-btn', type: 'button', onclick: actions.fullscreen }, fullscreen.active ? 'Leave full screen' : 'Full screen (hide the browser bars)'),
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
      h('p', { class: 'ar-panel__note' }, 'WASD or arrow keys to move. I: Hero. E: talk to the merchant. Esc: settings or back.'),
      h('button', { class: 'ar-btn', type: 'button', onclick: actions.leave }, 'Leave to games'),
    ),
  );
  container.querySelector('.ar-btn--primary').focus({ preventScroll: true });
}
