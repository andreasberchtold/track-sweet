// Word Bloom: the screen. Rules are in logic.js, the daily letters in
// puzzles.js, the word lists in words-de.js and words-en.js (loaded only for
// the language you play).
//
// Each puzzle's progress is saved at once (collection "plays", one entry per
// language and day: the words found, the points, and whether the solution
// was shown), so a puzzle started on the phone can be finished on the PC.
// Earlier days stay open until you look at their solution.

import { h, icon, mount as mountNodes } from '../../../core/dom.js';
import { define } from './define.js';
import { LANGS, MIN_LENGTH, RANKS, answersFor, check, clean, counts, daysUpTo, isBloom, puzzleFor, rankOf, shuffled, stats, total } from './logic.js';

const GAME = 'bloom';
const LISTS = { de: () => import('./words-de.js'), en: () => import('./words-en.js') };
const ICONS = {
  calendar: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z',
  grid: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16M15 4v16',
  shuffle: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
  erase: 'M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1ZM17 9l-6 6M11 9l6 6',
};
const SAYS = { short: `Too short: at least ${MIN_LENGTH} letters`, letters: 'Only the seven letters', found: 'Already found', unknown: 'Not in the word list' };
const PRAISE = ['Good', 'Nice', 'Great', 'Lovely', 'Superb'];

const playId = (lang, date) => `${GAME}-${lang}-${date}`;
/** The saved play of a puzzle, if it was made for these letters (the puzzles once had six). */
function playOf(store, lang, date, puzzle) {
  const p = store.get('plays', playId(lang, date));
  return p && p.letters === puzzle.code ? p : null;
}
const PARTY = ['#f4b740', '#ffd57e', '#7b5cf0', '#b9acef', '#ff6f91', '#4fd1a5', '#5cc8ff'];

/** Confetti shot up and out of a rectangle (the honeycomb), falling over the screen for under three seconds. */
function confetti(canvas, from) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const hgt = window.innerHeight;
  canvas.width = w * ratio;
  canvas.height = hgt * ratio;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.scale(ratio, ratio);
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;
  const bits = Array.from({ length: 160 }, () => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
    const v = 6 + Math.random() * 9;
    return {
      x: cx + (Math.random() - 0.5) * from.width * 0.4,
      y: cy + (Math.random() - 0.5) * from.height * 0.4,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 3,
      size: 5 + Math.random() * 6,
      turn: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.4,
      colour: PARTY[Math.floor(Math.random() * PARTY.length)],
      round: Math.random() < 0.3,
    };
  });
  const start = performance.now();
  let last = start;
  const frame = (now) => {
    const dt = Math.min(2, (now - last) / 16.7);
    last = now;
    const age = (now - start) / 1000;
    g.clearRect(0, 0, w, hgt);
    g.globalAlpha = Math.max(0, Math.min(1, (2.8 - age) / 0.6));
    for (const b of bits) {
      b.vy += 0.32 * dt;
      b.vx *= 0.985 ** dt;
      b.vy *= 0.985 ** dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.turn += b.spin * dt;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.turn);
      g.fillStyle = b.colour;
      if (b.round) {
        g.beginPath();
        g.arc(0, 0, b.size / 2.4, 0, Math.PI * 2);
        g.fill();
      } else g.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2 + Math.abs(Math.sin(b.turn)) * b.size * 0.4);
      g.restore();
    }
    if (age < 2.8 && canvas.isConnected) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** A short buzz on a phone, like its keyboard (where the browser can; not on iPhones or computers). */
function buzz(pattern = 8) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // not allowed here
  }
}
const nice = (w) => w.charAt(0) + w.slice(1).toLowerCase(); // KAMEL -> Kamel
const langOf = (store) => (LANGS[store.setting('bloomLang', 'de')] ? store.setting('bloomLang', 'de') : 'de');
const words = new Map(); // lang -> Promise of the word list

function listOf(lang) {
  if (!words.has(lang)) words.set(lang, LISTS[lang]().then((m) => m.WORDS));
  return words.get(lang);
}

const dayLabel = (iso, today) => (iso === today ? 'Today' : new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }));

