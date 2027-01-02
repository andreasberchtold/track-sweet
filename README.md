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
    daily-word/          a five-letter word to guess every day, English and German
    sudoku/              the classic number puzzle, four difficulties
    bloom/               Word Bloom: words from seven letters, German and English
    town/                Pocket Town, a 3D city builder in real time
    arena/               3D action RPG: five worlds, gear, bosses
      worlds/              one file per world, loaded when you go there
    warhorn/             Warhorn, an army on a road: recruit or fight
    lib/three/           three.js (3D engine, MIT licence), copied in
  _template/           starting point for a new app
scripts/
  serve.mjs            local web server for trying things out
  new-app.mjs          creates a new app from the template
  simkl-export.mjs     downloads my SIMKL lists for the import
  make-icons.py        draws home-screen icons (optional, needs Pillow)
  daily-word-lists.py  builds the Daily Word word lists (English guesses, German)
  word-bloom-lists.py  builds the Word Bloom word lists and daily letters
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

The games follow the device's light or dark mode. Light mode in the menu
has one switch per game (setting `light-<game id>`) that keeps that game
light even when the device is dark; the start screen keeps following the
device. Arena (always dark by default) gets light panels and chips over
its scene, and has the same switch in its own settings.

**Daily Word.** One five-letter word per day in English and one in German
(the switch at the top, which stays on the last one played), the same on
every device, changing at midnight local time. Six guesses; green is the right letter in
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

German (`words-de.js`): Ä, Ö and Ü are letters of their own with keys of
their own, ß is typed and counted as SS (as in Word Bloom). 949 well-known
words as answers (a little over two and a half years), taken from Word
Bloom's German list (dictionary entries, no plurals, names or rude words)
and checked by hand; about 4,500 words and forms are accepted as guesses,
from the igerman98 hunspell dictionary. Both are made by
`scripts/daily-word-lists.py de` (see the script for the sources). Each
language has its own statistics and streak; the shared result says "Daily
Word DE".

**Sudoku.** The classic 9 × 9 puzzle. Choose Easy, Medium, Hard or
Expert; every puzzle is new, has exactly one solution, and is checked for
the steps it needs (easy and medium only ever need one obvious step at a
time, hard needs pairs or pointing at least once, expert more). Tap a
square, then a number on the three-by-three pad below the board. A wrong
number turns red and counts as a mistake. "Notes" switches the pad to
small pencil marks; placing a number clears it from the notes around it.
"Undo", "Erase" and "Hint" (fills the chosen square, or the easiest one)
are next to the pad. Number help (on by default; menu → Sudoku) shows on
each key how many of that number are still to place, greys a number out
once all nine are in, and lights up the same number on the board when you
choose a square; switched off, the pad and board stay plain. The clock stops when you tap it (the board is hidden),
when you switch away, and while a panel is open. On a PC: arrow keys,
1 to 9, Backspace, N for notes, Space to pause, Ctrl+Z. Everything fits on
the screen without scrolling, on a phone held either way and on a PC.
The game is saved as you play (id `sudoku-game`), so it can be finished
later or on another device. Statistics (id `sudoku-stats`), for all
difficulties or one: solved, share of started puzzles finished, best,
average and last-10 average time, perfect games (no mistakes, no hints),
mistakes and hints per game, days in a row with a solved puzzle, total
time, and the times of the last ten games. The rules, the puzzle maker
(`grade()` solves like a person to judge the difficulty) and the
statistics are in `sudoku/logic.js`, tested in Node.

**Word Bloom.** Seven letters in a honeycomb: one in the middle, six
around it. Find as many words as you can that use the middle letter and
only these letters (each as often as you like), at least four letters
long. One puzzle a day in German and one in English (DE/EN at the top,
the choice is kept). German has Ä, Ö and Ü as letters of their own; ß is
written SS. Only dictionary entries count: no plurals or other forms, no
names or abbreviations.

- Points: 1 for a four-letter word, one per letter for longer ones, and 7
  more for a word with all seven letters (a "bloom", marked in the lists).
  Ranks go by the share of the puzzle's points: Beginner, Good start,
  Moving up, Good, Solid, Nice, Great, Amazing, Genius (70 %), and
  Perfect for every word.
