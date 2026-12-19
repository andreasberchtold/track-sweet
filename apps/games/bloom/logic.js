// Word Bloom: the rules, without any screens.
//
// Every day has one puzzle per language (puzzles.js): seven letters, one in
// the middle and six around it. Words have at least four letters, always
// use the middle letter, and use only the seven letters (each as often as you
// like). Only dictionary entries count (word lists in words-de.js and
// words-en.js). German has Ä, Ö and Ü as letters of their own; ß is written SS.
//
// Points: a four-letter word gives 1, a longer word one per letter, and a
// word with all seven letters (a "bloom") 7 more. Ranks go by the share of all
// the points a puzzle has.

import { DE, EN, FIRST_DAY } from './puzzles.js';

export const MIN_LENGTH = 4;
export const LANGS = { de: 'Deutsch', en: 'English' };
const PLANS = { de: DE.split(' '), en: EN.split(' ') };

/** [share of the points, name]; the last one needs every word. */
export const RANKS = [
  [0, 'Beginner'],
  [0.02, 'Good start'],
  [0.05, 'Moving up'],
  [0.08, 'Good'],
  [0.15, 'Solid'],
  [0.25, 'Nice'],
  [0.4, 'Great'],
  [0.5, 'Amazing'],
  [0.7, 'Genius'],
  [1, 'Perfect'],
];

function dayIndex(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const [y0, m0, d0] = FIRST_DAY.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y0, m0 - 1, d0)) / 86400000);
}

/** The ISO date a number of days after another. */
export function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/** Every day with a puzzle up to today, newest first. */
export function daysUpTo(today) {
  const out = [];
  for (let i = dayIndex(today); i >= 0; i -= 1) out.push(addDays(FIRST_DAY, i));
  return out;
}

export const firstDay = FIRST_DAY;

/** The puzzle of a day: { number, code (its letters, the middle one first), centre, outer: [6 letters], letters: Set }. */
export function puzzleFor(iso, lang) {
  const plan = PLANS[lang] ?? PLANS.en;
  const index = dayIndex(iso);
  const code = [...plan[((index % plan.length) + plan.length) % plan.length]];
  return { number: index + 1, code: code.join(''), centre: code[0], outer: code.slice(1), letters: new Set(code) };
}

/** Typed text as letters of the game: upper case, ß as SS, nothing else. */
export function clean(text) {
  return text
    .replace(/ß/g, 'ss')
    .toUpperCase()
    .replace(/[^A-ZÄÖÜ]/g, '');
}

const fits = (word, puzzle) => word.length >= MIN_LENGTH && word.includes(puzzle.centre) && [...word].every((c) => puzzle.letters.has(c));

/** All the words of a puzzle, from a word list (a string of words split by spaces), sorted. */
export function answersFor(puzzle, words) {
  const list = typeof words === 'string' ? words.split(' ') : words;
  return list.filter((w) => fits(w, puzzle)).sort((a, b) => a.localeCompare(b, 'de'));
}

/** A word with every one of the letters. */
export const isBloom = (word, puzzle) => [...puzzle.letters].every((c) => word.includes(c));

export function points(word, puzzle) {
  return (word.length === MIN_LENGTH ? 1 : word.length) + (isBloom(word, puzzle) ? puzzle.letters.size : 0);
}

export const total = (words, puzzle) => words.reduce((n, w) => n + points(w, puzzle), 0);

/**
 * Check a word: { ok: true, points, bloom } or { ok: false, reason }.
 * answers: the puzzle's words (a Set), found: the ones found so far (a Set).
 */
export function check(word, puzzle, answers, found) {
  if (word.length < MIN_LENGTH) return { ok: false, reason: 'short' };
  if (![...word].every((c) => puzzle.letters.has(c))) return { ok: false, reason: 'letters' };
  if (!word.includes(puzzle.centre)) return { ok: false, reason: 'centre' };
  if (found.has(word)) return { ok: false, reason: 'found' };
  if (!answers.has(word)) return { ok: false, reason: 'unknown' };
  return { ok: true, points: points(word, puzzle), bloom: isBloom(word, puzzle) };
}

/** The rank for a score: { index, name, next: { name, points } | null }; `all` when every word is found. */
export function rankOf(score, max, all = false) {
  let index = 0;
  RANKS.forEach(([share], i) => {
    if (i < RANKS.length - 1 && score >= Math.ceil(share * max)) index = i;
  });
  if (all) index = RANKS.length - 1;
  const next = index < RANKS.length - 1 ? RANKS[index + 1] : null;
  return { index, name: RANKS[index][1], next: next && { name: next[1], points: next[0] >= 1 ? max : Math.ceil(next[0] * max) } };
}

/**
 * How many words there are by first letter and length, and how many are
 * still to find: { lengths: [4, 5, ...], rows: [{ letter, cells: [{ total, left }] }] }.
 */
export function counts(answers, found) {
  const lengths = [...new Set(answers.map((w) => w.length))].sort((a, b) => a - b);
  const letters = [...new Set(answers.map((w) => w[0]))].sort((a, b) => a.localeCompare(b, 'de'));
  const rows = letters.map((letter) => ({
    letter,
    cells: lengths.map((n) => {
      const words = answers.filter((w) => w[0] === letter && w.length === n);
      return { total: words.length, left: words.filter((w) => !found.has(w)).length };
    }),
  }));
  return { lengths, rows };
}

/** The letters around the middle in a new order (never the same as before, if it can help it). */
export function shuffled(outer, rng = Math.random) {
  for (let tries = 0; tries < 10; tries += 1) {
    const next = [...outer];
    for (let i = next.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    if (next.join('') !== outer.join('')) return next;
  }
  return [...outer];
}

/**
 * Statistics over all plays of a language: { played, words, blooms, best
 * rank name counts, geniusDays, streak }. A play: { date, found, score, max, revealed }.
 */
export function stats(plays, today) {
  const played = plays.filter((p) => p.found?.length);
  const genius = played.filter((p) => p.max && p.score >= Math.ceil(0.7 * p.max));
  const days = new Set(played.map((p) => p.date));
  let streak = 0;
  for (let d = days.has(today) ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) streak += 1;
  return {
    played: played.length,
    words: played.reduce((n, p) => n + p.found.length, 0),
    genius: genius.length,
    perfect: played.filter((p) => p.max && p.found.length === p.count).length,
    streak,
  };
}