export function summary({ store, today }) {
  const parts = Object.keys(LANGS).map((lang) => {
    const p = playOf(store, lang, today, puzzleFor(today, lang));
    const name = lang.toUpperCase();
    if (p?.revealed) return `${name}: solution shown`;
    if (!p?.found?.length) return `${name}: not started`;
    return `${name}: ${rankOf(p.score, p.max, p.found.length === p.count).name}, ${p.found.length} ${p.found.length === 1 ? 'word' : 'words'}`;
  });
  return `#${puzzleFor(today, 'en').number}: ${parts.join(' · ')}`;
}

export function mount({ root, store, shell, today }) {
  let lang = langOf(store);
  let date = today;
  let puzzle = puzzleFor(date, lang);
  let outer = [...puzzle.outer];
  let answers = null; // the puzzle's words, once the list is loaded
  let answerSet = new Set();
  let typed = '';
  let alive = true;
  let seen = -1;

  const top = h('div', { class: 'wb-top' });
  const rank = h('div', { class: 'wb-rank' });
  const found = h('button', { class: 'wb-found', type: 'button', onclick: () => openWords() });
  const word = h('div', { class: 'wb-word', 'aria-live': 'polite' });
  const bloom = h('div', { class: 'wb-bloom', role: 'group', 'aria-label': 'Letters' });
  const actions = h('div', { class: 'wb-actions' });
  const live = h('p', { class: 'dw-sr', 'aria-live': 'assertive' });
  const play = h('div', { class: 'wb' }, top, rank, found, word, h('div', { class: 'wb-bloomwrap' }, bloom), actions, live);
  mountNodes(root, play);

  const record = () => playOf(store, lang, date, puzzle);
  const foundSet = () => new Set(record()?.found ?? []);
  const revealed = () => Boolean(record()?.revealed);

  const unsubscribe = store.subscribe(() => {
    if (store.changes !== seen) draw();
  });
  load();

  /** Open a puzzle: a language and a day. */
  async function load() {
    puzzle = puzzleFor(date, lang);
    outer = [...puzzle.outer];
    typed = '';
    answers = null;
    draw();
    const list = await listOf(lang);
    const wanted = playId(lang, date);
    if (!alive || wanted !== playId(lang, date)) return; // switched again meanwhile
    answers = answersFor(puzzle, list);
    answerSet = new Set(answers);
    draw();
  }

  function draw() {
    seen = store.changes;
    const r = record();
    const have = foundSet();
    const done = revealed();
    const max = answers ? total(answers, puzzle) : (r?.max ?? 0);
    const score = r?.score ?? 0;

    // Top: the language, the day, and the two panels.
    mountNodes(
      top,
      h(
        'div',
        { class: 'pa-seg wb-langs', role: 'group', 'aria-label': 'Language' },
        Object.entries(LANGS).map(([id, name]) =>
          h('button', { class: 'pa-seg__option', type: 'button', 'aria-pressed': String(id === lang), 'aria-label': name, onclick: () => switchLang(id) }, id.toUpperCase()),
        ),
      ),
      h(
        'div',
        { class: 'wb-day' },
        h('span', { class: 'wb-day__name' }, dayLabel(date, today)),
        h('span', { class: 'wb-day__number' }, `#${puzzle.number}`),
        date !== today && h('button', { class: 'wb-day__today', type: 'button', onclick: () => openDay(today) }, 'Back to today'),
      ),
      h(
        'div',
        { class: 'wb-tools' },
        h('button', { class: 'pa-icon-btn', type: 'button', 'aria-label': 'Earlier puzzles', title: 'Earlier puzzles', onclick: openArchive }, icon(ICONS.calendar)),
        h('button', { class: 'pa-icon-btn', type: 'button', 'aria-label': 'Word counts', title: 'Word counts', onclick: openCounts, disabled: !answers }, icon(ICONS.grid)),
      ),
    );

    // Rank: a track with one dot per rank, the points, what the next rank needs.
    const rk = answers ? rankOf(score, max, have.size === answers.length) : rankOf(score, Math.max(1, max));
    mountNodes(
      rank,
      h('span', { class: 'wb-rank__name' }, rk.name),
      h(
        'span',
        { class: 'wb-rank__track', role: 'img', 'aria-label': `${rk.name}: rank ${rk.index + 1} of ${RANKS.length}` },
        RANKS.map((_, i) => h('span', { class: `wb-rank__dot${i < rk.index ? ' is-past' : ''}${i === rk.index ? ' is-now' : ''}` }, i === rk.index ? String(score) : '')),
      ),
      h('span', { class: 'wb-rank__next' }, done ? 'Solution shown' : rk.next ? `${rk.next.points - score} to ${rk.next.name}` : 'Every word!'),
    );

    // Words found: a line of them; all of them (and the missed ones) in a panel.
    const list = [...have].sort((a, b) => a.localeCompare(b, 'de'));
    mountNodes(
      found,
      h('span', { class: 'wb-found__count' }, answers ? `${have.size} of ${answers.length}` : `${have.size}`),
      h('span', { class: 'wb-found__words' }, list.length ? list.map((w) => h('span', { class: isBloom(w, puzzle) ? 'is-bloom' : null }, w.charAt(0) + w.slice(1).toLowerCase())) : done ? 'See all the words' : 'Your words show up here'),
    );

    // The word being typed: the middle letter in its colour, a caret after it.
    mountNodes(
      word,
      done
        ? h('span', { class: 'wb-word__note' }, `You found ${have.size} of ${answers?.length ?? '…'} words`)
        : [...typed].map((c) => h('span', { class: c === puzzle.centre ? 'is-centre' : puzzle.letters.has(c) ? null : 'is-off' }, c)),
      !done && h('span', { class: 'wb-word__caret', 'aria-hidden': 'true' }),
    );
    word.classList.toggle('is-empty', !typed);

    // The bloom: a honeycomb of seven hexagons, the middle letter in the middle one.
    const petal = (letter, i) => {
      const step = 360 / outer.length;
      const a = (-90 + i * step) * (Math.PI / 180);
      return h(
        'button',
        {
          class: 'wb-petal',
          type: 'button',
          style: { left: `${50 + Math.cos(a) * 34}%`, top: `${50 + Math.sin(a) * 34}%`, '--i': String(i + 1) },
          disabled: done,
          'aria-label': letter,
          dataset: { letter },
          onclick: () => (buzz(), press(letter)),
        },
        h('span', { class: 'wb-petal__shape', 'aria-hidden': 'true' }),
        h('span', { class: 'wb-petal__letter' }, letter),
      );
    };
    mountNodes(
      bloom,
      outer.map(petal),
      h(
        'button',
        { class: 'wb-centre', type: 'button', disabled: done, 'aria-label': `${puzzle.centre}, the letter every word needs`, dataset: { letter: puzzle.centre }, onclick: () => (buzz(), press(puzzle.centre)) },
        h('span', { class: 'wb-petal__shape', 'aria-hidden': 'true' }),
        h('span', { class: 'wb-centre__letter' }, puzzle.centre),
      ),
    );
    bloom.classList.toggle('is-done', done);

    mountNodes(
      actions,
      done
        ? h('button', { class: 'pa-btn pa-btn--primary', type: 'button', onclick: () => openWords() }, 'See all the words')
        : [
            h('button', { class: 'pa-btn wb-act', type: 'button', 'aria-label': 'Delete a letter', onclick: () => (buzz(), erase()) }, icon(ICONS.erase)),
            h('button', { class: 'pa-btn wb-act', type: 'button', 'aria-label': 'Shuffle the letters', onclick: () => (buzz(), shuffle()) }, icon(ICONS.shuffle)),
            h('button', { class: 'pa-btn pa-btn--primary wb-act wb-act--enter', type: 'button', onclick: submit, disabled: !answers }, 'Enter'),
          ],
      !done && h('button', { class: 'wb-reveal', type: 'button', onclick: reveal, disabled: !answers }, 'Show the solution'),
    );
  }

  // ---- input ----------------------------------------------------------------

  function press(letter) {
    if (revealed() || typed.length >= 24) return;
    typed += letter;
    draw();
    // Feedback: the hexagon gives a little, the new letter pops in.
    bloom.querySelector(`[data-letter="${letter}"]`)?.classList.add('is-pressed');
    [...word.children].filter((el) => !el.classList.contains('wb-word__caret')).at(-1)?.classList.add('is-new');
  }

  function erase() {
    if (!typed) return;
    typed = typed.slice(0, -1);
    draw();
  }

  function shuffle() {
    outer = shuffled(outer);
    bloom.classList.remove('is-shuffling');
    void bloom.offsetWidth;
    bloom.classList.add('is-shuffling');
    draw();
  }

  function submit() {
    if (!answers || revealed() || !typed) return;
    const have = foundSet();
    const result = check(typed, puzzle, answerSet, have);
    if (!result.ok) {
      say(result.reason === 'centre' ? `Every word needs ${puzzle.centre}` : SAYS[result.reason]);
      shake();
      if (result.reason !== 'short') typed = '';
      setTimeout(() => alive && draw(), 350);
      return;
    }
    const before = rankOf(record()?.score ?? 0, total(answers, puzzle)).index;
    const list = [...have, typed];
    const score = (record()?.score ?? 0) + result.points;
    const max = total(answers, puzzle);
    store.put('plays', { id: playId(lang, date), game: GAME, lang, date, letters: puzzle.code, found: list, score, max, count: answers.length, revealed: false, updatedAt: new Date().toISOString() });
    const rk = rankOf(score, max, list.length === answers.length);
    const praise = result.bloom ? 'Bloom!' : PRAISE[Math.min(PRAISE.length - 1, typed.length - MIN_LENGTH)];
    const message = `${praise} +${result.points}${rk.index > before ? `. You reached ${rk.name}` : ''}`;
    const bloomed = result.bloom && typed;
    typed = '';
    draw();
    if (bloomed) party(bloomed, result.points, rk.index > before ? rk.name : null, message);
    else say(message);
    word.classList.remove('is-good');
    void word.offsetWidth;
    word.classList.add('is-good');
  }

  /** A word with all seven letters: confetti from the honeycomb, a wave through it, a banner, a happy buzz. */
  function party(w, gained, reached, message) {
    live.textContent = message;
    buzz([30, 40, 30, 40, 90]);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    play.querySelector('.wb-party')?.remove();
    const canvas = h('canvas', { class: 'wb-party__confetti', 'aria-hidden': 'true' });
    const banner = h(
      'div',
      { class: 'wb-party__banner', 'aria-hidden': 'true' },
      h('span', { class: 'wb-party__title' }, 'Bloom!'),
      h('span', { class: 'wb-party__word' }, nice(w)),
      h('span', { class: 'wb-party__points' }, `+${gained} points${reached ? ` · ${reached}` : ''}`),
    );
    const layer = h('div', { class: 'wb-party' }, canvas, banner);
    play.append(layer);
    if (!still) {
      bloom.classList.remove('is-party');
      void bloom.offsetWidth;
      bloom.classList.add('is-party');
      confetti(canvas, bloom.getBoundingClientRect());
    }
    setTimeout(() => {
      layer.classList.add('is-leaving');
      bloom.classList.remove('is-party');
    }, 2400);
    setTimeout(() => layer.remove(), 2900);
  }

  function say(message) {
    shell.toast(message, { key: 'wb', ms: 1800 });
    live.textContent = message;
  }

  function shake() {
    buzz([15, 60, 15]);
    word.classList.remove('is-shaking');
    void word.offsetWidth;
    word.classList.add('is-shaking');
  }

  async function reveal() {
    if (!answers) return;
    const ok = await shell.confirm({ title: 'Show the solution?', message: 'You see every word of this puzzle, and it is finished: no more words can be added.', confirmLabel: 'Show the solution' });
    if (!ok || !alive) return;
    const r = record();
    store.put('plays', { id: playId(lang, date), game: GAME, lang, date, letters: puzzle.code, found: r?.found ?? [], score: r?.score ?? 0, max: total(answers, puzzle), count: answers.length, revealed: true, updatedAt: new Date().toISOString() });
    typed = '';
    draw();
    openWords();
  }

  function switchLang(id) {
    if (id === lang) return;
    lang = id;
    store.setSetting('bloomLang', id);
    load();
  }

  function openDay(iso) {
    date = iso;
    load();
  }

  // ---- panels ---------------------------------------------------------------

  /** The words found; once the solution is shown, every word, the missed ones marked. Tap a word for its meaning. */
  function openWords() {
    if (document.querySelector('dialog[open]')) return;
    const have = foundSet();
    const all = revealed() && answers ? answers : [...have].sort((a, b) => a.localeCompare(b, 'de'));
    const panel = shell.sheet({
      title: revealed() ? 'All the words' : 'Your words',
      body: h(
        'div',
        { class: 'wb-sheet' },
        h('p', { class: 'pa-muted' }, revealed() ? `You found ${have.size} of ${answers?.length ?? 0}. Words with all seven letters are marked. Tap a word for its meaning.` : have.size ? `${have.size} so far. Words with all seven letters are marked. Tap a word for its meaning.` : 'No words yet.'),
        all.length > 0 &&
          h(
            'ul',
            { class: 'wb-list' },
            all.map((w) =>
              h(
                'li',
                { class: `${isBloom(w, puzzle) ? 'is-bloom' : ''}${have.has(w) ? '' : ' is-missed'}` },
                h(
                  'button',
                  {
                    class: 'wb-list__word',
                    type: 'button',
                    onclick: () => {
                      panel.close();
                      openMeaning(w);
                    },
                  },
                  nice(w),
                  isBloom(w, puzzle) ? h('span', { class: 'wb-list__mark', 'aria-label': ', all seven letters' }, ' ✿') : null,
                ),
              ),
            ),
          ),
      ),
    });
  }

  /** What a word means, from Wiktionary; back to the list from there. */
  function openMeaning(w) {
    const lookup = lang; // the language may change while the answer is on its way
    const body = h('div', { class: 'wb-sheet wb-meaning', 'aria-live': 'polite' });
    const back = h(
      'button',
      {
        class: 'wb-back',
        type: 'button',
        onclick: () => {
          panel.close();
          setTimeout(() => alive && openWords(), 0);
        },
      },
      '‹ All the words',
    );
    const panel = shell.sheet({ title: nice(w), body: h('div', { class: 'wb-sheet' }, back, body) });
    const show = () => {
      mountNodes(body, h('p', { class: 'pa-muted' }, 'Looking it up on Wiktionary…'));
      define(w, lookup).then(
        (entries) => {
          if (!entries.length) {
            mountNodes(
              body,
              h('p', null, 'Wiktionary has no meaning for this word yet.'),
              h('a', { class: 'wb-source', href: `https://${lookup}.wiktionary.org/w/index.php?search=${encodeURIComponent(nice(w))}`, target: '_blank', rel: 'noopener' }, 'Search Wiktionary'),
            );
            return;
          }
          // Written as Wiktionary has it (einspeisen, Straße), when there is one entry.
          const heading = panel.dialog.querySelector('.pa-sheet__title');
          if (heading && entries.length === 1) heading.textContent = entries[0].title;
          mountNodes(
            body,
            entries.map((e) =>
              h(
                'section',
                { class: 'wb-entry' },
                entries.length > 1 && h('h3', { class: 'wb-entry__title' }, e.title),
                e.groups.slice(0, 4).map((g) => [g.kind && h('p', { class: 'wb-entry__kind' }, g.kind), h('ol', { class: 'wb-entry__senses' }, g.senses.slice(0, 6).map((t) => h('li', null, t)))]),
                h('a', { class: 'wb-source', href: e.url, target: '_blank', rel: 'noopener' }, `${e.title} on Wiktionary`),
              ),
            ),
            h('p', { class: 'wb-credit' }, 'Text from Wiktionary, CC BY-SA.'),
          );
        },
        () => mountNodes(body, h('p', null, 'Wiktionary could not be reached. Are you online?'), h('button', { class: 'pa-btn', type: 'button', onclick: show }, 'Try again')),
      );
    };
    show();
  }

  /** How many words there are by first letter and length, and how many are left. */
  function openCounts() {
    if (!answers || document.querySelector('dialog[open]')) return;
    const have = foundSet();
    const { lengths, rows } = counts(answers, have);
    const left = answers.length - have.size;
    const blooms = answers.filter((w) => isBloom(w, puzzle));
    const bloomsLeft = blooms.filter((w) => !have.has(w)).length;
    const sum = (cells, key) => cells.reduce((n, c) => n + c[key], 0);
    const cell = (c) => h('td', { class: c.total === 0 ? 'is-none' : c.left === 0 ? 'is-done' : null, 'aria-label': c.total ? `${c.left} of ${c.total} left` : 'none' }, c.total === 0 ? '' : c.left === 0 ? '✓' : String(c.left));
    shell.sheet({
      title: 'Word counts',
      body: h(
        'div',
        { class: 'wb-sheet' },
        h('p', { class: 'pa-muted' }, `${left} of ${answers.length} words left to find, ${bloomsLeft} of ${blooms.length} with all seven letters. Rows: the first letter; columns: the length. A tick: all found.`),
        h(
          'table',
          { class: 'wb-counts' },
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, ''), lengths.map((n) => h('th', { scope: 'col' }, String(n))), h('th', { scope: 'col' }, 'Σ'))),
          h(
            'tbody',
            null,
            rows.map((r) => h('tr', null, h('th', { scope: 'row' }, r.letter), r.cells.map(cell), cell({ total: sum(r.cells, 'total'), left: sum(r.cells, 'left') }))),
            h(
              'tr',
              { class: 'wb-counts__sum' },
              h('th', { scope: 'row' }, 'Σ'),
              lengths.map((_, i) => cell({ total: sum(rows.map((r) => r.cells[i]), 'total'), left: sum(rows.map((r) => r.cells[i]), 'left') })),
              cell({ total: answers.length, left }),
            ),
          ),
        ),
      ),
    });
  }

  /** Earlier puzzles of this language: open ones can be played on, solved ones looked at. */
  function openArchive() {
    if (document.querySelector('dialog[open]')) return;
    const plays = store.list('plays').filter((p) => p.game === GAME && p.lang === lang && p.letters === puzzleFor(p.date, lang).code);
    const byDate = new Map(plays.map((p) => [p.date, p]));
    const s = stats(plays, today);
    const panel = shell.sheet({
      title: `Earlier puzzles (${LANGS[lang]})`,
      body: h(
        'div',
        { class: 'wb-sheet' },
        h(
          'div',
          { class: 'dw-stats' },
          [
            ['Played', s.played],
            ['Words', s.words],
            ['Genius', s.genius],
            ['Streak', s.streak],
          ].map(([label, value]) => h('div', { class: 'dw-stat' }, h('span', { class: 'dw-stat__value' }, String(value)), h('span', { class: 'dw-stat__label' }, label))),
        ),
        h(
          'ul',
          { class: 'wb-days' },
          daysUpTo(today).map((iso) => {
            const p = byDate.get(iso);
            const status = p?.revealed ? 'Solution shown' : p?.found?.length ? `${rankOf(p.score, p.max, p.found.length === p.count).name}, ${p.found.length} of ${p.count} words` : 'Not started';
            return h(
              'li',
              null,
              h(
                'button',
                {
                  class: `wb-dayrow${iso === date ? ' is-current' : ''}${p?.revealed ? ' is-revealed' : ''}`,
                  type: 'button',
                  onclick: () => {
                    panel.close();
                    openDay(iso);
                  },
                },
                h('span', { class: 'wb-dayrow__date' }, dayLabel(iso, today), h('span', { class: 'wb-dayrow__n' }, ` #${puzzleFor(iso, lang).number}`)),
                h('span', { class: 'wb-dayrow__status' }, status),
              ),
            );
          }),
        ),
      ),
    });
  }

  function onKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'Backspace') {
      erase();
    } else if (event.key === ' ') {
      event.preventDefault();
      shuffle();
    } else if (event.key.length === 1) {
      const letters = clean(event.key);
      if (!letters) return;
      if ([...letters].every((c) => puzzle.letters.has(c))) for (const c of letters) press(c);
      else shake(); // not one of the seven
    }
  }
  window.addEventListener('keydown', onKey);

  return () => {
    alive = false;
    window.removeEventListener('keydown', onKey);
    unsubscribe();
  };
}
