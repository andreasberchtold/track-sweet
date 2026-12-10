// Sudoku: the screen. Rules, the puzzle maker and the statistics are in
// logic.js.
//
// The game in progress is saved as you play (collection "plays", id
// "sudoku-game"), so it can be continued later or on another device; the
// statistics are one entry ("sudoku-stats").

import { h, icon, mount as mountNodes } from '../../../core/dom.js';
import {
  DIFFICULTIES,
  PEERS,
  box,
  clearNotes,
  clock,
  col,
  conflicts,
  difficulty,
  fromText,
  hasNote,
  isSolved,
  makePuzzle,
  normalizeStats,
  recordSolve,
  recordStart,
  remaining,
  row,
  summarize,
  toText,
  toggleNote,
} from './logic.js';

const GAME = 'sudoku';
const GAME_ID = 'sudoku-game';
const STATS_ID = 'sudoku-stats';

const ICONS = {
  chart: 'M4 20V11M10 20V5M16 20v-6M21 20H3',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  erase: 'M20 20H8.5L4 15.5a1.4 1.4 0 0 1 0-2L13.5 4a1.4 1.4 0 0 1 2 0L20 8.5a1.4 1.4 0 0 1 0 2L11 19.5M9 10l5 5',
  notes: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
  hint: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V17h6v-.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2Z',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4l13 8-13 8Z',
};

const gameOf = (store) => {
  const g = store.get('plays', GAME_ID);
  return g && !g.done && /^[0-9]{81}$/.test(g.puzzle ?? '') && /^[1-9]{81}$/.test(g.solution ?? '') ? g : null;
};
let leftAt = 0; // when the game screen was last closed in this visit
const statsOf = (store) => normalizeStats(store.get('plays', STATS_ID));

export function summary({ store, today }) {
  const g = gameOf(store);
  if (g) return `${difficulty(g.level).name} in progress, ${clock(g.seconds ?? 0)}`;
  const s = summarize(statsOf(store), 'all', today);
  if (!s.solved) return 'Not played yet';
  const streak = s.dayStreak > 1 ? `, ${s.dayStreak} days in a row` : '';
  return `${s.solved} solved${streak}`;
}

