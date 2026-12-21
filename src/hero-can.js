// Hero can made from the photoreal Blender renders. Same interface as the live
// 3D can (state.intro, setFlavor, setScroll) so the hero timeline drives either.
import gsap from 'gsap';
import { MENU } from '../shared/store.js';
import { canPhoto } from './config.js';

export function initPhotoCan(host, { first = MENU[0] } = {}) {
  host.innerHTML = '<div class="hero__can-tilt"><div class="hero__can-bob"></div></div>';
  const tilt = host.firstElementChild;
  const bob = tilt.firstElementChild;
  const imgs = new Map();

  const add = (p, eager) => {
    if (imgs.has(p.id)) return imgs.get(p.id);
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    if (!eager) img.loading = 'lazy';
    img.className = 'hero__can-img';
    img.src = canPhoto(p.id, 'lg');
    bob.appendChild(img);
    imgs.set(p.id, img);
    return img;
  };

  let current = add(first, true);
  current.classList.add('is-on');
  const ready = current.decode ? current.decode().catch(() => {}) : Promise.resolve();
  // warm the rest once the page has settled
  const warm = () => MENU.forEach((p) => add(p, false).setAttribute('loading', 'eager'));
  (window.requestIdleCallback || setTimeout)(warm, { timeout: 2500 });

  const state = { intro: 0, scroll: 0, px: 0, py: 0, tx: 0, ty: 0 };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const onPointer = (e) => {
    state.tx = (e.clientX / window.innerWidth) * 2 - 1;
    state.ty = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener('pointermove', onPointer, { passive: true });

  const setTilt = gsap.quickSetter(tilt, 'css');
  const t0 = performance.now();
  const tick = () => {
    const t = (performance.now() - t0) / 1000;
    state.px += (state.tx - state.px) * 0.06;
    state.py += (state.ty - state.py) * 0.06;
    const s = state.scroll;
    const k = state.intro;
    const float = reduced ? 0 : Math.sin(t * 1.0);
    const h = host.clientHeight;
    setTilt({
      x: s * h * 0.42 + state.px * 14,
      y: -s * h * 0.12 + (1 - k) * h * 0.9 + float * h * 0.012,
      rotation: (reduced ? 0 : Math.sin(t * 0.7) * 1.6) + state.px * 3 + s * 10,
      scale: (1 - s * 0.3) * (0.6 + k * 0.4),
    });
  };
  gsap.ticker.add(tick);

  function setFlavor(p) {
    const next = add(p, true);
    if (next === current) return;
    const prev = current;
    current = next;
    const show = () => {
      gsap.fromTo(next, { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 0.7, ease: 'expo.out', overwrite: true });
      gsap.to(prev, { opacity: 0, duration: 0.5, ease: 'power2.out', overwrite: true });
    };
    if (next.complete && next.naturalWidth) show(); else next.addEventListener('load', show, { once: true });
  }

  return {
    state,
    ready,
    setFlavor,
    setScroll(v) { state.scroll = v; },
    dispose() {
      gsap.ticker.remove(tick);
      window.removeEventListener('pointermove', onPointer);
    },
  };
}
