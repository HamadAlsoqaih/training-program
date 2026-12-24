// Round 6: a skipped set still finishes the day, Re:Zero jumps count as ground
// contacts, "Where are you now?" after a deload, pain 0–10, weight steps per
// exercise, nutrition targets.
// Run: node tests/round6.mjs
globalThis.localStorage = { _v: null, getItem() { return this._v; }, setItem(_k, v) { this._v = v; }, removeItem() { this._v = null; } };
const store = await import('../js/state.js');
const sched = await import('../js/schedule.js');
const comp = await import('../js/completion.js');
const { EX } = await import('../js/exercises.js');
const { getProgram } = await import('../js/program.js');
const { defaultFields } = await import('../js/fields.js');
const { isJump, contactsForRecord } = await import('../js/analytics.js');

let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
const DAY = 86400000;
const noon = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const Z = 'rz';
// TODAY is day 5 of week 3 (program index 18)
const ws = (noon(0).getDay() - 4 + 7) % 7;
const map = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, (ws + d - 1) % 7]));
const backup = (days = {}, setup = {}) => JSON.stringify({ state: {
  version: 2, activeProgram: Z, onboarded: true,
  programs: { rz: { started: true, startedAt: Date.now() - 60 * DAY,
    setup: { anchorDate: sched.toISO(noon(0)), anchorDay: 'w3d5', rolloverHour: 0, deloads: [], layoutV: 3, dayMap: map, weekStart: ws, ...setup },
    days, fatigue: [], runs: [] } },
  settings: {},
} });
const load = (...a) => store.importJson(backup(...a), 'replace');
const rec = (id) => store.prog(Z).days[id];

// --- 1. a skipped set still finishes the day -----------------------------------------
{
  load();
  const id = 'w3d1';
  const entries = comp.requiredEntries(comp.plannedDay(Z, id));
  const all = entries.flatMap((e) => Array.from({ length: e.sets }, (_, i) => [e, i]));
  const [lastE, lastI] = all.at(-1);
  let just = false;
  for (const [e, i] of all.slice(0, -1)) just = comp.toggleSet(Z, id, e, i, { weight: 10, reps: 8 }).dayJustCompleted || just;
  eq('not finished while one set is open', [just, rec(id).status], [false, null]);
  const r = comp.toggleSkipSet(Z, id, lastE, lastI);
  eq('skipping the last open set finishes the day', [r.skipped, r.dayJustCompleted, rec(id).status], [true, true, 'done']);
  eq('it gets an end time', typeof rec(id).finishedAt, 'number');
  const back = comp.toggleSkipSet(Z, id, lastE, lastI);
  eq('putting the set back opens the day again', [back.skipped, rec(id).status], [false, null]);

  // every set skipped, nothing done: not a finished session
  load();
  for (const [e, i] of all) comp.toggleSkipSet(Z, id, e, i);
  eq('all sets skipped, none done → not done', rec(id).status, null);
}

// --- 2. Re:Zero jumps are ground contacts; the jump test takes cm ---------------------
{
  for (const k of ['snap_down', 'drop_to_stick', 'pogos', 'box_jump', 'jump_squat', 'jump_test']) eq(`${k} is a jump`, isJump(k), true);
  eq('a lift is not', isJump('back_squat'), false);
  eq('pogos 3 × 15 = 45 contacts', contactsForRecord('pogos', { sets: [0, 1, 2].map((i) => ({ i, done: true, reps: 15 })) }), 45);
  const f = defaultFields({ ex: 'jump_test' }, { t: 'sr', sets: 3, reps: 1 });
  eq('jump test: a cm box, no kg', [f.box, f.weight], ['up', false]);
}

