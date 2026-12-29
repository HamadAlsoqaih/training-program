// ============================================================================
// sheets.js — every bottom sheet in the app.
//   historySheet      per-exercise log + trend
//   editExerciseSheet change sets/reps/duration/rest, with a day-or-phase scope
//   durationSheet     min:sec editor (timers, rest, session time)
//   textSheet         one-line text (substitutions, chosen arm exercise)
//   noteSheet / skipSheet / summarySheet / whereAmISheet / daySwapSheet
//   programNotesSheet nutrition + program notes
// ============================================================================
import { h, toast, ask, askText } from '../util.js';
import {
  EX, ytUrl, hasVideo, displayName, getDay, fmtSecs, schemeLabel,
  nutritionFor, notesFor, getProgram, phaseOf, getWeek,
} from '../program.js';
import * as store from '../state.js';
import {
  historyFor, bestWeight, setNote, markDay, seedBefore, patchPlan, dayIdsForScope,
  isLiveDay, dayProgress, insertDeload, deloadPlanFor, deloadStartChoices, removeDeload,
  startWeekHere, startWeekChoices, repeatPlanForWeek, insertRepeat,
  NAMED, namesFor, nameKey, renameEverywhere, setWhereAmI, PAIN_AREAS, setPain, similarName,
} from '../completion.js';
import {
  dateForId, loggedDateFor, fmtDate, weekdayName, progOfWeekday, toISO, idToIndex, indexToId, todayIndex,
  WEEKDAY_NAMES, weekSwaps, currentWeek, todaySlot, todayId, deloadDayId, weekIdsInOrder,
  mapForWeek, usualMapForWeek, saveWeekArrangement, clearWeekArrangement, isCustomWeek,
  weekStartWd, dateForIndex, realToday, prepWeeks, prepWeekIds, dayLabel, deloadBlocks, isDayPast,
} from '../schedule.js';
import { fmtMs } from '../timers.js';
import { lineChart } from '../charts.js';
import { jumpContactsForDay } from '../analytics.js';
import { buildProgramReport, downloadReport, programComplete } from '../report.js';
import { openVideo } from '../video.js';
import { bestBox, boxDir } from '../fields.js';
import { makeSwappable } from '../dragsort.js';

const root = () => document.getElementById('sheet-root');

export function openSheet(...children) {
  closeSheet();
  const sheet = h('div', { class: 'sheet' }, h('div', { class: 'grab' }), ...children);
  const backdrop = h('div', {
    class: 'sheet-backdrop',
    onclick: (e) => { if (e.target === backdrop) closeSheet(); },
  }, sheet);
  root().append(backdrop);
  return sheet;
}
export function closeSheet() { root().replaceChildren(); }

// --- exercise history --------------------------------------------------------
// name: an "exercise of choice" shows only the sessions under that name
export function historySheet(exId, mode, name) {
  const ex = EX[exId];
  const all = historyFor(exId, name);
  const list = mode && ex.band ? all.filter((r) => r.mode === mode) : all;
  const best = bestWeight(list);

  const rows = list.slice(-14).reverse().map((entry) => {
    const day = getDay(entry.pid, entry.dayId) || { week: null, d: null };
    // an earlier run (before a Restart) has its own dates, not today's schedule
    const date = entry.run || entry.archived ? (entry.at ? new Date(entry.at) : null) : loggedDateFor(entry.dayId, entry.pid);
    const setsTxt = entry.sets.map((s) => {
      const wuTag = entry.wu > 0 && s.i < entry.wu ? 'WU ' : '';
      const reps = s.reps ?? (s.done ? entry.defReps : null);
      const bits = [];
      if (s.secs != null) bits.push(`${s.secs} s`);
      if (s.weight != null) bits.push(`${s.weight}kg`);
      if (reps != null) bits.push(`× ${reps}`);
      if (s.box != null) bits.push(`box ${s.box}cm`);
      return bits.length ? wuTag + bits.join(' ') : (s.done ? `${wuTag}✓` : '·');
    }).join('  ·  ');
    const partial = entry.doneCount < entry.total;
    return h('div', { class: 'card', style: 'padding:10px 12px' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' },
          h('div', { class: 'small', style: 'font-weight:700' },
            entry.archived ? `${entry.deload ? 'Deload' : 'Before a deload'} · removed week`
              : entry.run ? `${/^k/.test(entry.dayId) ? 'Deload' : /^e/.test(entry.dayId) ? 'Prep' : `Week ${day.week ?? '–'}`} · earlier run`
              : dayLabel(entry.pid, entry.dayId),
            entry.alt ? h('span', { class: 'chip info', style: 'margin-left:6px' }, `↔ ${entry.alt}`) : null,
            entry.mode === 'cable' ? h('span', { class: 'chip info', style: 'margin-left:6px' }, 'cable') : null,
            partial ? h('span', {
              class: 'chip', style: 'color:var(--warn);border-color:rgba(251,146,60,.35);margin-left:6px',
            }, entry.wu > 0 ? `WS ${entry.wsDone}/${entry.wsTotal}` : `${entry.doneCount}/${entry.total} sets`) : null),
          h('div', { class: 'tiny faint' },
            `${getProgram(entry.pid).name} · ${fmtDate(date)}`),
        ),
      ),
      h('div', { class: 'small dim', style: 'margin-top:4px;font-variant-numeric:tabular-nums' }, setsTxt),
    );
  });

  const weights = list.map((e) => {
    const w = e.sets.filter((s) => s.weight != null).map((s) => +s.weight);
    return w.length ? { x: e.t, y: Math.max(...w) } : null;
  }).filter(Boolean);
  // box height: the best per session, in this exercise's direction
  const dir = boxDir(exId) || 'up';
  const bestB = bestBox(list, dir);
  // holds: the longest one, and its trend when there are no weights or boxes
  const holdOf = (e) => Math.max(0, ...e.sets.filter((s) => s.done && s.secs != null).map((s) => +s.secs));
  const bestH = Math.max(0, ...list.map(holdOf)) || null;
  const holds = list.map((e) => (holdOf(e) ? { x: e.t, y: holdOf(e) } : null)).filter(Boolean);
  const boxes = list.map((e) => {
    const b = e.sets.filter((s) => s.box != null && s.done).map((s) => +s.box);
    return b.length ? { x: e.t, y: dir === 'down' ? Math.min(...b) : Math.max(...b) } : null;
  }).filter(Boolean);

  openSheet(
    h('div', { class: 'row', style: 'margin-bottom:10px' },
      h('div', { class: 'grow' },
        h('div', { class: 'h2' }, name && !NAMED.has(exId) ? name.trim()
          : ex.band ? displayName(exId, mode) : name ? `${ex.name} — ${name.trim()}` : ex.name),
        name && !NAMED.has(exId) ? h('div', { class: 'tiny faint' }, `↔ instead of ${ex.band ? displayName(exId, mode) : ex.name}`) : null,
        best != null ? h('div', { class: 'small dim' }, 'Best working weight: ', h('b', {}, `${best} kg`)) : null,
        bestH != null ? h('div', { class: 'small dim' }, 'Longest hold: ', h('b', {}, `${bestH} s`)) : null,
        bestB != null ? h('div', { class: 'small dim' }, `Best box (${dir === 'down' ? 'lower' : 'higher'} is better): `, h('b', {}, `${bestB} cm`)) : null,
      ),
      hasVideo(exId)
        ? h('button', { class: 'btn sm', onclick: () => { closeSheet(); openVideo(exId); } }, '▶ Video')
        : h('a', { class: 'btn sm', href: ytUrl(exId), target: '_blank', rel: 'noopener' }, '🔎 How-to'),
    ),
    ex.note ? h('div', { class: 'banner', style: 'font-weight:500' }, ex.note) : null,
    weights.length >= 2 ? h('div', { class: 'card chartwrap', html: lineChart(weights, { unit: 'kg' }) })
      : boxes.length >= 2 ? h('div', { class: 'card chartwrap', html: lineChart(boxes, { unit: 'cm' }) })
      : holds.length >= 2 ? h('div', { class: 'card chartwrap', html: lineChart(holds, { unit: 's' }) }) : null,
    // a name typed on an "exercise of choice" or a switch: fold it into another name
    name && name.trim() && list.length ? h('button', {
      class: 'btn sm', style: 'margin-bottom:10px',
      onclick: async () => {
        const others = namesFor(exId).filter((n) => nameKey(n) !== nameKey(name));
        const to = await askText(`Rename “${name.trim()}” everywhere it was logged.${others.length ? `\nTo merge it into another, type that name: ${others.join(', ')}` : ''}`, name.trim(), { ok: 'Rename' });
        if (to == null || !to.trim() || nameKey(to) === nameKey(name)) return;
        const n = renameEverywhere(exId, name, to);
        toast(n ? `Renamed ${n} logged session${n === 1 ? '' : 's'} to “${to.trim()}”` : 'Nothing to rename');
        closeSheet();
        historySheet(exId, mode, to);
      },
    }, '✎ Rename or merge this name') : null,
    rows.length
      ? h('div', {}, h('div', { class: 'section-title' }, 'Log'), ...rows)
      : h('div', { class: 'chart-empty' }, 'No logged sessions yet — tick sets and enter weights to build history.'),
  );
}

