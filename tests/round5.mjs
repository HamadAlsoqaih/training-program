// Round 5: deload on a chosen day (and removing a planned one), removed deload
// weeks keep their logged days, two open copies don't overwrite each other,
// plan-only future days follow the current layout, typo'd names, logged days
// keep their dates, unknown programs on import, warm-up/working-set volume.
// Run: node tests/round5.mjs
globalThis.localStorage = { _v: null, getItem() { return this._v; }, setItem(_k, v) { this._v = v; }, removeItem() { this._v = null; } };
const store = await import('../js/state.js');
const sched = await import('../js/schedule.js');
const comp = await import('../js/completion.js');
const { getDay } = await import('../js/program.js');

let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
const DAY = 86400000;
const noon = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const Z = 'rz';
const S = (w, reps) => ({ done: true, weight: w, reps, loggedAt: Date.now() });
// TODAY is day 5 (a rest day) of week 3: program index 18
const ws = (noon(0).getDay() - 4 + 7) % 7;
const map = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, (ws + d - 1) % 7]));
const backup = (days = {}, extra = {}, setup = {}) => JSON.stringify({ state: {
  version: 2, activeProgram: Z, onboarded: true,
  programs: { rz: { started: true, startedAt: Date.now() - 60 * DAY,
    setup: { anchorDate: sched.toISO(noon(0)), anchorDay: 'w3d5', rolloverHour: 0, deloads: [], layoutV: 3, dayMap: map, weekStart: ws, ...setup },
    days, fatigue: [], runs: [] }, ...extra },
  settings: {},
} });
const load = (...a) => store.importJson(backup(...a), 'replace');
const p = () => store.prog(Z);

// --- 1. deload on a chosen day ------------------------------------------------------
load();
const ch = comp.deloadStartChoices(Z);
eq('choices start today', ch[0], 18);
eq('a later day can be picked', ch.includes(25), true);
eq('nothing before today', ch.some((i) => i < 18), false);
comp.insertDeload(Z, undefined, 25);                       // week 4, day 5
let b = sched.deloadBlocks(Z);
eq('planned deload: one block in week 4 from day 5', b.map((x) => [x.week, x.at, x.d0]), [[4, 21, 5]]);
eq('today is still a normal day', sched.todayId(undefined, Z), 'w3d5');
eq('that week can\'t get a second block', comp.deloadStartChoices(Z).some((i) => i >= 21 && i < 28), false);
eq('an invalid start is refused', comp.insertDeload(Z, undefined, 10), null);
comp.removeDeload(Z, b[0].id);
eq('planned deload removed before it starts', sched.deloadBlocks(Z).length, 0);
eq('nothing logged → nothing kept', p().removedDeloads.length, 0);

// --- 2. removing a started deload keeps its logged light days -----------------------
load();
comp.insertDeload(Z, undefined, 18);                       // starts today
b = sched.deloadBlocks(Z)[0];
eq('deload starts today', /^k\d+d5$/.test(sched.todayId(undefined, Z)), true);
const tid = sched.deloadDayId(b.id, 7);                    // its Lower A light day
const si = getDay(Z, tid).sections.findIndex((x) => x.tag === 'strength');
const exId = getDay(Z, tid).sections[si].items[0].ex;
store.update((s) => { s.programs.rz.days[tid] = { status: null, ex: { [`s${si}i0`]: { sets: [S(20, 10)] } } }; });
const before = comp.historyFor(exId).length;
eq('logged light day is in history', before >= 1, true);
comp.removeDeload(Z, b.id);
eq('block gone', sched.deloadBlocks(Z).length, 0);
eq('its logged day is kept as history', Object.keys(p().removedDeloads[0]?.days || {}), [tid]);
eq('history still has the session', comp.historyFor(exId).length, before);
comp.insertDeload(Z, undefined, 18);
eq('block ids are never reused', sched.deloadBlocks(Z)[0].id, b.id + 1);
comp.restartProgram(Z);
eq('restart folds removed weeks into the run', [p().removedDeloads.length, Object.keys(p().runs.at(-1).days).includes(tid)], [0, true]);

// --- 3. two open copies ---------------------------------------------------------------
load();
store.update((s) => { s.programs.rz.days.w3d1 = { status: null, ex: { s2i0: { sets: [S(30, 10)] } } }; });
// the other copy (tab / home-screen app) saves a set on another day
const other = JSON.parse(localStorage._v);
other.programs.rz.days.w3d3 = { status: null, ex: { s2i0: { sets: [S(60, 5)] } } };
localStorage._v = JSON.stringify(other);
// this copy logs something without having reloaded
store.update((s) => { s.programs.rz.days.w3d4 = { status: null, ex: { s2i0: { sets: [S(40, 8)] } } }; });
const saved = JSON.parse(localStorage._v).programs.rz.days;
eq('no set lost: both copies\' logs saved', ['w3d1', 'w3d3', 'w3d4'].map((id) => saved[id]?.ex.s2i0.sets[0].weight), [30, 60, 40]);
eq('this copy sees the other\'s set', store.day('w3d3', Z)?.ex.s2i0.sets[0].weight, 60);
// the same exercise on the same day, both copies
const o2 = JSON.parse(localStorage._v);
o2.programs.rz.days.w3d1.ex.s2i0.sets[1] = S(32, 10);
localStorage._v = JSON.stringify(o2);
store.update((s) => { s.programs.rz.days.w3d1.ex.s2i0.sets[2] = S(34, 10); });
eq('same exercise, both copies: all sets kept', store.day('w3d1', Z).ex.s2i0.sets.map((x) => x.weight), [30, 32, 34]);
eq('pickUp is a no-op when nothing changed', store.syncFromStorage(), false);

