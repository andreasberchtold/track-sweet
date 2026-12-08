// The line on the Arena card. Kept apart from game.js so the start screen
// does not load the 3D engine.

import { formatTime } from './logic.js';

export const BEST_ID = 'arena-best';

export function summary({ store }) {
  const best = store.get('plays', BEST_ID);
  if (!best) return 'Not played yet';
  return `Best: level ${best.bestLevel}, ${best.bestKills} defeated, ${formatTime(best.bestTime)} survived`;
}
