// Timed holds keep their seconds: timer run out, stopped early, ticked by hand,
// "✓ all"; history, longest hold, the hub payload.
// Run: node tests/holds.mjs
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.document = { addEventListener() {}, visibilityState: 'visible', body: { appendChild() {} }, createElement: () => ({ style: {}, remove() {} }) };
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
const store = await import('../js/state.js');
const sched = await import('../js/schedule.js');
const comp = await import('../js/completion.js');
const timers = await import('../js/timers.js');
const sync = await import('../js/sync.js');

let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
const DAY = 86400000;
const noon = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const Z = 'rz';
const ws = (noon(0).getDay() - 4 + 7) % 7;
const map = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, (ws + d - 1) % 7]));
const load = (days, settings = {}) => store.importJson(JSON.stringify({ state: {
  version: 2, activeProgram: Z, onboarded: true,
  programs: { rz: { started: true, startedAt: Date.now() - 60 * DAY,
    setup: { anchorDate: sched.toISO(noon(0)), anchorDay: 'w3d5', rolloverHour: 0, deloads: [], layoutV: 3, dayMap: map, weekStart: ws },
    days, fatigue: [], runs: [] } },
  settings,
} }), 'replace');

// Upper A warm-up: s0i7 = overhead iso hold, 2 × 30 s
load({});
const hold = comp.plannedDay(Z, 'w3d1').byKey.get('s0i7');
eq('the hold is a timed exercise', [hold.item.ex, hold.sch.t, hold.sch.secs], ['oh_iso_hold', 'time', 30]);

// --- the countdown reports how long it ran -----------------------------------------------
let got = null;
const realNow = Date.now;
let clock = realNow();
Date.now = () => clock;
timers.startCountdown({ label: 'hold', secs: 30, kind: 'hold', onStop: (s) => { got = ['stop', s]; }, onDone: (s) => { got = ['done', s]; } });
clock += 17400;
timers.skipCountdown();
eq('stopped early: the seconds held', got, ['stop', 17]);
got = null;
timers.startCountdown({ label: 'rest', secs: 60, kind: 'rest' });
timers.skipCountdown();
eq('a rest skipped reports nothing', got, null);
Date.now = realNow;

// --- every way a hold gets ticked stores its seconds ---------------------------------------
comp.toggleSet(Z, 'w3d1', hold, 0, { secs: 30 });                 // timer ran out
comp.toggleSet(Z, 'w3d1', hold, 1, { secs: 17 });                 // stopped at 17 s
eq('timer / stopped early', store.day('w3d1', Z).ex.s0i7.sets.map((x) => [x.done, x.secs]), [[true, 30], [true, 17]]);
comp.toggleSet(Z, 'w3d1', hold, 1);                               // untick keeps the number
eq('unticking keeps the seconds', store.day('w3d1', Z).ex.s0i7.sets[1].secs, 17);

load({}, { durOv: { 'oh_iso_hold@30': 40 } });                     // your own timer length: 40 s
const sec = comp.plannedDay(Z, 'w3d1').sections[0];
comp.completeSection(Z, 'w3d1', sec.entries, { includeOpt: true });
eq('"✓ all" saves your timer length', store.day('w3d1', Z).ex.s0i7.sets.map((x) => x.secs), Array(hold.sets).fill(40));
eq('"✓ all" adds no seconds to rep exercises', store.day('w3d1', Z).ex.s0i0.sets.every((x) => x.secs === undefined), true);

// --- history, longest hold, hub payload ------------------------------------------------------
load({
  w2d1: { status: 'done', ex: { s0i7: { sets: [{ done: true, secs: 25, loggedAt: 1 }] } } },
  w2d4: { status: 'done', ex: { s0i7: { sets: [{ done: true, loggedAt: 2 }] } } },                 // an old set, no time saved
  w3d1: { status: 'done', ex: { s0i7: { sets: [{ done: true, secs: 45, weight: 5, loggedAt: 3 }] } } },
});
const hist = comp.historyFor('oh_iso_hold');
eq('history carries the seconds (old set: none made up)', hist.map((e) => e.sets.map((x) => x.secs ?? null)), [[25], [null], [45]]);
eq('longest hold', Math.max(...hist.flatMap((e) => e.sets.map((x) => x.secs || 0))), 45);
const sess = [...sync.buildSessions().values()].find((x) => x.external_id.endsWith(':w3d1'));
const ex = sess.exercises.find((x) => x.external_id === 'oh_iso_hold');
eq('hub: seconds as a note and duration_s; weight kept', ex.sets.map((x) => [x.notes ?? null, x.duration_s ?? null, x.weight_kg ?? null, x.reps ?? null]),
  [['45 s hold', 45, 5, null]]);
const old = [...sync.buildSessions().values()].find((x) => x.external_id.endsWith(':w2d4')).exercises.find((x) => x.external_id === 'oh_iso_hold');
eq('hub: an old hold has no made-up time', [old.sets[0].notes ?? null, old.sets[0].duration_s ?? null], [null, null]);

if (fails) { console.error(`\n${fails} check(s) failed`); process.exit(1); }
console.log('✓ All hold checks passed');
process.exit(0);
