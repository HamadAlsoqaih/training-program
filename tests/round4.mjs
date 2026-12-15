// "✓ all" weights, reps default to the top of the range, last time after a
// deload / on a past day, same-session "load is falling", and the optional
// day as a rest day (and moving it to a later rest day).
// Run: node tests/round4.mjs
globalThis.localStorage = { _v: null, getItem() { return this._v; }, setItem(_k, v) { this._v = v; }, removeItem() { this._v = null; } };
const store = await import('../js/state.js');
const sched = await import('../js/schedule.js');
const comp = await import('../js/completion.js');
const { buildProgramReport } = await import('../js/report.js');
const { loadIsFalling } = await import('../js/analytics.js');
const { getDay } = await import('../js/program.js');

let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
const DAY = 86400000;
const noon = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const Z = 'rz';
const S = (w, reps) => ({ done: true, weight: w, reps, loggedAt: 0 });
// arrange the week so TODAY is day 5 (a rest day); anchor = this week
const ws = (noon(0).getDay() - 4 + 7) % 7;
const map = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, (ws + d - 1) % 7]));
const load = (anchorDay, days = {}, deloads = []) => store.importJson(JSON.stringify({ state: {
  version: 2, activeProgram: Z, onboarded: true,
  programs: { rz: { started: true, startedAt: Date.now() - 60 * DAY,
    setup: { anchorDate: sched.toISO(noon(0)), anchorDay, rolloverHour: 0, deloads, layoutV: 3, dayMap: map, weekStart: ws },
    days, fatigue: [], runs: [] } },
  settings: {},
} }), 'replace');
// Upper A main block s2: i0 chest press (3×10), i5 lateral raise (3×10)

// --- 1. ✓ all ---------------------------------------------------------------------
load('w3d1', { w3d1: { status: null, ex: {
  s2i0: { sets: [S(30, null), { skipped: true }] },          // set 1 logged, set 2 skipped
} } });
const entries = comp.plannedDay(Z, 'w3d1').sections.find((x) => x.sec.tag === 'strength').entries;
comp.completeSection(Z, 'w3d1', entries, { weights: { s2i0: [99, 40, 40], s2i1: [50, 0] } });
const ex = store.day('w3d1', Z).ex;
eq('✓ all: a logged set is left as it was', ex.s2i0.sets[0], S(30, null));
eq('✓ all: a skipped set stays skipped', [!!ex.s2i0.sets[1].skipped, !!ex.s2i0.sets[1].done], [true, false]);
eq('✓ all: the box weight is saved', ex.s2i0.sets[2].weight, 40);
eq('✓ all: a blank box saves 0', ex.s2i1.sets.map((x) => x.weight), [50, 0]);
eq('✓ all: no weights given → none saved', ex.s2i2.sets.map((x) => x.weight), [undefined, undefined, undefined]);

// --- 2. reps default to the top of the range --------------------------------------
eq('repsOf: typed wins', comp.repsOf({ done: true, reps: 7 }, 10), 7);
eq('repsOf: blank ticked = top', comp.repsOf({ done: true, reps: null }, 10), 10);
eq('repsOf: not ticked = none', comp.repsOf({ reps: null }, 10), null);
load('w2d1', { w1d1: { status: 'done', ex: { s2i0: { sets: [S(20, null), S(20, null), S(20, 8)] } } } });
const r = buildProgramReport(Z);
eq('report volume counts untyped reps as 10', r.exercises.find((e) => e.id === 'chest_press').volumeKg, 20 * 10 + 20 * 10 + 20 * 8);
eq('weekly volume too', r.weekly[0].volumeKg, 560);

// --- 3. after a deload, last time = last working session ---------------------------
// deload block 1 = a deload of Week 2 placed before Week 3 (days k1d1..k1d7)
const blk = { id: 1, week: 2, at: 14, d0: 1 };
load('w3d1', {
  w2d1: { status: 'done', ex: { s2i0: { sets: [S(40, 10), S(40, 10), S(40, 10)] } } },
  k1d1: { status: 'done', ex: { s2i0: { sets: [S(25, 10), S(25, 10), S(25, 10)] } } },
}, [blk]);
const ctx = { pid: Z, dayId: 'w3d1' };
eq('the deload is the newest session', comp.lastSessionFor('chest_press', ctx)?.dayId, 'k1d1');
eq('working last time skips it', comp.lastWorkingSessionFor('chest_press', ctx)?.dayId, 'w2d1');

