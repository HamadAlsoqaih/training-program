// ============================================================================
// completion.js — the rules layer.
//
//  * plannedDay()  applies a day's personal edits (reorder / skip / added or
//                  deleted sets / changed reps, durations, rest) on top of the
//                  program's prescription. Cached per (program, day, revision).
//  * historyIndex() walks every logged day of every program ONCE per state
//                  change and indexes it by exercise. Cards read from that
//                  index instead of re-scanning the whole program each render
//                  (this is what keeps a 25-exercise day fast on a phone).
//  * completion cascade: set → exercise → day → week.
// ============================================================================
import { getDay, getWeek, dayExercises, phaseOf, totalDays, totalWeeks, PROGRAM_LIST, layoutOfRecord } from './program.js';
import { schemeSets } from './schemes.js';
import { EX } from './exercises.js';
import { hasLoggedWork, daySections } from './layouts.js';
import * as store from './state.js';
import { finishSession } from './timers.js';
import {
  indexToId, idToIndex, dateForIndex, todayId, todaySlot, timeForDayId,
  isDeloadId, deloadIdParts, deloadDayId, deloadBlocks, realToday, toISO, mapForWeek, calIndexOf,
  weekIdsInOrder, dateForId, saveWeekArrangement, isDayPast, calIndexOfDayId, pinLoggedDates, loggedDateFor, weekStartWd,
} from './schedule.js';

const DAY_MS = 24 * 3600 * 1000;

// ---------------------------------------------------------------------------
// Planned (personalised) day
// ---------------------------------------------------------------------------
// entry = { key, item, sch, sets, rest, skipped, mode, wu }
function applyOverride(item, ov) {
  if (!ov) return { sch: item.sch, rest: item.rest };
  const sch = { ...item.sch };
  if (sch.t === 'sr') {
    if (ov.sets != null) sch.sets = Math.max(1, ov.sets);
    if (ov.reps != null) sch.reps = Math.max(1, ov.reps);
  } else if (sch.t === 'time') {
    if (ov.sets != null) sch.sets = Math.max(1, ov.sets);
    if (ov.secs != null) sch.secs = Math.max(1, ov.secs);
  } else { // wuws
    if (ov.wu != null) sch.wu = Math.max(0, ov.wu);
    if (ov.ws != null) sch.ws = Math.max(0, ov.ws);
  }
  return { sch, rest: ov.rest != null ? ov.rest : item.rest };
}

// Band ↔ cable + weight. A logged exercise keeps what it was logged as (no
// stored mode = band, as it always was). One not logged yet starts on the
// mode you last picked for that exercise.
function modeOf(exId, exRec) {
  if (exRec?.mode) return exRec.mode;
  if ((exRec?.sets || []).some((x) => x && (x.done || x.weight != null || x.skipped))) return 'band';
  return store.get().settings.lastMode?.[exId] || 'band';
}
// a set written on a band exercise pins the mode it was shown in
const pinMode = (ex, entry) => {
  if (!ex.mode && entry?.mode && EX[entry.item?.ex]?.band) ex.mode = entry.mode;
};

// --- "exercise of choice" names ------------------------------------------------
// Triceps / biceps are a slot you fill with an exercise of your choice; the name
// you type is the exercise. History, last-time weights, PRs and the add-weight
// hint are kept per name (case and spaces ignored). Entries with no name stay
// under the plain exercise.
// Since 3.9.0 every other exercise works the same way for a switch (↔): the
// name typed there is its own exercise with its own weights and records, and
// the original ('' name) only reads sessions where it was really done.
export const NAMED = new Set(['triceps', 'biceps']);
export const nameKey = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

// "It's been a long time" start: the first two weeks run at 2 working sets
// wherever the program asks for 3 or more, while you learn the movements. Your
// own per-day edits still win. Easy weeks never count as "ready to add weight".
export const EASY_WEEKS = 2;
export function isEasyDay(pid, dayId) {
  if (/^e[1-9]d[1-7]$/.test(dayId || '')) return true;      // prep weeks are always easy
  if (!store.setupOf(pid).easyStart || isDeloadId(dayId)) return false;
  const m = /^w(\d+)d/.exec(dayId || '');
  return !!m && +m[1] <= EASY_WEEKS;
}
function easySch(sch, ov) {
  if (sch.t === 'wuws') return ov?.ws == null && sch.ws >= 3 ? { ...sch, ws: 2 } : sch;
  return ov?.sets == null && sch.sets >= 3 ? { ...sch, sets: 2 } : sch;
}

const planCache = new Map(); // `${pid}:${dayId}` → { rev, value }

export function plannedDay(pid, dayId) {
  const cacheKey = `${pid}:${dayId}`;
  const hit = planCache.get(cacheKey);
  if (hit && hit.rev === store.rev()) return hit.value;
  const value = buildPlanned(pid, dayId, store.day(dayId, pid), isEasyDay(pid, dayId));
  if (value) planCache.set(cacheKey, { rev: store.rev(), value });
  return value;
}

// The same, for any record — also one from an earlier, archived run.
function buildPlanned(pid, dayId, rec, easy) {
  const day = getDay(pid, dayId, layoutOfRecord(pid, rec));
  if (!day) return null;
  const plan = rec?.plan || {};
  const byKey = new Map(dayExercises(day).map((e) => [e.key, e]));

  // section order (personal order first, then any sections it doesn't mention)
  const secIdx = day.sections.map((_, si) => si);
  const secOrder = (plan.secOrder || []).filter((si) => secIdx.includes(si));
  for (const si of secIdx) if (!secOrder.includes(si)) secOrder.push(si);

  const sections = secOrder.map((si) => {
    const sec = day.sections[si];
    const itemIdx = sec.items.map((_, ii) => ii);
    const order = (plan.exOrder?.[si] || []).filter((ii) => itemIdx.includes(ii));
    for (const ii of itemIdx) if (!order.includes(ii)) order.push(ii);

    const entries = order.map((ii) => {
      const base = byKey.get(`s${si}i${ii}`);
      const ov = plan.ex?.[base.key];
      const o = applyOverride(base.item, ov);
      const sch = easy ? easySch(o.sch, ov) : o.sch;
      const { rest } = o;
      return {
        key: base.key, si, ii, item: base.item, sch, rest,
        sets: schemeSets(sch),
        wu: sch.t === 'wuws' ? sch.wu : 0,
        // removed (its last set deleted) counts like skipped: settled, no work
        skipped: !!ov?.skipped || !!ov?.removed,
        removed: !!ov?.removed,
        mode: modeOf(base.item.ex, rec?.ex?.[base.key]),
        edited: !!ov && Object.keys(ov).some((k) => !['skipped', 'removed', 'fields'].includes(k)),
      };
    });
    return { si, sec, entries };
  });

  const all = sections.flatMap((s) => s.entries);
  return { day, sections, entries: all, byKey: new Map(all.map((e) => [e.key, e])) };
}

export const plannedEntry = (pid, dayId, key) => plannedDay(pid, dayId)?.byKey.get(key) || null;

// ---------------------------------------------------------------------------
// History index — built once per state change, across ALL programs
// ---------------------------------------------------------------------------
let histCache = { rev: -1, index: null };