// --- edit an exercise's prescription (with day / phase scope) ----------------
export function editExerciseSheet(pid, dayId, entry, rerender) {
  const ex = EX[entry.item.ex];
  const sch = entry.sch;
  const day = getDay(pid, dayId);
  const phase = phaseOf(pid, day.week ?? day.deloadWeek ?? 1);   // prep and deload days have no week of their own
  const phaseIds = dayIdsForScope(pid, dayId, 'phase');

  const num = (label, value, min = 0) => {
    const input = h('input', { class: 'txt', type: 'number', inputmode: 'numeric', min, value: String(value), style: 'text-align:center' });
    return { el: h('div', { class: 'grow' }, h('div', { class: 'tiny faint center' }, label), input), input };
  };

  const fields = [];
  let setsF, repsF, wuF, wsF, secsF;
  if (sch.t === 'sr') {
    setsF = num('SETS', sch.sets, 1); repsF = num('REPS', sch.reps, 1);
    fields.push(setsF.el, repsF.el);
  } else if (sch.t === 'time') {
    setsF = num('SETS', sch.sets, 1); secsF = num('SECONDS', sch.secs, 1);
    fields.push(setsF.el, secsF.el);
  } else {
    wuF = num('WARM-UP SETS', sch.wu, 0); wsF = num('WORKING SETS', sch.ws, 0);
    fields.push(wuF.el, wsF.el);
  }
  const restF = num('REST (SEC)', entry.rest, 0);

  const build = () => {
    const patch = {};
    if (sch.t === 'sr') { patch.sets = +setsF.input.value || 1; patch.reps = +repsF.input.value || 1; }
    else if (sch.t === 'time') { patch.sets = +setsF.input.value || 1; patch.secs = +secsF.input.value || 1; }
    else { patch.wu = Math.max(0, +wuF.input.value || 0); patch.ws = Math.max(0, +wsF.input.value || 0); }
    patch.rest = Math.max(0, +restF.input.value || 0);
    return patch;
  };
  const save = (scope) => {
    const n = patchPlan(pid, dayId, entry.key, build(), scope);
    closeSheet();
    toast(scope === 'phase' ? `Applied to ${n} day${n > 1 ? 's' : ''} in ${phase?.name || 'this phase'}` : 'Saved for this day');
    rerender({ keepScroll: true });
  };

  // Mid-workout (today, or a day with a running session): save straight away,
  // this day only — no scope question, nothing else touched.
  const live = isLiveDay(pid, dayId);

  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:2px' }, `Edit — ${ex.name}`),
    h('div', { class: 'tiny faint', style: 'margin-bottom:10px' },
      `Program prescribes ${schemeLabel(sch)}${entry.rest ? ` · rest ${fmtSecs(entry.rest)}` : ''}`),
    h('div', { class: 'row', style: 'gap:8px' }, ...fields),
    h('div', { class: 'row', style: 'gap:8px;margin-top:10px' }, restF.el),
    live
      ? h('div', {},
          h('div', { class: 'tiny faint', style: 'margin:14px 0 10px' },
            'Today\u2019s session — this change applies to today only.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn grow', onclick: closeSheet }, 'Cancel'),
            h('button', { class: 'btn primary grow', onclick: () => save('day') }, 'Save'),
          ))
      : h('div', {},
          h('div', { class: 'section-title', style: 'margin-top:18px' }, 'Apply to'),
          h('button', { class: 'btn primary block', onclick: () => save('day') }, 'Just this day'),
          h('button', { class: 'btn block', style: 'margin-top:8px', onclick: () => save('phase') },
            `All of ${phase ? phase.name : 'this phase'} \u2014 ${phaseIds.length} day${phaseIds.length > 1 ? 's' : ''}`),
          h('div', { class: 'tiny faint', style: 'margin-top:8px' },
            'Phase scope changes the same day-slot in every week of this phase. Days you already completed are left untouched.'),
          h('button', { class: 'btn block', style: 'margin-top:12px', onclick: closeSheet }, 'Cancel'),
        ),
  );
}

