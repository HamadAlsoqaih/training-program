// Re:Zero v2: days logged on the old layout keep it, "Start Week N here",
// "Repeat this week", and the volleyball card's numbers.
// Run: node tests/rezero.mjs
globalThis.localStorage = { _v: null, getItem() { return this._v; }, setItem(_k, v) { this._v = v; }, removeItem() { this._v = null; } };
const store = await import('../js/state.js');
const sched = await import('../js/schedule.js');
const comp = await import('../js/completion.js');
const { getDay } = await import('../js/program.js');
const vbm = await import('../js/volleyball.js');

let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
const DAY = 86400000;
const iso = (d) => sched.toISO(d);
const noon = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const Z = 'rz';
const tags = (id) => comp.plannedDay(Z, id).sections.map((x) => x.sec.tag).join(' ');

// --- a save from before v2 -------------------------------------------------------
// The week starts in two days, so today is position 5 of Week 1. Sessions in
// calendar order: Lower A, Upper A, rest, Lower B, Upper B, rest, rest.
const wd = noon(0).getDay();
const ws0 = (wd + 2) % 7;
const order = [7, 1, 2, 3, 4, 6, 5];
const map = Object.fromEntries(order.map((sl, p) => [sl, (ws0 + p) % 7]));
const set = (extra = {}) => ({ done: true, weight: 20, reps: 10, loggedAt: Date.now() - 3 * DAY, ...extra });
const oldSave = {
  version: 2, activeProgram: Z, onboarded: true,
  programs: {
    rz: {
      started: true, startedAt: Date.now() - 10 * DAY,
      setup: { anchorDate: iso(noon(-5)), anchorDay: 'w1d7', rolloverHour: 0, dayMap: map, weekStart: ws0, deloads: [] },
      days: {
        // Upper A: warm-up (s0), rehab (s1), main (s2), arms (s3), CORE (s4)
        w1d1: { status: 'done', finishedAt: Date.now() - 4 * DAY, ex: {
          s0i6: { sets: [set({ weight: null }), set({ weight: null })] },      // spike pull, 2 sets on v1
          s2i0: { sets: [set(), set(), set()] },                                // chest press
          s4i0: { sets: [set({ weight: null }), set({ weight: null }), set({ weight: null })] }, // rocking deadbug
        } },
        // an empty record on the rest day that will move behind you
        w1d5: { status: null, ex: {} },
        // Lower A: main (s0), CARDIO (s1)
        w1d7: { status: 'done', finishedAt: Date.now() - 5 * DAY, ex: { s1i0: { sets: [set({ weight: null })] } } },
      },
      fatigue: [], runs: [],
    },
  },
  settings: {},
};
store.importJson(JSON.stringify({ state: oldSave }), 'replace');

eq('freeze: setup moves to the current layout', store.setupOf(Z).layoutV, 3);
eq('freeze: logged days stamped v1', [store.day('w1d1', Z).lv, store.day('w1d7', Z).lv], [1, 1]);
eq('freeze: logged Upper A keeps its core', tags('w1d1'), 'warmup rehab strength arms core');
eq('freeze: logged Lower A keeps its cardio', tags('w1d7'), 'strength cardio');
eq('freeze: logged spike pull keeps 2 sets', comp.plannedEntry(Z, 'w1d1', 's0i6').sets, 2);
eq('freeze: the day is still done', comp.dayProgress(Z, 'w1d1').status, 'done');
const deadbug = comp.historyFor('rocking_deadbug').filter((r) => r.pid === Z);
eq('freeze: core logged on v1 stays in history', deadbug.map((r) => [r.dayId, r.sets.length]), [['w1d1', 3]]);
eq('freeze: chest press history intact', comp.historyFor('chest_press').filter((r) => r.pid === Z).map((r) => r.sets.length), [3]);
eq('v2: an unlogged upper day has no core', tags('w2d1'), 'warmup rehab strength arms');
eq('v2: spike pull is 1 set on new days', comp.plannedEntry(Z, 'w2d1', 's0i6').sets, 1);
eq('v2: Lower B gets the optional core', tags('w2d3'), 'strength core');
eq('v2: Lower A has no cardio', tags('w2d7'), 'strength');

// logging a new day after the change keeps it on v2, through a save + reload
comp.toggleSet(Z, 'w2d1', comp.plannedEntry(Z, 'w2d1', 's0i6'), 0);
eq('v2: a new log carries no stamp', store.day('w2d1', Z).lv, undefined);
store.importJson(store.exportJson(), 'replace');
eq('reload: new day stays v2', [store.day('w2d1', Z).lv, tags('w2d1')], [undefined, 'warmup rehab strength arms']);
eq('reload: old day stays v1', [store.day('w1d1', Z).lv, tags('w1d1')], [1, 'warmup rehab strength arms core']);
// merging an old backup again: its days come in stamped
const older = JSON.parse(JSON.stringify(oldSave));
older.programs.rz.days.w1d3 = { status: 'done', finishedAt: Date.now() - 2 * DAY, ex: { s1i0: { sets: [set({ weight: null })] } } };
store.importJson(JSON.stringify({ state: older }), 'merge');
eq('merge: an old backup day arrives as v1', [store.day('w1d3', Z).lv, tags('w1d3')], [1, 'strength cardio']);

