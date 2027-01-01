// ============================================================================
// progress.js — dashboard for the ACTIVE program: headline stats, this-week
// vs last-week, phase timeline, full heatmap, charts, fatigue check-in, notes.
// ============================================================================
import { h, svgRing } from '../util.js';
import {
  EX, getDay, getProgram, totalDays, totalWeeks, dayExercises,
} from '../program.js';
import * as store from '../state.js';
import { dayProgress, weekProgress, historyFor, plannedDay, NAMED, namesFor, altLabel, painLog, painMax, PAIN_AREAS } from '../completion.js';
import { todayIndex, elapsedIndex, indexToId, dateForId, loggedDateFor, fmtDate, weekdayName, currentWeek, weekdayOfPos, WEEKDAY_NAMES, prepWeeks, prepWeekIds, todayId, dayLabel } from '../schedule.js';
import { fmtMs } from '../timers.js';
import { boxDir } from '../fields.js';
import { lineChart, barChart } from '../charts.js';
import { jumpVolumeByWeek, spikeCheck, freestyleBlocks, FREESTYLE } from '../analytics.js';
import { historySheet, programReportSheet } from './sheets.js';
import { vbWeeklyTotals, VB_ROWS } from '../volleyball.js';

export function renderProgress(rerender) {
  const pid = store.activePid();
  const program = getProgram(pid);
  const s = store.get();
  const nDays = totalDays(pid);
  // During an inserted deload nothing new has come due, so adherence and the
  // streak measure up to the day before the week being replayed.
  const tIdx = elapsedIndex(pid);
  const curWeek = currentWeek(pid);

  // ---- one pass over the program's days ----------------------------------
  let doneDays = 0, skippedDays = 0, cardioDone = 0, cardioTotal = 0, weeksDone = 0;
  const statuses = [];
  for (let i = 0; i < nDays; i++) {
    const id = indexToId(i, pid);
    const p = dayProgress(pid, id);
    const rec = store.day(id, pid);
    statuses.push({ i, id, p, rec });
    if (p.status === 'done') doneDays++;
    if (p.status === 'skipped') skippedDays++;
    // a day expects cardio when its session has a cardio block — read off the
    // day itself, since with your own arrangement any session can sit anywhere
    // (Re:Zero v2 dropped cardio; its older logged days still carry it)
    if (getDay(pid, id)?.sections.some((x) => x.tag === 'cardio') && i <= tIdx) {
      cardioTotal++;
      if (rec?.auto || (rec && cardioTicked(pid, id, rec))) cardioDone++;
    }
  }
  for (let w = 1; w <= totalWeeks(pid); w++) if (weekProgress(pid, w).complete) weeksDone++;
  const overallPct = doneDays / nDays;

  let streak = 0;
  for (let i = Math.min(tIdx, nDays - 1); i >= 0; i--) {
    const p = statuses[i].p;
    if (p.status === 'done') streak++;
    else if (p.status === 'skipped') continue;
    else if (i === tIdx) continue;
    else break;
  }
  const elapsed = statuses.filter((x) => x.i <= tIdx);
  const closedElapsed = elapsed.filter((x) => x.p.status === 'done').length;
  const adherence = elapsed.length ? Math.round((closedElapsed / elapsed.length) * 100) : 0;

  const container = h('div',
    h('div', { class: 'row', style: 'margin-bottom:10px' },
      h('div', { class: 'h1 grow' }, 'Progress'),
      h('a', { class: 'chip', href: `#/program/${pid}` }, program.name),
    ));

  container.append(h('div', { class: 'hero' },
    h('div', { class: 'ring-mini', style: 'width:74px;height:74px' },
      h('span', { html: svgRing(overallPct, 74, 7, 'var(--good)') }),
      h('span', { class: 'v', style: 'font-size:15px' }, `${Math.round(overallPct * 100)}%`)),
    h('div', { class: 'grow' },
      h('div', { class: 'bignum' }, `Week ${curWeek}`,
        h('span', { class: 'dim', style: 'font-size:17px;font-weight:600' }, ` / ${program.weeks}`)),
      h('div', { class: 'small dim' }, `${doneDays} of ${nDays} days complete`),
    ),
  ));

  container.append(h('div', { class: 'statgrid' },
    h('div', { class: 'stat' }, h('div', { class: 'v' }, `${streak}`), h('div', { class: 'k' }, 'day streak')),
    h('div', { class: 'stat' }, h('div', { class: 'v' }, `${adherence}%`), h('div', { class: 'k' }, 'adherence')),
    h('div', { class: 'stat' }, h('div', { class: 'v' }, `${weeksDone}`), h('div', { class: 'k' }, 'weeks done')),
    h('div', { class: 'stat' }, h('div', { class: 'v' }, `${skippedDays}`), h('div', { class: 'k' }, 'skipped')),
    h('div', { class: 'stat' }, h('div', { class: 'v' }, cardioTotal ? `${Math.round((cardioDone / cardioTotal) * 100)}%` : '—'), h('div', { class: 'k' }, 'cardio')),
    h('div', { class: 'stat' }, h('div', { class: 'v' }, totalTime(statuses)), h('div', { class: 'k' }, 'gym time')),
  ));

  container.append(weeklyCompareCard(pid, curWeek));
  const jumpCard = jumpVolumeCard();
  if (jumpCard) container.append(jumpCard);
  const vbCard = volleyballCard();
  if (vbCard) container.append(vbCard);

  // phase timeline
  container.append(h('div', { class: 'card' },
    h('div', { class: 'h2', style: 'font-size:14px' }, 'Phase timeline'),
    h('div', { class: 'phasebar' }, ...program.phases.map((ph) => {
      const span = ph.weeks[1] - ph.weeks[0] + 1;
      let done = 0, tot = 0;
      for (let w = ph.weeks[0]; w <= ph.weeks[1]; w++) {
        const wp = weekProgress(pid, w);
        done += wp.doneDays + wp.skipped; tot += 7;
      }
      return h('div', { style: `flex:${span}` },
        h('i', { style: `--p:${Math.round((done / tot) * 100)}%;background:${ph.color}` }));
    })),
    h('div', { class: 'row tiny faint', style: 'justify-content:space-between' },
      ...program.phases.map((ph) => h('span', {}, `P${ph.n}`))),
  ));

  if (curWeek >= 6 && !s.settings.vo2SwapAck) {
    container.append(h('div', { class: 'banner' },
      h('div', { style: 'font-weight:700;margin-bottom:4px' }, '🫁 Program note: VO2 max swap'),
      'You’re past month 1–2 — the program says to swap one incline-walk session per week for VO2 max work. ',
      h('button', {
        class: 'btn sm', style: 'margin-top:8px',
        onclick: () => { store.update((st) => { st.settings.vo2SwapAck = true; }); rerender(); },
      }, 'Got it — doing this'),
    ));
  }

  container.append(fatigueCard(pid, curWeek, rerender));
  container.append(painCard(pid));
  if (prepWeeks(pid)) container.append(prepCard(pid));
  container.append(heatmapCard(pid, statuses, tIdx, totalWeeks(pid)));

  const durs = statuses
    .filter((x) => x.rec?.elapsedMs && !x.rec.auto)
    .map((x) => ({ x: x.i, y: Math.round(x.rec.elapsedMs / 60000), label: `${labelOf(pid, x.id)}: ${fmtMs(x.rec.elapsedMs)}` }));
  container.append(h('div', { class: 'card' },
    h('div', { class: 'h2', style: 'font-size:14px;margin-bottom:6px' }, 'Session duration (min)'),
    h('div', { class: 'chartwrap', html: durs.length >= 2 ? lineChart(durs, { unit: 'min' })
      : '<div class="chart-empty">Complete workouts with the timer running to see your durations here.</div>' }),
  ));

  container.append(liftCard(pid));

  const weekly = [];
  for (let w = 1; w <= totalWeeks(pid); w++) {
    let sets = 0;
    for (let d = 1; d <= 7; d++) {
      const rec = store.day(`w${w}d${d}`, pid);
      if (!rec || rec.auto) continue;
      for (const exRec of Object.values(rec.ex || {})) sets += (exRec.sets || []).filter((x) => x?.done).length;
    }
    weekly.push({ label: `W${w}`, y: sets });
  }
  if (weekly.some((b) => b.y > 0)) {
    container.append(h('div', { class: 'card' },
      h('div', { class: 'h2', style: 'font-size:14px;margin-bottom:6px' }, 'Sets completed per week'),
      h('div', { class: 'chartwrap', html: barChart(weekly, { unit: 'sets' }) }),
    ));
  }

  container.append(h('button', {
    class: 'btn block', style: 'margin-top:14px',
    onclick: () => programReportSheet(pid),
  }, '⬇ Export this program — summary + all data'));

  const notes = statuses.filter((x) => x.rec?.note).reverse().slice(0, 20);
  if (notes.length) {
    container.append(h('div', { class: 'section-title' }, 'Notes'));
    for (const x of notes) {
      container.append(h('a', { class: 'card', style: 'display:block;padding:10px 12px', href: `#/day/${pid}/${x.id}` },
        h('div', { class: 'tiny faint', style: 'font-weight:700' }, `${labelOf(pid, x.id)} · ${fmtDate(loggedDateFor(x.id, pid))}`),
        h('div', { class: 'small dim', style: 'margin-top:3px;white-space:pre-wrap' }, x.rec.note),
      ));
    }
  }
  return container;
}

