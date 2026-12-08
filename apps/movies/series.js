// How far you are with a series, worked out from the seasons you marked.
//
// Stored on a series:
//   seasonInfo   [{ n, episodes, airDate }] from TMDB (specials left out)
//   showStatus   TMDB's "Returning Series", "Ended", "Canceled", ...
//   seasonsSeen  { "1": "2026-11-02", "2": "" }  season -> day watched ("" = unknown)
//   newSeason    true once a season appeared after you had seen all the others
// Older entries only have seasonsWatched (a count) and seasonsTotal; they
// are read as seasons 1..n seen on unknown days.
//
// The derived state decides where a series is listed:
//   watchlist, notinterested         as chosen
//   newseason   a season came out after you had seen all earlier ones
//   watching    some seasons seen, more to go
//   onhold      watching, but nothing marked for half a year
//   caughtup    every season so far seen; the series continues
//   finished    every season seen; the series has ended

const ON_HOLD_DAYS = 183;
const RUNNING = new Set(['Returning Series', 'In Production', 'Planned', 'Pilot']);

export const STATE_LABEL = {
  newseason: 'New season',
  watching: 'Watching',
  onhold: 'On hold',
  caughtup: 'Caught up',
  finished: 'Finished',
};

/** TMDB's /tv/{id} answer reduced to what is stored. */
export function seasonFacts(data) {
  const seasonInfo = (data?.seasons ?? [])
    .filter((s) => Number(s.season_number) > 0)
    .map((s) => ({ n: Number(s.season_number), episodes: Number(s.episode_count) || null, airDate: s.air_date || null }))
    .sort((a, b) => a.n - b.n);
  return { seasonInfo, showStatus: data?.status || null };
}

export function isRunning(t) {
  return RUNNING.has(t.showStatus);
}

/** All seasons known for a series, from TMDB or else from the stored counts. */
export function allSeasons(t) {
  if (t.seasonInfo?.length) return t.seasonInfo;
  const count = Math.max(Number(t.seasonsTotal) || 0, ...Object.keys(t.seasonsSeen ?? {}).map(Number), Number(t.seasonsWatched) || 0);
  return Array.from({ length: count }, (_, i) => ({ n: i + 1, episodes: null, airDate: null }));
}

/** Seasons that have started airing. Without TMDB facts every known season counts; a TMDB season without a date is announced, not out. */
export function airedSeasons(t, today) {
  return allSeasons(t).filter((s) => (s.airDate ? s.airDate <= today : !t.seasonInfo?.length));
}

/** The next season still to come, if TMDB knows it. */
export function upcomingSeason(t, today) {
  return (t.seasonInfo ?? []).find((s) => !s.airDate || s.airDate > today) ?? null;
}

/** Map of season number -> day watched ("" when not known). */
export function seenSeasons(t) {
  const seen = new Map();
  if (t.seasonsSeen && Object.keys(t.seasonsSeen).length) {
    for (const [n, date] of Object.entries(t.seasonsSeen)) seen.set(Number(n), date ?? '');
    return seen;
  }
  const count = Number(t.seasonsWatched) || 0;
  for (let n = 1; n <= count; n += 1) seen.set(n, '');
  return seen;
}

/** The latest day a season was marked, or else when the entry was added. */
export function lastActivity(t) {
  const dates = [...seenSeasons(t).values()].filter(Boolean).sort();
  return dates.at(-1) || (t.createdAt ?? '').slice(0, 10) || '';
}