- Type on the honeycomb or the keyboard (Enter, Backspace, Space
  shuffles). A tapped letter gives a little and the phone buzzes briefly,
  like its keyboard (where the browser allows it: not on iPhones); a word
  that does not count shakes with a double buzz. A word with all seven
  letters gets a party: confetti from the honeycomb, a wave through its
  hexagons, a "Bloom!" banner with the word and points, and a happy buzz
  (only the banner when the device asks for less motion).
  The shuffle button reorders the letters around the middle; the counts button shows how
  many words there are by first letter and length, and how many of them
  are still to find.
- Meanings: in the list of your words (tap the words line), tap a word to
  see what it means, looked up on Wiktionary when you ask (German words
  on the German Wiktionary, or the English one's German entry if it has
  none; English words on the English Wiktionary), with a link to the
  page. A word written with SS shows both spellings if both exist
  (MASSE: Masse and Maße). Needs a connection; `bloom/define.js`.
- Earlier puzzles (the calendar button), from puzzle #1 on 1 December 2026:
  play on as long as you have not looked at the solution; "Show the
  solution" lists every word (the missed ones greyed) and ends that
  puzzle. With the number of puzzles played, words found, Genius days and
  days in a row.
- Progress is saved per language and day (id `bloom-<lang>-<date>`), so a
  puzzle started on the phone can be finished on the PC. The card shows
  today's rank in both languages.
- Word lists (`bloom/words-de.js`, `words-en.js`, only words that can ever
  be played) and the letters of every day for five years
  (`bloom/puzzles.js`) are made by `scripts/word-bloom-lists.py`. German:
  the single words of OpenThesaurus, less the plurals it lists, checked
  with the igerman98 hunspell rules. English: the base forms of the en_US
  hunspell dictionary that WordNet or the 50,000 most used words know.
  Each puzzle has a well-known word with all seven letters and about 15
  to 110 words; no letter set comes back within a year. Sources and licences in
  `bloom/LICENSE-words.txt`. Rules in `bloom/logic.js`, tested in Node.

**Pocket Town** (3D city builder). Full screen. A small modern town that
grows in real time: a build takes from five minutes to eight hours, and
the town keeps working while the game is closed, so it is made for
dropping in a few times a day.

- Roads: lay them by dragging (10 coins a tile, a little more where a tree
  is cleared); a building only works when it touches a road that reaches
  the town hall (a red mark shows those that do not). Tap a road tile in
  "Remove" mode to take it away.
- Buildings, each with three levels: homes (house, townhouses,
  apartments, residential tower) bring residents; workplaces give jobs
  (workshop: materials, factory: goods, corner shop and supermarket sell
  goods for coins, office: coins); power (wind turbine, power plant) and
  water (water tower, waterworks); services (park, school, clinic, police
  and fire station, each covering a number of residents); decorations
  (ready at once). Non-square buildings can be turned when placing; every
  building faces the road next to it.
- Moving: "Move" in a building's panel (the town hall too) picks it up;
  drag it or tap the new spot, turn it if it is not square, then "Move
  here". Free, apart from trees cleared under the new spot; it keeps its
  level, and a build or upgrade goes on.
- Resources: coins, materials and goods are kept; power and water are
  capacity. Residents pay taxes, work in the workplaces (six in ten work;
  fewer workers, less output) and move in while happiness is above 55 %
  and there are homes. Happiness comes from services, jobs, power and
  water (the Town screen shows each part); an unhappy town loses residents
  slowly, but nothing breaks.
- Builders: two at the start, one more with each town hall level (the
  town hall needs 50 and 200 residents to grow). Speed-ups finish a build
  at once; goals give them.
- Titles with the population (hamlet, village 25, town 80, city 250,
  metropolis 600) unlock buildings.
- Goals: the first ones, one at a time, teach the game; then three at a
  time (build, upgrade, grow, be happy, deliver goods or materials, buy
  land), each with coins and materials, every third with a speed-up.
- Land: the map is 36 × 36 tiles in plots of 6 × 6 with a lake, a river
  and woods; you start with the four plots in the middle and buy the ones
  next to yours, each dearer than the last.
