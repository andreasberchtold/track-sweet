// Choosing looks, shared by the Hero screen and the merchant: any item you
// own can lend its look to a slot, whatever you wear for its stats. A
// turnable 3D figure shows the result.

import { h } from '../../../core/dom.js';
import { SLOTS, SLOT_NAMES, item as getItem } from './gear.js';
import { lookColour, slotIcon } from './icons.js';
import { WEAPONS } from './weapons.js';
import { createPreview } from './preview.js';
import { APPEARANCE, DEFAULT_APPEARANCE } from './appearance.js';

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
      preview.update(look(), WEAPONS[save.equipped].model, WEAPONS[save.equipped].color, save.appearance ?? DEFAULT_APPEARANCE);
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
        (slot === 'hat' || slot === 'amulet') && option('none', slot === 'hat' ? 'No hat' : 'No amulet', slotIcon('empty', undefined, undefined, 26)),
        owned.map((id) => option(id, getItem(id).name, slotIcon(slot, lookColour(getItem(id)), getItem(id).look.trim, 26))),
      ),
      owned.length ? null : h('p', { class: 'ar-panel__note' }, `Find or buy ${SLOT_NAMES[slot].toLowerCase()}s to unlock their looks.`),
    );
  });
}

const SKIN_NAMES = ['Fair', 'Light', 'Warm', 'Tan', 'Brown', 'Deep'];
const HAIR_NAMES = ['Black', 'Dark brown', 'Brown', 'Auburn', 'Blond', 'Silver', 'Blue', 'Pink'];
const EYE_NAMES = ['Brown', 'Blue', 'Green', 'Grey', 'Violet'];

/** The person under the gear: body, skin, hair, eyes, beard, ears, glasses. setAppearance(next), then redraw(). */
export function appearanceChooser(save, { setAppearance, redraw }) {
  const app = { ...DEFAULT_APPEARANCE, ...save.appearance };
  const set = (key, value) => {
    setAppearance({ ...app, [key]: value });
    redraw();
  };
  const chips = (key, label) =>
    h(
      'div',
      { class: 'ar-appearance__row', role: 'group', 'aria-label': label },
      h('span', { class: 'ar-appearance__label' }, label),
      h(
        'div',
        { class: 'ar-appearance__chips' },
        APPEARANCE[key].map(([id, name]) => h('button', { class: `ar-chipbtn${app[key] === id ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(app[key] === id), onclick: () => set(key, id) }, name)),
      ),
    );
  const swatches = (key, label, names) =>
    h(
      'div',
      { class: 'ar-appearance__row', role: 'group', 'aria-label': label },
      h('span', { class: 'ar-appearance__label' }, label),
      h(
        'div',
        { class: 'ar-appearance__chips' },
        APPEARANCE[key].map((colour, i) =>
          h('button', { class: `ar-swatch${app[key] === colour ? ' is-on' : ''}`, type: 'button', style: { '--swatch': colour }, 'aria-pressed': String(app[key] === colour), 'aria-label': names[i], title: names[i], onclick: () => set(key, colour) }),
        ),
      ),
    );
  return h(
    'section',
    { class: 'ar-appearance' },
    chips('body', 'Body'),
    swatches('skin', 'Skin', SKIN_NAMES),
    chips('hair', 'Hair'),
    swatches('hairColour', 'Hair colour', HAIR_NAMES),
    swatches('eyes', 'Eyes', EYE_NAMES),
    chips('beard', 'Beard'),
    chips('ears', 'Ears'),
    h(
      'div',
      { class: 'ar-appearance__row', role: 'group', 'aria-label': 'Glasses' },
      h('span', { class: 'ar-appearance__label' }, 'Glasses'),
      h(
        'div',
        { class: 'ar-appearance__chips' },
        [
          [false, 'None'],
          [true, 'Round glasses'],
        ].map(([on, name]) => h('button', { class: `ar-chipbtn${app.glasses === on ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(app.glasses === on), onclick: () => set('glasses', on) }, name)),
      ),
    ),
  );
}

/**
 * The Looks layout: the 3D figure stays in view at the top, only the options
 * below it scroll. Goes straight into a screen's .ar-panel__body (which gets
 * the class ar-panel__body--split).
 */
export function splitLooks(figureElement, ...options) {
  return h('div', { class: 'ar-looks ar-looks--split' }, figureElement, h('div', { class: 'ar-looks__scroll' }, h('div', { class: 'ar-looks' }, options)));
}

/** Keeps the scroll positions of a screen's scrolling parts across a redraw: call before, then call what it returns after. */
export function keepScroll(container) {
  const read = () => [...container.querySelectorAll('.ar-panel__body, .ar-looks__scroll')].map((e) => [e.className, e.scrollTop]);
  const before = read();
  return () => {
    for (const [cls, top] of before) {
      const e = [...container.querySelectorAll('.ar-panel__body, .ar-looks__scroll')].find((x) => x.className === cls);
      if (e) e.scrollTop = top;
    }
  };
}