const labelOf = (pid, id) => {
  const d = getDay(pid, id);
  return `W${d.week} ${weekdayName(d.d, d.week, pid).slice(0, 3)}`;
};

function cardioTicked(pid, id, rec) {
  const planned = plannedDay(pid, id);
  if (!planned) return false;
  for (const e of planned.entries) {
    if (e.item.ex !== 'incline_walk') continue;
    if (rec.ex?.[e.key]?.sets?.[0]?.done) return true;
  }
  return false;
}

function totalTime(statuses) {
  let ms = 0;
  for (const x of statuses) if (x.rec?.elapsedMs && !x.rec.auto) ms += x.rec.elapsedMs;
  const hours = ms / 3600000;
  return hours >= 10 ? `${Math.round(hours)}h` : `${Math.round(hours * 10) / 10}h`;
}

// --- this week vs last -------------------------------------------------------
function weekMetrics(pid, week) {
  let vol = 0, sets = 0, timeMs = 0, cardio = 0, any = false;
  if (week < 1 || week > totalWeeks(pid)) return { vol, sets, timeMs, cardio, any };
  for (let d = 1; d <= 7; d++) {
    const id = `w${week}d${d}`;
    const rec = store.day(id, pid);
    if (!rec || rec.auto) continue;
    const planned = plannedDay(pid, id);
    if (!planned) continue;
    for (const e of planned.entries) {
      const ex = rec.ex?.[e.key];
      if (!ex?.sets) continue;
      for (const x of ex.sets) {
        if (!x?.done) continue;
        sets++; any = true;
        if (x.weight != null) vol += +x.weight * (x.reps ?? e.sch.reps ?? 0);
        if (e.item.ex === 'incline_walk') cardio++;
      }
    }
    if (rec.elapsedMs) { timeMs += rec.elapsedMs; any = true; }
  }
  return { vol, sets, timeMs, cardio, any };
}

