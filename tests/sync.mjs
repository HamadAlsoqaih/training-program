// One-way sync to the fitness hub (contract: personal-fitness-hub/docs/training-sync.md).
// Off by default, no key = no request, full sessions with idempotency keys,
// retry with the SAME key and body, no retry on 401/403/422, deletes, and the
// training data is never touched.
// Run: node tests/sync.mjs
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const calls = [];
let reply = () => ({ status: 200, body: { ok: true } });
let release = () => {};
// plan-only requests (no sessions) are kept apart, answered by planReply
const planCalls = [];
let planReply = () => ({ status: 200, body: { ok: true } });
globalThis.fetch = async (url, opts = {}) => {
  const json = opts.body ? JSON.parse(opts.body) : null;
  if (json?.plan && !json.sessions.length && !json.deleted_external_ids?.length) {
    planCalls.push({ url, ...opts, json });
    const r = planReply();
    if (r instanceof Error) throw r;
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
  }
  calls.push({ url, ...opts, json });
  const r = reply(calls.at(-1));
  if (r instanceof Error) throw r;
  if (r === 'hang') return new Promise((res) => { release = () => res({ ok: true, status: 200, json: async () => ({}) }); });
  return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
};
const store = await import('../js/state.js');
const sched = await import('../js/schedule.js');
const sync = await import('../js/sync.js');

let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
const DAY = 86400000;
const noon = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const Z = 'rz';
const S = (w, reps) => ({ done: true, weight: w, reps, loggedAt: Date.now() - DAY });
const ws = (noon(0).getDay() - 4 + 7) % 7;               // today = week 3 day 5
const map = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, (ws + d - 1) % 7]));
const STARTED = Date.now() - 60 * DAY;
const load = (days) => store.importJson(JSON.stringify({ state: {
  version: 2, activeProgram: Z, onboarded: true,
  programs: { rz: { started: true, startedAt: STARTED,
    setup: { anchorDate: sched.toISO(noon(0)), anchorDay: 'w3d5', rolloverHour: 0, deloads: [], layoutV: 3, dayMap: map, weekStart: ws },
    days, fatigue: [], runs: [] } },
  settings: {},
} }), 'replace');
const W3D1 = { status: 'done', startedAt: Date.now() - 4 * DAY, finishedAt: Date.now() - 4 * DAY + 3600e3, note: 'felt good',
  ex: { s0i2: { sets: [S(2, null)] }, s2i0: { sets: [S(30, 10), S(30, 9), { weight: 30 }] }, s3i0: { alt: 'Rope Pushdown', sets: [S(20, 12)] } } };
const EXT = `tp:rz:${STARTED}:w3d1`;
const URL_ = 'https://hub.example.test';

// --- 1. off by default / no key = no request --------------------------------------------
load({ w3d1: W3D1 });
eq('off by default', [sync.readSync().on, sync.readSync().key], [false, '']);
eq('off: no request', [(await sync.syncNow({ force: true })).skipped, calls.length], ['off', 0]);
sync.saveSyncSettings({ url: URL_, on: true });
eq('no key: the switch stays off', sync.readSync().on, false);
eq('no key: no request', [(await sync.syncNow({ force: true })).skipped, calls.length], ['off', 0]);
sync.saveSyncSettings({ key: 'pfh_test', on: false });
eq('key but switched off: no request', [(await sync.syncNow({ force: true })).skipped, calls.length], ['off', 0]);
const trainingBefore = mem.get('t15.state.v1');
eq('the key is not in the backup', store.exportJson().includes('pfh_test'), false);

