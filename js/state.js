// ============================================================================
// state.js — localStorage-backed store.
//
// Schema v2 (multi-program). Everything a program owns — schedule anchor,
// day records, fatigue log — lives in its own bucket under `programs`, so two
// programs never collide and you can switch between them without losing data.
//
// {
//   version: 2,
//   activeProgram: 'p15',
//   programs: {
//     p15: {
//       started, startedAt,
//       setup:   { anchorDate, anchorDay, rolloverHour, dayMap, weekSwaps,
//                  deloads: [ { id, week, at, d0, startedAt } ] },
//       days:    { "w3d6": DayRecord, "k1d3": DayRecord (inserted deload) },
//       fatigue: [ { week, rating, at } ],
//     },
//     p12: { ... },
//   },
//   session:  { pid, dayId, startedAt, pausedAt, pausedMs } | null,
//   settings: { ...global preferences... },
// }
//
// DayRecord = {
//   status: 'done'|'skipped'|null, auto: true (back-filled), finishedAt,
//   ex: { "s0i2": { sets: [{done, weight, reps}], alt, mode } },
//   plan: {                       // per-day customisation (see completion.js)
//     secOrder: [1,0,2], exOrder: { "0": [2,0,1] },
//     ex: { "s0i2": { sets, reps, secs, rest, skipped } },
//   },
//   note, skipReason, cardioDone, startedAt, elapsedMs, contacts
// }
// ============================================================================
import { PROGRAM_LIST, DEFAULT_PROGRAM, V1_PROGRAM } from './registry.js';
import { hasLoggedWork, remapToCurrent } from './layouts.js';

const KEY = 't15.state.v1'; // key kept stable so existing installs migrate in place

const emptyProgram = () => ({
  started: false,
  startedAt: null,
  setup: { anchorDate: null, anchorDay: 'w1d1', rolloverHour: 4, dayMap: null, weekSwaps: {}, deloads: [] },
  days: {},
  fatigue: [],
  runs: [],   // earlier runs put aside by "Restart": { startedAt, endedAt, setup, days, fatigue }
  removedDeloads: [],   // deload weeks you removed, with their logged days: { block, removedAt, days }
});

const DEFAULTS = () => ({
  version: 2,
  activeProgram: DEFAULT_PROGRAM,
  // a brand-new bucket starts on the program's current layout (nothing to freeze)
  programs: Object.fromEntries(PROGRAM_LIST.map((p) => {
    const b = emptyProgram();
    if (p.layoutVersion > 1) b.setup.layoutV = p.layoutVersion;
    return [p.id, b];
  })),
  session: null,
  settings: {
    sound: true, wakeLock: true, autoRest: true,
    reminderTime: '17:00', remindersOn: false, notifyTimer: true, reminderSig: '',
    vo2SwapAck: false, squatVariation: '',
    backupPromptWeek: 0,
    accent: '#3b82f6',      // theme colour (settings → appearance)
    accentV2: true,         // blue became the default (see hydrate)
    durOv: {}, restOv: {},  // sticky timer/rest overrides, key "exId@prescribed"
  },
  onboarded: false,
});

// The exact text this copy of the app last read or wrote. If storage holds
// anything else, another copy (the home-screen app and a browser tab, or two
// tabs) saved since — see syncFromStorage().
let lastRaw = null;
let state = load();
let revision = 0;           // bumped on every write — memo caches key off this
const listeners = new Set();

function readRaw() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

function load() {
  let parsed = null;
  const raw = readRaw();
  lastRaw = raw;
  try {
    if (raw) parsed = JSON.parse(raw);
  } catch { /* corrupt storage → start clean */ }
  if (!parsed) return DEFAULTS();
  return parsed.version >= 2 ? hydrate(parsed) : migrateV1(parsed);
}

// The default colour went from amber to blue. A phone still on the old amber
// default moves to blue once; picking amber yourself afterwards sticks.
function migrateAccent(settings, saved) {
  if (saved && !saved.accentV2) {
    if (!saved.accent || saved.accent.toLowerCase() === '#fbbf24') settings.accent = '#3b82f6';
    settings.accentV2 = true;
  }
  return settings;
}

