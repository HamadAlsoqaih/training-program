// 3.10.0: optional work left after the required part. The day counts as done
// at once, the workout keeps going, and it ends at the last thing you did —
// when the optional work is settled, when you press Finish, or by itself after
// 30 min with nothing ticked. Time is never counted twice; the hub gets one
// session with the real end.
// Run: node tests/optwait.mjs
globalThis.localStorage = { _v: null, getItem() { return this._v; }, setItem(_k, v) { this._v = v; }, removeItem() { this._v = null; } };
let NOW = 0;
const realNow = Date.now;
Date.now = () => NOW || realNow();
const store = await import('../js/state.js');
const sched = await import('../js/schedule.js');
const comp = await import('../js/completion.js');
const timers = await import('../js/timers.js');
const sync = await import('../js/sync.js');

let fails = 0, checks = 0;
const eq = (label, a, b) => { checks++; if (process.env.VERBOSE) console.log('  ·', label); if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
const MIN = 60e3, DAY = 864e5;
const noonToday = () => { const d = new Date(realNow()); d.setHours(12, 0, 0, 0); return d; };
const T0 = noonToday().getTime() - 2 * 3600e3;      // 10:00 today
const at = (m) => { NOW = T0 + m * MIN; return NOW; };
const Z = 'rz', LB = 'w1d3';

// a fresh Re:Zero with today = Week 1 Lower B (required lower body + optional core)
// today's weekday is the test day's slot, so "today" really is that day
function fresh({ day = LB, anchorDay = LB, extra = {}, pid = Z, session = null } = {}) {
  NOW = 0;
  const slot = +/d(\d)$/.exec(anchorDay)[1], wd = noonToday().getDay();
  const dayMap = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, (wd + d - slot + 7) % 7]));
  extra = { dayMap, weekStart: dayMap[1], ...extra };
  store.importJson(JSON.stringify({ state: {
    version: 2, activeProgram: pid, onboarded: true,
    programs: { [pid]: { started: true, startedAt: T0 - 20 * DAY,
      setup: { anchorDate: sched.toISO(noonToday()), anchorDay, rolloverHour: 4, deloads: [], layoutV: pid === Z ? 4 : undefined, ...extra },
      days: {}, fatigue: [], runs: [] } },
    session, settings: {},
  } }), 'replace');
  return day;
}
const planned = (pid, id) => comp.plannedDay(pid, id);
const req = (pid, id) => comp.requiredEntries(planned(pid, id));
const opt = (pid, id) => planned(pid, id).entries.filter((e) => e.item.opt);
const rec = (id, pid = Z) => store.day(id, pid) || {};
const running = () => !!store.get().session;
const mins = (ms) => Math.round(ms / MIN * 100) / 100;
// tick one set the way the day screen does: a completed day is settled
function tick(e, i, id = LB, pid = Z) {
  const r = comp.toggleSet(pid, id, e, i);
  return r.dayJustCompleted ? comp.settleDay(pid, id, { now: NOW }) : null;
}
// tick every set of these entries, one minute apart ending at minute m
function tickAll(entries, endMin, id = LB, pid = Z) {
  const n = entries.reduce((a, e) => a + e.sets, 0);
  let k = 0, last = null;
  for (const e of entries) for (let i = 0; i < e.sets; i++) { at(endMin - (n - 1 - k) * 0.25); k++; last = tick(e, i, id, pid) || last; }
  return last;
}
const start = (m, id = LB, pid = Z) => { at(m); timers.startSession(pid, id); };
const finishBtn = (id = LB, pid = Z) => comp.settleDay(pid, id, { now: NOW });   // Finish (prompt or session bar) while waiting
const hubFor = (id) => [...sync.buildSessions().values()].filter((x) => x.external_id.endsWith(`:${id}`));