function buildHistoryIndex() {
  const index = new Map(); // exId → records[]
  for (const program of PROGRAM_LIST) {
    const pid = program.id;
    const bucket = store.prog(pid);
    // run 0 = the program as it runs now; 1, 2… = earlier runs put aside by
    // Restart. Old runs still count as history for every exercise.
    // A deload week you removed keeps its logged light days here (this run).
    const sources = [{ run: 0, days: bucket.days }]
      .concat((bucket.removedDeloads || []).map((a) => ({ run: 0, archived: true, days: a.days || {}, setup: { deloads: [a.block] } })))
      .concat((bucket.runs || []).map((r, k) => ({ run: k + 1, days: r.days || {}, setup: r.setup || {} })));
    for (const src of sources) for (const dayId of Object.keys(src.days)) {
      const rec = src.days[dayId];
      if (!rec || rec.auto || (!rec.ex && !rec.contacts)) continue;
      // An earlier run is rebuilt from ITS OWN setup: its deload weeks (the ids
      // restart from 1 in a new run) and its easy/prep weeks.
      let planned, oldLight = null;
      const rebuilt = src.run || src.archived;          // built from the source's own setup
      if (!rebuilt) planned = plannedDay(pid, dayId);
      else {
        const k = deloadIdParts(dayId);
        if (k) {
          const blk = (src.setup.deloads || []).find((b) => b.id === k.block);
          if (!blk) continue;
          const slot = blk.slots ? blk.slots[k.d - 1] : k.d;
          planned = buildPlanned(pid, `w${blk.week}d${slot}`, rec, false);
          oldLight = !blk.repeat && k.d >= blk.d0;
        } else {
          const easy = /^e[1-9]d/.test(dayId) || (!!src.setup.easyStart && /^w[12]d/.test(dayId));
          planned = buildPlanned(pid, dayId, rec, easy);
        }
      }
      if (!planned) continue;
      const index0 = rebuilt ? null : idToIndex(dayId, pid);
      const t = rebuilt ? (rec.finishedAt || rec.updatedAt || rec.startedAt || 0) : timeForDayId(pid, dayId);
      // A deload day is light by design — it must never be read as a plateau,
      // a PR, or a reason to add weight next time.
      const light = oldLight ?? (isDeloadId(dayId) && (getDay(pid, dayId)?.light ?? true));
      const ordOf = new Map(planned.entries.map((x, i) => [x.key, i]));
      for (const e of planned.entries) {
        const exRec = rec.ex?.[e.key];
        // Tapped ground contacts (Freestyle Jumping) live on the day, not on
        // the exercise, so they are picked up here too — jump volume needs the
        // real count, not an estimate. Guarded: ordinary days pay nothing.
        let taps = null;
        if (rec.contacts) {
          for (let si = 0; si < e.sets; si++) {
            const v = rec.contacts[`${e.key}:${si}`];
            if (v) (taps || (taps = []))[si] = v;
          }
        }
        if (!exRec && !taps) continue;
        const raw = exRec?.sets || [];
        const sets = [];
        let doneCount = 0, wsDone = 0;
        for (let si = 0; si < e.sets; si++) {
          const x = raw[si];
          if (!x || x.skipped || (!x.done && x.weight == null && x.box == null)) continue;
          sets.push({ ...x, i: si });
          if (x.done) { doneCount++; if (si >= e.wu) wsDone++; }
        }
        if (!sets.length && !exRec?.alt && !taps) continue;
        // Order by when it was ACTUALLY logged when we know that, so history is
        // true chronology across programs; fall back to the day's calendar date
        // for older records (and days logged before loggedAt existed).
        const loggedAt = Math.max(0, ...sets.map((x) => x.loggedAt || 0)) || null;
        const list = index.get(e.item.ex) || index.set(e.item.ex, []).get(e.item.ex);
        list.push({
          pid, dayId, run: src.run, archived: !!src.archived || undefined, index: index0, t, loggedAt, at: loggedAt || t, sets,
          total: e.sets, doneCount, wu: e.wu, wsTotal: e.sets - e.wu, wsDone, wuws: e.sch.t === 'wuws' || undefined,
          defReps: e.sch.reps ?? null, defSecs: e.sch.t === 'time' ? e.sch.secs ?? null : null, side: !!e.item.side, taps, deload: light,
          alt: exRec?.alt || null, mode: exRec?.mode || 'band',
          nk: nameKey(exRec?.alt),      // '' = the exercise itself, else the name it was switched to
          note: rec.note || null,
          // where it sat in the day (for the hub sync)
          exId: e.item.ex, key: e.key, ord: ordOf.get(e.key), tag: planned.day?.sections?.[e.si]?.tag || null,
          title: planned.day?.title || null, schT: e.sch.t,
        });
      }
    }
  }
  for (const list of index.values()) list.sort((a, b) => a.at - b.at);
  return index;
}

export function historyIndex() {
  if (histCache.rev !== store.rev()) {
    histCache = { rev: store.rev(), index: buildHistoryIndex() };
  }
  return histCache.index;
}

// name: only the sessions logged under that name ('' = the exercise itself, not
// switched). Leave it out for everything, switches included (volume totals).
export const historyFor = (exId, name) => {
  const list = historyIndex().get(exId) || [];
  if (name === undefined || name === null) return list;
  const k = nameKey(name);
  return list.filter((r) => r.nk === k);
};

// Each exercise split into its names: [{ exId, name, label, list }] — the
// exercise itself (name '' or null) and one group per name it was switched to.
// For per-exercise totals and PRs.
export function historyGroups() {
  const out = [];
  for (const [exId, list] of historyIndex()) {
    const by = new Map();
    for (const r of list) {
      let g = by.get(r.nk);
      if (!g) by.set(r.nk, (g = { exId, name: NAMED.has(exId) || r.nk ? r.nk : null, label: EX[exId]?.name || exId, list: [] }));
      g.list.push(r);
      if (r.alt && r.alt.trim()) g.label = altLabel(exId, r.alt);   // newest spelling wins
    }
    out.push(...by.values());
  }
  return out;
}

// What a name typed on an exercise is called on its own: "Triceps — Rope
// Pushdown" for an exercise of choice, just "Leg Press" for a switch.
export const altLabel = (exId, alt) => {
  const a = String(alt || '').trim();
  if (!a) return EX[exId]?.name || exId;
  return NAMED.has(exId) ? `${EX[exId]?.name || exId} — ${a}` : a;
};

// Names typed before on an exercise (exercise of choice or ↔ switch), most
// recent first, one spelling each — this run, earlier runs, every program.
export function namesFor(exId) {
  const seen = new Map();
  const list = historyIndex().get(exId) || [];
  for (let i = list.length - 1; i >= 0; i--) {
    const a = (list[i].alt || '').trim().replace(/\s+/g, ' ');
    if (a && !seen.has(nameKey(a))) seen.set(nameKey(a), a);
  }
  return [...seen.values()];
}

// Edit distance between two normalised names (small strings, plain DP).
function editDistance(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}
// A new name that is almost one you already used ("Rope Pushdwn" vs "Rope
// Pushdown") would quietly start a separate history. Returns the existing name
// it most likely means, or null when it is new (or exactly an existing one).
export function similarName(exId, typed) {
  const k = nameKey(typed);
  if (!k) return null;
  const names = namesFor(exId);
  if (names.some((n) => nameKey(n) === k)) return null;
  let best = null, bestD = Infinity;
  for (const n of names) {
    const nk = nameKey(n);
    const d = editDistance(k.replace(/\s/g, ''), nk.replace(/\s/g, ''));
    const limit = Math.min(nk.length, k.length) <= 5 ? 1 : 2;
    if (d <= limit && d < bestD) { best = n; bestD = d; }
  }
  return best;
}
// Fold one name into another everywhere it was logged for this exercise: this
// run, earlier runs and removed deload weeks, in every program. Returns how
// many logged entries changed.
export function renameEverywhere(exId, fromName, toName) {
  const from = nameKey(fromName), to = String(toName || '').trim().replace(/\s+/g, ' ');
  if (!from || !to || from === nameKey(to)) return 0;
  let n = 0;
  store.update((s) => {
    const fix = (pid, days, setup) => {
      for (const [dayId, rec] of Object.entries(days || {})) {
        for (const [key, x] of Object.entries(rec?.ex || {})) {
          if (!x || nameKey(x.alt) !== from) continue;
          // only the exercise it was typed on
          const id = exIdAtKey(pid, dayId, key, setup, rec);
          if (id !== exId) continue;
          x.alt = to; n++;
        }
      }
    };
    for (const [pid, b] of Object.entries(s.programs)) {
      fix(pid, b.days, null);
      for (const r of b.runs || []) fix(pid, r.days, r.setup || {});
      for (const a of b.removedDeloads || []) fix(pid, a.days, { deloads: [a.block] });
    }
  });
  return n;
}
// Exercise id at a positional key of a day (in the layout the record was logged on).
function exIdAtKey(pid, dayId, key, setup, rec) {
  const m = /^s(\d+)i(\d+)$/.exec(key);
  if (!m) return null;
  const secs = setup ? daySections(pid, setup, dayId, rec?.lv) : getDay(pid, dayId, rec?.lv)?.sections;
  return secs?.[+m[1]]?.items?.[+m[2]]?.ex ?? null;
}

// Timestamp of a given day — used to ask "what did I do BEFORE this session?"
export const dayTime = (pid, dayId) => timeForDayId(pid, dayId);

// The most recent session of this exercise ANYWHERE — any program — excluding
// the day you are currently looking at. Progression follows the exercise, not
// the program, and a mis-anchored program can never hide your history.
//   ctx: { pid, dayId } of the day being viewed, or a legacy timestamp number.
// Looking at a day that has already passed, only sessions scheduled BEFORE it
// count — a later session is not "last time" for that day.
const cutoffFor = (cur) => (cur && isDayPast(cur.pid, cur.dayId) ? timeForDayId(cur.pid, cur.dayId) : null);

export function lastSessionFor(exId, ctx, mode, name) {
  const list = historyFor(exId, name);
  const cur = typeof ctx === 'object' && ctx ? ctx : null;
  const beforeT = typeof ctx === 'number' ? ctx : null;
  const cut = cutoffFor(cur);
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    if (cur && !r.run && r.pid === cur.pid && r.dayId === cur.dayId) continue;   // this day
    if (cut != null && r.t >= cut) continue;
    if (beforeT != null && r.at >= beforeT) continue;
    if (mode && r.mode !== mode) continue;
    return r;
  }
  return null;
}

// Same, but skipping deload sessions — what "how strong am I" questions want.
export function lastWorkingSessionFor(exId, ctx, mode, name) {
  const list = historyFor(exId, name);
  const cur = typeof ctx === 'object' && ctx ? ctx : null;
  const cut = cutoffFor(cur);
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    if (r.deload) continue;
    if (cut != null && r.t >= cut) continue;
    if (cur && !r.run && r.pid === cur.pid && r.dayId === cur.dayId) continue;
    if (mode && r.mode !== mode) continue;
    return r;
  }
  return null;
}

// Reps of a logged set. A set ticked without typing reps did the prescribed
// number — the top of its range (8–10 → 10), which is what the program stores.
export const repsOf = (set, defReps) => {
  if (set?.reps != null && set.reps !== '') return +set.reps;
  return set?.done && defReps != null ? +defReps : null;
};
// Warm-up/working-set exercises (the arm supersets of the older programs) have
// no rep target. A working set ticked without typed reps counts this many.
export const WS_DEFAULT_REPS = 8;
// weight × reps of one logged set (0 when either is missing). The second
// argument is the history record (or, as before, just its default reps).
// Warm-up sets are preparation, not training volume: they count 0.
export const setVolume = (set, rec) => {
  const isRec = rec != null && typeof rec === 'object';
  const wu = isRec ? (rec.wu || 0) : 0;
  if (wu && set?.i != null && set.i < wu) return 0;
  let defReps = isRec ? rec.defReps : rec;
  if (defReps == null && isRec && rec.wuws) defReps = WS_DEFAULT_REPS;
  const r = repsOf(set, defReps);
  return set?.done && set.weight != null && set.weight !== '' && r != null ? +set.weight * r : 0;
};