// --- 2. a finished session goes, in the contract's shape ---------------------------------
sync.saveSyncSettings({ on: true });
let r = await sync.syncNow();
eq('sent', [r.ok, calls.length], [true, 1]);
const c = calls[0];
eq('endpoint', c.url, 'https://hub.example.test/api/ingest/training');
eq('headers', [c.method, c.headers.Authorization, c.headers['Content-Type'], c.headers['Idempotency-Key'].length >= 8], ['POST', 'Bearer pfh_test', 'application/json', true]);
eq('body head', [c.json.schema_version, c.json.source, c.json.sessions.length, c.json.deleted_external_ids], [1, 'training-program', 1, []]);
const sess = c.json.sessions[0];
eq('session id / date / week', [sess.external_id, sess.local_date, sess.program_week, sess.is_deload], [EXT, sched.toISO(sched.dateForId('w3d1', Z)), 3, false]);
eq('times have an offset', [/Z$/.test(sess.started_at), /Z$/.test(sess.ended_at), /Z$/.test(sess.updated_at)], [true, true, true]);
eq('notes', sess.notes, 'felt good');
eq('exercise order follows the day', sess.exercises.map((x) => x.external_id), ['band_er', 'chest_press', 'triceps:rope pushdown']);
eq('warm-up section sets are warm-ups', sess.exercises[0].sets[0].is_warmup, true);
eq('chest press: ticked sets only, untyped reps = top of range', sess.exercises[1].sets.map((x) => [x.reps, x.weight_kg, x.is_warmup, x.completed]), [[10, 30, false, true], [9, 30, false, true]]);
eq('named arm exercise', sess.exercises[2].name, 'Triceps — Rope Pushdown');

// contract limits, checked field by field
const isoOff = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const problems = [];
for (const s of c.json.sessions) {
  if (typeof s.external_id !== 'string' || !s.external_id.length || s.external_id.length > 200) problems.push('external_id');
  for (const k of ['started_at', 'ended_at', 'updated_at']) if (s[k] !== undefined && !isoOff.test(s[k])) problems.push(k);
  if (s.local_date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(s.local_date)) problems.push('local_date');
  if (!s.local_date && !s.started_at) problems.push('date');
  if (s.title && s.title.length > 200) problems.push('title');
  if (s.exercises.length > 60) problems.push('exercises');
  for (const e of s.exercises) {
    if (!e.name || e.name.length > 200) problems.push('name');
    if (e.sets.length > 50) problems.push('sets');
    for (const st of e.sets) {
      if (st.reps !== undefined && !(Number.isInteger(st.reps) && st.reps >= 0 && st.reps <= 1000)) problems.push('reps');
      if (st.weight_kg !== undefined && !(st.weight_kg >= 0 && st.weight_kg <= 1000)) problems.push('weight');
    }
  }
}
eq('payload meets the contract limits', problems, []);

// --- 3. idempotency: nothing changed → nothing sent; an edit sends the full session again
r = await sync.syncNow({ force: true });
eq('unchanged: no request', calls.length, 1);
store.update((s) => { s.programs.rz.days.w3d1.ex.s2i0.sets[2] = S(30, 8); });
await sync.syncNow({ force: true });
eq('edit: the full session again', [calls.length, calls[1].json.sessions[0].exercises[1].sets.length], [2, 3]);
eq('a new body gets a new key', calls[1].headers['Idempotency-Key'] !== calls[0].headers['Idempotency-Key'], true);

// --- 4. offline / 500: retried later with the SAME key and body -------------------------
store.update((s) => { s.programs.rz.days.w2d4 = { status: 'done', ex: { s2i0: { sets: [S(50, 5)] } } }; });
reply = () => new Error('offline');
r = await sync.syncNow({ force: true });
eq('offline: will retry', [r.retry, sync.readSync().status.state, !!sync.readSync().pending], [true, 'retry', true]);
const firstTry = calls.at(-1);
r = await sync.syncNow();
eq('waits before retrying', [r.waiting, calls.length], [true, 3]);
reply = () => ({ status: 500, body: { ok: false } });
await sync.syncNow({ force: true });
const second = calls.at(-1);
eq('500: same key, same body', [second.headers['Idempotency-Key'] === firstTry.headers['Idempotency-Key'], second.body === firstTry.body], [true, true]);
eq('backoff grows', sync.readSync().pending.attempts, 2);
// the edit made while offline doesn't change the queued request
store.update((s) => { s.programs.rz.days.w2d4.note = 'edited offline'; });
reply = () => ({ status: 200, body: { ok: true } });
await sync.syncNow({ force: true });
const third = calls.at(-2), fourth = calls.at(-1);
eq('queued request replayed as-is, then the edit follows', [third.body === firstTry.body, fourth.json.sessions[0].notes], [true, 'edited offline']);
eq('nothing left waiting', [sync.readSync().pending, sync.waitingCount(), sync.readSync().status.state], [null, 0, 'ok']);

