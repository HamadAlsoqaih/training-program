# Changelog

Every version of this app, from the first build to today. Newest first.

---

## 3.10.0 — The workout keeps going for optional work

- Finishing the last required exercise with optional work still open (core on Lower B or the volleyball day, the jump test, a stretch) no longer stops the workout and pops the summary. The day counts as done at once, the timer keeps going, and a small prompt says what is left, with **Continue** and **Finish workout**. The session bar shows it too.
- The workout then ends at the last thing you did: when all the optional work is done (with the summary), when you press Finish (at the last set you ticked, or at the end of the main part if you did no optional work), or by itself after 30 minutes with nothing ticked — without counting those 30 minutes, even if you open the app hours or a day later.
- Unticking a required set opens the day again as before; finishing it again starts the wait again. ✓ Mark day done still finishes at once. Days with no optional work left, and workouts with no timer running, work exactly as before. The Fitness Hub gets the session once it ends, with its real end time.

## 3.9.0 — Switch an exercise from a list, with its own weights

- **↔ Switch:** tapping ↔ on an exercise now lists the names you switched it to before (newest first, earlier runs included), one tap each. You can still type a new one; a name that is almost one you used (“Machine Pres”) asks whether you meant the old one, so a typo doesn't start a separate history. With nothing used before it opens straight on the text box.
- **Separate weights:** each switch keeps its own last weight, pre-filled boxes, add-weight hint and records. The original exercise only reads sessions where it was really done. Choosing or clearing a switch updates the card's weights straight away; sets you already ticked are never changed.
- **Only that day:** next time the original is back, and your switch is one tap away in the list.
- History, the Progress lift picker and the program report show a switch under its own name; weekly sets and volume still count the work. Rename or merge in the history sheet now works for switches too.
- Triceps / biceps (exercise of choice) work exactly as before. Nothing saved is rewritten, and the hub gets the same session ids as before.

## 3.8.1 — Tab bar down to the bottom edge (installed iPhone app)

