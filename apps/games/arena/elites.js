// Elite enemies: now and then a camp member is a champion with a trait. It
// is bigger, marked by a ring in its trait's colour and a star on its level,
// much tougher, and pays better (more gold and experience, always a find).
// Pure rules here; game.js makes the traits happen.

export const ELITE_CHANCE = 0.08; // per camp member (not bosses or minions)

export const ELITE_TRAITS = [
  { id: 'swift', name: 'Swift', colour: '#7fdcff', text: 'Runs much faster' },
  { id: 'armoured', name: 'Armoured', colour: '#d8cfb8', text: 'Takes half damage' },
  { id: 'splitting', name: 'Splitting', colour: '#a6ff7a', text: 'Splits in two when defeated' },
  { id: 'healer', name: 'Healer', colour: '#7dffb0', text: 'Heals its camp' },
  { id: 'vampiric', name: 'Vampiric', colour: '#ff5a7a', text: 'Heals when it hits you' },
  { id: 'explosive', name: 'Explosive', colour: '#ffa040', text: 'Explodes when defeated: step away' },
];
const BY_ID = Object.fromEntries(ELITE_TRAITS.map((t) => [t.id, t]));

export const eliteTrait = (id) => BY_ID[id] ?? null;

/** A trait id for a new camp member, or null for an ordinary one. force: every member is elite (a dungeon's twist). */
export function rollElite(rng = Math.random, force = false) {
  if (!force && rng() >= ELITE_CHANCE) return null;
  return ELITE_TRAITS[Math.floor(rng() * ELITE_TRAITS.length)].id;
}

/** An elite's numbers from an ordinary one's. */
export function eliteStats(s, trait) {
  const hp = Math.round(s.maxHp * 3);
  return {
    ...s,
    hp,
    maxHp: hp,
    damage: Math.round(s.damage * 1.4),
    speed: s.speed * (trait === 'swift' ? 1.6 : 1),
    xp: Math.round(s.xp * 3),
    gold: Math.round(s.gold * 3),
    radius: s.radius * 1.3,
  };
}

// What the traits do, in numbers.
export const ELITE = {
  scale: 1.3, // size of the figure
  armour: 0.5, // armoured: share of damage that gets through
  heal: { every: 1, share: 0.05, radius: 7 }, // healer: share of max health per pulse, to camp mates near it
  leech: 0.6, // vampiric: share of the damage it deals that it gets back
  blast: { delay: 1.1, radius: 3.4, damage: 2.5 }, // explosive: seconds of warning, metres, times its hit
  split: { count: 2, scale: 0.7, levelDown: 1 }, // splitting: copies, their size, how many levels lower
};
