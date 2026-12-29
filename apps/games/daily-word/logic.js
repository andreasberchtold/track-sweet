// Daily Word: the rules, without any screens.
//
// One word per calendar day (local time) and language, the same on every
// device. Six guesses; each letter is marked correct (right place), present
// (in the word, elsewhere) or absent.

import { ANSWERS, VALID } from './words.js';
import { ANSWERS as ANSWERS_DE, VALID as VALID_DE } from './words-de.js';

export const LANGS = { en: 'English', de: 'Deutsch' };
const LISTS = { en: { answers: ANSWERS, valid: VALID }, de: { answers: ANSWERS_DE, valid: VALID_DE } };

export const WORD_LENGTH = 5;
export const MAX_GUESSES = 6;
const FIRST_DAY = '2026-12-08'; // puzzle #1

function dayIndex(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const [y0, m0, d0] = FIRST_DAY.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y0, m0 - 1, d0)) / 86400000);
}

/** The puzzle of a day: { number, answer }. A language ('en', 'de') or a list of answers. */
export function puzzleFor(iso, lang = 'en') {
  const answers = Array.isArray(lang) ? lang : (LISTS[lang] ?? LISTS.en).answers;
  const index = dayIndex(iso);
  const n = answers.length;
  return { number: index + 1, answer: answers[((index % n) + n) % n] };
}

export function isValid(word, lang = 'en') {
  return (LISTS[lang] ?? LISTS.en).valid.has(word);
}

/** The letters a language uses: German has Ä, Ö and Ü as letters of their own. */
export const isLetter = (key, lang = 'en') => (lang === 'de' ? /^[a-zäöü]$/ : /^[a-z]$/).test(key);

/**
 * Mark each letter of a guess. Letters that appear more often in the guess
 * than in the answer are marked present only as often as the answer has them.
 */
export function evaluate(guess, answer) {
  const result = Array(guess.length).fill('absent');
  const left = {};
  for (let i = 0; i < answer.length; i += 1) {
    if (guess[i] === answer[i]) result[i] = 'correct';
    else left[answer[i]] = (left[answer[i]] ?? 0) + 1;
  }
  for (let i = 0; i < guess.length; i += 1) {
    if (result[i] === 'correct') continue;
    if (left[guess[i]] > 0) {
      result[i] = 'present';
      left[guess[i]] -= 1;
    }
  }
  return result;
}

const RANK = { absent: 1, present: 2, correct: 3 };

/** The best mark each letter has received so far, for the keyboard. */
export function letterStates(guesses, answer) {
  const states = {};
  for (const guess of guesses) {
    evaluate(guess, answer).forEach((mark, i) => {
      const letter = guess[i];
      if (!states[letter] || RANK[mark] > RANK[states[letter]]) states[letter] = mark;
    });
  }
  return states;
}

export function statusAfter(guesses, answer) {
  if (guesses.includes(answer)) return 'won';
  if (guesses.length >= MAX_GUESSES) return 'lost';
  return 'playing';
}

/**
 * Statistics from finished plays [{ date, status, guesses }]:
 * played, won, current and best streak of solved days, guess distribution.
 */
export function stats(plays, today) {
  const done = plays.filter((p) => p.status === 'won' || p.status === 'lost').sort((a, b) => a.date.localeCompare(b.date));
  const distribution = Array(MAX_GUESSES).fill(0);
  let best = 0;
  let run = 0;
  let previous = null;
  for (const p of done) {
    if (p.status === 'won') {
      distribution[p.guesses.length - 1] += 1;
      run = previous !== null && dayIndex(p.date) - dayIndex(previous) === 1 && run > 0 ? run + 1 : 1;
      best = Math.max(best, run);
    } else {
      run = 0;
    }
    previous = p.date;
  }
  // The streak still counts if the last solved day is today or yesterday.
  const last = done.at(-1);
  const current = last && last.status === 'won' && dayIndex(today) - dayIndex(last.date) <= 1 ? run : 0;
  const won = done.filter((p) => p.status === 'won').length;
  return { played: done.length, won, winRate: done.length ? Math.round((won / done.length) * 100) : 0, current, best, distribution };
}

/** The squares to share, without letters: "Daily Word #3 4/6" (German: "Daily Word DE #3 4/6") plus the grid. */
export function shareText(number, guesses, answer, status, lang = 'en') {
  const squares = { correct: '🟩', present: '🟨', absent: '⬛' };
  const rows = guesses.map((g) => evaluate(g, answer).map((m) => squares[m]).join(''));
  return [`Daily Word ${lang === 'en' ? '' : `${lang.toUpperCase()} `}#${number} ${status === 'won' ? guesses.length : 'X'}/${MAX_GUESSES}`, '', ...rows].join('\n');
}

/** Time until the next word, for example "5 h 12 min". */
export function untilMidnight(now = new Date()) {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  const minutes = Math.max(1, Math.round((next - now) / 60000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}
