// Choosing looks, shared by the Hero screen and the merchant: any item you
// own can lend its look to a slot, whatever you wear for its stats. A
// turnable 3D figure shows the result.

import { h } from '../../../core/dom.js';
import { SLOTS, SLOT_NAMES, item as getItem } from './gear.js';
import { lookColour, slotIcon } from './icons.js';
import { WEAPONS } from './weapons.js';
import { createPreview } from './preview.js';

/**
 * A 3D figure that lives across redraws of a screen (its canvas keeps its
 * WebGL context when moved). figure(size) returns its element, updated to
 * the current look; dispose() frees it.
 */
export function heroFigure(save, look) {
  let preview = null;
  return {
    element(size = 'large') {
      preview ??= createPreview();
      preview.update(look(), save.equipped, WEAPONS[save.equipped].color);
      preview.element.classList.toggle('ar-preview--small', size === 'small');
      return preview.element;
    },
    dispose() {
      preview?.dispose();
      preview = null;
    },
  };
}

/** The look options per slot. setLook(slot, id | null | 'none'), then redraw(). */
export function looksChooser(save, { setLook, redraw }) {
  return SLOTS.map((slot) => {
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
            setLook(slot, value);
            redraw();
          },
        },
        icon,
        h('span', null, label),
      );
    const worn = getItem(save.gear[slot]);
    return h(
      'section',
      { class: 'ar-looks__slot' },
      h('h3', { class: 'ar-panel__sub' }, SLOT_NAMES[slot]),
      h(
        'div',
        { class: 'ar-looks__options' },
        option(null, 'As equipped', slotIcon(slot, lookColour(worn) ?? '#6a6480', worn?.look.trim, 26)),
        slot === 'hat' && option('none', 'No hat', slotIcon('empty', undefined, undefined, 26)),
        owned.map((id) => option(id, getItem(id).name, slotIcon(slot, lookColour(getItem(id)), getItem(id).look.trim, 26))),
      ),
      owned.length ? null : h('p', { class: 'ar-panel__note' }, `Find or buy ${SLOT_NAMES[slot].toLowerCase()}s to unlock their looks.`),
    );
  });
}
