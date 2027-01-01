// ============================================================================
// registry.js — the list of programs, and nothing else.
//
// Both program.js and state.js need this, and state.js is imported by almost
// everything, so keeping it in its own leaf module is what stops the import
// graph from going circular.
// ============================================================================
import p15 from './programs/p15.js';
import p12 from './programs/p12.js';
import p12plus from './programs/p12plus.js';
import rezero from './programs/rezero.js';

export const PROGRAM_LIST = [p15, p12, p12plus, rezero];
export const PROGRAMS = Object.fromEntries(PROGRAM_LIST.map((p) => [p.id, p]));

// Only Re:Zero is offered in the app now. The other programs stay registered so
// their stored progress, history and records still load (state.js, completion.js
// and volleyball.js walk PROGRAM_LIST); they just can't be picked or started.
const HIDDEN = new Set([p15.id, p12.id, p12plus.id]);
export const isHidden = (pid) => HIDDEN.has(pid);
export const VISIBLE_PROGRAMS = PROGRAM_LIST.filter((p) => !HIDDEN.has(p.id));
export const DEFAULT_PROGRAM = rezero.id;
// The very first (v1) save was the 15-week program's; it still migrates there.
export const V1_PROGRAM = p15.id;