// --- duration editor ---------------------------------------------------------
export function durationSheet(title, currentSecs, onSave, { hint } = {}) {
  const mIn = h('input', { class: 'txt', type: 'number', inputmode: 'numeric', min: 0, style: 'text-align:center' });
  const sIn = h('input', { class: 'txt', type: 'number', inputmode: 'numeric', min: 0, max: 59, style: 'text-align:center' });
  const setVal = (secs) => { mIn.value = Math.floor(secs / 60); sIn.value = secs % 60; };
  setVal(Math.max(0, Math.round(currentSecs)));
  const read = () => Math.max(0, (+mIn.value || 0) * 60 + (+sIn.value || 0));
  const presets = [10, 20, 30, 45, 60, 90, 120, 180];
  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:4px' }, title),
    hint ? h('div', { class: 'tiny faint', style: 'margin-bottom:8px' }, hint) : null,
    h('div', { class: 'row', style: 'margin:10px 0' },
      h('div', { class: 'grow' }, h('div', { class: 'tiny faint center' }, 'MIN'), mIn),
      h('div', { style: 'font-weight:800' }, ':'),
      h('div', { class: 'grow' }, h('div', { class: 'tiny faint center' }, 'SEC'), sIn),
    ),
    h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px' },
      ...presets.map((p) => h('button', { class: 'btn sm', onclick: () => setVal(p) }, fmtSecs(p)))),
    h('div', { class: 'row', style: 'margin-top:14px' },
      h('button', { class: 'btn grow', onclick: closeSheet }, 'Cancel'),
      h('button', { class: 'btn primary grow', onclick: () => { const v = read(); closeSheet(); onSave(v); } }, 'Save'),
    ),
  );
}

// --- ↔ switch an exercise (this day only) --------------------------------------
// Names you switched to before are one tap; or type a new one. A name that is
// almost one you used ("Leg Pres") asks first, so a typo doesn't start a
// separate history. onSave(name) — '' = back to the exercise itself.
export function switchSheet(exId, current, onSave) {
  const ex = EX[exId];
  const names = namesFor(exId);
  const cur = String(current || '').trim();
  const done = async (v) => {
    closeSheet();
    let val = String(v || '').trim().replace(/\s+/g, ' ');
    const near = val && similarName(exId, val);
    if (near && await ask(`“${val}” looks like “${near}”, which you used before. Use “${near}”?\n\n“Keep” saves “${val}” as a separate exercise.`, { ok: `Use “${near}”`, cancel: 'Keep' })) val = near;
    onSave(val);
  };
  const listId = `sw-${exId}`;
  const input = h('input', {
    class: 'txt', list: listId, autocomplete: 'off', enterkeyhint: 'done',
    placeholder: names.length ? 'Or type a new one' : 'e.g. Leg Press',
    value: cur && !names.some((n) => nameKey(n) === nameKey(cur)) ? cur : '',
    onkeydown: (e) => { if (e.key === 'Enter' && input.value.trim()) { e.preventDefault(); done(input.value); } },
  });
  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:4px' }, `↔ Switch ${ex.name}`),
    h('div', { class: 'tiny faint', style: 'margin-bottom:10px' },
      'Just for this day. Each switch keeps its own weights; next time the original is back.'),
    names.length ? h('div', { class: 'small dim', style: 'font-weight:700;margin-bottom:6px' }, 'Used before') : null,
    names.length ? h('div', { class: 'swlist' }, ...names.slice(0, 12).map((n) => h('button', {
      class: `btn block swpick${nameKey(n) === nameKey(cur) ? ' on' : ''}`,
      onclick: () => done(n),
    }, nameKey(n) === nameKey(cur) ? `✓ ${n}` : n))) : null,
    input, h('datalist', { id: listId }, ...names.map((n) => h('option', { value: n }))),
    h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', { class: 'btn grow', onclick: closeSheet }, 'Cancel'),
      cur ? h('button', { class: 'btn grow', onclick: () => done('') }, `Back to original`) : null,
      h('button', { class: 'btn primary grow', onclick: () => { if (input.value.trim()) done(input.value); else toast('Pick a name or type one'); } }, 'Save'),
    ),
  );
  // nothing to pick yet: straight to typing
  if (!names.length) setTimeout(() => input.focus(), 250);
}

// --- one-line text -----------------------------------------------------------
export function textSheet(title, current, onSave, { placeholder, hint } = {}) {
  const input = h('input', { class: 'txt', placeholder: placeholder || '', value: current || '' });
  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:4px' }, title),
    hint ? h('div', { class: 'tiny faint', style: 'margin-bottom:8px' }, hint) : null,
    input,
    h('div', { class: 'row', style: 'margin-top:14px' },
      h('button', { class: 'btn grow', onclick: closeSheet }, 'Cancel'),
      current ? h('button', { class: 'btn grow', onclick: () => { closeSheet(); onSave(''); } }, 'Clear') : null,
      h('button', { class: 'btn primary grow', onclick: () => { const v = input.value; closeSheet(); onSave(v); } }, 'Save'),
    ),
  );
  setTimeout(() => input.focus(), 250);
}

