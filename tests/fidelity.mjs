// Fidelity spot-checks: the resolved programs vs the hand-transcribed source
// tables. Run: node tests/fidelity.mjs
import { EX, getDay, getWeek, schemeLabel, dayExercises, allDayIds, totalWeeks, PROGRAM_LIST, PROGRAMS } from '../js/program.js';

let fails = 0;
const eq = (label, actual, expected) => {
  if (actual !== expected) { fails++; console.error(`FAIL ${label}: got "${actual}", want "${expected}"`); }
};
const find = (day, exId, nth = 0) => dayExercises(day).filter((e) => e.item.ex === exId)[nth] || null;
const sch = (day, exId, nth = 0) => { const f = find(day, exId, nth); return f ? schemeLabel(f.item.sch) : '(missing)'; };
const rest = (day, exId, nth = 0) => { const f = find(day, exId, nth); return f ? f.item.rest : -1; };
const D = (pid, id) => getDay(pid, id);

// ============================================================================
console.log('— 15-Week Program —');
// Phase 1 ramp
eq('p15 wk1 d1 lateral bounds', sch(D('p15','w1d1'), 'lat_bounds'), '1×6');
eq('p15 wk2 d3 lateral bounds', sch(D('p15','w2d3'), 'lat_bounds'), '2×6');
eq('p15 wk3 d1 lateral bounds', sch(D('p15','w3d1'), 'lat_bounds'), '3×6');
eq('p15 wk4 d1 long duration jump', sch(D('p15','w4d1'), 'long_dur_jump'), '3×0:30');
eq('p15 wk1 d2 rocking deadbug', sch(D('p15','w1d2'), 'rocking_deadbug'), '1×8');
eq('p15 wk3 d1 mech primer rest', rest(D('p15','w3d1'), 'mech_primer'), 30);
// Phase 2
eq('p15 wk5 d1 sd lateral push', sch(D('p15','w5d1'), 'sd_lat_push'), '2×4');
eq('p15 wk6 d1 sd lateral push', sch(D('p15','w6d1'), 'sd_lat_push'), '3×4');
eq('p15 wk6 d3 long duration jump', sch(D('p15','w6d3'), 'long_dur_jump'), '3×0:40');
// Week 7 deload
eq('p15 wk7 d1 power skip', sch(D('p15','w7d1'), 'power_skip'), '1×8');
eq('p15 wk7 d6 squat', sch(D('p15','w7d6'), 'squat'), '1 WU + 1 WS');
// Phase 3
eq('p15 wk8 d3 sd one foot jump', sch(D('p15','w8d3'), 'sd_of_jump'), '3×4');
eq('p15 wk11 d3 sd one foot jump', sch(D('p15','w11d3'), 'sd_of_jump'), '3×7');
eq('p15 wk9 d3 drach', sch(D('p15','w9d3'), 'drach_jumps'), '3×5');
eq('p15 wk10 d3 drach dropped (Type A)', find(D('p15','w10d3'), 'drach_jumps'), null);
eq('p15 wk11 d1 drach stays (Type B)', sch(D('p15','w11d1'), 'drach_jumps'), '3×5');
eq('p15 wk10 d3 freestyle 2 blocks', sch(D('p15','w10d3'), 'freestyle_jump'), '2×10:00');
eq('p15 wk11 d3 oscillating RFESS', sch(D('p15','w11d3'), 'osc_rfess'), '4×0:50');
// Phase 4
eq('p15 wk12 d1 freestyle agility (deload)', sch(D('p15','w12d1'), 'free_agility'), '1×0:25');
eq('p15 wk15 d3 freestyle agility', sch(D('p15','w15d3'), 'free_agility'), '4×0:40');
eq('p15 wk15 d1 agility rest 1:00', rest(D('p15','w15d1'), 'free_agility'), 60);
eq('p15 wk15 d1 consecutive hurdle', sch(D('p15','w15d1'), 'consec_hurdle'), '6×4');
eq('p15 plyo identical d1/d3 wk14',
   JSON.stringify(D('p15','w14d1').sections[0]), JSON.stringify(D('p15','w14d3').sections[0]));
