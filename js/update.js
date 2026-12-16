// ============================================================================
// update.js — "Check for updates" in Settings.
//
// Reads the deployed sw.js straight from the server (never a cached copy) to
// learn the latest version. Updating refreshes every app file past the
// browser's cache, drops the service worker and its cached copies, then
// reloads. Only app files are touched: your training data lives in
// localStorage, which this never clears.
// ============================================================================
import { VERSION } from './version.js';

export { VERSION };

const versionIn = (swText) => /const CACHE = 't15-(v\d+)'/.exec(swText || '')?.[1] || null;
const assetsIn = (swText) => [...String(swText || '').matchAll(/^\s*'(\.\/[^']+)',?\s*$/gm)].map((m) => m[1]);
const num = (v) => +String(v || '').replace(/\D/g, '') || 0;

// { current, latest, newer, swText } — throws when the server can't be reached.
export async function checkForUpdate() {
  const res = await fetch(`sw.js?check=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`The server answered ${res.status}`);
  const swText = await res.text();
  const latest = versionIn(swText);
  return { current: VERSION, latest, newer: !!latest && num(latest) > num(VERSION), swText };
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

export const _test = { versionIn, assetsIn };
