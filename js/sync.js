// ============================================================================
// sync.js — one-way copy of finished sessions to the fitness hub.
//
// Contract: personal-fitness-hub/docs/training-sync.md (schema_version 1).
//
// - OFF by default. Nothing is ever sent without the switch on AND a hub URL
//   AND a sync key, so someone else using the app never sends anything.
// - One way: this app is the source of truth. Nothing the hub answers changes
//   training data; the only thing written is this module's own bookkeeping.
// - Its settings, key and outbox live under their own storage key, outside the
//   training data: the backup format is untouched and a backup never carries
//   the key.
// - Never in the way of logging: a change only (re)arms a timer; the work runs
//   a few seconds after you stop tapping, and a failure is a status line in
//   Settings, never a message in the workout.
// - Each session goes as the full session (the hub replaces it on its
//   external_id). A batch keeps its Idempotency-Key and body until the hub has
//   answered it, across reloads and offline spells, so a retry is always a
//   replay of the same request.
// ============================================================================
import * as store from './state.js';
import { PROGRAM_LIST } from './registry.js';
import { EX, displayName } from './exercises.js';
import { historyIndex, repsOf, NAMED, nameKey, PAIN_AREAS, isWaitingOnOptional } from './completion.js';
import { loggedDateFor, isDayPast, toISO, todaySlot, prepWeeks } from './schedule.js';

export const SYNC_KEY = 't15.sync.v1';
const ENDPOINT = '/api/ingest/training';
const MAX_SESSIONS = 100;           // contract: 0-100 per request
// Each request stays small so the hub answers well inside the time limit, even
// on the first big upload of your whole history.
const BATCH = 10;
const TIMEOUT = 45e3;
const MAX_BYTES = 900 * 1024;       // contract: 1 MB body limit, with room to spare
const BACKOFF = [5e3, 30e3, 120e3, 600e3, 1800e3];   // 5 s, 30 s, 2 min, 10 min, 30 min
const DEBOUNCE = 8e3;               // after the last change, wait this long
const LOCK_MS = 60e3;               // one copy of the app sends at a time

const DEFAULT = () => ({
  on: false, url: '', key: '',
  sent: {},          // external_id → hash of what the hub has
  rejected: {},      // external_id → hash the hub refused (422); resent only once it changes
  pending: null,     // { idem, body, ids: {ext: hash}, dels: [], attempts, nextAt }
  maxBatch: BATCH,
  blockedKey: null,  // a key the hub refused (401/403): not used again until it changes
  status: { state: 'off', at: 0, msg: '' },
  lastOkAt: 0,
  lock: 0,
});

// --- this module's own storage ------------------------------------------------
export function readSync() {
  try {
    const raw = localStorage.getItem(SYNC_KEY);
    return raw ? { ...DEFAULT(), ...JSON.parse(raw) } : DEFAULT();
  } catch { return DEFAULT(); }
}
function writeSync(s) {
  try { localStorage.setItem(SYNC_KEY, JSON.stringify(s)); } catch { /* full: try again next time */ }
}
function patchSync(fn) { const s = readSync(); fn(s); writeSync(s); return s; }
const notify = new Set();
export const onSyncStatus = (fn) => { notify.add(fn); return () => notify.delete(fn); };
function setStatus(state, msg = '') {
  const s = patchSync((x) => { x.status = { state, msg, at: Date.now() }; if (state === 'ok') x.lastOkAt = Date.now(); });
  notify.forEach((f) => { try { f(s.status); } catch { /* ignore */ } });
}

// The hub's ingest address from whatever was pasted: the site, or the full URL.
export function endpointOf(url) {
  let u = String(url || '').trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  let parsed;
  try { parsed = new URL(u); } catch { return null; }
  // plain http only for a hub running on this computer
  if (parsed.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(parsed.hostname)) return null;
  // only the site counts: a trailing slash or any path pasted with it
  // (…/api/mcp, …/settings) is dropped
  return `${parsed.origin}${ENDPOINT}`;
}

// Settings: on/off, URL, key. Switching on needs both; changing the key lifts
// a "key refused" block.
export function saveSyncSettings({ on, url, key }) {
  return patchSync((s) => {
    if (url !== undefined) s.url = String(url).trim();
    if (key !== undefined) {
      const k = String(key).trim();
      if (k !== s.key) { s.key = k; s.blockedKey = null; s.pending = null; }
    }
    if (on !== undefined) s.on = !!on && !!s.key && !!endpointOf(s.url);
    if (!s.on) s.status = { state: 'off', at: Date.now(), msg: '' };
  });
}
export const syncReady = (s = readSync()) => !!(s.on && s.key && endpointOf(s.url) && s.blockedKey !== s.key);