// Volume load of each day of this run, keyed by day id (deload days excluded).
export function dayLoads(pid) {
  const out = new Map();
  for (const list of historyIndex().values()) {
    for (const r of list) {
      if (r.pid !== pid || r.run || r.deload) continue;
      let v = 0;
      for (const st of r.sets) v += setVolume(st, r);
      if (v) out.set(r.dayId, (out.get(r.dayId) || 0) + v);
    }
  }
  return out;
}

export function bestWeight(list) {
  let best = null;
  for (const h of list) { if (h.deload) continue; for (const s of h.sets) {
    if (s.weight != null && (best === null || +s.weight > best)) best = +s.weight;
  } }
  return best;
}

// Program rule: add weight once every WORKING set was completed cleanly —
// all of them ticked, all at the same weight, and every one reaching the
// target reps. Warm-up sets are ignored; a partial or skipped set, a set
// short of its reps, or a lighter set never triggers the hint.
// A set ticked without typing reps counts as the prescribed reps (that's how
// the app records "did what it said"). With no prescribed number (warm-up /
// working-set items), every set needs its reps typed and none may drop off.
export function overloadHint(exId, ctx, mode, name) {
  const last = lastWorkingSessionFor(exId, ctx, mode, name);
  if (!last || last.wsTotal <= 0) return null;
  if (!last.run && isEasyDay(last.pid, last.dayId)) return null;
  const ws = last.sets.filter((s) => s.i >= last.wu && s.done);
  if (ws.length < last.wsTotal) return null;
  if (ws.some((s) => s.weight == null || s.weight === '')) return null;
  const top = Math.max(...ws.map((s) => +s.weight));
  if (ws.some((s) => +s.weight < top)) return null;          // every set at that weight
  const target = last.defReps != null ? +last.defReps : null;
  if (target != null) {
    if (ws.some((s) => (s.reps != null && s.reps !== '' ? +s.reps : target) < target)) return null;
  } else {
    if (ws.some((s) => s.reps == null || s.reps === '')) return null;
    const best = Math.max(...ws.map((s) => +s.reps));
    if (ws.some((s) => +s.reps < best)) return null;
  }
  return { lastWeight: top };
}

// How much to add once the hint fires. Big compound lifts move in 2.5 kg
// steps (the back squat in 5 kg steps under 50 kg, the program's own rule);
// everything smaller moves 1 kg, because 2.5 kg on an 8 kg lateral raise is a
// 31% jump. → { next, step, small }
export const BIG_LIFTS = new Set([
  'back_squat', 'box_squat', 'squat', 'trap_bar_dl', 'rdl', 'leg_press', 'hip_thrust',
  'chest_press', 'low_row', 'mid_row', 'seated_row', 'lat_pulldown',
]);
export function weightStep(exId, lastWeight) {
  const w = +lastWeight || 0;
  const step = exId === 'back_squat' && w < 50 ? 5 : BIG_LIFTS.has(exId) ? 2.5 : 1;
  return { next: Math.round((w + step) * 10) / 10, step, small: step < 2.5 };
}

// ---------------------------------------------------------------------------
// Completion
// ---------------------------------------------------------------------------
export const requiredEntries = (planned) =>
  planned.entries.filter((e) => !e.item.opt && !e.skipped);

export function exerciseSetsDone(pid, dayId, entry) {
  const ex = store.day(dayId, pid)?.ex?.[entry.key];
  if (!ex) return 0;
  let n = 0;
  for (let i = 0; i < entry.sets; i++) if (ex.sets?.[i]?.done) n++;
  return n;
}
// A set you deliberately skipped is settled, the same as a set you did — it
// just doesn't count as work. An exercise is finished when every set is settled.
export function exerciseSetsSkipped(pid, dayId, entry) {
  const ex = store.day(dayId, pid)?.ex?.[entry.key];
  if (!ex) return 0;
  let n = 0;
  for (let i = 0; i < entry.sets; i++) if (ex.sets?.[i]?.skipped) n++;
  return n;
}
export const exerciseDone = (pid, dayId, entry) =>
  exerciseSetsDone(pid, dayId, entry) + exerciseSetsSkipped(pid, dayId, entry) >= entry.sets;

// Skip (or un-skip) a single set. Skipping clears anything logged on it, so a
// skipped set can never show up as volume or as a last-session number.
export function toggleSkipSet(pid, dayId, entry, setIdx) {
  let skipped = false, justCompleted = false;
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    clearAssumed(d);
    const ex = exRec(d, entry.key);
    const set = ex.sets[setIdx] || (ex.sets[setIdx] = {});
    skipped = !set.skipped;
    if (skipped) { set.skipped = true; delete set.done; }
    else delete set.skipped;
    if (!skipped && d.status === 'done') reopenDay(s, pid, dayId, d);   // back in: open again
    justCompleted = maybeCompleteDay(s, pid, dayId);
  });
  return { skipped, dayJustCompleted: justCompleted };
}

// A rest day counts as done once its date has passed, without tapping Done.
// Nothing is written: it's read off the calendar, so a rest day that moves
// back into the future (Start Week here, a deload or repeat week) is open
// again. A rest day you marked yourself keeps what you marked. Optional and
// training days are never closed this way.
export const restDayPassed = (pid, dayId, rec = store.day(dayId, pid)) =>
  !rec?.status && getDay(pid, dayId, layoutOfRecord(pid, rec))?.kind === 'off' && isDayPast(pid, dayId);

export function dayProgress(pid, dayId) {
  const rec = store.day(dayId, pid);
  if (rec?.status === 'done') return { pct: 1, status: 'done', auto: rec.auto };
  if (rec?.status === 'skipped') return { pct: 0, status: 'skipped' };
  if (restDayPassed(pid, dayId, rec)) return { pct: 1, status: 'done', rest: true };
  const planned = plannedDay(pid, dayId);
  if (!planned) return { pct: 0, status: null };
  const req = requiredEntries(planned);
  if (!req.length) return { pct: rec?.status === 'done' ? 1 : 0, status: rec?.status || null };
  let total = 0, done = 0;
  for (const e of req) { total += e.sets; done += exerciseSetsDone(pid, dayId, e); }
  const pct = total ? done / total : 0;
  return { pct, status: pct > 0 ? 'partial' : null, done, total };
}

export function weekProgress(pid, week) {
  const w = getWeek(pid, week);
  let doneDays = 0, skipped = 0, partial = 0;
  for (const d of w.days) {
    const p = dayProgress(pid, d.id);
    if (p.status === 'done') doneDays++;
    else if (p.status === 'skipped') skipped++;
    else if (p.pct > 0) partial++;
  }
  return {
    doneDays, skipped, partial,
    closed: doneDays + skipped === 7,
    complete: doneDays === 7,
    pct: (doneDays + skipped) / 7,
  };
}