- The empty strip under the tab bar in the installed app: on iOS 26, an app drawn under the status bar gets a screen one status bar short whenever the page is shorter than the screen (WebKit bugs 301108 and 313800), and iOS paints nothing in that strip. Since 3.6.2 the page was exactly that. In the installed app the page is now at least as tall as the screen (capped so it still can't scroll), which should give the full screen back. Safari in a normal tab is unchanged.
- The after-keyboard correction never moves the bars when the screen is short by just the status bar (that is what cut the labels off in 3.6.3).
- Settings → Screen check also shows the page height and the app version.

## 3.8.0 — Re:Zero: 3-set squats, timed pogos, Monday-start week

- **Back Squat** (Lower B): 3 sets instead of 4, every week. **Hip Thrust** (Lower A): 3 sets in weeks 1–8 (weeks 9–12 were already 3×6).
- **Pogos** run on a timer instead of reps: 2×20 s in weeks 1–4, 3×20 s in weeks 5–8, 2×30 s in weeks 9–12. Jump counts use about 2 hops a second (20 s = 40); pogos you logged in reps still count as reps.
- **New default week** for Re:Zero: Mon Lower A · Tue Upper A · Wed rest · Thu volleyball (optional) · Fri Lower B · Sat Upper B · Sun rest, starting on Monday. This applies when you start the program; a program that is already running keeps its saved week, and no logged day moves.
- Days you already logged keep exactly what you did (4 sets, pogo reps). Days still ahead get the new numbers, and any sets you changed yourself stay.
- Notes name sessions instead of weekdays (Upper A / Upper B, “latest Back Squat”), and core is once a week on either Lower B or the volleyball day.

## 3.7.0 — Do a missed workout today; pain scores go to the hub

- **Do this today:** a workout you missed earlier this week (not finished, nothing ticked) shows "📅 Do this today" at the top of its page. It swaps with today's session for this week only; today's session moves to the missed date and can be moved again the same way. Days you finished or logged sets on never move, and if today's session already has logged work it says so instead. Two hard days of the same kind in a row get a warning, but you can still go ahead. A skipped day can be moved too (the skip is cleared); its note and pain score go with it. Not in deload, repeat or prep weeks, or for an earlier week.
- The 🩹 pain scores (shoulder, knee, back, 0–10) are now sent with the session to the Fitness Hub. Only rated areas are sent; 0 counts as a score.
- Changing or clearing a score sends the session again. Sessions that already had scores go up once after this update; the rest are not resent.
- A day with a pain score but no logged sets is still not a session, so it isn't sent.

## 3.6.8 — Volleyball day from Week 2

- Re:Zero's optional volleyball day (slot 2) now starts in Week 2 instead of Week 3. Week 1 keeps a rest day there. The hub's weekly target for Week 2 goes from 4 to 5 sessions, since optional days count in the plan.

## 3.6.7 — Tab bar lower, like the hub

- iPhone status bar style changed from "black-translucent" to "default", the same as the Fitness Hub. With black-translucent, iOS 26 can give the installed app a screen shorter than the real one by about the status-bar height (WebKit bug 313800), which left the tab bar too high. iPhone may only pick up the new style after the app is fully closed and reopened, or added to the Home Screen again.

## 3.6.6 — Skipping exercises finishes the workout

- Every exercise done or skipped (⤼) now finishes the day in any order: the timer stops, the summary opens, the end time is saved and sent to the hub. Before, skipping a whole exercise never checked, so the day stayed open.
- Putting a skipped exercise back opens the day again. All skipped with nothing done still doesn't count as a finished workout.

## 3.6.5 — Workout timer keeps counting after Resume

- Finish, then ▶ Resume workout: the timer now carries on from the time already saved instead of showing 0:00. The break in between is not counted.
- The "Workout time saved" message and the day summary show the whole day's time.
- ✎ editing the time while it runs sets the whole day's time.
- Hub sync: the session's end time is the real last stop.
## 3.6.4 — Tab labels back

- 3.6.3 pushed the tab bar down by more than the real gap, so the labels were drawn below the screen and the icons were cut. That push is undone.
- Settings shows a "Screen check" line with what iPhone reports about the screen, so the bottom gap can be fixed with real numbers.

## 3.6.3 — Tab bar sits on the real bottom edge

- Installed app on iPhone: the tab bar and rest timer sat well above the bottom of the screen. iOS 26 can report the app's screen as shorter than it is (WebKit bug 313800); the app now uses the real screen height, so the bars, sheets and messages reach the bottom edge.

## 3.6.2 — Tab bar stays on the bottom

- The tab bar and rest timer no longer ride up when you scroll to the bottom on iPhone. The page now scrolls inside a fixed frame, so nothing pinned depends on the page scroll (iOS 26 lets pinned elements drift while the page scrolls).

## 3.6.1 — Days open during a deload

- Fixed: while a deload week was running, opening any normal day crashed and the screen stayed on the deload day ("stuck"). Every day opens again.

## 3.6.0 — Pain scores, jump counts, smarter weight steps

- **Pain 0–10** for shoulder, knee and back: asked at the end of a session, editable from the day (🩹), and shown on Progress with the highest score of the last 14 days. Above 3/10 it reminds you of the program's back-off rule.
- **A skipped set no longer blocks the day.** Hold-to-skip on the last open set now finishes the session (summary, end time, sync). Putting the set back opens the day again.
- **Re:Zero jumps count as ground contacts** (snap-downs, drop-to-stick, pogos, box jumps, jump squats), so the weekly jump chart and spike warning work. The jump test has a cm box.
- **Typed numbers are kept** when you tap a different row's tick or ✓ all on iPhone.
- **"Where are you now?"** lands on the week you pick even after a deload or repeat week, and logged days keep their dates. Same fix on the schedule screen.
- **Weight steps per exercise:** big lifts +2.5 kg (back squat +5 kg under 50 kg), everything else +1 kg, with the option to add a rep instead.
- **Your physio-cleared squat** (Settings) replaces Back Squat on Lower B; until it's set, the card reminds you.
- Re:Zero nutrition: 2,300 kcal and 170 g protein a day.

## 3.5.2 — Dark status bar, no stuck updates

- Every pop-up (confirm, rename) is now the app's own dialog instead of the phone's built-in one. On iPhone the built-in one turned the status bar white.
- Check for updates and the update itself now give up after 15 seconds on a bad connection, so the button can't stay stuck. The update always ends in a reload.

## 3.5.1 — Plan sync

- With hub sync on, the app now sends its weekly plan in its own request, separate from sessions: sessions per week (the optional volleyball day counts, so weeks 1–2 = 4, weeks 3–12 = 5, prep week = 4) and the current week.
- It is sent only when the plan changes. If the hub refuses the plan, sessions still sync.

## 3.5.0 — Holds keep their time

- **Every hold set saves its seconds.** When the timer runs out, the full time
  (your own timer length if you changed it). Stop the timer early and the set
  is logged with the seconds you actually held (from 3 s). Tick it by hand, or
  with “✓ all”, and it saves the hold's length.
- **A seconds box on each hold set**, filled in with the timer length, so you
  can type the real time.
- **Past sessions and history show the times**, e.g. “30 s · 17 s”, and the
  weight too when a hold has one. Sessions from before this version never
  saved a time, so they still show ✓ — no time is made up for them.
- **Longest hold** shows in the exercise's history with a chart, and holds
  have their own line in Progress → Lift progression (seconds).
- **Hub:** each hold's seconds go with the set (as a note, and as
  `duration_s` for when the hub adds a field for it).
- The rest-bar button reads **Stop** during a hold.

## 3.4.0 — Version numbers, and session end times for the hub

- **Version numbers:** the app is now **3.4.0** (Settings → 📲 App version).
  From here: a very small fix goes up in the last number (3.4.1), a medium
  change in the middle one (3.5.0), a very big change in the first (4.0.0).
  Older entries below keep their old names (v1–v25).
- **End time sent to the hub:** the start plus the stopwatch time when you used
  the stopwatch — a set ticked later (the next morning, say) no longer pushes it
  out. Without the stopwatch it's when the day was finished, and for a day
  never marked finished it's when its last set was ticked (those used to go
  with no end time). Sessions whose end time changes are sent again.

## v25 — Check for updates

- **Settings → 📲 App version** shows the version you're on, with a
  **Check for updates** button. It asks the server for the newest version
  and, if there is one, loads it: fresh files, the old offline copy cleared,
  then a reload. Your training data isn't touched. On the latest version it
  offers to reload a fresh copy anyway.