// --- sessions ---------------------------------------------------------------------
const hash = (str) => {           // FNV-1a, enough to notice a change
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ':' + str.length;
};
const iso = (ms) => (ms > 0 ? new Date(ms).toISOString() : undefined);
const clip = (v, n) => (v == null || v === '' ? undefined : String(v).slice(0, n));
const num = (v, lo, hi) => {
  if (v == null || v === '') return undefined;
  const x = +v;
  return Number.isFinite(x) && x >= lo && x <= hi ? x : undefined;
};

// The day record a history entry came from.
function recordOf(pid, e) {
  const b = store.prog(pid);
  if (e.run) return { rec: b.runs?.[e.run - 1]?.days?.[e.dayId], run: b.runs?.[e.run - 1], setup: b.runs?.[e.run - 1]?.setup };
  if (e.archived) {
    const a = (b.removedDeloads || []).find((x) => x.days?.[e.dayId]);
    return { rec: a?.days?.[e.dayId], run: b, setup: { deloads: a ? [a.block] : [] } };
  }
  return { rec: b.days?.[e.dayId], run: b, setup: b.setup };
}
function weekOf(dayId, setup) {
  let m = /^w(\d+)d/.exec(dayId);
  if (m) return +m[1];
  if (/^e\d+d/.test(dayId)) return 0;                 // prep weeks come before Week 1
  m = /^k(\d+)d/.exec(dayId);
  if (m) return (setup?.deloads || []).find((b) => b.id === +m[1])?.week;
  return undefined;
}

function exerciseOf(e) {
  const ex = EX[e.exId] || { name: e.exId };
  let name = ex.band ? displayName(e.exId, e.mode) : ex.name;
  let id = e.exId + (ex.band && e.mode === 'cable' ? ':cable' : '');
  let notes;
  if (e.alt && NAMED.has(e.exId)) { name = `${ex.name.replace(/\s*\(.*\)\s*$/, '')} — ${e.alt}`; id += `:${nameKey(e.alt)}`; }
  else if (e.alt) { notes = `Instead of ${name}`; name = e.alt; id += `:alt:${nameKey(e.alt)}`; }
  const sets = [];
  for (const st of e.sets) {
    if (!st.done) continue;
    const reps = e.schT === 'time' ? undefined : repsOf(st, e.defReps);
    const set = {
      reps: reps == null ? undefined : num(Math.round(reps), 0, 1000),
      weight_kg: num(st.weight, 0, 1000),
      is_warmup: e.tag === 'warmup' || (e.wu > 0 && st.i < e.wu),
      completed: true,
      notes: [st.secs != null ? `${st.secs} s hold` : null, st.box != null ? `box ${st.box} cm` : null].filter(Boolean).join(' · ') || undefined,
      // not in the contract yet (unknown fields are ignored): the hold in seconds
      duration_s: num(st.secs, 0, 86400),
    };
    sets.push(set);
  }
  if (!sets.length) return null;
  return { external_id: clip(id, 200), name: clip(name, 200), notes: clip(notes, 2000), sets: sets.slice(0, 50) };
}

// Pain scores (🩹) for the hub: rated areas only, whole numbers 0–10 (0 is a
// real score). null when nothing is rated.
function painOf(rec) {
  const out = {};
  for (const [k] of PAIN_AREAS) {
    const v = rec?.pain?.[k];
    if (v == null || !Number.isFinite(+v)) continue;
    out[k] = Math.max(0, Math.min(10, Math.round(+v)));
  }
  return Object.keys(out).length ? out : null;
}