export function firstOpenIndex(pid) {
  const n = totalDays(pid);
  for (let i = 0; i < n; i++) {
    const id = indexToId(i, pid);
    const rec = store.day(id, pid);
    if (rec?.status === 'done' || rec?.status === 'skipped' || restDayPassed(pid, id, rec)) continue;
    return i;
  }
  return n;
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------
// Every change to a day goes through here, so `updatedAt` is the day's "last
// touched" stamp: backups merge on it (newer wins) and a forgotten workout is
// judged idle from it.
const dayRec = (s, pid, dayId) => {
  const p = s.programs[pid];
  const d = p.days[dayId] || (p.days[dayId] = { status: null, ex: {} });
  d.updatedAt = Date.now();
  return d;
};
// The moment you log real work on a back-filled "assumed done" day, it stops
// being an assumption — otherwise the history index would keep ignoring it.
const clearAssumed = (d) => { if (d.auto) delete d.auto; };
const exRec = (d, key) => d.ex[key] || (d.ex[key] = { sets: [] });

// Every required set settled (done, or skipped on purpose; skipped and
// removed exercises are not required) and at least one set done.
function daySettled(s, pid, dayId) {
  const planned = plannedDay(pid, dayId);
  const rec = s.programs[pid].days[dayId];
  let anyDone = false;
  const allDone = requiredEntries(planned).every((e) => {
    const ex = rec.ex?.[e.key];
    if (!ex) return false;
    for (let i = 0; i < e.sets; i++) {
      const st = ex.sets?.[i];
      if (st?.done) anyDone = true;
      else if (!st?.skipped) return false;
    }
    return true;
  });
  if (!anyDone) {
    // a done set on an exercise that was later skipped still counts as work
    for (const ex of Object.values(rec.ex || {})) if ((ex?.sets || []).some((x) => x?.done)) { anyDone = true; break; }
  }
  return allDone && anyDone;
}
function maybeCompleteDay(s, pid, dayId) {
  const rec = s.programs[pid].days[dayId];
  if (daySettled(s, pid, dayId) && rec.status !== 'done') {
    rec.status = 'done';
    rec.finishedAt = Date.now();
    delete rec.auto;
    return true;
  }
  // waiting on optional work (see beginOptionalWait): settling the last of it
  // ends the wait, which the day screen treats like finishing the day
  if (rec.waitOpt) {
    if (!waitLive(s, pid, dayId)) { delete rec.waitOpt; return false; }
    if (rec.status === 'done' && !optionalOpen(plannedDay(pid, dayId), rec).length) return true;
  }
  return false;
}

// What to do once a day is complete (the required part settled, or the
// optional work after it, or Finish pressed while waiting):
//   { wait: [what is left] } — keep the workout going (see beginOptionalWait)
//   { elapsed }              — the workout has ended; show the summary
// force: finish now whatever is left (✓ Mark day done).
export function settleDay(pid, dayId, { force = false, now = Date.now() } = {}) {
  if (!force && !isWaitingOnOptional(pid, dayId)) {
    const left = beginOptionalWait(pid, dayId, now);
    if (left) return { wait: left };
  }
  const s = store.get();
  if (isWaitingOnOptional(pid, dayId)) return { elapsed: endOptionalWait(pid, dayId, now).total, ended: true };
  if (sessionOn(s, pid, dayId)) return { elapsed: finishSession().total, ended: true };
  return { elapsed: store.day(dayId, pid)?.elapsedMs || 0 };
}

// ---------------------------------------------------------------------------
// Optional work left after the required part (3.10.0)
// ---------------------------------------------------------------------------
// Settling the last REQUIRED set counts the day as done at once, but when
// optional exercises (core, a stretch, the jump test) are still open and the
// workout is running, the workout keeps going. The moment and the workout time
// are recorded on the day as waitOpt:
//   { at, run, end }            when the required part was finished
//   { lastAt, lastRun, lastEnd } the latest optional set ticked since
// (run = the running session's own time then, end = where its clock stood).
// The workout then ends at the last of those: when the optional work is all
// settled, when you press Finish, or by itself after OPT_QUIET with nothing
// ticked — never counting the quiet time after it.
// Only while a workout is running for that day; without one there is no time
// to keep and the day finishes as before. Days with no required exercises
// (all optional) also finish as before.
export const OPT_QUIET = 30 * 60e3;

const runMs = (sess, now) => Math.max(0, (sess.pausedAt || now) - sess.startedAt - (sess.pausedMs || 0));
const sessionOn = (s, pid, dayId) => !!s.session && s.session.pid === pid && s.session.dayId === dayId;
const waitLive = (s, pid, dayId) => !!s.programs[pid]?.days?.[dayId]?.waitOpt && sessionOn(s, pid, dayId);
// Is this day's workout running on past its required part?
export const isWaitingOnOptional = (pid, dayId, s = store.get()) => waitLive(s, pid, dayId);

const entrySettled = (e, rec) => {
  const sets = rec?.ex?.[e.key]?.sets || [];
  for (let i = 0; i < e.sets; i++) if (!sets[i]?.done && !sets[i]?.skipped) return false;
  return true;
};
// Optional exercises of a day still open (not done, skipped or removed).
function optionalOpen(planned, rec) {
  if (!planned) return [];
  return planned.entries.filter((e) => e.item.opt && !e.skipped && !entrySettled(e, rec));
}
// What is left, in plain words: an all-optional section by its title
// ("Core & Mobility"), an optional exercise in another section by its name.
function optionalLabels(planned, open) {
  const out = [];
  for (const sec of planned.sections) {
    const es = sec.entries.filter((e) => open.includes(e));
    if (!es.length) continue;
    if (sec.entries.every((e) => e.item.opt)) out.push(String(sec.sec.title || '').replace(/\s*\(optional\)\s*/i, ' ').trim());
    else out.push(...es.map((e) => String(EX[e.item.ex]?.name || e.item.ex).replace(/^optional\s+/i, '')));
  }
  return [...new Set(out.filter(Boolean))];
}
// What is still left on a waiting day (for the prompt), or [].
export function optionalLeft(pid, dayId) {
  const planned = plannedDay(pid, dayId);
  return planned ? optionalLabels(planned, optionalOpen(planned, store.day(dayId, pid))) : [];
}
// Called when a day has just been completed. Starts the wait and returns what
// is left, or null when the day should finish as before.
export function beginOptionalWait(pid, dayId, now = Date.now()) {
  let left = null;
  store.update((s) => {
    const d = s.programs[pid]?.days?.[dayId];
    if (!d || d.status !== 'done' || d.waitOpt || !sessionOn(s, pid, dayId)) return;
    const planned = plannedDay(pid, dayId);
    if (!planned || !requiredEntries(planned).length) return;
    const open = optionalOpen(planned, d);
    if (!open.length) return;
    d.waitOpt = { at: now, run: runMs(s.session, now), end: s.session.pausedAt || now };
    left = optionalLabels(planned, open);
  });
  return left;
}
// A set ticked while waiting moves the end of the workout to it.
function noteWaitTick(s, d, pid, dayId, now) {
  if (!d.waitOpt || !sessionOn(s, pid, dayId)) return;
  Object.assign(d.waitOpt, { lastAt: now, lastRun: runMs(s.session, now), lastEnd: s.session.pausedAt || now });
}
// The time you typed in while waiting is the workout time from then on.
export function noteWaitEdit(now = Date.now()) {
  store.update((s) => {
    const sess = s.session;
    const d = sess && s.programs[sess.pid]?.days?.[sess.dayId];
    if (d?.waitOpt) Object.assign(d.waitOpt, { lastAt: now, lastRun: runMs(sess, now), lastEnd: sess.pausedAt || now });
  });
}
// Hide the prompt (Continue). The wait itself goes on.
export function dismissOptionalPrompt(pid, dayId) {
  store.update((s) => { const w = s.programs[pid]?.days?.[dayId]?.waitOpt; if (w) w.ok = true; });
}
// End the wait: save the workout time at the last recorded moment and stop
// the workout. Returns { closed, run, total }.
export function endOptionalWait(pid, dayId, now = Date.now()) {
  let out = { closed: false, run: 0, total: 0 };
  store.update((s) => {
    const d = s.programs[pid]?.days?.[dayId];
    if (!d) return;
    const w = d.waitOpt;
    delete d.waitOpt;
    if (w && sessionOn(s, pid, dayId)) {
      let run, end;
      if (w.lastAt != null && w.lastRun != null) { run = w.lastRun; end = w.lastEnd; }
      else if (w.lastAt == null && w.run != null) { run = w.run; end = w.end; }
      else { run = runMs(s.session, now); end = s.session.pausedAt || now; }
      d.elapsedMs = (d.elapsedMs || 0) + run;
      d.lastStopAt = end;
      d.updatedAt = now;
      s.session = null;
      out = { closed: true, run, total: d.elapsedMs };
    } else out = { closed: false, run: 0, total: d.elapsedMs || 0 };
  });
  return out;
}

// Back to open. Unticking an OPTIONAL set while waiting leaves the day done
// (its required part still is); anything else reopens it and ends the wait —
// it starts again when the required part is finished again.
function reopenDay(s, pid, dayId, d) {
  if (d.waitOpt && daySettled(s, pid, dayId)) return;
  d.status = null; delete d.finishedAt; delete d.waitOpt;
}

export function toggleSet(pid, dayId, entry, setIdx, extras = {}) {
  let justCompleted = false;
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    clearAssumed(d);
    const ex = exRec(d, entry.key);
    pinMode(ex, entry);
    const cur = ex.sets[setIdx];
    if (cur?.done) {
      ex.sets[setIdx] = { ...cur, done: false };
      if (d.status === 'done') reopenDay(s, pid, dayId, d);
    } else {
      ex.sets[setIdx] = { ...(cur || {}), done: true, ...extras, loggedAt: Date.now() };
      delete ex.sets[setIdx].skipped;        // ticking a set un-skips it
      d.lastLoggedAt = Date.now();
      noteWaitTick(s, d, pid, dayId, d.lastLoggedAt);
      justCompleted = maybeCompleteDay(s, pid, dayId);
    }
  });
  return { dayJustCompleted: justCompleted };
}

// Save what's typed in a set's boxes. Only the keys passed are written, so a
// field that isn't on the card never wipes a value logged earlier.
export function setLog(pid, dayId, entry, setIdx, patch) {
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    clearAssumed(d);
    const ex = exRec(d, entry.key);
    pinMode(ex, entry);
    const cur = { ...(ex.sets[setIdx] || {}) };
    for (const [k, v] of Object.entries(patch || {})) if (v !== undefined) cur[k] = v;
    ex.sets[setIdx] = cur;
  });
}

// includeOpt: tick optional exercises too (a section that is ALL optional)
// weights: { [entryKey]: [kg per set] } — saved on any set that has none yet,
// so "✓ all" keeps the weight each box was showing.
export function completeSection(pid, dayId, entries, { includeOpt = false, weights = null } = {}) {
  let just = false;
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    clearAssumed(d);
    for (const e of entries) {
      if ((e.item.opt && !includeOpt) || e.skipped) continue;
      const ex = exRec(d, e.key);
      pinMode(ex, e);
      const w = weights?.[e.key];
      for (let i = 0; i < e.sets; i++) {
        const cur = ex.sets[i] || {};
        if (cur.done || cur.skipped) continue;  // logged or skipped: leave it exactly as it is
        const set = { ...cur, done: true, loggedAt: Date.now() };
        if (w && w[i] != null && (cur.weight == null || cur.weight === '')) set.weight = w[i];
        // a hold ticked this way lasted its timer (yours, else the program's)
        if (e.sch.t === 'time' && set.secs == null) set.secs = s.settings.durOv?.[`${e.item.ex}@${e.sch.secs}`] ?? e.sch.secs;
        ex.sets[i] = set;
      }
    }
    d.lastLoggedAt = Date.now();
    noteWaitTick(s, d, pid, dayId, d.lastLoggedAt);
    just = maybeCompleteDay(s, pid, dayId);
  });
  return just;
}

