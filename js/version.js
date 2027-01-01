// The app version shown in Settings, as MAJOR.MINOR.PATCH:
//   very small fix → 3.4.1   medium change → 3.5.0   very big change → 4.0.0
// CACHE_ID names the offline copy; it goes up with every release so phones
// fetch the new files. Both must match sw.js — tests/version.mjs checks.
export const VERSION = '3.10.0';
export const CACHE_ID = 'v53';
