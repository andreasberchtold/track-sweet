// Daily Word: the screen. Rules are in logic.js, word lists in words.js.
//
// Every guess is saved at once (collection "plays", one entry per day), so
// a puzzle started on the phone can be finished on the PC.

import { h, mount as mountNodes } from '../../../core/dom.js';
import { MAX_GUESSES, WORD_LENGTH, evaluate, isValid, letterStates, puzzleFor, shareText, stats, statusAfter, untilMidnight } from './logic.js';

const GAME = 'daily-word';
const ROWS = {
  qwertz: ['qwertzuiop', 'asdfghjkl', '+yxcvbnm-'],
  qwerty: ['qwertyuiop', 'asdfghjkl', '+zxcvbnm-'],
};
const PRAISE = ['Genius', 'Brilliant', 'Great', 'Nice', 'Good', 'Phew'];

const playId = (date) => `${GAME}-${date}`;
const playsOf = (store) => store.list('plays').filter((p) => p.game === GAME);

export function summary({ store, today }) {
  const { number } = puzzleFor(today);
  const play = store.get('plays', playId(today));
  const s = stats(playsOf(store), today);
  const streak = s.current > 1 ? `, ${s.current} days in a row` : '';
  if (!play || !play.guesses?.length) return `#${number}: not played yet${streak}`;
  if (play.status === 'won') return `#${number}: solved in ${play.guesses.length}${streak}`;
  if (play.status === 'lost') return `#${number}: not solved today`;
  return `#${number}: ${play.guesses.length} of ${MAX_GUESSES} guesses so far`;
}