// --- 1. the required part done: the day counts, the workout keeps going ------------------
fresh(); start(0);
let r = tickAll(req(Z, LB), 40);
eq('1 wait: what is left', r, { wait: ['Core & Mobility'] });
eq('1 day is done at once', rec(LB).status, 'done');
eq('1 workout still running', running(), true);
eq('1 recorded at the last required set', [mins(rec(LB).waitOpt.at - T0), mins(rec(LB).waitOpt.run)], [40, 40]);
eq('1 nothing saved yet (not counted twice later)', rec(LB).elapsedMs ?? 0, 0);
eq('1 prompt shown', comp.isWaitingOnOptional(Z, LB), true);
eq('1 hub: nothing sent while waiting', hubFor(LB).length, 0);
// persisted (survives a reload)
eq('1 saved to the phone', !!JSON.parse(localStorage._v).state?.programs?.rz?.days?.[LB]?.waitOpt || !!JSON.parse(localStorage._v).programs?.rz?.days?.[LB]?.waitOpt, true);

// 1a. Continue and finish all core: ends with the full time, at the last core set
comp.dismissOptionalPrompt(Z, LB);
eq('1a Continue hides the prompt, wait goes on', [rec(LB).waitOpt.ok, comp.isWaitingOnOptional(Z, LB)], [true, true]);
r = tickAll(opt(Z, LB), 55);
eq('1a all core done: finished, full time', [r?.ended, mins(r?.elapsed)], [true, 55]);
eq('1a session stopped, wait gone', [running(), rec(LB).waitOpt ?? null], [false, null]);
eq('1a end = last core set', mins(rec(LB).lastStopAt - T0), 55);
const h1 = hubFor(LB);
eq('1a hub: one session, real end', [h1.length, h1[0] && mins(Date.parse(h1[0].ended_at) - T0), h1[0] && mins(Date.parse(h1[0].started_at) - T0)], [1, 55, 0]);
// a later optional tick (after Resume or not) never shows a second summary
timers.startSession(Z, LB);
eq('1a summary once: a later tick completes nothing', comp.toggleSet(Z, LB, opt(Z, LB)[0], 0).dayJustCompleted, false);

// 1b. Continue and do nothing: closes at 30 min, with the recorded time
fresh(); start(0); tickAll(req(Z, LB), 40);
at(40 + 29.99); eq('1b 29.99 min quiet: still running', comp.closeStaleSession(NOW), null);
at(70); r = comp.closeStaleSession(NOW);
eq('1b 30 min quiet: closed at the recorded time', [r?.optional, mins(r?.elapsed), mins(rec(LB).elapsedMs), mins(rec(LB).lastStopAt - T0)], [true, 40, 40, 40]);
eq('1b closed once (second copy finds nothing)', comp.closeStaleSession(NOW + MIN), null);
eq('1b time saved once', mins(rec(LB).elapsedMs), 40);
eq('1b hub end = 40 min', hubFor(LB).map((x) => mins(Date.parse(x.ended_at) - T0)), [40]);

// 1c. ignore the prompt, reopen the app after 31 min, 5 h, the next day (past midnight and 4 AM)
for (const [lbl, m] of [['31 min', 31], ['5 h', 300], ['next day', 26 * 60], ['two days', 50 * 60]]) {
  fresh(); start(0); tickAll(req(Z, LB), 40);
  at(40 + m); r = comp.closeStaleSession(NOW);
  eq(`1c opened after ${lbl}: recorded time kept`, [mins(rec(LB).elapsedMs), mins(rec(LB).lastStopAt - T0), running()], [40, 40, false]);
}

// 1d. Finish at once / after 20 min with no core: recorded time
fresh(); start(0); tickAll(req(Z, LB), 40);
r = finishBtn(); eq('1d Finish at once: 40', [r.ended, mins(r.elapsed)], [true, 40]);
at(45); r = finishBtn(); eq('1d a second Finish ends nothing, adds nothing', [r.ended ?? false, mins(r.elapsed), mins(rec(LB).elapsedMs)], [false, 40, 40]);
fresh(); start(0); tickAll(req(Z, LB), 40);
at(60); r = finishBtn(); eq('1d Finish after 20 min, no core: 40', mins(r.elapsed), 40);
eq('1d hub end = 40', hubFor(LB).map((x) => mins(Date.parse(x.ended_at) - T0)), [40]);

