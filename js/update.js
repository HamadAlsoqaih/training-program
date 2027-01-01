// ============================================================================
// update.js — "Check for updates" in Settings.
//
// Reads the deployed sw.js straight from the server (never a cached copy) to
// learn the latest version. Updating refreshes every app file past the
// browser's cache, drops the service worker and its cached copies, then
// reloads. Only app files are touched: your training data lives in
// localStorage, which this never clears.
// ============================================================================
import { VERSION, CACHE_ID } from './version.js';

export { VERSION };

const versionIn = (swText) => /const VERSION = '(\d+\.\d+\.\d+)'/.exec(swText || '')?.[1] || null;
const cacheIn = (swText) => /const CACHE = 't15-(v\d+)'/.exec(swText || '')?.[1] || null;
const assetsIn = (swText) => [...String(swText || '').matchAll(/^\s*'(\.\/[^']+)',?\s*$/gm)].map((m) => m[1]);
const parts = (v) => String(v || '0.0.0').split('.').map((x) => +x || 0);
// a > b for MAJOR.MINOR.PATCH
const later = (a, b) => {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};
// fetch that gives up after ms, so a weak connection can't leave a button stuck
export const LIMIT_MS = 15e3;
async function fetchLimited(url, opts = {}, ms = LIMIT_MS) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => { no(new Error('timeout')); ctl?.abort(); }, ms); });
  try { return await Promise.race([fetch(url, { ...opts, signal: ctl?.signal }), late]); }
  finally { clearTimeout(timer); }
}
// a step that may not finish: give up waiting after ms
const within = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((r) => setTimeout(r, ms))]);
const num = (v) => +String(v || '').replace(/\D/g, '') || 0;

// { current, latest, newer, swText } — throws when the server can't be reached.
// Newer = a higher version number, or the same number with newer files.
export async function checkForUpdate() {
  const res = await fetchLimited(`sw.js?check=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`The server answered ${res.status}`);
  const swText = await res.text();
  const latest = versionIn(swText);
  const newer = (!!latest && later(latest, VERSION)) || num(cacheIn(swText)) > num(CACHE_ID);
  return { current: VERSION, latest: latest || VERSION, newer, swText };
}

// Load the latest version: fresh files, no old worker or cache, then reload.
// Every step has a time limit, so it always ends in a reload.
export async function applyUpdate(swText, { reload = () => location.reload(), ms = LIMIT_MS } = {}) {
  const files = ['./', './index.html', ...assetsIn(swText)];
  // refill the browser's own cache with the server's current files first, so
  // the reload can't pick up yesterday's copies
  await Promise.all(files.map((u) => fetchLimited(u, { cache: 'reload' }, ms).catch(() => null)));
  await within((async () => {
    for (const reg of (await navigator.serviceWorker?.getRegistrations?.()) || []) await reg.unregister();
  })(), 5e3);
  await within((async () => {
    if (typeof caches !== 'undefined') for (const k of await caches.keys()) await caches.delete(k);
  })(), 5e3);
  reload();
}

export const _test = { versionIn, cacheIn, assetsIn, later, fetchLimited };
