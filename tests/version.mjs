// The app version shown in Settings matches the service worker's cache name,
// and the update check reads the deployed sw.js correctly.
// Run: node tests/version.mjs
import fs from 'fs';
const { VERSION, _test } = await import('../js/update.js');
const { CACHE_ID } = await import('../js/version.js');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
let fails = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error(`FAIL ${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); } };
eq('version.js matches sw.js', [_test.versionIn(sw), _test.cacheIn(sw)], [VERSION, CACHE_ID]);
eq('version is MAJOR.MINOR.PATCH', /^\d+\.\d+\.\d+$/.test(VERSION), true);
const top = /^## (\S+)/m.exec(fs.readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'))?.[1];
eq('newest changelog entry is this version', top, VERSION);
eq('version order', [_test.later('3.4.1', '3.4.0'), _test.later('3.10.0', '3.9.9'), _test.later('4.0.0', '3.99.99'), _test.later('3.4.0', '3.4.0'), _test.later('3.3.9', '3.4.0')], [true, true, true, false, false]);
// a phone still on the old numbering (v34) reads only the cache name: it must see this as newer
eq('older builds see the update', +(_test.cacheIn(sw) || '').slice(1) > 34, true);
const assets = _test.assetsIn(sw);
eq('every app file is in the update list', fs.readdirSync(new URL('../js', import.meta.url), { recursive: true })
  .filter((f) => f.endsWith('.js')).map((f) => `./js/${f}`).filter((f) => !assets.includes(f)), []);
eq('the list has the shell', ['./index.html', './css/app.css', './js/app.js'].every((f) => assets.includes(f)), true);
eq('install fetches past the HTTP cache', /new Request\(u, \{ cache: 'reload' \}\)/.test(sw), true);
eq('sw.js itself is never cached', /endsWith\('\/sw\.js'\)/.test(sw), true);

// --- the update never leaves the button stuck --------------------------------------------------
{
  const { applyUpdate } = await import('../js/update.js');
  const real = globalThis.fetch;
  globalThis.fetch = (u, o = {}) => new Promise((_, no) => o.signal?.addEventListener('abort', () => no(new Error('aborted'))));  // never answers
  const t0 = Date.now();
  let reloaded = false;
  await applyUpdate(sw, { reload: () => { reloaded = true; }, ms: 200 });
  eq('a hanging download still ends in a reload', [reloaded, Date.now() - t0 < 3000], [true, true]);
  let err = null;
  try { await _test.fetchLimited('sw.js', {}, 200); } catch (e) { err = e.message; }
  eq('a hanging check gives up', err, 'timeout');
  globalThis.fetch = real;
}
// --- no built-in browser dialogs (iOS repaints the status bar white after them) ---------------
{
  const files = fs.readdirSync(new URL('../js', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js'));
  const hits = files.filter((f) => /(^|[^.\w])(confirm|prompt|alert)\s*\(/m.test(
    fs.readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '')));
  eq('no confirm()/prompt()/alert() in the app', hits, []);
}
if (fails) { console.error(`\n${fails} check(s) failed`); process.exit(1); }
console.log('✓ All version checks passed');
