# Architecture

Zero-build static PWA: vanilla ES modules, no framework, no npm, no backend.
GitHub Actions publishes the folder to the `gh-pages` branch, which GitHub Pages
serves. Everything the app knows lives in the browser's `localStorage`.

```
index.html              app shell (tab bar, sheet root, toast root)
css/app.css             design system — dark, phone-first, accent-driven
sw.js                   offline cache (bump CACHE on every release)
manifest.webmanifest    PWA metadata
js/
  app.js                boot, hash router, theme accent, rest-countdown bar
  exercises.js          shared exercise catalog (names, notes, Mux ids, jump tags)
  schemes.js            prescription builders: sr / time / wuws + formatting
  program.js            program registry + facade (getWeek, getDay, caching)
  programs/p15.js       15-Week Program definition
  programs/p12.js       12-Week Vert Code definition (exports its shared blocks)
  programs/p12plus.js   12-Week+ — reuses p12's plyo/core/cooldown blocks
  programs/rezero.js    Re:Zero — 4-day upper/lower, 3 lower phases, optional volleyball day
  volleyball.js         volleyball card numbers: last session, weekly totals
  state.js              localStorage store, schema v2 + migration, export/import
  schedule.js           calendar ↔ program-day mapping, weekday map, swaps
  completion.js         planned days, history index, completion cascade, edits
  registry.js           the program list (leaf module — keeps imports acyclic)
  deload.js             inserted deload weeks: program vs calendar index space
  analytics.js          jump volume by calendar week, spikes, deload advice
  report.js             program report: computed summary + raw records, as JSON
  dragsort.js           hold-to-drag reordering (pointer events, transform only)
  timers.js             stopwatch, countdowns, chime, wake lock
  video.js              in-app HLS player (native on iOS, hls.js elsewhere)
  charts.js             hand-rolled SVG charts
  util.js               h() DOM helper, toast, progress rings
  views/                day · programview · progress · settings · sheets
tests/                  fidelity · schedule · analytics · deload · fixes · organize
```

## Data model

### A program
A program module default-exports:

```js
{
  id, name, subtitle, weeks, phases, badges, daySlots, nutrition, notes,
  buildWeek(week) -> [ { d, title, kind, sections } x7 ]
}
```

A **section** is `{ title, tag, items }`; an **item** is
`{ ex, sch, rest, note?, opt?, ss?, side?, counter? }` where `sch` is
`sr(sets,reps)`, `time(sets,secs)` or `wuws(warmupSets,workingSets)`.

`program.js` wraps `buildWeek` with a cache and stamps identity onto each day:
`{ pid, week, d, id: "w3d6" }`. To add a program: write the module, add it to
`PROGRAM_LIST`, done — state, schedule, progress and the browser adapt.

### Saved state (schema v2)

```js
{
  version: 2,
  activeProgram: 'p15',          // the Today tab follows this
  programs: {
    p15: {
      started, startedAt,
      setup:   { anchorDate, anchorDay, rolloverHour, dayMap, weekStart, easyStart,
                 mapHistory: [ { from: week, map } ],   // usual week, from that week on
                 weekMaps:   { [week]: map },          // one week arranged differently
                 weekSwaps,                            // older one-off swaps (still read)
                 deloads },
      days:    { "w3d6": DayRecord },
      fatigue: [ { week, rating, at } ],
      runs:    [ { startedAt, endedAt, setup, days, fatigue } ],  // put aside by Restart
    },
    p12: { ... },
  },
  session:  { pid, dayId, startedAt, pausedAt, pausedMs } | null,
  settings: { accent, sound, autoRest, wakeLock, durOv, restOv, ... },
  onboarded: true,
}
```

`DayRecord` holds both what you *did* and how you *changed* the day:

```js
{
  status: 'done'|'skipped'|null, auto: true,   // auto = back-filled "assumed done"
  ex: { "s0i2": { sets: [{done, weight, reps}], alt, mode } },
  plan: {                                       // per-day customisation
    secOrder: [1,0,2],                          // section order
    exOrder:  { "0": [2,0,1] },                 // item order within a section
    ex: { "s0i2": { sets, reps, secs, wu, ws, rest, skipped } },
  },
  note, skipReason, cardioDone, startedAt, elapsedMs, contacts
}
```

A v1 save (single program) migrates automatically into `programs.p15` on load.

## Layout versions

A program may change what sits inside its sessions. It then sets
`layoutVersion` and keeps the old builder in `legacyBuilds[lv]`. On load and on
import, `freezeLayouts()` (state.js) stamps every existing day record — this run
and earlier runs — with `lv` (the layout it was logged on) and records
`setup.layoutV`. `getDay(pid, id, lv?)` builds a stamped day from its own
layout; unstamped days use the current one. Day records are keyed by position
(`s2i0`), so this is what keeps old logs on the right exercise. A record that
was only opened (no status, no logged sets, no edits) is left unstamped and
moves to the new layout. Re:Zero: v1 → v2 (short upper warm-up/rehab, core on
Lower B, volleyball day), v2 → v3 (Upper A reorder, cable lateral raise gone),
v3 → v4 (back squat and hip thrust 3 sets, pogos on a timer). A program can also
set `defaultWeekStart`; a running program with no saved week is pinned to
`previousDefaultDayMap` when the default week changes, so no day moves.

## Repeat blocks

"Repeat this week" reuses the deload block machinery: a block with
`repeat: true, d0: 1`, `week` = the week copied, `at` = where it is spliced in
(the start of the following week, or this week). Repeat days are never light,
never count as a deload for the deload advice, and removing one never moves
records back.

## Key rules

**Out-of-range dates are explicit, never clamped.** `todayIndex()` clamps so
browsing always lands on a real day, but a clamped index is *not* today. Any
code that calls a day "today" must first check `programStatus(pid)`, which
returns `before` (with `daysUntil`), `active`, or `over`. Silently clamping a
future anchor to Day 1 is what once made the app display the wrong date.

**The displayed day is pinned to the real weekday.** `setup.dayMap` maps program
day 1–7 → weekday 0–6. Today's slot is looked up from today's actual weekday; the
anchor only decides which *week*. A rollover hour (default 4 AM) keeps 1 AM
sessions on the previous day. `weekSwaps[week]` exchanges two slots for one week
without touching the standing schedule.

**Planned vs prescribed.** `plannedDay(pid, dayId)` layers the day's `plan` over
the program's prescription and returns ordered sections and entries. Everything
downstream (rendering, completion, stats) reads the *planned* day, so an edited
day behaves consistently everywhere.

**Edit scope.** `isLiveDay(pid, dayId)` is true for the active program's today or
any day with a running session. Live days save immediately at day scope with no
prompt. Other days offer day-or-phase; phase scope writes the same override to
that day-slot across the phase's weeks, skipping days already completed.

**A skipped set is settled, not done.** `exerciseDone()` counts done *plus*
skipped sets against the prescription, so an exercise finishes without the set
you skipped, while `exerciseSetsDone()` — the number every statistic uses —
still counts only real work. `buildHistoryIndex()` drops skipped sets outright,
so they can never become volume, a PR or a last-session number.

**Completion cascade.** A set is done when ticked; an exercise when all its sets
are; a day when every required (non-optional, non-skipped) exercise is; a week
when all seven days are closed. Partial work stays partial — one ticked set counts
as exactly one set in every statistic.

