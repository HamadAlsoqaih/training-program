// 3.8.1: the installed iPhone app's short viewport (WebKit 301108 / 313800).
// The document is made at least screen-tall in standalone mode only, and the
// after-keyboard correction never moves the bars when the viewport is short by
// just the status bar.
// Run: node tests/viewport.mjs
import { readFileSync } from 'node:fs';
globalThis.localStorage = { _v: null, getItem() { return this._v; }, setItem(_k, v) { this._v = v; }, removeItem() { this._v = null; } };
const { driftFor } = await import('../js/util.js');

let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };

const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8').replace(/\s+/g, ' ');
const RULE = 'min-height: min(100lvh, calc(100% + env(safe-area-inset-top)))';
eq('standalone media rule makes the document screen-tall', css.includes(`@media (display-mode: standalone) { html { height: auto; ${RULE}; } }`), true);
eq('same rule for the navigator.standalone class', css.includes(`html.standalone { height: auto; ${RULE}; }`), true);
eq('outside standalone the document stays 100% and never scrolls', css.includes('html { height: 100%; overflow: hidden; }'), true);
eq('body still never scrolls', /body \{ height: 100%; overflow: hidden;/.test(css), true);

// his phone: screen 956, viewport 894, status bar 62
eq('short by the status bar: no shift', driftFor({ full: 956, h: 894, safeTop: 62, standalone: true }), 0);
eq('short by about the status bar: no shift', driftFor({ full: 956, h: 897, safeTop: 62, standalone: true }), 0);
eq('full viewport: no shift', driftFor({ full: 956, h: 956, safeTop: 62, standalone: true }), 0);
eq('stuck after the keyboard (short by 300): shift', driftFor({ full: 956, h: 656, safeTop: 62, standalone: true }), 300);
eq('toolbar wobble: no shift', driftFor({ full: 956, h: 940, safeTop: 62, standalone: true }), 0);
eq('in Safari: never', driftFor({ full: 956, h: 656, safeTop: 62, standalone: false }), 0);
eq('no status bar inset (landscape): the old rule', driftFor({ full: 430, h: 400, safeTop: 0, standalone: true }), 30);

if (fails) { console.error(`\n✗ ${fails} check(s) failed`); process.exit(1); }
console.log('✓ viewport checks passed');
