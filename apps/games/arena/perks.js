// Perks: every 5 levels the hero picks one of three. Each can be taken up to
// three times; they stack with equipment and the weapon (stats.js) or change
// a rule in combat (game.js). Pure: which perks exist, what they add, which
// three are offered (always the same three for the same choice, so closing
// the game does not reroll them), and what resetting costs.

import { seeded } from './logic.js';

export const PERK_EVERY = 5; // levels between choices
export const MAX_RANK = 3;

// per: what one rank adds (percent, unless said otherwise).
export const PERKS = [
  { id: 'might', name: 'Might', stat: 'power', per: 8, text: (v) => `+${v} % damage` },
  { id: 'haste', name: 'Quick hands', stat: 'haste', per: 8, text: (v) => `+${v} % attacks per second` },
  { id: 'vigor', name: 'Vigor', stat: 'health', per: 12, text: (v) => `+${v} % health` },
  { id: 'mending', name: 'Mending', stat: 'regen', per: 30, text: (v) => `+${v} % health back over time` },
  { id: 'swift', name: 'Swift feet', stat: 'speed', per: 6, text: (v) => `+${v} % move speed` },
  { id: 'keen', name: 'Keen eye', stat: 'crit', per: 6, text: (v) => `${v} % chance of a critical hit (double damage)` },
  { id: 'leech', name: 'Bloodthirst', stat: 'leech', per: 3, text: (v) => `Every kill heals ${v} % of your health` },
  { id: 'slayer', name: 'Giant slayer', stat: 'slayer', per: 15, text: (v) => `+${v} % damage to bosses and elites` },
  { id: 'greed', name: 'Prospector', stat: 'gold', per: 20, text: (v) => `+${v} % gold` },
  { id: 'wisdom', name: 'Scholar', stat: 'xp', per: 15, text: (v) => `+${v} % experience` },
  { id: 'fortune', name: 'Lucky', stat: 'luck', per: 8, text: (v) => `+${v} luck (better finds)` },
  { id: 'reach', name: 'Long reach', stat: 'range', per: 10, text: (v) => `+${v} % range` },
  { id: 'blast', name: 'Wide blasts', stat: 'splash', per: 15, text: (v) => `+${v} % splash and shockwave size` },
  { id: 'iron', name: 'Iron skin', stat: 'armour', per: 5, text: (v) => `Take ${v} % less damage` },
  { id: 'thorns', name: 'Thorns', stat: 'thorns', per: 30, text: (v) => `Enemies that hit you take ${v} % of it back` },
  { id: 'second', name: 'Second wind', stat: 'secondWind', per: 1, text: (v) => `Below 30 % health, heal 30 % (every ${[60, 45, 30][v - 1]} seconds)` },
];
const BY_ID = Object.fromEntries(PERKS.map((p) => [p.id, p]));

export const perk = (id) => BY_ID[id] ?? null;

/** How many choices a level has earned (no more than there are perk ranks: all of them by level 240). */
export const perksEarned = (level) => Math.min(Math.floor(level / PERK_EVERY), PERKS.length * MAX_RANK);

/** How many ranks have been taken. */
export const perksTaken = (perks = {}) => Object.values(perks).reduce((n, r) => n + r, 0);

/** Choices still to make. */
export const perksPending = (level, perks) => Math.max(0, perksEarned(level) - perksTaken(perks));

/** What all taken perks add up to: { power, haste, ..., secondWind (rank) }. */
export function perkBonus(perks = {}) {
  const out = Object.fromEntries(PERKS.map((p) => [p.stat, 0]));
  for (const [id, rank] of Object.entries(perks)) {
    const p = BY_ID[id];
    if (p) out[p.stat] += p.per * rank;
  }
  return out;
}

/** "+16 % damage" for a perk at a rank (rank 0: nothing yet). */
export const perkText = (id, rank) => (rank > 0 ? BY_ID[id].text(BY_ID[id].per * rank) : '');

/**
 * The three perks offered for the next choice: always the same three for
 * the same choice (so closing the game does not reroll them); only perks
 * not yet at their highest rank.
 */
export function perkOffer(perks = {}, cycle = 0) {
  const open = PERKS.filter((p) => (perks[p.id] ?? 0) < MAX_RANK);
  const rng = seeded(1009 + perksTaken(perks) * 7919 + cycle * 104729);
  const pool = [...open];
  const out = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0].id);
  return out;
}

/** Gold to clear all perks at the merchant (to choose them again). */
export const perkResetCost = (level) => 25 * level;

/** A checked set of perks: known ids, ranks 1..3, never more than the level has earned. */
export function normalizePerks(raw, level) {
  const out = {};
  let budget = perksEarned(level);
  if (!raw || typeof raw !== 'object') return out;
  for (const p of PERKS) {
    const rank = Math.min(MAX_RANK, Math.max(0, Math.floor(Number(raw[p.id]) || 0)), budget);
    if (rank > 0) {
      out[p.id] = rank;
      budget -= rank;
    }
  }
  return out;
}