// consistent blocks
eq('p15 strength day squat', sch(D('p15','w3d6'), 'squat'), '2 WU + 2 WS');
eq('p15 strength squat rest', rest(D('p15','w3d6'), 'squat'), 120);
eq('p15 iso hold timed 3×0:30', sch(D('p15','w2d2'), 'oh_iso_hold'), '3×0:30');
eq('p15 KB anti-rotation stays reps', sch(D('p15','w2d2'), 'bu_kb_hold'), '3×10');
{
  const t = D('p15','w3d2').sections.map((x) => x.title);
  eq('p15 d2 warm-up first', t[0], 'Shoulder Band Warm-Up');
  eq('p15 d2 core after arms', t.findIndex((x) => x.includes('Core')) > t.findIndex((x) => x.includes('Arms')), true);
  eq('p15 d2 cardio last', t[t.length - 1], 'Cardio');
}

// ============================================================================
console.log('— Re:Zero —');
const Z = 'rz';
eq('Re:Zero 12 weeks', totalWeeks(Z), 12);
eq('Re:Zero has 3 phases', PROGRAMS[Z].phases.length, 3);
eq('Re:Zero default: Upper A on Tuesday, Lower A on Monday, week starts Monday', [PROGRAMS[Z].defaultDayMap[1], PROGRAMS[Z].defaultDayMap[7], PROGRAMS[Z].defaultWeekStart].join(), '2,1,1');
// weekly shape (v2): 2 upper, 2 lower, rest — no VO2 at all; slot 2 becomes
// the optional volleyball day from Week 2
eq('Re:Zero slot 2 rests in week 1', D(Z,'w1d2').sections.length, 0);
eq('Re:Zero slot 6 is a rest day', D(Z,'w1d6').sections.length, 0);
eq('Re:Zero slot 5 rests in phase 1', D(Z,'w1d5').sections.length, 0);
eq('Re:Zero slot 5 still rests in phase 2 (no VO2)', D(Z,'w5d5').sections.length, 0);
eq('Re:Zero no VO2 anywhere', allDayIds(Z).some((id) => find(D(Z, id), 'vo2_interval')), false);
eq('Re:Zero no incline walk anywhere', allDayIds(Z).some((id) => find(D(Z, id), 'incline_walk')), false);
eq('Re:Zero volleyball day from week 2', !!find(D(Z,'w2d2'), 'vb_wall'), true);
eq('Re:Zero volleyball day is optional', D(Z,'w3d2').optional, true);
eq('Re:Zero volleyball day order',
  D(Z,'w3d2').sections.map((x) => x.tag).join(' '), 'warmup skill rehab arms core');
eq('Re:Zero volleyball day full warm-up', sch(D(Z,'w3d2'), 'sa_pulldown'), '1×10');
eq('Re:Zero volleyball day full warm-up (2 sets)', sch(D(Z,'w3d2'), 'spike_pull'), '2×10');
eq('Re:Zero volleyball day full rehab', sch(D(Z,'w3d2'), 'wall_slide'), '2×10');
eq('Re:Zero volleyball day lateral raise', sch(D(Z,'w3d2'), 'lateral_raise'), '3×12');
eq('Re:Zero volleyball day core is optional', D(Z,'w3d2').sections.at(-1).items.every((x) => x.opt), true);
eq('Re:Zero volleyball day in week 12', !!find(D(Z,'w12d2'), 'vb_wall'), true);
// upper A — push with the mini pull supersetted in
eq('Re:Zero Sat chest press', sch(D(Z,'w1d1'), 'chest_press'), '3×10');
eq('Re:Zero Sat mini lat pulldown', sch(D(Z,'w1d1'), 'lat_pulldown'), '2×10');
eq('Re:Zero Sat chest press ↔ lat pulldown supersetted',
  find(D(Z,'w1d1'), 'chest_press').item.ss === find(D(Z,'w1d1'), 'lat_pulldown').item.ss, true);