function weeklyCompareCard(pid, curWeek) {
  const now = weekMetrics(pid, curWeek);
  const prev = weekMetrics(pid, curWeek - 1);
  const fmtVol = (v) => (v >= 1000 ? `${Math.round(v / 100) / 10}t` : `${Math.round(v)} kg`);
  const fmtT = (ms) => (ms ? fmtMs(ms) : '0:00');
  const delta = (a, b, fmt = (x) => Math.round(x)) => {
    if (!prev.any) return null;
    const d = a - b;
    if (d === 0) return h('span', { class: 'chip' }, '=');
    return h('span', {
      class: `chip ${d > 0 ? 'good' : ''}`,
      style: d < 0 ? 'color:var(--warn);border-color:rgba(251,146,60,.35)' : '',
    }, `${d > 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}`);
  };
  const row = (label, cur, last, dEl) => h('div', { class: 'row', style: 'padding:6px 0;border-bottom:1px solid var(--line)' },
    h('div', { class: 'small grow', style: 'font-weight:700' }, label),
    h('div', { class: 'small', style: 'font-weight:800' }, cur),
    prev.any ? h('div', { class: 'tiny faint', style: 'width:64px;text-align:right' }, `was ${last}`) : null,
    dEl || h('span', { style: 'width:0' }),
  );
  return h('div', { class: 'card' },
    h('div', { class: 'h2', style: 'font-size:14px;margin-bottom:4px' }, `This week vs last — Week ${curWeek}`),
    !prev.any ? h('div', { class: 'tiny faint', style: 'margin-bottom:4px' },
      curWeek <= 1 ? 'First week — nothing to compare yet.' : 'No logged training last week to compare against.') : null,
    row('Volume (kg×reps)', fmtVol(now.vol), fmtVol(prev.vol), delta(now.vol, prev.vol, (x) => fmtVol(x))),
    row('Sets done', String(now.sets), String(prev.sets), delta(now.sets, prev.sets)),
    row('Gym time', fmtT(now.timeMs), fmtT(prev.timeMs), delta(now.timeMs, prev.timeMs, (x) => fmtMs(x))),
    row('Cardio sessions', String(now.cardio), String(prev.cardio), delta(now.cardio, prev.cardio)),
  );
}