export function mount({ root, store, shell, today }) {
  let game = null; // { level, givens, solution, values, notes, mistakes, hints, seconds }
  let selected = -1;
  let noteMode = false;
  let paused = false;
  let history = [];
  let alive = true;
  let lastTick = 0;
  let saveTimer = 0;
  let solvedAt = null; // the moment the last cell went in: no more input
  let shownInfo = ''; // what the info row shows, so it is only redrawn when it changes
  /** Number help (a setting): how many of each number are left, and the same number lit up on the board. */
  const help = () => store.setting('sudokuHelp', true) !== false;

  const info = h('div', { class: 'sd-info' });
  const board = h('div', { class: 'sd-board', role: 'grid', 'aria-label': 'Sudoku board' });
  const tools = h('div', { class: 'sd-tools' });
  const pad = h('div', { class: 'sd-pad', role: 'group', 'aria-label': 'Numbers' });
  const live = h('p', { class: 'dw-sr', 'aria-live': 'polite' });
  const cells = [];
  for (let i = 0; i < 81; i += 1) {
    // Grid tracks: 3 cells, a box line, 3 cells, a box line, 3 cells.
    const cell = h('button', {
      class: 'sd-cell',
      type: 'button',
      role: 'gridcell',
      style: { gridRow: String(row(i) + 1 + Math.floor(row(i) / 3)), gridColumn: String(col(i) + 1 + Math.floor(col(i) / 3)) },
      onclick: () => select(i),
    });
    cells.push(cell);
  }
  const lines = [4, 8].flatMap((n) => [h('span', { class: 'sd-line sd-line--v', style: { gridColumn: String(n) } }), h('span', { class: 'sd-line sd-line--h', style: { gridRow: String(n) } })]);
  mountNodes(board, cells, lines);
  const pauseCover = h('button', { class: 'sd-paused', type: 'button', onclick: () => resume() }, h('span', null, 'Paused'), h('span', { class: 'sd-paused__hint' }, 'Tap to continue'));
  const play = h('div', { class: 'sd-play' }, info, h('div', { class: 'sd-boardwrap' }, board, pauseCover), h('div', { class: 'sd-controls' }, tools, pad));
  const home = h('div', { class: 'sd-home' });
  const screen = h('div', { class: 'sd' }, play, home, live);
  mountNodes(root, screen);

  const saved = gameOf(store);
  if (saved) {
    game = {
      level: saved.level,
      givens: fromText(saved.puzzle),
      solution: fromText(saved.solution),
      values: fromText(saved.values ?? saved.puzzle),
      notes: Array.from({ length: 81 }, (_, i) => Number(saved.notes?.[i]) || 0),
      mistakes: Number(saved.mistakes) || 0,
      hints: Number(saved.hints) || 0,
      seconds: Number(saved.seconds) || 0,
      startedAt: saved.startedAt,
    };
    // Coming back to a puzzle later: the clock waits for the first tap (not when the
    // screen was just redrawn, for example after a setting changed).
    paused = !(leftAt && performance.now() - leftAt < 20000);
    showPlay();
  } else showHome();

  // ---- the clock -------------------------------------------------------------

  const ticking = () => game && !paused && !solvedAt && document.visibilityState === 'visible' && !document.querySelector('dialog[open]');
  let raf = requestAnimationFrame(function frame(now) {
    if (!alive) return;
    if (ticking()) {
      if (lastTick) game.seconds += Math.min(1, (now - lastTick) / 1000);
      drawInfo();
    }
    lastTick = now;
    raf = requestAnimationFrame(frame);
  });
  const onVisibility = () => {
    if (document.visibilityState !== 'visible' && game && !solvedAt) {
      paused = true;
      save();
      draw();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  // ---- screens -----------------------------------------------------------------

  /** Choosing a difficulty: where a new player starts, and after a solved puzzle. */
  function showHome() {
    play.hidden = true;
    home.hidden = false;
    const stats = statsOf(store);
    mountNodes(
      home,
      h('h2', { class: 'sd-home__title' }, 'New puzzle'),
      h(
        'div',
        { class: 'sd-levels' },
        DIFFICULTIES.map((d) => {
          const s = summarize(stats, d.id, today);
          const line = s.solved ? `${s.solved} solved, best ${clock(s.best)}` : 'Not solved yet';
          return h(
            'button',
            { class: `sd-level sd-level--${d.id}`, type: 'button', onclick: () => start(d.id) },
            meter(d.id),
            h('span', { class: 'sd-level__name' }, d.name),
            h('span', { class: 'sd-level__text' }, d.text),
            h('span', { class: 'sd-level__stat' }, line),
          );
        }),
      ),
      h('button', { class: 'pa-btn sd-home__stats', type: 'button', onclick: () => openStats() }, icon(ICONS.chart, 18), 'Statistics'),
    );
  }

  /** Four little bars, as many lit as the difficulty is high. */
  function meter(id) {
    const n = DIFFICULTIES.findIndex((d) => d.id === id) + 1;
    return h('span', { class: 'sd-meter', 'aria-hidden': 'true' }, [1, 2, 3, 4].map((k) => h('span', { class: k <= n ? 'is-on' : '' })));
  }

  function showPlay() {
    home.hidden = true;
    play.hidden = false;
    draw();
  }

  function start(level) {
    const made = makePuzzle(level);
    const givens = fromText(made.puzzle);
    game = { level, givens, solution: fromText(made.solution), values: [...givens], notes: new Array(81).fill(0), mistakes: 0, hints: 0, seconds: 0, startedAt: new Date().toISOString() };
    selected = -1;
    noteMode = false;
    paused = false;
    solvedAt = null;
    history = [];
    lastTick = 0;
    store.put('plays', { id: STATS_ID, game: GAME, ...recordStart(statsOf(store), level) });
    save();
    showPlay();
    live.textContent = `New ${difficulty(level).name} puzzle`;
  }

  function save() {
    if (!game) return;
    clearTimeout(saveTimer);
    store.put('plays', {
      id: GAME_ID,
      game: GAME,
      level: game.level,
      puzzle: toText(game.givens),
      solution: toText(game.solution),
      values: toText(game.values),
      notes: game.notes,
      mistakes: game.mistakes,
      hints: game.hints,
      seconds: Math.round(game.seconds),
      startedAt: game.startedAt,
      done: Boolean(solvedAt),
    });
  }
  // The clock is saved now and then while playing.
  const autosave = setInterval(() => ticking() && save(), 10000);

  // ---- drawing -----------------------------------------------------------------

  function draw() {
    if (!game) return;
    drawInfo();
    drawBoard();
    drawTools();
    drawPad();
    pauseCover.hidden = !paused;
    board.classList.toggle('is-paused', paused);
  }

  function drawInfo() {
    const key = `${game.level}|${Math.floor(game.seconds)}|${game.mistakes}|${paused}`;
    if (key === shownInfo) return;
    shownInfo = key;
    mountNodes(
      info,
      h('button', { class: 'sd-chip sd-chip--level', type: 'button', onclick: () => openNew(), 'aria-label': `${difficulty(game.level).name}. New puzzle` }, difficulty(game.level).name, h('span', { class: 'sd-chip__more', 'aria-hidden': 'true' }, '▾')),
      h('span', { class: `sd-mistakes${game.mistakes ? ' has-some' : ''}` }, game.mistakes === 1 ? '1 mistake' : `${game.mistakes} mistakes`),
      h(
        'button',
        { class: 'sd-chip sd-clock', type: 'button', onclick: () => (paused ? resume() : pause()), 'aria-label': paused ? `Paused at ${clock(game.seconds)}. Continue` : `${clock(game.seconds)}. Pause` },
        icon(paused ? ICONS.play : ICONS.pause, 14, { filled: paused }),
        clock(game.seconds),
      ),
      h('button', { class: 'pa-icon-btn sd-statsbtn', type: 'button', 'aria-label': 'Statistics', onclick: () => openStats() }, icon(ICONS.chart)),
    );
  }

  function drawBoard() {
    const bad = conflicts(game.values);
    const focus = selected >= 0 && help() ? game.values[selected] : 0;
    const left = remaining(game.values, game.solution);
    for (let i = 0; i < 81; i += 1) {
      const v = game.values[i];
      const given = Boolean(game.givens[i]);
      const wrong = v && !given && v !== game.solution[i];
      const peer = selected >= 0 && i !== selected && (row(i) === row(selected) || col(i) === col(selected) || box(i) === box(selected));
      const same = focus && v === focus && i !== selected;
      const cell = cells[i];
      cell.className = [
        'sd-cell',
        given && 'is-given',
        v && !given && 'is-entered',
        wrong && 'is-wrong',
        bad.has(i) && !wrong && v && 'is-clash',
        i === selected && 'is-selected',
        peer && 'is-peer',
        same && 'is-same',
        v && left[v] === 0 && 'is-complete',
      ]
        .filter(Boolean)
        .join(' ');
      if (v) {
        cell.textContent = String(v);
      } else if (game.notes[i]) {
        const marks = [];
        for (let d = 1; d <= 9; d += 1) marks.push(h('span', { class: `sd-note${focus === d && hasNote(game.notes[i], d) ? ' is-focus' : ''}` }, hasNote(game.notes[i], d) ? String(d) : ''));
        mountNodes(cell, h('span', { class: 'sd-notes' }, marks));
      } else cell.textContent = '';
      const where = `Row ${row(i) + 1}, column ${col(i) + 1}`;
      const notes = !v && game.notes[i] ? `, notes ${[1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => hasNote(game.notes[i], d)).join(' ')}` : '';
      cell.setAttribute('aria-label', `${where}: ${v ? `${v}${given ? '' : wrong ? ', wrong' : ''}` : 'empty'}${notes}`);
      cell.setAttribute('aria-selected', String(i === selected));
    }
  }

  function drawTools() {
    const tool = (name, path, onclick, extra = {}) => h('button', { class: 'sd-tool', type: 'button', onclick, ...extra }, icon(path, 22), h('span', null, name));
    mountNodes(
      tools,
      tool('Undo', ICONS.undo, undo, { disabled: !history.length || paused }),
      tool('Erase', ICONS.erase, erase, { disabled: paused }),
      tool(noteMode ? 'Notes on' : 'Notes', ICONS.notes, () => ((noteMode = !noteMode), drawTools(), drawPad()), { 'aria-pressed': String(noteMode), class: `sd-tool${noteMode ? ' is-on' : ''}`, disabled: paused }),
      tool('Hint', ICONS.hint, hint, { disabled: paused }),
    );
  }

  function drawPad() {
    const left = remaining(game.values, game.solution);
    if (!help()) left.fill(-1); // plain pad: no counts, nothing greyed out
    mountNodes(
      pad,
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) =>
        h(
          'button',
          {
            class: `sd-key${left[d] === 0 ? ' is-done' : ''}${noteMode ? ' is-notes' : ''}`,
            type: 'button',
            disabled: left[d] === 0 || paused,
            'aria-label': left[d] === 0 ? `${d}, all placed` : help() ? `${d}, ${left[d]} left` : String(d),
            onclick: () => enter(d),
          },
          h('span', { class: 'sd-key__n' }, String(d)),
          help() && left[d] > 0 && h('span', { class: 'sd-key__left', 'aria-hidden': 'true' }, String(left[d])),
        ),
      ),
    );
  }

  // ---- playing -----------------------------------------------------------------

  function select(i) {
    if (!game || solvedAt) return;
    if (paused) return resume();
    selected = i;
    drawBoard();
  }

  /** Keeps the board as it was, for Undo. */
  function remember() {
    history.push({ values: [...game.values], notes: [...game.notes], selected });
    if (history.length > 300) history.shift();
  }

  function enter(d) {
    if (!game || paused || solvedAt) return;
    if (selected < 0 || game.givens[selected]) {
      // No empty cell chosen: show where this number already is.
      live.textContent = 'Choose an empty square first';
      if (help()) flashSame(d);
      return;
    }
    const i = selected;
    if (noteMode) {
      if (game.values[i]) return;
      remember();
      game.notes[i] = toggleNote(game.notes[i], d);
    } else {
      if (game.values[i] === d) return;
      remember();
      game.values[i] = d;
      if (d === game.solution[i]) {
        game.notes = clearNotes(game.notes, i, d);
        live.textContent = `${d} placed`;
      } else {
        game.mistakes += 1;
        live.textContent = `${d} does not fit here`;
      }
    }
    afterMove();
    if (game.values[i] && game.values[i] !== game.solution[i]) cells[i].classList.add('is-shaking'); // drawn fresh above, so it plays again
  }

  function flashSame(d) {
    for (let i = 0; i < 81; i += 1) cells[i].classList.toggle('is-same', game.values[i] === d);
  }

  function erase() {
    if (!game || paused || solvedAt || selected < 0 || game.givens[selected]) return;
    if (!game.values[selected] && !game.notes[selected]) return;
    remember();
    game.values[selected] = 0;
    game.notes[selected] = 0;
    afterMove();
  }

  function undo() {
    if (!game || paused || solvedAt || !history.length) return;
    const last = history.pop();
    game.values = last.values;
    game.notes = last.notes;
    selected = last.selected;
    afterMove();
  }

  /** Fills one square: the chosen one if it is empty or wrong, else the one with the fewest options. */
  function hint() {
    if (!game || paused || solvedAt) return;
    let i = selected >= 0 && game.values[selected] !== game.solution[selected] ? selected : -1;
    if (i < 0) {
      let fewest = 10;
      for (let j = 0; j < 81; j += 1) {
        if (game.values[j] === game.solution[j]) continue;
        const used = new Set(PEERS[j].map((p) => (game.values[p] === game.solution[p] ? game.values[p] : 0)));
        const options = 9 - [...used].filter(Boolean).length;
        if (options < fewest) {
          fewest = options;
          i = j;
        }
      }
    }
    if (i < 0) return;
    remember();
    game.values[i] = game.solution[i];
    game.notes = clearNotes(game.notes, i, game.solution[i]);
    game.hints += 1;
    selected = i;
    live.textContent = `Hint: ${game.solution[i]} in row ${row(i) + 1}, column ${col(i) + 1}`;
    afterMove();
    cells[i].classList.add('is-hinted');
  }

  function afterMove() {
    draw();
    if (isSolved(game.values, game.solution)) finish();
    else save();
  }

  function pause() {
    if (!game || solvedAt) return;
    paused = true;
    save();
    draw();
  }

  function resume() {
    paused = false;
    lastTick = 0;
    draw();
  }

  function finish() {
    solvedAt = Date.now();
    selected = -1;
    const result = { level: game.level, seconds: Math.max(1, Math.round(game.seconds)), mistakes: game.mistakes, hints: game.hints, date: today };
    const before = statsOf(store);
    const { stats, best } = recordSolve(before, result);
    const hadBest = before.levels[game.level].best != null;
    store.put('plays', { id: STATS_ID, game: GAME, ...stats });
    save(); // marked done
    draw();
    board.classList.add('is-won');
    cells.forEach((c, i) => c.style.setProperty('--d', `${(row(i) + col(i)) * 0.035}s`));
    live.textContent = `Solved in ${clock(result.seconds)}`;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => alive && solvedSheet(result, best && hadBest, stats), reduce ? 0 : 1100);
  }

  function solvedSheet(result, newBest, stats) {
    const s = summarize(stats, result.level, today);
    const name = difficulty(result.level).name;
    const clean = !result.mistakes && !result.hints;
    const dialog = shell.sheet({
      title: 'Solved!',
      body: h(
        'div',
        { class: 'sd-solved' },
        h('p', { class: 'sd-solved__time' }, clock(result.seconds)),
        h('p', { class: 'sd-solved__line' }, newBest ? `New best time for ${name}!` : `${name}, best ${clock(s.best)}`),
        h(
          'div',
          { class: 'sd-tiles' },
          tile('Mistakes', String(result.mistakes)),
          tile('Hints', String(result.hints)),
          tile(`${name} solved`, String(s.solved)),
          tile('Days in a row', String(s.dayStreak)),
        ),
        clean && h('p', { class: 'sd-solved__clean' }, 'No mistakes, no hints: a perfect game.'),
        h(
          'div',
          { class: 'pa-row sd-solved__buttons' },
          h('button', { class: 'pa-btn', type: 'button', onclick: () => (dialog.close(), finishToHome()) }, 'Other difficulty'),
          h('button', { class: 'pa-btn pa-btn--primary', type: 'button', onclick: () => (dialog.close(), start(result.level)) }, `New ${name} puzzle`),
        ),
      ),
      onClose: () => {
        if (alive && solvedAt && game) finishToHome();
      },
    });
  }

  function finishToHome() {
    if (!solvedAt) return;
    game = null;
    solvedAt = null;
    board.classList.remove('is-won');
    showHome();
  }

  /** New puzzle while one is open: choose a difficulty, or keep playing. */
  function openNew() {
    if (document.querySelector('dialog[open]')) return;
    const dialog = shell.sheet({
      title: 'New puzzle',
      body: h(
        'div',
        { class: 'sd-newsheet' },
        h('p', { class: 'pa-muted' }, 'The puzzle you are on will count as not finished.'),
        h(
          'div',
          { class: 'sd-levels sd-levels--sheet' },
          DIFFICULTIES.map((d) =>
            h(
              'button',
              { class: `sd-level sd-level--${d.id}`, type: 'button', onclick: () => (dialog.close(), start(d.id)) },
              meter(d.id),
              h('span', { class: 'sd-level__name' }, d.name),
              h('span', { class: 'sd-level__text' }, d.text),
            ),
          ),
        ),
        h('button', { class: 'pa-btn', type: 'button', onclick: () => dialog.close() }, 'Keep playing'),
      ),
    });
  }

  // ---- statistics ----------------------------------------------------------------

  function tile(label, value) {
    return h('div', { class: 'sd-tile' }, h('span', { class: 'sd-tile__value' }, value), h('span', { class: 'sd-tile__label' }, label));
  }

  function openStats(level = game?.level ?? 'all') {
    if (document.querySelector('dialog[open]')) return;
    const body = h('div', { class: 'sd-statsheet' });
    const show = (which) => {
      const s = summarize(statsOf(store), which, today);
      const options = [{ id: 'all', name: 'All' }, ...DIFFICULTIES];
      const most = Math.max(1, ...s.recent);
      mountNodes(
        body,
        h(
          'div',
          { class: 'pa-seg sd-seg', role: 'group', 'aria-label': 'Difficulty' },
          options.map((o) => h('button', { class: 'pa-seg__option', type: 'button', 'aria-pressed': String(o.id === which), onclick: () => show(o.id) }, o.name)),
        ),
        h(
          'div',
          { class: 'sd-tiles' },
          tile('Solved', String(s.solved)),
          tile('Finished', s.started ? `${s.finishedRate}%` : '–'),
          tile('Best time', s.best != null ? clock(s.best) : '–'),
          tile('Average', s.average != null ? clock(s.average) : '–'),
          tile('Last 10', s.recentAverage != null ? clock(s.recentAverage) : '–'),
          tile('Perfect', String(s.perfect)),
          tile('Mistakes per game', String(s.mistakesPerGame)),
          tile('Hints per game', String(s.hintsPerGame)),
          tile('Days in a row', String(s.dayStreak)),
          tile('Most days in a row', String(s.bestDayStreak)),
          tile('Time played', s.totalTime >= 3600 ? `${Math.floor(s.totalTime / 3600)} h ${Math.floor((s.totalTime % 3600) / 60)} min` : `${Math.floor(s.totalTime / 60)} min`),
          tile('Started', String(s.started)),
        ),
        s.recent.length > 1 &&
          h(
            'div',
            { class: 'sd-recent' },
            h('h3', { class: 'sd-recent__head' }, 'Last games (time)'),
            h(
              'div',
              { class: 'sd-recent__bars', role: 'img', 'aria-label': `Times of the last ${s.recent.length} games: ${s.recent.map(clock).join(', ')}` },
              s.recent.map((t) => h('span', { class: `sd-recent__bar${t === s.best ? ' is-best' : ''}`, style: { height: `${Math.max(8, (t / most) * 100)}%` }, title: clock(t) })),
            ),
          ),
        h('p', { class: 'pa-muted sd-statsheet__note' }, 'Finished counts the puzzles you solved out of those you started. Perfect: no mistakes and no hints.'),
      );
    };
    show(level);
    shell.sheet({ title: 'Statistics', body });
  }

  // ---- keyboard ------------------------------------------------------------------

  function onKey(event) {
    if (!game || event.altKey) return;
    if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
    if (play.hidden) return;
    const k = event.key;
    if ((event.ctrlKey || event.metaKey) && k.toLowerCase() === 'z') {
      event.preventDefault();
      undo();
      return;
    }
    if (event.ctrlKey || event.metaKey) return;
    if (/^[1-9]$/.test(k)) enter(Number(k));
    else if (k === 'Backspace' || k === 'Delete' || k === '0') erase();
    else if (k === 'n' || k === 'N') ((noteMode = !noteMode), drawTools(), drawPad());
    else if (k === ' ') {
      event.preventDefault();
      paused ? resume() : pause();
    } else if (k.startsWith('Arrow')) {
      event.preventDefault();
      if (paused) return;
      const at = selected < 0 ? 40 : selected;
      const r = row(at) + (k === 'ArrowDown') - (k === 'ArrowUp');
      const c = col(at) + (k === 'ArrowRight') - (k === 'ArrowLeft');
      selected = ((r + 9) % 9) * 9 + ((c + 9) % 9);
      drawBoard();
      cells[selected].focus(); // the focus ring follows the selection
    } else return;
  }
  window.addEventListener('keydown', onKey);

  return () => {
    alive = false;
    leftAt = performance.now();
    if (game && !solvedAt) save();
    cancelAnimationFrame(raf);
    clearInterval(autosave);
    clearTimeout(saveTimer);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('keydown', onKey);
  };
}