// 1e. some core then Finish / then leave
fresh(); start(0); tickAll(req(Z, LB), 40);
at(50); tick(opt(Z, LB)[0], 0);
at(58); r = finishBtn(); eq('1e some core then Finish: ends at the last core set', [mins(r.elapsed), mins(rec(LB).lastStopAt - T0)], [50, 50]);
fresh(); start(0); tickAll(req(Z, LB), 40);
at(50); tick(opt(Z, LB)[0], 0);
at(79.9); eq('1e some core then leave: 29.9 min after it, still running', comp.closeStaleSession(NOW), null);
at(80); comp.closeStaleSession(NOW); eq('1e …30 min after it: closed at the last core set', mins(rec(LB).elapsedMs), 50);

// 1f. a core set at 29 min restarts the wait
fresh(); start(0); tickAll(req(Z, LB), 40);
at(69); tick(opt(Z, LB)[0], 0);
at(71); eq('1f core at 29 min: not closed at 30', comp.closeStaleSession(NOW), null);
at(98.9); eq('1f …nor 29.9 min after that set', comp.closeStaleSession(NOW), null);
at(99); comp.closeStaleSession(NOW); eq('1f …closed 30 min after it, at it', mins(rec(LB).elapsedMs), 69);

// 1g. restore a backup / reload while waiting: still closes at the recorded time
fresh(); start(0); tickAll(req(Z, LB), 40);
const snap = store.exportJson ? store.exportJson() : localStorage._v;
store.importJson(typeof snap === 'string' ? snap : JSON.stringify(snap), 'replace');
eq('1g after reload: still waiting', comp.isWaitingOnOptional(Z, LB), true);
at(75); comp.closeStaleSession(NOW); eq('1g after reload: closed at 40', mins(rec(LB).elapsedMs), 40);

// --- 2. pauses -----------------------------------------------------------------------------
fresh(); start(0);
at(30); timers.pauseSession(); at(35); timers.resumeSession();
tickAll(req(Z, LB), 45);
eq('2 paused before: recorded run leaves the pause out', mins(rec(LB).waitOpt.run), 40);
at(50); r = finishBtn(); eq('2 …Finish: 40', mins(r.elapsed), 40);
fresh(); start(0); tickAll(req(Z, LB), 40);
at(45); timers.pauseSession(); at(55); timers.resumeSession();
at(60); tick(opt(Z, LB)[0], 0);
at(61); r = finishBtn(); eq('2 pause during core: left out', mins(r.elapsed), 50);
eq('2 …hub: real end is the last core set (60), elapsed 50', hubFor(LB).map((x) => [mins(Date.parse(x.ended_at) - T0), mins(Date.parse(x.started_at) - T0)]), [[60, 0]]);
fresh(); start(0); tickAll(req(Z, LB), 40);
at(42); timers.pauseSession();
at(72); comp.closeStaleSession(NOW); eq('2 left paused after the main part: closed at 40', mins(rec(LB).elapsedMs), 40);
fresh(); start(0); at(20); timers.pauseSession();
at(25); tickAll(req(Z, LB), 25);                  // ticked while paused
eq('2 main part finished while paused: run stops at the pause', mins(rec(LB).waitOpt.run), 20);
at(60); eq('2 …end = the pause', [mins(finishBtn().elapsed), mins(rec(LB).lastStopAt - T0)], [20, 20]);

// --- 3. time edited by hand ---------------------------------------------------------------
fresh(); start(0); at(30); timers.setSessionElapsed(20 * 60);
tickAll(req(Z, LB), 40);
eq('3 edited before: recorded from the edited clock', mins(rec(LB).waitOpt.run), 30);
at(41); eq('3 …Finish: 30', mins(finishBtn().elapsed), 30);
fresh(); start(0); tickAll(req(Z, LB), 40);
at(45); timers.setSessionElapsed(60 * 60); comp.noteWaitEdit(NOW);
at(50); eq('3 edited after: your time wins', mins(finishBtn().elapsed), 60);
fresh(); start(0); tickAll(req(Z, LB), 40);
at(45); timers.setSessionElapsed(60 * 60); comp.noteWaitEdit(NOW);
at(74.9); eq('3 edit restarts the quiet wait', comp.closeStaleSession(NOW), null);
at(75); comp.closeStaleSession(NOW); eq('3 …then closes with the edited time', mins(rec(LB).elapsedMs), 60);