// Every session worth sending, keyed by external_id: a day with at least one
// ticked set that is finished, or whose date has passed (earlier runs and
// removed deload weeks always count). Rest days and skipped days have no sets.
export function buildSessions() {
  const groups = new Map();
  for (const list of historyIndex().values()) {
    for (const r of list) {
      if (!r.sets.some((x) => x.done)) continue;
      const k = `${r.pid}|${r.run}|${r.archived ? 1 : 0}|${r.dayId}`;
      (groups.get(k) || groups.set(k, []).get(k)).push(r);
    }
  }
  const out = new Map();
  for (const list of groups.values()) {
    const e0 = list[0];
    const { rec, run, setup } = recordOf(e0.pid, e0);
    if (!rec) continue;
    const current = !e0.run && !e0.archived;
    if (current && rec.status !== 'done' && !isDayPast(e0.pid, e0.dayId)) continue;   // still in progress
    // done with its main part but the workout is still running on optional
    // work: sent once it ends, with its real end time (one session, same id)
    if (current && isWaitingOnOptional(e0.pid, e0.dayId)) continue;
    list.sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0));
    const exercises = list.map((e) => exerciseOf(e)).filter(Boolean).slice(0, 60);
    if (!exercises.length) continue;
    const ext = `tp:${e0.pid}:${run?.startedAt || 0}:${e0.dayId}`;
    // The day you actually trained, on this phone's clock — not the day the
    // session was planned for. A 1 AM session still counts for the day before
    // (the rollover hour, as everywhere in the app).
    const firstLog = Math.min(...list.flatMap((e) => e.sets.map((x) => x.loggedAt || Infinity)));
    const didAt = rec.startedAt > 0 ? rec.startedAt : Number.isFinite(firstLog) && firstLog > 0 ? firstLog : rec.finishedAt > 0 ? rec.finishedAt : 0;
    const roll = (setup?.rolloverHour ?? 4) * 3600e3;
    const planned = current ? loggedDateFor(e0.dayId, e0.pid) : null;
    const local = didAt ? toISO(new Date(didAt - roll))
      : rec.date || (planned && planned.getTime() > 0 ? toISO(planned) : undefined);
    const started = rec.startedAt > 0 ? rec.startedAt : 0;
    // End: the start plus the stopwatch time when the stopwatch was used (a set
    // ticked later, say the next morning, doesn't stretch it); else when the
    // day was finished; else when its last set was ticked.
    const lastLog = Math.max(0, ...list.flatMap((e) => e.sets.filter((x) => x.done).map((x) => x.loggedAt || 0)));
    // After Finish → Resume the day has several runs: end at the last real stop.
    const ended = started && rec.elapsedMs > 0 && rec.lastStopAt >= started + rec.elapsedMs ? rec.lastStopAt
      : started && rec.elapsedMs > 0 ? started + rec.elapsedMs
      : [rec.finishedAt, lastLog].find((t) => t > 0 && t >= started) || 0;
    const program = PROGRAM_LIST.find((p) => p.id === e0.pid);
    const session = {
      external_id: ext,
      started_at: iso(started),
      ended_at: iso(ended),
      local_date: local,
      title: clip(`${e0.deload ? 'Deload · ' : ''}${e0.title || 'Session'}${program ? ` (${program.name})` : ''}`, 200),
      is_deload: !!e0.deload,
      program_week: num(weekOf(e0.dayId, setup), 0, 520),
      notes: clip(rec.note, 4000),
      updated_at: iso(store.dayStamp(rec)),
      exercises,
    };
    const pain = painOf(rec);
    if (pain) session.pain = pain;   // only when rated: unrated days hash (and send) as before
    if (!session.local_date && !session.started_at) continue;   // contract: one of the two
    out.set(ext, session);
  }
  return out;
}
// --- the weekly plan ---------------------------------------------------------------
// Sessions per program week, so the hub's weekly target matches the program.
// Every training day counts, optional ones too (the volleyball day): Re:Zero
// is 4 a week in week 1 and 5 from week 2. Prep weeks (week 0) copy week 1.
// Deload and repeat weeks keep their week's number and its sessions.
export function buildPlan(pid = store.activePid(), now = new Date()) {
  const program = PROGRAM_LIST.find((p) => p.id === pid);
  const bucket = store.prog(pid);
  if (!program || !bucket?.started) return null;
  const count = (w) => (program.buildWeek(w) || []).filter((d) => d.kind !== 'off').length;
  const weeks = [];
  if (prepWeeks(pid) > 0) weeks.push({ week: 0, sessions: Math.min(14, count(1)) });
  for (let w = 1; w <= Math.min(program.weeks || 0, 520); w++) weeks.push({ week: w, sessions: Math.min(14, count(w)) });
  if (!weeks.length) return null;
  const plan = { weeks };
  const slot = todaySlot(pid, now);
  if (slot.state === 'active') {
    plan.current_week = slot.prep ? 0 : slot.deload ? slot.deload.block.week : Math.floor(slot.index / 7) + 1;
  }
  return plan;
}

// --- sending ----------------------------------------------------------------------
const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID()
  : 'tp-' + Array.from({ length: 4 }, () => Math.random().toString(16).slice(2, 10)).join('-'));
const bytes = (s) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : s.length * 3);