- **Updates arrive properly:** a new version now downloads its files past the
  browser's own cache. Before, it could store yesterday's files under the new
  version, so a redeploy sometimes didn't reach the phone.

## v24 — Hub sync fixes, and Settings remembers where you were

- **Dates:** a session is sent with the day you actually trained (on this
  phone's clock, with the usual rollover hour), not the day it was planned
  for. Sessions already on the hub are corrected on the next sync.
- **Hub address:** only the site is used — a trailing slash or a pasted path
  (…/api/mcp) is dropped.
- **Big first upload:** history goes 10 sessions per request, with a longer
  wait for the hub's answer. A request that fails twice is split into smaller
  ones, and a large request left queued by the previous version is split
  straight away, so the queue can't get stuck.
- **Clearer messages:** “Offline” only when the phone is offline; otherwise
  “Couldn’t reach the hub”. Test key names the address it tried and the site
  the hub must allow.
- **Scroll position:** Settings, Progress and program pages open where you
  left them when you come back from another tab. Workout days still open at
  the top.

## v23 — Sync to your fitness hub (off by default)

- **Settings → 🔗 Sync to fitness hub:** a switch, the hub address and a sync
  key. It stays off, and nothing is ever sent, until there is a key — someone
  else using the app sends nothing.
- **One way:** each finished session (and a past day with ticked sets) is sent
  as a full copy; an edit sends it again. The hub never changes anything here.
- **Never in the way:** sending waits until you've stopped tapping for a few
  seconds. Offline or a hub error just queues it and retries (5 s, 30 s,
  2 min, 10 min, 30 min) with the same request; the status shows in Settings
  only. A refused key stops until you paste a new one.
- The key and the outbox are stored apart from your training data: backups
  never contain the key and the backup format is unchanged.
- The offline cache now includes every app file (one was only cached on first
  use).

## v22 — Deload when you choose, and nothing gets lost

- **Deload on a chosen day:** “Insert deload week” lets you pick the start —
  today, or any later day you haven't reached. A planned deload is listed in the
  same sheet and can be removed before it starts (or after, from its day).
- **Removing a deload keeps what you logged on it.** Its light sessions stay
  in your history (marked “removed week”), and go with the run on a Restart.
- **Two copies open at once** (home-screen app and a tab, or two tabs) no
  longer overwrite each other. Before saving, a copy picks up anything the
  other saved, and redraws when the other one saves.
- **Future days follow the current program.** Days that only had edits made
  ahead of time (skip, sets, reps for the phase) were stuck on an old layout;
  they now show the current exercises — Upper A no longer shows the cable
  lateral raise. Logged days still show exactly what you trained.
- **Names:** typing a name that's almost one you used before (“Rope Pushdwn”)
  asks whether you meant it. The exercise's history has “Rename or merge this
  name” to fold one name into another everywhere.
- **Logged days keep their date** when you change the usual week, the week
  start, or insert/remove a deload — stats, history and notes use the day it
  really happened.
- **Import:** a backup with a program this version doesn't have says so, and
  that program is kept in your data and in your next backup instead of being
  dropped.
- **Volume** for warm-up/working-set exercises: warm-up sets count 0, working
  sets ticked without reps count 8.

## v21 — Numbers you can trust, and the volleyball day as a rest day

- **“✓ all” keeps the weights:** each set saves the weight its box shows (a
  blank box saves 0). Sets already logged or skipped are left exactly as they
  were (they used to get a new time stamp, and a skipped set was ticked too).
- **Reps you don't type count as the top of the range** (8–10 → 10) in volume,
  the program report and the deload signal.
- **After a deload** the boxes pick up from your last working session; the
  deload's weight shows underneath as a small reference.
- **“Load is falling”** compares the same session only (Upper A with Upper A).
- **Looking back at a past day**, “last time” and the add-weight hint only use
  sessions from before that day.
- **Finish-screen PRs** count ticked sets only, and never on a deload day.
- **Volleyball day:** “😴 Make it a rest day” at the bottom of the day (with the
  deload option) replaces “Rest instead”. It counts as done; “↺ Make it a
  training day again” undoes it. On a later rest day that week (today or
  ahead, nothing logged), “🏐 Do Volleyball here” swaps the two days for that
  week only. Days you already rested the old way keep working.

---

## v20 — Logging fixes

- **Previous weight per set:** only a set that existed last time shows (and
  pre-fills) last time's weight. A set added since starts blank instead of
  copying the last set.
- **Weight carries down on iPhone:** a weight typed in a set and then ticked
  straight away now copies down to the unticked sets below (Safari doesn't
  blur the box when you tap a button, so it never saved before the tick).
- **Band / Cable + weight** opens on the last pick for that exercise. Logged
  days keep what they were logged as; a set logged now pins the mode on its day.
  Existing phones take the last pick from history once.
- **Exercise of choice (triceps / biceps):** tap a name you typed before, or type
  a new one. History, last-time weights, the add-weight hint, PRs, the lift chart
  and the program report are kept per name (case and spaces ignored). Old logs
  stay under the name typed on them; unnamed ones stay under the plain exercise.
- **No add-weight hint in warm-up or rehab.**
- **Rest days count as done once the day has passed**, without tapping Done.
  Read off the calendar (nothing is written), so a rest day that moves back
  into the future — Start Week here, a deload or repeat week — is open again.
  Rest days you marked yourself keep their mark; optional days (the volleyball
  day) and missed training days are never closed this way. Week progress,
  streak, adherence and the "days behind" banner all follow it.

---

## v19 — Only Re:Zero on offer, Upper A tidy-up

- **Programs:** only Re:Zero shows on the Programs page, the start screen and
  Settings, and it is the default for a fresh install. The 15-Week, 12-Week and
  12-Week+ programs are hidden, not deleted: their logged days, history and
  records still load, and a phone still set to one of them keeps working.
- **Re:Zero Upper A (layout v3):** pec deck now comes before the lateral raise +
  face pull superset, and the standalone cable lateral raise is gone. Days
  logged before this keep the exact exercises, order and sets they were logged
  with (records are stamped `lv: 2`); a day you only opened moves to the new
  layout.

---

## v18 — Re:Zero v2, Start Week here, Repeat this week, volleyball card

**Re:Zero, new layout**
- **Upper A / Upper B:** short warm-up (band external and internal rotation,
  band pull-apart and overhead pull-apart at 2 sets, the rest 1 set) and short
  rehab (the three bottoms-up kettlebell drills at 2 sets, the rest 1 set). No
  core on these days any more.
- **Lower B** ends with the week's core block, **optional**.
- **Lower A / Lower B:** no post-lift incline walk. **No VO2 session** at all.
- **Optional volleyball day from Week 3** (slot 2): full warm-up → volleyball
  wall session → full rehab → biceps/triceps superset + lateral raises → core
  (only if you skipped it on Lower B). "😴 Rest instead" closes it as a rest day.
- **Days you already logged keep the old layout** — every set stays on the
  exercise it was logged on, in history, PRs and "last time". Each record now
  remembers the layout it was logged on (`lv`); restarting the program, or any
  day not logged yet, uses the new one.

**Volleyball card**
- Three rows typed in: Hits (light / medium / hard), Forearm passes and
  Overhead sets (low / medium / high). Last session's number sits under every
  box; Progress shows weekly totals.

**▶ Start Week N here** (Program tab → a week)
- Pick the session that opens the week and the date. The week keeps its order,
  rotated so that session comes first, and every week after starts on that
  weekday. Earlier weeks keep their own days; an empty rest day that lands behind
  you is closed as rested.

**🔁 Repeat this week** (Program tab → a week)
- A full-volume copy of the week, right after it (or this week, if last week
  is the one to repeat and nothing is logged yet). The original week keeps its
  logs; everything after moves back a week. Removable while nothing is logged
  on it.

**Other**
- Cardio adherence counts only days that actually have a cardio block.
- An all-optional section no longer folds away with a tick before you start it.

---

## v17 — Re:Zero Phase 3 entry scaled to bodyweight

- Re:Zero's Phase 3 entry is now a pain-free back squat of **0.8× bodyweight
  for 5 reps** instead of a flat 60 kg, so the bar means the same at any size.

---

## v16 — Prep weeks

- **"It's been a long time" now adds 2 prep weeks before Week 1** instead of
  making Weeks 1–2 the easy ones. Prep weeks repeat your Week 1 sessions with
  2 sets wherever the program says 3 or more; the full program starts after
  them, so no program week is cut short.
- Phones that started with the old easy start and are still in Weeks 1–2
  switch automatically: those weeks become Prep 1–2 (same dates, logs kept)
  and Week 1 starts two weeks later.
- Prep weeks show as "Prep 1 of 2" and don't count toward the program's own
  progress. No deload during prep.

---

## v15 — Notifications

- **Timer notifications:** leave the app (or lock the phone) during a rest or
  hold timer and you get a notification the moment it ends. Come back first
  and it's cancelled — the open app rings by itself.
- **Daily workout reminder** at your chosen time, only on your training days
  (full rest days are skipped), in your phone's time zone.
- Settings → Notifications: turn on, test, choose what you get, turn off.
- Runs on Vercel with Upstash QStash (see README). On iPhone it needs iOS 16.4+
  and the app opened from the Home Screen icon.

---

## v14 — Easier weeks, safer logging, restart

- **Forgotten workouts close by themselves.** A workout you never finished no
  longer counts for hours: after 1 hour with nothing logged (3 hours for
  today's) it closes, its clock stopping 5 minutes after your last set, never
  more than 3 hours. With nothing ticked it's simply dropped.
- **Backups merge properly.** Import asks Merge or Replace in plain words, and
  on merge the copy of a day changed most recently wins (before, this phone
  always won, even with older data). A failed save now warns you.
- **Workout bar shows the next set** ("NEXT Squat · set 2 of 3 · 40 kg"); tap
  it to jump there. Supersets alternate A1 → B1 → A2 → B2, and the rest timer
  says what's next.
- **Ticking your first set starts the workout clock** if you forgot. Finish with
  nothing ticked cancels instead of saving an empty workout.
- **No-weight check:** ticking with an empty weight box asks "are you sure?" —
  only on exercises you've logged weight for before.
- **Weights carry down** to the unticked sets below, and when every set was
  clean last time today's boxes already start 2.5 kg heavier.
- **Fixed:** deload days now really prefill ~60% of your last weight.
- **Organize any week:** tap a day, then another, to swap them. Done and past
  days are locked; two same-kind hard days in a row can't be saved. Save for
  this week only, or every week from now — past weeks keep their real dates.
- **Simpler start:** pick a date (Today / Tomorrow) and that's Day 1. "Already
  partway through?" and "Change which day gets which session" are tucked away.
  New "It's been a long time" option: weeks 1–2 at 2 sets.
- **Restart from Week 1** (program page, Settings, or when a program ends).
  Your old logs move to an "earlier run": still in every exercise's history,
  but the new weeks start empty.

---

## v13 — Start dates that land where you expect

- **Fixed: "Starts in 8 days" when you picked tomorrow.** A deload week inserted
  before you restarted a program stayed in front of the new Week 1 and pushed
  the whole schedule back a week. Saving a new start now removes any deload
  block at or after that start that has nothing logged in it (carried-over days
  move back, so nothing is lost). Blocks with logged work are kept.
- **Picking "Week starts on" jumps the date** to the nearest upcoming matching
  day — choose Saturday on a Friday and the start becomes tomorrow, Day 1.
  Rearranging sessions no longer touches the date you already have.

---

## v12 — Arrange your week however you like

- The week editor is now **your days in order**: pick the weekday your week
  starts on, then which session goes on each day. Any session on any day, in
  any order — Lower A first on Friday, the pull day second, and so on. Picking a
  session that's already placed swaps the two, so nothing is ever doubled.
- **Your first day really is the start of the week.** The week no longer begins
  on the program's own "Day 1": it begins on the day you chose and ends the day
  before, and the program finishes on that same weekday twelve weeks later.
- Starting mid-arrangement can no longer report you as "behind": a program
  index is now a calendar position, so "before today" always means earlier in
  real time — the banner, adherence, streaks, the heatmap and the seed toggle
  all follow your order. Day ids still name the session's content, so history,
  phase-wide edits and inserted deload weeks keep pointing at the right session.
- The week view and the "This week" sheet list days in your order, numbered
  Day 1…7 from your start day. The heatmap's columns are headed by the weekday
  each position falls on, and rest days are read off the day itself rather than
  assumed to be Day 7.
- A soft warning appears if your arrangement puts the same kind of hard session
  on back-to-back days, since the programs space those apart on purpose.
- Existing schedules are untouched: with no start day saved, the week starts on
  the program's Day 1 exactly as before.

---

## v11 — Start any program on any day, and finish it properly

**Pick the weekday Day 1 lands on — for every program**
- The weekday mapper now opens with **"Day 1 falls on …"** and a **Today**
  button. Move Day 1 and the other six days follow automatically, keeping the
  program's own spacing between sessions intact. Every day stays individually
  editable underneath, so you confirm or adjust whatever you like.
- The start screen also has **▶ Start today as Day 1** — one tap sets the date
  to today, Week 1 Day 1, and rotates the week to match.
- **Fixed:** the start flow seeded the weekday mapper from the global default
  rather than the program's own layout, so a program that ships its own week —
  Re:Zero starting Saturday, 12-Week+ starting Friday — offered you Wednesday
  while the rest of the app showed the right day.

**Finishing a program**
- Close the last day and a **Program complete** screen follows the usual
  session summary: days done, adherence, total sets, tonnage, gym hours, jump
  contacts, your biggest weight jumps and heaviest lifts.
- It is not a one-shot — the finished-program screen keeps the button, and
  **Progress has "Export this program"** at any point, not just at the end.
- **Export is one JSON file** holding both a computed summary (everything the
  Progress page shows, plus per-exercise bests, first-to-last gains, weekly
  volume, fatigue check-ins and all your day notes) and the raw day records, so
  it reads anywhere and imports back into the app. New `js/report.js`.

---

## v10 — Re:Zero, collapsible sections, per-set skip

**Re:Zero**
- A 4-day upper/lower split built around a knee and a back that need managing:
  push/pull twice a week with the shoulder rehab block, two lower days, and the
  PJF core/mobility block after each upper day. 12 weeks, 3 lower-body phases.
- Saudi week, Saturday first: Sat Upper A (push + mini pull) → core, Sun rest,
  Mon Lower B (squat focus) → cardio, Tue Upper B (pull + mini push) → core,
  Wed rest — becoming the **VO2 max session from Phase 2** — Thu rest, Fri
  Lower A (hinge focus) → cardio.
- The lower days change shape by phase: RDL → trap bar, step-up → RFESS,
  snap-down → drop-to-stick, sprints from Phase 2, jump squats in Phase 3.
  The **countermovement jump test** appears at the end of weeks 4, 8 and 12.
- Phase badges carry the entry criteria, so the app tells you what has to be
  true before Phase 2 or Phase 3 rather than just moving you along.
- Reps are shown as the top of each prescribed range with the range on the
  card, matching the program's own double-progression rule.
- Its core block for weeks 3–12 is the shared PJF source; weeks 1–2 are encoded
  locally with PJF's week-1 Rocking Plank typo corrected to 3 sets.

**Collapsible sections**
- Tap any section heading to fold it away. A section you finish folds itself,
  which is what keeps a 25-exercise day from turning into endless scrolling.
- One button next to Organize collapses every section, or opens them all.

**Skip a single set**
- **Hold a set** to skip just that set — the whole-exercise skip is still on the
  card. A skipped set is settled, so the exercise and the day still complete
  without it, and it never counts as volume, a PR, or a last-session number.
  Hold it again to put it back; ticking it also brings it back.
- Organize mode shows an explicit ⤼ button per set for the same thing.

---

## v9 — Third program: 12-Week+

**12-Week+**
- Plyometrics twice a week, a strength day, push and pull each twice a week, and
  the shoulder rehab block — encoded exactly from the source tables.
- The week runs **Friday → Thursday**: Fri plyo + leg press/hip thrust, Sat full
  push + mini pull + arms → core, Sun plyo + Nordics/calf raises, Mon cardio
  only, Tue full pull + mini push + arms, Wed strength → core, Thu full rest.
  Cardio on Fri, Sat, Mon and Wed.
- **Mini supersets**: the second movement pattern rides along inside the first —
  a mini pull slotted into the push day and vice versa, 2 working sets each with
  no warm-up, supersetted with the lift they share sets with.
- Its plyo, core and cooldown blocks are **imported from the 12-Week program
  rather than copied**, so the shared PJF progressions can never drift apart.
  The fidelity suite asserts that equality directly.
- Programs can now carry their own **default weekday map**, so 12-Week+ starts
  on a Friday without you having to set it up by hand.

---

## v8 — Insertable deload weeks, Day 6 strength, week overview

**The 12-Week program's Day 6 is now a strength day**
- Day 6 was a third lower-body plyo session; it is now Lower Body Strength →
  Band Warm-Up → Volleyball → Cardio, the same session every week with
  progressive overload: squat, Nordics, leg extension, hamstring curl,
  adduction + abduction, tibia + calf raises, hip thrust.
- Plyo and core content for all 12 weeks is untouched. Days 1 and 3 keep their
  Type A / Type B assignment exactly as before.

**Insert a deload week, anywhere, as often as you need**
- A button on Today (and on the suggestion banner) inserts a deload starting
  **immediately** and running to the end of the current training week — 7 days
  if you press it on Wednesday, 5 on Friday, 2 on Monday.
- Each deload day mirrors **that same weekday's session in the week you're in**,
  with every exercise at one set (a 2 WU + 2 WS lift becomes 1 WU + 1 WS) and
  weights prefilled at about **60% of your last, rounded to 2.5 kg** and fully
  editable. Cardio carries on as normal; rest days stay rest days.
- Afterwards **the same week replays from Day 1 at full volume**. Nothing is
  renumbered and nothing is skipped — the whole program simply moves a week
  later. The days you had already trained that week move into the deload week
  with every set you logged, so the replay starts clean.
- Deload sets are excluded from PR detection and from the "add weight" hint, so
  a light week can never lower your numbers or fake a progression.
- Completion percentages, streaks and adherence are untouched by design: deload
  days live outside the program's own day count, and nothing new comes due while
  one is running.
- Inserted deloads appear in the week list as their own row, and can be removed
  again — which puts the carried-over days back where they came from.

**"Time for a deload?" banner**
- Appears on Today, dismissible for the week, with a one-tap insert.
- Reactive inside a planned window, which is what the evidence supports: never
  before 4 trained weeks since your last deload; from 4 weeks it fires if
  session volume-load fell two sessions running, if you rated your jumps flat,
  or if jump volume spiked; at 6 weeks it fires regardless. The banner names the
  signal that fired. The program's own deload weeks reset the count too.

**Week overview on Today**
- A "📅 This week" button opens the seven days of the current week — or of the
  deload block if one is running — each with a one-line session summary and its
  date. Tap a day to open it.

**Under the hood**
- New `js/deload.js` owns the two index spaces (program vs calendar); every date
  in the app already flowed through `dateForIndex()`, so the shift lands
  everywhere for free.
- `js/registry.js` splits the program list out of `program.js`, which is what
  keeps the import graph acyclic now that more modules need both.
- New `tests/deload.mjs` (block geometry, mirrored content, the calendar shift,
  stacking, and the week-1 and final-week boundaries) wired into CI. E2E grows
  to 72 checks; render/tick budgets unchanged at ~12 ms / ~8 ms.

---

## v7 — Jump volume tracking, drag fix, new address

**Moving house**
- The app now lives at **https://hamadalsoqaih.github.io/training-program/** (it was
  `.../personal-15week-program/`, a name that stopped being true once there were
  two programs).
- **Your data comes with it.** Browser storage is scoped to the origin
  (`hamadalsoqaih.github.io`), not the path, so every logged set, weight and
  setting survives the move untouched. The only thing that breaks is the old
  address — re-add the app to your home screen from the new one and delete the
  old icon.
- On load the app now unregisters any service worker left over from the old
  path, so a browser that once cached the old app shell can't keep serving it.
  Cache bumped to `t15-v7`.

**Jump volume (ground contacts)**
- New card on **Progress**: total ground contacts per **calendar** week for the
  last 12 weeks, counting plyo from **both programs** in the same bar — the two
  programs number their weeks differently, but your legs only know the calendar.
- Every plyo drill is tagged in the exercise catalog with `jump` and, where one
  rep is not one contact, a multiplier — Consecutive Hurdle Jump counts 3 (the
  program's own "3 hurdles = 1 rep"). "Each side" drills count double.
- Counting follows the reps you actually logged, falling back to the prescribed
  reps — the same rule the rest of the app uses. Unticked sets count for nothing.
- **Freestyle Jumping uses your real tapped contacts**, not an estimate; only an
  untapped block falls back to the middle of the 40–50 cap. The card also
  reports how many tapped blocks landed inside that cap.
- **Spike warning**: an amber banner when the week is more than 30% up on the
  last one (and above a floor, so 8 → 12 contacts never nags). It names the
  numbers and points at the program's own fatigue rule.
- The post-session summary now shows the day's jump contacts beside duration,
  sets and PRs.
- New `js/analytics.js`, built off the existing memoised history index — no new
  storage and no extra scan, so Progress stays as fast as it was.

**Fixed: drag stopped working on the day you were training**
- `data-sortable` was applied when a day was first drawn, but ticking a set
  rebuilds that card — and the rebuilt card lost the attribute. So reordering
  worked while browsing and quietly died on exactly the day you were using. The
  attribute now lives on the card itself and survives every rebuild.
- Grabbing a card *inside* a superset used to do nothing; the drag now resolves
  to the whole superset, so the pair moves as one unit.
- The drop position is worked out from the neighbours' midpoints rather than a
  fixed row height, so cards of different heights land where you put them.

---

## v6 — Real dates, future starts, cross-program progression

**The date bug (and what caused it)**
- The start flow used to **silently rewrite the date you typed**: picking a
  program day snapped the date to the *nearest* matching weekday and was allowed
  to snap **backwards**. Entering 16 Sep and picking a Day 1 that falls on a
  Monday rewrote the anchor to Monday 7 Sep — a date you never chose. It now
  only ever moves forward, and never touches a date you typed yourself.
- The start screen spells out the result plainly: *"Starts Wed 16 Sep — in 6
  days. That date is Week 1 · Day 1"*, and warns if the date's weekday doesn't
  match the day you picked.
- **Out-of-range dates are no longer silently clamped.** `programStatus()` now
  reports `before` / `active` / `over`, and a day is only labelled TODAY when it
  genuinely is. (`isBeforeStart` / `isProgramOver` existed but were never called.)
- **Future start = countdown, then auto-start.** Today shows "Starts Wed 16 Sep —
  in 6 days" with a Day-1 preview, a one-tap **Start today instead**, and a way
  to switch to your other program. On the start date it just becomes Day 1.
  A finished program gets an equivalent "program complete" screen.
- The real current date is now always shown in the day header.

**Progression follows the exercise, not the program**
- Sets are stamped with a real `loggedAt` time, so history is ordered by when
  you actually trained rather than by a program's calendar maths.
- "Last session" now means *the most recent session of that exercise anywhere*,
  excluding the day you're looking at — so a mis-anchored program can never hide
  your history again. Prefill, the last-session line, the "add weight" hint and
  PR detection all use it.
- The last-session line names the source when it came from your other program:
  `↺ last: 95 kg × 6 · 15-Week`.
- **Fixed:** logging real work on a back-filled "assumed done" day left it
  flagged as assumed, so the history index ignored it entirely. Any set you log
  now makes that day real data.

**Reordering and skipping**
- **Hold a card and drag it**, like any phone app — the card lifts, the others
  slide apart, and releasing drops it there. Works any time, not just in
  organize mode. Supersets move as one unit so a pair never gets split. Holding
  a set tick, input or stepper never starts a drag, and a tap is still a tap.
- **Skip a single exercise straight from its card** (⤼ icon) — no need to enter
  organize mode. Tap again to bring it back.

---

## v5 — Multi-program, in-app video, editable days, theme colour

Renamed **15-Week Training Program → Hamad's Training**: the app is no longer one
program. (Home-screen label "Training"; the lightning-bolt icon is unchanged. The
repo name and site URL are deliberately left alone so installed apps and saved
progress keep working.)

**Second program**
- Added the **12-Week Vert Code** (PJF Vert Code — bodyweight, adapted to the same
  weekly template): 84 days, 4 phases, encoded exactly from the source tables —
  per-week rep/duration progressions, Type A (Freestyle) vs Type B (Max Approach)
  day assignment, the week-5 deload (Day 1 no plyo, Day 2 no core), Drach Jumps
  dropping out of Type A from week 7, its own lower-volume warm-up/rehab blocks,
  Chest Press and KB Bottoms-Up Walk, accessory placement before the cooldown, and
  no Seven Eleven Breathing in phase 4.
- **Programs browser**: Programs → Program (Start / Continue / Make active +
  phases) → Phase → Week → Day.
- Each program keeps its **own schedule anchor, weekday map, day records and
  fatigue log**. Switching programs never deletes anything. **Logged weights are
  shared across programs**, so leg-press numbers carry over.

**In-app video**
- Exercise videos (Mux HLS) now play **inside the app**: a ▶ button opens a
  half-screen player that expands to full screen, with native controls
  (play/seek/volume/speed/AirPlay/PiP). iOS plays HLS natively; other browsers
  lazily load hls.js. `preload="none"`, so nothing downloads until you tap.
  A blocked or missing video shows a clear message plus an external link.

**Editing a day**
- **Organize day** mode: reorder exercises and whole sections, add or delete
  individual sets, skip a single exercise (instead of only the whole day), and
  edit sets / reps / duration / rest per exercise.
- **Scope rule**: edits made in **Today (or any day with a running session) apply
  silently to that day only** — never interrupting a workout. Edits made while
  **browsing** a day ask: **just this day** or **the whole phase** (same day-slot
  across that phase's weeks, skipping days already completed).
- Per-day **Band ↔ Cable toggle** on band exercises: renames the exercise and
  keeps cable weight history separate from band history. Applies to that day only.
- "✎ edited" badge on customised days plus a one-tap **Reset** back to the
  program's original layout.

**Logging**
- Every set row now shows **what you actually lifted last time — weight AND reps**
  (`↺ last: 60 kg × 8`), not just a prefilled weight.

**Appearance**
- **Accent colour** is now a setting: 11 swatches plus a custom colour picker.
  It drives the tab bar, primary buttons, toggles, highlights and timers.
  Text on the accent flips between dark and light automatically by luminance.

**Performance** (explicit goal this round)
- **Memoised history index**: every logged day of every program is indexed by
  exercise once per state change. Previously each exercise card re-scanned all
  105 days for prefill/hints — the main lag risk, which would have doubled with a
  second program.
- **Targeted DOM updates**: ticking a set, typing a weight, using a stepper or the
  contact counter now updates only that card (or a single text node) instead of
  re-rendering the whole day.
- Week building, planned days and per-day exercise lists are cached;
  `content-visibility` keeps long days from painting off-screen cards.
- Measured in CI at iPhone viewport: **~16 ms** to render a 28-exercise day,
  **~11 ms** to tick a set. The E2E suite fails the build if these regress.

**Fixes**
- Organize mode no longer leaks from one day to another.
- `h()` no longer drops a child passed as the first argument.

---

## v4 — Partial sessions count as partial

- Volume, sets and completion already counted only ticked sets; this is now
  locked down by a test (one set at 2 kg × prescribed 10 reps = exactly 20 kg).
- History records became warm-up/working-set aware: each set keeps its original
  index, and records carry prescribed totals and done counts.
- The **"add weight" hint** now follows the program rule exactly — it fires only
  when **all working sets** were completed and weight-logged. Warm-up ticks are
  ignored, so they can neither fake nor block it.
- History flags partial sessions (`WS 1/2`, `n/total sets`) and labels warm-ups.
- Reopening an "assumed done" back-filled day clears the assumed flag so
  retro-logged work counts in stats.

## v3 — Quick re-anchor, weekly comparison, kg steppers, day swaps

- **"Where are you now?"**: pick the week you're actually in (the day comes from
  the real weekday), with optional back-fill — reachable from Settings and a
  "wrong week? fix it" link on today. Replaced the confusing anchor editor.
- **This week vs last** card: volume (kg × reps), sets, gym time and cardio
  sessions with deltas.
- **−/+ 2.5 kg steppers** beside every weight input.
- **One-off day swaps** per week (e.g. Friday ↔ Saturday) that leave the standing
  schedule untouched; swapped days are badged and dates follow the swap.
- Fixed `h()` dropping first-argument children, which had silently removed the
  Program/Progress/Week headings.

## v2 — Weekday bug, flexible schedule, logging everywhere

- **Fixed the wrong-day bug**: the displayed day is now locked to the real
  weekday; the anchor only decides which week it is.
- **Configurable training weekdays**: assign the 5 workout days + 2 rest days to
  any weekdays (default Wed–Tue).
- Weight/reps inputs on **every** rep-based exercise including warm-up sets;
  blank weight logs nothing, blank reps count as the prescribed number.
- **Sticky values**: weights pre-fill from your last session; edited hold and rest
  timers are remembered per exercise, keyed by the prescribed value so program
  progressions automatically take over.
- Editable workout stopwatch, hold timers and rest times; −30s on the rest bar.
- Band Overhead Iso Hold became a timed hold (3×0:30); KB Anti-Rotation Hold
  stayed reps.
- Core moved after the upper-body work on Days 2 and 4.
- Arm "exercise of choice" naming, substitution notes, per-section "✓ all" bulk
  tick, header link to the week view.

## v1 — Initial build

The 15-week volleyball strength & plyometrics program as a phone-first,
offline-capable PWA:

- All 105 days encoded from the source tables — 4 phases, volume ramps, the week 7
  and week 12 deloads, Type A/B plyo days, warm-up/rehab/strength blocks,
  supersets, rest times and technique notes.
- Calendar-anchored Today view with a 4 AM late-night rollover, plus onboarding
  that can back-fill earlier days as done.
- Cascading completion: set → exercise → day → week.
- Session stopwatch, auto rest countdowns, hold timers, and a Freestyle Jumping
  ground-contact counter with the 40–50 cap warning.
- Weight/reps logging with PR detection, per-exercise history and trend charts.
- Progress dashboard: streak, adherence, cardio %, 105-day heatmap, phase
  timeline, duration/lift/volume charts, weekly fatigue check-in, VO2 reminder.
- Offline PWA (service worker, manifest, generated icons), wake lock, JSON
  export/import backups.
- Fidelity tests validating the encoded program against the source tables, and a
  GitHub Actions workflow deploying to GitHub Pages.
