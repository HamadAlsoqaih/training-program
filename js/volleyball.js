// ============================================================================
// volleyball.js — the volleyball wall session card's numbers.
//
// One card, three rows of three counts, typed in:
//   hit   — spikes by power:     light / medium / hard
//   pass  — forearm passes by height: low / medium / high
//   set   — overhead sets by height:  low / medium / high
// Stored on the exercise record as ex[key].vb = { hit:[a,b,c], pass:[…], set:[…], at }
// (`at` = when it was last typed), so it rides along with backups and merges
// like any other logged set. Any exercise record carrying `vb` counts, in any
// program and in earlier runs, which is all "last time" and the weekly totals
// need — no layout lookups.
// ============================================================================
import * as store from './state.js';
import { PROGRAM_LIST } from './registry.js';

export const VB_ROWS = [
  { k: 'hit', label: 'Hits', cols: ['Light', 'Medium', 'Hard'] },
  { k: 'pass', label: 'Forearm passes', cols: ['Low', 'Medium', 'High'] },
  { k: 'set', label: 'Overhead sets', cols: ['Low', 'Medium', 'High'] },
];

const num = (v) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(0, Math.round(+v)) : null);

// A clean copy of a stored value — a broken one can never break the card.
export function cleanVb(vb) {
  if (!vb || typeof vb !== 'object') return null;
  const out = {};
  for (const { k } of VB_ROWS) out[k] = [0, 1, 2].map((i) => num(vb[k]?.[i]));
  out.at = Number.isFinite(vb.at) ? vb.at : 0;
  return out;
}
export const vbTotal = (vb) => VB_ROWS.reduce((t, { k }) => t + (vb?.[k] || []).reduce((a, v) => a + (v || 0), 0), 0);
export const vbHasAny = (vb) => VB_ROWS.some(({ k }) => (vb?.[k] || []).some((v) => v != null));

// Every logged volleyball session, oldest first. Memoised per state revision.
let cache = { rev: -1, list: [] };
export function vbSessions() {
  if (cache.rev === store.rev()) return cache.list;
  const list = [];
  for (const p of PROGRAM_LIST) {
    const b = store.prog(p.id);
    const sources = [{ run: 0, days: b.days }]
      .concat((b.removedDeloads || []).map((a) => ({ run: 0, days: a.days || {} })))
      .concat((b.runs || []).map((r, i) => ({ run: i + 1, days: r.days || {} })));
    for (const src of sources) {
      for (const [dayId, rec] of Object.entries(src.days || {})) {
        for (const [key, x] of Object.entries(rec?.ex || {})) {
          const vb = cleanVb(x?.vb);
          if (!vb || !vbHasAny(vb)) continue;
          const at = vb.at || rec.finishedAt || rec.updatedAt || rec.startedAt || 0;
          list.push({ pid: p.id, run: src.run, dayId, key, vb, at });
        }
      }
    }
  }
  list.sort((a, b) => a.at - b.at);
  cache = { rev: store.rev(), list };
  return list;
}

// The most recent session before this day (never the day itself).
export function lastVbSession(pid, dayId) {
  const list = vbSessions();
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    if (!r.run && r.pid === pid && r.dayId === dayId) continue;
    return r;
  }
  return null;
}

// Monday of the calendar week a time falls in (local time, noon).
const mondayOf = (t) => {
  const d = new Date(t);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};

// Totals per calendar week (Mon–Sun), newest first:
//   [{ monday: Date, sessions, hit:[a,b,c], pass:[…], set:[…], total }]
export function vbWeeklyTotals() {
  const byWeek = new Map();
  for (const r of vbSessions()) {
    const m = mondayOf(r.at || Date.now());
    const k = m.toDateString();
    let w = byWeek.get(k);
    if (!w) { w = { monday: m, sessions: 0, total: 0 }; for (const { k: rk } of VB_ROWS) w[rk] = [0, 0, 0]; byWeek.set(k, w); }
    w.sessions++;
    for (const { k: rk } of VB_ROWS) r.vb[rk].forEach((v, i) => { w[rk][i] += v || 0; });
    w.total += vbTotal(r.vb);
  }
  return [...byWeek.values()].sort((a, b) => b.monday - a.monday);
}