eq('Re:Zero Sat pec deck is on its own', find(D(Z,'w1d1'), 'pec_deck').item.ss, undefined);
eq('Re:Zero Sat triceps first', sch(D(Z,'w1d1'), 'triceps'), '3×12');
eq('Re:Zero Sat has rehab', !!find(D(Z,'w1d1'), 'bu_kb_press'), true);
eq('Re:Zero rehab includes the banded complex', !!find(D(Z,'w1d1'), 'banded_complex'), true);
eq('Re:Zero upper days have no core', ['w1d1', 'w1d4', 'w9d1'].some((id) => D(Z, id).sections.some((x) => x.tag === 'core')), false);
// short warm-up / rehab on upper days
eq('Re:Zero upper warm-up ER 2 sets', sch(D(Z,'w1d1'), 'band_er'), '2×10');
eq('Re:Zero upper warm-up IR 2 sets', sch(D(Z,'w1d4'), 'band_ir'), '2×10');
eq('Re:Zero upper warm-up pull-apart 2 sets', sch(D(Z,'w1d1'), 'band_pullapart'), '2×10');
eq('Re:Zero upper warm-up overhead pull-apart 2 sets', sch(D(Z,'w1d1'), 'oh_pullapart'), '2×10');
eq('Re:Zero upper warm-up spike pull 1 set', sch(D(Z,'w1d1'), 'spike_pull'), '1×10');
eq('Re:Zero upper warm-up iso hold 1 set', sch(D(Z,'w1d1'), 'oh_iso_hold'), '1×0:30');
eq('Re:Zero upper rehab KB press 2 sets', sch(D(Z,'w1d1'), 'bu_kb_press'), '2×10');
eq('Re:Zero upper rehab KB hold 2 sets', sch(D(Z,'w1d4'), 'bu_kb_hold'), '2×10');
eq('Re:Zero upper rehab KB walk 2 sets', sch(D(Z,'w1d1'), 'kb_bu_walk'), '2×0:30');
eq('Re:Zero upper rehab wall slide 1 set', sch(D(Z,'w1d1'), 'wall_slide'), '1×10');
eq('Re:Zero upper rehab raise 1 set', sch(D(Z,'w1d4'), 'bo_sa_raise'), '1×10');
// upper B — pull with the mini push
eq('Re:Zero Tue low row', sch(D(Z,'w1d4'), 'low_row'), '3×10');
eq('Re:Zero Tue mini chest press', sch(D(Z,'w1d4'), 'chest_press'), '2×10');
eq('Re:Zero Tue single-arm pulldown is each side', find(D(Z,'w1d4'), 'sa_cable_pulldown').item.side, true);
eq('Re:Zero Tue biceps first', sch(D(Z,'w1d4'), 'biceps'), '3×12');
// lower A (Fri, hinge) across the three phases
eq('Re:Zero P1 Fri uses the RDL', sch(D(Z,'w1d7'), 'rdl'), '3×8');
eq('Re:Zero P2 Fri swaps to the trap bar', sch(D(Z,'w5d7'), 'trap_bar_dl'), '3×5');
eq('Re:Zero P3 Fri trap bar 4 sets', sch(D(Z,'w9d7'), 'trap_bar_dl'), '4×5');
eq('Re:Zero P1 Fri has no sprints', find(D(Z,'w1d7'), 'accel_sprint'), null);
eq('Re:Zero P2 Fri sprints 4x10m', sch(D(Z,'w5d7'), 'accel_sprint'), '4×1');
eq('Re:Zero P3 Fri sprints 5x20m', sch(D(Z,'w9d7'), 'accel_sprint'), '5×1');
eq('Re:Zero jump squats only in P3', find(D(Z,'w5d7'), 'jump_squat'), null);
eq('Re:Zero P3 Fri jump squat', sch(D(Z,'w9d7'), 'jump_squat'), '3×4');
eq('Re:Zero P1/P2 snap-down', !!find(D(Z,'w1d7'), 'snap_down'), true);
eq('Re:Zero P3 drops to the box', !!find(D(Z,'w9d7'), 'drop_to_stick'), true);
eq('Re:Zero P1 pogos 2x20s', sch(D(Z,'w1d7'), 'pogos'), '2×0:20');
eq('Re:Zero P2 pogos 3x20s', sch(D(Z,'w5d7'), 'pogos'), '3×0:20');
eq('Re:Zero P3 pogos 2x30s', sch(D(Z,'w9d7'), 'pogos'), '2×0:30');
eq('Re:Zero copenhagen is each side', find(D(Z,'w1d7'), 'copenhagen').item.side, true);
eq('Re:Zero P1 copenhagen 2x20s', sch(D(Z,'w1d7'), 'copenhagen'), '2×0:20');
eq('Re:Zero P3 copenhagen 2x30s', sch(D(Z,'w9d7'), 'copenhagen'), '2×0:30');
eq('Re:Zero Lower A has no cardio', D(Z,'w1d7').sections.some((x) => x.tag === 'cardio'), false);
eq('Re:Zero Lower B ends on optional core', D(Z,'w1d3').sections.at(-1).items.every((x) => x.opt), true);
// lower B (squat)
eq('Re:Zero back squat 3 sets', sch(D(Z,'w1d3'), 'back_squat'), '3×5');
eq('Re:Zero back squat rest', rest(D(Z,'w1d3'), 'back_squat'), 150);
eq('Re:Zero P1 box jump 3x3', sch(D(Z,'w1d3'), 'box_jump'), '3×3');
eq('Re:Zero P2 box jump 4x3', sch(D(Z,'w5d3'), 'box_jump'), '4×3');
eq('Re:Zero P1 uses the step-up', !!find(D(Z,'w1d3'), 'step_up'), true);
eq('Re:Zero P2 swaps to RFESS', sch(D(Z,'w5d3'), 'rfess'), '3×8');
eq('Re:Zero P3 RFESS 3x6', sch(D(Z,'w9d3'), 'rfess'), '3×6');
eq('Re:Zero nordics P1 3x4', sch(D(Z,'w1d3'), 'nordics'), '3×4');
eq('Re:Zero nordics P2 3x5', sch(D(Z,'w5d3'), 'nordics'), '3×5');
// jump test lands at the end of weeks 4, 8 and 12 only
eq('Re:Zero wk4 has the jump test', !!find(D(Z,'w4d7'), 'jump_test'), true);
eq('Re:Zero wk8 has the jump test', !!find(D(Z,'w8d7'), 'jump_test'), true);
eq('Re:Zero wk12 has the jump test', !!find(D(Z,'w12d7'), 'jump_test'), true);
eq('Re:Zero wk3 has no jump test', find(D(Z,'w3d7'), 'jump_test'), null);
// core follows PJF, and weeks 3-12 are literally the shared blocks
eq('Re:Zero wk1 rocking plank is 3 sets (PJF typo corrected)', sch(D(Z,'w1d3'), 'rocking_plank'), '3×0:25');
eq('Re:Zero wk2 hamstring floss', sch(D(Z,'w2d3'), 'ham_floss'), '3×7');
eq('Re:Zero wk3 core matches the shared phase-2 block',
  sch(D(Z,'w3d3'), 'splank_abd'), sch(D('p12','w3d2'), 'splank_abd'));