// --- where am I --------------------------------------------------------------
export function whereAmISheet(pid, onDone) {
  const roll = store.setupOf(pid).rolloverHour ?? 4;
  const eff = new Date(Date.now() - roll * 3600 * 1000);
  const effNoon = new Date(eff.getFullYear(), eff.getMonth(), eff.getDate(), 12);
  const progDay = progOfWeekday(effNoon.getDay(), pid);
  const program = getProgram(pid);
  const cur = currentWeek(pid);

  const weekSel = h('select', { class: 'sel' },
    ...Array.from({ length: program.weeks }, (_, i) =>
      h('option', { value: i + 1, selected: i + 1 === cur }, `Week ${i + 1}`)));
  const seedTgl = h('input', { type: 'checkbox' });

  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:4px' }, '📍 Where are you now?'),
    h('div', { class: 'small dim', style: 'margin-bottom:12px' },
      `Today is ${WEEKDAY_NAMES[effNoon.getDay()]} → Day ${progDay} of whichever week you pick (from your weekday mapping). Only the week can be wrong — fix it here.`),
    weekSel,
    h('label', { class: 'row', style: 'margin-top:12px;gap:10px' },
      h('span', { class: 'switch' }, seedTgl, h('span', { class: 'knob' })),
      h('span', { class: 'small' }, 'Mark everything before today as done'),
    ),
    h('div', { class: 'row', style: 'margin-top:14px' },
      h('button', { class: 'btn grow', onclick: closeSheet }, 'Cancel'),
      h('button', {
        class: 'btn primary grow',
        onclick: () => {
          // the chosen week may be arranged differently from the usual week
          const wm = mapForWeek(+weekSel.value, pid);
          const slot = [1, 2, 3, 4, 5, 6, 7].find((d) => wm[d] === effNoon.getDay()) || progDay;
          const anchorDay = setWhereAmI(pid, +weekSel.value, slot, effNoon);
          if (seedTgl.checked) seedBefore(pid, idToIndex(anchorDay, pid));
          closeSheet();
          toast(`You're on Week ${weekSel.value} · ${WEEKDAY_NAMES[effNoon.getDay()]}`);
          onDone?.();
        },
      }, 'Save'),
    ),
  );
}

// --- one-off day swap --------------------------------------------------------
export function daySwapSheet(pid, week, onDone) {
  const daySel = (def) => h('select', { class: 'sel' },
    ...Array.from({ length: 7 }, (_, i) =>
      h('option', { value: i + 1, selected: i + 1 === def }, `Day ${i + 1} — ${weekdayName(i + 1, week, pid)}`)));
  const aSel = daySel(3), bSel = daySel(4);
  const existing = weekSwaps(week, pid);

  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:4px' }, `⇄ Swap days — Week ${week} only`),
    h('div', { class: 'small dim', style: 'margin-bottom:12px' },
      'Trade two days for this week (e.g. Friday ↔ Saturday). Your standing weekly schedule is untouched.'),
    existing.length ? h('div', { style: 'margin-bottom:10px' },
      ...existing.map((pair, idx) => h('div', { class: 'row', style: 'padding:4px 0' },
        h('div', { class: 'small grow' }, `Day ${pair[0]} ⇄ Day ${pair[1]}`),
        h('button', {
          class: 'btn sm danger',
          onclick: () => {
            store.update((st) => {
              const ws = st.programs[pid].setup.weekSwaps;
              ws[week] = (ws[week] || []).filter((_, i) => i !== idx);
              if (!ws[week].length) delete ws[week];
            });
            closeSheet(); onDone?.();
          },
        }, '✕ remove'),
      ))) : null,
    h('div', { class: 'row' }, aSel, h('div', { style: 'font-weight:800' }, '⇄'), bSel),
    h('div', { class: 'row', style: 'margin-top:14px' },
      h('button', { class: 'btn grow', onclick: closeSheet }, 'Cancel'),
      h('button', {
        class: 'btn primary grow',
        onclick: () => {
          const a = +aSel.value, b = +bSel.value;
          if (a === b) { toast('Pick two different days'); return; }
          store.update((st) => {
            const setup = st.programs[pid].setup;
            setup.weekSwaps = setup.weekSwaps || {};
            (setup.weekSwaps[week] = setup.weekSwaps[week] || []).push([a, b]);
          });
          closeSheet(); toast(`Week ${week}: Day ${a} ⇄ Day ${b}`); onDone?.();
        },
      }, 'Swap'),
    ),
  );
}

// --- day note ----------------------------------------------------------------
export function noteSheet(pid, dayId, onSaved) {
  const rec = store.day(dayId, pid);
  const ta = h('textarea', { class: 'note', placeholder: 'How did it go? Pain, PRs, energy…' });
  ta.value = rec?.note || '';
  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:10px' }, 'Day note'),
    ta,
    h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', { class: 'btn grow', onclick: closeSheet }, 'Cancel'),
      h('button', {
        class: 'btn primary grow',
        onclick: () => { setNote(pid, dayId, ta.value.trim()); closeSheet(); toast('Note saved'); onSaved?.(); },
      }, 'Save'),
    ),
  );
  setTimeout(() => ta.focus(), 250);
}

// --- pain 0–10 -----------------------------------------------------------------
// One row per area: tap a number, tap it again to clear. Saved on tap.
export function painRows(pid, dayId, onChange) {
  const wrap = h('div', { class: 'painrows' });
  const draw = () => {
    const pain = store.day(dayId, pid)?.pain || {};
    wrap.replaceChildren(...PAIN_AREAS.map(([k, label]) => h('div', { class: 'painrow' },
      h('div', { class: 'small', style: 'font-weight:700;margin-bottom:5px' }, label,
        h('span', { class: 'tiny faint', style: 'font-weight:500;margin-left:6px' }, pain[k] == null ? 'not rated' : `${pain[k]}/10`)),
      h('div', { class: 'painbtns', role: 'group', 'aria-label': `${label} pain, 0 to 10` },
        ...Array.from({ length: 11 }, (_, v) => h('button', {
          class: `${pain[k] === v ? 'on' : ''} ${v >= 6 ? 'hi' : v >= 3 ? 'mid' : ''}`,
          'aria-pressed': pain[k] === v ? 'true' : 'false',
          onclick: () => { setPain(pid, dayId, k, pain[k] === v ? null : v); draw(); onChange?.(); },
        }, String(v)))))));
  };
  draw();
  return wrap;
}
export function painSheet(pid, dayId, onSaved) {
  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:2px' }, '🩹 Pain today'),
    h('div', { class: 'tiny faint', style: 'margin-bottom:12px' },
      '0 = none · 10 = worst. Rate during or right after the session; update it the next morning if it changed.'),
    painRows(pid, dayId),
    h('button', { class: 'btn primary block', style: 'margin-top:14px', onclick: () => { closeSheet(); onSaved?.(); } }, 'Done'),
  );
}

// --- skip a whole day --------------------------------------------------------
export function skipSheet(pid, dayId, onDone) {
  const reasons = ['Sick', 'Travel', 'Too fatigued', 'No time', 'Pain / injury', 'Other'];
  let chosen = null;
  const btns = reasons.map((r) => h('button', {
    class: 'btn sm',
    onclick: (e) => { chosen = r; btns.forEach((b) => b.classList.remove('primary')); e.currentTarget.classList.add('primary'); },
  }, r));
  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:4px' }, 'Skip this day?'),
    h('div', { class: 'small dim', style: 'margin-bottom:12px' },
      'A skipped day closes out (the week can still close) but counts against adherence. To skip a single exercise instead, use “Organize day”.'),
    h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px' }, btns),
    h('div', { class: 'row', style: 'margin-top:16px' },
      h('button', { class: 'btn grow', onclick: closeSheet }, 'Cancel'),
      h('button', {
        class: 'btn danger grow',
        onclick: () => { markDay(pid, dayId, 'skipped', { reason: chosen || '' }); closeSheet(); onDone?.(); },
      }, 'Skip day'),
    ),
  );
}