// Fill in anything a newer app version added that an older save lacks.
function hydrate(saved) {
  const base = DEFAULTS();
  const programs = {};
  for (const p of PROGRAM_LIST) {
    const s = saved.programs?.[p.id] || {};
    programs[p.id] = {
      ...emptyProgram(), ...s,
      setup: { ...emptyProgram().setup, ...(s.setup || {}) },
      days: s.days || {},
      fatigue: s.fatigue || [],
      runs: Array.isArray(s.runs) ? s.runs : [],
      removedDeloads: Array.isArray(s.removedDeloads) ? s.removedDeloads : [],
    };
  }
  pinOldDefaultWeek(programs);
  freezeLayouts(programs);
  // A program this version doesn't know (a backup from a newer version, or a
  // program since retired) is never thrown away: it is kept as-is so it comes
  // back out in the next export.
  const extraPrograms = { ...(saved.extraPrograms || {}) };
  for (const [id, b] of Object.entries(saved.programs || {})) {
    if (!PROGRAM_LIST.some((p) => p.id === id) && b && typeof b === 'object') extraPrograms[id] = b;
  }
  return {
    ...base, ...saved,
    programs,
    extraPrograms,
    settings: migrateAccent({ ...base.settings, ...(saved.settings || {}) }, saved.settings),
    activeProgram: PROGRAM_LIST.some((p) => p.id === saved.activeProgram)
      ? saved.activeProgram : DEFAULT_PROGRAM,
  };
}

// A program that changes its default week keeps the old one as
// `previousDefaultDayMap`. A program already started on the default (no week
// saved, e.g. switched to from the Programs list) is pinned to that old week,
// so an update never moves days on a running program.
function pinOldDefaultWeek(programs) {
  for (const p of PROGRAM_LIST) {
    const b = programs[p.id];
    if (!p.previousDefaultDayMap || !b?.started || !b.setup || b.setup.dayMap) continue;
    const old = { ...p.previousDefaultDayMap };
    b.setup = { ...b.setup, dayMap: old, weekStart: b.setup.weekStart ?? old[1] };
  }
}

// A program that changes what sits inside its sessions bumps `layoutVersion`.
// Every day with something LOGGED (this run and earlier runs) is stamped with
// the layout it was logged on, so it keeps showing — and indexing — exactly
// the exercises you trained. A day with nothing logged (edits made ahead of
// time, a name or band pick) follows the current layout instead: its keys are
// translated by exercise (layouts.js). That also repairs future days that an
// earlier version froze on an old layout.
function freezeLayouts(programs) {
  for (const p of PROGRAM_LIST) {
    const target = p.layoutVersion || 1;
    const b = programs[p.id];
    if (!b || target <= 1) continue;
    const cur = b.setup.layoutV || 1;
    if (cur < target) {
      const stamp = (days) => {
        for (const rec of Object.values(days || {})) {
          if (rec && typeof rec === 'object' && !rec.lv && hasLoggedWork(rec)) rec.lv = cur;
        }
      };
      stamp(b.days);
      for (const r of b.runs || []) stamp(r.days);
      for (const a of b.removedDeloads || []) stamp(a.days);
    }
    // this run: anything not logged, still on an older layout → current
    const from = (rec) => rec.lv || (cur < target ? cur : 0);
    for (const [id, rec] of Object.entries(b.days || {})) {
      if (!rec || typeof rec !== 'object' || hasLoggedWork(rec)) continue;
      const lv = from(rec);
      if (lv && lv < target) b.days[id] = remapToCurrent(p.id, b.setup, id, rec, lv);
    }
    b.setup = { ...b.setup, layoutV: target };
  }
}

// v1 → v2: the old single-program save becomes the 15-week program's bucket.
function migrateV1(old) {
  const next = DEFAULTS();
  next.programs[V1_PROGRAM] = {
    ...emptyProgram(),
    started: !!old.setup?.done,
    startedAt: old.setup?.done ? Date.now() : null,
    setup: {
      ...emptyProgram().setup,
      anchorDate: old.setup?.anchorDate ?? null,
      anchorDay: old.setup?.anchorDay ?? 'w1d1',
      rolloverHour: old.setup?.rolloverHour ?? 4,
      dayMap: old.setup?.dayMap ?? null,
      weekSwaps: old.setup?.weekSwaps ?? {},
    },
    days: old.days || {},
    fatigue: old.fatigue || [],
  };
  next.settings = migrateAccent({ ...next.settings, ...(old.settings || {}) }, old.settings || {});
  next.session = old.session ? { ...old.session, pid: V1_PROGRAM } : null;
  next.onboarded = !!old.setup?.done;
  next.activeProgram = V1_PROGRAM;
  return next;
}