export function mount({ root, store, shell, today }) {
  const { number, answer } = puzzleFor(today);
  let current = '';
  let busy = false; // during the reveal animation
  let lastRevealed = -1;

  const board = h('div', { class: 'dw-board', role: 'grid', 'aria-label': 'Guesses' });
  const keyboard = h('div', { class: 'dw-keys', 'aria-label': 'Keyboard' });
  const after = h('div', { class: 'dw-after', 'aria-live': 'polite' });
  const live = h('p', { class: 'dw-sr', 'aria-live': 'assertive' });
  mountNodes(root, h('p', { class: 'dw-number' }, `Puzzle #${number}`), board, after, keyboard, live);

  document.body.classList.toggle('dw-contrast', Boolean(store.setting('contrast', false)));

  const play = () => store.get('plays', playId(today)) ?? { guesses: [], status: 'playing' };
  lastRevealed = play().guesses.length - 1; // no animation for guesses made earlier

  let seen = -1;
  const unsubscribe = store.subscribe(() => {
    if (store.changes !== seen && !busy) draw();
  });
  draw();

  function draw() {
    seen = store.changes;
    const { guesses, status } = play();
    const rows = [];
    for (let r = 0; r < MAX_GUESSES; r += 1) {
      const word = r < guesses.length ? guesses[r] : r === guesses.length && status === 'playing' ? current : '';
      const marks = r < guesses.length ? evaluate(guesses[r], answer) : null;
      const reveal = r < guesses.length && r > lastRevealed;
      const cells = [];
      for (let c = 0; c < WORD_LENGTH; c += 1) {
        const letter = word[c] ?? '';
        const mark = marks?.[c];
        cells.push(
          h(
            'div',
            {
              class: `dw-tile${letter ? ' is-filled' : ''}${mark ? ` is-${mark}` : ''}${reveal ? ' is-revealing' : ''}`,
              role: 'gridcell',
              style: reveal ? { '--i': c } : null,
              'aria-label': letter ? `${letter.toUpperCase()}${mark ? `, ${mark}` : ''}` : 'empty',
            },
            letter.toUpperCase(),
          ),
        );
      }
      rows.push(h('div', { class: 'dw-row', role: 'row' }, cells));
    }
    mountNodes(board, rows);
    board.setAttribute('aria-busy', String(busy)); // during the reveal, typing waits
    drawKeys(letterStates(guesses, answer), status);
    drawAfter(guesses, status);
  }

  function drawKeys(states, status) {
    if (status !== 'playing') {
      keyboard.replaceChildren(); // the result takes its place
      return;
    }
    const layout = ROWS[store.setting('keyboard', 'qwertz')] ?? ROWS.qwertz;
    mountNodes(
      keyboard,
      layout.map((row) =>
        h(
          'div',
          { class: 'dw-keyrow' },
          [...row].map((k) => {
            if (k === '+') return h('button', { class: 'dw-key dw-key--wide', type: 'button', onclick: submit }, 'Enter');
            if (k === '-')
              return h('button', { class: 'dw-key dw-key--wide', type: 'button', 'aria-label': 'Delete letter', onclick: erase }, '⌫');
            return h(
              'button',
              { class: `dw-key${states[k] ? ` is-${states[k]}` : ''}`, type: 'button', onclick: () => type(k) },
              k.toUpperCase(),
            );
          }),
        ),
      ),
    );
  }

  function drawAfter(guesses, status) {
    if (status === 'playing') {
      after.replaceChildren();
      return;
    }
    const s = stats(playsOf(store), today);
    const most = Math.max(1, ...s.distribution);
    const share = async () => {
      const text = shareText(number, guesses, answer, status);
      try {
        if (navigator.share) await navigator.share({ text });
        else {
          await navigator.clipboard.writeText(text);
          shell.toast('Result copied');
        }
      } catch {
        // cancelled
      }
    };
    mountNodes(
      after,
      h(
        'section',
        { class: 'dw-result' },
        h('p', { class: 'dw-result__title' }, status === 'won' ? `${PRAISE[guesses.length - 1]}! Solved in ${guesses.length}.` : `The word was ${answer.toUpperCase()}.`),
        h(
          'div',
          { class: 'dw-stats' },
          [
            ['Played', s.played],
            ['Won', `${s.winRate}%`],
            ['Streak', s.current],
            ['Best streak', s.best],
          ].map(([label, value]) => h('div', { class: 'dw-stat' }, h('span', { class: 'dw-stat__value' }, String(value)), h('span', { class: 'dw-stat__label' }, label))),
        ),
        h(
          'div',
          { class: 'dw-dist', 'aria-label': 'Guess distribution' },
          s.distribution.map((count, i) =>
            h(
              'div',
              { class: `dw-dist__row${status === 'won' && guesses.length === i + 1 ? ' is-today' : ''}` },
              h('span', { class: 'dw-dist__n' }, String(i + 1)),
              h('span', { class: 'dw-dist__bar', style: { width: `${Math.max(8, (count / most) * 100)}%` } }, String(count)),
            ),
          ),
        ),
        h('div', { class: 'pa-row pa-row--between' }, h('span', { class: 'pa-muted' }, `Next word in ${untilMidnight()}`), h('button', { class: 'pa-btn pa-btn--primary', type: 'button', onclick: share }, 'Share result')),
      ),
    );
  }

  // ---- input ----------------------------------------------------------------

  function type(letter) {
    if (busy || play().status !== 'playing' || current.length >= WORD_LENGTH) return;
    current += letter;
    draw();
  }

  function erase() {
    if (busy || !current) return;
    current = current.slice(0, -1);
    draw();
  }

  function submit() {
    if (busy || play().status !== 'playing') return;
    if (current.length < WORD_LENGTH) return reject('Not enough letters');
    if (!isValid(current)) return reject('Not in the word list');
    const before = play();
    const guesses = [...before.guesses, current];
    const status = statusAfter(guesses, answer);
    current = '';
    busy = true;
    store.put('plays', { id: playId(today), game: GAME, date: today, guesses, status, finishedAt: status === 'playing' ? null : new Date().toISOString() });
    draw();
    lastRevealed = guesses.length - 1;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(
      () => {
        busy = false;
        draw();
        live.textContent = evaluate(guesses.at(-1), answer).join(', ');
        if (status === 'won') bounce(guesses.length - 1);
        if (status !== 'playing') after.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
      },
      reduce ? 0 : 1700,
    );
  }

  function reject(message) {
    shell.toast(message, { key: 'dw', ms: 1500 });
    const row = board.children[play().guesses.length];
    row?.classList.remove('is-shaking');
    void row?.offsetWidth;
    row?.classList.add('is-shaking');
  }

  function bounce(rowIndex) {
    const row = board.children[rowIndex];
    [...(row?.children ?? [])].forEach((tile, i) => tile.style.setProperty('--n', i));
    row?.classList.add('is-won');
  }

  function onKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'Backspace') {
      erase();
    } else if (/^[a-z]$/i.test(event.key)) {
      type(event.key.toLowerCase());
    }
  }
  window.addEventListener('keydown', onKey);

  return () => {
    window.removeEventListener('keydown', onKey);
    unsubscribe();
    document.body.classList.remove('dw-contrast');
  };
}