// --- jump volume ---------------------------------------------------------------
// Ground contacts by CALENDAR week, so plyo from either program lands in the
// same bar. The point is the shape of the line, not the exact number.
function jumpVolumeCard() {
  const buckets = jumpVolumeByWeek({ weeks: 12 });
  if (!buckets.some((b) => b.contacts > 0)) return null;
  const spike = spikeCheck(buckets);
  const fs = freestyleBlocks({ weeks: 12 });
  const wkLabel = (ms) => {
    const d = new Date(ms);
    return `${d.getDate()}/${d.getMonth() + 1}`;
  };
  const bars = buckets.map((b) => ({ label: wkLabel(b.weekStart), y: b.contacts }));
  const pct = spike.pct == null ? null : Math.round(spike.pct * 100);
  const trend = spike.prev <= 0
    ? (spike.cur > 0 ? 'first week back on jumps' : 'nothing logged yet')
    : pct === 0 ? 'level with last week'
    : `${pct > 0 ? '▲' : '▼'} ${Math.abs(pct)}% vs last week`;

  return h('div', { class: 'card' },
    h('div', { class: 'h2', style: 'font-size:14px;margin-bottom:2px' }, 'Jump volume (ground contacts)'),
    h('div', { class: 'tiny faint', style: 'margin-bottom:6px' }, 'Both programs · by calendar week'),
    h('div', { class: 'row', style: 'align-items:baseline;gap:8px;margin-bottom:4px' },
      h('div', { style: 'font-size:22px;font-weight:800;font-variant-numeric:tabular-nums' }, String(Math.round(spike.cur))),
      h('div', { class: 'small dim grow' }, 'this week'),
      h('div', {
        class: 'tiny',
        style: `font-weight:700;color:${spike.level === 'ok' ? 'var(--faint)' : 'var(--warn)'}`,
      }, trend)),
    h('div', { class: 'chartwrap', html: barChart(bars, { unit: 'contacts' }) }),
    spike.level === 'spike' ? h('div', {
      class: 'banner', style: 'margin-top:10px;border-color:rgba(251,146,60,.4)',
    },
      h('div', { style: 'font-weight:700;margin-bottom:4px' }, '⚠️ Jump volume spike'),
      `You are ${pct}% above last week (${Math.round(spike.prev)} → ${Math.round(spike.cur)} contacts). `
      + 'That is the kind of jump that shows up later as knee or achilles pain. Hold this week where it is '
      + 'rather than adding more, and follow the program’s own fatigue rule: drop cardio to 5 days or lower '
      + 'the incline, and back off plyo volume if your jumps feel flat.',
    ) : null,
    spike.level === 'watch' && spike.prev > 0 ? h('div', { class: 'tiny faint', style: 'margin-top:8px' },
      `Climbing — ${pct}% up on last week. Fine for now; worth watching if it keeps rising.`) : null,
    spike.level === 'watch' && spike.prev <= 0 ? h('div', { class: 'tiny faint', style: 'margin-top:8px' },
      'Straight back into jumping after a week off — ease in rather than starting where you left off.') : null,
    fs.total ? h('div', { class: 'tiny faint', style: 'margin-top:8px' },
      `Freestyle blocks tapped out: ${fs.inRange}/${fs.total} inside the ${FREESTYLE.warn}–${FREESTYLE.cap} cap`
      + (fs.over ? ` · ${fs.over} over` : '') + (fs.under ? ` · ${fs.under} short` : '')) : null,
  );
}