// --- 4. untick / skip / un-skip -----------------------------------------------------------
fresh(); start(0); tickAll(req(Z, LB), 40);
at(42); comp.toggleSet(Z, LB, req(Z, LB)[2], 0);          // untick a required set
eq('4 untick required: day open again, wait gone, workout running', [rec(LB).status, rec(LB).waitOpt ?? null, running()], [null, null, true]);
at(50); r = tick(req(Z, LB)[2], 0);
eq('4 …done again: recorded again', [r?.wait?.length > 0, mins(rec(LB).waitOpt.run)], [true, 50]);
at(51); eq('4 …Finish: 50', mins(finishBtn().elapsed), 50);
fresh(); start(0); tickAll(req(Z, LB), 40); at(45); tick(opt(Z, LB)[0], 0);
at(46); comp.toggleSet(Z, LB, opt(Z, LB)[0], 0);          // untick an optional set
eq('4 untick optional: still done, still waiting', [rec(LB).status, comp.isWaitingOnOptional(Z, LB)], ['done', true]);
// skip the last required exercise / set to complete the day
fresh(); start(0);
{ const rq = req(Z, LB); tickAll(rq.slice(0, -1), 38); at(40);
  const last = rq[rq.length - 1];
  const sk = comp.toggleSkipExercise(Z, LB, last.key, true);
  r = sk.dayJustCompleted ? comp.settleDay(Z, LB, { now: NOW }) : null;
  eq('4 skip the last required exercise: wait', !!r?.wait, true);
  at(41); comp.toggleSkipExercise(Z, LB, last.key, false);
  eq('4 un-skip it: open again, wait gone', [rec(LB).status, rec(LB).waitOpt ?? null, running()], [null, null, true]); }
fresh(); start(0);
{ const rq = req(Z, LB); const last = rq[rq.length - 1];
  tickAll(rq.slice(0, -1), 30);
  for (let i = 0; i < last.sets - 1; i++) { at(32 + i); tick(last, i); }
  at(40); const sk = comp.toggleSkipSet(Z, LB, last, last.sets - 1);
  r = sk.dayJustCompleted ? comp.settleDay(Z, LB, { now: NOW }) : null;
  eq('4 skip the last required set: wait at 40', [!!r?.wait, mins(rec(LB).waitOpt?.run ?? 0)], [true, 40]);
  at(41); comp.toggleSkipSet(Z, LB, last, last.sets - 1);
  eq('4 un-skip that set: open again', [rec(LB).status, rec(LB).waitOpt ?? null], [null, null]); }
// skip / remove the optional exercises
fresh(); start(0); tickAll(req(Z, LB), 40);
{ let done = null; at(44);
  for (const e of opt(Z, LB)) { const sk = comp.toggleSkipExercise(Z, LB, e.key, true); if (sk.dayJustCompleted) done = comp.settleDay(Z, LB, { now: NOW }); }
  eq('4 skip all the core: finished at the recorded time', [done?.ended, mins(done?.elapsed ?? 0)], [true, 40]); }
fresh(); start(0); tickAll(req(Z, LB), 40);
{ let done = null; at(44); tick(opt(Z, LB)[0], 0); at(47);
  for (const e of opt(Z, LB)) { if (comp.removeExercise(Z, LB, e.key)) done = comp.settleDay(Z, LB, { now: NOW }); }
  eq('4 some core then remove the rest: ends at the last core set', mins(done?.elapsed ?? 0), 44); }

// --- 5. optional work done before the last required set --------------------------------------
fresh(); start(0); tickAll(opt(Z, LB), 10); r = tickAll(req(Z, LB), 40);
eq('5 all core first: finishes as before', [r?.ended, mins(r?.elapsed ?? 0), running()], [true, 40, false]);
fresh(); start(0); at(10); tick(opt(Z, LB)[0], 0); r = tickAll(req(Z, LB), 40);
eq('5 some core first: waits for the rest', r?.wait, ['Core & Mobility']);

