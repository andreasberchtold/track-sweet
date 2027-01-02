// Games: a home for small games. The start screen lists the games; each
// game is its own module under apps/games/<id>/, loaded only when it is
// opened (so a big game later costs nothing until it is played).
//
// A game module exports:
//   mount({ root, store, shell, today, leave }) -> optional cleanup function
//   summary({ store, today }) -> one line for its card ("Not played yet")
// Its data goes in the "plays" collection, tagged with the game's id.
// A big game can give its card line in a small separate module ("info"),
// so the start screen does not load the whole game. A "fullscreen" game
// covers the whole screen and brings its own way back (it calls leave()).

import { startApp } from '../../core/shell.js';
import { h, mount } from '../../core/dom.js';
import { todayISO } from '../../core/util.js';

const GAMES = [
  {
    id: 'daily-word',
    name: 'Daily Word',
    blurb: 'Guess the five-letter word of the day in six tries, in English and German.',
    load: () => import('./daily-word/game.js'),
  },
  {
    id: 'bloom',
    name: 'Word Bloom',
    blurb: 'Find as many words as you can from seven letters, in German and English. A new bloom every day.',
    load: () => import('./bloom/game.js'),
  },
  {
    id: 'sudoku',
    name: 'Sudoku',
    blurb: 'The classic 9 × 9 number puzzle in four difficulties, with notes, hints and your best times.',
    load: () => import('./sudoku/game.js'),
  },
  {
    id: 'town',
    name: 'Pocket Town',
    blurb: 'Build a little town in 3D. Builds take real time, so drop in a few times a day.',
    load: () => import('./town/game.js'),
    info: () => import('./town/summary.js'),
    fullscreen: true,
  },
  {
    id: 'arena',
    name: 'Arena',
    blurb: 'Run through the woods while your mage fights on its own. Level up and last as long as you can.',
    load: () => import('./arena/game.js'),
    info: () => import('./arena/summary.js'),
    fullscreen: true,
  },
  {
    id: 'warhorn',
    name: 'Warhorn',
    blurb: 'March left and right up the road: grow your army at the gates, or stop the horde coming at you?',
    load: () => import('./warhorn/game.js'),
    info: () => import('./warhorn/summary.js'),
    fullscreen: true,
  },
];

startApp({
  id: 'games',
  name: 'Games',
  schemaVersion: 1,
  collections: ['plays'],
  mount: mountApp,
  settings,
});

function mountApp({ root, store, shell }) {
  let cleanup = null;
  let seen = -1;
  let shownDay = '';
  let fromHub = false; // the game was opened from the start screen, so Back can go back
  let previousHash = location.hash;
  const loaded = new Map();

  window.addEventListener('hashchange', () => {
    fromHub = previousHash.length <= 1 && location.hash.length > 1;
    previousHash = location.hash;
    show();
    window.scrollTo(0, 0);
  });
  store.subscribe(() => {
    if (location.hash.length <= 1 && store.changes !== seen) show();
  });
  window.addEventListener('games:redraw', () => show()); // after a setting changed
  window.addEventListener('games:theme', () => applyTheme(store)); // a game changed its light mode
  // Left open overnight: show the new day's puzzle when the app comes back.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && todayISO() !== shownDay) show();
  });
  show();

  async function show() {
    seen = store.changes;
    shownDay = todayISO();
    // Clear it first: a game's cleanup saves, and saving can bring us back here.
    const done = cleanup;
    cleanup = null;
    done?.();
    const id = location.hash.slice(1);
    const game = GAMES.find((g) => g.id === id);
    document.body.dataset.game = game ? game.id : '';
    document.body.classList.toggle('gm-fullscreen', Boolean(game?.fullscreen));
    applyTheme(store);
    if (!game) {
      mount(root, hub());
      return;
    }
    const module = await moduleOf(game);
    if (location.hash.slice(1) !== game.id) return; // left again while loading
    const area = h('div', { class: game.fullscreen ? 'gm-game gm-game--full' : 'gm-game' });
    if (game.fullscreen) mount(root, area);
    else
      mount(
        root,
        h(
          'div',
          { class: 'gm-gamebar' },
          h('a', { class: 'gm-back', href: '#', onclick: back }, '‹ All games'),
          h('h2', { class: 'gm-gamebar__title' }, game.name),
        ),
        area,
      );
    cleanup = module.mount({ root: area, store, shell, today: todayISO(), leave: () => back() }) ?? null;
  }

  function back(event) {
    event?.preventDefault();
    if (fromHub) {
      history.back();
    } else {
      // Opened straight into the game (bookmark, reload): replace, don't stack.
      history.replaceState(null, '', location.pathname + location.search);
      previousHash = '';
      show();
    }
  }

  async function moduleOf(game) {
    if (!loaded.has(game.id)) loaded.set(game.id, await game.load());
    return loaded.get(game.id);
  }

  /** The module that gives the card line: the small "info" one if the game has it. */
  function infoOf(game) {
    return loaded.get(game.id) ?? game.info?.() ?? moduleOf(game);
  }

  function hub() {
    const list = h('ul', { class: 'gm-list' });
    for (const game of GAMES) {
      const status = h('span', { class: 'gm-card__status' });
      list.append(
        h(
          'li',
          null,
          h(
            'a',
            { class: `gm-card gm-card--${game.id}`, href: `#${game.id}` },
            h('span', { class: 'gm-card__name' }, game.name),
            h('span', { class: 'gm-card__blurb' }, game.blurb),
            status,
          ),
        ),
      );
      Promise.resolve(infoOf(game)).then((m) => (status.textContent = m.summary?.({ store, today: todayISO() }) ?? ''));
    }
    return list;
  }
}