// --- 4. "Where are you now?" after a deload lands on the week you pick ---------------
{
  load({}, { deloads: [{ id: 1, week: 2, at: 7, d0: 1 }] });   // a deload week before week 2
  eq('a deload block exists', sched.deloadBlocks(Z).length, 1);
  const today = noon(0);
  const wd = today.getDay();
  const wm = sched.mapForWeek(3, Z);
  const slot = [1, 2, 3, 4, 5, 6, 7].find((d) => wm[d] === wd);
  comp.setWhereAmI(Z, 3, slot, today);
  eq('picking Week 3 shows Week 3', sched.currentWeek(Z), 3);
  eq('today is that week\'s day', sched.todayId(undefined, Z), `w3d${slot}`);

  // logged days keep their dates when the week is corrected
  load({ w2d1: { status: 'done', ex: {}, finishedAt: Date.now() - 9 * DAY } }, { deloads: [{ id: 1, week: 2, at: 7, d0: 1 }] });
  const d0 = sched.toISO(sched.loggedDateFor('w2d1', Z));
  comp.setWhereAmI(Z, 4, slot, today);
  eq('logged day keeps its date', sched.toISO(sched.loggedDateFor('w2d1', Z)), d0);
  eq('and the week moved', sched.currentWeek(Z), 4);
}

// --- 5. pain 0–10 ----------------------------------------------------------------------
{
  load();
  comp.setPain(Z, 'w3d1', 'shoulder', 2);
  comp.setPain(Z, 'w3d1', 'knee', 14);                      // clamped
  comp.setPain(Z, 'w3d1', 'elbow', 5);                      // unknown area ignored
  eq('saved and clamped', rec('w3d1').pain, { shoulder: 2, knee: 10 });
  comp.setPain(Z, 'w3d1', 'knee', null);
  eq('cleared', rec('w3d1').pain, { shoulder: 2 });
  comp.setPain(Z, 'w3d3', 'shoulder', 4);
  eq('log has both days', comp.painLog(Z).map((x) => x.dayId).sort(), ['w3d1', 'w3d3']);
  eq('highest in 14 days', comp.painMax(Z, 14).shoulder, 4);
  comp.setPain(Z, 'w3d1', 'shoulder', null);
  eq('no scores left → no pain object', rec('w3d1').pain, undefined);
  // a backup from before pain existed still loads
  load({ w2d1: { status: 'done', ex: {} } });
  eq('old data: empty log', comp.painLog(Z), []);
  eq('pain survives export → import', (() => {
    comp.setPain(Z, 'w2d1', 'back', 3);
    const json = store.exportJson();
    store.importJson(json, 'replace');
    return rec('w2d1').pain;
  })(), { back: 3 });
}

// --- 6. weight steps per exercise ------------------------------------------------------
{
  eq('lateral raise 8 kg → 9 kg', comp.weightStep('lateral_raise', 8), { next: 9, step: 1, small: true });
  eq('chest press 40 → 42.5', comp.weightStep('chest_press', 40), { next: 42.5, step: 2.5, small: false });
  eq('back squat under 50 kg: +5', comp.weightStep('back_squat', 40).next, 45);
  eq('back squat from 50 kg: +2.5', comp.weightStep('back_squat', 50).next, 52.5);
  eq('every big lift exists', [...comp.BIG_LIFTS].filter((k) => !EX[k]), []);
}

// --- 7. nutrition -----------------------------------------------------------------------
{
  const n = Object.fromEntries(getProgram(Z).nutrition);
  eq('Re:Zero calories and protein', [n.Calories, n.Protein], ['2,300 / day', '170 g / day']);
}

// --- 3.6.1: during a running deload, normal days still open ----------------------------
{
  load();
  const ti = sched.todaySlot(Z).index;
  comp.insertDeload(Z, undefined, ti);                     // deload starts today
  eq('today is a deload day', !!sched.todaySlot(Z).deload, true);
  let err = null;
  try { comp.deloadStartChoices(Z); comp.deloadPlanFor(Z); } catch (e) { err = e.message; }
  eq('deload choices don\'t crash during a deload', err, null);
  eq('the running deload\'s week is not offered again', comp.deloadStartChoices(Z).some((i) => Math.floor(i / 7) * 7 === sched.todaySlot(Z).deload.block.at), false);
}

