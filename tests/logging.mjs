// Per-name history for "exercise of choice", remembered band / cable pick.
// Run: node tests/logging.mjs
globalThis.localStorage = { _v: null, getItem() { return this._v; }, setItem(_k, v) { this._v = v; }, removeItem() { this._v = null; } };
const store = await import('../js/state.js');
const sched = await import('../js/schedule.js');
const comp = await import('../js/completion.js');
const { buildProgramReport } = await import('../js/report.js');

let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
const DAY = 86400000;
const noon = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const Z = 'rz';
const S = (w, r, ago) => ({ done: true, weight: w, reps: r, loggedAt: Date.now() - ago * DAY });
// Upper A keys (layout v3): s0i2 band ER (band), s2i0 chest press, s3i0 triceps
const save = {
  version: 2, activeProgram: Z, onboarded: true,
  programs: { rz: {
    started: true, startedAt: Date.now() - 30 * DAY,
    setup: { anchorDate: sched.toISO(noon(0)), anchorDay: 'w2d1', rolloverHour: 0, deloads: [], layoutV: 3 },
    days: {
      w1d1: { status: 'done', ex: {
        s0i2: { mode: 'cable', sets: [S(5, 10, 7), S(5, 10, 7)] },
        s3i0: { alt: 'Rope Pushdown', sets: [S(20, 12, 7), S(20, 12, 7), S(20, 12, 7)] },
      } },
      w1d4: { status: 'done', ex: {} },
    },
    fatigue: [],
    runs: [{ startedAt: 1, endedAt: 2, setup: {}, fatigue: [], days: { w1d1: { status: 'done', finishedAt: Date.now() - 60 * DAY, ex: {
      s3i0: { alt: '  overhead   EXTENSION ', sets: [S(12.5, 12, 60), S(12.5, 12, 60), S(12.5, 12, 60)] },
      s3i1: { sets: [S(8, 12, 60)] },                       // biceps, never named
    } } } }],
  } },
  settings: {},
};
store.importJson(JSON.stringify({ state: save }), 'replace');
const ctx = { pid: Z, dayId: 'w2d1' };

// --- names --------------------------------------------------------------------
eq('nameKey ignores case and spaces', comp.nameKey('  Overhead   Extension '), 'overhead extension');
eq('names typed before, newest first', comp.namesFor('triceps'), ['Rope Pushdown', 'overhead EXTENSION']);
eq('all triceps history still there', comp.historyFor('triceps').length, 2);
eq('per-name history', comp.historyFor('triceps', 'rope pushdown').map((r) => r.sets[0].weight), [20]);
eq('per-name, other spelling', comp.historyFor('triceps', 'Overhead Extension').map((r) => r.sets[0].weight), [12.5]);
eq('unnamed sees only unnamed', comp.historyFor('triceps', '').length, 0);
eq('unnamed biceps stays under biceps', comp.historyFor('biceps', '').map((r) => r.sets[0].weight), [8]);
eq('last session by name', comp.lastSessionFor('triceps', ctx, undefined, 'OVERHEAD extension')?.sets[0].weight, 12.5);
eq('last session, no name filter (old behaviour)', comp.lastSessionFor('triceps', ctx)?.sets[0].weight, 20);
eq('overload by name', comp.overloadHint('triceps', ctx, undefined, 'Rope Pushdown'), { lastWeight: 20 });
eq('overload for a new name: none', comp.overloadHint('triceps', ctx, undefined, 'Skull Crusher'), null);
// 3.9.0: every exercise keeps its switches apart ('' = the exercise itself)
eq('unswitched exercise: its own sessions under \'\'', comp.historyFor('band_er', '').length, 1);
eq('unswitched exercise: nothing under another name', comp.historyFor('band_er', 'whatever').length, 0);
const groups = comp.historyGroups().filter((g) => g.exId === 'triceps').map((g) => [g.name, g.label, g.list.length]);
eq('groups split per name', groups.sort(), [['overhead extension', 'Triceps (exercise of choice) — overhead   EXTENSION', 1], ['rope pushdown', 'Triceps (exercise of choice) — Rope Pushdown', 1]].sort());

// the program report lists each name on its own (this run only: Rope Pushdown)
const rep = buildProgramReport(Z);
eq('report: per-name entry', rep.exercises.filter((e) => e.id === 'triceps').map((e) => [e.name, e.variant, e.bestWeightKg]),
  [['Triceps (exercise of choice) — Rope Pushdown', 'rope pushdown', 20]]);

// --- band / cable -------------------------------------------------------------
eq('before seeding: new card opens on band', comp.plannedEntry(Z, 'w2d1', 's0i2').mode, 'band');
eq('seed runs once', [comp.seedLastModes(), comp.seedLastModes()], [true, false]);
eq('after seeding: new card opens on the last pick', comp.plannedEntry(Z, 'w2d1', 's0i2').mode, 'cable');
eq('a logged day keeps what it was logged as', comp.plannedEntry(Z, 'w1d1', 's0i2').mode, 'cable');
comp.rememberMode('band_ir', 'cable');
eq('a picked mode is remembered', comp.plannedEntry(Z, 'w2d1', 's0i3').mode, 'cable');
comp.toggleSet(Z, 'w2d1', comp.plannedEntry(Z, 'w2d1', 's0i3'), 0, { weight: 4 });
eq('logging pins the mode on the day', store.day('w2d1', Z).ex.s0i3.mode, 'cable');
comp.rememberMode('band_ir', 'band');
eq('changing the pick later never moves a logged day', comp.plannedEntry(Z, 'w2d1', 's0i3').mode, 'cable');
eq('history reads it as cable', comp.historyFor('band_ir').at(-1).mode, 'cable');
// an old logged set with no stored mode stays band, whatever you pick now
store.update((s) => { s.programs.rz.days.w1d4.ex.s0i2 = { sets: [S(null, 10, 3)] }; });
comp.rememberMode('band_er', 'cable');
eq('old unpinned log stays band', comp.plannedEntry(Z, 'w1d4', 's0i2')?.mode, 'band');

// --- survives backup + reload ----------------------------------------------------
store.importJson(store.exportJson(), 'replace');
eq('reload: names intact', comp.namesFor('triceps').length, 2);
eq('reload: remembered pick', store.get().settings.lastMode.band_er, 'cable');

if (fails) { console.error(`\n✗ ${fails} check(s) failed`); process.exit(1); }
console.log('✓ Logging checks passed');
