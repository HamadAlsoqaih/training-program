// util.js — tiny DOM helpers
export function h(tag, attrs = {}, ...children) {
  // allow h('div', childEl, ...) — a Node/string/array first arg is a child
  if (attrs && (attrs.nodeType || typeof attrs === 'string' || Array.isArray(attrs))) {
    children.unshift(attrs);
    attrs = {};
  }
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(c));
  }
  return el;
}

export function toast(msg, ms = 2400) {
  const root = document.getElementById('toast-root');
  const t = h('div', { class: 'toast' }, msg);
  root.append(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 320); }, ms);
}

// In-app replacements for the browser's confirm() and prompt(). iOS home-screen
// apps can repaint the status bar white after a built-in dialog closes, so the
// app never opens one. Both resolve when the user answers.
function dialog(message, { ok = 'OK', cancel = 'Cancel', danger = false, input = null } = {}) {
  return new Promise((resolve) => {
    const field = input == null ? null
      : h('input', { class: 'txt', style: 'height:44px;margin-top:12px', value: input, autocomplete: 'off' });
    const done = (yes) => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
      resolve(field ? (yes ? field.value : null) : yes);
    };
    const onKey = (e) => { if (e.key === 'Escape') done(false); else if (e.key === 'Enter' && field) done(true); };
    const box = h('div', { class: 'ask', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'ask-msg' }, message),
      field,
      h('div', { class: 'row', style: 'gap:8px;margin-top:16px' },
        h('button', { class: 'btn grow', onclick: () => done(false) }, cancel),
        h('button', { class: `btn grow ${danger ? 'danger' : 'primary'}`, onclick: () => done(true) }, ok)));
    const backdrop = h('div', { class: 'ask-backdrop', onclick: (e) => { if (e.target === backdrop) done(false); } }, box);
    document.addEventListener('keydown', onKey);
    document.body.append(backdrop);
    (field || box.querySelector('.btn.primary, .btn.danger'))?.focus?.();
  });
}
// true / false
export const ask = (message, opts) => dialog(message, opts);
// the typed text, or null when cancelled
export const askText = (message, value = '', opts = {}) => dialog(message, { ...opts, input: String(value ?? '') });

export function svgRing(pct, size, stroke, color, track = 'var(--line)') {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.min(1, Math.max(0, pct)));
  return `<svg viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
      stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}"/>
  </svg>`;
}

export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