eq('Re:Zero wk6 core matches the shared phase-3 block',
  sch(D(Z,'w6d3'), 'hand_walkout'), sch(D('p12','w6d2'), 'hand_walkout'));
eq('Re:Zero wk11 core matches the shared phase-4 block',
  sch(D(Z,'w11d3'), 'leg_lowers'), sch(D('p12','w11d2'), 'leg_lowers'));
eq('Re:Zero Lower B and the volleyball day share the core block',
  sch(D(Z,'w6d3'), 'leg_climb'), sch(D(Z,'w6d2'), 'leg_climb'));

// v1 is kept for days logged on it — it must still be exactly the old layout
const V1 = (id) => getDay(Z, id, 1);
eq('Re:Zero v1 Sat has core', V1('w1d1').sections.some((x) => x.tag === 'core'), true);
eq('Re:Zero v1 Fri ends on cardio', V1('w1d7').sections.at(-1).tag, 'cardio');
eq('Re:Zero v1 Wed is VO2 from phase 2', !!find(V1('w5d5'), 'vo2_interval'), true);
eq('Re:Zero v1 warm-up spike pull 2 sets', sch(V1('w1d1'), 'spike_pull'), '2×10');
eq('Re:Zero v1 rehab wall slide 2 sets', sch(V1('w1d1'), 'wall_slide'), '2×10');
eq('Re:Zero v1 sections keep their positions in v2',
  V1('w1d1').sections.slice(0, 4).map((x) => x.title).join('|'), D(Z,'w1d1').sections.map((x) => x.title).join('|'));