// --- 6. mark day done, reopen, finish then resume -------------------------------------------
fresh(); start(0); tickAll(req(Z, LB).slice(0, 2), 20);
at(25); comp.markDay(Z, LB, 'done'); r = comp.settleDay(Z, LB, { force: true, now: NOW });
eq('6 Mark day done: finishes now, no wait', [r.ended, mins(r.elapsed), rec(LB).waitOpt ?? null], [true, 25, null]);
fresh(); start(0); tickAll(req(Z, LB), 40);
at(45); comp.markDay(Z, LB, null);
eq('6 Reopen day: wait gone, workout running', [rec(LB).status, rec(LB).waitOpt ?? null, running()], [null, null, true]);
fresh(); start(0); tickAll(req(Z, LB), 40); at(41); finishBtn();
start(100); at(105); eq('6 Resume a finished day: no prompt', comp.toggleSet(Z, LB, opt(Z, LB)[0], 0).dayJustCompleted, false);
at(140); eq('6 …and the old 3 h rule still applies', comp.closeStaleSession(NOW), null);
at(110); eq('6 …Finish adds the second run once (40 recorded + 10)', mins(timers.finishSession().total), 40 + 10);

// --- 7. no workout timer running -------------------------------------------------------------
fresh(); r = tickAll(req(Z, LB), 40);
eq('7 no timer: finishes as before, no wait, no time invented', [r?.ended ?? false, r?.elapsed, rec(LB).waitOpt ?? null, rec(LB).elapsedMs ?? null], [false, 0, null, null]);

// --- 8. the session dropped elsewhere (another program started, restart) while waiting ------
fresh(); start(0); tickAll(req(Z, LB), 40);
store.update((s) => { s.session = null; });
eq('8 no session: not waiting', comp.isWaitingOnOptional(Z, LB), false);
at(45); eq('8 …a core tick completes nothing and tidies up', [comp.toggleSet(Z, LB, opt(Z, LB)[0], 0).dayJustCompleted, rec(LB).waitOpt ?? null], [false, null]);
eq('8 …hub sends the day', hubFor(LB).length, 1);
// another day's workout can't run at the same time: starting one replaces the session
fresh(); start(0); tickAll(req(Z, LB), 40);
at(45); timers.startSession(Z, 'w1d4');
eq('8 another day started: this one no longer waits', comp.isWaitingOnOptional(Z, LB), false);
at(80); eq('8 …the other day is not closed by this rule', comp.closeStaleSession(NOW), null);

// --- 9. other days and programs ---------------------------------------------------------------
fresh({ day: 'w2d2', anchorDay: 'w2d2' }); start(0, 'w2d2');
r = tickAll(req(Z, 'w2d2'), 60, 'w2d2');
eq('9 volleyball day: core left', r?.wait, ['Core & Mobility']);
at(61); eq('9 volleyball: Finish at the recorded time', mins(finishBtn('w2d2').elapsed), 60);
fresh({ day: 'w4d7', anchorDay: 'w4d7' }); start(0, 'w4d7');
r = tickAll(req(Z, 'w4d7'), 50, 'w4d7');
eq('9 test week Lower A: jump test left', r?.wait, ['Jump Test']);
// deload week inserted before Week 1's Lower B
fresh();
{ comp.insertDeload(Z, new Date(T0), sched.idToIndex ? sched.idToIndex(LB, Z) : null);
  const tid = sched.todayId(new Date(T0 + 2 * 3600e3), Z);
  if (/^k/.test(tid) && opt(Z, tid).length && req(Z, tid).length) {
    start(0, tid); r = tickAll(req(Z, tid), 30, tid);
    eq(`9 deload day ${tid} with optional left: waits`, !!r?.wait, true);
    at(31); eq('9 …deload Finish at the recorded time', mins(finishBtn(tid).elapsed), 30);
  } else console.log(`  (deload check: today is ${tid}, no required+optional mix — skipped)`);
}
// older program: an optional stretch inside a required cooldown, named by the exercise
{ const P = 'p15';
  fresh({ pid: P, day: 'w1d1', anchorDay: 'w1d1' });
  let found = null;
  for (let w = 1; w <= 2 && !found; w++) for (let d = 1; d <= 7 && !found; d++) {
    const id = `w${w}d${d}`; const p = planned(P, id);
    if (p && req(P, id).length && opt(P, id).length) found = id;
  }
  if (found) {
    fresh({ pid: P, day: found, anchorDay: found }); start(0, found, P);
    r = tickAll(req(P, found), 45, found, P);
    eq(`9 p15 ${found}: stretch left, by name`, r?.wait, ['Static Stretch']);
    at(46); eq('9 p15 Finish at the recorded time', mins(finishBtn(found, P).elapsed), 45);
  } else { fails++; console.error('FAIL 9 p15: no day with required + optional'); }
  // a day with only optional work: first tick behaves exactly as before (no wait)
  let allOpt = null;
  for (let w = 1; w <= 15 && !allOpt; w++) for (let d = 1; d <= 7 && !allOpt; d++) {
    const id = `w${w}d${d}`; const p = planned(P, id);
    if (p && p.entries.length && !req(P, id).length) allOpt = id;
  }
  if (allOpt) {
    fresh({ pid: P, day: allOpt, anchorDay: allOpt }); start(0, allOpt, P);
    at(20); r = tick(opt(P, allOpt)[0], 0, allOpt, P);
    eq(`9 all-optional day ${allOpt}: unchanged (no wait)`, [r?.wait ?? null, r?.ended], [null, true]);
  } else console.log('  (no all-optional day in p15)');
}