// --- session summary ---------------------------------------------------------
export function summarySheet({ pid, dayId, elapsed, setsDone, prs }, onClose) {
  const day = getDay(pid, dayId);
  const contacts = Math.round(jumpContactsForDay(pid, dayId));
  openSheet(
    h('div', { class: 'center', style: 'padding:8px 0 4px' },
      h('div', { class: 'confetti-pop', style: 'font-size:52px' }, '🏐'),
      h('div', { class: 'h1', style: 'margin-top:6px' }, 'Session complete'),
      h('div', { class: 'dim small' }, `${dayLabel(pid, dayId)} — ${day.title}`),
    ),
    h('div', { class: 'statgrid', style: 'margin-top:14px' },
      h('div', { class: 'stat' }, h('div', { class: 'v' }, fmtMs(elapsed)), h('div', { class: 'k' }, 'Duration')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, String(setsDone)), h('div', { class: 'k' }, 'Sets done')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, String(prs.length)), h('div', { class: 'k' }, 'PRs')),
      contacts ? h('div', { class: 'stat' },
        h('div', { class: 'v' }, String(contacts)), h('div', { class: 'k' }, 'Jump contacts')) : null,
    ),
    prs.length ? h('div', { class: 'card', style: 'border-color:var(--accent-soft)' },
      h('div', { class: 'small', style: 'font-weight:800;color:var(--accent);margin-bottom:4px' }, '🎉 New bests'),
      ...prs.map((p) => h('div', { class: 'small dim' },
        `${p.name}: `, h('b', {}, `${p.weight} ${p.unit || 'kg'}`), p.prev != null ? ` (was ${p.prev} ${p.unit || 'kg'})` : ' (first log)')),
    ) : null,
    h('div', { class: 'card' },
      h('div', { class: 'small', style: 'font-weight:800;margin-bottom:2px' }, '🩹 Any pain? (0–10)'),
      h('div', { class: 'tiny faint', style: 'margin-bottom:10px' }, 'Skip the ones that felt fine. Your program rules use these.'),
      painRows(pid, dayId)),
    h('button', { class: 'btn block', style: 'margin-top:6px', onclick: () => { closeSheet(); noteSheet(pid, dayId, onClose); } }, '✍️ Add a note'),
    h('button', { class: 'btn primary block', style: 'margin-top:8px', onclick: () => { closeSheet(); onClose?.(); } }, 'Done'),
  );
}

// --- program notes & nutrition -----------------------------------------------
export function programNotesSheet(pid) {
  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:10px' }, 'Nutrition — daily targets'),
    h('div', { class: 'card' },
      ...nutritionFor(pid).map(([k, v]) => h('div', { class: 'row', style: 'padding:5px 0' },
        h('div', { class: 'grow small', style: 'font-weight:700' }, k),
        h('div', { class: 'small dim' }, v)))),
    h('div', { class: 'h2', style: 'margin:14px 0 10px' }, 'Program notes'),
    ...notesFor(pid).map((n) => h('div', { class: 'card small dim', style: 'padding:10px 12px' }, n)),
  );
}

// --- this week at a glance ---------------------------------------------------
// The seven days of the slot you are in — the program week, or the inserted
// deload block if one is running. Each line is the session itself; tap to open.
export function weekOverviewSheet(pid, rerender) {
  const slot = todaySlot(pid);
  const block = slot.deload?.block || null;
  const week = block ? block.week : currentWeek(pid);
  const todayIdNow = todayId(undefined, pid);

  const prep = slot.prep?.n || 0;
  const ids = [];
  if (prep) ids.push(...prepWeekIds(prep, pid));
  else if (block) for (let d = 1; d <= 7; d++) ids.push(deloadDayId(block.id, d));
  else ids.push(...weekIdsInOrder(week, pid));

  const rows = ids.map((id, i) => {
    const day = getDay(pid, id);
    if (!day) return null;
    const d = i + 1;
    const p = dayProgress(pid, id);
    const isToday = id === todayIdNow;
    const date = dateForId(id, pid);
    const cardio = day.sections.some((sec) => sec.tag === 'cardio');
    const summary = cardio && !/cardio/i.test(day.title) ? `${day.title} · Cardio` : day.title;

    let statEl;
    if (p.status === 'done') statEl = h('div', { class: 'dstat done' }, '✓');
    else if (p.status === 'skipped') statEl = h('div', { class: 'dstat skip' }, '✗');
    else if (p.pct > 0) statEl = h('div', { class: 'dstat part' }, `${Math.round(p.pct * 100)}`);
    else statEl = h('div', { class: 'dstat' }, String(d));

    return h('button', {
      class: `daycard${isToday ? ' today' : ''}${p.status === 'done' ? ' done' : ''}`,
      onclick: () => { closeSheet(); location.hash = `#/day/${pid}/${id}`; rerender?.(); },
    },
      statEl,
      h('div', { class: 'grow' },
        h('div', { style: 'font-weight:700;font-size:15px' },
          `${date ? WEEKDAY_NAMES[date.getDay()] : weekdayName(day.d, block ? null : week, pid)}`,
          isToday ? h('span', { class: 'chip accent', style: 'margin-left:7px' }, 'today') : null,
          block && day.light ? h('span', { class: 'chip deload-chip', style: 'margin-left:7px' }, 'deload') : null),
        h('div', { class: 'small dim' }, summary),
        date ? h('div', { class: 'tiny faint' }, fmtDate(date)) : null),
      h('div', { class: 'faint' }, '›'),
    );
  }).filter(Boolean);

  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:2px' },
      prep ? `🌱 Prep week ${prep} of ${prepWeeks(pid)}` : block ? (block.repeat ? `🔁 Week ${block.week} again` : 'Deload week') : `Week ${week}`),
    h('div', { class: 'tiny faint', style: 'margin-bottom:12px' },
      prep ? 'Week 1 starts after the prep weeks' : block ? (block.repeat ? `Then Week ${block.week + 1}` : `Then Week ${block.week} starts again from Day 1`) : getProgram(pid).name),
    ...rows,
    block || prep ? null : h('button', {
      class: 'btn block', style: 'margin-top:6px',
      onclick: () => organizeWeekSheet(pid, week, rerender),
    }, '🗓 Organize this week'),
  );
}