// --- 5. 401 / 403: not retried, key blocked until it changes ----------------------------
store.update((s) => { s.programs.rz.days.w3d4 = { status: 'done', ex: { s2i0: { sets: [S(25, 10)] } } }; });
reply = () => ({ status: 401, body: { ok: false } });
let n = calls.length;
r = await sync.syncNow({ force: true });
eq('401: stops', [r.error, calls.length - n], [401, 1]);
eq('401: no retry', [(await sync.syncNow({ force: true })).skipped, calls.length - n], ['key-refused', 1]);
reply = () => ({ status: 200, body: { ok: true } });
sync.saveSyncSettings({ key: 'pfh_new' });
await sync.syncNow({ force: true });
eq('a new key sends again', [calls.length - n, calls.at(-1).headers.Authorization], [2, 'Bearer pfh_new']);

// --- 6. 422 on one session: skipped until it changes, others still go --------------------
store.update((s) => { s.programs.rz.days.w2d1 = { status: 'done', ex: { s2i0: { sets: [S(28, 10)] } } }; });
reply = () => ({ status: 422, body: { ok: false } });
n = calls.length;
await sync.syncNow({ force: true });
eq('422: not retried in a loop', calls.length - n, 1);
reply = () => ({ status: 200, body: { ok: true } });
await sync.syncNow({ force: true });
eq('422: not resent unchanged', calls.length - n, 1);
store.update((s) => { s.programs.rz.days.w2d1.note = 'fixed'; });
await sync.syncNow({ force: true });
eq('resent once it changes', calls.length - n, 2);

// --- 7. what is (not) sent -------------------------------------------------------------
store.update((s) => { s.programs.rz.days.w3d7 = { status: null, ex: { s2i0: { sets: [S(40, 10)] } } }; });   // future, not finished
n = calls.length;
await sync.syncNow({ force: true });
eq('an unfinished day that hasn\'t passed isn\'t sent', calls.length - n, 0);
store.update((s) => { s.programs.rz.days.w3d5 = { status: 'done', rested: true }; });                         // a rest day
await sync.syncNow({ force: true });
eq('rest days aren\'t sent', calls.length - n, 0);

// --- 8. deletes ------------------------------------------------------------------------------
store.update((s) => { for (const x of s.programs.rz.days.w3d4.ex.s2i0.sets) x.done = false; });
await sync.syncNow({ force: true });
eq('a session with nothing ticked any more is deleted on the hub', [calls.at(-1).json.deleted_external_ids, calls.at(-1).json.sessions], [[`tp:rz:${STARTED}:w3d4`], []]);
n = calls.length;
load({});                                            // everything gone at once (a reset or a bad import)
await sync.syncNow({ force: true });
eq('a mass wipe is not sent as deletes', calls.length - n, 0);

// --- 9. never in the way, never touches training data ------------------------------------
load({ w3d1: W3D1 });
sync.saveSyncSettings({ key: 'pfh_x' });             // new key → resend
reply = () => 'hang';                                // the hub never answers
const pend = sync.syncNow({ force: true });
store.update((s) => { s.programs.rz.days.w3d2 = { status: 'done', ex: {} }; });   // logging carries on
eq('logging works while a send hangs', store.day('w3d2', Z).status, 'done');
eq('a second pass doesn\'t pile on', (await sync.syncNow({ force: true })).skipped, 'running');
reply = () => ({ status: 200, body: { ok: true } });
release(); await pend;
const st = JSON.parse(mem.get('t15.state.v1'));
eq('no sync fields in the training data', [JSON.stringify(st).includes('pfh_'), 'sync' in st, 'sync' in st.settings], [false, false, false]);
eq('training data format unchanged (same top-level keys)', Object.keys(st).sort().join(), Object.keys(JSON.parse(trainingBefore)).sort().join());

// --- 10. addresses ------------------------------------------------------------------------------
eq('hub address forms', [sync.endpointOf('hub.example.test'), sync.endpointOf('https://hub.example.test/'), sync.endpointOf('https://hub.example.test/api/ingest/training'), sync.endpointOf('http://hub.example.test'), sync.endpointOf('http://localhost:3000')],
  ['https://hub.example.test/api/ingest/training', 'https://hub.example.test/api/ingest/training', 'https://hub.example.test/api/ingest/training', null, 'http://localhost:3000/api/ingest/training']);