export function markDay(pid, dayId, status, extra = {}) {
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    d.status = status;
    if (status === 'done') d.finishedAt = d.finishedAt || Date.now();
    if (status === 'skipped') d.skipReason = extra.reason || '';
    if (status === null) { delete d.finishedAt; delete d.skipReason; delete d.auto; }
    delete d.waitOpt;                      // marked by hand: no waiting on optional work
    Object.assign(d, extra.fields || {});
  });
}

// --- pain, 0–10 per area, kept on the day ------------------------------------
// The program's rules read pain scores ("≤ 2/10 for two weeks", "≤ 3/10 that
// settles within 24 h"), so they are logged where the session is.
export const PAIN_AREAS = [['shoulder', 'Shoulder'], ['knee', 'Knee'], ['back', 'Back']];
export function setPain(pid, dayId, area, value) {
  if (!PAIN_AREAS.some(([k]) => k === area)) return;
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    const pain = { ...(d.pain || {}) };
    if (value == null || !Number.isFinite(+value)) delete pain[area];
    else pain[area] = Math.max(0, Math.min(10, Math.round(+value)));
    if (Object.keys(pain).length) d.pain = pain; else delete d.pain;
  });
}
// Every day with a pain score, oldest first: [{ dayId, date, pain }]
export function painLog(pid = store.activePid()) {
  const out = [];
  for (const [dayId, rec] of Object.entries(store.prog(pid).days || {})) {
    if (!rec?.pain || !Object.keys(rec.pain).length) continue;
    const date = loggedDateFor(dayId, pid);
    if (date) out.push({ dayId, date, pain: rec.pain });
  }
  return out.sort((a, b) => a.date - b.date);
}
// Highest score per area over the last `days` days (null = none logged).
export function painMax(pid = store.activePid(), days = 14, now = new Date()) {
  const from = now.getTime() - days * DAY_MS;
  const max = {};
  for (const { date, pain } of painLog(pid)) {
    if (date.getTime() < from || date.getTime() > now.getTime() + DAY_MS) continue;
    for (const [k, v] of Object.entries(pain)) max[k] = Math.max(max[k] ?? 0, v);
  }
  return max;
}

export function setNote(pid, dayId, note) {
  store.update((s) => { dayRec(s, pid, dayId).note = note; });
}

export function setExerciseField(pid, dayId, key, patch) {
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    clearAssumed(d);
    Object.assign(exRec(d, key), patch);
  });
}

export function seedBefore(pid, index) {
  store.update((s) => {
    const p = s.programs[pid];
    for (let i = 0; i < index; i++) {
      const id = indexToId(i, pid);
      const existing = p.days[id];
      if (existing?.status === 'done' || existing?.status === 'skipped') continue;
      p.days[id] = { ...(existing || { ex: {} }), status: 'done', auto: true, cardioDone: true };
    }
  });
}

// --- per-day plan edits -----------------------------------------------------
// A "live" day is the one you are training right now: the active program's
// today, or any day with a running session. Edits there apply immediately to
// that day only and never ask about scope — nothing must interrupt a workout.
export function isLiveDay(pid, dayId) {
  const s = store.get();
  if (s.session?.pid === pid && s.session?.dayId === dayId) return true;
  return pid === s.activeProgram && dayId === todayId(undefined, pid);
}

// scope: 'day' (this day only) | 'phase' (same day-slot across this phase,
// skipping days already completed so history is never rewritten).
export function dayIdsForScope(pid, dayId, scope) {
  if (scope !== 'phase' || isDeloadId(dayId)) return [dayId];
  // The same SESSION across the phase — read week and slot from the id itself,
  // since a position can hold a different session if you've rearranged days.
  const m = /^w(\d+)d([1-7])$/.exec(dayId);
  if (!m) return [dayId];
  const week = +m[1];
  const d = +m[2];
  const phase = phaseOf(pid, week);
  if (!phase) return [dayId];
  const ids = [];
  for (let w = phase.weeks[0]; w <= Math.min(phase.weeks[1], totalWeeks(pid)); w++) {
    const id = `w${w}d${d}`;
    const st = store.day(id, pid)?.status;
    if (id !== dayId && (st === 'done' || st === 'skipped')) continue;
    ids.push(id);
  }
  return ids;
}

export function patchPlan(pid, dayId, key, patch, scope = 'day') {
  const ids = dayIdsForScope(pid, dayId, scope);
  store.update((s) => {
    for (const id of ids) {
      const d = dayRec(s, pid, id);
      const plan = d.plan || (d.plan = {});
      const ex = plan.ex || (plan.ex = {});
      const cur = ex[key] || (ex[key] = {});
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete cur[k]; else cur[k] = v;
      }
      if (!Object.keys(cur).length) delete ex[key];
    }
  });
  return ids.length;
}

// Skip (or put back) a whole exercise. Skipping can settle the last open
// exercise, so the day is checked like after a set: every exercise done or
// skipped, at least one set done → finished. Putting one back reopens it.
// Returns { n, dayJustCompleted }.
export function toggleSkipExercise(pid, dayId, key, skipped, scope = 'day') {
  const n = patchPlan(pid, dayId, key, { skipped: skipped || null }, scope);
  let just = false;
  store.update((s) => {
    const d = s.programs[pid]?.days?.[dayId];
    if (!d) return;
    if (skipped) just = maybeCompleteDay(s, pid, dayId);
    else if (d.status === 'done' && !daySettled(s, pid, dayId)) reopenDay(s, pid, dayId, d);
  });
  return { n, dayJustCompleted: just };
}

// Delete one set row: drop its logged data and shrink the prescription.
// Returns true when deleting it just finished the day (it was the last open set).
export function deleteSet(pid, dayId, entry, setIdx) {
  let just = false;
  const isWU = entry.sch.t === 'wuws' && setIdx < entry.wu;
  const patch = entry.sch.t === 'wuws'
    ? (isWU ? { wu: Math.max(0, entry.sch.wu - 1) } : { ws: Math.max(0, entry.sch.ws - 1) })
    : { sets: Math.max(1, entry.sch.sets - 1) };
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    const ex = d.ex[entry.key];
    if (ex?.sets) ex.sets.splice(setIdx, 1);
    // tapped ground contacts are kept per set index: shift the later ones down
    if (d.contacts) {
      const pre = `${entry.key}:`, moved = {};
      for (const [k, v] of Object.entries(d.contacts)) {
        if (!k.startsWith(pre)) continue;
        const i = +k.slice(pre.length);
        delete d.contacts[k];
        if (i < setIdx) moved[k] = v; else if (i > setIdx) moved[`${pre}${i - 1}`] = v;
      }
      Object.assign(d.contacts, moved);
    }
    const plan = d.plan || (d.plan = {});
    const pex = plan.ex || (plan.ex = {});
    pex[entry.key] = { ...(pex[entry.key] || {}), ...patch };
  });
  // checked after the save, so the plan is read with the set already gone
  store.update((s) => { just = maybeCompleteDay(s, pid, dayId); });
  return just;
}

// Deleting an exercise's last set takes the exercise off that day (asked
// first). It counts as settled, like a skip, and can be put back.
export function removeExercise(pid, dayId, key) {
  let just = false;
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    if (d.ex?.[key]) d.ex[key].sets = [];           // the deleted set's numbers go with it
    if (d.contacts) for (const k of Object.keys(d.contacts)) if (k.startsWith(`${key}:`)) delete d.contacts[k];
    const plan = d.plan || (d.plan = {});
    const pex = plan.ex || (plan.ex = {});
    pex[key] = { ...(pex[key] || {}), removed: true };
  });
  store.update((s) => { just = maybeCompleteDay(s, pid, dayId); });
  return just;
}
// Putting it back brings the program's set count back too.
export const restoreExercise = (pid, dayId, key) =>
  patchPlan(pid, dayId, key, { removed: null, sets: null, wu: null, ws: null }, 'day');

// "Only for this day" field changes; null clears them.
export const saveDayFields = (pid, dayId, key, fields) => patchPlan(pid, dayId, key, { fields: fields || null }, 'day');

export function addSet(pid, dayId, entry) {
  const patch = entry.sch.t === 'wuws'
    ? { ws: entry.sch.ws + 1 }
    : { sets: entry.sch.sets + 1 };
  patchPlan(pid, dayId, entry.key, patch, 'day');
}

function currentOrders(pid, dayId) {
  const day = getDay(pid, dayId);
  const rec = store.day(dayId, pid);
  const plan = rec?.plan || {};
  const secOrder = [];
  for (const si of (plan.secOrder || [])) if (day.sections[si]) secOrder.push(si);
  day.sections.forEach((_, si) => { if (!secOrder.includes(si)) secOrder.push(si); });
  return { day, secOrder, plan };
}