// --- start Week N here ---------------------------------------------------------
// Pick the session that opens the week and the date it falls on. The week keeps
// its order, rotated so that session comes first; from this week on, your week
// starts on that weekday.
export function startWeekSheet(pid, week, rerender) {
  if (!startWeekChoices(pid).includes(week)) { toast('Only this week or next week can be started here'); return; }
  const ids = weekIdsInOrder(week, pid);
  const today = realToday(pid);
  const plus = (n) => toISO(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n, 12));
  const sessionSel = h('select', { class: 'sel' },
    ...ids.map((id) => {
      const d = getDay(pid, id);
      return h('option', { value: /d(\d)$/.exec(id)[1] }, d.title);
    }));
  // default: the first training session of the week as it stands
  const firstTraining = ids.find((id) => getDay(pid, id)?.kind !== 'off');
  if (firstTraining) sessionSel.value = /d(\d)$/.exec(firstTraining)[1];
  const dateIn = h('input', { type: 'date', class: 'txt', value: plus(0) });
  const preview = h('div', { class: 'tiny faint', style: 'margin-top:10px;line-height:1.5' });
  const refresh = () => {
    const [y, m, d] = (dateIn.value || plus(0)).split('-').map(Number);
    const start = new Date(y, m - 1, d, 12);
    const order = ids.map((id) => +/d(\d)$/.exec(id)[1]);
    const at = order.indexOf(+sessionSel.value);
    const rot = order.slice(at).concat(order.slice(0, at));
    preview.innerHTML = rot.map((sl, i) => {
      const dt = new Date(start.getTime() + i * 86400000);
      return `${WEEKDAY_NAMES[dt.getDay()].slice(0, 3)} ${dt.getDate()} — ${getDay(pid, `w${week}d${sl}`).title}`;
    }).join('<br>');
  };
  sessionSel.addEventListener('change', refresh);
  dateIn.addEventListener('change', refresh);
  refresh();
  const quick = (label, n) => h('button', { class: 'btn sm grow', onclick: () => { dateIn.value = plus(n); refresh(); } }, label);

  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:2px' }, `▶ Start Week ${week} here`),
    h('div', { class: 'small dim', style: 'margin-bottom:12px' },
      'Choose the session that opens the week and the day it falls on. The rest of the week keeps its order, '
      + 'and every week after starts on that weekday. Everything you logged stays.'),
    h('div', { class: 'small', style: 'font-weight:700;margin-bottom:6px' }, 'First session'),
    sessionSel,
    h('div', { class: 'small', style: 'font-weight:700;margin:12px 0 6px' }, 'On'),
    h('div', { class: 'row', style: 'gap:8px;margin-bottom:8px' }, quick('Today', 0), quick('Tomorrow', 1)),
    dateIn,
    preview,
    h('button', {
      class: 'btn primary block', style: 'margin-top:14px',
      onclick: () => {
        if (!dateIn.value) { toast('Pick a date'); return; }
        const ok = startWeekHere(pid, week, +sessionSel.value, dateIn.value);
        closeSheet();
        toast(ok ? `Week ${week} starts ${fmtDate(new Date(`${dateIn.value}T12:00:00`))}` : 'Could not move the week');
        rerender?.();
      },
    }, `Start Week ${week} here`),
    h('button', { class: 'btn block', style: 'margin-top:8px', onclick: closeSheet }, 'Cancel'),
  );
}

// --- repeat a week ---------------------------------------------------------------
export function repeatWeekSheet(pid, week, rerender) {
  const plan = repeatPlanForWeek(pid, week);
  if (!plan) { toast('This week cannot be repeated right now'); return; }
  const n = getProgram(pid).weeks;
  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:2px' }, `🔁 Repeat Week ${week}`),
    h('div', { class: 'small dim', style: 'margin-bottom:12px' },
      plan.when === 'now'
        ? `A fresh copy of Week ${week} runs this week, at full volume.`
        : `A fresh copy of Week ${week} runs right after it ends, at full volume.`),
    h('div', { class: 'card', style: 'padding:12px' },
      h('div', { class: 'small' }, `Week ${week} keeps everything you logged. The copy has its own days, so you log it fresh and the app shows last time’s weights as usual.`),
      week < n ? h('div', { class: 'small', style: 'margin-top:8px' },
        `Week ${week + 1} and everything after it moves a week later. Nothing is renumbered or skipped.`) : null),
    h('button', {
      class: 'btn primary block', style: 'margin-top:12px',
      onclick: () => {
        const b = insertRepeat(pid, week);
        closeSheet();
        if (!b) { toast('Could not repeat the week'); return; }
        toast(`Week ${week} will repeat`);
        rerender?.();
      },
    }, `Repeat Week ${week}`),
    h('button', { class: 'btn block', style: 'margin-top:8px', onclick: closeSheet }, 'Cancel'),
  );
}