// --- 11. round 7: dates, addresses, batch size, stuck big requests ------------------------
{
  const hr = 3600e3;
  // trained today at 20:00, though the session is planned for week 3 day 7 (two days ahead)
  const at = noon(0).getTime() + 8 * hr;
  load({ w3d7: { status: 'done', startedAt: at, finishedAt: at + hr, ex: { s0i0: { sets: [S(0, null)] } } } });
  mem.delete(sync.SYNC_KEY);
  sync.saveSyncSettings({ url: 'https://hub.example.test/', key: 'pfh_d', on: true });
  reply = () => ({ status: 200, body: { ok: true } });
  await sync.syncNow({ force: true });
  const sx = calls.at(-1).json.sessions.find((x) => x.external_id.endsWith(':w3d7'));
  eq('local_date = the day it was done, not the planned day', [sx.local_date, sched.toISO(sched.dateForId('w3d7', Z)) !== sx.local_date], [sched.toISO(noon(0)), true]);
  eq('trailing slash → one clean address', calls.at(-1).url, 'https://hub.example.test/api/ingest/training');
  eq('a pasted path is dropped', [sync.endpointOf('https://hub.example.test/api/mcp'), sync.endpointOf('hub.example.test/settings/')],
    ['https://hub.example.test/api/ingest/training', 'https://hub.example.test/api/ingest/training']);
  // 1 AM counts for the day before (rollover 4 AM)
  load({ w3d7: { status: 'done', startedAt: noon(0).getTime() - 11 * hr, ex: { s0i0: { sets: [S(0, null)] } } } });
  store.update((st) => { st.programs.rz.setup.rolloverHour = 4; });
  await sync.syncNow({ force: true });
  eq('1 AM session belongs to the day before', calls.at(-1).json.sessions[0].local_date, sched.toISO(noon(-1)));

  // a big history goes in small requests
  const days = {};
  for (let w = 1; w <= 2; w++) for (const d of [1, 4]) days[`w${w}d${d}`] = { status: 'done', ex: { s2i0: { sets: [S(20 + w, 10)] } } };
  for (let w = 1; w <= 2; w++) for (const d of [3, 7]) days[`w${w}d${d}`] = { status: 'done', ex: { s0i0: { sets: [S(0, null)] } } };
  for (const d of [1, 3, 4]) days[`w3d${d}`] = { status: 'done', ex: { s0i0: { sets: [S(0, null)] } } };
  days.w2d2 = { status: 'done', ex: { s0i0: { sets: [S(0, null)] } } };
  days.w1d2 = { status: 'done', ex: { s0i0: { sets: [S(0, null)] } } };
  days.w1d5 = { status: 'done', ex: { s0i0: { sets: [S(0, null)] } } };
  load(days);
  mem.delete(sync.SYNC_KEY);
  sync.saveSyncSettings({ url: 'hub.example.test', key: 'pfh_b', on: true });
  const total = sync.buildSessions().size;
  let n0 = calls.length;
  await sync.syncNow({ force: true });
  const sizes = calls.slice(n0).map((c) => c.json.sessions.length);
  eq('history goes in requests of at most 10', [total > 10, Math.max(...sizes) <= 10, sizes.reduce((a, b) => a + b, 0)], [true, true, total]);

  // a request that keeps failing is split after two tries
  store.update((st) => { for (const id of Object.keys(st.programs.rz.days)) st.programs.rz.days[id].note = 'x'; });
  reply = () => new Error('timeout');
  n0 = calls.length;
  await sync.syncNow({ force: true });
  await sync.syncNow({ force: true });
  eq('after two failures the request is split', [calls.slice(n0).map((c) => c.json.sessions.length), sync.readSync().pending, sync.readSync().maxBatch], [[10, 10], null, 5]);
  reply = () => ({ status: 200, body: { ok: true } });
  await sync.syncNow({ force: true });
  eq('then everything goes, in smaller pieces', [sync.waitingCount(), sync.readSync().status.state], [0, 'ok']);

  // an oversized request queued by the earlier version is sent in pieces
  store.update((st) => { for (const id of Object.keys(st.programs.rz.days)) st.programs.rz.days[id].note = 'y'; });
  const old = sync.readSync();
  const all = [...sync.buildSessions().values()];
  old.pending = { idem: 'old-key-123', body: JSON.stringify({ schema_version: 1, sessions: all }), ids: Object.fromEntries(all.map((x) => [x.external_id, 'h'])), dels: [], attempts: 3, nextAt: 0 };
  old.maxBatch = 100;
  mem.set(sync.SYNC_KEY, JSON.stringify(old));
  n0 = calls.length;
  await sync.syncNow({ force: true });
  eq('old big queued request → small pieces, all sent', [calls.slice(n0).every((c) => c.json.sessions.length <= 10 && c.headers['Idempotency-Key'] !== 'old-key-123'), sync.waitingCount()], [true, 0]);

  // Test key
  reply = (c) => ({ status: c.method === 'GET' ? 404 : 200, body: {} });
  eq('Test key: 404 names the address', (await sync.testSyncKey('hub.example.test/', 'pfh_t')).msg.includes('https://hub.example.test/api/ingest/training'), true);
  reply = () => new Error('cors');
  eq('Test key: blocked request says which site', /Couldn’t reach hub\.example\.test/.test((await sync.testSyncKey('hub.example.test', 'pfh_t')).msg), true);
  reply = (c) => ({ status: 200, body: { ok: true } });
  const tk = await sync.testSyncKey('https://hub.example.test/', 'pfh_t');
  eq('Test key: GET to the clean address with the key', [tk.ok, calls.at(-1).method, calls.at(-1).url, calls.at(-1).headers.Authorization], [true, 'GET', 'https://hub.example.test/api/ingest/training', 'Bearer pfh_t']);
}