console.log('— 12-Week+ —');
const P = 'p12p';
// weekly template: Fri plyo, Sat push, Sun plyo, Mon cardio, Tue pull, Wed strength, Thu rest
eq('12w+ 12 weeks', totalWeeks(P), 12);
eq('12w+ d4 is cardio only', D(P,'w1d4').sections.map((x) => x.title).join('|'), 'Cardio');
eq('12w+ d7 is full rest', D(P,'w1d7').sections.length, 0);
eq('12w+ d1 has cardio', D(P,'w1d1').sections.some((x) => x.tag === 'cardio'), true);
eq('12w+ d3 has no cardio', D(P,'w1d3').sections.some((x) => x.tag === 'cardio'), false);
eq('12w+ d5 has no cardio', D(P,'w1d5').sections.some((x) => x.tag === 'cardio'), false);
eq('12w+ day 1 lands on Friday by default', PROGRAMS[P].defaultDayMap[1], 5);
// accessories split: Leg Press + Hip Thrust on Friday, Nordics + Calf Raises on Sunday
eq('12w+ Fri leg press', sch(D(P,'w1d1'), 'leg_press'), '2 WU + 2 WS');
eq('12w+ Fri has no nordics accessory', find(D(P,'w1d1'), 'nordics'), null);
eq('12w+ Sun nordics', sch(D(P,'w1d3'), 'nordics'), '2 WU + 2 WS');
eq('12w+ Sun calf raises', sch(D(P,'w1d3'), 'calf_raise'), '2 WU + 2 WS');
// push day: full push 3x10 + mini pull at 2 WS, supersetted
eq('12w+ Sat lateral raise', sch(D(P,'w1d2'), 'lateral_raise'), '3×10');
eq('12w+ Sat mini pull face pull', sch(D(P,'w1d2'), 'face_pull'), '2 WS');
eq('12w+ Sat mini pull seated row', sch(D(P,'w1d2'), 'seated_row'), '2 WS');
eq('12w+ Sat mini pull low row', sch(D(P,'w1d2'), 'low_row'), '2 WS');
eq('12w+ Sat lateral raise ↔ face pull supersetted',
  find(D(P,'w1d2'), 'lateral_raise').item.ss === find(D(P,'w1d2'), 'face_pull').item.ss, true);
eq('12w+ Sat banded complex is not supersetted', find(D(P,'w1d2'), 'banded_complex').item.ss, undefined);
eq('12w+ Sat triceps first', sch(D(P,'w1d2'), 'triceps'), '2 WS');
// pull day: full pull 3x10 + mini push at 2 WS
eq('12w+ Tue low row', sch(D(P,'w1d5'), 'low_row'), '3×10');
eq('12w+ Tue mini push chest press', sch(D(P,'w1d5'), 'chest_press'), '2 WS');
eq('12w+ Tue mini push lateral raise', sch(D(P,'w1d5'), 'lateral_raise'), '2 WS');
eq('12w+ Tue mini push push-up', sch(D(P,'w1d5'), 'pushup'), '2 WS');
// strength day
eq('12w+ Wed squat', sch(D(P,'w1d6'), 'squat'), '2 WU + 2 WS');
eq('12w+ Wed squat rest', rest(D(P,'w1d6'), 'squat'), 120);
eq('12w+ Wed hip thrust', sch(D(P,'w1d6'), 'hip_thrust'), '2 WU + 2 WS');
eq('12w+ Wed has core', D(P,'w1d6').sections.some((x) => x.tag === 'core'), true);
// core twice a week, and both use the same phase content
eq('12w+ Sat has core', D(P,'w1d2').sections.some((x) => x.tag === 'core'), true);
eq('12w+ Sat and Wed share the core block',
  sch(D(P,'w1d2'), 'rocking_deadbug'), sch(D(P,'w1d6'), 'rocking_deadbug'));
// plyo progressions match the shared PJF source exactly
eq('12w+ wk1 Fri one leg speed drop', sch(D(P,'w1d1'), 'ol_speed_drop'), '2×6');
eq('12w+ wk2 Fri one leg speed drop', sch(D(P,'w2d1'), 'ol_speed_drop'), '3×7');
eq('12w+ wk3 Fri sd lateral push', sch(D(P,'w3d1'), 'sd_lat_push'), '3×4');
eq('12w+ wk4 Fri long duration jump', sch(D(P,'w4d1'), 'long_dur_jump'), '3×0:45');
eq('12w+ wk1 Fri and Sun run the same plyo',
  sch(D(P,'w1d1'), 'lat_bounds'), sch(D(P,'w1d3'), 'lat_bounds'));