export function seriesState(t, today) {
  if (t.status === 'notinterested') return 'notinterested';
  const seen = seenSeasons(t);
  if (t.status === 'watchlist' && !seen.size) return 'watchlist';
  const aired = airedSeasons(t, today);
  const unseen = aired.filter((s) => !seen.has(s.n));

  if (!seen.size) {
    // Nothing marked yet (or an old entry): go by the stored status.
    if (t.status === 'watched') return t.seasonInfo?.length && isRunning(t) ? 'caughtup' : 'finished';
    return stale(t, today) ? 'onhold' : 'watching';
  }
  const totalKnown = Boolean(t.seasonInfo?.length || Number(t.seasonsTotal));
  if (!totalKnown) {
    // How many seasons there are is not known yet: keep what was stored.
    if (t.status === 'watched') return 'finished';
    return stale(t, today) ? 'onhold' : 'watching';
  }
  if (!unseen.length) return isRunning(t) || upcomingSeason(t, today) ? 'caughtup' : 'finished';

  const highestSeen = Math.max(...seen.keys());
  const onlyNewer = unseen.every((s) => s.n > highestSeen);
  // Only real season dates count here; an import's "added" day says too little.
  const lastSeen = [...seen.values()].filter(Boolean).sort().at(-1);
  const cameOutLater = Boolean(lastSeen) && unseen.every((s) => s.airDate && s.airDate > lastSeen);
  if (onlyNewer && (t.newSeason || cameOutLater)) return 'newseason';
  return stale(t, today) ? 'onhold' : 'watching';
}

function stale(t, today) {
  const last = lastActivity(t);
  if (!last) return false;
  const limit = new Date(`${today}T12:00:00`);
  limit.setDate(limit.getDate() - ON_HOLD_DAYS);
  return last < limit.toISOString().slice(0, 10);
}

/** The stored status that goes with a state (it decides the tab). */
export function statusForState(state) {
  if (state === 'watchlist' || state === 'notinterested') return state;
  if (state === 'caughtup' || state === 'finished') return 'watched';
  return 'watching';
}

/**
 * Fields to store after seasons or season facts changed: the status that
 * follows from them, the day it was finished, and the new-season flag.
 */
export function syncSeries(t, today) {
  t = { ...t, seasonsSeen: Object.fromEntries(seenSeasons(t)) };
  const before = seriesState(t, today);
  // The old season count is replaced by the seasons it stood for.
  const fields = { seasonsWatched: null, seasonsSeen: t.seasonsSeen };
  let state = before;
  // A season appearing for a series that was caught up or finished.
  const seen = seenSeasons(t);
  const aired = airedSeasons(t, today);
  const wasDone = t.status === 'watched';
  if (wasDone && seen.size && aired.some((s) => !seen.has(s.n) && s.n > Math.max(...seen.keys()))) {
    fields.newSeason = true;
    state = 'newseason';
  }
  if (state !== 'newseason' && t.newSeason) fields.newSeason = false;
  fields.status = statusForState(state);
  if (fields.status === 'watched') {
    const dates = [...seen.values()].filter(Boolean).sort();
    fields.watchedOn = dates.at(-1) || t.watchedOn || null;
  } else if (fields.status === 'watching') {
    fields.watchedOn = null;
  }
  return fields;
}

/** "S1–S3 of 5 seen", "Caught up, S4 on 12 Mar 2027", "S4 out since 3 Nov". */
export function progressText(t, today, formatDate = (d) => d) {
  const state = seriesState(t, today);
  const seen = seenSeasons(t);
  const all = allSeasons(t);
  const aired = airedSeasons(t, today);
  if (state === 'caughtup') {
    const next = upcomingSeason(t, today);
    return next?.airDate ? `caught up, S${next.n} on ${formatDate(next.airDate)}` : 'caught up';
  }
  if (state === 'finished') return all.length > 1 ? `all ${all.length} seasons seen` : 'seen';
  if (state === 'newseason') {
    const fresh = aired.filter((s) => !seen.has(s.n));
    const first = fresh[0];
    return first ? `S${first.n} out${first.airDate ? ` since ${formatDate(first.airDate)}` : ''}` : '';
  }
  if (!seen.size) return all.length ? `${all.length} ${all.length === 1 ? 'season' : 'seasons'}` : '';
  return `${seasonRanges([...seen.keys()])} of ${aired.length || all.length} seen`;
}

/** [1,2,3,5] -> "S1–S3, S5" */
export function seasonRanges(numbers) {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < sorted.length; i += 1) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    parts.push(j > i ? `S${sorted[i]}–S${sorted[j]}` : `S${sorted[i]}`);
    i = j;
  }
  return parts.join(', ');
}