// --- 3.6.3: Finish → Resume keeps counting from the saved time -----------------------------
{
  globalThis.document = globalThis.document || { addEventListener() {}, getElementById() { return null; }, visibilityState: 'hidden' };
  const tm = await import('../js/timers.js');
  load();
  const id = 'w3d1', m = 60e3;
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    tm.startSession(Z, id);
    now += 30 * m;
    const f1 = tm.finishSession();
    eq('first run saved', [f1.elapsed, f1.total, rec(id).elapsedMs], [30 * m, 30 * m, 30 * m]);
    eq('last stop saved', rec(id).lastStopAt, now);
    now += 10 * m;                                         // break, not counted
    tm.startSession(Z, id);                                // ▶ Resume workout
    eq('resumed bar starts at the saved time, not 0', tm.dayTotalMs(Z, id), 30 * m);
    now += 5 * m;
    eq('and keeps counting', tm.dayTotalMs(Z, id), 35 * m);
    tm.setSessionElapsed(40 * 60);                         // ✎ edit sets the whole day
    eq('edit sets the total', [tm.dayTotalMs(Z, id), rec(id).elapsedMs], [40 * m, 30 * m]);
    tm.setSessionElapsed(20 * 60);                         // below what was saved
    eq('edit below saved time', [tm.dayTotalMs(Z, id), rec(id).elapsedMs], [20 * m, 20 * m]);
    now += 5 * m;
    const f2 = tm.finishSession();
    eq('finish shows the day total', [f2.elapsed, f2.total, rec(id).elapsedMs], [5 * m, 25 * m, 25 * m]);
    eq('other days are not affected', tm.dayTotalMs(Z, 'w3d2'), 0);
  } finally { Date.now = realNow; }
}

// --- skipping whole exercises finishes the day --------------------------------------------
{
  const id = 'w3d1';
  const req = () => comp.requiredEntries(comp.plannedDay(Z, id));
  const doAll = (e) => { let j = false; for (let i = 0; i < e.sets; i++) j = comp.toggleSet(Z, id, e, i, { weight: 10, reps: 8 }).dayJustCompleted || j; return j; };
  // done first, then skip the rest exercise by exercise
  load();
  const [first, ...rest] = req();
  eq('needs 2+ exercises for this test', rest.length > 0, true);
  doAll(first);
  let last = null;
  for (const e of rest) last = comp.toggleSkipExercise(Z, id, e.key, true);
  eq('skipping the last open exercise finishes the day', [last.dayJustCompleted, rec(id).status, typeof rec(id).finishedAt], [true, 'done', 'number']);
  const back = comp.toggleSkipExercise(Z, id, rest.at(-1).key, false);
  eq('putting it back opens the day again', [back.dayJustCompleted, rec(id).status], [false, null]);

  // skip first, finish the sets last
  load();
  const all = req();
  for (const e of all.slice(1)) comp.toggleSkipExercise(Z, id, e.key, true);
  eq('not finished while one exercise is open', rec(id).status ?? null, null);
  eq('ticking the last set finishes it', [doAll(all[0]), rec(id).status], [true, 'done']);

  // every exercise skipped, nothing done: not a finished session
  load();
  let r = null;
  for (const e of req()) r = comp.toggleSkipExercise(Z, id, e.key, true);
  eq('all exercises skipped, none done → not done', [r.dayJustCompleted, rec(id).status ?? null], [false, null]);
}