// phase 3: week 5 Friday deloads, Sunday is Type A, later Fridays are Type B
eq('12w+ wk5 Fri is a deload (no plyo)', find(D(P,'w5d1'), 'sd_of_jump'), null);
eq('12w+ wk5 Fri has the deload item', !!find(D(P,'w5d1'), 'deload'), true);
eq('12w+ wk5 Sat drops core', D(P,'w5d2').sections.some((x) => x.tag === 'core'), false);
eq('12w+ wk5 Sat keeps push + arms', sch(D(P,'w5d2'), 'chest_press'), '3×10');
eq('12w+ wk5 Sun is Type A', D(P,'w5d3').sections[0].title.includes('Type A'), true);
eq('12w+ wk6 Fri is Type B', D(P,'w6d1').sections[0].title.includes('Type B'), true);
eq('12w+ wk5 Sun freestyle 1 block', sch(D(P,'w5d3'), 'freestyle_jump'), '1×10:00');
eq('12w+ wk7 Sun freestyle 2 blocks', sch(D(P,'w7d3'), 'freestyle_jump'), '2×10:00');
eq('12w+ wk7 drach dropped from Type A', find(D(P,'w7d3'), 'drach_jumps'), null);
eq('12w+ wk7 drach kept in Type B', sch(D(P,'w7d1'), 'drach_jumps'), '3×6');
// phase 4
eq('12w+ wk9 consecutive hurdle', sch(D(P,'w9d1'), 'consec_hurdle'), '6×3');
eq('12w+ wk12 consecutive hurdle', sch(D(P,'w12d1'), 'consec_hurdle'), '6×4');
eq('12w+ phase 4 has no 711 breathing', find(D(P,'w9d1'), 'breathing_711'), null);
// the shared blocks really are shared — identical to the 12-Week program
eq('12w+ plyo matches 12-week wk1', sch(D(P,'w1d1'), 'standing_jump'), sch(D('p12','w1d1'), 'standing_jump'));
eq('12w+ core matches 12-week wk3', sch(D(P,'w3d2'), 'splank_abd'), sch(D('p12','w3d2'), 'splank_abd'));