// nothing required left (every required exercise skipped): the first optional
// tick finishes the day exactly as before — no wait, no 30-min close
fresh(); start(0);
for (const e of req(Z, LB)) comp.toggleSkipExercise(Z, LB, e.key, true);
at(20); r = tick(opt(Z, LB)[0], 0);
eq('9 only optional left (required all skipped): finishes as before', [r?.wait ?? null, r?.ended, mins(r?.elapsed ?? 0)], [null, true, 20]);
// prep weeks (long time since training): same rule on a prep day with optional work
{ fresh({ extra: { prepWeeks: 2, anchorDate: sched.toISO(new Date(noonToday().getTime() + 14 * DAY)) } });
  const tid = sched.todayId(new Date(T0 + 2 * 3600e3), Z);
  if (/^e/.test(tid) && req(Z, tid).length && opt(Z, tid).length) {
    start(0, tid); r = tickAll(req(Z, tid), 30, tid);
    eq(`9 prep day ${tid}: waits`, !!r?.wait, true);
    at(61); comp.closeStaleSession(NOW); eq('9 …prep: closed at the recorded time', mins(rec(tid).elapsedMs), 30);
  } else console.log(`  (prep check: today is ${tid}, no required+optional mix — skipped)`); }

// --- 10. a 3.9.0 workout still running, and a day done in 3.9.0 ------------------------------
fresh({ session: null });
store.update((s) => {
  s.session = { pid: Z, dayId: LB, startedAt: T0, pausedAt: null, pausedMs: 0 };
  s.programs.rz.days[LB] = { status: null, startedAt: T0, ex: {} };
});
r = tickAll(req(Z, LB), 40);
eq('10 workout from 3.9.0: gets the new wait', r?.wait, ['Core & Mobility']);
fresh();
store.update((s) => { s.programs.rz.days[LB] = { status: 'done', startedAt: T0, finishedAt: T0 + 40 * MIN, elapsedMs: 40 * MIN, lastStopAt: T0 + 40 * MIN, ex: {} }; });
const before = JSON.stringify(rec(LB));
start(60); at(65);
eq('10 day done in 3.9.0, resumed: no prompt', comp.toggleSet(Z, LB, opt(Z, LB)[0], 0).dayJustCompleted, false);
{ const { ex, updatedAt, lastLoggedAt, ...rest } = rec(LB); const { ex: ex0, ...rest0 } = JSON.parse(before);
  eq('10 …its saved data untouched (only the new tick added)', [rest, Object.keys(ex).length], [rest0, 1]); }
eq('10 …no wait started on it', rec(LB).waitOpt ?? null, null);

// --- 11. the existing forgotten-workout rules, unchanged for unfinished days -------------------
fresh(); start(0); tickAll(req(Z, LB).slice(0, 2), 20);
eq('11 this really is today', sched.todayId(new Date(NOW), Z), LB);
at(20 + 179); eq('11 unfinished today: 3 h rule untouched', comp.closeStaleSession(NOW), null);
at(20 + 181); r = comp.closeStaleSession(NOW); eq('11 …closed with the last set + 5 min', mins(r.elapsed), 25);

if (fails) { console.error(`\n✗ ${fails} of ${checks} check(s) failed`); process.exit(1); }
console.log(`✓ optional-wait checks passed (${checks})`);
