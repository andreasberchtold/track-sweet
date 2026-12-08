# Personal apps

Small web apps for my own everyday use. They run in the browser on the phone
and the PC, and keep their data as plain JSON files in my Google Drive.

- No server and no database. GitHub Pages delivers the code; the browser
  talks directly to Google Drive.
- No build step and no dependencies. Pushing to `main` runs the tests and
  publishes the apps (`.github/workflows/deploy.yml`).
- One shared core (`core/`) and one folder per app (`apps/`). A change to
  the core reaches every app with the same push.

## What is in here

```
site.config.js       Google client ID and Drive folder name (edit once)
index.html           start page listing the apps (from apps.json)
core/                shared by all apps
  shell.js             sign-in, loading, save status, menu, sheets, toasts
  store.js             the document store (changes, saving, merging)
  auth.js              Google sign-in (access token for drive.file only)
  backend-drive.js     reads and writes the file in Google Drive
  backend-local.js     keeps data in the browser (demo mode, tests)
  updates.js           version display and "newer version available"
  version.js           the running version (filled in by the deploy)
  dom.js, util.js      small helpers
  core.css             shared look; apps override the accent colour
apps/
  movies/              Movies & Series tracker (TMDB search, ratings)
  habits/              Habits: sets, weekly goals, progress (pull-ups first)
  jobs/                Jobs: collect postings, judge them, track applications
  games/               Games: a start screen for small games
    daily-word/          a five-letter word to guess every day
    arena/               3D: run around, the hero fights on its own
    lib/three/           three.js (3D engine, MIT licence), copied in
  _template/           starting point for a new app
scripts/
  serve.mjs            local web server for trying things out
  new-app.mjs          creates a new app from the template
  simkl-export.mjs     downloads my SIMKL lists for the import
  make-icons.py        draws home-screen icons (optional, needs Pillow)
  daily-word-lists.py  builds the Daily Word list of allowed guesses
helpers/
  jobs-import/         daily job import for the Jobs app (Google Apps Script)
tests/                 automated checks (see "Testing")
```

## How data is stored

Each app has one file in the Drive folder named in `site.config.js`
(default `Personal Apps`): `movies.json`, later `health.json`, and so on.
The files are readable JSON and can be opened, copied or backed up like any
other file.

The apps ask Google only for the `drive.file` permission. With it an app
can see the files it created itself and nothing else in the Drive.

Every change is saved about half a second after it is made. Before saving,
the app checks whether the file changed since it was loaded (for example on
the other device). If so, it loads the newer file and applies the waiting
change on top, so an old copy never overwrites newer data.

Until a Google client ID is entered in `site.config.js`, the apps run in
**demo mode**: everything works, but data stays in that one browser.

## One-time setup

### 1. GitHub

1. Create a **public** repository (free GitHub Pages needs a public one),
   for example `apps`. Push this folder to it.
2. In the repository: Settings, Pages, Source: **GitHub Actions**. From
   then on every push to `main` runs the tests and, if they pass,
   publishes the site with the commit stamped in (see "Versions").
3. After a minute the site is at `https://<username>.github.io/<repo>/`
   and the movie tracker at `.../apps/movies/` (in demo mode for now).
4. Turn on two-factor sign-in for the GitHub account. Whoever can push to
   this repository controls the code that reads the Drive files.

### 2. Google