// What the hub doesn't have yet, as one request (or null when it is all there).
function nextBatch(s) {
  const sessions = buildSessions();
  const changed = [];
  for (const [ext, sess] of sessions) {
    const h = hash(JSON.stringify(sess));
    if (s.sent[ext] !== h && s.rejected[ext] !== h) changed.push([ext, sess, h]);
  }
  let dels = Object.keys(s.sent).filter((ext) => !sessions.has(ext));
  // A sudden wipe (data reset, a bad import) is not sent as a mass delete:
  // the hub keeps its copy. Deleting a few sessions at a time is normal.
  const sentN = Object.keys(s.sent).length;
  if ((dels.length >= 2 && dels.length === sentN) || (dels.length > 3 && dels.length > sentN / 2)) dels = [];
  dels = dels.slice(0, 100);
  if (!changed.length && !dels.length) {
    // Sessions all there: the weekly plan, in a request of its own, so a plan
    // the hub can't take never holds up your sessions.
    const plan = buildPlan();
    if (!plan) return null;
    const ph = hash(JSON.stringify(plan));
    if (s.sentPlan === ph || s.rejectedPlan === ph) return null;
    return { idem: uuid(), body: JSON.stringify({ schema_version: 1, source: 'training-program', sessions: [], plan }),
      ids: {}, dels: [], plan: ph, attempts: 0, nextAt: 0 };
  }
  const take = changed.slice(0, Math.max(1, Math.min(BATCH, s.maxBatch || BATCH)));
  let body;
  for (;;) {
    body = JSON.stringify({ schema_version: 1, source: 'training-program',
      sessions: take.map((x) => x[1]), deleted_external_ids: dels });
    if (bytes(body) <= MAX_BYTES || take.length <= 1) break;
    take.splice(Math.ceil(take.length / 2));
  }
  return { idem: uuid(), body, ids: Object.fromEntries(take.map((x) => [x[0], x[2]])), dels,
    attempts: 0, nextAt: 0 };
}

let running = false;
let timer = null;

// One pass: send what's waiting, batch after batch. Resolves to a summary;
// never throws. `force` ignores the retry wait (the "Sync now" button).
export async function syncNow({ force = false } = {}) {
  if (running) return { skipped: 'running' };
  let s = readSync();
  if (!s.on || !s.key || !endpointOf(s.url)) return { skipped: 'off' };
  if (s.blockedKey === s.key) return { skipped: 'key-refused' };
  const fetchFn = globalThis.fetch;
  if (typeof fetchFn !== 'function') return { skipped: 'no-fetch' };
  if (s.lock > Date.now() && !force) return { skipped: 'other-copy' };
  running = true;
  let sentBatches = 0;
  try {
    for (let guard = 0; guard < 50; guard++) {
      s = patchSync((x) => {
        x.lock = Date.now() + LOCK_MS;
        // a request queued by an earlier version can be too big: send it in pieces
        if (x.pending && Object.keys(x.pending.ids || {}).length > BATCH) x.pending = null;
      });
      if (!s.pending) {
        const b = nextBatch(s);
        if (!b) { setStatus('ok'); return { ok: true, batches: sentBatches }; }
        s = patchSync((x) => { x.pending = b; });
      }
      const p = s.pending;
      if (p.nextAt > Date.now() && !force) { schedule(p.nextAt - Date.now()); return { waiting: true }; }
      force = false;
      let res = null, err = null;
      try {
        const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const t = ctl ? setTimeout(() => ctl.abort(), TIMEOUT) : null;
        res = await fetchFn(endpointOf(s.url), {
          method: 'POST',
          headers: { Authorization: `Bearer ${s.key}`, 'Content-Type': 'application/json', 'Idempotency-Key': p.idem },
          body: p.body, signal: ctl?.signal,
        });
        if (t) clearTimeout(t);
      } catch (e) { err = e; }
      const code = res ? res.status : 0;
      if (res && res.ok) {
        patchSync((x) => {
          for (const [ext, h] of Object.entries(p.ids)) { x.sent[ext] = h; delete x.rejected[ext]; }
          if (p.plan) { x.sentPlan = p.plan; delete x.rejectedPlan; }
          for (const ext of p.dels) delete x.sent[ext];
          x.pending = null;
          x.maxBatch = Math.min(BATCH, (x.maxBatch || BATCH) * 2);
        });
        sentBatches++;
        continue;
      }
      const n = Object.keys(p.ids).length;
      if (code === 401 || code === 403) {
        patchSync((x) => { x.pending = null; x.blockedKey = x.key; });
        setStatus('error', code === 401 ? 'The hub refused the sync key. Paste a new key.' : 'This key isn’t a Training key. Make one with scope Training.');
        return { error: code };
      }
      if (code === 409) {                 // same key, different body: give this body a new key
        patchSync((x) => { if (x.pending) x.pending.idem = uuid(); });
        continue;
      }
      if (code === 413 || code === 400 || code === 415 || code === 422 || (code >= 400 && code < 500 && code !== 408 && code !== 429)) {
        if (n > 1) {                      // split to find what the hub won't take
          patchSync((x) => { x.pending = null; x.maxBatch = Math.max(1, Math.floor(n / 2)); });
          continue;
        }
        patchSync((x) => {
          for (const [ext, h] of Object.entries(p.ids)) x.rejected[ext] = h;
          if (p.plan) x.rejectedPlan = p.plan;
          for (const ext of p.dels) delete x.sent[ext];
          x.pending = null;
        });
        setStatus('warn', 'The hub didn’t accept one session. It is skipped until it changes.');
        continue;
      }
      // network error, timeout, 408, 429, 5xx: same request again later
      const attempts = (p.attempts || 0) + 1;
      const wait = BACKOFF[Math.min(attempts - 1, BACKOFF.length - 1)];
      // A request that keeps failing may simply be too big to finish in time:
      // after two tries with the same key, send it in smaller pieces (each a
      // new request with its own key — the hub matches sessions by id, so
      // nothing is doubled).
      const split = attempts >= 2 && n > 1;
      patchSync((x) => {
        if (split) { x.pending = null; x.maxBatch = Math.max(1, Math.floor(n / 2)); return; }
        if (x.pending) { x.pending.attempts = attempts; x.pending.nextAt = Date.now() + wait; }
      });
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setStatus('retry', offline ? 'Offline — will retry'
        : err ? 'Couldn’t reach the hub — will retry'
        : `Hub error ${code} — will retry`);
      if (split) { schedule(5e3); return { retry: true, code, wait: 5e3, split: true }; }
      schedule(wait);
      return { retry: true, code, wait };
    }
    return { ok: true, batches: sentBatches };
  } finally {
    patchSync((x) => { x.lock = 0; });
    running = false;
  }
}