export function moveSection(pid, dayId, si, dir) {
  const { secOrder } = currentOrders(pid, dayId);
  const at = secOrder.indexOf(si), to = at + dir;
  if (at < 0 || to < 0 || to >= secOrder.length) return false;
  [secOrder[at], secOrder[to]] = [secOrder[to], secOrder[at]];
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    (d.plan || (d.plan = {})).secOrder = secOrder;
  });
  return true;
}

export function moveExercise(pid, dayId, si, ii, dir) {
  const { day, plan } = currentOrders(pid, dayId);
  const sec = day.sections[si];
  const order = [];
  for (const x of (plan.exOrder?.[si] || [])) if (sec.items[x] !== undefined) order.push(x);
  sec.items.forEach((_, x) => { if (!order.includes(x)) order.push(x); });
  const at = order.indexOf(ii), to = at + dir;
  if (at < 0 || to < 0 || to >= order.length) return false;
  [order[at], order[to]] = [order[to], order[at]];
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    const plan2 = d.plan || (d.plan = {});
    (plan2.exOrder || (plan2.exOrder = {}))[si] = order;
  });
  return true;
}

// Commit a whole new item order for one section (used by drag-to-reorder).
export function setExerciseOrder(pid, dayId, si, order) {
  store.update((s) => {
    const d = dayRec(s, pid, dayId);
    const plan = d.plan || (d.plan = {});
    (plan.exOrder || (plan.exOrder = {}))[si] = order;
  });
}

export function resetDayPlan(pid, dayId) {
  store.update((s) => { delete dayRec(s, pid, dayId).plan; });
}
export const hasCustomPlan = (pid, dayId) => {
  const p = store.day(dayId, pid)?.plan;
  return !!p && (p.secOrder?.length || p.exOrder || (p.ex && Object.keys(p.ex).length));
};

// ---------------------------------------------------------------------------
// Inserted deload weeks
// ---------------------------------------------------------------------------
// Splices one extra calendar week in ahead of the week you are training. The
// deload runs from today through the end of that week, mirroring the same
// weekday's session at one set; afterwards the week replays from Day 1 at full
// volume. Program indices never move, so nothing renumbers.
//
// Days you had already trained this week are MOVED onto the block, so the
// replayed week starts genuinely clean and no logged set is lost.
// Where a deload can start: today (or tomorrow, if you already trained today)
// or any later program day — never a week that already has a block, never in
// prep. Returns program indices, earliest first.
export function deloadStartChoices(pid = store.activePid(), now = new Date()) {
  const slot = todaySlot(pid, now);
  if (slot.state !== 'active' || slot.prep) return [];
  const n = totalDays(pid);
  let first = slot.deload ? slot.deload.block.at : slot.index;
  if (!slot.deload && dayTouched(pid, indexToId(first, pid))) first += 1;
  const blocked = new Set(deloadBlocks(pid).map((b) => b.at));
  const out = [];
  for (let i = Math.max(0, first); i < n; i++) {
    const at = Math.floor(i / 7) * 7;
    if (blocked.has(at)) continue;
    if (slot.deload && i < slot.deload.block.at + 7 && at === slot.deload.block.at) continue;
    out.push(i);
  }
  return out;
}

// startIndex: the program day the deload starts on (default: the first choice).
export function deloadPlanFor(pid = store.activePid(), now = new Date(), startIndex = null) {
  const choices = deloadStartChoices(pid, now);
  if (!choices.length) return null;
  const i = startIndex == null ? choices[0] : startIndex;
  if (!choices.includes(i)) return null;
  const week = Math.floor(i / 7) + 1;
  const d0 = (i % 7) + 1;
  return { week, at: (week - 1) * 7, d0, deloadDays: 8 - d0, start: i, today: i === choices[0] };
}

// ids never repeat — not across runs, not after a block is removed — so an old
// "k1d3" in history can never be confused with a new block's day
const usedBlockIds = (p) => [...(p.setup.deloads || []),
  ...(p.removedDeloads || []).map((a) => a.block),
  ...(p.runs || []).flatMap((r) => r.setup?.deloads || [])].reduce((m, b) => Math.max(m, b?.id || 0), 0);

const dayTouched = (pid, dayId) => {
  const rec = store.day(dayId, pid);
  if (!rec || rec.auto) return false;
  if (rec.status === 'done' || rec.status === 'skipped') return true;
  return Object.values(rec.ex || {}).some((x) => (x.sets || []).some((v) => v?.done));
};

export function insertDeload(pid = store.activePid(), now = new Date(), startIndex = null) {
  const plan = deloadPlanFor(pid, now, startIndex);
  if (!plan) return null;
  pinLoggedDates(pid);
  let created = null;
  store.update((s) => {
    const p = s.programs[pid];
    const list = p.setup.deloads || (p.setup.deloads = []);
    // ids never repeat across runs, so an archived "k1d3" can't be confused with a new one
    const id = usedBlockIds(p) + 1;
    // Which session sits at each position of that week, frozen now — the block
    // is a fixed event and must not change if you rearrange your days later.
    const slots = Array.from({ length: 7 }, (_, pos) =>
      +/d(\d)$/.exec(indexToId(plan.at + pos, pid))[1]);
    created = { id, week: plan.week, at: plan.at, d0: plan.d0, slots, startedAt: Date.now() };
    list.push(created);

    // carry this week's finished days across so the replay starts clean
    for (let d = 1; d < plan.d0; d++) {
      const from = `w${plan.week}d${slots[d - 1]}`;
      if (!p.days[from]) continue;
      p.days[deloadDayId(id, d)] = p.days[from];
      delete p.days[from];
      if (s.session?.pid === pid && s.session?.dayId === from) s.session.dayId = deloadDayId(id, d);
    }
  });
  return created;
}

// ---------------------------------------------------------------------------
// Repeat a week
// ---------------------------------------------------------------------------
// Missed a phase entry (or just want another go)? A repeat is a full-volume
// copy of a program week, spliced into the calendar right after it — the same
// machinery as a deload block, never light. Program indices never move: the
// original week keeps everything you logged, the copy has its own day ids
// ("k3d1"…), and every later week moves back by 7 days.
//
// Which week can be repeated:
//   * the week you are in — the copy starts the day after it ends;
//   * the week just finished, while today's week has nothing logged yet — the
//     copy takes over this calendar week, starting from its first day.
export function repeatPlanFor(pid = store.activePid(), now = new Date()) {
  const slot = todaySlot(pid, now);
  if (slot.state !== 'active' || slot.deload || slot.prep) return null;
  const cw = Math.floor(slot.index / 7) + 1;
  const n = totalWeeks(pid);
  const thisWeekTouched = Array.from({ length: 7 }, (_, p) => indexToId((cw - 1) * 7 + p, pid))
    .some((id) => dayTouched(pid, id));
  const out = [];
  if (cw < n) out.push({ week: cw, at: cw * 7, when: 'next' });
  if (cw > 1 && !thisWeekTouched) out.push({ week: cw - 1, at: (cw - 1) * 7, when: 'now' });
  return out.length ? out : null;
}
export const repeatPlanForWeek = (pid, week, now = new Date()) =>
  (repeatPlanFor(pid, now) || []).find((x) => x.week === week) || null;

export function insertRepeat(pid, week, now = new Date()) {
  const plan = repeatPlanForWeek(pid, week, now);
  if (!plan) return null;
  pinLoggedDates(pid);
  let created = null;
  store.update((s) => {
    const p = s.programs[pid];
    const list = p.setup.deloads || (p.setup.deloads = []);
    const id = usedBlockIds(p) + 1;
    // the week's order as it stands now, frozen — the copy is a fixed event
    const slots = Array.from({ length: 7 }, (_, pos) =>
      +/d(\d)$/.exec(indexToId((plan.week - 1) * 7 + pos, pid))[1]);
    created = { id, week: plan.week, at: plan.at, d0: 1, slots, repeat: true, startedAt: Date.now() };
    list.push(created);
  });
  return created;
}

// Did you actually log anything on the block's deload sessions? (Days carried
// over from before the deload don't count — removing the block moves them back.)
export function deloadHasWork(pid, block) {
  for (let d = block.d0; d <= 7; d++) {
    const rec = store.day(deloadDayId(block.id, d), pid);
    if (!rec) continue;
    if (rec.status === 'done' || rec.note) return true;
    if (Object.values(rec.ex || {}).some((x) => (x.sets || []).some((v) => v?.done || v?.weight != null))) return true;
  }
  return false;
}

// Restarting the schedule: drop deload blocks at or after program index
// `fromAt` that hold no logged work (they'd push a fresh start back a week).
export function clearEmptyDeloadsFrom(pid, fromAt) {
  let n = 0;
  for (const b of deloadBlocks(pid)) {
    if (b.at >= fromAt && !deloadHasWork(pid, b) && removeDeload(pid, b.id)) n++;
  }
  return n;
}

export function removeDeload(pid, blockId) {
  const block = deloadBlocks(pid).find((b) => b.id === blockId);
  if (!block) return false;
  pinLoggedDates(pid);
  store.update((s) => {
    const p = s.programs[pid];
    p.setup.deloads = (p.setup.deloads || []).filter((b) => b.id !== blockId);
    const kept = {};
    for (let d = 1; d <= 7; d++) {
      const id = deloadDayId(blockId, d);
      const rec = p.days[id];
      if (!rec) continue;
      delete p.days[id];
      if (d < block.d0) {
        // full-volume days go back where they came from — unless that day has
        // its own log by now, in which case this one is kept as history
        const back = `w${block.week}d${block.slots ? block.slots[d - 1] : d}`;
        if (!p.days[back] || !hasLoggedWork(p.days[back])) p.days[back] = rec;
        else if (hasLoggedWork(rec) || rec.note) kept[id] = rec;
      } else if (hasLoggedWork(rec) || rec.note) {
        // a light day you trained stays in your history (never as a deload to undo)
        kept[id] = rec;
      }
      if (s.session?.pid === pid && s.session?.dayId === id) s.session = null;
    }
    if (Object.keys(kept).length) {
      (p.removedDeloads || (p.removedDeloads = [])).push({ block: { ...block }, removedAt: Date.now(), days: kept });
    }
  });
  return true;
}

