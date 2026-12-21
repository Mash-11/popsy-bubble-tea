export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const cedi = (n) => `GH₵${Number(n).toLocaleString('en-GH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastTimer;
export function toast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 2600);
}

// Simple modal/drawer controller with focus return and Esc to close.
export function overlay(el, { onClose } = {}) {
  let lastFocus = null;
  const close = () => {
    if (el.hidden) return;
    el.hidden = true;
    document.documentElement.style.overflow = '';
    window.__lenis?.start();
    onClose?.();
    lastFocus?.focus?.();
  };
  const open = () => {
    lastFocus = document.activeElement;
    el.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    window.__lenis?.stop();
    const f = el.querySelector('input:checked, button:not([data-close]), input, select, textarea');
    f?.focus({ preventScroll: true });
  };
  el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  return { open, close, get isOpen() { return !el.hidden; } };
}

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Cloudflare Turnstile (optional). Renders only if VITE_TURNSTILE_SITE_KEY is set.
const TS_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;
let tsLoading;
export function turnstile(container) {
  if (!TS_KEY || !container) return { token: () => undefined, reset() {} };
  tsLoading ||= new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = resolve;
    document.head.appendChild(s);
  });
  let widgetId;
  let current;
  tsLoading.then(() => {
    widgetId = window.turnstile.render(container, {
      sitekey: TS_KEY,
      appearance: 'interaction-only',
      theme: 'light',
      callback: (t) => { current = t; },
      'expired-callback': () => { current = undefined; },
    });
  });
  return {
    token: () => current,
    reset() { current = undefined; if (widgetId !== undefined) window.turnstile.reset(widgetId); },
  };
}