// --- volleyball wall sessions ----------------------------------------------------
// Weekly totals from the volleyball card: hits by power, passes and sets by
// height. Newest week first, up to eight weeks.
function volleyballCard() {
  const weeks = vbWeeklyTotals().slice(0, 8);
  if (!weeks.length) return null;
  const line = (w, k) => w[k].join(' / ');
  return h('div', { class: 'card' },
    h('div', { class: 'h2', style: 'font-size:14px;margin-bottom:2px' }, 'Volleyball'),
    h('div', { class: 'tiny faint', style: 'margin-bottom:8px' },
      'By calendar week · hits light / medium / hard · passes and sets low / medium / high'),
    ...weeks.map((w, i) => h('div', { style: `padding:8px 0;${i ? 'border-top:1px solid var(--line)' : ''}` },
      h('div', { class: 'row', style: 'align-items:baseline;gap:8px' },
        h('div', { class: 'small grow', style: 'font-weight:700' },
          `Week of ${w.monday.getDate()}/${w.monday.getMonth() + 1}`),
        h('div', { class: 'tiny faint' }, `${w.sessions} session${w.sessions > 1 ? 's' : ''} · ${w.total} total`)),
      ...VB_ROWS.map(({ k, label }) => h('div', { class: 'row tiny', style: 'gap:8px;margin-top:3px' },
        h('div', { class: 'dim grow' }, label),
        h('div', { style: 'font-weight:700;font-variant-numeric:tabular-nums' }, line(w, k)))))),
  );
}

