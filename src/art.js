// Product art shared by the menu, the drink sheet, the cart and the add-to-cart pill.
// Drinks use still renders of the 3D Popsy can (made once in the browser, then cached),
// with a light SVG can as the instant fallback. Bites use small illustrations.
import { MENU, BITES } from '../shared/store.js';
import { PHOTO_CANS, canPhoto } from './config.js';

export function cupSVG(p) {
  const id = `g-${p.id}-${Math.random().toString(36).slice(2, 7)}`;
  return `<svg viewBox="0 0 120 220" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".25" stop-color="#fff" stop-opacity=".05"/><stop offset=".8" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".25"/></linearGradient></defs>
    <rect x="10" y="40" width="100" height="175" rx="14" fill="${p.accent}" opacity=".25"/>
    <rect x="13" y="60" width="94" height="152" rx="12" fill="${p.color}"/>
    <rect x="13" y="60" width="94" height="22" rx="10" fill="#fff6e8"/>
    ${[...Array(9)].map((_, i) => `<circle cx="${24 + (i % 5) * 18 + (i > 4 ? 9 : 0)}" cy="${i > 4 ? 186 : 200}" r="8" fill="#1a0d07"/>`).join('')}
    <circle cx="60" cy="130" r="27" fill="#fff" opacity=".95"/>
    <circle cx="60" cy="130" r="22" fill="none" stroke="#d58bc9" stroke-width="2" stroke-dasharray="20 9"/>
    <text x="60" y="126" text-anchor="middle" font-family="Arial" font-size="8" fill="#b77bc0">POPSY</text>
    <text x="60" y="136" text-anchor="middle" font-family="Arial" font-weight="700" font-size="9" fill="#f5a23d">BUBBLE</text>
    <text x="60" y="145" text-anchor="middle" font-family="Arial" font-size="8" fill="#45c1c6">TEA</text>
    <rect x="8" y="36" width="104" height="10" rx="5" fill="#dfe3e8"/>
    <rect x="10" y="40" width="100" height="175" rx="14" fill="url(#${id})"/>
  </svg>`;
}

const BITE_ART = {
  waffles: `<svg viewBox="0 0 120 120" aria-hidden="true"><ellipse cx="60" cy="104" rx="44" ry="7" fill="#000" opacity=".12"/><rect x="18" y="26" width="84" height="72" rx="18" fill="#e9a94b"/><rect x="18" y="26" width="84" height="72" rx="18" fill="none" stroke="#c9802c" stroke-width="4"/>${[0, 1, 2].map((r) => [0, 1, 2].map((c) => `<rect x="${29 + c * 22}" y="${36 + r * 20}" width="16" height="14" rx="4" fill="#c9802c"/>`).join('')).join('')}<path d="M44 30c6 10 22 8 30 0" stroke="#fff6e8" stroke-width="8" stroke-linecap="round" fill="none"/><circle cx="84" cy="34" r="7" fill="#e8321e"/></svg>`,
  'meat-pie': `<svg viewBox="0 0 120 120" aria-hidden="true"><ellipse cx="60" cy="102" rx="46" ry="7" fill="#000" opacity=".12"/><path d="M14 80c0-30 20-52 46-52s46 22 46 52c0 8-6 14-14 14H28c-8 0-14-6-14-14Z" fill="#e0a052"/><path d="M14 80c0-30 20-52 46-52s46 22 46 52" fill="none" stroke="#b9772f" stroke-width="5" stroke-dasharray="2 9" stroke-linecap="round"/><path d="M40 62l8 6M58 56l6 8M76 62l-6 7" stroke="#b9772f" stroke-width="4" stroke-linecap="round"/></svg>`,
  'spring-rolls': `<svg viewBox="0 0 120 120" aria-hidden="true"><ellipse cx="60" cy="102" rx="46" ry="7" fill="#000" opacity=".12"/>${[0, 1, 2].map((i) => `<g transform="rotate(${-18 + i * 4} 60 60) translate(0 ${i * 20 - 10})"><rect x="16" y="40" width="88" height="20" rx="10" fill="#d99a3d"/><path d="M26 44v12M40 44v12M54 44v12M68 44v12M82 44v12" stroke="#b9772f" stroke-width="3" stroke-linecap="round"/><circle cx="100" cy="50" r="8" fill="#f3d27a"/><circle cx="100" cy="50" r="4" fill="#7bb661"/></g>`).join('')}</svg>`,
  'cup-cakes': `<svg viewBox="0 0 120 120" aria-hidden="true"><ellipse cx="60" cy="106" rx="34" ry="6" fill="#000" opacity=".12"/><path d="M30 64h60l-8 40H38Z" fill="#7a4127"/><path d="M42 64l3 40M54 64l1 40M66 64l-1 40M78 64l-3 40" stroke="#5a2e1a" stroke-width="3"/><path d="M26 66c-4-14 8-20 14-20 0-14 12-22 20-22s20 8 20 22c6 0 18 6 14 20Z" fill="#f08bb0"/><path d="M40 46c8 6 32 6 40 0" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".6"/><circle cx="60" cy="20" r="7" fill="#e8321e"/><path d="M60 13c2-6 6-8 10-8" stroke="#3d7a35" stroke-width="3" stroke-linecap="round" fill="none"/>${[[44, 58], [70, 54], [56, 40], [80, 62]].map(([x, y]) => `<rect x="${x}" y="${y}" width="6" height="3" rx="1.5" fill="#ffc21a" transform="rotate(30 ${x} ${y})"/>`).join('')}</svg>`,
};
export const biteSVG = (b) => BITE_ART[b.id] || BITE_ART.waffles;

