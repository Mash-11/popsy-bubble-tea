// "Inside every can": the Blender layers of the can come apart on scroll, each part
// gets a label, then they slide back together. Below it, a drag-to-compare slider
// goes from the line sketch of the can to the finished render.
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ANATOMY } from './anatomy-data.js';
import { canPhoto } from './config.js';

gsap.registerPlugin(ScrollTrigger);

// x, y: where each part moves to, as a share of the can's box. Drawn bottom to top.
const PARTS = [
  { id: 'tea', no: '04', name: 'Milk tea + brown sugar', note: 'Shaken fresh, syrup down the walls', x: 0, y: 0.05 },
  { id: 'pearls', no: '05', name: 'Chewy boba', note: 'Slow-cooked tapioca pearls', x: 0, y: 0.28 },
  { id: 'shell', no: '02', name: 'Clear 500ml can', note: 'See every swirl before you sip', x: 0, y: -0.12 },
  { id: 'badge', no: '03', name: 'The Popsy print', note: 'Printed right on the can', x: -0.62, y: -0.02, side: 'top' },
  { id: 'lid', no: '01', name: 'Ring-pull lid', note: 'Sealed fresh, opens with a pop', x: 0, y: -0.3 },
];
const ORDER = ['lid', 'shell', 'badge', 'tea', 'pearls']; // label reading order

const src = (id) => `/assets/anatomy/${ANATOMY.set}/${id}.webp`;

export function initAnatomy() {
  const section = document.getElementById('inside');
  if (!section) return;
  const can = document.getElementById('anatomyCan');
  const list = document.getElementById('anatomyLabels');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // layers + the finished render on top
  const layers = {};
  PARTS.forEach((p) => {
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.className = `anatomy__layer anatomy__layer--${p.id}`;
    img.src = src(p.id);
    can.appendChild(img);
    layers[p.id] = img;
  });
  const full = new Image();
  full.alt = '';
  full.decoding = 'async';
  full.loading = 'lazy';
  full.className = 'anatomy__full';
  full.src = canPhoto(ANATOMY.flavour, 'lg');
  can.appendChild(full);

  list.innerHTML = ORDER.map((id) => {
    const p = PARTS.find((x) => x.id === id);
    return `<li class="alabel" data-for="${id}" data-side="${p.side || 'right'}"><div class="alabel__box"><i class="alabel__line"></i><b>${p.no}</b><span>${p.name}<small>${p.note}</small></span></div></li>`;
  }).join('');
  const labels = [...list.children];

  // sketch slider works with or without motion
  initSketch();

  if (reduced) { section.classList.add('is-static'); return; }

  // put each label beside the visible part of its layer
  function placeLabels() {
    const stage = list.getBoundingClientRect();
    labels.forEach((li) => {
      const id = li.dataset.for;
      const r = layers[id].getBoundingClientRect();
      const b = ANATOMY.bbox[id];
      const left = r.left + b[0] * r.width - stage.left;
      const right = r.left + b[2] * r.width - stage.left;
      const top = r.top + b[1] * r.height - stage.top;
      const mid = r.top + ((b[1] + b[3]) / 2) * r.height - stage.top;
      // left/top, not transform: GSAP owns the transform for the fade-in
      if (li.dataset.side === 'top') {
        li.style.left = `${(left + right) / 2}px`;
        li.style.top = `${top}px`;
      } else {
        li.style.left = `${right}px`;
        li.style.top = `${mid}px`;
      }
    });
  }

  const mm = gsap.matchMedia();
  mm.add({ phone: '(max-width: 700px)', wide: '(min-width: 701px)' }, (ctx) => {
    const { phone } = ctx.conditions;
    const scale = phone ? 0.72 : 0.66;
    gsap.set(Object.values(layers), { opacity: 0 });
    const tl = gsap.timeline({
      defaults: { ease: 'power3.inOut' },
      scrollTrigger: {
        trigger: section.querySelector('.anatomy__pin'),
        start: 'top top',
        end: phone ? '+=180%' : '+=220%',
        pin: true,
        scrub: 0.6,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: placeLabels,
        onRefresh: placeLabels,
      },
    });
    // swap the finished can for its layers (they line up exactly)
    tl.to(Object.values(layers), { opacity: 1, duration: 0.04, ease: 'none' }, 0.04)
      .to(full, { opacity: 0, duration: 0.04, ease: 'none' }, 0.06)
      .to(can, { scale, duration: 0.3 }, 0.08);
    PARTS.forEach((p, i) => {
      tl.to(layers[p.id], {
        xPercent: p.x * (phone ? 0.7 : 1) * 100,
        yPercent: p.y * 100,
        duration: 0.3,
      }, 0.08 + i * 0.012);
    });
    tl.to('.anatomy__hint', { opacity: 0, duration: 0.05 }, 0.08)
      .fromTo(labels, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.08, stagger: 0.025, ease: 'power2.out' }, 0.38)
      .to({}, { duration: 0.14 }) // hold, exploded
      .to(labels, { opacity: 0, duration: 0.06, stagger: 0.01, ease: 'power2.in' }, 0.64);
    PARTS.forEach((p, i) => {
      tl.to(layers[p.id], { xPercent: 0, yPercent: 0, duration: 0.24 }, 0.7 + (PARTS.length - i) * 0.008);
    });
    tl.to(can, { scale: 1, duration: 0.24 }, 0.7)
      .to(full, { opacity: 1, duration: 0.04, ease: 'none' }, 0.95)
      .to(Object.values(layers), { opacity: 0, duration: 0.03, ease: 'none' }, 0.98);
    return () => { gsap.set([can, full, ...Object.values(layers), ...labels], { clearProps: 'all' }); };
  });
}

function initSketch() {
  const frame = document.getElementById('sketchFrame');
  if (!frame) return;
  const range = document.getElementById('sketchRange');
  document.getElementById('sketchReal').src = canPhoto(ANATOMY.flavour, 'lg');
  document.getElementById('sketchImg').src = src('sketch');
  const set = (v) => {
    const pos = Math.max(0, Math.min(100, v));
    frame.style.setProperty('--pos', `${pos}%`);
    range.value = String(Math.round(pos));
  };
  set(62);
  range.addEventListener('input', () => set(Number(range.value)));

  // drag anywhere on the picture; vertical swipes still scroll the page
  let dragging = false;
  const fromEvent = (e) => {
    const r = frame.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * 100;
  };
  frame.addEventListener('pointerdown', (e) => {
    dragging = true;
    frame.classList.add('is-dragging');
    gsap.killTweensOf(state);
    set(fromEvent(e));
  });
  window.addEventListener('pointermove', (e) => { if (dragging) set(fromEvent(e)); }, { passive: true });
  const stop = () => { dragging = false; frame.classList.remove('is-dragging'); };
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);

  // a gentle nudge the first time it comes into view, so people know it moves
  const state = { v: 62 };
  ScrollTrigger.create({
    trigger: frame,
    start: 'top 70%',
    once: true,
    onEnter: () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      gsap.timeline({ onUpdate: () => set(state.v) })
        .to(state, { v: 28, duration: 0.9, ease: 'power2.inOut' })
        .to(state, { v: 62, duration: 1.1, ease: 'power3.inOut' });
    },
  });
}