// --- heatmap ------------------------------------------------------------------
function heatmapCard(pid, statuses, tIdx, weeks) {
  const cells = [h('div')];
  // columns are calendar positions — headed by the weekday each one falls on
  for (let d = 1; d <= 7; d++) cells.push(h('div', { class: 'wk', style: 'justify-content:center' }, WEEKDAY_NAMES[weekdayOfPos(d - 1, pid)][0]));
  for (let w = 1; w <= weeks; w++) {
    cells.push(h('div', { class: 'wk' }, `${w}`));
    for (let d = 1; d <= 7; d++) {
      const i = (w - 1) * 7 + (d - 1);
      const x = statuses[i];
      let cls = 'hcell', glyph = '';
      if (x.p.status === 'done') cls += x.rec?.auto ? ' auto' : ' done';
      else if (x.p.status === 'skipped') { cls += ' skip'; glyph = '×'; }
      else if (x.p.pct > 0) { cls += ' part'; glyph = '◐'; }
      if (getDay(pid, x.id)?.kind === 'off' && !x.p.status) cls += ' rest';
      if (i === tIdx) cls += ' today';
      cells.push(h('a', {
        class: cls, href: `#/day/${pid}/${x.id}`,
        style: 'display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;color:#0b0f16',
      }, glyph));
    }
  }
  return h('div', { class: 'card' },
    h('div', { class: 'h2', style: 'font-size:14px;margin-bottom:8px' }, `All ${weeks * 7} days`),
    h('div', { class: 'heatmap' }, cells),
    h('div', { class: 'row tiny faint', style: 'margin-top:8px;flex-wrap:wrap;gap:6px 12px' },
      legend('var(--good)', 'done'), legend('rgba(52,211,153,.35)', 'assumed'),
      legend('rgba(251,191,36,.5)', '◐ partial'), legend('var(--bad)', '× skipped'),
      legend('var(--card2)', 'open')),
  );
}
// --- prep weeks -----------------------------------------------------------------
// Prep weeks sit outside the program's own count, so they get their own small
// card in their own colour: how many prep sessions you've done, day by day.
function prepCard(pid) {
  const P = prepWeeks(pid), today = todayId(undefined, pid);
  let done = 0, total = 0;
  const cells = [h('div')];
  for (let d = 1; d <= 7; d++) cells.push(h('div', { class: 'wk', style: 'justify-content:center' }, WEEKDAY_NAMES[weekdayOfPos(d - 1, pid)][0]));
  for (let n = 1; n <= P; n++) {
    cells.push(h('div', { class: 'wk' }, `P${n}`));
    for (const id of prepWeekIds(n, pid)) {
      const p = dayProgress(pid, id);
      const rest = getDay(pid, id)?.kind === 'off';
      if (!rest) { total++; if (p.status === 'done') done++; }
      let cls = 'hcell prep', glyph = '';
      if (p.status === 'done') cls += ' done';
      else if (p.status === 'skipped') { cls += ' skip'; glyph = '×'; }
      else if (p.pct > 0) { cls += ' part'; glyph = '◐'; }
      if (rest && !p.status) cls += ' rest';
      if (id === today) cls += ' today';
      cells.push(h('a', { class: cls, href: `#/day/${pid}/${id}`,
        style: 'display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;color:#0b0f16' }, glyph));
    }
  }
  return h('div', { class: 'card prepcard' },
    h('div', { class: 'row', style: 'margin-bottom:8px' },
      h('div', { class: 'h2 grow', style: 'font-size:14px' }, '🌱 Prep weeks'),
      h('span', { class: 'chip prep' }, `${done} / ${total} sessions`)),
    h('div', { class: 'heatmap' }, cells),
    h('div', { class: 'row tiny faint', style: 'margin-top:8px;flex-wrap:wrap;gap:6px 12px' },
      legend('var(--prep)', 'prep done'), legend('var(--prep-dim)', '◐ partial'), legend('var(--bad)', '× skipped'),
      h('span', {}, 'Not counted in the program’s progress')),
  );
}

const legend = (color, label) => h('span', { class: 'row', style: 'gap:4px' },
  h('span', { style: `width:10px;height:10px;border-radius:3px;background:${color};border:1px solid var(--line)` }), label);

// --- lift progression ----------------------------------------------------------
const LIFTS = ['squat', 'leg_press', 'hip_thrust', 'nordics', 'leg_ext', 'ham_curl', 'calf_raise',
  'lateral_raise', 'chest_press', 'pec_deck', 'low_row', 'seated_row', 'triceps', 'biceps'];
let liftSel = 'leg_press';

// exercises with a logged box height get their own line, in cm
// timed holds with a logged time get a line in seconds (longest hold per session)
// (the exercise itself only: a switched session is a different exercise)
const HELD = () => Object.keys(EX).filter((id) => historyFor(id, '').some((e) => e.sets.some((x) => x.secs != null && x.done)));
const BOXED = () => Object.keys(EX).filter((id) => boxDir(id) && historyFor(id, '').some((e) => e.sets.some((x) => x.box != null && x.done)));

