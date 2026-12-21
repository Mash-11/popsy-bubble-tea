import gsap from 'gsap';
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

// Sheets and drawers: spring in, spring out, and on phones they sit at the bottom
// and can be dragged down to dismiss (rubber-bands upward, springs back if you let go early).
const phoneMQ = window.matchMedia('(max-width: 640px)');
let openCount = 0;
let savedScroll = 0;

function lockPage(on) {
  const html = document.documentElement;
  if (on) {
    if (openCount++ > 0) return;
    window.__lenis?.stop();
    savedScroll = window.scrollY;
    html.classList.add('is-locked');
    document.body.style.top = `-${savedScroll}px`;
  } else {
    if (--openCount > 0) return;
    openCount = 0;
    html.classList.remove('is-locked');
    document.body.style.top = '';
    const prev = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    window.scrollTo(0, savedScroll);
    html.style.scrollBehavior = prev;
    window.__lenis?.start();
  }
}

export function overlay(el, { onClose } = {}) {
  let lastFocus = null;
  let closing = false;
  const panel = el.querySelector('.sheet__panel, .drawer__panel');
  const backdrop = el.querySelector('.sheet__backdrop, .drawer__backdrop');
  const isDrawer = el.classList.contains('drawer');
  const g = () => gsap;

  const hiddenState = () => (phoneMQ.matches ? { y: '100%', x: 0, scale: 1, opacity: 1 } : isDrawer ? { x: '100%', y: 0, scale: 1, opacity: 1 } : { y: 30, x: 0, scale: 0.94, opacity: 0 });

  const finish = () => {
    el.hidden = true;
    closing = false;
    g()?.set(panel, { clearProps: 'transform,opacity' });
    lockPage(false);
    onClose?.();
    lastFocus?.focus?.({ preventScroll: true });
  };
  const close = () => {
    if (el.hidden || closing) return;
    closing = true;
    if (!g()) { finish(); return; }
    g().to(backdrop, { opacity: 0, duration: 0.3, ease: 'power2.out' });
    g().to(panel, { ...hiddenState(), duration: phoneMQ.matches ? 0.38 : 0.32, ease: 'power3.in', onComplete: finish });
  };
  const open = () => {
    lastFocus = document.activeElement;
    closing = false;
    el.hidden = false;
    lockPage(true);
    if (g()) {
      g().killTweensOf([panel, backdrop]);
      g().fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.35 });
      g().fromTo(panel, hiddenState(), { x: 0, y: 0, scale: 1, opacity: 1, duration: phoneMQ.matches ? 0.55 : 0.5, ease: 'expo.out' });
    }
    // only move focus on keyboard/mouse devices: on phones it pops the keyboard up
    if (!window.matchMedia('(hover: none)').matches) {
      const f = el.querySelector('input:checked, button:not([data-close]), input, select, textarea');
      f?.focus({ preventScroll: true });
    }
  };
  el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  // drag to dismiss (phones)
  if (panel) {
    let y0 = 0, x0 = 0, dy = 0, t0 = 0, state = 'idle', scroller = null;
    panel.addEventListener('touchstart', (e) => {
      if (!phoneMQ.matches || e.touches.length > 1) return;
      const t = e.touches[0];
      y0 = t.clientY; x0 = t.clientX; dy = 0; t0 = performance.now(); state = 'maybe';
      scroller = e.target.closest('.drawer__body, .sheet__panel');
      if (e.target.closest('input, textarea, select, .tops, .size__options')) state = e.target.closest('.grab, .drawer__head') ? 'maybe' : 'idle';
    }, { passive: true });
    panel.addEventListener('touchmove', (e) => {
      if (state === 'idle') return;
      const t = e.touches[0];
      const my = t.clientY - y0;
      const mx = t.clientX - x0;
      if (state === 'maybe') {
        if (Math.abs(my) < 6) return;
        const atTop = !scroller || scroller.scrollTop <= 0;
        if (my > 0 && Math.abs(my) > Math.abs(mx) && atTop) state = 'drag'; else { state = 'idle'; return; }
      }
      e.preventDefault();
      dy = my;
      const y = dy > 0 ? dy : -18 * (1 - 1 / (-dy / 60 + 1)); // pulling up resists like iOS
      g()?.set(panel, { y });
      g()?.set(backdrop, { opacity: Math.max(0.25, 1 - Math.max(0, dy) / (panel.offsetHeight * 1.1)) });
    }, { passive: false });
    const end = () => {
      if (state !== 'drag') { state = 'idle'; return; }
      state = 'idle';
      const v = dy / Math.max(1, performance.now() - t0);
      if (dy > Math.min(140, panel.offsetHeight * 0.28) || v > 0.65) close();
      else {
        g()?.to(panel, { y: 0, duration: 0.5, ease: 'expo.out' });
        g()?.to(backdrop, { opacity: 1, duration: 0.3 });
      }
    };
    panel.addEventListener('touchend', end);
    panel.addEventListener('touchcancel', end);
  }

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
  if (!TS_KEY || !container) return { token: () => undefined, wait: async () => undefined, reset() {} };
  tsLoading ||= new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = resolve;
    document.head.appendChild(s);
  });
  let widgetId;
  let current;
  let waiters = [];
  tsLoading.then(() => {
    widgetId = window.turnstile.render(container, {
      sitekey: TS_KEY,
      appearance: 'interaction-only',
      theme: 'light',
      callback: (t) => { current = t; waiters.forEach((fn) => fn(t)); waiters = []; },
      'expired-callback': () => { current = undefined; },
    });
  });
  return {
    token: () => current,
    /** Resolves with a token once the check has passed (or undefined after `ms`). */
    wait(ms = 8000) {
      if (current) return Promise.resolve(current);
      return new Promise((resolve) => { waiters.push(resolve); setTimeout(() => resolve(current), ms); });
    },
    reset() { current = undefined; if (widgetId !== undefined) window.turnstile.reset(widgetId); },
  };
}
