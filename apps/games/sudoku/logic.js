// Sudoku: the rules, the puzzle maker and the statistics. No page code here,
// so all of it is tested in Node (tests/sudoku.test.mjs).
//
// A grid is an array of 81 numbers, row by row; 0 is an empty cell.
// Puzzles are saved as strings of 81 digits ("0" for empty).

export const DIFFICULTIES = [
  { id: 'easy', name: 'Easy', text: 'Plenty of numbers to start with' },
  { id: 'medium', name: 'Medium', text: 'Fewer numbers, still one step at a time' },
  { id: 'hard', name: 'Hard', text: 'Needs pairs and pointing to get through' },
  { id: 'expert', name: 'Expert', text: 'Very few numbers, deep thinking' },
];
export const difficulty = (id) => DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[0];

// How many numbers each level aims to leave, and the hardest step it may need
// (1: singles only, 2: also pairs and pointing, 3: anything).
const TARGET = {
  easy: { clues: 38, level: 1 },
  medium: { clues: 31, level: 1 },
  hard: { clues: 27, level: 2, needs: 2 },
  expert: { clues: 24, level: 3, needs: 3 },
};

export const row = (i) => Math.floor(i / 9);
export const col = (i) => i % 9;
export const box = (i) => Math.floor(row(i) / 3) * 3 + Math.floor(col(i) / 3);

// The 27 units (rows, columns, boxes) and every cell's 20 peers.
export const UNITS = [];
for (let r = 0; r < 9; r += 1) UNITS.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
for (let c = 0; c < 9; c += 1) UNITS.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
for (let b = 0; b < 9; b += 1) UNITS.push(Array.from({ length: 9 }, (_, k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3)));
export const PEERS = Array.from({ length: 81 }, (_, i) => {
  const set = new Set();
  for (const u of UNITS) if (u.includes(i)) for (const j of u) if (j !== i) set.add(j);
  return [...set];
});

const ALL = 0x3fe; // bits 1..9
const bit = (d) => 1 << d;
const bits = (mask) => {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n += 1;
  return n;
};
const lowest = (mask) => 31 - Math.clz32(mask & -mask);

export const toText = (grid) => grid.join('');
export const fromText = (text) => [...text].map(Number);

/** A small seeded random generator (mulberry32). */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** The numbers still allowed in a cell (a bit mask). */
function allowed(grid, i) {
  let used = 0;
  for (const p of PEERS[i]) used |= bit(grid[p]);
  return ALL & ~used;
}

/** Counts the solutions, stopping at `limit`. Fills `out` with the first one found. */
export function countSolutions(start, limit = 2, out = null) {
  const grid = [...start];
  let found = 0;
  const search = () => {
    // The empty cell with the fewest options first.
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let i = 0; i < 81; i += 1) {
      if (grid[i]) continue;
      const mask = allowed(grid, i);
      const n = bits(mask);
      if (n === 0) return false;
      if (n < bestCount) {
        best = i;
        bestMask = mask;
        bestCount = n;
        if (n === 1) break;
      }
    }
    if (best < 0) {
      found += 1;
      if (out && found === 1) out.splice(0, 81, ...grid);
      return found >= limit;
    }
    for (let m = bestMask; m; m &= m - 1) {
      grid[best] = lowest(m);
      if (search()) return true;
    }
    grid[best] = 0;
    return false;
  };
  search();
  return found;
}

/** A full, valid grid. */
export function fullGrid(rng) {
  const grid = new Array(81).fill(0);
  const fill = (i) => {
    if (i === 81) return true;
    const options = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng).filter((d) => allowed(grid, i) & bit(d));
    for (const d of options) {
      grid[i] = d;
      if (fill(i + 1)) return true;
    }
    grid[i] = 0;
    return false;
  };
  fill(0);
  return grid;
}

/**
 * Solves the way a person would, step by step, and says how hard the
 * hardest step was: 1 singles only, 2 also locked candidates and naked pairs,
 * 3 not solvable with those (needs more advanced steps or trying things).
 */