- Time of day follows the real clock: dawn, daylight, dusk and night with
  lit windows and street lamps. Cars drive on the roads, factories smoke,
  turbines turn.
- Coming back after a while: "Welcome back" says what was made and what
  was finished. Drag to look around, pinch or scroll to zoom, two fingers
  (or the right mouse button, Q and E) to turn.

Saved as one entry (collection `plays`, id `town-save`), so phone and PC
share the town. The rules (catalogue, economy, goals, land, simulating the
time away) are in `town/rules.js`, tested in Node; the 3D view is
`town/scene.js` and the buildings `town/models.js`, made from simple
shapes with vertex colours so the whole town draws in a few meshes.

**Arena** (3D action RPG). Full screen, with its own "‹ Games" button.
A new game starts with choosing your hero: male or female, skin, hair and
hair colour, eyes, beard, human or elf ears, glasses (changed later under
Settings → Change your hero).
The mage attacks the nearest enemy in range by itself; you steer with WASD
or the arrow keys (physical keys, so the same on QWERTZ), or drag anywhere
for a joystick under your finger.

Worlds. Five worlds, each with its own look, light, enemies and boss:

| World | Levels | Enemies | Boss |
| --- | --- | --- | --- |
| Whispering Forest | 1 to 12 | slimes, boars, golems | Thornback |
| Desert Ruins | 13 to 20 | scorpions, mummies, cobras (spit) | The Sand Pharaoh |
| Frozen Peaks | 21 to 28 | ice wolves, yetis, frost wisps (shoot) | The Frost Titan |
| Haunted Swamp | 29 to 36 | skeletons, bog lurkers, ghosts (shoot) | The Bog Lich |
| Volcanic Wastes | 37 to 45 | ash hounds, lava golems, fire imps (shoot) | The Magma Lord |

Every world has a safe clearing in the middle and three rings of camps
that get harder outwards. No world is round: each has its own outline (the
forest gently uneven, the desert long, the frozen peaks three-cornered,
the swamp ragged, the volcano an egg), and ends in a wall of its own rock (tall on the
far side, low on the side towards the camera, so it never hides the
hero). The ground is broken up by cliff ridges you walk
around, big rocks, a river (a shallow stream into a palm oasis in the
desert, lava in the volcano) with one bridge that ends in a lake, and a landmark (an ancient
oak, a stepped temple, a heart of ice, a ruined tower, a glowing crater).
Six treasure chests per world are tucked behind ridges, next to the
landmark, by the lake and on the far bank of the river; walk up to one to
open it (a rare or epic item and gold). Enemies wait in their camp and only fight when
you come close or hit them (the whole camp wakes up). Their level is
coloured by how they compare to you (grey easy, white even, orange hard,
red deadly). Some enemies shoot: their shots fly straight, so moving dodges
them.

The camera stands back as far as needed for about 7 m around the hero to
be on screen (5 m with a melee weapon): further on a tall phone screen than
on a wide PC screen, and a bit further during a boss fight. Enemies that are
after you but off screen show as small red arrows at the edge (orange for a
boss).

Big numbers are written short everywhere (damage, health, gold, prices):
up to 9999 as they are, then 12.4K, 3.1M, 7B (`format.js`).

Chasing: an enemy that is after you keeps going. The longer it cannot
reach you, the angrier it gets (it glows red) and the faster it runs, up
to a bit more than twice its speed, so it catches up with a hero who
keeps running away while shooting. An enemy gives up only when you are really gone (more than
24 m away for 3 seconds) or back in the safe clearing (2 seconds; enemies
stop at its edge). It then walks home with the damage it has taken, can be
attacked again on the way (coming close wakes it again), and heals only
once it is back at its camp. Defeated enemies come back after 45 seconds
(bosses after 2 minutes), once you are a few steps away; a quiet "↻ 32 s"
at the camp shows when.

The boss of each world waits on a plateau at the edge, ringed by cliffs
with one pass in from the side, in front of the gate to the next world.
It ignores you until you step into its ring of standing stones; then the
ring is sealed (a glowing wall) until one of you falls. Every move is
shown on the ground before it lands, so it can be dodged, and moves come in
a shuffled order (never the same one twice in a row). Shared moves: slams
(a red circle fills, step out), novas around the boss, charges along a
marked strip (a boss that charges into nothing is dazed for a moment and
takes 50 % more damage), bursts and volleys of shots, minions, teleports,
and pools that slow or burn. Each ring has its own floor and props, and
each boss its own moves around them:

| Boss | Ring | Its own moves |
| --- | --- | --- |
| Thornback | mossy paving, tree stumps | charges a lot (lure it into a stump), lines of thorns burst from the ground |
| The Sand Pharaoh | sandstone tiles round a sun disc, broken pillars | a sunbeam that sweeps round the ring (hide behind a pillar), falling rocks |
| The Frost Titan | cracked ice, ice crystals | frost breath in a cone (hurts and slows; crystals block it), falling icicles |
| The Bog Lich | mud with a glowing rune circle, graves | ghostly orbs that follow you, skeletons that climb out of the graves |
| The Magma Lord | obsidian with lava cracks, basalt vents | the vents erupt, meteors leave lava, at the end the edge of the ring melts |

Props are cover: they stop shots, beams and breath, and a boss that charges
into one smashes it and is stunned (and takes 50 % more damage) for almost
three seconds. They stand again when a fight starts over. At two thirds and
one third of its health the boss gets faster, calls help, opens the new
phase with one of its new moves and then mixes them in. Beating a boss for
the first time opens the gate. The forest's clearing has a stone circle
with a gate to every world (lit once opened), and every other world has a
gate home in its clearing.

Map: the corner shows about 30 m around the hero; tap it (or M) for the
whole world. Only what you have walked near is shown, saved per world:
cliffs, water, the bridge, camps, chests not yet opened, gates and the
boss.

Elites: about one enemy in twelve is an elite: bigger, with a gold ring
and a star on its level, three times the health, harder hits, three times
the gold and experience, and a good chance of a rare or better item. Each
has one trait, announced when it wakes: swift (60 % faster), armoured
(takes half damage), splitting (two smaller copies when it falls), healer
(heals its camp now and then), vampiric (heals from the damage it deals)
or explosive (leaves a blast behind when it falls; step out of the red
circle).

Perks: every 5 levels you choose one of three perks (a badge on the Hero
button shows how many are waiting; "Choose later" keeps them, and the
Stats tab has "Choose a perk"). Sixteen perks with three ranks each:
power, attack speed, health, regeneration, move speed, critical hits,
healing on kills, more damage to bosses and elites, gold, experience,
luck, range, splash, less damage taken, thorns and a second wind that
heals you once at low health. The merchant lets you choose them all again
for gold (25 × your level).

Daily dungeon: the moment the forest's boss is beaten, a portal at the
south of the forest clearing opens (and stays open in New Game+, with the
creatures of every world). It leads to the dungeon of the day: the same for
everyone on a day, new the next (`dungeon.js`). It is a short run of about
five minutes through walled rooms and corridors with the creatures of one
of the worlds you have opened, a hidden treasure room (its chest opens
once a day), and that world's boss in the last room. Every day has one
twist: swarm (twice as many enemies), frenzy (enemies 40 % faster), no
healing, champions (every enemy an elite), glass cannon (everyone deals
double damage) or darkness. Enemies do not come back, and the clock runs
from the first step. Beating the boss stops the clock, records the time
(best of the day and best ever, shown on the portal), drops two items and
opens the way out. The boss's gold and experience are smaller than a
world boss's, since it can be fought on every run. Falling or leaving
ends the run; what you found is kept.

New Game+: after beating the last boss, start the same five worlds again
(offered right away, through the portal that opens behind the Magma Lord,
or in the settings; if another screen is open when the boss falls, such
as a perk to choose, the question waits until it closes). Every enemy and boss is
45 levels stronger per round, their gear is stronger ("NG+1", stats ×1.8,
more each round), and bosses and chests come back. Level, gold, weapons
and equipment are kept. New Game+ 9 is the last round: when its Magma Lord
falls, "You finished Arena!" says so, the portal's place holds an arch that
stays shut ("The last round: You finished the game"), and the settings say
so instead of offering another round. Playing on is still possible.

