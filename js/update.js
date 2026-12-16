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
const num = (v) => +String(v || '').replace(/\D/g, '') || 0;

// { current, latest, newer, swText } — throws when the server can't be reached.
// Newer = a higher version number, or the same number with newer files.
export async function checkForUpdate() {
  const res = await fetch(`sw.js?check=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`The server answered ${res.status}`);
  const swText = await res.text();
  const latest = versionIn(swText);
  const newer = (!!latest && later(latest, VERSION)) || num(cacheIn(swText)) > num(CACHE_ID);
  return { current: VERSION, latest: latest || VERSION, newer, swText };
}

// Load the latest version: fresh files, no old worker or cache, then reload.
export async function applyUpdate(swText) {
  const files = ['./', './index.html', ...assetsIn(swText)];
  // refill the browser's own cache with the server's current files first, so
  // the reload can't pick up yesterday's copies
  await Promise.all(files.map((u) => fetch(u, { cache: 'reload' }).catch(() => null)));
  try {
    for (const reg of (await navigator.serviceWorker?.getRegistrations?.()) || []) await reg.unregister();
  } catch { /* none */ }
  try {
    if (typeof caches !== 'undefined') for (const k of await caches.keys()) await caches.delete(k);
  } catch { /* none */ }
  location.reload();
}

export const _test = { versionIn, cacheIn, assetsIn, later };