// --- Start Week 2 here (tomorrow, opening with Lower A) ---------------------------
const datesBefore = Object.fromEntries(['w1d1', 'w1d7', 'w1d3'].map((id) => [id, iso(sched.dateForId(id, Z))]));
eq('start: this week and next can start', comp.startWeekChoices(Z), [1, 2]);
eq('start: before, tomorrow is still Week 1', sched.todayId(noon(1), Z).startsWith('w1'), true);
eq('start: it works', comp.startWeekHere(Z, 2, 7, iso(noon(1))), true);
eq('start: tomorrow is Week 2 Lower A', sched.todayId(noon(1), Z), 'w2d7');
eq('start: then Upper A', sched.todayId(noon(2), Z), 'w2d1');
eq('start: the week keeps its order', sched.weekIdsInOrder(2, Z), ['w2d7', 'w2d1', 'w2d2', 'w2d3', 'w2d4', 'w2d6', 'w2d5']);
eq('start: week starts on tomorrow’s weekday', sched.weekStartWd(Z), noon(1).getDay());
eq('start: logged days keep their dates', Object.fromEntries(Object.keys(datesBefore).map((id) => [id, iso(sched.dateForId(id, Z))])), datesBefore);
eq('start: today is still a Week 1 day', sched.todayId(noon(0), Z).startsWith('w1'), true);
eq('start: Week 3 a week after Week 2', iso(sched.dateForId('w3d7', Z)), iso(noon(8)));
const restBehind = sched.weekIdsInOrder(1, Z).filter((id) => getDay(Z, id).kind === 'off' && iso(sched.dateForId(id, Z)) < iso(noon(0)));
eq('start: the moved rest day is closed even with an empty record', store.day('w1d5', Z)?.status, 'done');
eq('start: an empty rest day left behind is marked rested', restBehind.every((id) => store.day(id, Z)?.status === 'done'), true);

// --- Repeat this week ---------------------------------------------------------------
eq('repeat: Week 1 can repeat after it ends', (comp.repeatPlanFor(Z) || []).map((x) => [x.week, x.when]), [[1, 'next']]);
const b = comp.insertRepeat(Z, 1);
eq('repeat: block created', !!b && b.repeat, true);
// the copy follows Week 1's own calendar order, which now opens with the rest
// day that moved back — so its Lower A is the day after tomorrow
eq('repeat: tomorrow is the copy', sched.todayId(noon(1), Z), sched.deloadDayId(b.id, 1));
const rid1 = sched.todayId(noon(2), Z);
const rd = getDay(Z, rid1);
eq('repeat: copy mirrors Week 1 Lower A', [rd.repeat, rd.light, rd.title], [true, false, 'Repeat — Lower A — Hinge focus']);
eq('repeat: copy is full volume', comp.plannedDay(Z, rid1).entries.map((e) => e.sets), comp.plannedDay(Z, 'w2d7').entries.map((e) => e.sets));
eq('repeat: Week 2 moves a week later', sched.todayId(noon(8), Z), 'w2d7');
eq('repeat: Week 1 keeps its logs', store.day('w1d1', Z).status, 'done');
// a set logged on the copy is ordinary history, not a light deload set
comp.toggleSet(Z, rid1, comp.plannedDay(Z, rid1).entries.find((e) => e.item.ex === 'hip_thrust'), 0, { weight: 60, reps: 8 });
const ht = comp.historyFor('hip_thrust').filter((r) => r.dayId === rid1);
eq('repeat: logs count as working sets', ht.map((r) => r.deload), [false]);
eq('repeat: a block with work cannot be dropped silently', comp.deloadHasWork(Z, b), true);
// an untouched repeat can be removed again
comp.markDay(Z, rid1, null);
store.update((s) => { delete s.programs[Z].days[rid1]; });
eq('repeat: removable when empty', comp.removeDeload(Z, b.id), true);
eq('repeat: removed — tomorrow is Week 2 again', sched.todayId(noon(1), Z), 'w2d7');

// --- volleyball numbers --------------------------------------------------------------
const vbDay = 'w3d2';
const vbKey = comp.plannedDay(Z, vbDay).entries.find((e) => e.item.ex === 'vb_wall').key;
comp.setExerciseField(Z, vbDay, vbKey, { vb: { hit: [20, 10, 5], pass: [30, null, 0], set: [15, 10, 5], at: noon(-7).getTime() } });
const vbDay2 = 'w4d2';
comp.setExerciseField(Z, vbDay2, vbKey, { vb: { hit: [25, 12, 6], pass: [30, 5, 0], set: [15, 10, 6], at: noon(0).getTime() } });
eq('vb: two sessions found', vbm.vbSessions().length, 2);
eq('vb: last before Week 4 is Week 3', vbm.lastVbSession(Z, vbDay2)?.dayId, vbDay);
eq('vb: last before Week 3 is the newer one, never itself', vbm.lastVbSession(Z, vbDay)?.dayId, vbDay2);
eq('vb: blank boxes stay blank', vbm.lastVbSession(Z, vbDay2).vb.pass, [30, null, 0]);
const weeks = vbm.vbWeeklyTotals();
eq('vb: weekly totals, newest first', weeks.map((w) => w.hit), [[25, 12, 6], [20, 10, 5]]);
eq('vb: weekly total', weeks[0].total, 25 + 12 + 6 + 30 + 5 + 15 + 10 + 6);
eq('vb: junk never breaks it', vbm.cleanVb({ hit: ['x', -3, 2.6] }).hit, [null, 0, 3]);

if (fails) { console.error(`\n✗ ${fails} check(s) failed`); process.exit(1); }
console.log('✓ Re:Zero v2 checks passed');
