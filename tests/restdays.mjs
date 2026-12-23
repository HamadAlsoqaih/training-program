// Rest days count as done once their date has passed, without tapping Done.
// Run: node tests/restdays.mjs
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
const st = (id) => comp.dayProgress(Z, id).status;
const done = { status: 'done', finishedAt: Date.now() - 3 * DAY, ex: {} };
// Re:Zero week: d1 Upper A, d2 rest (volleyball, optional, from week 2), d3 Lower B,
// d4 Upper B, d5 rest, d6 rest, d7 Lower A.
// The weekday decides the day: arrange the week so TODAY is day 5 (a rest day).
const ws = (noon(0).getDay() - 4 + 7) % 7;
const map = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, (ws + d - 1) % 7]));
const load = (anchorDay, extraDays = {}) => store.importJson(JSON.stringify({ state: {
  version: 2, activeProgram: Z, onboarded: true,
  programs: { rz: { started: true, startedAt: Date.now() - 40 * DAY,
    setup: { anchorDate: sched.toISO(noon(0)), anchorDay, rolloverHour: 0, deloads: [], layoutV: 3, dayMap: map, weekStart: ws },
    days: extraDays, fatigue: [], runs: [] } },
  settings: {},
} }), 'replace');

// --- today is Week 2, Day 5: all of Week 1 has passed -------------------------
load('w2d1', { w1d1: done, w1d3: done, w1d4: done, w1d7: done, w1d5: { status: 'skipped', ex: {} } });
eq('week 1 rest days are done', ['w1d2', 'w1d6'].map(st), ['done', 'done']);
eq('a rest day you marked keeps its mark', st('w1d5'), 'skipped');
eq('nothing is written for it', store.day('w1d2', Z), null);
eq('week 1 closed and counted', (({ doneDays, skipped, closed }) => ({ doneDays, skipped, closed }))(comp.weekProgress(Z, 1)),
  { doneDays: 6, skipped: 1, closed: true });
eq('nothing behind', comp.firstOpenIndex(Z), 7);
eq('today is w2d5', sched.todayId(undefined, Z), 'w2d5');
eq('a future rest day stays open', st('w2d6'), null);
eq("today's own rest day waits for tomorrow", st('w2d5'), null);
eq('this week\'s passed volleyball day stays open', st('w2d2'), null);

// --- a missed training day is never closed ----------------------------------------
load('w2d1', { w1d1: done });
eq('missed training days stay open', ['w1d3', 'w1d4', 'w1d7'].map(st), [null, null, null]);
eq('first open day is the missed Lower B', sched.indexToId(comp.firstOpenIndex(Z), Z), 'w1d3');

// --- the optional volleyball day is never closed ----------------------------------
load('w4d1');
eq('week 3 day 2 is the optional volleyball day', [getDay(Z, 'w3d2').kind, !!getDay(Z, 'w3d2').optional], ['skill', true]);
eq('a passed volleyball day stays open', st('w3d2'), null);
eq('its week still counts the rest days', comp.weekProgress(Z, 3).doneDays, 2);

// --- it follows the calendar: moved back into the future → open again ---------------
load('w2d1');
eq('passed', st('w1d6'), 'done');
store.update((s) => { s.programs.rz.setup.anchorDay = 'w1d1'; });     // e.g. the schedule moved
eq('in the future again → open', st('w1d6'), null);

// --- a repeat week: its rest days close as they pass -------------------------------
load('w3d1');
const rb = comp.insertRepeat(Z, 2);   // this week untouched → repeat Week 2 now
eq('repeat inserted', !!rb, true);
store.update((s) => { s.programs.rz.setup.anchorDate = sched.toISO(noon(-7)); });  // a week later
const repIds = Array.from({ length: 7 }, (_, d) => sched.deloadDayId(rb.id, d + 1));
const restIds = repIds.filter((id) => getDay(Z, id)?.kind === 'off');
eq('repeat week rest days close once passed', restIds.length > 0 && restIds.map(st).every((x) => x === 'done'), true);
eq('its training days do not', repIds.filter((id) => getDay(Z, id)?.kind !== 'off').map(st).every((x) => x === null), true);
eq('the repeat still has no work (can be removed)', comp.deloadHasWork(Z, store.setupOf(Z).deloads[0]), false);

// --- a program not started never closes anything -----------------------------------
store.update((s) => { s.programs.rz.started = false; });
eq('not started: open', st('w1d6'), null);

if (fails) { console.error(`\n✗ ${fails} check(s) failed`); process.exit(1); }
console.log('✓ Rest-day checks passed');
