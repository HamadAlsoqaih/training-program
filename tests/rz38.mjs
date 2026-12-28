// Re:Zero 3.8.0 (layout v4): back squat and hip thrust at 3 sets, pogos on a
// timer, ground contacts for timed pogos, the new default week (Monday start),
// and running programs / logged days left exactly as they were.
// Run: node tests/rz38.mjs
globalThis.localStorage = { _v: null, getItem() { return this._v; }, setItem(_k, v) { this._v = v; }, removeItem() { this._v = null; } };
const store = await import('../js/state.js');
const sched = await import('../js/schedule.js');
const comp = await import('../js/completion.js');
const { getDay, PROGRAMS } = await import('../js/program.js');
const { contactsForRecord } = await import('../js/analytics.js');
const { deloadSections } = await import('../js/schemes.js');
const sync = await import('../js/sync.js');

let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
const DAY = 86400000;
const noon = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const Z = 'rz';
const item = (id, ex) => getDay(Z, id).sections.flatMap((s) => s.items).find((x) => x.ex === ex);
const schOf = (id, ex) => { const s = item(id, ex)?.sch; return s ? (s.t === 'time' ? `${s.sets}x${s.secs}s` : `${s.sets}x${s.reps}`) : null; };

// --- 1. the new numbers ---------------------------------------------------------------
eq('wk1 back squat 3x5', schOf('w1d3', 'back_squat'), '3x5');
eq('wk5 back squat 3x5', schOf('w5d3', 'back_squat'), '3x5');
eq('wk9 back squat 3x5', schOf('w9d3', 'back_squat'), '3x5');
eq('wk1 hip thrust 3x8', schOf('w1d7', 'hip_thrust'), '3x8');
eq('wk5 hip thrust 3x8', schOf('w5d7', 'hip_thrust'), '3x8');
eq('wk9 hip thrust 3x6', schOf('w9d7', 'hip_thrust'), '3x6');
eq('wk1 pogos 2x20s', schOf('w1d7', 'pogos'), '2x20s');
eq('wk5 pogos 3x20s', schOf('w5d7', 'pogos'), '3x20s');
eq('wk9 pogos 2x30s', schOf('w9d7', 'pogos'), '2x30s');
eq('pogos keep 60 s rest', item('w1d7', 'pogos').rest, 60);
eq('nothing else on Lower A moved', getDay(Z, 'w1d7').sections[0].items.map((x) => x.ex),
  ['bike_warmup', 'snap_down', 'pogos', 'rdl', 'box_squat', 'hip_thrust', 'back_ext', 'ham_curl', 'copenhagen', 'tibia_raise']);

// --- 2. deload: a timed pogo drops to 1 set -------------------------------------------
const dl = deloadSections(getDay(Z, 'w5d7').sections);
const dlPogo = dl.flatMap((s) => s.items).find((x) => x.ex === 'pogos');
eq('deload pogos: 1 timed set', [dlPogo.sch.t, dlPogo.sch.sets, dlPogo.sch.secs], ['time', 1, 20]);

// --- 3. ground contacts -----------------------------------------------------------------
const set = (extra) => ({ done: true, i: 0, ...extra });
eq('timed pogo: logged 20 s = 40', contactsForRecord('pogos', { schT: 'time', defSecs: 20, sets: [set({ secs: 20 })] }), 40);
eq('timed pogo: no secs stored, planned 30 s = 60', contactsForRecord('pogos', { schT: 'time', defSecs: 30, sets: [set({})] }), 60);
eq('timed pogos 2×20 = 80', contactsForRecord('pogos', { schT: 'time', defSecs: 20, sets: [set({ secs: 20 }), set({ i: 1, secs: 20 })] }), 80);
eq('old rep pogos still count reps', contactsForRecord('pogos', { schT: 'sr', defReps: 10, sets: [set({ reps: 10 }), set({ i: 1 })] }), 20);
eq('a set not done counts nothing', contactsForRecord('pogos', { schT: 'time', defSecs: 20, sets: [{ done: false, i: 0, secs: 20 }] }), 0);