// --- insert a deload week ----------------------------------------------------
export function deloadSheet(pid, rerender) {
  const choices = deloadStartChoices(pid);
  // deloads already planned (not repeats) that haven't finished yet
  const planned = deloadBlocks(pid).filter((b) => !b.repeat)
    .filter((b) => !isDayPast(pid, deloadDayId(b.id, 7)));
  if (!choices.length && !planned.length) { toast('No week left to deload'); return; }

  const label = (i) => {
    const id = indexToId(i, pid);
    const d = dateForIndex(i, pid);
    const isToday = d && toISO(d) === toISO(realToday(pid));
    return `${isToday ? 'Today · ' : ''}${d ? fmtDate(d) : ''} — ${dayLabel(pid, id).replace(/^Week \d+ · /, `W${Math.floor(i / 7) + 1} · `)}`;
  };
  const sel = h('select', { class: 'sel', style: 'margin-top:6px' },
    ...choices.slice(0, 63).map((i) => h('option', { value: String(i) }, label(i))));
  const info = h('div');
  const btn = h('button', { class: 'btn primary block', style: 'margin-top:12px' });
  const render = () => {
    const plan = deloadPlanFor(pid, undefined, +sel.value);
    if (!plan) { info.replaceChildren(); btn.disabled = true; return; }
    btn.disabled = false;
    const first = dateForIndex(plan.start, pid);
    const moved = [];
    for (let d = 1; d < plan.d0; d++) if (store.day(indexToId(plan.at + d - 1, pid), pid)) moved.push(d);
    info.replaceChildren(
      h('div', { class: 'small', style: 'margin-top:10px' },
        `${plan.deloadDays} deload day${plan.deloadDays > 1 ? 's' : ''}, to the end of Week ${plan.week}. `
        + 'Every exercise drops to one set, weights around 60% of your last. Cardio carries on as normal.'),
      h('div', { class: 'small', style: 'margin-top:8px' },
        `Then Week ${plan.week} starts again from Day 1 at full volume — nothing is skipped or renumbered, `
        + 'and every later day moves a week later.'),
      plan.d0 > 1 ? h('div', { class: 'tiny faint', style: 'margin-top:8px' },
        `Days 1–${plan.d0 - 1} of Week ${plan.week} stay full sessions inside the deload week`
        + (moved.length ? ', with everything you logged on them.' : '.')) : null,
      first ? h('div', { class: 'tiny faint', style: 'margin-top:8px' },
        `Week ${plan.week} Day ${plan.d0} moves from ${fmtDate(first)} to ${fmtDate(new Date(first.getTime() + 7 * 86400000))}.`) : null,
    );
    btn.textContent = first && toISO(first) === toISO(realToday(pid)) ? 'Start the deload today' : `Plan it for ${first ? fmtDate(first) : 'that day'}`;
  };
  sel.addEventListener('change', render);
  btn.addEventListener('click', () => {
    const b = insertDeload(pid, undefined, +sel.value);
    closeSheet();
    if (!b) { toast('Could not insert a deload'); return; }
    toast(+sel.value === choices[0] ? 'Deload week inserted' : 'Deload planned');
    location.hash = '#/today';
    rerender?.();
  });
  if (choices.length) render();

  openSheet(
    h('div', { class: 'h2', style: 'margin-bottom:2px' }, '🌙 Insert a deload week'),
    choices.length ? h('div', { class: 'card', style: 'padding:12px' },
      h('div', { class: 'small', style: 'font-weight:700' }, 'Start on'),
      sel, info) : null,
    choices.length ? btn : null,
    planned.length ? h('div', { class: 'card', style: 'padding:12px;margin-top:12px' },
      h('div', { class: 'small', style: 'font-weight:700;margin-bottom:6px' }, 'Planned deloads'),
      ...planned.map((b) => {
        const d = dateForId(deloadDayId(b.id, b.d0), pid);
        return h('div', { class: 'row', style: 'gap:8px;margin-top:6px' },
          h('div', { class: 'grow small' }, `Week ${b.week} · from ${d ? fmtDate(d) : '—'}`),
          h('button', {
            class: 'btn sm',
            onclick: async () => {
              if (!await ask('Remove this deload? Every later day moves a week earlier. Anything you logged on it stays in your history.', { ok: 'Remove', danger: true })) return;
              removeDeload(pid, b.id);
              closeSheet(); toast('Deload removed'); rerender?.();
            },
          }, '✕ Remove'));
      })) : null,
    h('button', { class: 'btn block', style: 'margin-top:8px', onclick: closeSheet }, 'Cancel'),
  );
}

// --- finished the program ----------------------------------------------------
// Shown once when the last day closes, and reachable any time from Progress.
export function programReportSheet(pid, { celebrate = false } = {}) {
  const r = buildProgramReport(pid);
  const sm = r.summary;
  const stat = (v, k) => h('div', { class: 'stat' },
    h('div', { class: 'v' }, String(v)), h('div', { class: 'k' }, k));

  const top = celebrate
    ? h('div', { class: 'center', style: 'padding:8px 0 4px' },
        h('div', { class: 'confetti-pop', style: 'font-size:56px' }, '🏆'),
        h('div', { class: 'h1', style: 'margin-top:6px' }, 'Program complete'),
        h('div', { class: 'dim small' },
          `${r.program.name} — all ${r.program.weeks} weeks done. That is the whole thing, start to finish.`))
    : h('div', { style: 'padding:2px 0 4px' },
        h('div', { class: 'h2' }, `${r.program.name} — your numbers`),
        h('div', { class: 'tiny faint', style: 'margin-top:2px' },
          `${r.schedule.startDate || '—'} → ${r.schedule.endDate || '—'}`));

  const bests = r.personalBests.slice(0, 5);
  const biggest = r.exercises.filter((e) => e.gainKg > 0).sort((a, b) => b.gainKg - a.gainKg).slice(0, 3);

  openSheet(
    top,
    h('div', { class: 'statgrid', style: 'margin-top:14px' },
      stat(`${sm.daysDone}/${sm.daysTotal}`, 'Days done'),
      stat(`${sm.adherencePct}%`, 'Adherence'),
      stat(sm.setsDone, 'Sets'),
      stat(`${Math.round(sm.volumeKg / 1000)}t`, 'Volume lifted'),
      stat(`${sm.gymTimeHours}h`, 'Gym time'),
      stat(sm.jumpContacts, 'Jump contacts'),
    ),
    biggest.length ? h('div', { class: 'card', style: 'border-color:var(--accent-soft)' },
      h('div', { class: 'small', style: 'font-weight:800;color:var(--accent);margin-bottom:4px' }, '📈 Biggest jumps'),
      ...biggest.map((e) => h('div', { class: 'small dim' },
        `${e.name}: `, h('b', {}, `${e.firstWeightKg} → ${e.lastWeightKg} kg`), ` (+${e.gainKg})`)),
    ) : null,
    bests.length ? h('div', { class: 'card' },
      h('div', { class: 'small', style: 'font-weight:800;margin-bottom:4px' }, '🏋️ Heaviest lifts'),
      ...bests.map((b) => h('div', { class: 'small dim' }, `${b.name}: `, h('b', {}, `${b.weightKg} kg`))),
    ) : null,
    h('button', {
      class: 'btn primary block', style: 'margin-top:12px',
      onclick: () => {
        try { downloadReport(pid); toast('Exported'); }
        catch { toast('Could not save the file'); }
      },
    }, '⬇ Export everything as JSON'),
    h('div', { class: 'tiny faint', style: 'margin-top:6px;text-align:center' },
      'Summary plus every logged set, note and check-in — readable anywhere, and importable back into the app.'),
    h('button', { class: 'btn block', style: 'margin-top:10px', onclick: closeSheet }, 'Close'),
  );
}