The hero keeps levelling through every round (up to level 500; the last
round's Magma Lord is level 453). Up to level 50 enemies grow a little
faster than the hero, which gear and upgrades make up for; past that
everything grows more slowly, so numbers stay readable, and enemies only a
little faster than the hero: each round is somewhat harder (mostly tougher,
a little harder hitting), about as much as its stronger gear and weapon
tiers help. Perk choices stop at level 240, when every perk is at its top
rank. (Before, the hero stopped at level 150 while enemies kept growing,
so from the middle of the fourth round bosses killed in one or two hits.)

Hero screen ("Hero", or I). Gameplay only, in three tabs; ✕, Esc or a tap
beside it closes it (the same for the merchant and the settings). The
screens keep their size; only their content scrolls.
"Equipment" shows the hero as a 3D figure (drag to turn it) above five
slots (weapon, hat, robe, boots, amulet) and per slot what you own. Equipment has a rarity (common, rare, epic, legendary) and
fixed stats (health, power, attack speed, move speed, regeneration, luck),
shown against what you wear in green and red. Every item also changes how
the mage looks. Weapons are upgraded here: the card shows the tier and
exactly what the next step gives in numbers (damage per hit, attacks per
second, damage per second against one enemy and against a group, and on
some steps one more target, a bigger splash or one more lightning jump,
marked "New"), and an upgrade gets a flash, sparks, a chime and the new
numbers counting up. Below it: mastery and the skill choice, the rune
socket and the runes in the bag, and all your weapons to compare. "Looks" lets any
item you own lend its look to a slot, or show no hat or no amulet; the 3D
figure stays in view while the options scroll. "Stats" shows the hero's
numbers with the weapon in hand, bonuses from equipment and
progress.

Weapons. Staffs attack from 9 m. Melee weapons hit harder and block part
of the damage you take (or dodge it), but you have to stand next to the
enemy. Each weapon has a role; the Hero screen lists everything you own with
two comparable numbers, damage per second against one enemy and against a
group of five, and a star on the best of each.

| Weapon | Role | Found |
| --- | --- | --- |
| Apprentice staff | all-rounder: quick bolts | from the start |
| Twin staff | bolts at 2 to 5 enemies at once | boars (forest) |
| Ember staff | fireballs with splash damage | golems (forest) |
| Storm staff | lightning that jumps between enemies | golems (forest) |
| Iron sword | duels: most damage to one enemy, blocks 20 to 30 % | the merchant (60 gold) |
| War axe | wide swings for groups, blocks 15 to 25 % | boars (forest) |
| Stone hammer | slow blows, shockwave, pushes back, blocks 10 to 20 % | golems (forest) |
| Desert spear | long reach (3.5 m), hits a line of enemies | mummies (desert) |
| Frost staff | slows every enemy it hits | yetis (frozen peaks) |
| Venom daggers | very fast stabs that poison, dodges hits | bog lurkers (swamp) |
| Ember flail | spins and hits everything around | lava golems (volcano) |
| Thornback's briar | quick cuts that bleed | Thornback |
| Pharaoh's sunstaff | a beam through every enemy in a line | the Sand Pharaoh |
| Glacier maul | shockwaves that slow | the Frost Titan |
| Soul reaper | wide reaps that heal you | the Bog Lich |
| Magma staff | huge fireballs that leave enemies burning | the Magma Lord |

How a weapon grows (`weapons.js`):

- Upgrades: gold, +15 % damage per step, and on some steps one more
  target, a bigger splash or another jump. Up to +10 at first; a higher
  tier raises the limit by one every three tiers, and steps past +10 also
  need star shards (from elites, bosses, chests and the daily dungeon).
  Prices grow with the tier about as fast as the gold enemies give, so a
  first weapon to +10 takes some 350 kills in any world or round.
  Catching up is cheap: steps up to the level of your best other weapon
  cost a quarter (and half the shards), so switching weapons does not
  throw away what you invested, about 90 kills for another +10.
- Tiers: every world drops stronger copies of the weapons you have (forest
  tier 1 to volcano tier 5, five more per New Game+ round), more often from
  elites and for the weapons in your hands. A copy lifts your weapon to its
  tier (+8 % damage per tier) and keeps its upgrades, mastery and rune.
  Bosses drop their signature weapon a quarter of the time at first,
  likelier with every try, and again at a higher tier in New Game+.
- Mastery: every enemy defeated with a weapon counts (elites and bosses
  more); each level gives +2 % damage, up to 10. At mastery 3 you choose
  one of the weapon's two skills (for example the hammer's Earthquake or
  Stunning blows), which grows at mastery 6 and 10 and can be switched any
  time.
