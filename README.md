# Hamad's Training

A phone-first, offline-capable training app. Two full programs encoded exactly
from their source tables, with progress tracking, timers, weight logging,
in-app exercise videos and a progress dashboard.
No backend, no login — everything lives on your phone.

**Open it:** https://hamadalsoqaih.github.io/training-program/
In Safari: **Share → Add to Home Screen** for a full-screen app that works
offline at the gym.

## Programs

| Program | Length | What it is |
|---|---|---|
| **15-Week Program** (hidden) | 15 weeks · 4 phases | Volleyball strength, plyometrics & shoulder rehab |
| **12-Week Vert Code** (hidden) | 12 weeks · 4 phases | another program on the same weekly template |
| **12-Week+** (hidden) | 12 weeks · 4 phases | Plyo + strength day + push/pull twice a week + shoulder rehab |
| **Re:Zero** | 12 weeks · 3 phases | 4-day upper/lower · push/pull + shoulder rehab · lower body tolerance → power · optional volleyball day from Week 2 |

Only **Re:Zero** is offered in the app (and is the default). The other three are
hidden, not removed: they stay registered (`PROGRAM_LIST`) so any data logged on
them still loads; `VISIBLE_PROGRAMS` in `js/registry.js` is what the pickers show.

Each program brings its own weekday layout (12-Week+ runs Friday → Thursday) and
keeps its own schedule and progress; the Today tab follows whichever
one is active. Logged weights are shared, so your numbers carry across.

## Features

**Today**
- Opens on today's workout. The day shown is always the one you assigned to
  today's real weekday; a 4 AM rollover keeps 1 AM sessions on the previous day.
- Start a program on a future date and Today counts down to it, then starts by
  itself; a finished program says so instead of guessing.
- Every exercise with sets, reps or duration, warm-up vs working sets, rest
  times, technique notes, "each side" markers and superset grouping.
- Tick sets → exercise → day → week completes automatically. Partial work stays
  partial.
- **Hold a card and drag** to reorder, like any phone app (supersets move as one
  unit). **Skip a single exercise** straight from its card.
- **📅 This week** shows all seven days at a glance — one line each, tap to open.
- **Fold a section away** by tapping its heading; a section you finish folds
  itself, and one button collapses or opens the lot.
- **Hold a single set to skip it** — the exercise still completes without it,
  and the skipped set never counts as volume.
- **▶ Start Week N here**: pick the session that opens a week and its date;
  every week after starts on that weekday.
- **🔁 Repeat this week**: a full copy of the week runs again before the next
  one — for a missed phase entry.
- **Insert a deload week** at any point: it starts today, runs to the end of the
  week, mirrors the same sessions at one set and ~60% weight, then the week
  replays in full. Nothing renumbers, and a banner suggests one when you've gone
  4–6 weeks without.
- **Organize day** adds: move whole sections, edit reps/duration/rest, add or
  delete sets. Edits during a workout apply to that day only, silently; editing a
  day you're browsing asks whether to apply it to the whole phase.
- **Band ↔ Cable** toggle on band exercises (that day only), with separate
  weight history per mode.

**Timers**
- Workout stopwatch that survives phone locks, editable at any time.
- Rest countdowns that start automatically when you tick a set (−30/+30/skip).
- Hold and interval timers; edited durations are remembered per exercise and
  step aside when the program itself progresses them.
- Ground-contact tap counter for Freestyle Jumping with the 40–50 cap warning.

**Logging**
- Weight and reps on every set, with −/+ 2.5 kg steppers.
- Weight pre-fills from last time; each row shows **what you actually lifted
  last session — weight and reps**. Progression follows the **exercise, not the
  program**: a weight logged in one program shows up in the other, labelled.
- PR detection, per-exercise history with trend charts, partial-session flags,
  substitution notes and named "exercise of choice" slots.
- "Add weight" hint that fires only when all working sets were clean.

**Video**
- Exercise videos play **inside the app** — half screen, expandable to full
  screen, with normal player controls. (Video is the only feature that needs a
  network connection.)

**Progress**
- Overall %, streak, adherence, cardio %, gym time, weeks done.
- This week vs last week: volume, sets, gym time, cardio.
- **Jump volume**: ground contacts per calendar week across both programs,
  with a spike warning when a week climbs more than 30% on the last, and
  Freestyle cap adherence from your tapped blocks.
- Phase timeline, full-program heatmap, duration / lift / volume charts.
- Weekly fatigue check-in that surfaces the program's own reduce-cardio rule.
- **Export a program** as one JSON file — summary plus every logged set, note
  and check-in. A finish screen with the same export appears when you close
  the final day.

**Settings**
- **Arrange your week**: pick the day it starts on and which session goes on
  each day, in any order, for any program; one tap starts today as Day 1.
- Active program switcher, per-program training weekdays and rollover hour,
  "Where are you now?" week fix, accent colour (11 swatches + custom),
  reminders, timer-override reset, JSON export/import, full reset.

## Development

```bash
python3 -m http.server 8080   # open http://localhost:8080
node tests/fidelity.mjs       # verify both programs against their source tables
node tests/schedule.mjs       # anchors, future starts, finished programs
node tests/analytics.mjs      # jump volume bucketing and the spike warning
node tests/deload.mjs         # inserted deload weeks, and the boundary cases
node tests/rezero.mjs         # Re:Zero v2 layout freeze, start week here, repeat week, volleyball
node tests/rz38.mjs           # Re:Zero v4: 3-set squat/hip thrust, timed pogos, Monday-start week
node tests/switch.mjs         # ↔ switch: names offered again, separate weights, unchanged hub ids
node tests/optwait.mjs        # optional work after the main part: wait, Finish, 30-min close, hub end time
node scripts/gen-icons.mjs    # regenerate icons (generated, not committed)
```

Deployment is automatic: every push runs the fidelity tests and publishes to the
`gh-pages` branch via `.github/workflows/pages.yml`.

- [CHANGELOG.md](CHANGELOG.md) — every version, from the first build to now
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — data model, program registry,
  how to add a program, and the performance rules

## Future ideas

- Warm-up weight calculator and plate calculator
- Weekly body-weight log and trend
- Daily nutrition checklist (2,500 kcal / 180–200 g protein / creatine)
- Cross-device sync (needs a backend)


## Notifications (Vercel)

Rest/hold timers notify you when they end even with the phone locked, and a
daily reminder fires on your training days. This needs the small server in
`api/`, so it works on the Vercel deployment (not GitHub Pages).

One-time setup in Vercel → your project:

1. **Upstash QStash** connected to the project (Storage / Integrations). It adds
   `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`
   (and `QSTASH_URL`).
2. **Keys:** run `npm install && npm run keys`, then add
   `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` under Settings → Environment
   Variables. Never commit the private key.
3. **Redeploy** (new variables only apply after a deploy).
4. On the iPhone (iOS 16.4+): open the app **from the Home Screen icon** →
   Settings → Notifications → Turn on → Allow → Send a test.

Vercel settings: framework **Other**, branch **main**. `vercel.json` sets the
build command (it generates the icons) and serves the repo root.
