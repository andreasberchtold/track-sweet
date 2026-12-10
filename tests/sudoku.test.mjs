import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DIFFICULTIES,
  PEERS,
  UNITS,
  clearNotes,
  clock,
  conflicts,
  countSolutions,
  fromText,
  fullGrid,
  grade,
  hasNote,
  isSolved,
  makePuzzle,
  normalizeStats,
  recordSolve,
  recordStart,
  remaining,
  seeded,
  summarize,
  toggleNote,
} from '../apps/games/sudoku/logic.js';

const valid = (grid) => UNITS.every((u) => new Set(u.map((i) => grid[i])).size === 9 && u.every((i) => grid[i] >= 1 && grid[i] <= 9));

test('the board: 27 units, 20 peers per square', () => {
  assert.equal(UNITS.length, 27);
  assert.ok(PEERS.every((p) => p.length === 20));
  assert.ok(PEERS[0].includes(10) && !PEERS[0].includes(30));
});

test('a full grid is a valid solution', () => {
  const rng = seeded(1);
  for (let k = 0; k < 5; k += 1) assert.ok(valid(fullGrid(rng)));
});

test('every difficulty: exactly one solution, the right number of clues and the right kind of steps', () => {
  const clues = { easy: [36, 41], medium: [29, 34], hard: [22, 31], expert: [20, 28] };
  for (const { id } of DIFFICULTIES) {
    for (let k = 0; k < 4; k += 1) {
      const p = makePuzzle(id, seeded(k * 31 + id.length));
      const puzzle = fromText(p.puzzle);
      const solution = fromText(p.solution);
      assert.ok(valid(solution));
      assert.ok(puzzle.every((v, i) => !v || v === solution[i]), 'the clues belong to the solution');
      const out = [];
      assert.equal(countSolutions(puzzle, 2, out), 1, `${id}: one solution`);
      assert.deepEqual(out, solution);
      const n = puzzle.filter(Boolean).length;
      assert.ok(n >= clues[id][0] && n <= clues[id][1], `${id}: ${n} clues`);
      const g = grade(puzzle);
      if (id === 'easy' || id === 'medium') assert.deepEqual(g, { solved: true, level: 1 });
      if (id === 'hard') assert.equal(g.level, 2, 'hard needs more than singles');
      if (id === 'expert') assert.ok(g.level >= 2);
    }
  }
});

test('playing: clashes, numbers left, notes, solved', () => {
  const solution = fullGrid(seeded(7));
  const values = [...solution];
  values[0] = 0;
  values[1] = 0;
  assert.equal(isSolved(values, solution), false);
  const left = remaining(values, solution);
  assert.equal(left[solution[0]], 1);
  values[0] = solution[1]; // the same number twice in the row
  assert.ok(conflicts(values).has(0));
  values[0] = solution[0];
  values[1] = solution[1];
  assert.ok(isSolved(values, solution));
  assert.equal(conflicts(values).size, 0);
  let notes = new Array(81).fill(0);
  notes[1] = toggleNote(toggleNote(0, 4), 7);
  notes[80] = toggleNote(0, 4);
  assert.ok(hasNote(notes[1], 4) && hasNote(notes[1], 7) && !hasNote(notes[1], 5));
  notes = clearNotes(notes, 0, 4); // 4 placed in the first square: gone from its peers only
  assert.ok(!hasNote(notes[1], 4) && hasNote(notes[1], 7) && hasNote(notes[80], 4));
  assert.equal(toggleNote(toggleNote(0, 3), 3), 0);
});

test('statistics: best and average times, perfect games, days in a row', () => {
  let s = recordStart(null, 'easy');
  s = recordStart(s, 'easy');
  s = recordStart(s, 'hard');
  let r = recordSolve(s, { level: 'easy', seconds: 300, mistakes: 1, hints: 0, date: '2026-12-08' });
  assert.equal(r.best, true);
  r = recordSolve(r.stats, { level: 'easy', seconds: 240, mistakes: 0, hints: 0, date: '2026-12-09' });
  assert.equal(r.best, true);
  r = recordSolve(r.stats, { level: 'easy', seconds: 400, mistakes: 0, hints: 2, date: '2026-12-09' });
  assert.equal(r.best, false);
  assert.equal(r.firstToday, false);
  const easy = summarize(r.stats, 'easy', '2026-12-10');
  assert.equal(easy.solved, 3);
  assert.equal(easy.started, 2);
  assert.equal(easy.finishedRate, 100);
  assert.equal(easy.best, 240);
  assert.equal(easy.average, 313);
  assert.equal(easy.perfect, 1);
  assert.equal(easy.mistakesPerGame, 0.3);
  assert.equal(easy.dayStreak, 2); // yesterday counts
  assert.deepEqual(easy.recent, [300, 240, 400]);
  assert.equal(summarize(r.stats, 'easy', '2026-12-12').dayStreak, 0); // a day missed
  assert.equal(summarize(r.stats, 'all', '2026-12-10').started, 3);
  assert.equal(summarize(r.stats, 'hard', '2026-12-10').best, null);
  // A gap starts the run of days again; the best run is kept.
  r = recordSolve(r.stats, { level: 'hard', seconds: 900, mistakes: 0, hints: 0, date: '2026-12-15' });
  assert.deepEqual(r.stats.days, { last: '2026-12-15', current: 1, best: 2 });
  // Loading repairs nonsense.
  const n = normalizeStats({ levels: { easy: { solved: 'x', best: -3 }, bogus: {} }, history: [{ level: 'nope', seconds: 3 }, null] });
  assert.equal(n.levels.easy.solved, 0);
  assert.equal(n.levels.easy.best, null);
  assert.equal(n.history.length, 0);
  assert.equal(n.levels.bogus, undefined);
});

test('clock', () => {
  assert.equal(clock(0), '0:00');
  assert.equal(clock(247.6), '4:07');
  assert.equal(clock(3725), '1:02:05');
});
