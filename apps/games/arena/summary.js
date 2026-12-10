// The line on the Arena card. Kept apart from game.js so the start screen
// does not load the 3D engine.

import { formatTime } from './logic.js';
import { SAVE_ID, normalizeSave } from './save.js';
import { WEAPONS } from './weapons.js';
import { worldInfo } from './worlds/index.js';

export function summary({ store }) {
  const save = normalizeSave(store.get('plays', SAVE_ID));
  if (!save) return 'Not played yet';
  const upgrade = save.weapons[save.equipped];
  return `Level ${save.level} in the ${worldInfo(save.world).name}${save.cycle ? ` (New Game+ ${save.cycle})` : ''}, ${WEAPONS[save.equipped].name}${upgrade ? ` +${upgrade}` : ''}, ${formatTime(save.playTime)} played`;
}