function schedule(ms) {
  if (typeof setTimeout === 'undefined') return;
  clearTimeout(timer);
  timer = setTimeout(() => { timer = null; runIdle(); }, Math.max(1000, ms));
}
function runIdle() {
  if (!syncReady()) return;
  const go = () => { syncNow(); };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 5000 }); else go();
}

// Is the key good? GET on the same address (contract: health check).
export async function testSyncKey(url, key) {
  const ep = endpointOf(url);
  if (!ep) return { ok: false, msg: 'That hub address doesn’t look right (it needs https://).' };
  if (!String(key || '').trim()) return { ok: false, msg: 'Paste the sync key first.' };
  try {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctl ? setTimeout(() => ctl.abort(), 20e3) : null;
    const res = await fetch(ep, { method: 'GET', cache: 'no-store', headers: { Authorization: `Bearer ${String(key).trim()}` }, signal: ctl?.signal });
    if (t) clearTimeout(t);
    if (res.ok) return { ok: true, msg: 'Key works.' };
    if (res.status === 401) return { ok: false, msg: 'The hub refused this key.' };
    if (res.status === 403) return { ok: false, msg: 'This key isn’t a Training key.' };
    if (res.status === 404) return { ok: false, msg: `Nothing at ${ep} — check the hub address.` };
    return { ok: false, msg: `The hub answered ${res.status}.` };
  } catch (e) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, msg: 'This phone is offline.' };
    if (e?.name === 'AbortError') return { ok: false, msg: 'The hub didn’t answer in 20 s. Try again.' };
    return { ok: false, msg: `Couldn’t reach ${new URL(ep).host}. The address is wrong, or the hub doesn’t allow this app’s site (${typeof location !== 'undefined' ? location.origin : 'this site'}) yet.` };
  }
}

// How many sessions are waiting to go (for the status line).
export function waitingCount() {
  const s = readSync();
  if (!s.on) return 0;
  try {
    const b = nextBatch({ ...s, maxBatch: 1e9 });
    return new Set([...Object.keys(s.pending?.ids || {}), ...Object.keys(b?.ids || {})]).size;
  } catch { return 0; }
}

// Wire it up (browser only). Changes just re-arm a timer.
let started = false;
export function startSync() {
  if (started || typeof window === 'undefined') return;
  started = true;
  store.subscribe(() => { if (syncReady()) schedule(DEBOUNCE); });
  window.addEventListener('online', () => { if (syncReady()) schedule(1000); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && syncReady()) schedule(3000);
  });
  if (syncReady()) schedule(5000);
}