// --- 5. a past day only looks at sessions before it ---------------------------------
load('w3d5', {
  w1d1: { status: 'done', ex: { s2i0: { sets: [S(20, 10), S(20, 10), S(20, 10)] } } },
  w2d1: { status: 'done', ex: { s2i0: { sets: [S(25, 10), S(25, 10), S(25, 10)] } } },
  w3d1: { status: 'done', ex: { s2i0: { sets: [S(30, 10), S(30, 10), S(30, 10)] } } },
});
eq('today: last time is the newest', comp.lastSessionFor('chest_press', { pid: Z, dayId: 'w4d1' })?.dayId, 'w3d1');
eq('past Week 2 day: last time is Week 1', comp.lastSessionFor('chest_press', { pid: Z, dayId: 'w2d1' })?.dayId, 'w1d1');
eq('past Week 2 day: hint from Week 1', comp.overloadHint('chest_press', { pid: Z, dayId: 'w2d1' }), { lastWeight: 20 });
eq('past Week 1 day: nothing before it', comp.lastSessionFor('chest_press', { pid: Z, dayId: 'w1d1' }), null);

// --- 4. load is falling: same session only ------------------------------------------
const vol = (w) => ({ status: 'done', ex: { s2i0: { sets: [S(w, 10), S(w, 10), S(w, 10)] } } });
const lowerB = (w) => ({ status: 'done', ex: { s0i0: { sets: [S(w, 10), S(w, 10), S(w, 10)] } } });
// alternating Upper A (heavy) and Lower B (light): falls across types, rises within
load('w4d5', { w1d1: vol(30), w1d3: lowerB(100), w2d1: vol(32), w2d3: lowerB(90), w3d1: vol(34), w3d3: lowerB(95) });
eq('mixed sessions: no false signal', loadIsFalling(Z), false);
load('w4d5', { w1d1: vol(34), w2d1: vol(32), w3d1: vol(30), w1d3: lowerB(80), w2d3: lowerB(90) });
eq('Upper A falling twice in a row: signal', loadIsFalling(Z), true);

// --- volleyball day as a rest day ----------------------------------------------------
load('w3d5');
eq('w3d2 is the optional volleyball day', !!getDay(Z, 'w3d2').optional, true);
eq('it is open by default', comp.dayProgress(Z, 'w3d2').status, null);
eq('nothing to move yet', comp.optionalDayToMoveHere(Z, 'w3d5'), null);
comp.setRestInstead(Z, 'w3d2', true);
eq('made a rest day: counts done', [comp.dayProgress(Z, 'w3d2').status, store.day('w3d2', Z).rested], ['done', true]);
eq('week 3 done days (d2 + passed rest days)', comp.weekProgress(Z, 3).doneDays >= 1, true);
eq('a later rest day (today) can take it', comp.optionalDayToMoveHere(Z, 'w3d5'), 'w3d2');
eq('a later rest day ahead can too', comp.optionalDayToMoveHere(Z, 'w3d6'), 'w3d2');
eq('a training day cannot', comp.optionalDayToMoveHere(Z, 'w3d7'), null);
eq('another week cannot', comp.optionalDayToMoveHere(Z, 'w4d5'), null);
const before = { d2: sched.toISO(sched.dateForId('w3d2', Z)), d5: sched.toISO(sched.dateForId('w3d5', Z)) };
eq('move it here', comp.moveOptionalHere(Z, 'w3d5'), 'w3d2');
eq('the session is now on this date', sched.toISO(sched.dateForId('w3d2', Z)), before.d5);
eq('the rest day took its old date', sched.toISO(sched.dateForId('w3d5', Z)), before.d2);
eq('today is the volleyball day', sched.todayId(undefined, Z), 'w3d2');
eq('it is open to train', [comp.dayProgress(Z, 'w3d2').status, !!store.day('w3d2', Z).rested], [null, false]);
eq('the moved rest day has passed → done', comp.dayProgress(Z, 'w3d5').status, 'done');
eq('week 4 keeps its usual order', sched.mapForWeek(4, Z), map);
// undo
comp.setRestInstead(Z, 'w3d2', true);
comp.setRestInstead(Z, 'w3d2', false);
eq('undo: back to a training day', comp.dayProgress(Z, 'w3d2').status, null);
// old "Rest instead" records still read the same
load('w4d5', { w3d2: { status: 'done', rested: true, ex: {} } });
eq('old rested record counts done', comp.dayProgress(Z, 'w3d2').status, 'done');

if (fails) { console.error(`\n✗ ${fails} check(s) failed`); process.exit(1); }
console.log('✓ Round 4 checks passed');