// --- 3.7.0: "Do this today" -------------------------------------------------------------
{
  const iso = (d) => (d ? sched.toISO(d) : null);
  const tick = (id) => ({ status: null, ex: { s0i0: { sets: [{ i: 0, done: true, weight: 10, reps: 8, loggedAt: Date.now() - 2 * DAY }] } } });
  // today = w3d5, a rest day; w3d1 upper, w3d2 volleyball, w3d3 strength, w3d4 upper
  load();
  eq('a rest day never offers it', comp.doTodayCheck(Z, 'w3d5'), null);
  eq('a day still ahead: no', comp.doTodayCheck(Z, 'w3d7'), null);
  eq('an earlier program week: no', comp.doTodayCheck(Z, 'w2d3'), null);
  const c3 = comp.doTodayCheck(Z, 'w3d3');
  eq('missed strength day can move to today', [c3?.ok, c3?.todayId, c3?.clash], [true, 'w3d5', null]);
  eq('two uppers in a row: warned, still allowed', [comp.doTodayCheck(Z, 'w3d1')?.ok, comp.doTodayCheck(Z, 'w3d1')?.clash], [true, 'upper']);
  const was3 = iso(sched.dateForId('w3d3', Z)), today = iso(sched.dateForId('w3d5', Z));
  eq('moved: returns the day', comp.doThisToday(Z, 'w3d3'), 'w3d3');
  eq('it is today now', sched.todayId(undefined, Z), 'w3d3');
  eq('the rest day took the missed date', [iso(sched.dateForId('w3d5', Z)), iso(sched.dateForId('w3d3', Z))], [was3, today]);
  eq('this week only', sched.mapForWeek(4, Z), sched.mapForWeek(2, Z));

  // locked: finished, logged, assumed done
  load({ w3d3: { status: 'done', ex: {} }, w3d1: tick(), w3d4: { status: 'done', auto: true, ex: {} } });
  eq('finished: no', comp.doTodayCheck(Z, 'w3d3'), null);
  eq('a ticked set: no', comp.doTodayCheck(Z, 'w3d1'), null);
  eq('assumed done: no', comp.doTodayCheck(Z, 'w3d4'), null);

  // today already has work → a plain reason, no swap
  load({ w3d5: tick() });
  const r = comp.doTodayCheck(Z, 'w3d3');
  eq('today logged: says why', [r?.ok, typeof r?.reason], [false, 'string']);
  eq('and doThisToday refuses', comp.doThisToday(Z, 'w3d3'), null);

  // skipped day: allowed, the skip is cleared; note and pain go with it
  load({ w3d3: { status: 'skipped', skipReason: 'tired', date: '2000-01-01', note: 'hip tight', pain: { knee: 3 }, ex: {} } });
  eq('skipped: allowed', comp.doTodayCheck(Z, 'w3d3')?.ok, true);
  comp.doThisToday(Z, 'w3d3');
  eq('skip cleared, date unpinned', [rec('w3d3').status ?? null, rec('w3d3').date], [null, undefined]);
  eq('note and pain stay with it', [rec('w3d3').note, rec('w3d3').pain], ['hip tight', { knee: 3 }]);
  eq('it is today', iso(sched.loggedDateFor('w3d3', Z)), iso(noon(0)));

  // logged days keep their real date through the swap
  load({ w3d1: tick() });
  const d1 = iso(sched.loggedDateFor('w3d1', Z));
  comp.doThisToday(Z, 'w3d3');
  eq('a logged day keeps its date', iso(sched.loggedDateFor('w3d1', Z)), d1);

  // today a training day: its session goes back, and can come forward again
  const ws4 = (noon(0).getDay() - 3 + 7) % 7;
  load({}, { anchorDay: 'w3d4', weekStart: ws4, dayMap: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, (ws4 + d - 1) % 7])) });
  eq('today is upper', sched.todayId(undefined, Z), 'w3d4');
  comp.doThisToday(Z, 'w3d3');
  eq('swapped', sched.todayId(undefined, Z), 'w3d3');
  const back = comp.doTodayCheck(Z, 'w3d4');
  eq('the moved-out session can come back to today', [back?.ok, back?.todayId], [true, 'w3d3']);

  // the rollover hour: 1 AM is still yesterday
  load({}, { rolloverHour: 4 });
  const oneAm = new Date(noon(1)); oneAm.setHours(1, 0, 0, 0);
  eq('1 AM: today is still the day before', comp.doTodayCheck(Z, 'w3d3', oneAm)?.todayId, 'w3d5');

  // during a deload: no
  load();
  comp.insertDeload(Z, undefined, sched.todaySlot(Z).index);
  eq('deload today: no', comp.doTodayCheck(Z, 'w3d3'), null);
}

if (fails) { console.error(`\n${fails} check(s) failed`); process.exit(1); }
console.log('✓ All round 6 checks passed');