**Progression is per exercise, across every program.** Ticking a set stamps
`loggedAt`, and the history index orders records by that real time (falling back
to the day's calendar date). `lastSessionFor(exId, {pid, dayId})` returns the
most recent session of that exercise *anywhere*, excluding the day being viewed —
so weights carry between programs and a bad anchor cannot hide history. Logging
on a back-filled ("assumed done") day clears that flag so the work counts.

**Progressive overload.** The "add weight" hint fires only when the last session
had *all working sets* done and weight-logged. Warm-ups are excluded.

**Sticky timer overrides** live in `settings.durOv` / `settings.restOv`, keyed
`exId@prescribedValue`. When the program itself progresses a duration the key
changes, so the new prescription automatically wins.

**A program index is a calendar position.** `index = (week - 1) * 7 + p`, where
`p = 0` is the weekday your week starts on (`setup.weekStart`, falling back to
Day 1's weekday). `idToIndex` / `indexToId` translate between a position and the
day id of the session sitting there, using your arrangement — so any session
can be on any day, and every "before today" comparison is real-time order. Day
ids (`w3d7`) name *content* and never change meaning; `dayIdsForScope` reads the
slot from the id, and deload blocks freeze `slots[]` at insert time.

**An inserted deload is a calendar-space shift, never a content change.**
`js/deload.js` holds the blocks — `{ id, week, at, d0 }` — and the two index
spaces: a *program index* (0…totalDays-1, never moves) and a *calendar index*
(the same plus 7 slots per block). `calIndexOf()` maps one way, `slotAtCal()`
the other, and `dateForIndex()` in `js/schedule.js` composes them, so every
existing caller shifts for free. A block owns all seven calendar slots of the
week it interrupts: slots from `d0` on are deload sessions (the same weekday's
session through `deloadSections()`), and the earlier ones hold the days you had
already trained, moved across on insert so the replayed week starts clean.
Because the block is exactly one calendar week, every weekday alignment — the
day map, week swaps, `progOffset` — survives untouched. `totalDays()` never
changes, which is why completion percentages can't move.

**Jump volume is bucketed by the calendar, not by program weeks.** The two
programs number their weeks differently, so `js/analytics.js` buckets ground
contacts into real Monday-to-Sunday weeks — that is what lets plyo from either
program land in the same bar. A completed set counts
`reps × EX[ex].contacts × (side ? 2 : 1)`, with logged reps preferred over
prescribed ones; a tapped Freestyle block counts its real contacts instead.
`spikeCheck()` flags a week more than 30% above the previous one once it clears
a floor, so small numbers never nag. It reads the same memoised `historyIndex()`
everything else uses and memoises its own result on `store.rev()`.

## Performance rules

This app is used mid-set on a phone. Three rules protect that:

1. **Index, don't scan.** `historyIndex()` walks every logged day of every
   program once per state change and indexes by exercise. Cards read the index —
   never the program — for prefill, last-session lines and hints.
2. **Update the smallest thing.** Ticking a set, typing a weight, using a stepper
   or the contact counter calls `refreshCard()` (or mutates one text node), not a
   full re-render. Full re-renders are reserved for navigation and structural
   changes such as reordering.
3. **Cache and defer.** Week building, `plannedDay()` and `dayExercises()` are
   cached (`Map` / `WeakMap`, invalidated by `store.rev()`); cards use
   `content-visibility: auto`; video uses `preload="none"` and hls.js is loaded
   lazily and never on iOS.

`tests/e2e` asserts a heavy day renders in well under 1200 ms and a set tick in
under 250 ms; regressions fail the build. Current CI numbers: ~16 ms and ~11 ms.

## Video

Videos are Mux HLS (`.m3u8`). iOS Safari plays HLS natively in
`<video playsinline>`; other browsers get hls.js from a CDN, loaded only when
needed. Posters come from `image.mux.com/<id>/thumbnail.jpg`. Video is the only
part of the app that needs a network connection — everything else works offline.

## Testing

```bash
node tests/fidelity.mjs      # encoded programs vs the source tables
node tests/schedule.mjs      # anchors, future starts, finished programs
node tests/analytics.mjs     # jump volume bucketing, multipliers, spike warning
node tests/deload.mjs        # deload blocks, the calendar shift, boundaries
python3 -m http.server 8080  # then drive with Playwright at 390×844
```

The fidelity suite is the guard against silently corrupting a program's
prescription while refactoring; add a spot-check whenever you touch program data.