// A failed save (storage full, private mode) used to be silent: you kept
// logging and lost it all on the next reload. The app now hears about it once,
// and again only after a save has worked in between.
let saveFailed = false;
const saveErrorListeners = new Set();
export const onSaveError = (fn) => { saveErrorListeners.add(fn); return () => saveErrorListeners.delete(fn); };

function persist() {
  try {
    const raw = JSON.stringify(state);
    localStorage.setItem(KEY, raw);
    lastRaw = raw;
    saveFailed = false;
  } catch (e) {
    console.error('persist failed', e);
    if (!saveFailed) saveErrorListeners.forEach((l) => { try { l(e); } catch { /* ignore */ } });
    saveFailed = true;
  }
}

export const get = () => state;
export const rev = () => revision;

// Another copy of the app saved since this one last read? Then pick up what it
// saved before changing anything, so this copy never writes back an older
// state over it. Every change goes through update(fn), which re-applies the
// change on top of the latest save — sets logged in either copy all survive.
export function syncFromStorage() {
  const raw = readRaw();
  if (raw == null || raw === lastRaw) return false;
  const fresh = load();
  if (!fresh) return false;
  state = fresh;
  revision++;
  return true;
}

export function update(fn) {
  syncFromStorage();
  fn(state);
  revision++;
  persist();
  listeners.forEach((l) => { try { l(state); } catch (e) { console.error(e); } });
}

// Live: when the other copy saves (or this one comes back to the front),
// redraw with its changes.
const externalListeners = new Set();
// Called after this copy picked up a save made by another copy, so the screen
// can redraw with it.
export function onExternalChange(fn) { externalListeners.add(fn); return () => externalListeners.delete(fn); }
const pickUp = () => {
  if (!syncFromStorage()) return;
  listeners.forEach((l) => { try { l(state); } catch (e) { console.error(e); } });
  externalListeners.forEach((l) => { try { l(state); } catch (e) { console.error(e); } });
};
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) pickUp(); });
  window.addEventListener('focus', pickUp);
  window.addEventListener('pageshow', pickUp);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pickUp(); });
  }
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// --- program-scoped accessors ----------------------------------------------
export const activePid = () => state.activeProgram;
export const prog = (pid = state.activeProgram) =>
  state.programs[pid] || (state.programs[pid] = emptyProgram());
export const setupOf = (pid = state.activeProgram) => prog(pid).setup;
export const day = (dayId, pid = state.activeProgram) => prog(pid).days[dayId] || null;

export function ensureDay(dayId, pid = state.activeProgram) {
  const p = prog(pid);
  if (!p.days[dayId]) p.days[dayId] = { status: null, ex: {} };
  return p.days[dayId];
}

export function setActiveProgram(pid) {
  update((s) => {
    s.activeProgram = pid;
    const p = s.programs[pid] || (s.programs[pid] = emptyProgram());
    if (!p.started) { p.started = true; p.startedAt = Date.now(); }
    if (s.session && s.session.pid !== pid) s.session = null;
  });
}

// --- export / import --------------------------------------------------------
export function exportJson() {
  return JSON.stringify({ app: '15-week-program', exportedAt: new Date().toISOString(), state }, null, 2);
}

// When a day was last touched. Older records predate `updatedAt`, so fall back
// to the newest timestamp the record carries anywhere.
export function dayStamp(rec) {
  if (!rec || typeof rec !== 'object') return 0;
  let t = Math.max(rec.updatedAt || 0, rec.lastLoggedAt || 0, rec.finishedAt || 0, rec.startedAt || 0);
  for (const x of Object.values(rec.ex || {})) {
    for (const v of x?.sets || []) if (v?.loggedAt > t) t = v.loggedAt;
  }
  return t;
}