// ── still renders of the 3D can, one per flavour
const cache = new Map(); // colour -> data URL
const waiters = new Map(); // colour -> [resolve]
let studio = null;
let queue = [];
let running = false;

function startStudio() {
  studio ||= import('./can3d.js').then(async ({ initCan }) => {
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 680;
    const s = initCan(canvas, { studio: true });
    await s.ready;
    return s;
  }).catch((e) => { console.warn('can renders off', e); return null; });
  return studio;
}

async function pump() {
  if (running) return;
  running = true;
  const s = await startStudio();
  while (queue.length) {
    const color = queue.shift();
    if (cache.has(color)) continue;
    if (!s) { (waiters.get(color) || []).forEach((fn) => fn(null)); waiters.delete(color); continue; }
    await new Promise((r) => (window.requestIdleCallback || setTimeout)(r, { timeout: 120 }));
    try { cache.set(color, s.shot(color, -0.18)); } catch { /* ignore */ }
    (waiters.get(color) || []).forEach((fn) => fn(cache.get(color)));
    waiters.delete(color);
  }
  running = false;
}

/** Resolves with a data URL of the 3D can in this flavour (or null if WebGL is off). */
export function canImage(p) {
  if (PHOTO_CANS) return Promise.resolve(canPhoto(p.id));
  if (cache.has(p.color)) return Promise.resolve(cache.get(p.color));
  return new Promise((resolve) => {
    if (!waiters.has(p.color)) waiters.set(p.color, []);
    waiters.get(p.color).push(resolve);
    if (!queue.includes(p.color)) queue.push(p.color);
    pump();
  });
}
export const canImageNow = (p) => (PHOTO_CANS ? canPhoto(p.id) : cache.get(p.color) || null);

/** Fill every [data-can] slot with the 3D render once it is ready. */
export function hydrateCans(root = document) {
  root.querySelectorAll('[data-can]:not([data-can-done])').forEach((slot) => {
    const p = MENU.find((m) => m.id === slot.dataset.can);
    if (!p) return;
    slot.dataset.canDone = '1';
    canImage(p).then((src) => {
      if (!src || !slot.isConnected) return;
      const img = new Image();
      img.alt = '';
      img.decoding = 'async';
      img.src = src;
      img.className = 'can-img';
      img.onload = () => { slot.replaceChildren(img); slot.classList.add('is-3d'); };
    });
  });
}

/** Small square thumbnail for cart lines and the add-to-cart pill. */
export function thumb(id) {
  const p = MENU.find((m) => m.id === id);
  if (p) {
    const src = canImageNow(p);
    return `<span class="thumb" style="--c:${p.color};--a:${p.accent}">${src ? `<img class="can-img" src="${src}" alt="">` : `<span class="thumb__svg" data-can="${p.id}">${cupSVG(p)}</span>`}</span>`;
  }
  const b = BITES.find((x) => x.id === id);
  return `<span class="thumb thumb--bite" style="--c:${b?.color || '#e9a94b'};--a:${b?.accent || '#fff0cf'}">${b ? biteSVG(b) : ''}</span>`;
}