// ---------------------------------------------------------------------------
// Forgotten workouts
// ---------------------------------------------------------------------------
// A workout left running (you never pressed Finish) used to count forever, so
// the next time you opened the app it said 19 hours. It now closes by itself
// once it has gone quiet:
//   * a workout on an earlier day: after 1 hour with nothing ticked or typed;
//   * today's workout: after 3 hours (you may still be at the gym).
// The clock stops 5 minutes after your last ticked set and never counts more
// than 3 hours. With nothing ticked there is nothing to keep, so it is dropped.
export const STALE = { idlePast: 3600e3, idleToday: 3 * 3600e3, afterLast: 5 * 60e3, max: 3 * 3600e3 };

export function closeStaleSession(now = Date.now()) {
  const s = store.get();
  const sess = s.session;
  if (!sess) return null;
  const rec = store.day(sess.dayId, sess.pid) || {};
  // past its required part: 30 min with nothing ticked ends it at the last
  // recorded moment (no extra minutes)
  if (rec.waitOpt && rec.status === 'done') {
    const w = rec.waitOpt;
    if (now - (w.lastAt ?? w.at) < OPT_QUIET) return null;
    const r = endOptionalWait(sess.pid, sess.dayId, now);
    return { pid: sess.pid, dayId: sess.dayId, elapsed: r.run, kept: true, optional: true };
  }
  const setTimes = [];
  for (const x of Object.values(rec.ex || {})) {
    for (const v of x.sets || []) if (v?.done && v.loggedAt) setTimes.push(v.loggedAt);
  }
  const lastSet = setTimes.length ? Math.max(...setTimes) : 0;
  const lastActive = Math.max(sess.startedAt || 0, sess.pausedAt || 0, lastSet,
    rec.lastLoggedAt || 0, rec.updatedAt || 0);
  const isToday = sess.pid === s.activeProgram && sess.dayId === todayId(new Date(now), sess.pid);
  if (now - lastActive < (isToday ? STALE.idleToday : STALE.idlePast)) return null;

  let elapsed = 0;
  if (lastSet) {
    let end = Math.min(now, lastSet + STALE.afterLast);
    if (sess.pausedAt) end = Math.min(end, sess.pausedAt);
    elapsed = Math.max(0, Math.min(STALE.max, end - sess.startedAt - (sess.pausedMs || 0)));
  }
  const { pid, dayId } = sess;
  store.update((st) => {
    if (elapsed) {
      const d = dayRec(st, pid, dayId);
      d.elapsedMs = (d.elapsedMs || 0) + elapsed;
      d.lastStopAt = sess.startedAt + (sess.pausedMs || 0) + elapsed;
    }
    st.session = null;
  });
  return { pid, dayId, elapsed, kept: !!lastSet };
}

// ---------------------------------------------------------------------------
// Restart
// ---------------------------------------------------------------------------
// Day records are keyed by program position ("w1d1"), so starting over from
// Week 1 would show the old Week 1 as already done. Restart puts the current
// run aside instead: its days stay in every exercise's history (last time,
// charts, bests) but no longer count toward the new run's weeks.
export function restartProgram(pid) {
  store.update((s) => {
    const p = s.programs[pid];
    const kept = Object.fromEntries(Object.entries(p.days || {}).filter(([, r]) => r && !r.auto));
    // removed deload weeks' logged days belong to this run's history too
    const removed = p.removedDeloads || [];
    for (const a of removed) Object.assign(kept, a.days);
    if (Object.keys(kept).length || (p.fatigue || []).length) {
      const setup = JSON.parse(JSON.stringify(p.setup || {}));
      setup.deloads = [...(setup.deloads || []), ...removed.map((a) => a.block)];
      (p.runs || (p.runs = [])).push({
        startedAt: p.startedAt || null, endedAt: Date.now(),
        setup, days: kept, fatigue: p.fatigue || [],
      });
    }
    p.removedDeloads = [];
    p.days = {};
    p.fatigue = [];
    p.startedAt = Date.now();
    const su = p.setup;
    su.deloads = [];
    delete su.weekSwaps; delete su.weekMaps; delete su.mapHistory; delete su.easyStart; delete su.prepWeeks; delete su.prepMap;
    if (s.session?.pid === pid) s.session = null;
    // a new run gets its own finish screen, deload advice and backup nudges
    if (s.settings.celebrated) delete s.settings.celebrated[pid];
    if (s.settings.deloadDismissed) delete s.settings.deloadDismissed[pid];
    if (pid === s.activeProgram) s.settings.backupPromptWeek = 0;
  });
}

// ---------------------------------------------------------------------------
// Old "easy start" → prep weeks
// ---------------------------------------------------------------------------
// The first version of easy start made Weeks 1–2 of the program the easy
// weeks. It is now 2 prep weeks BEFORE Week 1. A program still inside those
// two weeks converts: what was Week 1 / Week 2 becomes Prep 1 / Prep 2 (same
// dates, logs moved along), and the program's own Week 1 starts 2 weeks later.
// Past Week 2 there's nothing left to gain, so it keeps the old behaviour.
export function migrateEasyStart(now = new Date()) {
  const moved = [];
  for (const program of PROGRAM_LIST) {
    const pid = program.id;
    const su = store.setupOf(pid);
    if (!su.easyStart || su.prepWeeks || !su.anchorDate || !/^w1d/.test(su.anchorDay || '')) continue;
    if ((su.deloads || []).length || todaySlot(pid, now).index >= 14) continue;
    store.update((s) => {
      const b = s.programs[pid];
      const [y, m, d] = b.setup.anchorDate.split('-').map(Number);
      b.setup.anchorDate = toISO(new Date(y, m - 1, d + 14, 12));
      b.setup.prepWeeks = 2;
      b.setup.prepMap = { ...mapForWeek(1, pid) };
      delete b.setup.easyStart;
      // one-off arrangements and ratings were for the old Weeks 1-2 (now prep)
      if (b.setup.weekMaps) { delete b.setup.weekMaps[1]; delete b.setup.weekMaps[2]; }
      if (b.setup.weekSwaps) { delete b.setup.weekSwaps[1]; delete b.setup.weekSwaps[2]; }
      b.fatigue = (b.fatigue || []).filter((f) => f.week > 2);
      for (const id of Object.keys(b.days)) {
        const k = /^w([12])d([1-7])$/.exec(id);
        if (!k) continue;
        const to = `e${k[1]}d${k[2]}`;
        if (!b.days[to]) b.days[to] = b.days[id];
        delete b.days[id];
      }
      const sk = s.session?.pid === pid && /^w([12])d([1-7])$/.exec(s.session.dayId);
      if (sk) s.session.dayId = `e${sk[1]}d${sk[2]}`;
    });
    moved.push(pid);
  }
  return moved;
}

// Settings → "Save weekdays": change the usual week without moving anything
// you already trained. If this week has a day gone by or logged, the change
// starts next week (🗓 Organize this week covers the current one).
// Returns the week it applies from.
export function saveUsualWeek(pid, map, now = new Date()) {
  const slot = todaySlot(pid, now);
  const cw = Math.max(1, Math.floor(Math.max(0, slot.index) / 7) + 1);
  const today = toISO(realToday(pid, now));
  const touched = !slot.prep && weekIdsInOrder(cw, pid).some((id) => {
    const d = dateForId(id, pid), rec = store.day(id, pid);
    return (d && toISO(d) < today) || (rec && !rec.auto && (rec.status
      || Object.values(rec.ex || {}).some((x) => (x.sets || []).some((v) => v?.done))));
  });
  const from = touched ? cw + 1 : cw;
  saveWeekArrangement(pid, from, map, 'every');
  return from;
}

// ---------------------------------------------------------------------------
// Start Week N here
// ---------------------------------------------------------------------------
// "This session starts Week N, on this date." The week keeps the order its
// sessions are in now, rotated so the chosen session comes first, and from Week
// N on your week starts on that date's weekday. Earlier weeks keep their own
// arrangement — every logged day keeps its record, and its date only moves if
// it sat on the one weekday that now belongs to the following week.
//
// Which weeks can start here: the week you are in and the next one (Week 1
// while you are in prep weeks).
export function startWeekChoices(pid = store.activePid(), now = new Date()) {
  const slot = todaySlot(pid, now);
  if (slot.state !== 'active' || slot.deload) return [];
  if (slot.prep) return [1];
  const cw = Math.floor(slot.index / 7) + 1;
  return [cw, cw + 1].filter((w) => w >= 1 && w <= totalWeeks(pid));
}