export const maybeCelebrateProgram = (pid, rerender) => {
  if (!programComplete(pid)) return false;
  const done = store.get().settings.celebrated || {};
  if (done[pid]) return false;
  store.update((s) => { s.settings.celebrated = { ...(s.settings.celebrated || {}), [pid]: Date.now() }; });
  programReportSheet(pid, { celebrate: true });
  rerender?.();
  return true;
};

// --- organize a week ------------------------------------------------------------
// Your seven days in order. Tap one day, then another, to swap their sessions.
// Days already gone and days with logged work are locked, so organizing never
// rewrites what happened. Save asks: this week only, or every week from now?
// Same-kind hard sessions on back-to-back days can't be saved.
const HARD_KINDS = new Set(['upper', 'strength', 'plyo', 'lower']);
const KIND_LABEL = { upper: 'Upper', lower: 'Lower', strength: 'Strength', plyo: 'Plyo', rest: 'Rest + cardio', off: 'Rest' };

const logged = (rec) => !!rec && !rec.auto && (rec.status === 'done' || rec.status === 'skipped'
  || Object.values(rec.ex || {}).some((x) => (x.sets || []).some((v) => v?.done)));

export function organizeWeekSheet(pid, week, onDone) {
  const wk = getWeek(pid, week);
  if (!wk) return;
  const ws = weekStartWd(pid);
  const orderOf = (map) => Array.from({ length: 7 }, (_, p) => {
    for (let d = 1; d <= 7; d++) if ((map[d] - ws + 7) % 7 === p) return d;
    return p + 1;
  });
  const start = orderOf(mapForWeek(week, pid));
  const order = start.slice();
  const today = toISO(realToday(pid));
  const dates = Array.from({ length: 7 }, (_, p) => dateForIndex((week - 1) * 7 + p, pid));
  const locked = start.map((slot, p) => (dates[p] && toISO(dates[p]) < today)
    || logged(store.day(`w${week}d${slot}`, pid)));
  const dayOf = (slot) => wk.days[slot - 1];
  const toMap = (o) => { const m = {}; o.forEach((slot, p) => { m[slot] = (ws + p) % 7; }); return m; };
  let sel = null, asking = false;

  const clashes = () => {
    const out = [];
    for (let p = 0; p < 6; p++) {
      const a = dayOf(order[p]).kind, b = dayOf(order[p + 1]).kind;
      if (a === b && HARD_KINDS.has(a)) out.push([p, p + 1, a]);
    }
    return out;
  };
  const body = h('div');
  const draw = () => {
    const bad = clashes();
    const changed = order.some((x, p) => x !== start[p]);
    const rows = order.map((slot, p) => {
      const d = dayOf(slot);
      const clash = bad.some(([a, b]) => a === p || b === p);
      return h('button', {
        class: `orgday${sel === p ? ' sel' : ''}${locked[p] ? ' locked' : ''}${clash ? ' clash' : ''}`,
        'data-pos': String(p),
        disabled: locked[p] || asking,
        onclick: () => {
          if (sel === null) sel = p;
          else if (sel === p) sel = null;
          else { const t = order[sel]; order[sel] = order[p]; order[p] = t; sel = null; }
          draw();
        },
      },
        h('div', { class: 'orgwd' },
          h('b', {}, WEEKDAY_NAMES[(ws + p) % 7].slice(0, 3)),
          h('span', {}, dates[p] ? String(dates[p].getDate()) : '')),
        h('div', { class: 'grow' },
          h('div', { class: 'small', style: 'font-weight:700' }, d.title),
          h('div', { class: 'tiny faint' }, KIND_LABEL[d.kind] || d.kind)),
        locked[p] ? h('span', { 'aria-label': 'locked' }, '🔒') : sel === p ? h('span', { class: 'chip accent' }, 'move') : null,
      );
    });
    const warn = bad.map(([a, b, k]) => h('div', { class: 'tiny', style: 'color:var(--warn);margin-top:6px' },
      `⚠️ ${WEEKDAY_NAMES[(ws + a) % 7].slice(0, 3)} and ${WEEKDAY_NAMES[(ws + b) % 7].slice(0, 3)}: two ${(KIND_LABEL[k] || k).toLowerCase()} days in a row — the program spaces these apart.`));
    const save = (scope) => {
      saveWeekArrangement(pid, week, toMap(order), scope);
      closeSheet();
      toast(scope === 'week' ? `Saved for Week ${week} only` : `Saved — every week from Week ${week}`);
      onDone?.();
    };
    body.replaceChildren(...[
      h('div', { class: 'h2', style: 'margin-bottom:2px' }, `🗓 Organize Week ${week}`),
      h('div', { class: 'tiny faint', style: 'margin-bottom:10px' },
        sel === null ? 'Hold a day and drag it onto another to swap them — or tap one, then the other. 🔒 = done or already gone.'
          : `Now tap the day to swap ${dayOf(order[sel]).title.split(/ [→+—]/)[0]} with.`),
      ...rows,
      ...warn,
      asking
        ? h('div', { class: 'card', style: 'margin-top:12px' },
            h('div', { class: 'small', style: 'font-weight:700;margin-bottom:8px' }, 'Use this arrangement for…'),
            h('div', { class: 'row', style: 'gap:8px' },
              h('button', { class: 'btn grow', onclick: () => save('week') }, `Week ${week} only`),
              h('button', { class: 'btn primary grow', onclick: () => save('every') }, 'Every week from now')),
            h('button', { class: 'btn sm block', style: 'margin-top:8px', onclick: () => { asking = false; draw(); } }, 'Back'))
        : h('div', { class: 'row', style: 'gap:8px;margin-top:14px;flex-wrap:wrap' },
            isCustomWeek(week, pid) ? h('button', {
              class: 'btn sm grow',
              onclick: () => { clearWeekArrangement(pid, week); closeSheet(); toast(`Week ${week} back to your usual week`); onDone?.(); },
            }, '↺ Usual week') : null,
            h('button', { class: 'btn grow', onclick: closeSheet }, 'Cancel'),
            h('button', {
              class: 'btn primary grow', disabled: !changed || bad.length > 0,
              onclick: () => { asking = true; sel = null; draw(); },
            }, 'Save')),
      bad.length ? h('div', { class: 'tiny faint', style: 'margin-top:6px' }, 'Fix the days marked above to save.') : null,
    ].filter(Boolean));
  };
  draw();
  const sheet = openSheet(body);

  // hold a day, drag it onto another, let go: the two swap
  makeSwappable(body, {
    scroller: sheet,
    enabled: () => !asking,
    onSwap: (from, to) => { const t = order[from]; order[from] = order[to]; order[to] = t; sel = null; draw(); },
  });
}