function liftCard(pid) {
  // one line per name: the exercise itself, each "exercise of choice" name and
  // each switch (value "id|name")
  const hasW = (l) => l.some((e) => e.sets.some((x) => x.weight != null));
  const withData = LIFTS.flatMap((id) => [...namesFor(id), '']
    .filter((n) => hasW(historyFor(id, n))).map((n) => `${id}|${n}`));
  const boxed = BOXED().map((id) => `box:${id}`);
  const held = HELD().map((id) => `hold:${id}`);
  const options = withData.length || boxed.length || held.length ? [...withData, ...boxed, ...held] : LIFTS;
  if (!options.includes(liftSel)) liftSel = options[0];

  const sel = h('select', { class: 'sel', style: 'height:40px;font-size:14px' },
    ...options.map((id) => h('option', { value: id, selected: id === liftSel },
      id.startsWith('box:') ? `${EX[id.slice(4)].name} — box (cm)`
        : id.startsWith('hold:') ? `${EX[id.slice(5)].name} — hold (s)`
        : id.includes('|') ? (id.split('|')[1] && !NAMED.has(id.split('|')[0]) ? `↔ ${id.split('|')[1]} (for ${EX[id.split('|')[0]].name})` : altLabel(id.split('|')[0], id.split('|')[1]))
        : EX[id].name)));
  const chartBox = h('div', { class: 'chartwrap' });
  const draw = () => {
    if (liftSel.startsWith('box:')) {
      const id = liftSel.slice(4), dir = boxDir(id) || 'up';
      const pts = historyFor(id, '').map((e) => {
        const bs = e.sets.filter((x) => x.box != null && x.done).map((x) => +x.box);
        if (!bs.length) return null;
        const v = dir === 'down' ? Math.min(...bs) : Math.max(...bs);
        return { x: e.t, y: v, label: `${e.index == null ? '' : labelOf(e.pid, e.dayId) + ': '}${v} cm` };
      }).filter(Boolean);
      chartBox.innerHTML = pts.length >= 2 ? lineChart(pts, { unit: 'cm' })
        : `<div class="chart-empty">Log box heights across 2+ sessions to see the trend (${dir === 'down' ? 'lower' : 'higher'} is better).</div>`;
      return;
    }
    if (liftSel.startsWith('hold:')) {
      const id = liftSel.slice(5);
      const pts = historyFor(id, '').map((e) => {
        const ss = e.sets.filter((x) => x.secs != null && x.done).map((x) => +x.secs);
        if (!ss.length) return null;
        const v = Math.max(...ss);
        return { x: e.t, y: v, label: `${e.index == null ? '' : labelOf(e.pid, e.dayId) + ': '}${v} s` };
      }).filter(Boolean);
      chartBox.innerHTML = pts.length >= 2 ? lineChart(pts, { unit: 's' })
        : '<div class="chart-empty">Log this hold across 2+ sessions to see the trend (longest hold per session).</div>';
      return;
    }
    const [lid, lname] = liftSel.includes('|') ? liftSel.split('|') : [liftSel, undefined];
    const pts = historyFor(lid, lname).map((e) => {
      const ws = e.sets.filter((x) => x.weight != null).map((x) => +x.weight);
      return ws.length ? { x: e.t, y: Math.max(...ws), label: `${e.index == null ? '' : labelOf(e.pid, e.dayId) + ': '}${Math.max(...ws)} kg` } : null;
    }).filter(Boolean);
    chartBox.innerHTML = pts.length >= 2 ? lineChart(pts, { unit: 'kg' })
      : '<div class="chart-empty">Log weights on this exercise across 2+ sessions to see the trend.</div>';
  };
  sel.addEventListener('change', () => { liftSel = sel.value; draw(); });
  const histId = () => (liftSel.startsWith('box:') ? liftSel.slice(4) : liftSel.startsWith('hold:') ? liftSel.slice(5) : liftSel.split('|')[0]);
  const histName = () => (liftSel.includes('|') ? liftSel.split('|')[1] : '');
  draw();

  return h('div', { class: 'card' },
    h('div', { class: 'row', style: 'margin-bottom:8px' },
      h('div', { class: 'h2 grow', style: 'font-size:14px' }, 'Lift progression — top set (kg)'),
      h('button', { class: 'btn sm', onclick: () => historySheet(histId(), undefined, histName()) }, 'log')),
    sel, h('div', { style: 'height:8px' }), chartBox,
  );
}