function parseBackup(text) {
  const parsed = JSON.parse(text);
  let incoming = parsed.state || parsed;
  if (!incoming || typeof incoming !== 'object' || (!incoming.programs && !incoming.days)) {
    throw new Error('That file is not a training backup');
  }
  if (!incoming.version || incoming.version < 2) incoming = migrateV1(incoming);
  else incoming = hydrate(incoming);
  return { incoming, exportedAt: parsed.exportedAt || null };
}

// What a backup holds, for the "Import this backup?" question.
export function previewBackup(text) {
  const { incoming, exportedAt } = parseBackup(text);
  let days = 0, newer = 0, added = 0;
  for (const p of PROGRAM_LIST) {
    const theirs = incoming.programs[p.id]?.days || {};
    const mine = state.programs[p.id]?.days || {};
    for (const [id, rec] of Object.entries(theirs)) {
      days++;
      if (!mine[id]) added++;
      else if (dayStamp(rec) > dayStamp(mine[id])) newer++;
    }
  }
  // programs this app version doesn't run: kept, not imported into the plan
  const unknown = Object.entries(incoming.extraPrograms || {}).map(([id, b]) => ({
    id, days: Object.keys(b?.days || {}).length + (b?.runs || []).reduce((n, r) => n + Object.keys(r?.days || {}).length, 0),
  }));
  return { exportedAt, days, added, newer, unknown };
}

// mode 'merge': days only in the backup are added; a day on both sides keeps
// whichever was changed more recently (a tie keeps this phone's).
// mode 'replace': everything becomes the backup.
export function importJson(text, mode /* 'replace' | 'merge' */) {
  const { incoming } = parseBackup(text);

  update((s) => {
    if (mode === 'replace') {
      Object.assign(s, incoming);
    } else {
      for (const p of PROGRAM_LIST) {
        const mine = s.programs[p.id], theirs = incoming.programs[p.id];
        if (!theirs) continue;
        const seen = new Set((mine.runs || []).map((r) => `${r.startedAt}:${r.endedAt}`));
        mine.runs = [...(mine.runs || []), ...(theirs.runs || []).filter((r) => !seen.has(`${r.startedAt}:${r.endedAt}`))];
        // A backup of a DIFFERENT run (taken before you restarted, say) must not
        // pour its days into this run: it is kept as an earlier run instead.
        // (after a Restart, any backup not from this run counts — even an old
        // one that never recorded a start time)
        const otherRun = mine.started && theirs.started && (theirs.startedAt ?? null) !== (mine.startedAt ?? null)
          && ((mine.runs || []).length > 0 || (!!mine.startedAt && !!theirs.startedAt));
        if (otherRun) {
          const kept = Object.fromEntries(Object.entries(theirs.days || {}).filter(([, r]) => r && !r.auto));
          const old = mine.runs.find((r) => r.startedAt === theirs.startedAt);
          if (old) {
            for (const [id, rec] of Object.entries(kept)) {
              if (!old.days[id] || dayStamp(rec) > dayStamp(old.days[id])) old.days[id] = rec;
            }
          } else if (Object.keys(kept).length) {
            mine.runs.push({ startedAt: theirs.startedAt, endedAt: null,
              setup: JSON.parse(JSON.stringify(theirs.setup || {})), days: kept, fatigue: theirs.fatigue || [] });
          }
          continue;
        }
        const days = { ...mine.days };
        for (const [id, rec] of Object.entries(theirs.days || {})) {
          if (!days[id] || dayStamp(rec) > dayStamp(days[id])) days[id] = rec;
        }
        mine.days = days;
        mine.fatigue = [...(theirs.fatigue || []), ...mine.fatigue]
          .filter((f, i, a) => a.findIndex((x) => x.week === f.week) === i);
        if (!mine.started && theirs.started) {
          mine.started = true; mine.startedAt = theirs.startedAt; mine.setup = theirs.setup;
        }
      }
      // Unknown programs ride along untouched (this phone's copy wins a tie).
      s.extraPrograms = { ...(incoming.extraPrograms || {}), ...(s.extraPrograms || {}) };
      if (!s.onboarded && incoming.onboarded) {
        s.onboarded = true;
        s.activeProgram = incoming.activeProgram;
      }
    }
  });
}

export function resetAll() {
  state = DEFAULTS();
  revision++;
  persist();
  listeners.forEach((l) => l(state));
}