// --- 4. plan-only future days follow the current layout ---------------------------------
// Upper A: v2 strength = … 4 lateral_raise, 5 face_pull, 6 pec_deck, 7 cable_lat_raise
//          v3 strength = … 4 pec_deck, 5 lateral_raise, 6 face_pull
load({
  w5d1: { lv: 2, plan: { ex: { s2i5: { skipped: true }, s2i6: { ws: 2 } } } },     // a phase edit, nothing logged
  w2d1: { lv: 2, status: 'done', ex: { s2i7: { sets: [S(5, 15)] } } },            // logged: stays as trained
}, {}, { layoutV: 2 });
const fut = store.day('w5d1', Z);
eq('future record no longer pinned to the old layout', fut.lv, undefined);
eq('face pull skip follows face pull', fut.plan.ex, { s2i6: { skipped: true }, s2i4: { ws: 2 } });
eq('future Upper A has no cable lateral raise', getDay(Z, 'w5d1').sections[2].items.some((x) => x.ex === 'cable_lat_raise'), false);
eq('logged old day keeps its layout', [store.day('w2d1', Z).lv, getDay(Z, 'w2d1').sections[2].items[7].ex], [2, 'cable_lat_raise']);

// --- 5a. a typo'd name -----------------------------------------------------------------
load({ w2d1: { status: 'done', ex: { s3i0: { alt: 'Rope Pushdown', sets: [S(20, 12)] } } } });
eq('typo is caught', comp.similarName('triceps', 'rope pushdwn'), 'Rope Pushdown');
eq('same name (any case/spaces) is fine', comp.similarName('triceps', ' rope  pushdown '), null);
eq('a different exercise is fine', comp.similarName('triceps', 'Skullcrusher'), null);
eq('other exercise\'s names don\'t count', comp.similarName('biceps', 'rope pushdwn'), null);
store.update((s) => { s.programs.rz.days.w3d1 = { status: 'done', ex: { s3i0: { alt: 'Rope Pushdwn', sets: [S(22, 12)] } } }; });
eq('rename/merge everywhere', comp.renameEverywhere('triceps', 'Rope Pushdwn', 'Rope Pushdown'), 1);
eq('one history again', [comp.namesFor('triceps'), comp.historyFor('triceps', 'Rope Pushdown').length], [['Rope Pushdown'], 2]);

// --- 5b. logged days keep their date when the week changes ------------------------------
load({ w3d1: { status: 'done', ex: { s2i0: { sets: [S(30, 10)] } } } });
const wasDate = sched.toISO(sched.dateForId('w3d1', Z));
const moved = { ...map, 1: map[2], 2: map[1] };            // swap the weekdays of day 1 and 2 from week 3 on
sched.saveWeekArrangement(Z, 3, moved, 'every');
eq('the calendar moved day 1', sched.toISO(sched.dateForId('w3d1', Z)) !== wasDate, true);
eq('the logged day keeps its date', [store.day('w3d1', Z).date, sched.toISO(sched.loggedDateFor('w3d1', Z))], [wasDate, wasDate]);
eq('stats time uses it', sched.timeForDayId(Z, 'w3d1'), sched.loggedDateFor('w3d1', Z).getTime());
eq('unlogged days aren\'t pinned', store.day('w3d2', Z)?.date, undefined);

// --- 5c. unknown programs on import ------------------------------------------------------
const withUnknown = backup({}, { zz: { started: true, days: { w1d1: { status: 'done' }, w1d2: { status: 'done' } } } });
eq('preview warns', store.previewBackup(withUnknown).unknown, [{ id: 'zz', days: 2 }]);
store.importJson(withUnknown, 'replace');
eq('kept, not dropped', Object.keys(store.get().extraPrograms.zz.days).length, 2);
eq('still in the next export', JSON.parse(store.exportJson()).state.extraPrograms.zz.started, true);
load();
store.importJson(withUnknown, 'merge');
eq('merge keeps it too', !!store.get().extraPrograms.zz, true);
eq('not shown as a program', store.get().programs.zz, undefined);

// --- 5d. warm-up / working-set volume ----------------------------------------------------
const rec = { wu: 1, wuws: true, defReps: null };
eq('warm-up set: no volume', comp.setVolume({ i: 0, done: true, weight: 20 }, rec), 0);
eq('working set, no reps typed: counts 8', comp.setVolume({ i: 1, done: true, weight: 20 }, rec), 160);
eq('working set, reps typed', comp.setVolume({ i: 1, done: true, weight: 20, reps: 6 }, rec), 120);
eq('normal exercise unchanged', comp.setVolume({ done: true, weight: 10 }, { wu: 0, defReps: 10 }), 100);
eq('old call shape still works', comp.setVolume({ done: true, weight: 10 }, 10), 100);

if (fails) { console.error(`\n${fails} check(s) failed`); process.exit(1); }
console.log('✓ All round-5 checks passed');
