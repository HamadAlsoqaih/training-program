// 3.9.0: ↔ switch an exercise. Names used before are offered again (this run
// and earlier runs), each switch keeps its own weights and records, the
// original only reads sessions where it was really done, and hub ids stay.
// Run: node tests/switch.mjs
globalThis.localStorage = { _v: null, getItem() { return this._v; }, setItem(_k, v) { this._v = v; }, removeItem() { this._v = null; } };
const store = await import('../js/state.js');
const sched = await import('../js/schedule.js');
const comp = await import('../js/completion.js');
const { getDay } = await import('../js/program.js');
const { buildProgramReport } = await import('../js/report.js');
const sync = await import('../js/sync.js');

let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
const DAY = 86400000;
const noon = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const Z = 'rz';
const S = (w, r, ago) => ({ done: true, weight: w, reps: r, loggedAt: Date.now() - ago * DAY });
const keyOf = (dayId, ex) => { const d = getDay(Z, dayId); for (const [si, s] of d.sections.entries()) for (const [ii, it] of s.items.entries()) if (it.ex === ex) return `s${si}i${ii}`; };
const CP = keyOf('w1d1', 'chest_press');            // Upper A: Chest Press
const reps = getDay(Z, 'w1d1').sections.flatMap((s) => s.items).find((x) => x.ex === 'chest_press').sch.reps;
const three = (w, ago) => [S(w, reps, ago), S(w, reps, ago), S(w, reps, ago)];

store.importJson(JSON.stringify({ state: {
  version: 2, activeProgram: Z, onboarded: true,
  programs: { rz: {
    started: true, startedAt: Date.now() - 20 * DAY,
    setup: { anchorDate: sched.toISO(noon(0)), anchorDay: 'w3d1', rolloverHour: 0, deloads: [], layoutV: 4 },
    days: {
      w1d1: { status: 'done', finishedAt: Date.now() - 14 * DAY, ex: { [CP]: { alt: 'Machine Press', sets: three(60, 14) } } },
      w2d1: { status: 'done', finishedAt: Date.now() - 7 * DAY, ex: { [CP]: { sets: three(40, 7) } } },
    },
    fatigue: [],
    runs: [{ startedAt: 1, endedAt: 2, setup: {}, fatigue: [], days: {
      w1d1: { status: 'done', finishedAt: Date.now() - 90 * DAY, ex: { [CP]: { alt: 'DB Press', sets: three(22, 90) } } } } }],
  } },
  settings: {},
} }), 'replace');
const ctx = { pid: Z, dayId: 'w3d1' };

// --- 1. the list: names used before, newest first, earlier runs included ---------
eq('names used before', comp.namesFor('chest_press'), ['Machine Press', 'DB Press']);
eq('a typo finds the name', comp.similarName('chest_press', 'Machine Pres'), 'Machine Press');
eq('an exact name is not a typo', comp.similarName('chest_press', 'machine press'), null);

// --- 2. separate weights, both directions ----------------------------------------
eq('original: last time is its own 40', comp.lastSessionFor('chest_press', ctx, undefined, '')?.sets[0].weight, 40);
eq('switch: last time is its own 60', comp.lastSessionFor('chest_press', ctx, undefined, 'Machine Press')?.sets[0].weight, 60);
eq('switch from an earlier run: 22', comp.lastSessionFor('chest_press', ctx, undefined, 'db press')?.sets[0].weight, 22);
eq('original add-weight hint from 40', comp.overloadHint('chest_press', ctx, undefined, '')?.lastWeight, 40);
eq('switch add-weight hint from 60', comp.overloadHint('chest_press', ctx, undefined, 'Machine Press')?.lastWeight, 60);
eq('a new switch has no last time', comp.lastSessionFor('chest_press', ctx, undefined, 'Cable Fly'), null);
eq('original record ignores the switch', comp.bestWeight(comp.historyFor('chest_press', '')), 40);
eq('switch record ignores the original', comp.bestWeight(comp.historyFor('chest_press', 'Machine Press')), 60);
eq('all of it still there for totals', comp.historyFor('chest_press').length, 3);

// groups and the report: the switch is its own exercise
const g = comp.historyGroups().filter((x) => x.exId === 'chest_press').map((x) => [x.name, x.label, x.list.length]);
eq('groups (the original keeps name null, as before)', g.sort((a, b) => String(a[0]).localeCompare(String(b[0]))), [['db press', 'DB Press', 1], ['machine press', 'Machine Press', 1], [null, 'Chest Press', 1]]);
const rep = buildProgramReport(Z);
const cpRows = rep.exercises.filter((e) => e.id === 'chest_press').map((e) => [e.name, e.bestWeightKg]);
eq('report: original and switch apart (this run)', cpRows.sort(), [['Chest Press', 40], ['Machine Press', 60]]);

// --- 3. switch and clear on a card, with sets already ticked ----------------------
comp.setExerciseField(Z, 'w3d1', CP, { sets: [S(42, reps, 0), S(42, reps, 0)] });
const before = JSON.stringify(store.day('w3d1', Z).ex[CP].sets);
comp.setExerciseField(Z, 'w3d1', CP, { alt: 'Machine Press' });
eq('switch keeps the ticked sets exactly', JSON.stringify(store.day('w3d1', Z).ex[CP].sets), before);
eq('ticked sets move with the switch', comp.historyFor('chest_press', 'Machine Press').map((r) => r.dayId), ['w1d1', 'w3d1']);
eq('…and leave the original', comp.historyFor('chest_press', '').map((r) => r.dayId), ['w2d1']);
eq('this day is never its own last time', comp.lastSessionFor('chest_press', ctx, undefined, 'Machine Press')?.dayId, 'w1d1');
comp.setExerciseField(Z, 'w3d1', CP, { alt: '' });
eq('clear: back to the original', comp.historyFor('chest_press', '').map((r) => r.dayId), ['w2d1', 'w3d1']);
eq('clear keeps the ticked sets exactly', JSON.stringify(store.day('w3d1', Z).ex[CP].sets), before);
eq('switch is only that day: next Upper A has none', store.day('w4d1', Z)?.ex?.[CP]?.alt ?? '', '');
eq('…and the name is still one tap away', comp.namesFor('chest_press')[0], 'Machine Press');

// --- 4. hub ids unchanged ----------------------------------------------------------
const sess = [...sync.buildSessions().values()];
const cpIds = (suffix) => sess.filter((x) => x.external_id.endsWith(suffix)).flatMap((x) => x.exercises.filter((e) => e.external_id.startsWith('chest_press')).map((e) => [e.external_id, e.name, e.notes ?? null]));
eq('hub: switched session', cpIds(':w1d1').filter((x) => x[0] !== 'chest_press:alt:db press'), [['chest_press:alt:machine press', 'Machine Press', 'Instead of Chest Press']]);
eq('hub: earlier run switch', cpIds(':w1d1').some((x) => x[0] === 'chest_press:alt:db press'), true);
eq('hub: original session', cpIds(':w2d1'), [['chest_press', 'Chest Press', null]]);

// --- 5. triceps / biceps unchanged ------------------------------------------------
eq('exercise of choice label unchanged', comp.altLabel('triceps', 'Rope Pushdown'), `${(await import('../js/exercises.js')).EX.triceps.name} — Rope Pushdown`);

if (fails) { console.error(`\n✗ ${fails} check(s) failed`); process.exit(1); }
console.log('✓ switch checks passed');
