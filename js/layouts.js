// ============================================================================
// layouts.js — moving a day record between layout versions.
//
// Day records are keyed by position (s{section}i{item}). A program that changes
// its sessions bumps `layoutVersion`; a day with something LOGGED keeps the
// layout it was logged on (stamped `lv`), so its sets stay on the exercises
// they were done on. A day with nothing logged — only edits made ahead of time
// (a phase-wide skip, sets or reps change) or a name / band pick — follows the
// current layout: its keys are translated by exercise, so the edit lands on
// the same exercise in the new layout and an exercise that no longer exists
// simply drops out.
//
// Leaf module: registry (pure program builders) only, so state.js can use it.
// ============================================================================
import { PROGRAMS } from './registry.js';

// The (week, slot) a day id is built from: w3d2 → (3, 2); a prep day e1d3 →
// Week 1 slot 3; a deload / repeat day k4d2 → its block's week and frozen slot.
export function sourceOf(setup, dayId) {
  let m = /^w(\d+)d([1-7])$/.exec(dayId || '');
  if (m) return { week: +m[1], slot: +m[2] };
  m = /^e[1-9]d([1-7])$/.exec(dayId || '');
  if (m) return { week: 1, slot: +m[1] };
  m = /^k(\d+)d([1-7])$/.exec(dayId || '');
  if (m) {
    const b = (setup?.deloads || []).find((x) => x.id === +m[1]);
    if (!b) return null;
    const d = +m[2];
    return { week: b.week, slot: b.slots ? b.slots[d - 1] : d };
  }
  return null;
}

// The sessions of one day on a given layout (lv 0 / current = buildWeek).
export function daySections(pid, setup, dayId, lv) {
  const program = PROGRAMS[pid];
  const src = sourceOf(setup, dayId);
  if (!program || !src) return null;
  const cur = program.layoutVersion || 1;
  const build = (lv && lv < cur && program.legacyBuilds?.[lv]) || program.buildWeek;
  const day = build(src.week)?.find((d) => d.d === src.slot);
  return day ? day.sections : null;
}

// Anything here that belongs to the layout it was done on?
export function hasLoggedWork(rec) {
  if (!rec || typeof rec !== 'object') return false;
  if (rec.status) return true;
  if (rec.contacts && Object.keys(rec.contacts).length) return true;
  for (const x of Object.values(rec.ex || {})) {
    if (x?.vb) return true;
    for (const s of x?.sets || []) {
      if (s && (s.done || s.skipped || s.weight != null || s.reps != null || s.box != null)) return true;
    }
  }
  return false;
}

// Old key → new key, matched section by section (same tag and title first,
// then same tag) and item by item (same exercise, in order).
function keyMap(oldSecs, newSecs) {
  const secMap = new Map();
  const used = new Set();
  const pick = (os, strict) => newSecs.findIndex((ns, j) => !used.has(j)
    && ns.tag === os.tag && (!strict || ns.title === os.title));
  oldSecs.forEach((os, si) => {
    let j = pick(os, true);
    if (j < 0) j = pick(os, false);
    if (j >= 0) { used.add(j); secMap.set(si, j); }
  });
  const keys = new Map();
  for (const [si, sj] of secMap) {
    const taken = new Set();
    oldSecs[si].items.forEach((it, ii) => {
      const jj = newSecs[sj].items.findIndex((x, k) => !taken.has(k) && x.ex === it.ex);
      if (jj >= 0) { taken.add(jj); keys.set(`s${si}i${ii}`, `s${sj}i${jj}`); }
    });
  }
  return { secMap, keys };
}

// Translate a record with nothing logged from layout `fromLv` to the current
// one. Returns the new record (or the same one when nothing maps differently).
export function remapToCurrent(pid, setup, dayId, rec, fromLv) {
  const oldSecs = daySections(pid, setup, dayId, fromLv);
  const newSecs = daySections(pid, setup, dayId, 0);
  const out = { ...rec };
  delete out.lv;
  if (!oldSecs || !newSecs) return out;
  const { secMap, keys } = keyMap(oldSecs, newSecs);
  const tr = (obj) => {
    if (!obj) return obj;
    const o = {};
    for (const [k, v] of Object.entries(obj)) if (keys.has(k)) o[keys.get(k)] = v;
    return o;
  };
  if (rec.ex) out.ex = tr(rec.ex);
  if (rec.plan) {
    const plan = { ...rec.plan };
    if (plan.ex) plan.ex = tr(plan.ex);
    if (plan.secOrder) plan.secOrder = plan.secOrder.filter((si) => secMap.has(si)).map((si) => secMap.get(si));
    if (plan.exOrder) {
      const eo = {};
      for (const [si, order] of Object.entries(plan.exOrder)) {
        if (!secMap.has(+si)) continue;
        const sj = secMap.get(+si);
        eo[sj] = order.map((ii) => keys.get(`s${si}i${ii}`)).filter(Boolean).map((k) => +/i(\d+)$/.exec(k)[1]);
      }
      plan.exOrder = eo;
    }
    out.plan = plan;
  }
  return out;
}