- Runes: one socket per weapon. Fire (burning), frost (slows), blood
  (heals from damage), swift, might, keen (critical hits) and guard, in
  three grades; three of a grade make one of the next. Runes come from
  elites, bosses, chests and the daily dungeon.
- Two weapons in hand: the button next to the weapon at the bottom left (or
  Q) switches to the second one, for example a staff for groups and a
  sword for the boss.

Saves from before tiers (version 4 and older) get every weapon at the
forest's tier of the round they are in, mastery from their upgrades (so a
+10 weapon can pick its skill right away), and the best weapon of the other
kind as the second weapon.

Loot. Enemies drop equipment now and then (a beam of light in the rarity's
colour; walk close to pick it up), bosses always drop a rare or epic piece
and sometimes their legendary (more likely each time it does not come). A
second copy of something you own is sold on the spot. The merchant in the
forest clearing (E, or the button when you stand next to him) sells common
and rare gear from every world you have opened (of the current New Game+
round) and a sword.

Settings (⚙, or Esc). Sound effects, the map, full screen, changing your
hero, savegames (export, load, reset), New Game+ once it is open, and
leaving. At zero
health you wake up in the clearing of the world you are in; nothing is lost.

Saving: position, world and progress are saved when leaving the game, when
switching away, after level-ups, finds and boss fights, and every 20
seconds while moving (collection `plays`, id `arena-save`; the sound and
map settings are app settings, so a reset keeps them). "Export savegame"
writes a JSON file with everything and "Load savegame" jumps to the point in
such a file, for example to test a later world. Saves are checked on
loading (`save.js`), so older saves (versions 1 and 2, before worlds, gear,
chests and New Game+) and hand-edited files load safely.