export function grade(start) {
  const grid = [...start];
  const cand = grid.map((v, i) => (v ? 0 : allowed(grid, i)));
  let level = 1;
  const place = (i, d) => {
    grid[i] = d;
    cand[i] = 0;
    for (const p of PEERS[i]) cand[p] &= ~bit(d);
  };
  const singles = () => {
    let any = false;
    for (let progress = true; progress; ) {
      progress = false;
      for (let i = 0; i < 81; i += 1) {
        if (!grid[i] && bits(cand[i]) === 1) {
          place(i, lowest(cand[i]));
          progress = any = true;
        }
      }
      for (const unit of UNITS) {
        for (let d = 1; d <= 9; d += 1) {
          let spot = -1;
          let count = 0;
          for (const i of unit) {
            if (grid[i] === d) {
              count = -1;
              break;
            }
            if (cand[i] & bit(d)) {
              spot = i;
              count += 1;
            }
          }
          if (count === 1) {
            place(spot, d);
            progress = any = true;
          }
        }
      }
    }
    return any;
  };
  const harder = () => {
    let any = false;
    // Locked candidates: a number confined to one line inside a box (or one box inside a line).
    for (const a of UNITS) {
      for (const b of UNITS) {
        if (a === b) continue;
        const shared = a.filter((i) => b.includes(i));
        if (shared.length !== 3) continue;
        for (let d = 1; d <= 9; d += 1) {
          const inA = a.filter((i) => cand[i] & bit(d));
          if (inA.length < 2 || !inA.every((i) => shared.includes(i))) continue;
          for (const i of b) {
            if (!shared.includes(i) && cand[i] & bit(d)) {
              cand[i] &= ~bit(d);
              any = true;
            }
          }
        }
      }
    }
    // Naked pairs.
    for (const unit of UNITS) {
      for (let x = 0; x < 9; x += 1) {
        const m = cand[unit[x]];
        if (bits(m) !== 2) continue;
        for (let y = x + 1; y < 9; y += 1) {
          if (cand[unit[y]] !== m) continue;
          for (const i of unit) {
            if (i !== unit[x] && i !== unit[y] && cand[i] & m) {
              cand[i] &= ~m;
              any = true;
            }
          }
        }
      }
    }
    return any;
  };
  for (;;) {
    singles();
    if (grid.every(Boolean)) return { solved: true, level };
    if (cand.some((m, i) => !grid[i] && !m)) return { solved: false, level: 3 };
    if (!harder()) return { solved: false, level: 3 };
    level = 2;
  }
}

/**
 * A new puzzle of a difficulty: { puzzle, solution, clues } as strings.
 * Always exactly one solution; easy and medium are solvable with singles
 * alone, hard needs pairs or pointing at least once, expert may need more.
 */
export function makePuzzle(level, rng = Math.random) {
  const target = TARGET[level] ?? TARGET.easy;
  let best = null;
  const better = (a, b) => !b || a.level > b.level || (a.level === b.level && a.clues < b.clues);
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const solution = fullGrid(rng);
    const puzzle = [...solution];
    let clues = 81;
    // Cells go in pairs mirrored through the middle, like printed puzzles.
    const order = shuffle(Array.from({ length: 41 }, (_, i) => i), rng);
    for (const i of order) {
      // Enough taken away (and, where it matters, hard enough already).
      if (clues <= target.clues && (!target.needs || grade(puzzle).level >= target.needs)) break;
      const pair = i === 40 ? [40] : [i, 80 - i];
      const kept = pair.map((j) => puzzle[j]);
      for (const j of pair) puzzle[j] = 0;
      let ok = countSolutions(puzzle, 2) === 1;
      if (ok && target.level < 3) {
        const g = grade(puzzle);
        ok = g.solved && g.level <= target.level;
      }
      if (ok) clues -= pair.length;
      else pair.forEach((j, k) => (puzzle[j] = kept[k]));
    }
    const result = { puzzle: toText(puzzle), solution: toText(solution), clues, level: grade(puzzle).level };
    if (result.level >= (target.needs ?? 1) && clues <= target.clues + 3) return result;
    if (better(result, best)) best = result;
  }
  return best;
}

// ---- playing -----------------------------------------------------------------

/** Cells whose number clashes with another in its row, column or box. */
export function conflicts(values) {
  const bad = new Set();
  for (const unit of UNITS) {
    const seen = new Map();
    for (const i of unit) {
      const v = values[i];
      if (!v) continue;
      if (seen.has(v)) {
        bad.add(i);
        bad.add(seen.get(v));
      } else seen.set(v, i);
    }
  }
  return bad;
}

/** How many of each number (1..9) are still to place, counting only right ones. */
export function remaining(values, solution) {
  const left = new Array(10).fill(9);
  left[0] = 0;
  values.forEach((v, i) => {
    if (v && v === solution[i]) left[v] -= 1;
  });
  return left;
}

export const isSolved = (values, solution) => values.every((v, i) => v === solution[i]);

