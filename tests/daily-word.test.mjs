import test from 'node:test';
import assert from 'node:assert/strict';

import {
  evaluate,
  isValid,
  letterStates,
  puzzleFor,
  shareText,
  stats,
  statusAfter,
  untilMidnight,
} from '../apps/games/daily-word/logic.js';
import { ANSWERS, VALID } from '../apps/games/daily-word/words.js';

test('word lists: every answer is a valid five-letter word, no repeats', () => {
  assert.ok(ANSWERS.length > 700);
  assert.equal(new Set(ANSWERS).size, ANSWERS.length);
  for (const w of ANSWERS) assert.ok(VALID.has(w) && /^[a-z]{5}$/.test(w), w);
  assert.ok(isValid('tests') && isValid('crane') && !isValid('xxxxx'));
});

test('one puzzle per day, numbered from the first day, repeating after the list ends', () => {
  const list = ['alpha', 'bravo', 'charl'];
  assert.deepEqual(puzzleFor('2026-12-08', list), { number: 1, answer: 'alpha' });
  assert.deepEqual(puzzleFor('2026-12-09', list), { number: 2, answer: 'bravo' });
  assert.deepEqual(puzzleFor('2026-12-11', list), { number: 4, answer: 'alpha' });
  assert.deepEqual(puzzleFor('2027-03-28', list).number, 111); // across the clock change
  assert.equal(puzzleFor('2026-12-07', list).answer, 'charl'); // before day 1 still works
});

test('marks letters, including repeated letters', () => {
  assert.deepEqual(evaluate('crane', 'crane'), ['correct', 'correct', 'correct', 'correct', 'correct']);
  assert.deepEqual(evaluate('nacre', 'crane'), ['present', 'present', 'present', 'present', 'correct']);
  // Two E's guessed, one in the answer: only one is marked.
  assert.deepEqual(evaluate('geese', 'those'), ['absent', 'absent', 'absent', 'correct', 'correct']);
  assert.deepEqual(evaluate('eerie', 'there'), ['present', 'absent', 'present', 'absent', 'correct']);
  assert.deepEqual(evaluate('speed', 'abide'), ['absent', 'absent', 'present', 'absent', 'present']);
});

test('keyboard keeps the best mark of each letter; game status', () => {
  assert.deepEqual(letterStates(['nacre', 'crane'], 'crane'), { n: 'correct', a: 'correct', c: 'correct', r: 'correct', e: 'correct' });
  assert.deepEqual(letterStates(['slate'], 'crane'), { s: 'absent', l: 'absent', a: 'correct', t: 'absent', e: 'correct' });
  assert.equal(statusAfter(['slate'], 'crane'), 'playing');
  assert.equal(statusAfter(['slate', 'crane'], 'crane'), 'won');
  assert.equal(statusAfter(Array(6).fill('slate'), 'crane'), 'lost');
});

test('statistics and streaks', () => {
  const play = (date, status, n = 4) => ({ date, status, guesses: Array(status === 'lost' ? 6 : n).fill('xxxxx') });
  const plays = [
    play('2026-12-01', 'won', 3),
    play('2026-12-02', 'won', 4),
    play('2026-12-03', 'lost'),
    play('2026-12-05', 'won', 2),
    play('2026-12-06', 'won', 4),
    play('2026-12-07', 'won', 5),
    { date: '2026-12-08', status: 'playing', guesses: ['slate'] },
  ];
  const s = stats(plays, '2026-12-08');
  assert.deepEqual(s, { played: 6, won: 5, winRate: 83, current: 3, best: 3, distribution: [0, 1, 1, 2, 1, 0] });
  assert.equal(stats(plays, '2026-12-10').current, 0); // a day was skipped
  assert.deepEqual(stats([], '2026-12-08'), { played: 0, won: 0, winRate: 0, current: 0, best: 0, distribution: [0, 0, 0, 0, 0, 0] });
});

test('share text has squares but no letters; time to the next word', () => {
  assert.equal(shareText(3, ['slate', 'crane'], 'crane', 'won'), 'Daily Word #3 2/6\n\n⬛⬛🟩⬛🟩\n🟩🟩🟩🟩🟩');
  assert.match(shareText(3, Array(6).fill('slate'), 'crane', 'lost'), /^Daily Word #3 X\/6/);
  assert.equal(untilMidnight(new Date(2026, 11, 8, 18, 48)), '5 h 12 min');
  assert.equal(untilMidnight(new Date(2026, 11, 8, 23, 50)), '10 min');
});
