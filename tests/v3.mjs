// Re:Zero layout v3 (Upper A: pec deck before the lateral raise + face pull
// superset, no standalone cable lateral raise) and "only Re:Zero is offered".
// Run: node tests/v3.mjs
globalThis.localStorage = { _v: null, getItem() { return this._v; }, setItem(_k, v) { this._v = v; }, removeItem() { this._v = null; } };
const store = await import('../js/state.js');
const sched = await import('../js/schedule.js');
const comp = await import('../js/completion.js');
const reg = await import('../js/registry.js');
const { getDay } = await import('../js/program.js');

let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
const DAY = 86400000;
const iso = (d) => sched.toISO(d);
const noon = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const Z = 'rz';
const ua = (id) => comp.plannedDay(Z, id).sections.find((s) => s.sec.title === 'Push + Mini Pull');
const exIds = (id) => ua(id).entries.map((e) => e.item.ex);
const set = (w) => ({ done: true, weight: w, reps: 10, loggedAt: Date.now() - 3 * DAY });

// --- programs on offer -------------------------------------------------------
eq('only Re:Zero is offered', reg.VISIBLE_PROGRAMS.map((p) => p.id), [Z]);
eq('Re:Zero is the default', reg.DEFAULT_PROGRAM, Z);
eq('every program still loads its data', reg.PROGRAM_LIST.map((p) => p.id), ['p15', 'p12', 'p12p', Z]);
eq('a fresh install starts on Re:Zero', store.activePid(), Z);

// --- a v2 save with logged Upper A days ----------------------------------------
// w1d1: logged on v2 with a custom order and sets on every Upper A exercise
// (s2 = the main block on upper days). w2d1: opened, nothing logged.
const OLD = ['chest_press', 'lat_pulldown', 'box_pushup', 'seated_row', 'lateral_raise', 'face_pull', 'pec_deck', 'cable_lat_raise'];
const v2 = {
  version: 2, activeProgram: Z, onboarded: true,
  programs: {
    rz: {
      started: true, startedAt: Date.now() - 10 * DAY,
      setup: { anchorDate: iso(noon(-3)), anchorDay: 'w1d1', rolloverHour: 0, deloads: [], layoutV: 2 },
      days: {
        w1d1: {
          status: 'done', finishedAt: Date.now() - 3 * DAY,
          ex: Object.fromEntries(OLD.map((_, i) => [`s2i${i}`, { sets: [set(10 + i)] }])),
          plan: { exOrder: { 2: [7, 6, 0, 1, 2, 3, 4, 5] } },   // dragged cable raise + pec deck to the top
        },
        w2d1: { status: null, ex: {} },
      },
      fatigue: [], runs: [{ startedAt: 1, endedAt: 2, setup: {}, days: { w1d1: { status: 'done', ex: { s2i7: { sets: [set(5)] } } } }, fatigue: [] }],
    },
    p15: { started: true, startedAt: Date.now() - 50 * DAY, setup: { anchorDate: iso(noon(-50)), anchorDay: 'w1d1', deloads: [] },
      days: { w1d1: { status: 'done', ex: { s0i0: { sets: [set(40)] } } } }, fatigue: [], runs: [] },
  },
  settings: {},
};
store.importJson(JSON.stringify({ state: v2 }), 'replace');

eq('freeze: setup moves to the current layout (4)', store.setupOf(Z).layoutV, 4);
eq('freeze: logged v2 day stamped 2', store.day('w1d1', Z).lv, 2);
eq('freeze: earlier-run day stamped 2', store.prog(Z).runs[0].days.w1d1.lv, 2);
eq('freeze: untouched record not stamped', store.day('w2d1', Z).lv, undefined);
eq('logged day keeps its custom order and old exercises', exIds('w1d1'),
  ['cable_lat_raise', 'pec_deck', 'chest_press', 'lat_pulldown', 'box_pushup', 'seated_row', 'lateral_raise', 'face_pull']);
for (const [i, ex] of OLD.entries()) {
  const h = comp.historyFor(ex).filter((r) => r.pid === Z && r.dayId === 'w1d1' && !r.run);
  eq(`history: ${ex} keeps its logged weight`, h.map((r) => r.sets.map((s) => s.weight)).flat().slice(0, 1), [10 + i]);
}
eq('logged day is still done', comp.dayProgress(Z, 'w1d1').status, 'done');

eq('new Upper A order', exIds('w2d1'), ['chest_press', 'lat_pulldown', 'box_pushup', 'seated_row', 'pec_deck', 'lateral_raise', 'face_pull']);
eq('lateral raise + face pull still a superset', ua('w2d1').entries.slice(5).map((e) => e.item.ss), ['ua3', 'ua3']);
eq('pec deck stands alone', ua('w2d1').entries[4].item.ss, undefined);
for (const w of [1, 3, 5, 8, 12]) {
  eq(`week ${w} (current layout): no cable lateral raise anywhere`, getDay(Z, `w${w}d1`, 3).sections.flatMap((s) => s.items).some((x) => x.ex === 'cable_lat_raise'), false);
}
eq('Upper B untouched', getDay(Z, 'w2d4').sections.map((s) => s.items.length), getDay(Z, 'w2d4', 2).sections.map((s) => s.items.length));
eq('v1 layout still has the old Upper A', getDay(Z, 'w1d1', 1).sections.find((s) => s.title === 'Push + Mini Pull').items.map((x) => x.ex), OLD);

// save + reload: nothing moves
store.importJson(store.exportJson(), 'replace');
eq('reload: logged day still v2', [store.day('w1d1', Z).lv, exIds('w1d1')[0]], [2, 'cable_lat_raise']);
eq('reload: new day on v3', exIds('w2d1')[4], 'pec_deck');

// --- a hidden program left active ---------------------------------------------
const hiddenActive = JSON.parse(store.exportJson()).state;
hiddenActive.activeProgram = 'p15';
store.importJson(JSON.stringify({ state: hiddenActive }), 'replace');
eq('hidden active program still loads', store.activePid(), 'p15');
eq('its data is intact', store.day('w1d1', 'p15').ex.s0i0.sets[0].weight, 40);
eq('its day still builds', !!comp.plannedDay('p15', 'w1d1'), true);
eq('Re:Zero data untouched', store.day('w1d1', Z).lv, 2);
const junk = { ...hiddenActive, activeProgram: 'nope' };
store.importJson(JSON.stringify({ state: junk }), 'replace');
eq('unknown active program falls back to Re:Zero', store.activePid(), Z);

if (fails) { console.error(`\n✗ ${fails} check(s) failed`); process.exit(1); }
console.log('✓ Re:Zero v3 and program-list checks passed');
