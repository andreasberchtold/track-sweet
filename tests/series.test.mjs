import test from 'node:test';
import assert from 'node:assert/strict';

import {
  airedSeasons,
  lastActivity,
  progressText,
  seasonFacts,
  seasonRanges,
  seenSeasons,
  seriesState,
  syncSeries,
} from '../apps/movies/series.js';

const TODAY = '2026-12-08';
const info = (count, { lastAir = '2025-03-01', upcoming = null } = {}) => {
  const seasons = Array.from({ length: count }, (_, i) => ({ n: i + 1, episodes: 8, airDate: `20${18 + i}-03-01` }));
  seasons[count - 1].airDate = lastAir;
  if (upcoming) seasons.push({ n: count + 1, episodes: null, airDate: upcoming });
  return seasons;
};
const series = (fields) => ({ mediaType: 'tv', status: 'watching', createdAt: '2026-11-01T10:00:00.000Z', ...fields });

test('TMDB facts: specials are left out, seasons sorted', () => {
  const facts = seasonFacts({
    status: 'Returning Series',
    seasons: [
      { season_number: 2, episode_count: 10, air_date: '2024-01-01' },
      { season_number: 0, episode_count: 3, air_date: '2020-01-01' },
      { season_number: 1, episode_count: 8, air_date: '2022-01-01' },
      { season_number: 3, episode_count: 0, air_date: null },
    ],
  });
  assert.equal(facts.showStatus, 'Returning Series');
  assert.deepEqual(facts.seasonInfo.map((s) => s.n), [1, 2, 3]);
  assert.deepEqual(airedSeasons({ seasonInfo: facts.seasonInfo }, TODAY).map((s) => s.n), [1, 2]); // S3 announced
});

test('old entries: a season count reads as seasons 1..n on unknown days', () => {
  const t = series({ seasonsWatched: 2, seasonsTotal: 5 });
  assert.deepEqual([...seenSeasons(t)], [[1, ''], [2, '']]);
  assert.equal(progressText(t, TODAY), 'S1–S2 of 5 seen');
});

test('states: watching, caught up, finished, new season, on hold', () => {
  const ended = { seasonInfo: info(3), showStatus: 'Ended' };
  const running = { seasonInfo: info(3, { upcoming: '2027-03-12' }), showStatus: 'Returning Series' };

  assert.equal(seriesState(series({ ...ended, seasonsSeen: { 1: '2026-11-20' } }), TODAY), 'watching');
  assert.equal(seriesState(series({ ...ended, seasonsSeen: { 1: '', 2: '', 3: '2026-12-01' } }), TODAY), 'finished');
  const caught = series({ ...running, seasonsSeen: { 1: '', 2: '', 3: '2026-12-01' } });
  assert.equal(seriesState(caught, TODAY), 'caughtup');
  assert.equal(progressText(caught, TODAY, (d) => d), 'caught up, S4 on 2027-03-12');

  // S3 came out after you finished S2.
  const fresh = series({ seasonInfo: info(3, { lastAir: '2026-11-15' }), showStatus: 'Returning Series', seasonsSeen: { 1: '2025-01-01', 2: '2025-06-01' } });
  assert.equal(seriesState(fresh, TODAY), 'newseason');
  assert.equal(progressText(fresh, TODAY, (d) => d), 'S3 out since 2026-11-15');

  // A gap (S2 skipped) is not a new season.
  assert.equal(seriesState(series({ ...ended, seasonsSeen: { 1: '2026-11-20', 3: '2026-11-25' } }), TODAY), 'watching');

  // Nothing marked for half a year.
  const old = series({ ...ended, seasonsSeen: { 1: '2025-02-01' } });
  assert.equal(seriesState(old, TODAY), 'onhold');
  assert.equal(lastActivity(old), '2025-02-01');
  // Imported without dates: the day it was added counts.
  assert.equal(seriesState(series({ seasonsWatched: 1, createdAt: '2024-05-01T10:00:00Z' }), TODAY), 'onhold');

  assert.equal(seriesState(series({ status: 'watchlist' }), TODAY), 'watchlist');
  assert.equal(seriesState(series({ status: 'notinterested', seasonsSeen: { 1: '' } }), TODAY), 'notinterested');
});

test('syncing: status, finish day and the new-season flag follow the seasons', () => {
  const ended = { seasonInfo: info(3), showStatus: 'Ended' };
  assert.deepEqual(syncSeries(series({ ...ended, seasonsSeen: { 1: '2026-11-01' } }), TODAY), {
    seasonsWatched: null,
    seasonsSeen: { 1: '2026-11-01' },
    status: 'watching',
    watchedOn: null,
  });
  assert.deepEqual(syncSeries(series({ ...ended, seasonsSeen: { 1: '', 2: '2026-11-03', 3: '2026-11-30' } }), TODAY), {
    seasonsWatched: null,
    seasonsSeen: { 1: '', 2: '2026-11-03', 3: '2026-11-30' },
    status: 'watched',
    watchedOn: '2026-11-30',
  });
  // An old season count becomes real seasons.
  assert.deepEqual(syncSeries(series({ ...ended, seasonsWatched: 2 }), TODAY).seasonsSeen, { 1: '', 2: '' });
  // Was caught up; TMDB now lists a fourth, aired season -> back to watching, flagged.
  const before = series({
    status: 'watched',
    seasonInfo: [...info(3), { n: 4, episodes: 8, airDate: '2026-12-01' }],
    showStatus: 'Returning Series',
    seasonsSeen: { 1: '', 2: '', 3: '' },
  });
  const after = syncSeries(before, TODAY);
  assert.equal(after.status, 'watching');
  assert.equal(after.newSeason, true);
  assert.equal(seriesState({ ...before, ...after }, TODAY), 'newseason');
  // Once S4 is marked, the flag goes away.
  const done = { ...before, ...after, seasonsSeen: { 1: '', 2: '', 3: '', 4: TODAY } };
  assert.equal(syncSeries(done, TODAY).newSeason, false);
  assert.equal(syncSeries(done, TODAY).status, 'watched');
});

test('season ranges', () => {
  assert.equal(seasonRanges([3, 1, 2, 5]), 'S1–S3, S5');
  assert.equal(seasonRanges([4]), 'S4');
});
