// The line on the Pocket Town card. Kept apart from game.js so the start
// screen does not load the 3D engine.

import { SAVE_ID, normalizeTown, titleOf } from './rules.js';

export function summary({ store }) {
  const town = normalizeTown(store.get('plays', SAVE_ID));
  if (!town) return 'Not played yet';
  const now = Date.now();
  const ready = town.buildings.filter((b) => b.job && b.job.end <= now).length;
  const busy = town.buildings.filter((b) => b.job && b.job.end > now).length;
  const people = Math.floor(town.population);
  const work = ready ? `${ready} ${ready === 1 ? 'build' : 'builds'} finished` : busy ? `${busy} ${busy === 1 ? 'build' : 'builds'} under way` : 'builders free';
  return `${titleOf(people).name} of ${people} ${people === 1 ? 'resident' : 'residents'}, ${work}`;
}
