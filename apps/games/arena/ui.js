// Small pieces shared by the game's screens (Hero, merchant, settings).

import { h } from '../../../core/dom.js';
import { short } from './format.js';

/** The top of a screen: title, an optional line under it, gold, and a round ✕ to close. */
export function panelHead({ title, meta = null, gold = null, onClose }) {
  return h(
    'div',
    { class: 'ar-panel__head' },
    h('div', { class: 'ar-panel__titles' }, h('h2', { class: 'ar-panel__title' }, title), meta && h('div', { class: 'ar-panel__meta' }, meta)),
    gold !== null && h('span', { class: 'ar-chip ar-gold ar-panel__gold' }, h('span', { class: 'ar-gold__coin' }), h('span', { class: 'ar-goldvalue', title: `${gold} gold` }, short(gold))),
    h('button', { class: 'ar-close', type: 'button', 'aria-label': 'Close', title: 'Close (Esc)', onclick: onClose }, '✕'),
  );
}

/** A row of tabs; onPick(id) is called with the chosen tab. */
export function tabs(list, current, onPick, label) {
  return h(
    'div',
    { class: 'ar-tabs', role: 'tablist', 'aria-label': label },
    list.map(([id, text]) =>
      h('button', { class: `ar-tab${current === id ? ' is-on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(current === id), onclick: () => onPick(id) }, text),
    ),
  );
}
