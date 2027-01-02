// The line on the Warhorn card. Kept apart from game.js so the start screen
// does not load the 3D engine.

import { SAVE_ID, normalizeSave, regionOf } from './rules.js';

export function summary({ store }) {
  const save = normalizeSave(store.get('plays', SAVE_ID));
  if (!save || !save.battles) return 'Not played yet';
  return `Stage ${save.stage}, ${regionOf(save.stage).name}${save.endless ? `, endless record ${save.endless} m` : ''}`;
}