// "Where are you now?": today (dateNoon) is Week `week`, slot `slot`. The
// anchor is read as a calendar slot, so a deload or repeat week before this
// week moves it back by those weeks; logged days keep their dates.
export function setWhereAmI(pid, week, slot, dateNoon) {
  const shift = calIndexOf((week - 1) * 7, pid) - (week - 1) * 7;
  const anchor = new Date(dateNoon.getFullYear(), dateNoon.getMonth(), dateNoon.getDate() - shift, 12);
  pinLoggedDates(pid);
  store.update((s) => {
    const setup = s.programs[pid].setup;
    setup.anchorDate = toISO(anchor);
    setup.anchorDay = `w${week}d${slot}`;
  });
  return `w${week}d${slot}`;
}

export function startWeekHere(pid, week, slot, dateISO) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12);
  const ws = date.getDay();
  const order = weekIdsInOrder(week, pid).map((id) => +/d(\d)$/.exec(id)[1]);
  const at = order.indexOf(slot);
  if (at < 0) return false;
  const rotated = order.slice(at).concat(order.slice(0, at));
  const map = {};
  rotated.forEach((sl, p) => { map[sl] = (ws + p) % 7; });
  // earlier weeks keep the arrangement they really had
  const keep = Array.from({ length: Math.max(0, week - 1) }, (_, i) => ({ from: i + 1, map: { ...mapForWeek(i + 1, pid) } }));
  const prepFrozen = store.setupOf(pid).prepWeeks && !store.setupOf(pid).prepMap ? { ...mapForWeek(1, pid) } : null;
  // The anchor is read as a calendar slot, so a deload or repeat block before
  // this week shifts it: move the anchor back by those weeks to land Day 1 on
  // `date` exactly.
  const shift = calIndexOf((week - 1) * 7, pid) - (week - 1) * 7;
  const anchor = new Date(y, m - 1, d - shift, 12);
  pinLoggedDates(pid);
  store.update((s) => {
    const su = s.programs[pid].setup;
    if (prepFrozen) su.prepMap = prepFrozen;
    // one entry per earlier week is exact and survives the new week start
    su.mapHistory = keep.concat([{ from: week, map }]);
    su.dayMap = { ...map };
    su.weekStart = ws;
    su.anchorDate = toISO(anchor);
    su.anchorDay = `w${week}d${slot}`;
    // one-off arrangements are folded into the per-week entries above
    su.weekMaps = {};
    su.weekSwaps = {};
  });
  // An empty REST day of an earlier week can land behind you after the move
  // (its weekday now opens the next week). It was a rest day either way, so it
  // is marked as rested rather than flagged as a missed day.
  store.update((s) => {
    const p = s.programs[pid];
    for (let i = 0; i < (week - 1) * 7; i++) {
      const id = indexToId(i, pid);
      const rec = p.days[id];
      if (getDay(pid, id)?.kind !== 'off' || rec?.status) continue;
      if (!rec) p.days[id] = { status: 'done', auto: true, ex: {} };
      else { rec.status = 'done'; rec.finishedAt = rec.finishedAt || Date.now(); }
    }
  });
  return true;
}

// Phones from before "remember band / cable": take each band exercise's last
// logged mode from history once, so the first card opens on it.
export function seedLastModes() {
  if (store.get().settings.lastModeSeeded) return false;
  const modes = {};
  for (const [exId, list] of historyIndex()) {
    if (!EX[exId]?.band || !list.length) continue;
    modes[exId] = list[list.length - 1].mode || 'band';
  }
  store.update((s) => {
    s.settings.lastMode = { ...modes, ...(s.settings.lastMode || {}) };
    s.settings.lastModeSeeded = true;
  });
  return true;
}

export function rememberMode(exId, mode) {
  store.update((s) => { (s.settings.lastMode || (s.settings.lastMode = {}))[exId] = mode; });
}

// --- optional days (the volleyball day) ---------------------------------------
// "Make it a rest day": the day counts as done, as a rest day. Undo puts it back.
export function setRestInstead(pid, dayId, on) {
  if (on) markDay(pid, dayId, 'done', { fields: { rested: true } });
  else markDay(pid, dayId, null, { fields: { rested: false } });
}
export const isRestedInstead = (pid, dayId) => {
  const rec = store.day(dayId, pid);
  return !!rec?.rested && rec.status === 'done';
};

// If you made this week's optional day a rest day, a LATER rest day of the same
// week (today or still ahead, nothing else on it) can take the session instead.
// Returns the optional day's id, or null. Program weeks only (not a deload or
// repeat block, which have a fixed order).
export function optionalDayToMoveHere(pid, dayId) {
  const m = /^w(\d+)d([1-7])$/.exec(dayId || '');
  if (!m) return null;
  const rec = store.day(dayId, pid);
  if (getDay(pid, dayId, layoutOfRecord(pid, rec))?.kind !== 'off' || isDayPast(pid, dayId)) return null;
  if (Object.values(rec?.ex || {}).some((x) => (x.sets || []).some((v) => v?.done))) return null;
  const week = +m[1];
  const here = calIndexOfDayId(pid, dayId);
  for (const id of weekIdsInOrder(week, pid)) {
    if (id === dayId || !getDay(pid, id)?.optional || !isRestedInstead(pid, id)) continue;
    if (calIndexOfDayId(pid, id) < here) return id;
  }
  return null;
}

// Swap the two days for that week only: the optional session lands on this
// date, the rest day on the date it left (already passed, so it counts done).
export function moveOptionalHere(pid, dayId) {
  const opt = optionalDayToMoveHere(pid, dayId);
  if (!opt) return null;
  const week = +/^w(\d+)/.exec(dayId)[1];
  const a = +/d([1-7])$/.exec(opt)[1], b = +/d([1-7])$/.exec(dayId)[1];
  const map = { ...mapForWeek(week, pid) };
  [map[a], map[b]] = [map[b], map[a]];
  saveWeekArrangement(pid, week, map, 'week');
  setRestInstead(pid, opt, false);
  return opt;
}

// --- "Do this today" ------------------------------------------------------------
// A workout earlier THIS program week that you didn't do (nothing ticked, not
// finished) can swap with today's session, for this week only: it moves to
// today, today's session moves to the missed date (and can be moved again the
// same way). Days with logged work never move. Program weeks only: deload,
// repeat and prep weeks have their own fixed order and day ids.
const REST_KINDS = new Set(['off', 'rest']);
const HARD = new Set(['upper', 'strength', 'plyo', 'lower']);
const hasWork = (rec) => !!rec && (
  (rec.contacts && Object.keys(rec.contacts).length > 0)
  || Object.values(rec.ex || {}).some((x) => x?.vb || (x?.sets || []).some((v) => v?.done)));

// { ok: true, todayId, clash } or { ok: false, reason } (reason: a short plain
// line for the day page) or null when the button doesn't apply at all.
export function doTodayCheck(pid, dayId, now = new Date()) {
  const m = /^w(\d+)d([1-7])$/.exec(dayId || '');
  if (!m || !store.prog(pid)?.started) return null;
  const day = getDay(pid, dayId);
  if (!day || REST_KINDS.has(day.kind) || !isDayPast(pid, dayId, now)) return null;
  const rec = store.day(dayId, pid);
  if (rec?.status === 'done' || hasWork(rec)) return null;            // done, assumed done or logged
  const slot = todaySlot(pid, now);
  if (slot.state !== 'active' || slot.prep || slot.deload) return null;
  const tId = indexToId(slot.index, pid);
  const week = +m[1];
  if (+/^w(\d+)/.exec(tId)[1] !== week) return null;                 // only within this week
  const tRec = store.day(tId, pid);
  if (tRec?.status === 'done' || hasWork(tRec)) {
    return { ok: false, reason: 'Today’s session is already done or has logged work, so this one can’t move to today.' };
  }
  if (tRec?.status === 'skipped') {
    return { ok: false, reason: 'Today’s session is marked skipped. Unskip it first to move this one to today.' };
  }
  // would the swap put two hard sessions of the same kind back to back?
  const map = swappedMap(pid, week, dayId, tId);
  const order = Array.from({ length: 7 }, (_, p) => {
    for (let d = 1; d <= 7; d++) if (posIn(map, d, pid) === p) return d;
    return p + 1;
  });
  let clash = null;
  for (let p = 0; p < 6; p++) {
    const a = getDay(pid, `w${week}d${order[p]}`)?.kind, b = getDay(pid, `w${week}d${order[p + 1]}`)?.kind;
    if (a && a === b && HARD.has(a)) { clash = a; break; }
  }
  return { ok: true, todayId: tId, clash };
}
const posIn = (map, d, pid) => (map[d] - weekStartWd(pid) + 7) % 7;
function swappedMap(pid, week, a, b) {
  const x = +/d([1-7])$/.exec(a)[1], y = +/d([1-7])$/.exec(b)[1];
  const map = { ...mapForWeek(week, pid) };
  [map[x], map[y]] = [map[y], map[x]];
  return map;
}
// Do it: returns the moved day's id (now today's), or null.
export function doThisToday(pid, dayId, now = new Date()) {
  const c = doTodayCheck(pid, dayId, now);
  if (!c?.ok) return null;
  const week = +/^w(\d+)/.exec(dayId)[1];
  // you want to do it now: a skip on it no longer stands, and it must not
  // keep the missed date pinned (it only had a note or pain score, if anything)
  if (store.day(dayId, pid)?.status === 'skipped') markDay(pid, dayId, null);
  store.update((s) => { const d = s.programs[pid].days[dayId]; if (d) delete d.date; });
  saveWeekArrangement(pid, week, swappedMap(pid, week, dayId, c.todayId), 'week');
  return dayId;
}
