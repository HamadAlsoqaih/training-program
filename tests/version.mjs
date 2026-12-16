// The app version shown in Settings matches the service worker's cache name,
// and the update check reads the deployed sw.js correctly.
// Run: node tests/version.mjs
import fs from 'fs';
const { VERSION, _test } = await import('../js/update.js');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
eq('version.js matches sw.js cache name', _test.versionIn(sw), VERSION);
const assets = _test.assetsIn(sw);
eq('every app file is in the update list', fs.readdirSync(new URL('../js', import.meta.url), { recursive: true })
  .filter((f) => f.endsWith('.js')).map((f) => `./js/${f}`).filter((f) => !assets.includes(f)), []);
eq('the list has the shell', ['./index.html', './css/app.css', './js/app.js'].every((f) => assets.includes(f)), true);
eq('install fetches past the HTTP cache', /new Request\(u, \{ cache: 'reload' \}\)/.test(sw), true);
eq('sw.js itself is never cached', /endsWith\('\/sw\.js'\)/.test(sw), true);
if (fails) { console.error(`\n${fails} check(s) failed`); process.exit(1); }
console.log('✓ All version checks passed');