// --- pain 0–10 -------------------------------------------------------------------
// The program's gates read pain: Phase 2 wants squat pain ≤ 2/10 for two
// straight weeks; the lower-body rule allows up to 3/10 that settles in 24 h.
function painCard(pid) {
  const log = painLog(pid);
  const card = h('div', { class: 'card' },
    h('div', { class: 'h2', style: 'font-size:14px' }, '🩹 Pain (0–10)'));
  if (!log.length) {
    card.append(h('div', { class: 'tiny faint', style: 'margin-top:4px' },
      'Rate shoulder, knee and back after a session (it asks at the end, or tap 🩹 on the day). The phase rules use these numbers.'));
    return card;
  }
  const max = painMax(pid, 14);
  card.append(h('div', { class: 'small', style: 'margin:4px 0 8px' }, 'Highest in the last 14 days: ',
    ...PAIN_AREAS.map(([k, l], i) => h('span', { style: `font-weight:700;color:${max[k] == null ? 'var(--faint)' : max[k] > 3 ? 'var(--bad)' : max[k] > 2 ? 'var(--warn)' : 'var(--good)'}` },
      `${i ? ' · ' : ''}${l} ${max[k] == null ? '–' : max[k]}`))));
  if (PAIN_AREAS.some(([k]) => (max[k] ?? 0) > 3)) {
    card.append(h('div', { class: 'banner deload', style: 'margin:0 0 8px' },
      'Above the program’s 3/10 limit in the last 2 weeks → go back to the previous load, and check with your physio if it doesn’t settle.'));
  }
  for (const { dayId, date, pain } of log.slice(-8).reverse()) {
    card.append(h('div', { class: 'row tiny', style: 'padding:4px 0;border-top:1px solid var(--line)' },
      h('div', { class: 'grow faint' }, `${fmtDate(date)} · ${dayLabel(pid, dayId)}`),
      h('div', { class: 'dim' }, PAIN_AREAS.filter(([k]) => pain[k] != null).map(([k, l]) => `${l} ${pain[k]}`).join(' · '))));
  }
  return card;
}

// --- fatigue check-in ----------------------------------------------------------
function fatigueCard(pid, curWeek, rerender) {
  const log = store.prog(pid).fatigue;
  const thisWeek = log.find((f) => f.week === curWeek);
  const low = log.slice(-2).filter((f) => f.rating <= 2).length >= 2 || (thisWeek && thisWeek.rating <= 2);

  const card = h('div', { class: 'card' },
    h('div', { class: 'h2', style: 'font-size:14px' }, `Weekly fatigue check — how did your jumps feel? (Week ${curWeek})`),
    h('div', { class: 'tiny faint', style: 'margin:2px 0 10px' }, '1 = dead legs · 5 = springy'),
    h('div', { class: 'fatiguebtns' }, ...[1, 2, 3, 4, 5].map((r) => h('button', {
      class: thisWeek?.rating === r ? 'on' : '',
      onclick: () => {
        store.update((st) => {
          const b = st.programs[pid];
          b.fatigue = b.fatigue.filter((f) => f.week !== curWeek);
          b.fatigue.push({ week: curWeek, rating: r, at: Date.now() });
          b.fatigue.sort((a, b2) => a.week - b2.week);
        });
        rerender();
      },
    }, ['😵', '😮‍💨', '😐', '🙂', '⚡'][r - 1]))),
  );
  if (low) {
    card.append(h('div', { class: 'banner deload', style: 'margin:10px 0 0' },
      'Jump performance is dropping → program rule: reduce cardio to 5 days/week or lower the incline temporarily.'));
  }
  if (thisWeek) card.append(h('div', { class: 'tiny faint', style: 'margin-top:8px' }, `Logged for week ${curWeek}. Tap to change.`));
  return card;
}