// --- 4. a save from 3.7.0 (layout 3) ----------------------------------------------------
// Logged Lower A and Lower B keep 4 sets and rep pogos; upcoming days get v4; a
// sets change you made yourself on an upcoming day survives.
const ws = (noon(0).getDay() + 3) % 7;                // week starts 3 days from now: today is position 4 of Week 1
const order = [1, 2, 3, 4, 5, 6, 7];                 // 3.7.0's default order
const oldMap = Object.fromEntries(order.map((sl, p) => [sl, (ws + p) % 7]));
const lset = () => ({ done: true, weight: 40, reps: 8, loggedAt: Date.now() - 2 * DAY });
const save = (setup = {}, extra = {}) => ({ state: {
  version: 2, activeProgram: Z, onboarded: true,
  programs: { rz: {
    started: true, startedAt: Date.now() - 10 * DAY,
    setup: { anchorDate: sched.toISO(noon(0)), anchorDay: 'w1d5', rolloverHour: 0, dayMap: oldMap, weekStart: ws, deloads: [], layoutV: 3, ...setup },
    days: {
      w1d3: { status: 'done', finishedAt: Date.now() - 2 * DAY, ex: { s0i3: { sets: [lset(), lset(), lset(), lset()] } } },
      w1d7: { status: null, ex: { s0i2: { sets: [{ done: true, reps: 10, loggedAt: Date.now() - DAY }] }, s0i5: { sets: [lset()] } } },
      w2d3: { status: null, ex: {}, plan: { ex: { s0i3: { sets: 5 } } } },
    },
    fatigue: [], runs: [],
  } },
  settings: {}, ...extra,
} });
store.importJson(JSON.stringify(save()), 'replace');
eq('layout moves to 4', store.setupOf(Z).layoutV, 4);
eq('logged days stamped 3', [store.day('w1d3', Z).lv, store.day('w1d7', Z).lv], [3, 3]);
eq('old Lower B keeps 4 back squat sets', comp.plannedEntry(Z, 'w1d3', 's0i3').sets, 4);
eq('old Lower A keeps 4 hip thrust sets', comp.plannedEntry(Z, 'w1d7', 's0i5').sets, 4);
eq('old Lower A keeps rep pogos', [comp.plannedEntry(Z, 'w1d7', 's0i2').sch.t, comp.plannedEntry(Z, 'w1d7', 's0i2').sets], ['sr', 3]);
eq('old Lower A still a ticked pogo set', store.day('w1d7', Z).ex.s0i2.sets[0].reps, 10);
eq('upcoming Lower A gets timed pogos', comp.plannedEntry(Z, 'w2d7', 's0i2').sch.t, 'time');
eq('upcoming Lower B: your 5 sets survive', comp.plannedEntry(Z, 'w2d3', 's0i3').sets, 5);
eq('his saved week untouched', [store.setupOf(Z).dayMap, store.setupOf(Z).weekStart], [oldMap, ws]);
eq('logged pogo reps still counted', comp.historyFor('pogos').filter((r) => r.dayId === 'w1d7').map((r) => contactsForRecord('pogos', r)), [10]);

// a program started on the default week without saving one: pinned to the old default
const unsaved = save({ dayMap: undefined, weekStart: undefined });
delete unsaved.state.programs.rz.setup.dayMap; delete unsaved.state.programs.rz.setup.weekStart;
store.importJson(JSON.stringify(unsaved), 'replace');
eq('running on the old default: pinned to it', [store.setupOf(Z).dayMap, sched.weekStartWd(Z)], [PROGRAMS[Z].previousDefaultDayMap, 6]);

// --- 5. the new default week, starting Monday ---------------------------------------------
store.importJson(JSON.stringify({ state: { version: 2, activeProgram: Z, onboarded: true,
  programs: { rz: { started: false, setup: { deloads: [] }, days: {}, fatigue: [], runs: [] } }, settings: {} } }), 'replace');
eq('fresh program: week starts Monday', sched.weekStartWd(Z), 1);
eq('Mon→Sun: Lower A, Upper A, rest, volleyball, Lower B, Upper B, rest',
  sched.weekIdsInOrder(2, Z), ['w2d7', 'w2d1', 'w2d5', 'w2d2', 'w2d3', 'w2d4', 'w2d6']);
eq('other programs unchanged (p15 starts on its Day 1 weekday)', sched.weekStartWd('p15'), sched.dayMap('p15')[1]);

// --- 6. hub sync: a timed pogo set is a completed set ----------------------------------------
const tws = (noon(0).getDay() - 6 + 7) % 7;           // today is Lower A's position (7th) in Week 1
store.importJson(JSON.stringify({ state: { version: 2, activeProgram: Z, onboarded: true,
  programs: { rz: { started: true, startedAt: Date.now() - 9 * DAY,
    setup: { anchorDate: sched.toISO(noon(0)), anchorDay: 'w1d7', rolloverHour: 0, deloads: [], layoutV: 4,
      dayMap: Object.fromEntries(order.map((sl, p) => [sl, (tws + p) % 7])), weekStart: tws },
    days: { w1d7: { status: 'done', startedAt: Date.now() - 3600e3, finishedAt: Date.now(), ex: {
      s0i2: { sets: [{ done: true, secs: 20, loggedAt: Date.now() - 1800e3 }, { done: true, loggedAt: Date.now() - 1700e3 }] } } } },
    fatigue: [], runs: [] } }, settings: {} } }), 'replace');
const sess = [...sync.buildSessions().values()].find((x) => x.external_id.endsWith(':w1d7'));
const pogo = sess?.exercises.find((x) => x.external_id.startsWith('pogos'));
eq('timed pogo sets sync as completed, with seconds, no reps',
  pogo?.sets.map((x) => [x.completed, x.duration_s ?? null, x.reps ?? null]), [[true, 20, null], [true, null, null]]);

if (fails) { console.error(`\n✗ ${fails} check(s) failed`); process.exit(1); }
console.log('✓ Re:Zero 3.8.0 checks passed');