1. Open <https://console.cloud.google.com>, create a project (any name).
2. "APIs & Services", Library: enable the **Google Drive API**.
3. Configure the sign-in screen ("Google Auth Platform" or "OAuth consent
   screen"): app name and your email address, audience **External**.
   If asked for scopes, add `https://www.googleapis.com/auth/drive.file`.
4. Audience: while the status is "Testing", add your own Google account as
   a test user. Setting the status to "In production" is recommended: with
   only `drive.file` it should not require a review by Google, and it
   avoids sign-ins lapsing during testing status.
5. Clients, "Create client", type **Web application**. Under "Authorized
   JavaScript origins" add:
   - `https://<username>.github.io`
   - `http://localhost:8080`

   No redirect URIs are needed.
6. Copy the **Client ID** (ends in `.apps.googleusercontent.com`) into
   `site.config.js`, commit and push. The client ID is not a secret.

### 3. TMDB and OMDb (movie tracker only)

1. Create a free account at <https://www.themoviedb.org>, then Settings,
   API, and request a key (type "Developer", personal use).
2. In the movie tracker open the menu, paste the key under "Title search"
   and save. The key is stored in `movies.json` in Drive, never in this
   repository.
3. For ratings: request a free key at <https://www.omdbapi.com> ("API
   Key"), confirm it from the email, and paste it into the "OMDb key"
   field in the same menu section.

### 4. On the phone

Open the app's address in Chrome, then "Add to Home screen" / "Install
app" from Chrome's menu.

Sign-in opens a small Google window. If Chrome blocks it when the app
starts, the app shows a "Continue as ..." button instead. To skip that tap,
allow pop-ups for the site (Chrome, Site settings, Pop-ups and redirects).
Google's access lasts about an hour; after that the app reconnects when it
is opened again, or shows "Tap to reconnect" if a change is waiting.

## Genres

Every title found on TMDB stores its genres, in the language chosen for
titles. The watchlist shows them under each title, and a genre filter sits
next to the sort order. Titles added before genres existed get them filled
in automatically when the app opens; changing the title language fetches
them again in the new language.

## Ratings

With a free OMDb key (omdbapi.com, entered in the menu next to the TMDB
key), each title with an IMDb id gets its IMDb rating and Rotten Tomatoes
score. The IMDb button in the lists shows a star and the IMDb rating; the
title's details show both. Ratings are looked up in the background and
refreshed once a month. OMDb's free key allows a limited number of
lookups per day; when the limit is reached, the rest follows the next day.

## Where to watch

A title's details show where it can be streamed, rented or bought in the
chosen country (menu, next to the title language; Switzerland by
default; a CH / US switch sits in the box), with a link to JustWatch.
The data is JustWatch's, provided
through TMDB. Watchlist titles also show "On Netflix, ..." in the list;
that is refreshed weekly in the background, and whenever a title is
opened.

## Series

A series is tracked by season. Its details list the seasons (from TMDB,
with episode counts and years); tapping a season marks it seen today, and
the day can be changed or added later. The status follows from the
seasons: none seen is the watchlist, some is watching, all is watched.
"Mark all as seen" and choosing "Watched" mark every season that is out.

The Watched tab groups series by how far you are:

- **New season**: a season came out after you had seen all earlier ones.
- **Watching now**: seasons left to watch.
- **On hold**: watching, but nothing marked for half a year.
- **Waiting for a new season**: all seasons so far seen, and the series
  continues (with the next season's date when known).
- **Watched**: finished series, together with watched movies.

Seasons of series you watch are checked weekly in the background, so new
seasons are noticed. Choosing "Not interesting" for a series in progress
keeps a note of how far you got ("Stopped after S2"). Older entries that
only had a season count are read as those seasons, on unknown days.

## Moving over from SIMKL

The movie tracker can import SIMKL's export: Menu, "Import from SIMKL",
choose the JSON file. Watched, watching and watchlist titles come over with
ratings, last-watched dates, running times and notes. Save the TMDB key
first, then posters are looked up during the import. Titles already in the
list are never overwritten, so the import can be repeated.

Two ways to get the file:

1. **SIMKL backup page** (<https://simkl.com/apps/backup/>): download the
   JSON backup and import the JSON file inside the ZIP. SIMKL lists this
   download as a Pro feature.
2. **`scripts/simkl-export.mjs`** (free, uses SIMKL's API): create an app
   in your SIMKL account (Settings, Developer) to get a client ID, then run

   ```
   node scripts/simkl-export.mjs <client-id>
   ```

   Enter the code it shows at <https://simkl.com/pin>. The result is
   `simkl-export.json`, which `.gitignore` keeps out of the repository.

How SIMKL's lists are translated: completed becomes Watched, watching and
on hold become Watching (on hold gets a note), plan to watch becomes
Watchlist, and dropped (SIMKL's "Not Interesting") becomes Not interesting.

## Importing a list

Menu, "Import a list", "Paste a list" takes titles copied from anywhere,
one per line (for example a Microsoft To Do list). On each line it reads
the year in brackets, an IMDb link, a note after "->" or in brackets before
the title, and a trailing "?" for doubtful entries. Microsoft To Do tasks
exported as JSON from Graph Explorer can be pasted too, including their
notes (several pages one after another); tasks already ticked off there
are added as watched, dated the day they were ticked off. Every title gets the
default "watch with" tag unless its note names another tag (or says
"alleine"/"alone"). Each title is looked up on TMDB and shown for review,
with "Check" on matches that need a look; you can pick another match, keep
the title as typed, change tags and notes, or leave it out. Titles already
on the watchlist get the new tags; titles already watched are left alone.

## Working on it

Try it locally (needs Node.js 20 or newer):

```
node scripts/serve.mjs
```

and open <http://localhost:8080/>.

Create a new app:

```
node scripts/new-app.mjs health "Headache journal"
```

This copies `apps/_template` to `apps/health`, fills in the name and adds
the app to the start page. Nothing has to be registered with Google for a
new app; it gets its own file (`health.json`) in the same Drive folder.

If an app calls another web service, add that address to `connect-src`
(and `img-src` for images) in the app's `index.html`. Everything not listed
there is blocked by the browser.

When the shape of an app's data changes, raise `schemaVersion` in its
`app.js` and add a migration for that version. Old files are upgraded when
they are next opened. An app that finds a file from a newer version of
itself refuses to write to it.

## Habits

Log sets of an exercise with one tap, work towards a weekly goal and see
the progress. It starts with one exercise (set up on first start from "how
many can you do in one go?"); more can be added in the menu, counted in
reps, seconds (for example hangboarding) or sets.

What it borrows from behaviour research:

- **Weekly goals, no daily streaks.** A missed day resets nothing, which
  avoids the "it's ruined anyway" effect of broken streaks.
- **Goals that stay reachable.** At the start of a week the app shows last
  week's result and suggests a goal: a small step up after a reached goal,
  the same again after a near miss, closer to what was done after a clear
  miss.
- **Pace.** The progress bar shows where an evenly spread week would be
  today and how much per day is left, so the goal stays in sight.
- **A plan in "after X, I do Y" form** (implementation intention), shown
  next to the buttons.
- **Small, easy sets.** Quick buttons default to about half of your
  maximum, spread over the day.
- **Fresh start and "don't miss twice".** Every Monday starts clean; after a
  missed week the message is about not missing a second one.
- **Rewards.** A celebration when the goal is reached, personal best sets,
  milestones (50, 100, 250, ... in total) and the week streak.

## Games

A start screen for small games. Each game is its own folder under
`apps/games/` and is only loaded when it is opened, so a big game later
does not slow down the others. Results are saved in `games.json` on Drive
(collection `plays`), so a game started on the phone can be finished on
the PC.

**Daily Word.** One five-letter word per day, the same on every device,
changing at midnight local time. Six guesses; green is the right letter in
the right place, yellow is in the word but elsewhere, grey is not in the
word (a letter guessed twice is marked only as often as the word has it).
After the game: statistics, streak, guess distribution and "Share result"
(squares only, no letters). The menu has QWERTZ/QWERTY and orange/blue
tiles for colour blindness. The phone's back button returns to the start
screen.

The words: `words.js` holds 789 everyday words as answers (shuffled, a
little over two years before they repeat) and about 6,500 words that are
accepted as guesses. The guess list comes from the en_US Hunspell
dictionary (SCOWL, see `LICENSE-words.txt`) via
`scripts/daily-word-lists.py`. To add an answer, add it to `ANSWERS`;
appending keeps the earlier days unchanged.

**Arena** (3D, the start of the RPG). Full screen, with its own "‹ Games"
button and menu. The mage starts in a safe clearing; around it, enemies
wait in camps: slimes near the middle (levels 1 to 3), boars further out
(4 to 7), golems at the edge (8 to 12). Each enemy shows its level,
coloured by how it compares to yours (grey easy, white even, orange hard,
red deadly). Enemies only fight when you come close or hit them (the whole
camp wakes up), follow you a limited distance, then walk home and heal.
Defeated enemies come back at their camp after 45 seconds, but only once
you are a few steps away; a quiet "↻ 32 s" at the camp shows when.

Steer with WASD or the arrow keys (physical keys, so the same on QWERTZ),
or drag anywhere for a joystick under your finger. The mage attacks the
nearest enemy in range by itself, with the equipped staff:

| Staff | Attack | Upgrades improve | Found |
| --- | --- | --- | --- |
| Apprentice staff | one bolt | damage, attack speed | from the start |
| Twin staff | bolts at 2 to 5 enemies at once | damage, number of targets | dropped by boars |
| Ember staff | fireball with splash damage around the hit | damage, splash radius | dropped by golems |
| Storm staff | lightning that jumps from enemy to enemy | damage, number of jumps | dropped by golems |

Enemies give experience (little from much weaker ones) and gold. Gold pays
for upgrades (+1 to +5) in the menu (☰, Esc, P or M), which also equips
staffs. Each drop roll that misses makes that staff more likely next time.
At zero health you wake up in the clearing; nothing is lost.

Saving: position and progress are saved when leaving the game, when
switching away, after level-ups and finds, and every 20 seconds while
moving (collection `plays`, id `arena-save`). The menu has "Export
savegame" (a JSON file with everything), "Load savegame" (jump to the point
in such a file, for example to test a part of the game) and "Reset
progress" (asks twice). Saves are checked on loading (`save.js`), so a
hand-edited file with odd values still loads safely.

Arena is built from plain shapes in code (no model files): `logic.js` holds
the rules (enemies, camps, levels, targets), `weapons.js` the staffs,
`save.js` the save format (all tested in Node), `models.js` the figures,
`world.js` the scene (trees and rocks as instanced meshes, which keeps
phones fast), `input.js` the steering, `menu.js` the menu and `game.js` the
loop. The start screen only loads `summary.js`, so the 3D engine (about
700 KB) is loaded when the game is opened. three.js r170 is in
`apps/games/lib/three/`; to update it, replace `three.module.min.js` with
the file of the same name from a newer release's `build/` folder.

To add a game: create `apps/games/<id>/game.js` exporting
`mount({ root, store, shell, today })` (may return a clean-up function) and
`summary({ store, today })` (the line on its card), then add it to `GAMES`
in `apps/games/app.js` (with `info` pointing to a small module that only
exports `summary`, if the game is big, and `fullscreen: true` if it covers
the whole screen; it then gets `leave()` to go back). Bigger libraries (for example three.js for 3D) are
copied into the game's folder as an ES module file, since there is no build
step.

## Jobs

Collect job postings, judge them, and track the applications that follow.
The data is `jobs.json` in the same Drive folder.

- **Adding a job.** On the phone, share a posting from Chrome or a job
  board's app and pick "Jobs" (the installed app is a share target). On the
  PC, "Add job" and paste the link, or the link with the posting text.
  Title, company, workload and the board are read from what was shared and
  can be corrected before saving. Links already in the list are flagged.
- **Judging.** New jobs wait under "To judge". "Interesting" or "Not for
  me" asks for quick reasons (tech stack, domain, salary, ...) and an
  optional note. The reasons are kept with each job so that a later
  automated search can learn from them; the menu shows a first tally.
- **Applications.** Status pipeline: to judge, saved, applied, interview,
  offer, and the closed ones (rejected, withdrawn, not interesting). Every
  change is kept in the job's history. Applying sets the date and a
  follow-up ten days later; due follow-ups show at the top. Each job holds
  the contact person, the CV and cover letter sent (file name or Drive
  link), notes and the posting text, so it survives the ad going offline.
- **Sources.** "Sources" lists about 20 Swiss job boards and 40 company
  career sites, grouped by how their jobs get into the app (or by type):
  imported automatically, manual (e-mail alert or "Import from page"),
  manual by hand, not checked yet. Automatic sources show the result of
  the last import; manual ones when they were last opened. Entries can be
  edited, starred, set to "not following", deleted or added. The starting
  list is in `apps/jobs/sources.js`; new entries added there reach the
  app, deleted ones stay deleted.
- **Import log.** "Sources", "Import log" lists every import run, newest
  first: the morning import, e-mail alerts and "Import from page", with
  the result per source, errors, and the jobs each run added. The scripts
  keep their last 200 runs in `settings.importHistory`, the app its own
  runs in `settings.pasteHistory`.
- **Automatic import.** A Google Apps Script in my account
  (`helpers/jobs-import/`, setup in its README) reads the automatic
  sources every morning and adds matching jobs as "To judge".
- **Import from page.** For boards that forbid bots: open the search
  there, select all, copy, and paste into "Import". Every job link on the
  page becomes a job to review and add; ones already in the list are
  marked.
- **Profile.** The menu holds what I am looking for (roles, locations,
  workload, salary). The automatic import uses the roles, the words to
  avoid and the locations to pick jobs.


## Versions

Every app shows its version and deploy time at the bottom of the menu, with
a link to the commit; the start page shows it too. When a newer version has
been deployed since the app was opened, a bar offers "Update now", which
reloads the app with fresh files. A copy served straight from the folder
(for example with `scripts/serve.mjs`) says "Development version".

## Testing

```
npm test                          core, Drive backend, sign-in, versions, TMDB, SIMKL import, habits, jobs, jobs import helper, Daily Word, Arena (Node only)
python3 tests/e2e_movies.py       movie tracker in Chrome, demo mode
python3 tests/e2e_habits.py       habit tracker in Chrome, demo mode
python3 tests/e2e_jobs.py         jobs app in Chrome, demo mode
python3 tests/e2e_games.py        games / Daily Word in Chrome, demo mode, fixed date
python3 tests/e2e_arena.py        Arena (3D) in Chrome, demo mode
python3 tests/e2e_drive_flow.py   sign-in and Drive flow in Chrome
```

`npm test` also runs on every push before the deploy. The browser checks
need Python with Playwright and Chrome. They use
stand-ins for Google and TMDB, so they prove the app's own behaviour, not
that the real services answer the same way.

## Rules that keep the data safe

1. Never commit secrets or personal data: no TMDB key, no downloaded
   copies of the data, no real entries as test data.
2. Keep two-factor sign-in on for GitHub and Google.
3. No third-party libraries loaded at runtime. The one exception is
   Google's own sign-in script, which Google requires to be loaded from
   `accounts.google.com`.
4. The Google access token is kept in memory only. The only thing stored on
   the device is the account's email address (to skip the account chooser)
   and the ID of the data file.

## Good to know

- GitHub Pages may serve the previous version of a file for up to about ten
  minutes after a push; "Update now" fetches everything fresh.
- All apps share one web address, so they are not isolated from each other
  in the browser. That is fine while all the code is my own.
- Storage sits behind a three-function interface (`load`, `getRev`, `save`
  in `core/backend-*.js`). Moving to another storage service later means
  writing one new backend file.
- Titles and posters come from TMDB. This product uses the TMDB API but is
  not endorsed or certified by TMDB.