/**
 * Light mode, one switch per game (setting "light-<id>"): that game stays light
 * even when the device is in dark mode. The start screen follows the device.
 */
const lightKey = (id) => `light-${id}`;
function applyTheme(store) {
  const id = document.body.dataset.game;
  const light = Boolean(id) && store.setting(lightKey(id), false) === true;
  if (light) document.documentElement.dataset.theme = 'light';
  else delete document.documentElement.dataset.theme;
  // The browser's bar too.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.dataset.original ??= meta.content;
    meta.content = light ? '#f2f0fa' : meta.dataset.original;
  }
}

function settings({ store, shell, close }) {
  const layout = store.setting('keyboard', 'qwertz');
  const contrast = store.setting('contrast', false);
  const help = store.setting('sudokuHelp', true) !== false;
  const pick = (name, value, current, label) =>
    h(
      'button',
      {
        class: 'pa-seg__option',
        type: 'button',
        'aria-pressed': String(current === value),
        onclick: () => {
          store.setSetting(name, value);
          close();
          shell.toast('Saved', { key: 'settings' });
          window.dispatchEvent(new Event('games:redraw'));
        },
      },
      label,
    );
  return h(
    'div',
    { class: 'pa-form' },
    h('h3', null, 'Keyboard'),
    h('div', { class: 'pa-seg', role: 'group', 'aria-label': 'Keyboard layout' }, pick('keyboard', 'qwertz', layout, 'QWERTZ'), pick('keyboard', 'qwerty', layout, 'QWERTY')),
    h('h3', null, 'Colours'),
    h(
      'div',
      { class: 'pa-seg', role: 'group', 'aria-label': 'Tile colours' },
      pick('contrast', false, contrast, 'Green and yellow'),
      pick('contrast', true, contrast, 'Orange and blue'),
    ),
    h('p', { class: 'pa-muted' }, 'Orange and blue are easier to tell apart with colour blindness.'),
    h('h3', null, 'Sudoku'),
    h('div', { class: 'pa-seg', role: 'group', 'aria-label': 'Number help' }, pick('sudokuHelp', true, help, 'Number help on'), pick('sudokuHelp', false, help, 'Off')),
    h('p', { class: 'pa-muted' }, 'Shows how many of each number are left on the number pad, and lights up the same number on the board when you choose a square.'),
    h('h3', null, 'Light mode'),
    h('p', { class: 'pa-muted' }, 'Keeps a game light even when your device is in dark mode.'),
    h(
      'div',
      { class: 'gm-switches' },
      GAMES.map((game) => {
        const on = store.setting(lightKey(game.id), false) === true;
        const button = h(
          'button',
          {
            class: 'gm-switch',
            type: 'button',
            role: 'switch',
            'aria-checked': String(on),
            onclick: () => {
              const next = button.getAttribute('aria-checked') !== 'true';
              button.setAttribute('aria-checked', String(next));
              store.setSetting(lightKey(game.id), next);
              applyTheme(store); // right away, while the menu is still open
              shell.toast('Saved', { key: 'settings' });
            },
          },
          h('span', { class: 'gm-switch__label' }, game.name),
          h('span', { class: 'gm-switch__track', 'aria-hidden': 'true' }, h('span', { class: 'gm-switch__knob' })),
        );
        return button;
      }),
    ),
  );
}