How it is built: plain shapes in code, no model, image or sound files. The
textures (grass, sand, snow, mud, ash, rock, bark, leaves, water, lava) are
drawn in code too (`worlds/textures.js`); water and lava drift, and grass,
flowers and trees sway in the wind. Rules
without 3D (all tested in Node): `logic.js` (levels, enemies, camps,
targets), `stats.js` (the hero's numbers from level, gear and weapon, and the damage per second used to compare weapons),
`weapons.js`, `gear.js` (the item catalog, drops, prices, New Game+
items), `save.js`, `layout.js` (each world's cliffs, river, rocks,
landmark, chests and boss plateau, seeded and checked to be reachable),
`worlds/index.js` (the list of worlds and where gates are), `perks.js`,
`elites.js` and `dungeon.js` (the day's dungeon, twist, rooms and records;
its look is `worlds/dungeon.js`). A world's
outline is a list of distances from the middle all the way round
(`layout.edge`); the hero, enemies, camps, decorations, the ground and the
edge wall all follow it. The boss fights
are in `bossfight.js` (moves, phases, warnings, the sealed ring), the
floor and props of each ring in `worlds/arenas.js`. 3D:
`herofigure.js` (the hero: the person from `appearance.js` and the gear's
looks, merged into a few meshes), `models.js` (hats, weapons, effects,
chests; merging a figure's parts into one mesh per material, so an enemy
costs two to six draw calls), `preview.js` (the turnable hero figure),
`looks.js` (choosing looks and the hero), `worlds/common.js` (ground, the terrain from the
layout, instanced decorations, particles, gates, the boss arena, the
merchant) and
one file per world (`worlds/forest.js`, ...) with its scene, enemy figures
and boss. Screens: `herosheet.js`, `shop.js`, `settings.js` (shared pieces
in `ui.js`); `hud.js` is what is drawn over the 3D view (bars, banners,
damage numbers, edge arrows). Also `input.js`, `minimap.js`, `sfx.js`
(sounds made with Web Audio) and `game.js` (the loop and the rules in
play). Only the world you are in is loaded: its file is
imported when you travel there and the previous world's scene is freed.
Trees, rocks and the like are instanced meshes (one draw call per kind), and
enemies far away are neither updated nor drawn; a world needs about 100 to
200 draw calls. The picture's sharpness follows the device: it starts at
the screen's pixel ratio (up to 1.75) and steps down when the frame rate
drops below about 45, up again when there is room. While a screen is open
the world behind it is drawn once, not every frame. Glows on the ground
stand in for extra lights, which would make every surface more costly. The start screen only loads `summary.js`, so the 3D engine
(about 700 KB) is loaded when the game is opened. three.js r170 is in
`apps/games/lib/three/`; to update it, replace `three.module.min.js` with
the file of the same name from a newer release's `build/` folder.

To add a world: copy a world file, give it its own `look`, `kinds`,
`zoneKinds`, `boss` (with its `kit` of moves) and `build(scene, layout)`,
add it to `WORLDS` in
`worlds/index.js` and its items to `TABLE` in `gear.js`.

To add a game: create `apps/games/<id>/game.js` exporting
`mount({ root, store, shell, today })` (may return a clean-up function) and
`summary({ store, today })` (the line on its card), then add it to `GAMES`
in `apps/games/app.js` (with `info` pointing to a small module that only
exports `summary`, if the game is big, and `fullscreen: true` if it covers
the whole screen; it then gets `leave()` to go back). Bigger libraries (for example three.js for 3D) are
copied into the game's folder as an ES module file, since there is no build
step.

**Warhorn** (an army on a road). Full screen. The army marches up the road
and shoots by itself; you only move it left and right (drag anywhere, or
the arrow keys or A and D). Everything worth having stands on one side and
the horde comes down the other, so each encounter asks the same question:
build the army, or stop what is coming?

- Gates add the number they show. Arrows fill them up to their top (the bar;
  gold is full, more arrows are wasted). Red ones cost soldiers until they
  are shot above zero, violet ones multiply the army. Crates must be shot
  open before you reach them: a better bow, soldiers, a war drum (+20%
  shots), shields (each takes one hit) or a catapult (hits the nearest
  crowd on either side). Running into a closed crate costs soldiers.
- The horde: grunts, quick runners, shield bearers and brutes. They come down
  their side and then go for the army, so dodging them does not work.
- Every stage ends with a boss. It marks the strip it will hit in red first,
  calls helpers, charges, and comes closer all the time, while recruiting
  gates keep passing on the side it is not on. Four regions of ten stages,
  the tenth with the big boss; after stage 40 they come round again, harder.
- Coins buy six upgrades in camp. A lost battle keeps its coins; a stage won
  before pays 40%. Stage 5 opens the endless march (the same toughness for
  everyone's record, rising with every encounter).
- The save is one entry in "plays" (`warhorn-save`), written after each
  battle and each purchase. A battle under way is not saved: leaving it
  counts as lost.

How it is balanced: `battle.js` is the whole battle without graphics, so bots
can play it (`autoplay`). Each encounter offers a little more to shoot than
there is time for, measured against the army expected by then. At equal
strength the bot that weighs both sides wins about two in three, and the
ones that only build or only fight almost never; `tests/warhorn.test.mjs`
checks that, and that the coins carry a player through the campaign. To
change the difficulty: `toughness()` in `battle.js`, prices and
`coinScale()` in `rules.js`.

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
npm test                          core, Drive backend, sign-in, versions, TMDB, SIMKL import, habits, jobs, jobs import helper, Daily Word, Sudoku, Word Bloom, Pocket Town, Arena (Node only)
python3 tests/e2e_movies.py       movie tracker in Chrome, demo mode
python3 tests/e2e_habits.py       habit tracker in Chrome, demo mode
python3 tests/e2e_jobs.py         jobs app in Chrome, demo mode
python3 tests/e2e_games.py        games / Daily Word and Sudoku in Chrome, demo mode, fixed date
python3 tests/e2e_bloom.py        Word Bloom in Chrome, demo mode, fixed date
python3 tests/e2e_arena.py        Arena (3D) in Chrome, demo mode
python3 tests/e2e_town.py         Pocket Town (3D) in Chrome, demo mode
python3 tests/e2e_warhorn.py      Warhorn (3D) in Chrome, demo mode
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