// --- 12. end time ----------------------------------------------------------------------------
{
  const hr = 3600e3, T = noon(-3).getTime();
  const late = { done: true, weight: 0, loggedAt: T + 20 * hr };            // a set ticked the next morning
  const set = (t) => ({ done: true, weight: 0, loggedAt: t });
  load({
    w3d1: { status: 'done', startedAt: T, elapsedMs: 50 * 60e3, finishedAt: T + 20 * hr, ex: { s0i0: { sets: [set(T + 10 * 60e3), late] } } },   // stopwatch used
    w3d3: { status: 'done', startedAt: T, finishedAt: T + hr, ex: { s0i0: { sets: [set(T + 30 * 60e3)] } } },                                  // no stopwatch
    w3d4: { status: null, startedAt: T, ex: { s0i0: { sets: [set(T + 5 * 60e3)] }, s0i1: { sets: [set(T + 40 * 60e3)] } } },                                     // never finished
    w2d4: { status: null, ex: { s0i0: { sets: [set(T)] } } },                                                                                  // no start time
  });
  const by = (id) => [...sync.buildSessions().values()].find((x) => x.external_id.endsWith(`:${id}`));
  const isoT = (ms) => new Date(ms).toISOString();
  eq('end = start + stopwatch, not the late set', by('w3d1').ended_at, isoT(T + 50 * 60e3));
  eq('no stopwatch: the finish time', by('w3d3').ended_at, isoT(T + hr));
  eq('not finished: the last ticked set', by('w3d4').ended_at, isoT(T + 40 * 60e3));
  eq('no start time: end from the last set, still sent', [by('w2d4').started_at, by('w2d4').ended_at], [undefined, isoT(T)]);
  mem.delete(sync.SYNC_KEY);
  sync.saveSyncSettings({ url: 'hub.example.test', key: 'pfh_e', on: true });
  reply = () => ({ status: 200, body: { ok: true } });
  await sync.syncNow({ force: true });
  const n0 = calls.length;
  store.update((st) => { st.programs.rz.days.w3d1.elapsedMs = 55 * 60e3; });
  await sync.syncNow({ force: true });
  eq('a changed end time is resent', [calls.length - n0, calls.at(-1).json.sessions[0]?.ended_at], [1, isoT(T + 55 * 60e3)]);
}

