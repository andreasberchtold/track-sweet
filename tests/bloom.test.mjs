import test from 'node:test';
import assert from 'node:assert/strict';

import * as B from '../apps/games/bloom/logic.js';
import { WORDS as DE } from '../apps/games/bloom/words-de.js';
import { WORDS as EN } from '../apps/games/bloom/words-en.js';

const LISTS = { de: DE.split(' '), en: EN.split(' ') };

test('word bloom: one puzzle per day and language, the same everywhere', () => {
  const a = B.puzzleFor('2026-12-10', 'de');
  assert.equal(a.number, 10);
  assert.equal(B.puzzleFor('2026-12-01', 'en').number, 1);
  assert.deepEqual(B.puzzleFor('2026-12-10', 'de'), a);
  assert.equal(a.outer.length, 5);
  assert.equal(a.letters.size, 6);
  assert.ok(a.letters.has(a.centre));
  const b = B.puzzleFor('2026-12-10', 'en');
  assert.notDeepEqual([b.centre, ...b.outer], [a.centre, ...a.outer]);
  assert.deepEqual(B.daysUpTo('2026-12-03'), ['2026-12-03', '2026-12-02', '2026-12-01']);
  assert.equal(B.addDays('2026-12-31', 1), '2027-01-01');
});

test('word bloom: the word lists hold only playable dictionary words', () => {
  for (const [lang, words] of Object.entries(LISTS)) {
    assert.ok(words.length > 10000, lang);
    for (const w of words) {
      assert.ok(w.length >= 4 && new Set(w).size <= 6 && /^[A-ZÄÖÜ]+$/.test(w), `${lang}: ${w}`);
    }
    assert.equal(new Set(words).size, words.length, `${lang}: no doubles`);
  }
  assert.ok(!LISTS.en.some((w) => /[ÄÖÜ]/.test(w)));
  assert.ok(LISTS.de.some((w) => w.includes('Ä')) && LISTS.de.includes('STRASSE')); // Ä is a letter, ß is SS
  for (const bad of ['FUCK', 'SHIT', 'ARSCH', 'SCHEISSE']) assert.ok(!LISTS.en.includes(bad) && !LISTS.de.includes(bad), bad);
  for (const plural of ['ARGUMENTE', 'MELDUNGEN', 'DETAILS']) assert.ok(!LISTS.de.includes(plural), plural); // dictionary entries only
  for (const abbr of ['ATTN', 'ENCL', 'ASST']) assert.ok(!LISTS.en.includes(abbr), abbr);
  for (const word of ['HAUS', 'LAUFEN', 'GRÜN', 'DECKE']) assert.ok(LISTS.de.includes(word), word);
  for (const word of ['HOUSE', 'GARDEN', 'WITH']) assert.ok(LISTS.en.includes(word), word);
});

test('word bloom: every puzzle of the first two years is fair: a word with all six letters, not too few or too many words', () => {
  for (const lang of ['de', 'en']) {
    for (let d = 0; d < 730; d += 1) {
      const iso = B.addDays('2026-12-01', d);
      const p = B.puzzleFor(iso, lang);
      const answers = B.answersFor(p, LISTS[lang]);
      assert.ok(answers.length >= 10 && answers.length <= 80, `${lang} ${iso}: ${answers.length}`);
      assert.ok(answers.some((w) => B.isBloom(w, p)), `${lang} ${iso}: no word with all six letters`);
    }
  }
});

test('word bloom: checking words, points and ranks', () => {
  const p = { centre: 'K', outer: ['A', 'L', 'R', 'E', 'M'], letters: new Set('KALREM') };
  const answers = new Set(['KAMEL', 'KLAR', 'REKLAME', 'MAKLER']);
  const found = new Set(['KLAR']);
  assert.deepEqual(B.check('KAM', p, answers, found), { ok: false, reason: 'short' });
  assert.deepEqual(B.check('KATZE', p, answers, found), { ok: false, reason: 'letters' });
  assert.deepEqual(B.check('LAMA', p, answers, found), { ok: false, reason: 'centre' });
  assert.deepEqual(B.check('KLAR', p, answers, found), { ok: false, reason: 'found' });
  assert.deepEqual(B.check('KALK', p, answers, found), { ok: false, reason: 'unknown' });
  assert.deepEqual(B.check('KAMEL', p, answers, found), { ok: true, points: 5, bloom: false });
  assert.deepEqual(B.check('REKLAME', p, answers, found), { ok: true, points: 13, bloom: true }); // 7 + 6 for all six letters
  assert.equal(B.points('KLAR', p), 1);
  assert.equal(B.total([...answers], p), 5 + 1 + 13 + 12);
  assert.equal(B.clean('straße'), 'STRASSE');
  assert.equal(B.clean('Grün!'), 'GRÜN');
  // Ranks by share of the points; Perfect only with every word.
  assert.equal(B.rankOf(0, 100).name, 'Beginner');
  assert.equal(B.rankOf(2, 100).name, 'Good start');
  assert.deepEqual(B.rankOf(69, 100).next, { name: 'Genius', points: 70 });
  assert.equal(B.rankOf(100, 100).name, 'Genius');
  assert.equal(B.rankOf(100, 100, true).name, 'Perfect');
  assert.equal(B.rankOf(100, 100, true).next, null);
  assert.deepEqual(B.rankOf(90, 100).next, { name: 'Perfect', points: 100 });
});

test('word bloom: counts by first letter and length, shuffling and statistics', () => {
  const c = B.counts(['KAMEL', 'KLAR', 'KLAMM', 'MAKEL', 'ÄRKE'], new Set(['KLAR']));
  assert.deepEqual(c.lengths, [4, 5]);
  assert.deepEqual(
    c.rows.map((r) => r.letter),
    ['ÄRKE'[0], 'K', 'M'].sort((a, b) => a.localeCompare(b, 'de')),
  );
  const k = c.rows.find((r) => r.letter === 'K');
  assert.deepEqual(k.cells, [
    { total: 1, left: 0 },
    { total: 2, left: 2 },
  ]);
  const outer = ['A', 'L', 'R', 'E', 'M'];
  const s = B.shuffled(outer);
  assert.deepEqual([...s].sort(), [...outer].sort());
  assert.notDeepEqual(s, outer);
  const plays = [
    { date: '2026-12-10', found: ['A', 'B'], score: 80, max: 100, count: 2 },
    { date: '2026-12-09', found: ['A'], score: 10, max: 100, count: 5 },
    { date: '2026-12-07', found: [], score: 0, max: 100, count: 5 },
  ];
  assert.deepEqual(B.stats(plays, '2026-12-10'), { played: 2, words: 3, genius: 1, perfect: 1, streak: 2 });
});
