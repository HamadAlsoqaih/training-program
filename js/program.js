// ============================================================================
// program.js — program registry + facade.
//
// Everything the app renders comes from here. Each program module (js/programs/*)
// exposes `buildWeek(week)`; this file wraps that with caching and gives every
// day a stable identity: { pid, week, d, id: "w3d6", sections }.
//
// Re-exports the shared exercise catalog and scheme helpers so views only ever
// import from one place.
// ============================================================================
import { PROGRAM_LIST, PROGRAMS, DEFAULT_PROGRAM, VISIBLE_PROGRAMS, isHidden } from './registry.js';
import p15 from './programs/p15.js';

export {
  EX, ytUrl, hasVideo, muxHls, muxPoster, displayName, cableName,
} from './exercises.js';
export { fmtSecs, schemeLabel, schemeSets } from './schemes.js';

import { schemeSets, deloadSections } from './schemes.js';
import { deloadIdParts, deloadBlock, isDeloadSlot } from './deload.js';
import { prog } from './state.js';

export { PROGRAM_LIST, PROGRAMS, DEFAULT_PROGRAM, VISIBLE_PROGRAMS, isHidden };

export const getProgram = (pid) => PROGRAMS[pid] || p15;
export const totalWeeks = (pid) => getProgram(pid).weeks;
export const totalDays = (pid) => getProgram(pid).weeks * 7;
export const phaseOf = (pid, week) =>
  getProgram(pid).phases.find((p) => week >= p.weeks[0] && week <= p.weeks[1]);

// --- layout versions ---------------------------------------------------------
// A program can change what sits inside its sessions (Re:Zero did, at v2 and v3).
// Days logged before that carry `lv` on their record and keep being built from
// the old layout, so every logged set stays on the exercise it was logged on.
// lv 0 (or none) means "the current layout".
const builderFor = (program, lv) =>
  (lv && lv < (program.layoutVersion || 1) && program.legacyBuilds?.[lv]) || program.buildWeek;
export const layoutOfRecord = (pid, rec) => {
  const lv = rec?.lv || 0;
  return lv && lv < (getProgram(pid).layoutVersion || 1) ? lv : 0;
};
const recordLv = (pid, dayId) => layoutOfRecord(pid, prog(pid)?.days?.[dayId]);

// --- week resolution (cached: building a week allocates a lot of objects) ---
const weekCache = new Map();

export function getWeek(pid, week, lv = 0) {
  const key = `${pid}:${week}:${lv || 0}`;
  const hit = weekCache.get(key);
  if (hit) return hit;

  const program = getProgram(pid);
  if (week < 1 || week > program.weeks) return null;

  const days = builderFor(program, lv)(week).map((day) => ({
    ...day, pid, week, id: `w${week}d${day.d}`,
  }));
  const result = {
    pid, week, program,
    phase: phaseOf(pid, week),
    badge: program.badges[week] || null,
    days,
  };
  weekCache.set(key, result);
  return result;
}

// lv: the layout to build from. Left out, it comes from the day's own record;
// an earlier run passes its record's lv explicitly.
export function getDay(pid, dayId, lv) {
  if (lv === undefined) lv = recordLv(pid, dayId);
  if (deloadIdParts(dayId)) return getDeloadDay(pid, dayId, lv);
  const pm = /^e([1-9])d([1-7])$/.exec(dayId || '');
  if (pm) return getPrepDay(pid, dayId, +pm[1], +pm[2], lv);
  const m = /^w(\d+)d([1-7])$/.exec(dayId || '');
  if (!m) return null;
  const week = getWeek(pid, +m[1], lv);
  return week ? week.days[+m[2] - 1] : null;
}

// --- inserted deload days ---------------------------------------------------
// A deload day mirrors the SAME weekday in the week being interrupted — you
// repeat that session lightly, you don't preview a session you've never done.
// Slots before the block's d0 are the days you had already trained that week,
// so they keep their full volume; from d0 on, every set is capped to one.
// Cached on the block object itself: a day object must keep its identity or the
// dayExercises() WeakMap re-flattens the day on every render.
const deloadCache = new Map();

export function getDeloadDay(pid, dayId, lv = 0) {
  const parts = deloadIdParts(dayId);
  const block = parts && deloadBlock(parts.block, pid);
  if (!block) return null;
  const key = `${pid}:${dayId}:${lv || 0}`;
  const hit = deloadCache.get(key);
  if (hit && hit.block === block) return hit.day;
  // position → session, as frozen when the block was inserted (older blocks
  // predate free arrangement, where position and slot were the same)
  const slot = block.slots ? block.slots[parts.d - 1] : parts.d;
  const src = getDay(pid, `w${block.week}d${slot}`, lv || 0);
  if (!src) return null;

  // a repeated week is a full copy: never light
  const light = !block.repeat && isDeloadSlot(block, parts.d);
  const day = {
    ...src,
    id: dayId,
    week: null,
    deload: block.id,
    deloadWeek: block.week,
    light,
    repeat: !!block.repeat,
    title: block.repeat ? `Repeat — ${src.title}`
      : light ? `Deload — ${src.title}` : `${src.title} — before the deload`,
    sections: light ? deloadSections(src.sections) : src.sections,
  };
  deloadCache.set(key, { block, day });
  return day;
}

// --- prep weeks (before Week 1) ---------------------------------------------
// A prep day is that Week 1 session again, under its own id so its log never
// mixes with the real Week 1. The lighter volume is applied in plannedDay().
const prepCache = new Map();
function getPrepDay(pid, dayId, n, slot, lv = 0) {
  const key = `${pid}:${dayId}:${lv || 0}`;
  const src = getDay(pid, `w1d${slot}`, lv || 0);
  if (!src) return null;
  const hit = prepCache.get(key);
  if (hit && hit.src === src) return hit.day;
  const day = { ...src, id: dayId, week: null, prep: n };
  prepCache.set(key, { src, day });
  return day;
}

export function allDayIds(pid) {
  const ids = [];
  for (let w = 1; w <= totalWeeks(pid); w++) for (let d = 1; d <= 7; d++) ids.push(`w${w}d${d}`);
  return ids;
}

// --- flat exercise list for a day (cached per day object) ------------------
// Each entry: { key: "s0i2", section, item, sets }
const exCache = new WeakMap();

export function dayExercises(day) {
  const hit = exCache.get(day);
  if (hit) return hit;
  const out = [];
  day.sections.forEach((sec, si) => sec.items.forEach((item, ii) => {
    out.push({ key: `s${si}i${ii}`, si, ii, section: sec, item, sets: schemeSets(item.sch) });
  }));
  exCache.set(day, out);
  return out;
}

// Program-level meta (per program)
export const nutritionFor = (pid) => getProgram(pid).nutrition;
export const notesFor = (pid) => getProgram(pid).notes;
export const daySlotsFor = (pid) => getProgram(pid).daySlots;