/** Removes a number from the notes of a cell's peers (after placing it). */
export function clearNotes(notes, i, value) {
  const next = [...notes];
  for (const p of PEERS[i]) next[p] &= ~bit(value);
  next[i] = 0;
  return next;
}

export const toggleNote = (mask, value) => mask ^ bit(value);
export const hasNote = (mask, value) => Boolean(mask & bit(value));

/** "4:07", or "1:02:09" past an hour. */
export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

// ---- statistics ----------------------------------------------------------------

const emptyLevel = () => ({ started: 0, solved: 0, best: null, total: 0, perfect: 0, mistakes: 0, hints: 0 });

export function emptyStats() {
  return { levels: Object.fromEntries(DIFFICULTIES.map((d) => [d.id, emptyLevel()])), days: { last: null, current: 0, best: 0 }, history: [] };
}

/** Stats from storage, repaired: unknown fields dropped, numbers checked. */
export function normalizeStats(raw) {
  const s = emptyStats();
  if (!raw || typeof raw !== 'object') return s;
  const n = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.round(Number(v)) : 0);
  for (const d of DIFFICULTIES) {
    const l = raw.levels?.[d.id];
    if (!l) continue;
    s.levels[d.id] = { started: n(l.started), solved: n(l.solved), best: Number(l.best) > 0 ? n(l.best) : null, total: n(l.total), perfect: n(l.perfect), mistakes: n(l.mistakes), hints: n(l.hints) };
  }
  const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  s.days = { last: day(raw.days?.last), current: n(raw.days?.current), best: n(raw.days?.best) };
  if (Array.isArray(raw.history)) s.history = raw.history.filter((g) => g && DIFFICULTIES.some((d) => d.id === g.level) && Number(g.seconds) > 0).slice(-HISTORY);
  return s;
}

const HISTORY = 50;

/** A new game was started (counts towards the share of games finished). */
export function recordStart(stats, level) {
  const s = normalizeStats(stats);
  s.levels[level].started += 1;
  return s;
}

function dayBefore(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * A solved game: { level, seconds, mistakes, hints, date (YYYY-MM-DD) }.
 * Returns { stats, best (a new best time), firstToday }.
 */
export function recordSolve(stats, game) {
  const s = normalizeStats(stats);
  const l = s.levels[game.level];
  const best = l.best == null || game.seconds < l.best;
  l.solved += 1;
  l.total += Math.round(game.seconds);
  l.mistakes += game.mistakes;
  l.hints += game.hints;
  if (!game.mistakes && !game.hints) l.perfect += 1;
  if (best) l.best = Math.round(game.seconds);
  // Days in a row with at least one solved puzzle.
  const firstToday = s.days.last !== game.date;
  if (firstToday) {
    s.days.current = s.days.last === dayBefore(game.date) ? s.days.current + 1 : 1;
    s.days.last = game.date;
    s.days.best = Math.max(s.days.best, s.days.current);
  }
  s.history = [...s.history, { level: game.level, seconds: Math.round(game.seconds), mistakes: game.mistakes, hints: game.hints, date: game.date }].slice(-HISTORY);
  return { stats: s, best, firstToday };
}

/** The numbers for the statistics screen, for one difficulty or all ("all"). */
export function summarize(stats, level, today) {
  const s = normalizeStats(stats);
  const levels = level === 'all' ? Object.values(s.levels) : [s.levels[level]];
  const sum = (k) => levels.reduce((a, l) => a + l[k], 0);
  const solved = sum('solved');
  const started = sum('started');
  const bests = levels.map((l) => l.best).filter((b) => b != null);
  const recent = s.history.filter((g) => level === 'all' || g.level === level).slice(-10);
  // The streak only counts if the last solved day is today or yesterday.
  const alive = s.days.last === today || (today && s.days.last === dayBefore(today));
  return {
    solved,
    started,
    finishedRate: started ? Math.round((Math.min(solved, started) / started) * 100) : 0,
    best: bests.length ? Math.min(...bests) : null,
    average: solved ? Math.round(sum('total') / solved) : null,
    recentAverage: recent.length ? Math.round(recent.reduce((a, g) => a + g.seconds, 0) / recent.length) : null,
    perfect: sum('perfect'),
    mistakesPerGame: solved ? Math.round((sum('mistakes') / solved) * 10) / 10 : 0,
    hintsPerGame: solved ? Math.round((sum('hints') / solved) * 10) / 10 : 0,
    totalTime: sum('total'),
    dayStreak: alive ? s.days.current : 0,
    bestDayStreak: s.days.best,
    recent: recent.map((g) => g.seconds),
  };
}