// --- 12b. Finish → Resume: end at the last real stop ------------------------------------------
{
  const T = noon(-3).getTime(), m = 60e3;
  load({
    w3d1: { status: 'done', startedAt: T, elapsedMs: 50 * m, lastStopAt: T + 120 * m, ex: { s0i0: { sets: [{ done: true, weight: 0, loggedAt: T + 100 * m }] } } },
    w3d3: { status: 'done', startedAt: T, elapsedMs: 50 * m, lastStopAt: T + 20 * m, ex: { s0i0: { sets: [{ done: true, weight: 0, loggedAt: T + 10 * m }] } } },
  });
  const by = (id) => [...sync.buildSessions().values()].find((x) => x.external_id.endsWith(`:${id}`));
  eq('two runs: end = the last stop', by('w3d1').ended_at, new Date(T + 120 * m).toISOString());
  eq('stop before start + time (edited): start + time', by('w3d3').ended_at, new Date(T + 50 * m).toISOString());
}

// --- 12c. pain scores ----------------------------------------------------------------------------
{
  const comp = await import('../js/completion.js');
  const by = (id) => [...sync.buildSessions().values()].find((x) => x.external_id.endsWith(`:${id}`));
  load({ w3d1: { ...W3D1, pain: { shoulder: 5, knee: 0, back: 2 } } });
  eq('all areas sent, 0 included', by('w3d1').pain, { shoulder: 5, knee: 0, back: 2 });
  load({ w3d1: { ...W3D1, pain: { shoulder: 0 } } });
  eq('one area, 0 is a score', by('w3d1').pain, { shoulder: 0 });
  load({ w3d1: { ...W3D1 } });
  eq('nothing rated: no pain field', 'pain' in by('w3d1'), false);
  load({ w3d1: { ...W3D1, pain: { shoulder: 7.4, elbow: 3, knee: 'x' } } });
  eq('cleaned: whole numbers, known areas only', by('w3d1').pain, { shoulder: 7 });
  load({ w4d1: { status: null, pain: { shoulder: 6 }, ex: {} } });
  eq('pain with no sets is not a session', by('w4d1'), undefined);

  // sent, then changed / cleared → sent again, with a newer updated_at
  load({ w3d1: { ...W3D1 } });
  mem.delete(sync.SYNC_KEY);
  sync.saveSyncSettings({ url: 'hub.example.test', key: 'pfh_p', on: true });
  reply = () => ({ status: 200, body: { ok: true } });
  await sync.syncNow({ force: true });
  const sent0 = calls.at(-1).json.sessions.find((x) => x.external_id.endsWith(':w3d1'));
  let n0 = calls.length;
  await sync.syncNow({ force: true });
  eq('nothing new: nothing resent', calls.length - n0, 0);
  comp.setPain('rz', 'w3d1', 'shoulder', 4);
  n0 = calls.length;
  await sync.syncNow({ force: true });
  const s1 = calls.at(-1).json?.sessions?.find((x) => x.external_id.endsWith(':w3d1'));
  eq('added score resent', [calls.length - n0, s1?.pain], [1, { shoulder: 4 }]);
  eq('updated_at moved', s1 && s1.updated_at > sent0.updated_at, true);
  comp.setPain('rz', 'w3d1', 'shoulder', 6);
  n0 = calls.length;
  await sync.syncNow({ force: true });
  eq('changed score resent', [calls.length - n0, calls.at(-1).json.sessions.find((x) => x.external_id.endsWith(':w3d1'))?.pain], [1, { shoulder: 6 }]);
  comp.setPain('rz', 'w3d1', 'shoulder', null);
  n0 = calls.length;
  await sync.syncNow({ force: true });
  const s3 = calls.at(-1).json.sessions.find((x) => x.external_id.endsWith(':w3d1'));
  eq('cleared score resent without the field', [calls.length - n0, !!s3, s3 && 'pain' in s3], [1, true, false]);

  // after the update: only sessions with scores go up again, once
  load({ w3d1: { ...W3D1 }, w3d3: { ...W3D1, note: 'b' } });
  mem.delete(sync.SYNC_KEY);
  sync.saveSyncSettings({ url: 'hub.example.test', key: 'pfh_q', on: true });
  await sync.syncNow({ force: true });
  store.update((st) => { st.programs.rz.days.w3d3.pain = { back: 3 }; });   // as if scored before 3.6.9
  n0 = calls.length;
  await sync.syncNow({ force: true });
  eq('only the scored session resent', calls.slice(n0).flatMap((c) => c.json?.sessions || []).map((x) => x.external_id.split(':').at(-1)), ['w3d3']);
  n0 = calls.length;
  await sync.syncNow({ force: true });
  eq('and only once', calls.length - n0, 0);
}

