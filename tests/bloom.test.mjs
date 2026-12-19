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
  assert.equal(a.outer.length, 6);
  assert.equal(a.letters.size, 7);
  assert.equal(a.code, [a.centre, ...a.outer].join(''));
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
      assert.ok(w.length >= 4 && new Set(w).size <= 7 && /^[A-ZÄÖÜ]+$/.test(w), `${lang}: ${w}`);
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

test('word bloom: every puzzle of the first two years is fair: a word with all seven letters, not too few or too many words', () => {
  for (const lang of ['de', 'en']) {
    for (let d = 0; d < 730; d += 1) {
      const iso = B.addDays('2026-12-01', d);
      const p = B.puzzleFor(iso, lang);
      const answers = B.answersFor(p, LISTS[lang]);
      assert.ok(answers.length >= 12 && answers.length <= 110, `${lang} ${iso}: ${answers.length}`);
      assert.ok(answers.some((w) => B.isBloom(w, p)), `${lang} ${iso}: no word with all seven letters`);
    }
  }
});

test('word bloom: checking words, points and ranks', () => {
  const p = { centre: 'K', outer: ['A', 'L', 'R', 'E', 'M', 'N'], letters: new Set('KALREMN') };
  const answers = new Set(['KAMEL', 'KLAR', 'REKLAME', 'MAKLER', 'KLAMMERN']);
  const found = new Set(['KLAR']);
  assert.deepEqual(B.check('KAM', p, answers, found), { ok: false, reason: 'short' });
  assert.deepEqual(B.check('KATZE', p, answers, found), { ok: false, reason: 'letters' });
  assert.deepEqual(B.check('LAMA', p, answers, found), { ok: false, reason: 'centre' });
  assert.deepEqual(B.check('KLAR', p, answers, found), { ok: false, reason: 'found' });
  assert.deepEqual(B.check('KALK', p, answers, found), { ok: false, reason: 'unknown' });
  assert.deepEqual(B.check('KAMEL', p, answers, found), { ok: true, points: 5, bloom: false });
  assert.deepEqual(B.check('REKLAME', p, answers, found), { ok: true, points: 7, bloom: false });
  assert.deepEqual(B.check('KLAMMERN', p, answers, found), { ok: true, points: 15, bloom: true }); // 8 + 7 for all seven letters
  assert.equal(B.points('KLAR', p), 1);
  assert.equal(B.total([...answers], p), 5 + 1 + 7 + 6 + 15);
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
  const outer = ['A', 'L', 'R', 'E', 'M', 'N'];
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

import { cleanWiki, define, germanMeanings, germanTitles } from '../apps/games/bloom/define.js';

const KAMEL = `== Kamel ({{Sprache|Deutsch}}) ==
=== {{Wortart|Substantiv|Deutsch}}, {{n}} ===

{{Deutsch Substantiv Übersicht
|Genus=n
|Nominativ Singular=Kamel
}}

{{Worttrennung}}
:Ka·mel, {{Pl.}} Ka·me·le

{{Bedeutungen}}
:[1] {{K|Zoologie}} großes [[Paarhufer|paarhufiges]] [[Säugetier]] mit einem oder zwei [[Höcker]]n<ref>{{Ref-Duden|Kamel}}</ref>
:[2] {{ugs.|:}} [[dumm]]er [[Mensch]]
::[2a] a sub-point
<!-- a note -->

{{Herkunft}}
:von lateinisch ''camelus''

== Kamel ({{Sprache|Englisch}}) ==
=== {{Wortart|Substantiv|Englisch}} ===
{{Bedeutungen}}
:[1] not this one
`;

test('word bloom meanings: German Wiktionary wiki text as plain meanings', () => {
  assert.deepEqual(germanMeanings(KAMEL), [{ kind: 'Substantiv', senses: ['Zoologie: großes paarhufiges Säugetier mit einem oder zwei Höckern', 'umgangssprachlich: dummer Mensch'] }]);
  assert.equal(cleanWiki("{{K|ugs.|ft=salopp}} ''sehr'' [[schnell]] [https://example.org laufen]"), 'umgangssprachlich: sehr schnell laufen');
  assert.equal(cleanWiki('{{L|Haus|Häuser}} und {{Unbekannt|x}} Gärten'), 'Häuser und Gärten');
  assert.deepEqual(germanMeanings('== X ({{Sprache|Englisch}}) ==\n{{Bedeutungen}}\n:[1] nope'), []);
  assert.deepEqual(germanTitles('KAMEL'), ['Kamel', 'kamel']);
  assert.deepEqual(germanTitles('MASSE'), ['Masse', 'masse', 'Maße', 'maße']);
});

const reply = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

test('word bloom meanings: looked up once, German first, the English Wiktionary as a fallback', async () => {
  const asked = [];
  const fetcher = (url) => {
    asked.push(url);
    if (url.includes('de.wiktionary.org')) {
      if (url.includes('Kamel')) return reply(200, { query: { pages: [{ title: 'kamel', missing: true }, { title: 'Kamel', revisions: [{ slots: { main: { content: KAMEL } } }] }] } });
      return reply(200, { query: { pages: [{ title: 'Quark', missing: true }] } });
    }
    if (url.endsWith('/Quark')) return reply(200, { de: [{ partOfSpeech: 'Noun', definitions: [{ definition: 'curd <i>cheese</i>' }] }], en: [{ partOfSpeech: 'Noun', definitions: [{ definition: 'a particle' }] }] });
    if (url.endsWith('/meander')) return reply(200, { en: [{ partOfSpeech: 'Verb', definitions: [{ definition: 'To wind or turn in its course.' }, { definition: '' }] }] });
    return reply(404, {});
  };
  const kamel = await define('KAMEL', 'de', fetcher);
  assert.equal(kamel.length, 1);
  assert.equal(kamel[0].title, 'Kamel');
  assert.equal(kamel[0].url, 'https://de.wiktionary.org/wiki/Kamel');
  assert.equal(kamel[0].groups[0].senses.length, 2);
  await define('KAMEL', 'de', fetcher);
  assert.equal(asked.length, 1); // kept for the visit
  const quark = await define('QUARK', 'de', fetcher);
  assert.deepEqual(quark[0].groups, [{ kind: 'Noun', senses: ['curd cheese'] }]); // the German entry of the English Wiktionary
  assert.match(quark[0].url, /en\.wiktionary\.org\/wiki\/Quark#German$/);
  const meander = await define('MEANDER', 'en', fetcher);
  assert.deepEqual(meander[0].groups, [{ kind: 'Verb', senses: ['To wind or turn in its course.'] }]);
  assert.deepEqual(await define('XYZZY', 'en', fetcher), []);
  // Offline: an error, and the next try asks again.
  let calls = 0;
  const offline = () => {
    calls += 1;
    return Promise.reject(new Error('offline'));
  };
  await assert.rejects(define('HOUSE', 'en', offline));
  await assert.rejects(define('HOUSE', 'en', offline));
  assert.equal(calls, 2);
});