console.log('— 12-Week Vert Code —');
// Phase 1
eq('p12 wk1 d1 one leg speed drop', sch(D('p12','w1d1'), 'ol_speed_drop'), '2×6');
eq('p12 wk2 d1 one leg speed drop', sch(D('p12','w2d1'), 'ol_speed_drop'), '3×7');
eq('p12 wk2 d1 rapid decel', sch(D('p12','w2d1'), 'rapid_decel'), '3×8');
eq('p12 wk1 d1 long duration jump', sch(D('p12','w1d1'), 'long_dur_jump'), '3×0:30');
eq('p12 wk2 d1 long duration jump', sch(D('p12','w2d1'), 'long_dur_jump'), '3×0:35');
eq('p12 wk1 d1 toe raises', sch(D('p12','w1d1'), 'ind_toe_raise'), '3×8');
eq('p12 wk2 d1 toe raises', sch(D('p12','w2d1'), 'ind_toe_raise'), '3×10');
eq('p12 wk1 d2 rocking plank 1×0:25', sch(D('p12','w1d2'), 'rocking_plank'), '1×0:25');
eq('p12 wk2 d2 rocking plank 3×0:30', sch(D('p12','w2d2'), 'rocking_plank'), '3×0:30');
eq('p12 wk2 d2 hamstring floss', sch(D('p12','w2d2'), 'ham_floss'), '3×7');
// Phase 2
eq('p12 wk3 d1 sd lateral push', sch(D('p12','w3d1'), 'sd_lat_push'), '3×4');
eq('p12 wk4 d1 sd lateral push', sch(D('p12','w4d1'), 'sd_lat_push'), '3×5');
eq('p12 wk4 d1 power skip', sch(D('p12','w4d1'), 'power_skip'), '3×10');
eq('p12 wk4 d1 step down', sch(D('p12','w4d1'), 'sl_ecc_stepdown'), '3×12');
eq('p12 wk3 d1 reverse plank', sch(D('p12','w3d1'), 'reverse_plank'), '3×0:30');
eq('p12 wk4 d1 reverse plank', sch(D('p12','w4d1'), 'reverse_plank'), '3×0:40');
eq('p12 wk4 d1 long duration jump', sch(D('p12','w4d1'), 'long_dur_jump'), '3×0:45');
eq('p12 wk3 d2 side plank hip abd', sch(D('p12','w3d2'), 'splank_abd'), '3×8');
// Phase 3 — week 5 deload + Type A/B assignment
eq('p12 wk5 d1 is a deload (no plyo)', find(D('p12','w5d1'), 'sd_of_jump'), null);
eq('p12 wk5 d1 has deload item', !!find(D('p12','w5d1'), 'deload'), true);
eq('p12 wk5 d2 has no core', D('p12','w5d2').sections.some((s) => s.title.includes('Core')), false);
eq('p12 wk5 d4 has core', D('p12','w5d4').sections.some((s) => s.title.includes('Core')), true);
eq('p12 wk5 d3 is Type A', D('p12','w5d3').sections[0].title.includes('Type A'), true);
eq('p12 wk6 d1 is Type B', D('p12','w6d1').sections[0].title.includes('Type B'), true);
eq('p12 wk5 d3 freestyle 1 block', sch(D('p12','w5d3'), 'freestyle_jump'), '1×10:00');
eq('p12 wk7 d3 freestyle 2 blocks', sch(D('p12','w7d3'), 'freestyle_jump'), '2×10:00');
eq('p12 wk5 d3 drach in Type A', sch(D('p12','w5d3'), 'drach_jumps'), '3×4');
eq('p12 wk7 d3 drach dropped from Type A', find(D('p12','w7d3'), 'drach_jumps'), null);
eq('p12 wk8 d3 drach still dropped', find(D('p12','w8d3'), 'drach_jumps'), null);
eq('p12 wk7 d1 drach stays in Type B', sch(D('p12','w7d1'), 'drach_jumps'), '3×6');
eq('p12 wk8 d1 drach Type B', sch(D('p12','w8d1'), 'drach_jumps'), '3×7');
eq('p12 wk8 d1 penult hurdle', sch(D('p12','w8d1'), 'penult_hurdle'), '3×3');
eq('p12 wk8 d1 one foot max approach', sch(D('p12','w8d1'), 'of_max_approach'), '4×4');
eq('p12 wk6 d1 one foot max approach', sch(D('p12','w6d1'), 'of_max_approach'), '4×3');
eq('p12 wk8 d1 osc RFESS 4 sets', sch(D('p12','w8d1'), 'osc_rfess'), '4×0:50');
eq('p12 wk8 d1 achilles spring', sch(D('p12','w8d1'), 'achilles_spring'), '3×10');
eq('p12 wk5 d4 hand walk out', sch(D('p12','w5d4'), 'hand_walkout'), '3×5');
eq('p12 wk8 d2 hand walk out', sch(D('p12','w8d2'), 'hand_walkout'), '3×8');
eq('p12 wk8 d2 leg lowers', sch(D('p12','w8d2'), 'leg_lowers'), '3×11');
eq('p12 wk7 d2 side plank 0:40', sch(D('p12','w7d2'), 'side_plank'), '3×0:40');
// Phase 4
eq('p12 wk9 d1 freestyle agility', sch(D('p12','w9d1'), 'free_agility'), '4×0:25');
eq('p12 wk11 d1 freestyle agility', sch(D('p12','w11d1'), 'free_agility'), '4×0:35');
eq('p12 wk12 d1 freestyle agility', sch(D('p12','w12d1'), 'free_agility'), '4×0:40');
eq('p12 wk9 agility rest 0:45', rest(D('p12','w9d1'), 'free_agility'), 45);
eq('p12 wk11 agility rest 1:00', rest(D('p12','w11d1'), 'free_agility'), 60);
eq('p12 wk12 d1 consecutive hurdle 6×4', sch(D('p12','w12d1'), 'consec_hurdle'), '6×4');
eq('p12 wk9 d1 consecutive hurdle 6×3', sch(D('p12','w9d1'), 'consec_hurdle'), '6×3');
eq('p12 wk12 d1 ball of foot turn', sch(D('p12','w12d1'), 'bof_ol_turn'), '3×7');
eq('p12 wk12 d1 side plank hip abd', sch(D('p12','w12d1'), 'splank_abd'), '3×12');
eq('p12 phase 4 has NO 711 breathing', find(D('p12','w9d1'), 'breathing_711'), null);
eq('p12 phase 3 HAS 711 breathing', !!find(D('p12','w8d1'), 'breathing_711'), true);
eq('p12 wk12 d2 rolling cross touch', sch(D('p12','w12d2'), 'roll_cross_touch'), '3×4');
eq('p12 wk12 d2 cross touch extension', sch(D('p12','w12d2'), 'cross_touch_ext'), '3×6');
eq('p12 wk11 d2 lower back angels', sch(D('p12','w11d2'), 'lb_angels'), '3×0:30');
// p12 consistent blocks (lower volumes than p15)
eq('p12 warm-up SA pulldown 1×10', sch(D('p12','w1d2'), 'sa_pulldown'), '1×10');
eq('p12 warm-up band ER 2×10', sch(D('p12','w1d2'), 'band_er'), '2×10');
eq('p12 warm-up iso hold 2×0:30', sch(D('p12','w1d2'), 'oh_iso_hold'), '2×0:30');
eq('p12 rehab has KB bottoms-up walk', sch(D('p12','w1d2'), 'kb_bu_walk'), '2×0:30');
eq('p12 push day has chest press', sch(D('p12','w1d2'), 'chest_press'), '3×10');
eq('p12 pull day has seated row', sch(D('p12','w1d4'), 'seated_row'), '3×10');
eq('p12 rehab 7 exercises', D('p12','w1d2').sections.find((s) => s.title === 'Rehab').items.length, 7);
eq('p12 push strength 5 exercises', D('p12','w1d2').sections.find((s) => s.title === 'Strength — Push').items.length, 5);
// accessory placement
eq('p12 d1 leg press accessory', sch(D('p12','w1d1'), 'leg_press'), '2 WU + 2 WS');
eq('p12 d3 nordics accessory', sch(D('p12','w1d3'), 'nordics'), '2 WU + 2 WS');
eq('p12 d6 has no accessories', find(D('p12','w1d6'), 'leg_press'), null);
eq('p12 d6 has band warm-up', !!find(D('p12','w1d6'), 'band_er'), true);
eq('p12 d6 has volleyball', !!find(D('p12','w1d6'), 'volleyball'), true);
// Day 6 is the lower-body strength day in EVERY week — no plyo, week 5 included
for (const w of [1, 5, 8, 12]) {
  eq(`p12 wk${w} d6 squat`, sch(D('p12',`w${w}d6`), 'squat'), '2 WU + 2 WS');
  eq(`p12 wk${w} d6 squat rest`, rest(D('p12',`w${w}d6`), 'squat'), 120);
  eq(`p12 wk${w} d6 hip thrust`, sch(D('p12',`w${w}d6`), 'hip_thrust'), '2 WU + 2 WS');
  eq(`p12 wk${w} d6 has no plyo`, dayExercises(D('p12',`w${w}d6`)).some((e) => EX[e.item.ex]?.jump), false);
}
eq('p12 d6 leg ext', sch(D('p12','w1d6'), 'leg_ext'), '2 WU + 2 WS');
eq('p12 d6 ham curl rest', rest(D('p12','w1d6'), 'ham_curl'), 90);
eq('p12 d6 adduction 2 WS', sch(D('p12','w1d6'), 'adduction'), '2 WS');
eq('p12 d6 add/abd supersetted',
  find(D('p12','w1d6'), 'adduction').item.ss === find(D('p12','w1d6'), 'abduction').item.ss, true);