// --- 13. the weekly plan ------------------------------------------------------------------------
{
  load({ w3d1: W3D1 });
  mem.delete(sync.SYNC_KEY);
  sync.saveSyncSettings({ url: 'hub.example.test', key: 'pfh_p', on: true });
  reply = () => ({ status: 200, body: { ok: true } });
  planReply = () => ({ status: 200, body: { ok: true } });
  planCalls.length = 0;
  const n0 = calls.length;
  await sync.syncNow({ force: true });
  const plan = planCalls.at(-1)?.json.plan;
  eq('sessions first, then the plan in its own request', [calls.length - n0, planCalls.length, planCalls[0]?.json.sessions, calls.at(-1).json.plan], [1, 1, [], undefined]);
  eq('week 1 = 4, weeks 2–12 = 5 (volleyball counts)', plan.weeks.map((w) => `${w.week}:${w.sessions}`).join(' '),
    '1:4 2:5 3:5 4:5 5:5 6:5 7:5 8:5 9:5 10:5 11:5 12:5');
  eq('current week', plan.current_week, 3);
  eq('plan request has its own key and the sync key', [planCalls[0].headers['Idempotency-Key'] !== calls.at(-1).headers['Idempotency-Key'], planCalls[0].headers.Authorization], [true, 'Bearer pfh_p']);
  eq('fits the hub\'s rules', plan.weeks.every((w) => Number.isInteger(w.week) && w.week >= 0 && w.week <= 520 && Number.isInteger(w.sessions) && w.sessions >= 0 && w.sessions <= 14) && plan.weeks.length >= 1 && plan.weeks.length <= 520, true);
  await sync.syncNow({ force: true });
  eq('unchanged plan isn\'t sent again', planCalls.length, 1);
  // a plan the hub refuses never blocks sessions
  store.update((st) => { st.programs.rz.setup.prepWeeks = 1; });      // plan changes (week 0 added)
  planReply = () => ({ status: 422, body: { ok: false } });
  await sync.syncNow({ force: true });
  eq('prep week 0 = week 1', planCalls.at(-1).json.plan.weeks[0], { week: 0, sessions: 4 });
  const p0 = planCalls.length;
  store.update((st) => { st.programs.rz.days.w3d1.note = 'after refused plan'; });
  await sync.syncNow({ force: true });
  eq('refused plan: sessions still go, plan not retried', [calls.at(-1).json.sessions[0]?.notes, planCalls.length - p0], ['after refused plan', 0]);
  // offline: the plan is retried with the same key
  store.update((st) => { st.programs.rz.setup.prepWeeks = 0; });
  planReply = () => new Error('offline');
  await sync.syncNow({ force: true });
  const k1 = planCalls.at(-1).headers['Idempotency-Key'];
  planReply = () => ({ status: 200, body: { ok: true } });
  await sync.syncNow({ force: true });
  eq('plan retried with the same key, then done', [planCalls.at(-1).headers['Idempotency-Key'] === k1, sync.readSync().pending, sync.readSync().sentPlan != null], [true, null, true]);
  // sync off → no plan either
  sync.saveSyncSettings({ on: false });
  const p1 = planCalls.length;
  store.update((st) => { st.programs.rz.setup.prepWeeks = 2; });
  await sync.syncNow({ force: true });
  eq('sync off: no plan sent', planCalls.length - p1, 0);
  eq('no current_week once the program is over', 'current_week' in sync.buildPlan('rz', new Date(Date.now() + 400 * DAY)), false);
}

if (fails) { console.error(`\n${fails} check(s) failed`); process.exit(1); }
console.log('✓ All sync checks passed');
process.exit(0);