eq('p12 d6 tibia/calf supersetted',
  find(D('p12','w1d6'), 'tibia_raise').item.ss === find(D('p12','w1d6'), 'calf_raise').item.ss, true);
{
  const t = D('p12','w1d6').sections.map((x) => x.title);
  eq('p12 d6 strength → band warm-up → volleyball → cardio',
    t.join(' | '), 'Lower Body Strength | Shoulder Band Warm-Up | Volleyball | Cardio');
}
{
  const t = D('p12','w1d1').sections.map((x) => x.title);
  eq('p12 d1 plyo → accessories → cooldown → cardio',
     `${t[0].includes('Plyo')}|${t[1].includes('Accessories')}|${t[2]}|${t[3]}`, 'true|true|Cooldown|Cardio');
}
// cardio on days 1–6, none on day 7
for (const pid of ['p15', 'p12']) {
  for (const w of [1, 5]) {
    for (let d = 1; d <= 6; d++) eq(`${pid} wk${w} d${d} cardio`, sch(D(pid, `w${w}d${d}`), 'incline_walk'), '1×30:00');
    eq(`${pid} wk${w} d7 empty`, D(pid, `w${w}d7`).sections.length, 0);
  }
}
// every day of every program resolves
for (const program of PROGRAM_LIST) {
  eq(`${program.id} day count`, allDayIds(program.id).length, program.weeks * 7);
  for (const id of allDayIds(program.id)) {
    if (!getDay(program.id, id)) { fails++; console.error(`FAIL ${program.id} ${id} did not resolve`); }
  }
  for (let w = 1; w <= totalWeeks(program.id); w++) {
    if (getWeek(program.id, w).days.length !== 7) { fails++; console.error(`FAIL ${program.id} week ${w} not 7 days`); }
  }
}

if (fails === 0) console.log('\n✓ All fidelity checks passed');
else { console.error(`\n✗ ${fails} check(s) failed`); process.exit(1); }
